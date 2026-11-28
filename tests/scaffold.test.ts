import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { scaffoldProject } from "../packages/designkit/src/scaffold.js";

const sdkManifest = new URL(
  "../packages/designkit/package.json",
  import.meta.url,
);

let scratch: string;

beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designkit-scaffold-"));
});

afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

test("creates a self-contained starter project in a new directory", async () => {
  const project = join(scratch, "My designs");
  const result = await scaffoldProject(project, { mode: "create" });
  expect(result.root).toBe(await realpath(project));
  expect(result.skipped).toEqual([]);
  expect(result.created).toEqual(
    expect.arrayContaining([
      ".gitignore",
      "AGENTS.md",
      "README.md",
      "designkit.config.ts",
      "designkit.root.tsx",
      "package.json",
      "tsconfig.json",
      "designs/social.design.tsx",
      "styles/social.css",
      "assets/orbit.svg",
      "assets/space-grotesk-latin-700-normal.woff2",
      "assets/space-grotesk-OFL.txt",
      "assets/designkit-starter-MIT.txt",
    ]),
  );
  expect(await readFile(join(project, ".gitignore"), "utf8")).toContain(
    "output/",
  );
  const { name, version } = JSON.parse(await readFile(sdkManifest, "utf8"));
  expect(
    JSON.parse(await readFile(join(project, "package.json"), "utf8")),
  ).toMatchObject({
    private: true,
    scripts: { studio: "designkit studio", export: "designkit export" },
    dependencies: { [name]: version },
  });
  expect(
    (
      await readFile(
        join(project, "assets", "space-grotesk-latin-700-normal.woff2"),
      )
    )
      .subarray(0, 4)
      .toString(),
  ).toBe("wOF2");
});

test("requires an empty directory for create and leaves existing files intact", async () => {
  const project = join(scratch, "project");
  await mkdir(project);
  await writeFile(join(project, "README.md"), "Existing content\n");
  await expect(scaffoldProject(project, { mode: "create" })).rejects.toThrow(
    "not empty",
  );
  expect(await readdir(project)).toEqual(["README.md"]);
  expect(await readFile(join(project, "README.md"), "utf8")).toBe(
    "Existing content\n",
  );
});

test("init preserves a project manifest, existing design and user files", async () => {
  const project = join(scratch, "project");
  await mkdir(join(project, "designs"), { recursive: true });
  const existing = {
    "package.json":
      '{ "name": "existing", "scripts": { "build": "echo hi" } }\n',
    "README.md": "# Existing app\n",
    ".gitignore": "*.log\n",
    "designs/social.design.tsx": "// My own artboard\n",
    "designkit.root.tsx": "// My own entry\n",
  };
  for (const [path, source] of Object.entries(existing)) {
    await writeFile(join(project, path), source);
  }
  const initial = await scaffoldProject(project, { mode: "init" });
  expect(initial.created).toContain("assets/orbit.svg");
  expect(initial.skipped).toEqual(Object.keys(existing).sort());
  const second = await scaffoldProject(project, { mode: "init" });
  expect(second.created).toEqual([]);
  expect(second.skipped).toEqual(
    [...initial.created, ...initial.skipped].sort(),
  );
  for (const [path, source] of Object.entries(existing)) {
    expect(await readFile(join(project, path), "utf8")).toBe(source);
  }
});

test("init skips template files beneath a linked directory", async () => {
  const project = join(scratch, "project");
  const other = join(scratch, "other");
  await mkdir(project);
  await mkdir(other);
  await symlink(other, join(project, "assets"), "junction");
  const result = await scaffoldProject(project, { mode: "init" });
  expect(result.created).toContain("designs/social.design.tsx");
  expect(result.skipped).toContain("assets/orbit.svg");
  expect(await readdir(other)).toEqual([]);
});

test("concurrent init calls create each template file once", async () => {
  const project = join(scratch, "project");
  const args = { mode: "init" as const };
  const [first, second] = await Promise.all([
    scaffoldProject(project, args),
    scaffoldProject(project, args),
  ]);
  expect(first.created).toEqual(second.skipped);
  expect(second.created).toEqual(first.skipped);
  expect([...first.created, ...second.created]).toContain("package.json");
});
