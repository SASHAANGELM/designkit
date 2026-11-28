import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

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

async function invoke(...args: string[]) {
  const execution = await new Promise<{
    code: number;
    stdout: string;
    stderr: string;
  }>((resolve, reject) => {
    execFile(
      process.execPath,
      [cli, ...args, "--json"],
      { cwd: project, timeout: 30_000 },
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
  expect(report).toMatchObject({ version: 1, command: args[0] });
  return { code: execution.code, stderr: execution.stderr, report };
}

test.each([
  {
    name: "combined page and frame selection",
    args: ["--page", "social", "--frame", "social/launch"],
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
  for (const dir of ["designs", "styles", "assets"]) {
    await cp(join(example, dir), join(project, dir), { recursive: true });
  }
  await writeFile(
    join(project, "designkit.config.ts"),
    `
    console.log('Loading sample settings');
    export default { output: 'exports' };
  `,
  );
  const list = await invoke("list");
  expect(list.code, JSON.stringify(list.report)).toBe(0);
  expect(list.stderr).toContain("Loading sample settings");
  expect(list.report).toMatchObject({
    ok: true,
    errors: [],
    pages: [
      {
        id: "social",
        source: "designs/social.design.tsx",
        frames: [
          {
            id: "launch",
            width: 1080,
            height: 1080,
            nested: [{ id: "badge", width: 264, height: 56 }],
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
    "social/launch",
    "--frame",
    "social/launch/badge",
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
      selector: "social/launch",
      path: "exports/social/launch@0.5x.webp",
      width: 540,
      height: 540,
      format: "webp",
      scale: 0.5,
    },
    {
      selector: "social/launch/badge",
      path: "exports/social/launch/badge@0.5x.webp",
      width: 132,
      height: 28,
      format: "webp",
      scale: 0.5,
    },
  ]);
  for (const file of webp.report.files) {
    const metadata = await sharp(join(project, file.path)).metadata();
    expect(metadata).toMatchObject({
      format: "webp",
      width: file.width,
      height: file.height,
    });
  }
  const corner = await sharp(join(project, webp.report.files[0].path))
    .ensureAlpha()
    .extract({ left: 0, top: 0, width: 1, height: 1 })
    .raw()
    .toBuffer();
  expect(corner[3]).toBe(0);

  const jpeg = await invoke("export", "--page", "social", "--format", "jpeg");
  expect(jpeg.code, JSON.stringify(jpeg.report)).toBe(0);
  expect(jpeg.report.files).toEqual([
    {
      selector: "social/launch",
      path: "exports/social/launch.jpeg",
      width: 1080,
      height: 1080,
      format: "jpeg",
      scale: 1,
    },
  ]);
  expect(
    await sharp(join(project, jpeg.report.files[0].path)).metadata(),
  ).toMatchObject({
    format: "jpeg",
    width: 1080,
    height: 1080,
    hasAlpha: false,
  });
}, 30_000);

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
    await mkdir(join(project, "designs"));
    await writeFile(
      join(project, "designs", "cases.design.tsx"),
      `
      import { definePage, defineFrame, Frame } from 'designkit';
      export default definePage({
        id: 'cases', name: 'Batch cases', frames: [
          defineFrame({
            id: 'valid', name: 'Valid', width: 120, height: 100,
            exports: [{ format: 'png', scale: 2 }],
            render: () => <>
              <Frame id="chosen" width={31} height={42} background="gold"
                exports={[{ format: 'webp', quality: 80 }]} />
              <Frame id="ignored" width={10} height={10} />
            </>,
          }),
          defineFrame({
            id: 'collision', name: 'Collision', width: 48, height: 48,
            exports: [{ format: 'jpeg', quality: 75 }, { format: 'jpeg', quality: 90 }],
            render: () => null,
          }),
          defineFrame({
            id: 'local', name: 'Missing local file', width: 48, height: 48,
            render: () => <img src="/missing-designkit-asset.svg" alt="" />,
          }),
          defineFrame({
            id: 'remote', name: 'Off-origin file', width: 48, height: 48,
            render: () => <img src=${JSON.stringify(externalImage)} alt="" />,
          }),
        ],
      });
    `,
    );
    const { code, report } = await invoke("export", "--all");
    expect(code).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.files).toEqual([
      {
        selector: "cases/valid",
        path: "output/cases/valid@2x.png",
        width: 240,
        height: 200,
        format: "png",
        scale: 2,
      },
      {
        selector: "cases/valid/chosen",
        path: "output/cases/valid/chosen.webp",
        width: 31,
        height: 42,
        format: "webp",
        scale: 1,
      },
    ]);
    expect(report.errors).toHaveLength(3);
    expect((await readdir(join(project, "output", "cases"))).sort()).toEqual([
      "valid",
      "valid@2x.png",
    ]);
    expect(await readdir(join(project, "output", "cases", "valid"))).toEqual([
      "chosen.webp",
    ]);
    expect(report.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "OUTPUT_COLLISION",
          selector: "cases/collision",
        }),
        expect.objectContaining({
          code: "RENDER_FAILED",
          selector: "cases/local",
          source: "designs/cases.design.tsx",
          message: expect.stringContaining("missing-designkit-asset.svg"),
        }),
        expect.objectContaining({
          code: "RENDER_FAILED",
          selector: "cases/remote",
          source: "designs/cases.design.tsx",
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
