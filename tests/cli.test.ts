import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  appendFile,
  cp,
  mkdtemp,
  readdir,
  readFile,
  rename,
  stat,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import { scaffoldProject } from "../packages/designkit/src/scaffold.js";

const cli = fileURLToPath(
  new URL("../packages/designkit/dist/cli.js", import.meta.url),
);
const example = fileURLToPath(new URL("../examples/basic", import.meta.url));
const sharp = createRequire(cli)("sharp");
let project: string;

beforeEach(async () => {
  project = await mkdtemp(join(example, ".cli-test-"));
});

afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

function invoke(...args: string[]) {
  return invokeWithEnvironment(process.env, ...args);
}

test("discovers page relationships and diagnoses invalid endpoints without dropping artwork", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  const source = await readFile(
    join(project, "src/relationships.example.tsx"),
    "utf8",
  );
  const entry = join(project, "src/designkit.root.tsx");
  await writeFile(entry, source);
  const listed = await invoke("list");
  expect(listed.code).toBe(0);
  const [product, archive] = listed.report.projects[0].pages;
  expect(product.relationships).toHaveLength(6);
  expect(product.declaration.file).toBe("src/designkit.root.tsx");
  expect(archive).not.toHaveProperty("relationships");

  await writeFile(
    entry,
    source.replace(
      '{ kind: "sibling", from: "login", to: "login-sso" },',
      `$&
    { kind: "sibling", from: "login-sso", to: "login" },
    { kind: "flow", from: "dashboard", to: "login" },
    { kind: "flow", from: "login", to: "removed" },
    { kind: "flow", from: "login", to: "login" },
    { kind: "flow", from: "login", to: "dashboard@original" },
    { kind: "flow", from: "login", to: "overview/nested" },
    { kind: "flow", from: "login", to: "archive" },
    { kind: "flow", from: "login", to: "dashboard" },`,
    ),
  );
  const checked = await invoke("check");
  expect(checked.code).toBe(1);
  expect(checked.report.errors).toHaveLength(7);
  for (const diagnostic of checked.report.errors) {
    expect(diagnostic).toMatchObject({
      code: "INVALID_FRAME_RELATIONSHIP",
      selector: "northstar/product",
      source: "src/designkit.root.tsx",
    });
  }
  expect(checked.report.projects[0].pages[0].frames).toHaveLength(7);
  expect(checked.report.projects[0].pages[0].relationships).toContainEqual({
    kind: "flow",
    from: "dashboard",
    to: "login",
  });
}, 30_000);

async function invokeWithEnvironment(
  env: NodeJS.ProcessEnv,
  ...args: string[]
) {
  return invokeCli(cli, env, ...args);
}

async function invokeCli(
  executable: string,
  env: NodeJS.ProcessEnv,
  ...args: string[]
) {
  const execution = await new Promise<{
    code: number;
    stdout: string;
    stderr: string;
  }>((resolve, reject) => {
    execFile(
      process.execPath,
      [executable, ...args, "--json"],
      { cwd: project, env, timeout: 30_000 },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") {
          reject(error);
          return;
        }
        resolve({ code: error?.code ?? 0, stdout, stderr });
      },
    );
  });
  expect(execution.stdout, execution.stderr).toMatch(/^\{[^\r\n]*\}\r?\n$/);
  const report = JSON.parse(execution.stdout);
  expect(report).toMatchObject({ version: 2, command: args[0] });
  return { code: execution.code, stderr: execution.stderr, report };
}

test.each([
  {
    name: "combined page and frame selection",
    args: [
      "--page",
      "field-notes/social",
      "--frame",
      "field-notes/social/launch",
    ],
  },
  { name: "unsupported image format", args: ["--format", "gif"] },
  { name: "zero scale", args: ["--scale", "0"] },
  { name: "invalid selector", args: ["--frame", "../launch"] },
])("reports invalid usage as one JSON object for $name", async ({ args }) => {
  const { code, report } = await invoke("export", ...args);
  expect(code).toBe(2);
  expect(report).toMatchObject({
    ok: false,
    errors: [{ code: "INVALID_USAGE" }],
  });
});

