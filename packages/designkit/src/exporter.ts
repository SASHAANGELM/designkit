import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import type { Browser } from "playwright";
import sharp from "sharp";
import { createContext, launchBrowser, readState } from "./browser.js";
import {
  exportFilename,
  fileHash,
  legacyExportRecord,
  loadExportManifest,
  presetKey,
  projectFingerprint,
  saveExportManifest,
} from "./export-metadata.js";
import type { ExportPlan, ExportRecord } from "./export-metadata.js";
import { OutputExistsError, outputPath, writeOutput } from "./output.js";
import {
  resolvePreset,
  splitFrameSelector,
  validateSelection,
} from "./selection.js";
import type { ExportOptions } from "./selection.js";
import {
  captureStrip,
  stripLayout,
  captureVideo,
  openPlayer,
  videoSize,
} from "./motion.js";
import { startServer } from "./server.js";
import { loadProject } from "./project.js";
import { isVideo } from "./definitions.js";
import type { ExportPreset } from "./definitions.js";
import type {
  Diagnostic,
  NestedInfo,
  PageInfo,
  ProjectInfo,
  RegistryReport,
  RootInfo,
} from "./render-types.js";

type Session = Awaited<ReturnType<typeof startServer>>;
type Runtime = Session & { browser: Browser };
interface Artboard {
  page: PageInfo;
  root: RootInfo;
  selector: string;
  variant?: string;
  nestedFrames?: NestedInfo[];
}
interface Target extends Artboard {
  nested?: NestedInfo;
}
type Job = ExportPlan["jobs"][number];
export interface ExportedFile {
  selector: string;
  variant?: string;
  path: string;
  width: number;
  height: number;
  format: string;
  scale: number;
  status: "rendered" | "cached";
}
export type PlannedExport = Omit<ExportedFile, "status"> & {
  status: "render" | "reuse" | "blocked";
  error?: string;
};

export interface ExportReport {
  files: ExportedFile[];
  plan?: PlannedExport[];
  errors: (Diagnostic & { existingPath?: string })[];
  warnings?: string[];
}

function targetDeclaration(target: Target) {
  return (
    target.nested?.declaration ??
    target.root.variants?.find(({ id }) => id === target.variant)
      ?.declaration ??
    target.root.declaration
  );
}

const diagnostic = (
  code: string,
  error: unknown,
  target?: Target,
): Diagnostic => {
  const declaration = target && targetDeclaration(target);
  return {
    code,
    message: error instanceof Error ? error.message : String(error),
    selector: target?.selector,
    source: declaration?.file ?? target?.page.source,
    declaration,
  };
};

async function withRuntime<T>(
  project: string,
  run: (runtime: Runtime) => Promise<T>,
  existing?: Session,
  config?: Runtime["config"],
  handleSIGINT = true,
) {
  const session = existing ?? (await startServer(project, config));
  try {
    const browser = await launchBrowser(handleSIGINT);
    try {
      return await run({ ...session, browser });
    } finally {
      await browser.close();
    }
  } finally {
    if (!existing) await session.server.close();
  }
}

async function mapConcurrent<T, R>(
  values: T[],
  concurrency: number,
  work: (value: T) => Promise<R>,
) {
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (next < values.length) {
        const index = next++;
        results[index] = await work(values[index]);
      }
    }),
  );
  return results;
}

export function renderUrl(
  origin: string,
  page: Pick<PageInfo, "projectId" | "id">,
  frame: Pick<RootInfo, "id">,
  capture: boolean | "clock" = false,
  variant?: string,
) {
  const url = new URL(
    `/render/${page.projectId}/${page.id}/${frame.id}${variant ? `@${variant}` : ""}`,
    origin,
  );
  if (capture)
    url.searchParams.set(capture === "clock" ? "clock" : "static", "1");
  return url.href;
}

async function registry(runtime: Runtime) {
  const context = await createContext(runtime.browser, runtime.origin, {
    width: 800,
    height: 600,
  });
  try {
    return (await readState(context, runtime.origin + "/registry")).state
      .registry!;
  } finally {
    await context.close();
  }
}

