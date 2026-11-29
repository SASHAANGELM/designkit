import { lstat, realpath, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { loadConfigFromFile } from "vite";
import { z } from "zod";
import { exportPresetSchema } from "./definitions.js";
import { isInside } from "./output.js";

const relativePath = z
  .string()
  .min(1)
  .transform((value) => value.replaceAll("\\", "/"))
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !/[:\x00-\x1f]/.test(value) &&
      !value.split("/").includes("..") &&
      value.split("/").some((segment) => segment && segment !== "."),
    "Use a path relative to the project root",
  );

const filePath = relativePath.refine(
  (value) => !/[<>"|?*]/.test(value),
  "Expected a file or directory path without glob characters",
);

const projectSchema = z.strictObject({
  entry: filePath.optional(),
  output: filePath.default("output"),
  globalCss: filePath.optional(),
  studio: z
    .strictObject({ port: z.number().int().min(1).max(65535).optional() })
    .default({}),
  export: exportPresetSchema.default({ format: "png", scale: 1 }),
  cacheIgnore: z.array(filePath).optional(),
  concurrency: z.number().int().min(1).max(8).default(2),
});

export type ProjectConfig = z.input<typeof projectSchema>;
export type LoadedProject = z.output<typeof projectSchema> & {
  root: string;
  entry: string;
};

export async function projectFile(root: string, path: string) {
  const absolute = await realpath(resolve(root, path)).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") throw new Error(`File not found: ${path}`);
      throw error;
    },
  );
  if (!isInside(root, absolute) || !(await stat(absolute)).isFile()) {
    throw new Error(`Expected a file inside the project: ${path}`);
  }
  return absolute;
}

export async function loadProject(project: string): Promise<LoadedProject> {
  const root = await realpath(project);
  if (!(await stat(root)).isDirectory()) {
    throw new Error(`Expected a project directory: ${project}`);
  }
  const filename = "designkit.config.ts";
  const configPath = join(root, filename);
  const existing = await lstat(configPath).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    },
  );

  try {
    const loaded = existing
      ? await loadConfigFromFile(
          { command: "serve", mode: "development" },
          await projectFile(root, filename),
          root,
          "silent",
          undefined,
          "bundle",
        )
      : undefined;
    const config = projectSchema.parse(loaded?.config ?? {});
    let entry = config.entry;
    if (!entry) {
      const hasEntry = async (path: string) =>
        lstat(join(root, path)).then(
          () => true,
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
            return false;
          },
        );
      entry =
        !(await hasEntry("designkit.root.tsx")) &&
        (await hasEntry("src/designkit.root.tsx"))
          ? "src/designkit.root.tsx"
          : "designkit.root.tsx";
    }
    const globalCss =
      config.globalCss && (await projectFile(root, config.globalCss));
    const requiredInputs = [
      filename,
      entry,
      "package.json",
      "package-lock.json",
      "npm-shrinkwrap.json",
      "pnpm-lock.yaml",
      "yarn.lock",
      "bun.lock",
      "bun.lockb",
      "tsconfig.json",
      "jsconfig.json",
    ].map((path) => resolve(root, path));
    if (globalCss) requiredInputs.push(globalCss);
    for (const path of config.cacheIgnore ?? []) {
      if (requiredInputs.includes(resolve(root, path))) {
        throw new Error(
          `cacheIgnore cannot exclude a required render input: ${path}`,
        );
      }
    }
    return { ...config, root, entry, globalCss };
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    throw new Error(`${filename}: ${details}`, { cause: error });
  }
}
