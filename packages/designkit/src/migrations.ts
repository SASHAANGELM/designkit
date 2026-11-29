import {
  chmod,
  lstat,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { readManifestAt } from "./export-metadata.js";
import { outputPath, writeOutput } from "./output.js";
import {
  exportCacheDirectory,
  exportCacheIgnoreRule,
  legacyExportCacheDirectory,
} from "./workspace-metadata.js";

const configFile = "designkit.config.ts";
const migrations = [
  {
    id: "starter-output-directory",
    description:
      "Use output/ for new exports. Existing images stay in outputs/.",
    before: `import type { ProjectConfig } from "@sashaangelm/designkit";

export default {
  entry: "src/designkit.root.tsx",
  output: "outputs",
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;`,
    from: '  output: "outputs",',
    to: '  output: "output",',
  },
];

async function fileInfo(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

export async function migrateProject(directory: string, apply: boolean) {
  const root = await realpath(directory);
  if (!(await lstat(root)).isDirectory()) {
    throw new Error(`Expected a project directory: ${directory}`);
  }
  const path = join(root, configFile);
  const file = await fileInfo(path);
  const changes: { id: string; file: string; description: string }[] = [];
  const result = { root, dryRun: !apply, changes, errors: [] };
  if (file && !file.isFile()) {
    throw new Error(`Expected a regular file for ${configFile} in ${root}.`);
  }

  const original = file && (await readFile(path, "utf8"));
  let updated = original;
  for (const { id, description, before, from, to } of migrations) {
    if (!updated || updated.replaceAll("\r\n", "\n").trim() !== before)
      continue;
    updated = updated.replace(from, to);
    changes.push({ id, file: configFile, description });
  }
  if (updated !== original) {
    const output = await fileInfo(join(root, "output"));
    if (output && !output.isDirectory()) {
      throw new Error(
        `Expected output/ in ${root} to be a regular directory or absent.`,
      );
    }
    if (apply && file && original !== undefined && updated !== undefined)
      await replaceFile(root, configFile, file, original, updated);
  }
  await migrateExportCache(root, apply, changes);
  return result;
}

async function migrateExportCache(
  root: string,
  apply: boolean,
  changes: { id: string; file: string; description: string }[],
) {
  const legacy = await fileInfo(join(root, legacyExportCacheDirectory));
  const current = await fileInfo(join(root, exportCacheDirectory));
  const ignoreName = ".gitignore";
  const ignorePath = join(root, ignoreName);
  const ignore = await fileInfo(ignorePath);
  const original = ignore?.isFile() ? await readFile(ignorePath, "utf8") : "";
  const lines = original.split(/\r?\n/);
  if (
    !legacy &&
    !current &&
    !lines.some(
      (line) =>
        line.replace(/^\//, "").replace(/\/$/, "") ===
        legacyExportCacheDirectory,
    )
  )
    return;
  if (ignore && !ignore.isFile())
    throw new Error("Expected a regular .gitignore file.");
  for (const directory of [
    ".designkit",
    exportCacheDirectory,
    legacyExportCacheDirectory,
  ]) {
    const info = await fileInfo(join(root, directory));
    if (info && !info.isDirectory())
      throw new Error(`Unsafe cache directory: ${directory}`);
  }
  const addIgnore = !lines.includes(exportCacheIgnoreRule);
  const manifest = exportCacheDirectory + "/exports.json";
  const previous =
    legacy && !(await fileInfo(join(root, manifest)))
      ? await readManifestAt(
          join(root, legacyExportCacheDirectory, "exports.json"),
        )
      : undefined;
  if (addIgnore) {
    changes.push({
      id: "ignore-export-cache",
      file: ignoreName,
      description:
        "Ignore .designkit/cache/ and preserve existing ignore rules.",
    });
    if (apply) {
      const newline = original.includes("\r\n") ? "\r\n" : "\n";
      const updated =
        original +
        (original && !original.endsWith("\n") ? newline : "") +
        exportCacheIgnoreRule +
        newline;
      if (ignore)
        await replaceFile(root, ignoreName, ignore, original, updated);
      else
        await writeOutput(
          await outputPath(root, ignoreName),
          Buffer.from(updated),
          false,
        );
    }
  }
  if (previous) {
    changes.push({
      id: "copy-export-cache",
      file: manifest,
      description:
        "Copy the legacy export manifest and preserve existing images.",
    });
    if (apply)
      await writeOutput(
        await outputPath(root, manifest),
        Buffer.from(JSON.stringify(previous, null, 2) + "\n"),
        false,
      );
  }
}

async function replaceFile(
  root: string,
  name: string,
  file: NonNullable<Awaited<ReturnType<typeof fileInfo>>>,
  original: string,
  updated: string,
) {
  const path = join(root, name);
  const temporary = await mkdtemp(join(root, ".designkit-migrate-"));
  try {
    const replacement = join(temporary, name);
    await writeFile(replacement, updated);
    await chmod(replacement, file.mode & 0o777);
    const current = await fileInfo(path);
    if (
      !current?.isFile() ||
      current.dev !== file.dev ||
      current.ino !== file.ino ||
      current.mode !== file.mode ||
      (await readFile(path, "utf8")) !== original
    ) {
      throw new Error(
        `${name} changed during migration. Run migrate again to review it.`,
      );
    }
    await rename(replacement, path);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
