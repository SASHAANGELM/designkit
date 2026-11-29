import { constants } from "node:fs";
import { copyFile, lstat, mkdir, readdir, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("../template", import.meta.url));

export interface ScaffoldResult {
  root: string;
  created: string[];
  skipped: string[];
}

async function entry(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

async function ensureParent(root: string, destination: string) {
  let directory = root;
  for (const segment of relative(root, dirname(destination))
    .split(sep)
    .filter(Boolean)) {
    directory = join(directory, segment);
    await mkdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    if (!(await lstat(directory)).isDirectory()) return false;
  }
  return true;
}

export async function scaffoldProject(
  target: string,
  {
    mode,
    includeSamples = mode === "init",
  }: { mode: "create" | "init"; includeSamples?: boolean },
): Promise<ScaffoldResult> {
  const destination = resolve(target);
  const existing = await entry(destination);
  if (existing && !existing.isDirectory()) {
    throw new Error(`Expected a project directory: ${destination}`);
  }
  if (mode === "create" && existing && (await readdir(destination)).length) {
    throw new Error(
      `Project directory is not empty: ${destination}. Run designkit init inside it to add missing starter files.`,
    );
  }
  await mkdir(destination, { recursive: true });
  if (!(await lstat(destination)).isDirectory()) {
    throw new Error(`Expected a project directory: ${destination}`);
  }
  const root = await realpath(destination);
  const legacyEntry =
    mode === "init" && (await entry(join(root, "designkit.root.tsx")));
  const result: ScaffoldResult = { root, created: [], skipped: [] };
  const entries = await readdir(template, {
    withFileTypes: true,
    recursive: true,
  });
  const sources = entries
    .filter((item) => item.isFile())
    .map((item) =>
      relative(template, join(item.parentPath, item.name)).split(sep).join("/"),
    )
    .sort();

  for (const source of sources) {
    const sample = source.startsWith("samples/");
    const name = sample
      ? source.slice("samples/".length)
      : source === "gitignore.txt"
        ? ".gitignore"
        : source;
    if (
      (sample && !includeSamples) ||
      (includeSamples && source === "src/designkit.root.tsx")
    )
      continue;
    if (
      legacyEntry &&
      (name.startsWith("src/") || name === "designkit.config.ts")
    )
      continue;
    const path = join(root, name);
    if (!(await ensureParent(root, path)) || (await entry(path))) {
      result.skipped.push(name);
      continue;
    }
    try {
      await copyFile(join(template, source), path, constants.COPYFILE_EXCL);
      result.created.push(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      result.skipped.push(name);
    }
  }
  result.created.sort();
  result.skipped.sort();
  return result;
}