function checkArea(root: Pick<RootInfo, "width" | "height">, scale: number) {
  const width = Math.round(root.width * scale);
  const height = Math.round(root.height * scale);
  if (
    width < 1 ||
    height < 1 ||
    width * height > 64_000_000 ||
    width > 32_767 ||
    height > 32_767 ||
    root.width > 32_767 ||
    root.height > 32_767
  ) {
    throw new Error(
      "Artboard capture must fit within 64 megapixels and 1–32767 pixels per edge.",
    );
  }
}

async function withFrame<T>(
  runtime: Runtime,
  target: {
    page: Pick<PageInfo, "projectId" | "id">;
    root: Pick<RootInfo, "id" | "width" | "height">;
    variant?: string;
  },
  scale: number,
  run: (frame: Awaited<ReturnType<typeof readState>>) => Promise<T>,
  timed = false,
) {
  checkArea(target.root, scale);
  const context = await createContext(
    runtime.browser,
    runtime.origin,
    target.root,
    scale,
    timed ? "no-preference" : "reduce",
  );
  try {
    const frame = await readState(
      context,
      renderUrl(
        runtime.origin,
        target.page,
        target.root,
        timed ? "clock" : true,
        target.variant,
      ),
    );
    if (frame.errors.length) throw new Error(frame.errors.join("\n"));
    const result = await run(frame);
    if (frame.errors.length) throw new Error(frame.errors.join("\n"));
    return result;
  } finally {
    await context.close();
  }
}

function artboards(pages: PageInfo[]): Artboard[] {
  return pages.flatMap((page) =>
    page.frames.map((root) => ({
      page,
      root,
      variant: root.activeVariant,
      selector: `${page.projectId}/${page.id}/${root.id}`,
    })),
  );
}

async function inspect(runtime: Runtime, frames: Artboard[]) {
  return mapConcurrent(frames, runtime.config.concurrency, async (frame) => {
    try {
      const nestedFrames = await withFrame(
        runtime,
        frame,
        1,
        async ({ state }) => state.nested ?? [],
      );
      return { frame: { ...frame, nestedFrames } };
    } catch (error) {
      return { frame, error: diagnostic("RENDER_FAILED", error, frame) };
    }
  });
}

export function inspectProject(
  project: string,
  check = false,
  selector?: string,
  nested = true,
): Promise<RegistryReport> {
  return withRuntime(project, async (runtime) => {
    const report = await registry(runtime);
    if (!check && !nested) return report;
    const selection = selector ? { frame: [selector] } : {};
    const frames = selectedArtboards(report.projects, selection, report.errors);
    const inspections =
      check && !selector
        ? frames.flatMap(
            (frame) =>
              frame.root.variants?.map(({ id }) => ({
                ...frame,
                variant: id,
                selector: `${frame.selector}@${id}`,
              })) ?? [frame],
          )
        : frames;
    const timelines: Artboard[] = [];
    for (const { frame, error } of await inspect(runtime, inspections)) {
      if (error) {
        report.errors.push(selector ? { ...error, selector } : error);
        continue;
      }
      if (frame.variant === frame.root.activeVariant)
        frame.root.nested = frame.nestedFrames;
      if (!check) continue;
      if (frame.root.timeline) timelines.push(frame);
      const nestedFrames = selector
        ? selectTargets(frame, selection, report.errors).flatMap(
            ({ nested }) => (nested ? [nested] : (frame.nestedFrames ?? [])),
          )
        : (frame.nestedFrames ?? []);
      for (const nested of nestedFrames) {
        if (nested.exportError) {
          report.errors.push(
            diagnostic("NESTED_BOUNDS", nested.exportError, {
              ...frame,
              nested,
              selector: frame.selector + "/" + nested.id,
            }),
          );
        }
      }
    }
    const failures = await mapConcurrent(
      timelines,
      runtime.config.concurrency,
      async (frame) => {
        try {
          await withFrame(
            runtime,
            frame,
            1,
            async ({ page }) => {
              const player = await openPlayer(page);
              await player.seek(player.duration);
            },
            true,
          );
        } catch (error) {
          return diagnostic("TIMELINE_FAILED", error, frame);
        }
      },
    );
    report.errors.push(...failures.filter((error) => error !== undefined));
    return report;
  });
}

