import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rmdir,
} from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { annotationDirectories } from "./thread-types.js";
import { frameSelectorSchema, splitFrameSelector } from "./selection.js";
import { exportPresetSchema, idSchema, isVideo } from "./definitions.js";
import type { ExportPreset } from "./definitions.js";
import { isInside, outputPath, writeOutput } from "./output.js";
import type { LoadedProject } from "./project.js";
import {
  exportCacheDirectories,
  exportCacheDirectory,
  legacyExportCacheDirectory,
} from "./workspace-metadata.js";

export type ExportStatus = {
  path: string;
  status: "unchanged" | "stale" | "unknown";
};

const manifestPath = exportCacheDirectory + "/exports.json";
const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const positiveInteger = z.number().int().positive();
const dimensions = { width: positiveInteger, height: positiveInteger };

export const exportJobSchema = z.object({
  selector: frameSelectorSchema,
  variant: idSchema.optional(),
  source: z.string(),
  declaration: z
    .object({
      file: z.string(),
      line: positiveInteger,
      column: positiveInteger,
    })
    .optional(),
  ...dimensions,
  bounds: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
    })
    .optional(),
  preset: exportPresetSchema,
});
const recordSchema = z.object({
  selector: frameSelectorSchema,
  variant: idSchema.optional(),
  path: z.string(),
  ...dimensions,
  preset: exportPresetSchema,
  inputs: hashSchema.nullable(),
  image: hashSchema,
  exportedAt: z.string(),
});
const planSchema = z.object({
  inputs: hashSchema,
  jobs: z.array(exportJobSchema),
});
const manifestSchema = z.object({
  version: z.literal(2),
  files: z.record(z.string(), recordSchema),
  plans: z.record(z.string(), planSchema),
});
export type ExportRecord = z.infer<typeof recordSchema>;
export type ExportPlan = z.infer<typeof planSchema>;
type ExportManifest = z.infer<typeof manifestSchema>;

function emptyManifest(): ExportManifest {
  return { version: 2, files: {}, plans: {} };
}

function exportStem(output: string, selector: string) {
  const { project, page, frame, variant, nested } =
    splitFrameSelector(selector);
  return variant
    ? join(output, project, page, `${frame}@${variant}`, nested ?? "@frame")
    : join(output, project, page, frame, ...(nested ? [nested] : []));
}

export function exportFilename(
  config: LoadedProject,
  selector: string,
  preset: ExportPreset,
) {
  const { at, strip } = preset;
  const suffix =
    (preset.scale === 1 ? "" : `@${preset.scale}x`) +
    (typeof at === "number" ? `@${at}ms` : at ? `@at-${at}` : "") +
    (strip ? "@strip" : "");
  return portablePath(
    exportStem(config.output, selector) + suffix + "." + preset.format,
  );
}

export function presetKey({
  format,
  scale,
  quality,
  transparent,
  at,
  strip,
  fps,
  duration,
}: ExportPreset) {
  const motion = { at, strip, fps, duration };
  return JSON.stringify([
    format,
    scale,
    quality ?? 95,
    transparent ?? !(format === "jpeg" || isVideo(format)),
    ...(Object.values(motion).some((value) => value !== undefined)
      ? [motion]
      : []),
  ]);
}

export async function fileHash(path: string | URL) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

const portablePath = (path: string) => path.split(sep).join("/");
const excluded = new Set([".git", "node_modules", ".DS_Store"]);

// The running CLI can come from a different checkout than the design workspace.
let rendererFingerprint: Promise<string> | undefined;

async function hashRenderer() {
  const directory = new URL(".", import.meta.url);
  const files = (await readdir(directory)).filter((file) =>
    file.endsWith(".js"),
  );
  const hash = createHash("sha256");
  for (const file of [...files.sort(), "../package.json"]) {
    hash.update(
      JSON.stringify([file, await fileHash(new URL(file, directory))]),
    );
  }
  return hash.digest("hex");
}

export async function projectFingerprint(config: LoadedProject) {
  const { root } = config;
  const output = resolve(root, config.output);
  const metadata = new Set(
    [...exportCacheDirectories, ...annotationDirectories].map((path) =>
      join(root, path),
    ),
  );
  const ignoredFiles = new Set(
    config.cacheIgnore?.map((path) => resolve(root, path)),
  );
  const hash = createHash("sha256");
  async function scan(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const item of entries) {
      const path = join(directory, item.name);
      if (path === output || metadata.has(path) || excluded.has(item.name))
        continue;
      if (item.isDirectory()) await scan(path);
      else if (item.isFile()) {
        if (ignoredFiles.has(path)) continue;
        hash.update(
          JSON.stringify([
            portablePath(relative(root, path)),
            await fileHash(path),
          ]),
        );
      } else if (item.isSymbolicLink()) {
        throw new Error("Project inputs include a symbolic link.");
      }
    }
  }
  try {
    rendererFingerprint ??= hashRenderer();
    hash.update(
      JSON.stringify([
        config.entry,
        config.export,
        config.cacheIgnore,
        process.platform,
        process.arch,
        process.versions.node,
        await rendererFingerprint,
      ]),
    );
    await scan(root);
    return hash.digest("hex");
  } catch {
    return undefined;
  }
}

