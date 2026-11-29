import { execFile } from "node:child_process";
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
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { scaffoldProject } from "../packages/designkit/src/scaffold.js";

const sdkManifest = new URL(
  "../packages/designkit/package.json",
  import.meta.url,
);
const createCli = fileURLToPath(
  new URL("../packages/create-designkit/dist/index.js", import.meta.url),
);
const exec = promisify(execFile);

let scratch: string;

beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designkit-scaffold-"));
});

afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

async function runCreator(
  options: {
    skipSetup?: boolean;
    failInstall?: boolean;
    samples?: boolean;
  } = {},
) {
  const project = join(scratch, "New design project");
  const npmCalls = join(scratch, "npm-calls.txt");
  const mock = join(scratch, "npm-mock.cjs");
  const windows = process.platform === "win32";
  await writeFile(
    mock,
    `const { appendFileSync, existsSync } = require("node:fs");
    if (!existsSync("src/designkit.root.tsx")) process.exit(7);
    const args = process.argv.slice(2);
    appendFileSync(process.env.DESIGNKIT_TEST_NPM_CALLS, args.join(" ") + "\\n");
    if (process.env.DESIGNKIT_TEST_FAIL_INSTALL && args.includes("install")) process.exit(8);`,
  );
  await writeFile(
    join(scratch, windows ? "npm.cmd" : "npm"),
    windows
      ? '@node "%DESIGNKIT_TEST_NPM%" %*\r\n'
      : '#!/bin/sh\nnode "$DESIGNKIT_TEST_NPM" "$@"\n',
    { mode: 0o755 },
  );
  const args = [createCli, project];
  if (options.skipSetup) args.push("--skip-setup");
  if (options.samples) args.push("--include-samples");
  const result = exec(process.execPath, args, {
    env: {
      ...process.env,
      PATH: `${scratch}${delimiter}${process.env.PATH}`,
      GIT_CONFIG_GLOBAL: join(scratch, "gitconfig"),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Designkit Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Designkit Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid",
      DESIGNKIT_TEST_NPM: mock,
      DESIGNKIT_TEST_NPM_CALLS: npmCalls,
      DESIGNKIT_TEST_FAIL_INSTALL: options.failInstall ? "1" : "",
    },
  });
  return { project, npmCalls, result };
}

test("the initializer installs dependencies, sets up Chromium, and commits a ready project", async () => {
  const { project, npmCalls, result } = await runCreator();
  expect((await result).stdout).toContain("Project ready.");
  expect(await readFile(npmCalls, "utf8")).toBe(
    "--workspaces=false install\n--workspaces=false run setup\n",
  );
  expect(
    (
      await exec("git", ["log", "-1", "--format=%s"], { cwd: project })
    ).stdout.trim(),
  ).toBe("Initial commit");
  expect(await readdir(join(project, "src"))).toEqual(["designkit.root.tsx"]);
});

test("the skip flag creates the project without running npm", async () => {
  const { project, npmCalls, result } = await runCreator({ skipSetup: true });
  await result;
  expect(await readdir(project)).toContain("package.json");
  await expect(readFile(npmCalls)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readdir(project)).not.toContain(".git");
  expect(await readdir(join(project, "src"))).toEqual(["designkit.root.tsx"]);
});

test("includes sample designs when requested", async () => {
  const { project, result } = await runCreator({
    skipSetup: true,
    samples: true,
  });
  await result;
  expect(await readdir(join(project, "src"))).toEqual([
    "assets",
    "designkit.root.tsx",
    "designs",
    "styles",
  ]);
  expect(await readdir(join(project, "src/designs"))).toEqual([
    "assets.d.ts",
    "signal-room.design.tsx",
    "social.design.tsx",
    "switchback.design.tsx",
  ]);
});

test("failed install stops setup and preserves the project for a retry", async () => {
  const { project, npmCalls, result } = await runCreator({ failInstall: true });
  await expect(result).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("npm install && npm run setup"),
    stdout: expect.not.stringContaining("Project ready."),
  });
  expect(await readFile(npmCalls, "utf8")).toBe("--workspaces=false install\n");
  expect(await readdir(project)).toContain("package.json");
});

test("creates a self-contained starter project in a new directory", async () => {
  const project = join(scratch, "My designs");
  const result = await scaffoldProject(project, {
    mode: "create",
    includeSamples: true,
  });
  expect(result.root).toBe(await realpath(project));
  expect(result.skipped).toEqual([]);
  expect(result.created).toEqual(
    expect.arrayContaining([
      ".gitignore",
      "AGENTS.md",
      "README.md",
      "designkit.config.ts",
      "src/designkit.root.tsx",
      "package.json",
      "tsconfig.json",
      "src/designs/social.design.tsx",
      "src/styles/social.css",
      "src/assets/orbit.svg",
      "src/assets/space-grotesk-latin-700-normal.woff2",
      "src/assets/space-grotesk-OFL.txt",
      "src/assets/designkit-starter-MIT.txt",
    ]),
  );
  expect(
    await readFile(join(project, "designkit.config.ts"), "utf8"),
  ).toContain('output: "output"');
  expect(
    (await readFile(join(project, ".gitignore"), "utf8")).split(/\r?\n/),
  ).toContain("output/");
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
        join(project, "src/assets", "space-grotesk-latin-700-normal.woff2"),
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
  expect(initial.created).toEqual(["AGENTS.md", "tsconfig.json"]);
  expect(initial.skipped).toEqual([".gitignore", "README.md", "package.json"]);
  expect(await readdir(project)).not.toContain("designkit.config.ts");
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
  await mkdir(join(project, "src"));
  await symlink(other, join(project, "src/assets"), "junction");
  const result = await scaffoldProject(project, { mode: "init" });
  expect(result.created).toContain("src/designs/social.design.tsx");
  expect(result.skipped).toContain("src/assets/orbit.svg");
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