test("lists and checks the sample, then exports nested and root JPEG/WebP files", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  await writeFile(
    join(project, "designkit.config.ts"),
    `
    console.log('Loading sample settings');
    export default { output: 'exports' };
  `,
  );
  const catalog = await invoke("list");
  expect(JSON.stringify(catalog.report)).not.toContain('"nested"');
  const list = await invoke("list", "--nested");
  expect(list.code, JSON.stringify(list.report)).toBe(0);
  expect(list.stderr).toContain("Loading sample settings");
  expect(list.report).toMatchObject({
    ok: true,
    errors: [],
    projects: [
      {
        id: "field-notes",
        pages: [
          {
            id: "social",
            source: "src/designkit.root.tsx",
            frames: [
              {
                id: "launch",
                width: 1080,
                height: 1080,
                declaration: {
                  file: "src/designs/social.design.tsx",
                  line: 41,
                  column: 7,
                },
                nested: [
                  {
                    id: "badge",
                    width: 264,
                    height: 56,
                    declaration: {
                      file: "src/designs/social.design.tsx",
                      line: 12,
                      column: 9,
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "studio",
        pages: [
          {
            id: "announcements",
            frames: expect.arrayContaining([
              expect.objectContaining({ id: "banner" }),
            ]),
          },
        ],
      },
    ],
  });
  const check = await invoke("check");
  expect(check.code).toBe(0);
  expect(check.report).toMatchObject({ ok: true, errors: [] });
  const doctor = await invoke("doctor");
  expect(doctor.code).toBe(0);
  expect(doctor.report).toMatchObject({
    ok: true,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    chromium: expect.any(String),
    errors: [],
  });

  const webp = await invoke(
    "export",
    "--frame",
    "field-notes/social/launch",
    "--frame",
    "field-notes/social/launch/badge",
    "--format",
    "webp",
    "--scale",
    "0.5",
    "--quality",
    "87",
  );
  expect(webp.code, JSON.stringify(webp.report)).toBe(0);
  expect(webp.report.files).toEqual([
    {
      selector: "field-notes/social/launch",
      path: "exports/field-notes/social/launch@0.5x.webp",
      width: 540,
      height: 540,
      format: "webp",
      scale: 0.5,
      status: "rendered",
    },
    {
      selector: "field-notes/social/launch/badge",
      path: "exports/field-notes/social/launch/badge@0.5x.webp",
      width: 132,
      height: 28,
      format: "webp",
      scale: 0.5,
      status: "rendered",
    },
  ]);
  for (const file of webp.report.files) {
    const metadata = await sharp(
      await readFile(join(project, file.path)),
    ).metadata();
    expect(metadata).toMatchObject({
      format: "webp",
      width: file.width,
      height: file.height,
    });
  }
  const corner = await sharp(
    await readFile(join(project, webp.report.files[0].path)),
  )
    .ensureAlpha()
    .extract({ left: 0, top: 0, width: 1, height: 1 })
    .raw()
    .toBuffer();
  expect(corner[3]).toBe(0);

  const jpeg = await invoke(
    "export",
    "--page",
    "field-notes/social",
    "--format",
    "jpeg",
  );
  expect(jpeg.code, JSON.stringify(jpeg.report)).toBe(0);
  expect(jpeg.report.files).toEqual([
    {
      selector: "field-notes/social/launch",
      path: "exports/field-notes/social/launch.jpeg",
      width: 1080,
      height: 1080,
      format: "jpeg",
      scale: 1,
      status: "rendered",
    },
  ]);
  expect(
    await sharp(
      await readFile(join(project, jpeg.report.files[0].path)),
    ).metadata(),
  ).toMatchObject({
    format: "jpeg",
    width: 1080,
    height: 1080,
    hasAlpha: false,
  });
  const status = () =>
    invoke("export-status", "--frame", "field-notes/social/launch");
  expect((await status()).report.exports).toEqual([
    { path: "exports/field-notes/social/launch.jpeg", status: "unchanged" },
    {
      path: "exports/field-notes/social/launch@0.5x.webp",
      status: "unchanged",
    },
  ]);
  await appendFile(
    join(project, "src/styles/social.css"),
    "\n/* Local style edit */\n",
  );
  await writeFile(
    join(project, jpeg.report.files[0].path),
    "Replaced outside Designkit",
  );
  expect((await status()).report.exports).toEqual([
    { path: "exports/field-notes/social/launch.jpeg", status: "unknown" },
    { path: "exports/field-notes/social/launch@0.5x.webp", status: "stale" },
  ]);
}, 60_000);

test("migrates the released starter output path and exports to the new directory", async () => {
  await scaffoldProject(project, { mode: "create" });
  const config = join(project, "designkit.config.ts");
  const starter = await readFile(config, "utf8");
  const legacy = starter
    .replace('output: "output"', 'output: "outputs"')
    .replace(/  cacheIgnore: \["README\.md", "AGENTS\.md"\],\r?\n/, "");
  await writeFile(config, legacy);
  const args = ["export", "--frame", "workspace/main/blank", "--scale", "2"];
  const before = await invoke(...args);
  expect(before.code, JSON.stringify(before.report)).toBe(0);
  const oldPath = join(project, "outputs/workspace/main/blank@2x.png");
  const oldImage = await readFile(oldPath);

  const preview = await invoke("migrate", project);
  expect(preview.code).toBe(0);
  expect(preview.report).toMatchObject({
    version: 2,
    command: "migrate",
    ok: true,
    dryRun: true,
    changes: [{ id: "starter-output-directory" }],
  });
  expect(await readFile(config, "utf8")).toBe(legacy);
  expect((await invoke("migrate", "--dry-run", "--apply")).code).toBe(2);
  const applied = await invoke("migrate", "--apply");
  expect(applied.code).toBe(0);
  expect(applied.report).toEqual({ ...preview.report, dryRun: false });
  expect((await invoke("migrate", "--apply")).report.changes).toEqual([]);

  const after = await invoke(...args);
  expect(after.code, JSON.stringify(after.report)).toBe(0);
  expect(after.report.files).toMatchObject([
    { path: "output/workspace/main/blank@2x.png", width: 2160, height: 2160 },
  ]);
  expect(await readFile(oldPath)).toEqual(oldImage);
}, 30_000);

test("reuses a full batch without Chromium, then captures only missing, changed or forced exports", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  const args = [
    "export",
    "--frame",
    "field-notes/social/launch",
    "--frame",
    "studio/announcements/banner",
  ];
  const first = await invoke(...args);
  expect(
    first.report.files.map((file: { status: string }) => file.status),
  ).toEqual(["rendered", "rendered"]);
  const [launch, banner] = first.report.files.map((file: { path: string }) =>
    join(project, file.path),
  );
  const launchTime = (await stat(launch)).mtimeMs;
  const warm = await invokeWithEnvironment(
    {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: join(project, ".missing-browser-cache"),
    },
    ...args,
  );
  expect(warm.code, JSON.stringify(warm.report)).toBe(0);
  expect(
    warm.report.files.map((file: { status: string }) => file.status),
  ).toEqual(["cached", "cached"]);
  expect((await stat(launch)).mtimeMs).toBe(launchTime);

  await rm(banner);
  const missing = await invoke(...args);
  expect(missing.code, JSON.stringify(missing.report)).toBe(0);
  expect(
    missing.report.files.map((file: { status: string }) => file.status),
  ).toEqual(["cached", "rendered"]);

  await writeFile(banner, "Altered export bytes");
  const edited = await invoke(...args);
  expect(
    edited.report.files.map((file: { status: string }) => file.status),
  ).toEqual(["cached", "rendered"]);
  const forced = await invoke(...args, "--force");
  expect(
    forced.report.files.map((file: { status: string }) => file.status),
  ).toEqual(["rendered", "rendered"]);
  expect(await readdir(join(project, ".designkit/cache"))).toEqual([
    "exports.json",
  ]);
  expect(await readdir(join(project, "output/field-notes/social"))).toEqual([
    "launch.png",
  ]);
}, 30_000);

test("keeps exports fresh across excluded notes and invalidates artwork edits", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  await writeFile(
    join(project, "designkit.config.ts"),
    'export default { cacheIgnore: ["README.md"] };',
  );
  const selector = ["--frame", "field-notes/social/launch"];
  const path = "output/field-notes/social/launch.png";
  const first = await invoke("export", ...selector);
  expect(first.report.files).toMatchObject([{ path, status: "rendered" }]);
  await writeFile(join(project, "README.md"), "# Design notes");
  expect((await invoke("export-status", ...selector)).report.exports).toEqual([
    { path, status: "unchanged" },
  ]);
  const withoutBrowser = await invokeWithEnvironment(
    {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: join(project, ".missing-browser-cache"),
    },
    "export",
    ...selector,
  );
  expect(withoutBrowser.report.files).toMatchObject([
    { path, status: "cached" },
  ]);

  const style = join(project, "src/styles/social.css");
  await appendFile(style, "\n.launch-card { background: navy; }");
  expect((await invoke("export-status", ...selector)).report.exports).toEqual([
    { path, status: "stale" },
  ]);
  const changed = await invoke("export", ...selector);
  expect(changed.report.files).toMatchObject([{ path, status: "rendered" }]);

  await appendFile(
    join(project, "src/assets/orbit.svg"),
    "\n<!-- Revised asset -->",
  );
  expect((await invoke("export-status", ...selector)).report.exports).toEqual([
    { path, status: "stale" },
  ]);
}, 30_000);

test("discovers all sample projects and exports shared campaign variants and a nested stamp", async () => {
  await scaffoldProject(project, { mode: "create", includeSamples: true });
  const { code, report } = await invoke("check");
  expect(code, JSON.stringify(report.errors)).toBe(0);
  expect(
    report.projects.map(
      (entry: { id: string; pages: { id: string; frames: unknown[] }[] }) => [
        entry.id,
        entry.pages.map(({ id, frames }) => [id, frames.length]),
      ],
    ),
  ).toEqual([
    [
      "field-notes",
      [
        ["social", 2],
        ["editorial", 3],
      ],
    ],
    [
      "studio",
      [
        ["announcements", 2],
        ["event-kit", 2],
      ],
    ],
    [
      "switchback",
      [
        ["guides", 3],
        ["wayfinding", 2],
      ],
    ],
  ]);
  const square = report.projects[0].pages[0].frames[0];
  const story = report.projects[0].pages[0].frames[1];
  const badge = report.projects[0].pages[1].frames[2];
  expect(badge.id).toBe("badge");
  expect(square.nested[0].declaration).toEqual(badge.declaration);
  expect(story.nested[0].declaration).toEqual(badge.declaration);

  const result = await invoke(
    "export",
    "--frame",
    "field-notes/social/launch",
    "--frame",
    "field-notes/social/story",
    "--frame",
    "field-notes/editorial/newsletter",
    "--frame",
    "studio/event-kit/ticket/stamp",
  );
  expect(result.code, JSON.stringify(result.report.errors)).toBe(0);
  expect(result.report.files).toMatchObject([
    { selector: "field-notes/social/launch", width: 1080, height: 1080 },
    { selector: "field-notes/social/story", width: 1080, height: 1920 },
    { selector: "field-notes/editorial/newsletter", width: 1200, height: 630 },
    { selector: "studio/event-kit/ticket/stamp", status: "rendered" },
  ]);
}, 30_000);

test("invalidates an export after the running renderer changes independently of the workspace", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  const build = await mkdtemp(join(dirname(dirname(cli)), ".renderer-test-"));
  try {
    await cp(dirname(cli), build, { recursive: true });
    const selector = ["--frame", "field-notes/social/launch"];
    const local = (...args: string[]) =>
      invokeCli(join(build, "cli.js"), process.env, ...args);
    const first = await invoke("export", ...selector);
    expect(first.report.files[0].status).toBe("rendered");
    expect((await local("export", ...selector)).report.files[0].status).toBe(
      "cached",
    );

    await appendFile(
      join(build, "render.js"),
      "\n// A different local build\n",
    );
    expect(
      (await local("export-status", ...selector)).report.exports[0].status,
    ).toBe("stale");
    expect((await local("export", ...selector)).report.files[0].status).toBe(
      "rendered",
    );
    expect((await local("export", ...selector)).report.files[0].status).toBe(
      "cached",
    );
  } finally {
    await rm(build, { recursive: true, force: true });
  }
}, 30_000);

test("watches exports, ignores generated files, and recovers after a broken save", async () => {
  const entry = join(project, "designkit.root.tsx");
  const css = join(project, "artwork.css");
  const design = `
    import { Root, Project, Page, Frame } from '@sashaangelm/designkit';
    import './artwork.css';
    export default () => <Root><Project id="test" name="Test"><Page id="page" name="Page">
      <Frame id="art" name="Art" width={20} height={20} className="art" />
    </Page></Project></Root>;
  `;
  await writeFile(entry, design);
  await writeFile(css, ".art { background: red }");
  const child = spawn(
    process.execPath,
    [cli, "export", "--watch", "--frame", "test/page/art", "--json"],
    {
      cwd: project,
      env: { ...process.env, DEBUG: "pw:browser" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const reports = createInterface({ input: child.stdout });
  const lines = reports[Symbol.asyncIterator]();
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const exited = once(child, "exit");
  const timer = setTimeout(() => child.kill("SIGKILL"), 25_000);
  async function nextReport() {
    const result = await lines.next();
    expect(result.done, stderr).toBe(false);
    return JSON.parse(result.value);
  }
  try {
    const first = await nextReport();
    expect(first).toMatchObject({
      version: 2,
      command: "export",
      ok: true,
      files: [{ status: "rendered" }],
    });
    const output = join(project, first.files[0].path);
    const original = await readFile(output);
    await writeFile(join(dirname(output), "ignore.txt"), "generated");
    await writeFile(css, ".art { background: blue }");
    const updated = await nextReport();
    expect(updated).toMatchObject({
      ok: true,
      files: [{ status: "rendered" }],
    });
    expect(await readFile(output)).not.toEqual(original);

    await writeFile(entry, design + "\nexport default <");
    expect(await nextReport()).toMatchObject({
      ok: false,
      errors: expect.any(Array),
    });
    await writeFile(entry, design);
    expect(await nextReport()).toMatchObject({
      ok: true,
      files: [{ status: "cached" }],
    });

    // Node's child.kill emulates SIGINT using termination on Windows.
    if (process.platform === "win32") {
      child.kill("SIGINT");
    } else {
      const offset = stderr.length;
      const launched = new Promise<void>((resolve) => {
        const onData = () => {
          if (!stderr.slice(offset).includes("<launched>")) return;
          child.stderr.off("data", onData);
          resolve();
        };
        child.stderr.on("data", onData);
      });
      await writeFile(css, ".art { background: green }");
      await Promise.race([
        launched,
        exited.then(() => {
          throw new Error(stderr);
        }),
      ]);
      child.kill("SIGINT");
      expect(await nextReport()).toMatchObject({
        ok: true,
        files: [{ status: "rendered" }],
      });
      expect(await exited).toEqual([0, null]);
    }
  } finally {
    clearTimeout(timer);
    reports.close();
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL");
    await exited;
  }
}, 30_000);

test("migrates a recorded legacy export and preserves an untracked image", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  const args = ["export", "--frame", "field-notes/social/launch"];
  const first = await invoke(...args);
  expect(first.code).toBe(0);
  const { path } = first.report.files[0];
  const absolute = join(project, path);
  const cache = join(project, ".designkit/cache");
  const manifest = JSON.parse(
    await readFile(join(cache, "exports.json"), "utf8"),
  );
  const legacyCache = join(project, ".designkit-cache");
  await rename(cache, legacyCache);
  const status = await invoke(
    "export-status",
    "--frame",
    "field-notes/social/launch",
  );
  expect(status.report.exports).toMatchObject([{ path, status: "unchanged" }]);
  expect((await invoke(...args, "--force")).report.files[0].status).toBe(
    "rendered",
  );
  expect(
    JSON.parse(await readFile(join(legacyCache, "exports.json"), "utf8")),
  ).toEqual(manifest);
  await rm(legacyCache, { recursive: true });
  await rm(cache, { recursive: true });
  const untracked = await invoke(...args);
  expect(untracked.code).toBe(1);
  expect(untracked.report.errors[0].message).toContain("--force");
  const sidecar = absolute + ".designkit.json";
  await writeFile(
    sidecar,
    JSON.stringify({ ...manifest.files[path], version: 1 }),
  );
  const migrated = await invoke(...args);
  expect(migrated.code, JSON.stringify(migrated.report)).toBe(0);
  expect(migrated.report.files[0].status).toBe("rendered");
  await expect(readFile(sidecar)).rejects.toMatchObject({ code: "ENOENT" });
  expect((await invoke(...args)).report.files[0].status).toBe("cached");
}, 60_000);

test("exports successful presets in a partial batch and blocks off-origin assets", async () => {
  let externalRequests = 0;
  const otherOrigin = createServer((_request, response) => {
    externalRequests++;
    response.writeHead(200, { "content-type": "image/svg+xml" });
    response.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
    );
  });
  await new Promise<void>((resolve, reject) => {
    otherOrigin.once("error", reject);
    otherOrigin.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = otherOrigin.address();
    if (!address || typeof address === "string")
      throw new Error("Expected an ephemeral server port");
    const externalImage = `http://127.0.0.1:${address.port}/external.svg`;
    await writeFile(
      join(project, "designkit.root.tsx"),
      `
      import { Root, Project, Page, Frame } from '@sashaangelm/designkit';
      export default function App() {
        return <Root><Project id="test" name="Test"><Page id="cases" name="Batch cases">
          <Frame id="valid" name="Valid" width={120} height={100}
            exports={[{ format: 'png', scale: 2 }]}>
            <Frame id="chosen" width={31} height={42} background="gold"
              exports={[{ format: 'webp', quality: 80 }]} />
            <Frame id="ignored" width={10} height={10} />
          </Frame>
          <Frame id="collision" name="Collision" width={48} height={48}
            exports={[{ format: 'jpeg', quality: 75 }, { format: 'jpeg', quality: 90 }]} />
          <Frame id="local" name="Missing local file" width={48} height={48}>
            <img src="/missing-designkit-asset.svg" alt="" />
          </Frame>
          <Frame id="remote" name="Off-origin file" width={48} height={48}>
            <img src=${JSON.stringify(externalImage)} alt="" />
          </Frame>
        </Page></Project></Root>;
      }
    `,
    );
    const { code, report } = await invoke("export", "--all");
    expect(code).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.files).toEqual([
      {
        selector: "test/cases/valid",
        path: "output/test/cases/valid@2x.png",
        width: 240,
        height: 200,
        format: "png",
        scale: 2,
        status: "rendered",
      },
      {
        selector: "test/cases/valid/chosen",
        path: "output/test/cases/valid/chosen.webp",
        width: 31,
        height: 42,
        format: "webp",
        scale: 1,
        status: "rendered",
      },
    ]);
    expect(report.errors).toHaveLength(3);
    expect(
      (await readdir(join(project, "output", "test", "cases"))).sort(),
    ).toEqual(["valid", "valid@2x.png"]);
    expect(
      await readdir(join(project, "output", "test", "cases", "valid")),
    ).toEqual(["chosen.webp"]);
    expect(report.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "OUTPUT_COLLISION",
          selector: "test/cases/collision",
        }),
        expect.objectContaining({
          code: "RENDER_FAILED",
          selector: "test/cases/local",
          source: "designkit.root.tsx",
          message: expect.stringContaining("missing-designkit-asset.svg"),
        }),
        expect.objectContaining({
          code: "RENDER_FAILED",
          selector: "test/cases/remote",
          source: "designkit.root.tsx",
          message: expect.stringContaining(externalImage),
        }),
      ]),
    );
    expect(externalRequests).toBe(0);
  } finally {
    await new Promise<void>((resolve, reject) => {
      otherOrigin.close((error) => (error ? reject(error) : resolve()));
    });
  }
}, 30_000);

