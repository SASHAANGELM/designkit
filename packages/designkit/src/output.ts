import { randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export class OutputExistsError extends Error {
  constructor(name: string) {
    super(
      `Untracked output already exists: ${name} (use --force to replace it)`,
    );
  }
}

export function isInside(root: string, target: string) {
  const rel = relative(root, target);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

export async function outputPath(
  project: string,
  name: string,
  overwrite = false,
  createDirectories = true,
) {
  const root = await realpath(project);
  const full = resolve(root, name);
  if (!isInside(root, full) || full === root)
    throw new Error(`Output must be inside the project: ${name}`);
  const parts = relative(root, full).split(sep);
  for (const part of parts) {
    if (
      /[. ]$|[<>:"|?*\x00-\x1f]|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(
        part,
      )
    ) {
      throw new Error(`Output name is incompatible with Windows: ${part}`);
    }
  }
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part);
    if (createDirectories) {
      await mkdir(parent).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "EEXIST") throw error;
      });
    }
    const info = await lstat(parent).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!info && !createDirectories) break;
    if (!info?.isDirectory() || !isInside(root, await realpath(parent)))
      throw new Error(`Unsafe output directory: ${parent}`);
  }

  const existing = await lstat(full).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (existing && !existing.isFile())
    throw new Error(`Output already exists: ${name}`);
  if (existing && !overwrite) throw new OutputExistsError(name);
  return full;
}

export async function writeOutput(
  target: string,
  bytes: Buffer,
  overwrite: boolean,
) {
  const temporary = join(dirname(target), `.designkit-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, bytes, { flag: "wx" });
    if (overwrite) await rename(temporary, target);
    else await link(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}