export async function readManifestAt(
  path: string,
): Promise<ExportManifest | undefined> {
  try {
    if (!(await lstat(path)).isFile() || (await realpath(path)) !== path)
      throw new Error("Unsafe export cache manifest.");
    return manifestSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function readManifest(config: LoadedProject) {
  return (
    (await readManifestAt(join(config.root, manifestPath))) ??
    (await readManifestAt(
      join(config.root, legacyExportCacheDirectory, "exports.json"),
    )) ??
    emptyManifest()
  );
}

export function loadExportManifest(config: LoadedProject) {
  return readManifest(config).catch(() => emptyManifest());
}

const legacySchema = recordSchema.extend({ version: z.literal(1) });

export async function legacyExportRecord(
  absolute: string,
  path: string,
  selector: string,
) {
  const sidecar = absolute + ".designkit.json";
  try {
    const info = await lstat(sidecar);
    if (!info.isFile() || info.size > 8192) return;
    const record = legacySchema.parse(
      JSON.parse(await readFile(sidecar, "utf8")),
    );
    if (record.path === path && record.selector === selector) return record;
  } catch {
    return undefined;
  }
}

export async function saveExportManifest(
  config: LoadedProject,
  records: ExportRecord[],
  request?: { key: string; plan: ExportPlan },
) {
  const path = await outputPath(config.root, manifestPath, true);
  const lock = path + ".lock";
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || attempt >= 40)
        throw error;
      await setTimeout(25);
    }
  }
  try {
    const manifest = await readManifest(config);
    for (const record of records) manifest.files[record.path] = record;
    if (request) {
      manifest.plans = Object.fromEntries(
        Object.entries(manifest.plans).filter(
          ([key, plan]) =>
            key !== request.key && plan.inputs === request.plan.inputs,
        ),
      );
      manifest.plans[request.key] = request.plan;
      manifest.plans = Object.fromEntries(
        Object.entries(manifest.plans).slice(-64),
      );
    }
    await writeOutput(
      path,
      Buffer.from(JSON.stringify(manifest, null, 2) + "\n"),
      true,
    );
  } finally {
    await rmdir(lock);
  }
}

export async function readExportStatus(
  config: LoadedProject,
  selection: string | string[],
): Promise<ExportStatus[]> {
  let snapshot: ReturnType<typeof readSnapshot> | undefined;
  function readSnapshot() {
    return Promise.all([
      projectFingerprint(config),
      loadExportManifest(config),
    ]);
  }
  const selectors = typeof selection === "string" ? [selection] : selection;
  return (
    await Promise.all(
      selectors.map((selector) =>
        readFrameExportStatus(
          config,
          selector,
          () => (snapshot ??= readSnapshot()),
        ),
      ),
    )
  ).flat();
}

async function readFrameExportStatus(
  config: LoadedProject,
  selector: string,
  getSnapshot: () => Promise<[string | undefined, ExportManifest]>,
): Promise<ExportStatus[]> {
  const stem = resolve(config.root, exportStem(config.output, selector));
  const directory = dirname(stem);
  if (!isInside(config.root, directory)) return [];
  const entries = await realpath(directory).then(
    (path) =>
      path === directory ? readdir(path, { withFileTypes: true }) : [],
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  const prefix = basename(stem);
  const paths = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.startsWith(prefix) &&
        /^(?:@\d+(?:\.\d+)?x)?(?:@\d+ms|@at-[\w-]+|@strip)?\.(?:png|jpeg|webp|webm|mp4)$/.test(
          entry.name.slice(prefix.length),
        ),
    )
    .map((entry) => join(directory, entry.name))
    .sort();
  if (!paths.length) return [];
  const [inputs, manifest] = await getSnapshot();
  return Promise.all(
    paths.map(async (absolute) => {
      let status: ExportStatus["status"] = "unknown";
      const path = portablePath(relative(config.root, absolute));
      const metadata =
        manifest.files[path] ??
        (await legacyExportRecord(absolute, path, selector));
      if (
        metadata?.selector === selector &&
        metadata.path === path &&
        metadata.inputs &&
        inputs &&
        (await fileHash(absolute).catch(() => undefined)) === metadata.image
      )
        status = metadata.inputs === inputs ? "unchanged" : "stale";
      return { path, status };
    }),
  );
}
