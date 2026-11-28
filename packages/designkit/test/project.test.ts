import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { loadProject } from "../src/project.js";

let scratch: string;
let project: string;

beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designkit-config-"));
  project = join(scratch, "project");
  await mkdir(project);
});

afterEach(async () => {
  await rm(scratch, { force: true, recursive: true });
});

async function config(source: string) {
  await writeFile(join(project, "designkit.config.ts"), source);
}

test("uses portable defaults without a config file", async () => {
  expect(await loadProject(project)).toEqual({
    root: await realpath(project),
    designs: "designs/**/*.design.tsx",
    output: "output",
    studio: {},
    export: { format: "png", scale: 1 },
    concurrency: 2,
    globalCss: undefined,
  });
});

test("loads TypeScript config and resolves stylesheet inside the project", async () => {
  await writeFile(
    join(project, "settings.ts"),
    "export const concurrency: number = 3;",
  );
  await writeFile(join(project, "global.css"), ":root { color: green; }");
  await config(`
    import { concurrency } from './settings';
    export default {
      designs: 'assets/**/*.design.tsx',
      output: 'generated\\\\images',
      globalCss: 'global.css',
      studio: { port: 4173 },
      export: { format: 'jpeg', quality: 83 },
      concurrency
    };
  `);
  const root = await realpath(project);
  expect(await loadProject(project)).toEqual({
    root,
    designs: "assets/**/*.design.tsx",
    output: "generated/images",
    globalCss: join(root, "global.css"),
    studio: { port: 4173 },
    export: { format: "jpeg", quality: 83, scale: 1 },
    concurrency: 3,
  });
});

test.each([
  { output: "../elsewhere" },
  { output: "." },
  { output: "D:\\elsewhere" },
  { designs: "/elsewhere/**/*.design.tsx" },
  { studio: { host: "0.0.0.0" } },
  { studio: { port: 65536 } },
  { export: { format: "jpeg", transparent: true } },
  { concurrency: 0 },
])("rejects invalid config %j with the source filename", async (settings) => {
  await config(`export default ${JSON.stringify(settings)};`);
  await expect(loadProject(project)).rejects.toThrow("designkit.config.ts");
});

test("rejects a stylesheet symlink to a directory outside the project", async () => {
  const other = join(scratch, "other");
  await mkdir(other);
  await writeFile(join(other, "global.css"), ":root { color: red; }");
  await symlink(other, join(project, "linked"), "junction");
  await config("export default { globalCss: 'linked/global.css' };");
  await expect(loadProject(project)).rejects.toThrow(
    "Expected a file inside the project",
  );
});