test("scopes repeated page and frame IDs by project in a custom entry", async () => {
  await writeFile(
    join(project, "designkit.config.ts"),
    'export default { entry: "My App.tsx" };',
  );
  await writeFile(
    join(project, "My App.tsx"),
    `
    import { useState } from 'react';
    import { Root, Project, Page, Frame } from '@sashaangelm/designkit';

    function Artwork() {
      throw new Error("Unselected artwork should never mount");
    }

    function SocialPage({ broken }: { broken?: boolean }) {
      const [name] = useState("Social");
      return <Page id="social" name={name}>
        <Frame id="launch" name="Launch" width={80} height={64}>
          {broken ? <Artwork /> : <div>Launch</div>}
        </Frame>
      </Page>;
    }

    export default function App() {
      return <Root>
        <Project id="first" name="First"><SocialPage /></Project>
        <Project id="second" name="Second"><SocialPage broken /></Project>
      </Root>;
    }
  `,
  );
  const selected = await invoke("export", "--project", "first");
  expect(selected.report).toMatchObject({
    ok: true,
    files: [
      {
        selector: "first/social/launch",
        path: "output/first/social/launch.png",
      },
    ],
    errors: [],
  });
  const check = await invoke("check");
  expect(check.report).toMatchObject({
    ok: false,
    projects: [
      {
        id: "first",
        pages: [
          {
            id: "social",
            source: "My App.tsx",
            frames: [{ id: "launch", nested: [] }],
          },
        ],
      },
      { id: "second", pages: [{ id: "social", frames: [{ id: "launch" }] }] },
    ],
    errors: [
      {
        code: "RENDER_FAILED",
        selector: "second/social/launch",
        declaration: {
          file: "My App.tsx",
          line: expect.any(Number),
          column: expect.any(Number),
        },
      },
    ],
  });
}, 30_000);

