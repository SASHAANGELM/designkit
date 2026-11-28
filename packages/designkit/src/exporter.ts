import { join } from "node:path";
import type { Browser } from "playwright";
import sharp from "sharp";
import { createContext, launchBrowser, readState } from "./browser.js";
import type { ExportPreset } from "./definitions.js";
import { outputPath, writeOutput } from "./output.js";
import { resolvePreset, validateSelection } from "./selection.js";
import type { ExportOptions } from "./selection.js";
import { startServer } from "./server.js";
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
interface Job extends Target {
  preset: ExportPreset;
  path: string;
}
export interface ExportedFile {
  selector: string;
  path: string;
  width: number;
  height: number;
  format: string;
  scale: number;
}
export interface ExportReport {
  files: ExportedFile[];
  errors: Diagnostic[];
}

const diagnostic = (
  code: string,
  error: unknown,
  target?: Artboard,
): Diagnostic => ({
  code,
  message: error instanceof Error ? error.message : String(error),
  selector: target?.selector,
  source: target?.page.source,
});

async function withRuntime<T>(
  project: string,
  run: (runtime: Runtime) => Promise<T>,
  existing?: Session,
  config?: Runtime["config"],
) {
  const session = existing ?? (await startServer(project, config));
  try {
    const browser = await launchBrowser();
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
  page: PageInfo,
  frame: RootInfo,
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

function checkArea(root: RootInfo, scale: number) {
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
  target: Artboard,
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
      errors.push({
        code: "UNKNOWN_FRAME",
        selector,
        source: frame.page.source,
        message: `Unknown frame: ${selector}`,
      });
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
  const jobs: Job[] = [];
  const paths = new Map<string, number>();
  for (const target of targets) {
    const { root, nested } = target;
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
      const suffix = preset.scale === 1 ? "" : `@${preset.scale}x`;
      const path =
        join(config.output, ...target.selector.split("/")) +
        suffix +
        "." +
        preset.format;
      const key = path.toLowerCase();
      paths.set(key, (paths.get(key) ?? 0) + 1);
      jobs.push({ ...target, path, preset });
    }
  }
  const collisions = new Set<string>();
  return jobs.filter((job) => {
    const key = job.path.toLowerCase();
    if (paths.get(key) === 1) return true;
    if (!collisions.has(key))
      errors.push(
        diagnostic(
          "OUTPUT_COLLISION",
          `Multiple exports resolve to ${job.path}`,
          job,
        ),
      );
    collisions.add(key);
    return false;
  });
}

async function capture(runtime: Runtime, job: Job) {
  const {
    scale,
    format,
    quality = 95,
    transparent = format !== "jpeg",
  } = job.preset;
  return withFrame(runtime, job, scale, async ({ page, state }) => {
    const bounds =
      job.nested && state.nested?.find(({ id }) => id === job.nested?.id);
    if (job.nested && !bounds)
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
  config?: Runtime["config"],
): Promise<ExportReport> {
  validateSelection(options);
  return withRuntime(
    project,
    async (runtime) => {
      const report: ExportReport = { files: [], errors: [] };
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
      const jobs = planJobs(targets, options, runtime.config, report.errors);
      const prepared: { job: Job; path: string }[] = [];
      for (const job of jobs) {
        try {
          checkArea(job.root, job.preset.scale);
          prepared.push({
            job,
            path: await outputPath(
              runtime.config.root,
              job.path,
              options.overwrite,
            ),
          });
        } catch (error) {
          report.errors.push(diagnostic("OUTPUT_PREFLIGHT", error, job));
        }
      }
      for (const result of await mapConcurrent(
        prepared,
        runtime.config.concurrency,
        async ({ job, path }) => {
          try {
            const { buffer, width, height } = await capture(runtime, job);
            const checked = await outputPath(
              runtime.config.root,
              job.path,
              options.overwrite,
            );
            if (checked !== path)
              throw new Error("Output path changed during capture.");
            await writeOutput(path, buffer, options.overwrite ?? false);
            const { selector, preset } = job;
            return {
              file: {
                selector,
                path: job.path.replaceAll("\\", "/"),
                width,
                height,
                format: preset.format,
                scale: preset.scale,
              },
            };
          } catch (error) {
            return { error: diagnostic("CAPTURE_FAILED", error, job) };
          }
        },
      )) {
        if (result.file) report.files.push(result.file);
        else report.errors.push(result.error);
      }
      return report;
    },
    existing,
    config,
  );
}