function selectedArtboards(
  projects: ProjectInfo[],
  options: ExportOptions,
  errors: Diagnostic[],
) {
  const pages = projects.flatMap(({ pages }) => pages);
  const frames = artboards(pages);
  if (options.frame?.length) {
    const bySelector = new Map(frames.map((frame) => [frame.selector, frame]));
    const selected = new Map<Artboard, Map<string, Artboard>>();
    for (const selector of options.frame) {
      const { project, page, frame, variant } = splitFrameSelector(selector);
      const base = bySelector.get(`${project}/${page}/${frame}`);
      if (
        !base ||
        (variant && !base.root.variants?.some(({ id }) => id === variant))
      ) {
        errors.push({
          code: base ? "UNKNOWN_VARIANT" : "UNKNOWN_FRAME",
          selector,
          message: base
            ? `Unknown variant: ${selector}`
            : `Unknown frame: ${selector}`,
        });
        continue;
      }
      const key = variant ? `${base.selector}@${variant}` : base.selector;
      const artboards = selected.get(base) ?? new Map<string, Artboard>();
      artboards.set(key, {
        ...base,
        selector: key,
        variant: variant ?? base.variant,
      });
      selected.set(base, artboards);
    }
    return frames.flatMap((frame) => [
      ...(selected.get(frame)?.values() ?? []),
    ]);
  }
  if (options.project) {
    if (!projects.some(({ id }) => id === options.project)) {
      errors.push({
        code: "UNKNOWN_PROJECT",
        message: `Unknown project: ${options.project}`,
      });
    }
    return frames.filter(({ page }) => page.projectId === options.project);
  }
  if (!options.page) return frames;
  const pageSelector = (page: PageInfo) => `${page.projectId}/${page.id}`;
  if (!pages.some((page) => pageSelector(page) === options.page)) {
    errors.push({
      code: "UNKNOWN_PAGE",
      message: `Unknown page: ${options.page}`,
    });
  }
  return frames.filter(({ page }) => pageSelector(page) === options.page);
}

function selectTargets(
  frame: Artboard,
  options: ExportOptions,
  errors: Diagnostic[],
): Target[] {
  const target = (nested: NestedInfo): Target => ({
    ...frame,
    nested,
    selector: `${frame.selector}/${nested.id}`,
  });
  if (!options.frame?.length) {
    return [
      frame,
      ...(frame.nestedFrames ?? [])
        .filter((nested) => nested.exports?.length)
        .map(target),
    ];
  }
  return options.frame
    .filter(
      (selector) =>
        selector === frame.selector ||
        selector.startsWith(frame.selector + "/"),
    )
    .flatMap((selector) => {
      if (selector === frame.selector) return [frame];
      const id = selector.split("/")[3];
      const nested = frame.nestedFrames?.find((entry) => entry.id === id);
      if (nested) return [target(nested)];
      errors.push(
        diagnostic("UNKNOWN_FRAME", `Unknown frame: ${selector}`, {
          ...frame,
          selector,
        }),
      );
      return [];
    });
}

function planJobs(
  targets: Target[],
  options: ExportOptions,
  config: Runtime["config"],
  errors: Diagnostic[],
  blocked?: PlannedExport[],
) {
  const override = resolvePreset(options, config.export);
  const jobs = new Map<string, Job[]>();
  for (const target of targets) {
    const { root, nested, selector, page } = target;
    const configured = (nested ?? root).exports;
    for (const preset of override
      ? [override]
      : configured?.length
        ? configured
        : [config.export]) {
      const name = exportFilename(config, selector, preset);
      const path = name.toLowerCase();
      const declaration = targetDeclaration(target);
      const job = {
        selector,
        variant: target.variant,
        source: declaration?.file ?? page.source,
        declaration,
        width: root.width,
        height: root.height,
        bounds: nested && {
          x: nested.x,
          y: nested.y,
          width: nested.width,
          height: nested.height,
        },
        preset,
      };
      if (nested && (preset.strip || isVideo(preset.format))) {
        const message = "Export the artboard for video and film strips.";
        errors.push(diagnostic("UNSUPPORTED_EXPORT", message, target));
        blocked?.push(planEntry(job, name, "blocked", message));
        continue;
      }
      if (nested?.exportError) {
        errors.push(diagnostic("NESTED_BOUNDS", nested.exportError, target));
        blocked?.push(planEntry(job, name, "blocked", nested.exportError));
        continue;
      }
      const matching = jobs.get(path);
      if (matching) matching.push(job);
      else jobs.set(path, [job]);
    }
  }
  return [...jobs.values()].flatMap(([job, ...duplicates]) => {
    if (!duplicates.length) return [job];
    const message = `Multiple exports resolve to ${exportFilename(config, job.selector, job.preset)}`;
    errors.push({
      code: "OUTPUT_COLLISION",
      message,
      selector: job.selector,
      source: job.source,
      declaration: job.declaration,
    });
    for (const conflict of [job, ...duplicates])
      blocked?.push(
        planEntry(
          conflict,
          exportFilename(config, conflict.selector, conflict.preset),
          "blocked",
          message,
        ),
      );
    return [];
  });
}