test("reports duplicate IDs within their own scopes", async () => {
  await writeFile(
    join(project, "designkit.root.tsx"),
    `
    import { Root, Project, Page, Frame } from '@sashaangelm/designkit';
    export default function App() {
      return <Root>
        <Project id="duplicate" name="First" />
        <Project id="duplicate" name="Second" />
        <Project id="valid" name="Valid">
          <Page id="social" name="First" />
          <Page id="social" name="Second" />
          <Page id="other" name="Other">
            <Frame id="launch" name="First" width={80} height={64} />
            <Frame id="launch" name="Second" width={80} height={64} />
          </Page>
        </Project>
      </Root>;
    }
  `,
  );
  const { report } = await invoke("list");
  expect(report).toMatchObject({
    ok: false,
    projects: [{ id: "valid", pages: [{ id: "other", frames: [] }] }],
    errors: [
      { code: "DUPLICATE_PROJECT", selector: "duplicate" },
      { code: "DUPLICATE_PAGE", selector: "valid/social" },
      { code: "DUPLICATE_FRAME", selector: "valid/other/launch" },
    ],
  });
});

test("checks only the selected artwork and diagnoses invalid selectors", async () => {
  await writeFile(
    join(project, "designkit.root.tsx"),
    `import { Root, Project, Page, Frame, Variant } from "@sashaangelm/designkit";
    function BrokenArtwork() { throw new Error("Broken experiment"); }
    export default function App() {
      return <Root><Project id="test" name="Test"><Page id="graphics" name="Graphics">
        <Frame id="card" name="Card" width={80} height={60} activeVariant="original">
          <Variant id="original" name="Original">
            <Frame id="mark" name="Mark" width={20} height={20} />
            <Frame id="outside" name="Outside" width={100} height={20} />
          </Variant>
          <Variant id="broken" name="Broken" parent="original"><BrokenArtwork /></Variant>
        </Frame>
        <Frame id="plain" name="Plain" width={80} height={60} />
      </Page></Project></Root>;
    }`,
  );
  const card = "test/graphics/card";
  const mark = card + "@original/mark";
  const badBounds = card + "/outside";
  const broken = card + "@broken";
  expect(await invoke("check", "--frame", mark)).toMatchObject({
    code: 0,
    report: { ok: true, errors: [] },
  });
  expect(await invoke("check", "--frame", badBounds)).toMatchObject({
    code: 1,
    report: { errors: [{ code: "NESTED_BOUNDS", selector: badBounds }] },
  });
  expect(await invoke("check", "--frame", broken)).toMatchObject({
    code: 1,
    report: { errors: [{ code: "RENDER_FAILED", selector: broken }] },
  });
  expect(await invoke("check")).toMatchObject({
    code: 1,
    report: {
      errors: expect.arrayContaining([
        expect.objectContaining({ code: "RENDER_FAILED", selector: broken }),
      ]),
    },
  });
  for (const [selector, code] of [
    [card + "@missing", "UNKNOWN_VARIANT"],
    [card + "/missing", "UNKNOWN_FRAME"],
  ]) {
    expect(await invoke("check", "--frame", selector)).toMatchObject({
      code: 1,
      report: { errors: [{ code, selector }] },
    });
  }
  expect(await invoke("check", "--frame", "../invalid")).toMatchObject({
    code: 2,
    report: { errors: [{ code: "INVALID_USAGE" }] },
  });
}, 30_000);

