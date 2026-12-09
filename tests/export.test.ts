import {
  cp,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  launchBrowser,
  createContext,
  readState,
} from "../packages/designkit/dist/browser.js";
import {
  exportProject,
  renderUrl,
} from "../packages/designkit/dist/exporter.js";
import { outputPath } from "../packages/designkit/dist/output.js";
import { startServer } from "../packages/designkit/dist/server.js";

const example = fileURLToPath(new URL("../examples/basic", import.meta.url));

test("captures committed async artwork and reports a readiness timeout by selector", async () => {
  const project = await mkdtemp(join(example, ".test-"));
  try {
    await writeFile(
      join(project, "designkit.root.tsx"),
      `import { useEffect, useState } from "react";
import { Root, Project, Page, Frame, useRenderReady } from "@sashaangelm/designkit";
function Artwork({ waitsForever = false }) {
  const [ready, setReady] = useState(false);
  useRenderReady(ready);
  useEffect(() => {
    if (!waitsForever) {
      const timer = setTimeout(() => setReady(true), 700);
      return () => clearTimeout(timer);
    }
  }, [waitsForever]);
  return <div style={{ width: 40, height: 40, background: ready ? "#00ff00" : "#ff0000" }} />;
}
export default function App() {
  return <Root><Project id="probe" name="Probe"><Page id="page" name="Page">
    <Frame id="art" name="Artwork" width={40} height={40}><Artwork /></Frame>
    <Frame id="stalled" name="Stalled" width={40} height={40}><Artwork waitsForever /></Frame>
  </Page></Project></Root>;
}`,
    );
    const [result, stalled] = await Promise.all([
      exportProject(project, { frame: ["probe/page/art"] }),
      exportProject(project, { frame: ["probe/page/stalled"] }),
    ]);
    expect(result.errors).toEqual([]);
    const require = createRequire(
      new URL("../packages/designkit/dist/cli.js", import.meta.url),
    );
    const sharp = require("sharp");
    const pixel = await sharp(join(project, result.files[0].path))
      .extract({ left: 20, top: 20, width: 1, height: 1 })
      .removeAlpha()
      .raw()
      .toBuffer();
    expect([...pixel]).toEqual([0, 255, 0]);
    expect(stalled.errors).toEqual([
      expect.objectContaining({
        code: "RENDER_FAILED",
        selector: "probe/page/stalled",
        message: expect.stringContaining("Artwork did not become ready"),
      }),
    ]);
    expect(stalled.files).toEqual([]);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}, 30_000);

test("renders local fonts and exports a transparent 1080px frame at 1x and 2x", async () => {
  const project = await mkdtemp(join(example, ".test-"));
  try {
    await cp(join(example, "src"), join(project, "src"), { recursive: true });
    const [firstReport, secondReport] = await Promise.all(
      [1, 2].map((scale) =>
        exportProject(project, { frame: ["field-notes/social/launch"], scale }),
      ),
    );
    expect(firstReport.errors).toEqual([]);
    expect(secondReport.errors).toEqual([]);
    const [first] = firstReport.files;
    const [second] = secondReport.files;
    expect(first.path).toBe("output/field-notes/social/launch.png");
    expect(second.path).toBe("output/field-notes/social/launch@2x.png");
    const manifest = JSON.parse(
      await readFile(join(project, ".designkit/cache/exports.json"), "utf8"),
    );
    expect(Object.keys(manifest.files).sort()).toEqual(
      [first.path, second.path].sort(),
    );
    expect(
      (await exportProject(project, { frame: ["field-notes/social/missing"] }))
        .errors[0].code,
    ).toBe("UNKNOWN_FRAME");
    expect(
      (await exportProject(project, { frame: ["field-notes/social/launch"] }))
        .files[0].status,
    ).toBe("cached");
    const png = await readFile(join(project, first.path));
    for (const [bytes, size] of [
      [png, 1080],
      [await readFile(join(project, second.path)), 2160],
    ] as const) {
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
    }

    if (process.platform === "linux") {
      const require = createRequire(
        new URL("../packages/designkit/dist/cli.js", import.meta.url),
      );
      const sharp = require("sharp");
      const baseline = await readFile(
        new URL("./fixtures/social-launch-linux.png", import.meta.url),
      );
      const reference: Buffer = await sharp(baseline).raw().toBuffer();
      const actual: Buffer = await sharp(png).resize(216, 216).raw().toBuffer();
      expect(actual.length).toBe(reference.length);
      const averageDelta =
        actual.reduce(
          (sum, value, index) => sum + Math.abs(value - reference[index]),
          0,
        ) / actual.length;
      expect(averageDelta).toBeLessThan(3);
    }

    const { server, origin } = await startServer(project);
    try {
      const browser = await launchBrowser();
      try {
        const context = await createContext(browser, origin, {
          width: 1080,
          height: 1080,
        });
        const registry = (await readState(context, origin + "/registry")).state
          .registry!;
        const [page] = registry.projects[0].pages;
        const rendered = await readState(
          context,
          renderUrl(origin, page, page.frames[0]),
        );
        expect(rendered.errors).toEqual([]);
        const pixels = await rendered.page.evaluate(
          async (imageUrl) => {
            const image = new Image();
            image.src = imageUrl;
            await image.decode();
            const context = document.createElement("canvas").getContext("2d")!;
            context.drawImage(image, 0, 0);
            return {
              corner: context.getImageData(0, 0, 1, 1).data[3],
              center: context.getImageData(150, 100, 1, 1).data[3],
              fonts: Array.from(document.fonts, (font) => [
                font.family,
                font.status,
              ]),
            };
          },
          `data:image/png;base64,${png.toString("base64")}`,
        );
        expect(pixels.corner).toBe(0);
        expect(pixels.center).toBe(255);
        expect(pixels.fonts).toEqual(
          expect.arrayContaining([["Space Grotesk", "loaded"]]),
        );
      } finally {
        await browser.close();
      }
    } finally {
      await server.close();
    }
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}, 30_000);

test("rejects traversal and symlinked output directories", async () => {
  const project = await mkdtemp(join(tmpdir(), "designkit-path-"));
  try {
    await expect(outputPath(project, "../outside.png")).rejects.toThrow(
      "inside",
    );
    await symlink(tmpdir(), join(project, "output"), "junction");
    await expect(outputPath(project, "output/outside.png")).rejects.toThrow(
      "Unsafe",
    );
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});

test("discovers, validates and exports source-authored variant branches", async () => {
  const project = await mkdtemp(join(example, ".variants-test-"));
  const entry = join(project, "src/designkit.root.tsx");
  const base = "demo/history/card";
  const sharp = createRequire(
    new URL("../packages/designkit/dist/cli.js", import.meta.url),
  )("sharp");
  const design = (active: string, parent = "original", failure = false) => `
    import { Root, Project, Page, Frame, Variant } from "@sashaangelm/designkit";
    function Broken() { throw new Error("Artwork failed"); }
    export default function App() {
      return <Root><Project id="demo" name="Demo"><Page id="history" name="History">
        <Frame id="legacy" name="Legacy" width={100} height={80} background="gold" />
        <Frame id="card" name="Card" width={100} height={80} activeVariant="${active}">
          <Variant id="original" name="Original"><div style={{ background: "red", position: "absolute", inset: 0 }} /></Variant>
          <Variant id="contrast" name="Contrast" parent="original">
            <Frame id="detail" name="Detail" width={30} height={20} background="blue" exports={[{ format: "png" }]} />
          </Variant>
          <Variant id="minimal" name="Minimal" parent="${parent}">${failure ? "<Broken />" : '<div style={{ background: "lime", position: "absolute", inset: 0 }} />'}</Variant>
        </Frame>
      </Page></Project></Root>;
    }
  `;
  try {
    await cp(join(example, "src"), join(project, "src"), { recursive: true });
    await writeFile(entry, design("contrast"));
    const { inspectProject } =
      await import("../packages/designkit/dist/exporter.js");
    const list = await inspectProject(project);
    expect(list.errors).toEqual([]);
    expect(list.projects[0].pages[0].frames[1]).toMatchObject({
      activeVariant: "contrast",
      variants: [
        { id: "original", declaration: { file: "src/designkit.root.tsx" } },
        { id: "contrast", parent: "original" },
        { id: "minimal", parent: "original" },
      ],
      nested: [{ id: "detail" }],
    });
    const batch = await exportProject(project, {});
    expect(batch.errors).toEqual([]);
    expect(
      batch.files.map(({ selector, variant }) => [selector, variant]),
    ).toEqual([
      ["demo/history/legacy", undefined],
      [base, "contrast"],
      [base + "/detail", "contrast"],
    ]);
    const targets = [
      base + "@original",
      base + "@minimal",
      base + "@contrast/detail",
    ];
    const exact = await exportProject(project, { frame: targets });
    expect(exact.errors).toEqual([]);
    expect(exact.files.map(({ path }) => path)).toEqual([
      "output/demo/history/card@original/@frame.png",
      "output/demo/history/card@minimal/@frame.png",
      "output/demo/history/card@contrast/detail.png",
    ]);
    async function pixel(path: string) {
      const data = await sharp(await readFile(join(project, path)))
        .extract({ left: 1, top: 1, width: 1, height: 1 })
        .removeAlpha()
        .raw()
        .toBuffer();
      return [...data];
    }
    expect(
      await Promise.all(exact.files.map(({ path }) => pixel(path))),
    ).toEqual([
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
    ]);
    await writeFile(entry, design("minimal"));
    const changed = await exportProject(project, { frame: [base, ...targets] });
    expect(changed.errors).toEqual([]);
    expect(changed.files[0]).toMatchObject({
      variant: "minimal",
      status: "rendered",
    });
    expect(await pixel(changed.files[0].path)).toEqual([0, 255, 0]);
    expect(
      await Promise.all(changed.files.slice(1).map(({ path }) => pixel(path))),
    ).toEqual([
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
    ]);
    await writeFile(entry, design("contrast", "original", true));
    expect((await inspectProject(project)).errors).toEqual([]);
    expect((await inspectProject(project, true)).errors).toEqual([
      expect.objectContaining({
        code: "RENDER_FAILED",
        selector: base + "@minimal",
      }),
    ]);
    await writeFile(entry, design("contrast", "minimal"));
    expect((await inspectProject(project, true)).errors).toEqual([
      expect.objectContaining({
        code: "INVALID_VARIANTS",
        message: expect.stringContaining("Cycle"),
      }),
    ]);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}, 60_000);

test("validates variant graphs without invoking artwork", async () => {
  const { createElement, Fragment } = createRequire(
    new URL("../packages/designkit/dist/cli.js", import.meta.url),
  )("react");
  const { frameHistory, Variant } =
    await import("../packages/designkit/dist/variants.js");
  function variant(id: string, parent?: string) {
    return createElement(
      Variant,
      { id, name: id, parent },
      createElement(() => {
        throw new Error("Artwork should stay unmounted");
      }),
    );
  }
  const root = variant("original");
  const child = variant("revision", "original");
  expect(
    frameHistory(createElement(Fragment, null, root), undefined)?.activeVariant,
  ).toBe("original");
  expect(() => frameHistory([root, child], undefined)).toThrow(
    /Set activeVariant/,
  );
  expect(() => frameHistory([root, child], "missing")).toThrow(
    /Unknown activeVariant/,
  );
  expect(() => frameHistory([root, root], "original")).toThrow(
    /Duplicate variant ID/,
  );
  expect(() => frameHistory([root, variant("other")], "original")).toThrow(
    /exactly one root/,
  );
  expect(() =>
    frameHistory([root, variant("revision", "absent")], "original"),
  ).toThrow(/unknown parent/);
  expect(() => frameHistory([root, createElement("div")], "original")).toThrow(
    /only <Variant>/,
  );
});