function cropDimensions(
  { width, height }: { width: number; height: number },
  scale: number,
  bounds?: Job["bounds"],
) {
  const left = bounds ? Math.max(0, Math.floor(bounds.x * scale)) : 0;
  const top = bounds ? Math.max(0, Math.floor(bounds.y * scale)) : 0;
  const right = bounds
    ? Math.min(width, Math.ceil((bounds.x + bounds.width) * scale))
    : width;
  const bottom = bounds
    ? Math.min(height, Math.ceil((bounds.y + bounds.height) * scale))
    : height;
  return { left, top, width: right - left, height: bottom - top };
}

function planEntry(
  job: Job,
  path: string,
  status: PlannedExport["status"],
  error?: string,
  bounds = job.bounds,
): PlannedExport {
  const { selector, variant, preset } = job;
  const { scale, format } = preset;
  const size = {
    width: Math.round(job.width * scale),
    height: Math.round(job.height * scale),
  };
  const { width, height } = isVideo(format)
    ? videoSize(size)
    : preset.strip
      ? stripLayout(size, preset.strip)
      : cropDimensions(size, scale, bounds);
  return {
    selector,
    variant,
    path,
    width: Math.max(width, 0),
    height: Math.max(height, 0),
    scale,
    format,
    status,
    error,
  };
}

function isTimed({ format, at, strip }: ExportPreset) {
  return isVideo(format) || at !== undefined || strip !== undefined;
}

async function withJob<T>(
  runtime: Runtime,
  job: Job,
  run: (
    frame: Awaited<ReturnType<typeof readState>>,
    bounds?: NestedInfo,
  ) => Promise<T>,
) {
  const { project, page, frame, nested } = splitFrameSelector(job.selector);
  const target = {
    variant: job.variant,
    page: { projectId: project, id: page },
    root: { id: frame, width: job.width, height: job.height },
  };
  const { at } = job.preset;
  return withFrame(
    runtime,
    target,
    job.preset.scale,
    async (render) => {
      if (at !== undefined) {
        await (await openPlayer(render.page)).seek(at);
        render.state = (await render.page.evaluate(
          () => window.designkitRender,
        ))!;
      }
      const bounds = nested
        ? render.state.nested?.find(({ id }) => id === nested)
        : undefined;
      if (nested && !bounds)
        throw new Error(
          at === undefined
            ? "Nested frame disappeared at capture scale."
            : "Nested frame is not present at this moment.",
        );
      if (bounds?.exportError) throw new Error(bounds.exportError);
      return run(render, bounds);
    },
    isTimed(job.preset),
  );
}