test("preflights active and exact variants without changing the workspace", async () => {
  const path = "test/graphics/card";
  const active = path + "/mark";
  const exact = path + "@2x";
  const nested = exact + "/mark";
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  await writeFile(
    join(project, "src/designkit.root.tsx"),
    `
    import { Root, Project, Page, Frame, Variant } from "@sashaangelm/designkit";
    export default function App() {
      return <Root><Project id="test" name="Test"><Page id="graphics" name="Graphics">
        <Frame id="card" name="Card" width={101} height={81} activeVariant="current">
          <Variant id="2x" name="Original">
            <Frame id="mark" width={31} height={21} style={{ position: "absolute", left: 4.25, top: 2.75 }} background="blue" />
          </Variant>
          <Variant id="current" name="Current" parent="2x">
            <Frame id="mark" width={38} height={24} background="gold" />
          </Variant>
        </Frame>
        <Frame id="collision" name="Collision" width={100} height={100} exports={[{ format: "png" }, { format: "png", transparent: false }]} />
      </Page></Project></Root>;
    }
  `,
  );
  const args = [
    "--frame",
    active,
    "--frame",
    exact,
    "--frame",
    nested,
    "--scale",
    "1.5",
  ];
  const before = (await readdir(project, { recursive: true })).sort();
  const preflight = await invoke("export", "--dry-run", ...args);
  expect(preflight.code, JSON.stringify(preflight.report)).toBe(0);
  expect(preflight.report.files).toEqual([]);
  expect(preflight.report.plan).toMatchObject([
    {
      selector: active,
      variant: "current",
      status: "render",
      path: "output/test/graphics/card/mark@1.5x.png",
    },
    {
      selector: exact,
      variant: "2x",
      status: "render",
      path: "output/test/graphics/card@2x/@frame@1.5x.png",
    },
    {
      selector: nested,
      variant: "2x",
      status: "render",
      path: "output/test/graphics/card@2x/mark@1.5x.png",
    },
  ]);
  expect((await readdir(project, { recursive: true })).sort()).toEqual(before);
  const rendered = await invoke("export", ...args);
  expect(rendered.code, JSON.stringify(rendered.report)).toBe(0);
  for (const [
    index,
    { path, width, height, variant },
  ] of rendered.report.files.entries()) {
    expect(preflight.report.plan[index]).toMatchObject({
      path,
      width,
      height,
      variant,
    });
  }
  const manifest = join(project, ".designkit/cache/exports.json");
  const cacheBefore = await readFile(manifest);
  const reused = await invoke("export", "--dry-run", ...args);
  expect(
    reused.report.plan.map(({ status }: { status: string }) => status),
  ).toEqual(["reuse", "reuse", "reuse"]);
  expect(await readFile(manifest)).toEqual(cacheBefore);
  const two = await invoke(
    "export",
    "--dry-run",
    "--frame",
    path,
    "--frame",
    exact,
    "--scale",
    "2",
  );
  expect(two.report.plan[0].path).toBe("output/test/graphics/card@2x.png");
  expect(two.report.plan[1].path).toBe(
    "output/test/graphics/card@2x/@frame@2x.png",
  );
  await writeFile(join(project, two.report.plan[0].path), "Untracked content");
  const blocked = await invoke(
    "export",
    "--dry-run",
    "--frame",
    path,
    "--scale",
    "2",
  );
  expect(blocked.code).toBe(1);
  expect(blocked.report.plan[0]).toMatchObject({
    selector: path,
    variant: "current",
    status: "blocked",
  });
  expect(await readFile(join(project, two.report.plan[0].path), "utf8")).toBe(
    "Untracked content",
  );
  expect(await readFile(manifest)).toEqual(cacheBefore);
  const collisionArgs = ["--frame", "test/graphics/collision"];
  const collision = await invoke("export", "--dry-run", ...collisionArgs);
  const actualCollision = await invoke("export", ...collisionArgs);
  expect(collision.code).toBe(1);
  expect(collision.report.errors).toEqual(actualCollision.report.errors);
  expect(
    collision.report.plan.map(({ status }: { status: string }) => status),
  ).toEqual(["blocked", "blocked"]);
  const invalid = await invoke("export", "--dry-run", "--watch", ...args);
  expect(invalid.code).toBe(2);
}, 60_000);

