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
  if (!file) return result;
  if (!file.isFile()) {
    throw new Error(`Expected a regular file for ${configFile} in ${root}.`);
  }

  const original = await readFile(path, "utf8");
  let updated = original;
  for (const { id, description, before, from, to } of migrations) {
    if (updated.replaceAll("\r\n", "\n").trim() !== before) continue;
    updated = updated.replace(from, to);
    changes.push({ id, file: configFile, description });
  }
  if (!changes.length) return result;

  const output = await fileInfo(join(root, "output"));
  if (output && !output.isDirectory()) {
    throw new Error(
      `Expected output/ in ${root} to be a regular directory or absent.`,
    );
  }
  if (!apply) return result;

  const temporary = await mkdtemp(join(root, ".designkit-migrate-"));
  try {
    const replacement = join(temporary, configFile);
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
        `${configFile} changed during migration. Run migrate again to review it.`,
      );
    }
    await rename(replacement, path);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
  return result;
}
