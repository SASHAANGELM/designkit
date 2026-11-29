import { cp, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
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
      await readFile(join(project, ".designkit-cache/exports.json"), "utf8"),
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