test("discovers valid groups and reports malformed membership without losing frame selectors", async () => {
  await cp(join(example, "src"), join(project, "src"), { recursive: true });
  const source = await readFile(
    join(project, "src/relationships.example.tsx"),
    "utf8",
  );
  await writeFile(
    join(project, "src/designkit.root.tsx"),
    source.replace(
      "relationships={",
      `groups={[
      { id: "entry", name: "Entry", frames: ["login", "login-sso"] },
      { id: "entry", name: "Duplicate", frames: ["dashboard"] },
      { id: "shared", name: "Shared", frames: ["login"] },
      { id: "missing", name: "Missing", frames: ["removed"] },
      { id: "repeated", name: "Repeated", frames: ["dashboard", "dashboard"] },
      { id: "empty", name: "Empty", frames: [] }
    ]} relationships={`,
    ),
  );
  const checked = await invoke("check");
  expect(checked.code).toBe(1);
  expect(checked.report.errors).toHaveLength(5);
  for (const diagnostic of checked.report.errors)
    expect(diagnostic).toMatchObject({
      code: "INVALID_FRAME_GROUP",
      selector: "northstar/product",
      source: "src/designkit.root.tsx",
    });
  const [product, archive] = checked.report.projects[0].pages;
  expect(product.groups).toEqual([
    { id: "entry", name: "Entry", frames: ["login", "login-sso"] },
  ]);
  expect(product.frames).toHaveLength(7);
  expect(archive).not.toHaveProperty("groups");
}, 30_000);