async function capture(runtime: Runtime, job: Job) {
  const {
    scale,
    format,
    quality = 95,
    transparent = format !== "jpeg",
  } = job.preset;
  return withJob(runtime, job, async ({ page }, bounds) => {
    if (isVideo(format))
      return captureVideo(runtime.browser, runtime.origin, page, job);
    const png = job.preset.strip
      ? await captureStrip(page, job)
      : await page.screenshot({
          omitBackground: transparent,
          animations: isTimed(job.preset) ? "allow" : "disabled",
          timeout: 15_000,
        });
    const pipeline = sharp(png);
    const metadata = await pipeline.metadata();
    const crop = cropDimensions(metadata, scale, bounds);
    if (bounds) pipeline.extract(crop);
    if (!transparent) pipeline.flatten({ background: "#ffffff" });
    if (format === "webp") pipeline.webp({ quality });
    if (format === "jpeg") pipeline.jpeg({ quality });
    const buffer =
      format === "png" && !bounds && transparent
        ? png
        : await pipeline.toBuffer();
    return { buffer, width: crop.width, height: crop.height };
  });
}

export async function exportProject(
  project: string,
  options: ExportOptions,
  existing?: Session,
  config = existing?.config,
  handleSIGINT = true,
): Promise<ExportReport> {
  validateSelection(options);
  const settings = config ?? (await loadProject(project));
  const { root } = settings;
  const [inputs, manifest] = await Promise.all([
    projectFingerprint(settings),
    loadExportManifest(settings),
  ]);
  const override = resolvePreset(options, settings.export);
  const key = JSON.stringify([
    settings.output,
    options.project,
    options.page,
    options.frame?.length ? options.frame : null,
    override && presetKey(override),
  ]);
  const saved = manifest.plans[key];
  const report: ExportReport = {
    files: [],
    errors: [],
    ...(options.dryRun ? { plan: [] } : {}),
  };
  const force = options.force || options.overwrite;

  async function runJobs(jobs: Job[], runtime?: Runtime, savePlan = false) {
    const successful = new Map<string, ExportedFile>();
    const preview = report.plan && new Map<Job, PlannedExport>();
    const pending: {
      job: Job;
      name: string;
      absolute: string;
      replace: boolean;
      legacy: boolean;
    }[] = [];
    for (const job of jobs) {
      const { selector, preset, source, declaration } = job;
      const name = exportFilename(settings, selector, preset);
      try {
        checkArea(job, preset.scale);
        if (isVideo(preset.format))
          videoSize({
            width: Math.round(job.width * preset.scale),
            height: Math.round(job.height * preset.scale),
          });
        const absolute = await outputPath(root, name, true, false);
        const cached = manifest.files[name];
        const tracked =
          cached?.selector === selector && cached.path === name
            ? cached
            : undefined;
        const legacy =
          !tracked && (await legacyExportRecord(absolute, name, selector));
        if (
          !force &&
          inputs &&
          tracked?.inputs === inputs &&
          tracked.variant === job.variant &&
          presetKey(tracked.preset) === presetKey(preset) &&
          (await fileHash(absolute).catch(() => undefined)) === tracked.image
        ) {
          preview?.set(job, {
            ...planEntry(job, name, "reuse"),
            width: tracked.width,
            height: tracked.height,
          });
          successful.set(name, {
            selector,
            variant: job.variant,
            path: name,
            width: tracked.width,
            height: tracked.height,
            format: preset.format,
            scale: preset.scale,
            status: "cached",
          });
          continue;
        }
        const replace = Boolean(force || tracked || legacy);
        if (!replace) await outputPath(root, name, false, false);
        pending.push({ job, name, absolute, replace, legacy: Boolean(legacy) });
      } catch (error) {
        const issue = diagnostic("OUTPUT_PREFLIGHT", error);
        preview?.set(job, planEntry(job, name, "blocked", issue.message));
        report.errors.push({
          ...issue,
          selector,
          source,
          declaration,
          ...(error instanceof OutputExistsError ? { existingPath: name } : {}),
        });
      }
    }

    if (preview && report.plan) {
      const scaledNested = pending.filter(
        ({ job }) => job.bounds && job.preset.scale !== 1,
      );
      for (const { job, name } of pending)
        preview.set(job, planEntry(job, name, "render"));
      if (scaledNested.length) {
        const measure = async (runtime: Runtime) =>
          mapConcurrent(
            scaledNested,
            settings.concurrency,
            async ({ job, name }) => {
              try {
                const bounds = await withJob(
                  runtime,
                  job,
                  async (_render, bounds) => bounds,
                );
                preview.set(
                  job,
                  planEntry(job, name, "render", undefined, bounds),
                );
              } catch (error) {
                const issue = diagnostic("CAPTURE_FAILED", error);
                preview.set(
                  job,
                  planEntry(job, name, "blocked", issue.message),
                );
                return {
                  ...issue,
                  selector: job.selector,
                  source: job.source,
                  declaration: job.declaration,
                };
              }
            },
          );
        const errors = runtime
          ? await measure(runtime)
          : await withRuntime(
              project,
              measure,
              existing,
              settings,
              handleSIGINT,
            );
        report.errors.push(...errors.filter((error) => error !== undefined));
      }
      report.plan.push(...jobs.map((job) => preview.get(job)!));
      return report;
    }

    const records: ExportRecord[] = [];
    const migrated: string[] = [];
    async function render(runtime: Runtime) {
      const outcomes = await mapConcurrent(
        pending,
        settings.concurrency,
        async ({ job, name, absolute, replace, legacy }) => {
          try {
            const { buffer, width, height } = await capture(runtime, job);
            const checked = await outputPath(root, name, replace);
            if (checked !== absolute)
              throw new Error("Output path changed during capture.");
            await writeOutput(absolute, buffer, replace);
            const record: ExportRecord = {
              selector: job.selector,
              variant: job.variant,
              path: name,
              width,
              height,
              preset: job.preset,
              inputs: null,
              image: createHash("sha256").update(buffer).digest("hex"),
              exportedAt: new Date().toISOString(),
            };
            return {
              record,
              sidecar: legacy ? absolute + ".designkit.json" : undefined,
            };
          } catch (error) {
            return {
              error: {
                ...diagnostic("CAPTURE_FAILED", error),
                selector: job.selector,
                source: job.source,
                declaration: job.declaration,
              },
            };
          }
        },
      );
      for (const { record, sidecar, error } of outcomes) {
        if (error) report.errors.push(error);
        if (!record) continue;
        records.push(record);
        if (sidecar) migrated.push(sidecar);
        const { path, selector, variant, width, height, preset } = record;
        successful.set(path, {
          path,
          selector,
          variant,
          width,
          height,
          format: preset.format,
          scale: preset.scale,
          status: "rendered",
        });
      }
    }

    if (pending.length) {
      if (runtime) await render(runtime);
      else await withRuntime(project, render, existing, settings, handleSIGINT);
    }
    report.files = jobs.flatMap((job) => {
      const file = successful.get(
        exportFilename(settings, job.selector, job.preset),
      );
      return file ? [file] : [];
    });
    if (records.length || savePlan) {
      const stable =
        inputs && inputs === (await projectFingerprint(settings))
          ? inputs
          : undefined;
      for (const record of records) record.inputs = stable ?? null;
      try {
        await saveExportManifest(
          settings,
          records,
          stable && savePlan
            ? { key, plan: { inputs: stable, jobs } }
            : undefined,
        );
        await Promise.all(migrated.map((path) => rm(path, { force: true })));
      } catch (error) {
        report.warnings = [
          `Could not update export cache: ${error instanceof Error ? error.message : String(error)}`,
        ];
      }
    }
    return report;
  }

  if (!force && inputs && saved?.inputs === inputs) return runJobs(saved.jobs);
  return withRuntime(
    project,
    async (runtime) => {
      const discovered = await registry(runtime);
      report.errors.push(...discovered.errors);
      const frames = selectedArtboards(
        discovered.projects,
        options,
        report.errors,
      );
      const inspected = await inspect(runtime, frames);
      const targets = inspected.flatMap(({ frame, error }) => {
        if (!error) return selectTargets(frame, options, report.errors);
        report.errors.push(error);
        return [];
      });
      if (!frames.length && !report.errors.length) {
        report.errors.push({
          code: "NO_FRAMES",
          message:
            "No artboards found. Add a <Frame> inside a <Page> in the DesignKit entry.",
        });
      }
      const jobs = planJobs(
        targets,
        options,
        settings,
        report.errors,
        report.plan,
      );
      return runJobs(
        jobs,
        runtime,
        Boolean(inputs && jobs.length && !report.errors.length),
      );
    },
    existing,
    settings,
    handleSIGINT,
  );
}
