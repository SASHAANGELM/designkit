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
import { resolvePreset, validateSelection } from "./selection.js";
import type { ExportOptions } from "./selection.js";
import { startServer } from "./server.js";
import { loadProject } from "./project.js";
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
}
interface Target extends Artboard {
  nested?: NestedInfo;
}
type Job = ExportPlan["jobs"][number];
export interface ExportedFile {
  selector: string;
  path: string;
  width: number;
  height: number;
  format: string;
  scale: number;
  status: "rendered" | "cached";
}
export interface ExportReport {
  files: ExportedFile[];
  errors: (Diagnostic & { existingPath?: string })[];
  warnings?: string[];
}

const diagnostic = (
  code: string,
  error: unknown,
  target?: Target,
): Diagnostic => {
  const declaration = target?.nested?.declaration ?? target?.root.declaration;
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
  capture = false,
) {
  const url = new URL(
    `/render/${page.projectId}/${page.id}/${frame.id}`,
    origin,
  );
  if (capture) url.searchParams.set("static", "1");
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
  },
  scale: number,
  run: (frame: Awaited<ReturnType<typeof readState>>) => Promise<T>,
) {
  checkArea(target.root, scale);
  const context = await createContext(
    runtime.browser,
    runtime.origin,
    target.root,
    scale,
  );
  try {
    const frame = await readState(
      context,
      renderUrl(runtime.origin, target.page, target.root, true),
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
      selector: `${page.projectId}/${page.id}/${root.id}`,
    })),
  );
}

async function inspect(runtime: Runtime, frames: Artboard[]) {
  return mapConcurrent(frames, runtime.config.concurrency, async (frame) => {
    try {
      frame.root.nested = await withFrame(
        runtime,
        frame,
        1,
        async ({ state }) => state.nested ?? [],
      );
      return { frame };
    } catch (error) {
      return { frame, error: diagnostic("RENDER_FAILED", error, frame) };
    }
  });
}

export function inspectProject(
  project: string,
  check = false,
): Promise<RegistryReport> {
  return withRuntime(project, async (runtime) => {
    const report = await registry(runtime);
    for (const { frame, error } of await inspect(
      runtime,
      artboards(report.projects.flatMap(({ pages }) => pages)),
    )) {
      if (error) report.errors.push(error);
      if (!check) continue;
      for (const nested of frame.root.nested ?? []) {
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
    const selected = new Set<string>();
    for (const selector of options.frame) {
      const root = selector.split("/").slice(0, 3).join("/");
      if (frames.some((frame) => frame.selector === root)) selected.add(root);
      else
        errors.push({
          code: "UNKNOWN_FRAME",
          selector,
          message: `Unknown frame: ${selector}`,
        });
    }
    return frames.filter(({ selector }) => selected.has(selector));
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
      ...(frame.root.nested ?? [])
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
      const nested = frame.root.nested?.find((entry) => entry.id === id);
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
      if (nested?.exportError) {
        errors.push(diagnostic("NESTED_BOUNDS", nested.exportError, target));
        continue;
      }
      const path = exportFilename(config, selector, preset).toLowerCase();
      const declaration = nested?.declaration ?? root.declaration;
      const job = {
        selector,
        source: declaration?.file ?? page.source,
        declaration,
        width: root.width,
        height: root.height,
        preset,
      };
      const matching = jobs.get(path);
      if (matching) matching.push(job);
      else jobs.set(path, [job]);
    }
  }
  return [...jobs.values()].flatMap(([job, ...duplicates]) => {
    if (!duplicates.length) return [job];
    errors.push({
      code: "OUTPUT_COLLISION",
      message: `Multiple exports resolve to ${exportFilename(config, job.selector, job.preset)}`,
      selector: job.selector,
      source: job.source,
      declaration: job.declaration,
    });
    return [];
  });
}

async function capture(runtime: Runtime, job: Job) {
  const {
    scale,
    format,
    quality = 95,
    transparent = format !== "jpeg",
  } = job.preset;
  const [projectId, pageId, rootId, nestedId] = job.selector.split("/");
  const target = {
    page: { projectId, id: pageId },
    root: { id: rootId, width: job.width, height: job.height },
  };
  return withFrame(runtime, target, scale, async ({ page, state }) => {
    const bounds = nestedId
      ? state.nested?.find(({ id }) => id === nestedId)
      : undefined;
    if (nestedId && !bounds)
      throw new Error("Nested frame disappeared at capture scale.");
    if (bounds?.exportError) throw new Error(bounds.exportError);
    const png = await page.screenshot({
      omitBackground: transparent,
      animations: "disabled",
      timeout: 15_000,
    });
    const pipeline = sharp(png);
    const metadata = await pipeline.metadata();
    const width = metadata.width;
    const height = metadata.height;
    const left = bounds ? Math.max(0, Math.floor(bounds.x * scale)) : 0;
    const top = bounds ? Math.max(0, Math.floor(bounds.y * scale)) : 0;
    const right = bounds
      ? Math.min(width, Math.ceil((bounds.x + bounds.width) * scale))
      : width;
    const bottom = bounds
      ? Math.min(height, Math.ceil((bounds.y + bounds.height) * scale))
      : height;
    if (bounds)
      pipeline.extract({
        left,
        top,
        width: right - left,
        height: bottom - top,
      });
    if (!transparent) pipeline.flatten({ background: "#ffffff" });
    if (format === "webp") pipeline.webp({ quality });
    if (format === "jpeg") pipeline.jpeg({ quality });
    const buffer =
      format === "png" && !bounds && transparent
        ? png
        : await pipeline.toBuffer();
    return { buffer, width: right - left, height: bottom - top };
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
  const report: ExportReport = { files: [], errors: [] };
  const force = options.force || options.overwrite;

  async function runJobs(jobs: Job[], runtime?: Runtime, savePlan = false) {
    const successful = new Map<string, ExportedFile>();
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
        const absolute = await outputPath(root, name, true);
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
          presetKey(tracked.preset) === presetKey(preset) &&
          (await fileHash(absolute).catch(() => undefined)) === tracked.image
        ) {
          successful.set(name, {
            selector,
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
        if (!replace) await outputPath(root, name);
        pending.push({ job, name, absolute, replace, legacy: Boolean(legacy) });
      } catch (error) {
        report.errors.push({
          ...diagnostic("OUTPUT_PREFLIGHT", error),
          selector,
          source,
          declaration,
          ...(error instanceof OutputExistsError ? { existingPath: name } : {}),
        });
      }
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
        const { path, selector, width, height, preset } = record;
        successful.set(path, {
          path,
          selector,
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
      const jobs = planJobs(targets, options, settings, report.errors);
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