test("validates cross-page links after discovery and scopes endpoints to the declaring project", async () => {
  await writeFile(
    join(project, "designkit.root.tsx"),
    `
    import { Frame, Page, Project, Root } from "@sashaangelm/designkit";
    const art = <Frame id="start" name="Art" width={32} height={24} background="gold" />;
    export default function App() {
      return <Root>
        <Project id="one" name="One">
          <Page id="first" name="First" relationships={[
            { kind: "flow", from: "start", to: "start", toPage: "second" },
            { kind: "flow", from: "start", to: "start", toPage: "second" },
            { kind: "flow", from: "start", to: "start", toPage: "foreign" },
            { kind: "flow", from: "start", to: "missing", toPage: "second" },
            { kind: "flow", from: "missing", to: "start", toPage: "second" },
            { kind: "flow", from: "start", to: "start", toPage: "first" },
            { kind: "sibling", from: "start", to: "start", toPage: "second" },
          ]}>{art}</Page>
          <Page id="second" name="Second">{art}</Page>
        </Project>
        <Project id="two" name="Two"><Page id="foreign" name="Foreign">{art}</Page></Project>
      </Root>
    }
  `,
  );
  const checked = await invoke("check");
  expect(checked.code).toBe(1);
  expect(
    checked.report.errors.map((error: { message: string }) => error.message),
  ).toEqual([
    expect.stringContaining("Duplicate relationship"),
    expect.stringContaining('Unknown page "foreign"'),
    expect.stringContaining(
      'Unknown top-level frame "missing" on page "second"',
    ),
    expect.stringContaining('Unknown top-level frame "missing"'),
    expect.stringContaining("Omit toPage"),
    expect.stringContaining("toPage"),
  ]);
  const [first, second] = checked.report.projects[0].pages;
  expect(first.relationships).toEqual([
    { kind: "flow", from: "start", to: "start", toPage: "second" },
  ]);
  expect(second).not.toHaveProperty("relationships");
}, 30_000);
