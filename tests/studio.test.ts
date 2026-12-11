import { execFile as execFileCallback } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { launchBrowser } from "../packages/designkit/dist/browser.js";
import { exportProject } from "../packages/designkit/dist/exporter.js";
import { startStudio } from "../packages/designkit/dist/studio-server.js";
import { saveThread } from "../packages/designkit/dist/threads.js";

const sdk = fileURLToPath(new URL("../packages/designkit", import.meta.url));
const example = fileURLToPath(new URL("../examples/basic", import.meta.url));
const execFile = promisify(execFileCallback);

async function confirmExport(
  page: Awaited<
    ReturnType<Awaited<ReturnType<typeof launchBrowser>>["newPage"]>
  >,
) {
  await page
    .getByRole("dialog", { name: "Export preview" })
    .getByRole("button", { name: "Confirm export", exact: true })
    .click();
}

async function withStudio(
  run: (info: {
    project: string;
    origin: string;
    opened: string[];
  }) => Promise<void>,
  useLauncher = false,
) {
  const project = await mkdtemp(join(example, ".studio-test-"));
  try {
    await cp(join(example, "src"), join(project, "src"), { recursive: true });
    // Simulate a design repository with its own installed SDK copy.
    const installed = join(project, "node_modules/@sashaangelm/designkit");
    await mkdir(installed, { recursive: true });
    await cp(join(sdk, "package.json"), join(installed, "package.json"));
    await cp(join(sdk, "dist"), join(installed, "dist"), { recursive: true });
    const settings = join(project, "test-agent.json");
    if (useLauncher) {
      const script = join(project, "test-agent.mjs");
      await writeFile(
        script,
        `
        import { readFile, writeFile } from "node:fs/promises";
        const briefPath = process.argv[2];
        const brief = await readFile(briefPath, "utf8");
        await writeFile("agent-result.json", JSON.stringify({ brief, briefPath, cwd: process.cwd() }));
      `,
      );
      await writeFile(
        settings,
        JSON.stringify({
          name: "Test launcher",
          executable: process.execPath,
          args: [script],
        }),
      );
    }
    const opened: string[] = [];
    const { server, origin } = await startStudio(
      project,
      undefined,
      async (folder) => {
        opened.push(folder);
      },
      settings,
    );
    try {
      await run({ project, origin, opened });
    } finally {
      await server.close();
    }
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

test("protects Studio exports and matches the headless CLI pipeline", async () => {
  await withStudio(async ({ project, origin, opened }) => {
    const sourcePath = join(project, "src/designs/social.design.tsx");
    const source = await readFile(sourcePath, "utf8");
    const html = await (await fetch(origin)).text();
    const token = html.match(
      /name="designkit-token" content="([a-f0-9]+)"/,
    )?.[1];
    expect(token).toHaveLength(64);
    const endpoint = origin + "/api/export";
    expect((await fetch(endpoint)).status).toBe(405);
    const request = (payload: unknown, requestOrigin = origin, key = token!) =>
      fetch(endpoint, {
        method: "POST",
        headers: {
          origin: requestOrigin,
          "x-designkit-token": key,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    expect(
      (
        await request(
          { selector: "field-notes/social/launch" },
          "http://127.0.0.1:9",
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request(
          { selector: "field-notes/social/launch" },
          origin,
          "wrong",
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request({
          selector: "field-notes/social/launch",
          path: "../elsewhere",
        })
      ).status,
    ).toBe(400);
    expect((await request({ selector: "../outside" })).status).toBe(400);
    expect((await request({ selector: "x".repeat(10_000) })).status).toBe(413);

    expect((await request({ all: true, project: "field-notes" })).status).toBe(
      400,
    );
    expect((await request({ project: "../other" })).status).toBe(400);
    expect((await request({ page: "field-notes/../outside" })).status).toBe(
      400,
    );
    expect((await request({})).status).toBe(400);

    const selection = { selector: "field-notes/social/launch", reveal: true };
    const previewOptions = { selector: selection.selector, dryRun: true };
    expect((await request(previewOptions, origin, "wrong")).status).toBe(403);
    expect((await request({ ...previewOptions, reveal: true })).status).toBe(
      400,
    );
    const preview = await request(previewOptions);
    expect(preview.status).toBe(200);
    expect((await preview.json()).plan).toEqual([
      expect.objectContaining({
        path: "output/field-notes/social/launch.png",
        width: 1080,
        height: 1080,
        status: "render",
      }),
    ]);
    await expect(
      readFile(join(project, ".designkit/cache/exports.json")),
    ).rejects.toMatchObject({ code: "ENOENT" });
    await expect(realpath(join(project, "output"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(opened).toEqual([]);
    const response = await request(selection);
    const studio = await response.json();
    expect(response.status, JSON.stringify(studio)).toBe(200);
    expect(studio.errors).toEqual([]);
    expect(studio.files[0].status).toBe("rendered");
    const image = join(project, "output/field-notes/social/launch.png");
    const bytes = await readFile(image);
    const folder = await realpath(dirname(image));
    expect(opened).toEqual([folder]);
    const repeated = await request(selection);
    expect(repeated.status).toBe(200);
    expect((await repeated.json()).files[0].status).toBe("cached");
    expect(opened).toEqual([folder, folder]);
    expect(await readFile(image)).toEqual(bytes);

    await rm(image);
    await mkdir(image);
    const blockedPreview = await request(previewOptions);
    expect(blockedPreview.status).toBe(422);
    expect((await blockedPreview.json()).plan[0].status).toBe("blocked");
    const nonFile = await request(selection);
    expect(nonFile.status).toBe(422);
    expect((await nonFile.json()).errors[0].existingPath).toBeUndefined();
    expect(opened).toHaveLength(2);
    await rm(image, { recursive: true });
    const cli = await exportProject(project, {
      frame: ["field-notes/social/launch"],
      force: true,
    });
    expect(cli.errors).toEqual([]);
    expect(await readFile(image)).toEqual(bytes);
    expect(await readFile(sourcePath, "utf8")).toBe(source);

    await writeFile(sourcePath, source.replace("Make room", "Make space"));
    const changed = await exportProject(project, {
      frame: [selection.selector],
    });
    expect(changed.files[0].status).toBe("rendered");
    expect(changed.errors).toEqual([]);
    expect(await readFile(image)).not.toEqual(bytes);
  });
}, 30_000);

test("lays out the Studio workspace and exports from the header", async () => {
  await withStudio(async ({ project, origin, opened }) => {
    const sourcePath = join(project, "src/designs/social.design.tsx");
    const source = await readFile(sourcePath, "utf8");
    await writeFile(
      sourcePath,
      source.replace(
        "</Page>",
        '<Frame id="banner" name="Banner" width={1080} height={450} /></Page>',
      ),
    );

    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 800, height: 540 },
      });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: (text: string) => {
              sessionStorage.setItem("copiedCommand", text);
              return Promise.resolve();
            },
          },
        });
      });
      await page.goto(origin);
      const header = page.getByRole("banner");
      const navigation = page.getByRole("navigation", {
        name: "Design navigation",
      });
      const workspace = page.getByRole("main");
      const frameList = page.getByRole("navigation", {
        name: "Frames",
        exact: true,
      });
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      const launch = page.getByText("Launch post · 1080 × 1080", {
        exact: true,
      });
      const banner = page.getByText("Banner · 1080 × 450", { exact: true });
      await banner.waitFor();
      const launchSource = "src/designs/social.design.tsx:41:7";
      const sourceLink = inspector.getByRole("link", {
        name: "Open in editor",
      });
      await sourceLink.waitFor();
      expect(await sourceLink.getAttribute("href")).toMatch(
        /^vscode:\/\/file\/.*\/src\/designs\/social\.design\.tsx:41:7$/,
      );
      const copySource = inspector.getByRole("button", {
        name: "Copy source location",
      });
      const copySourceBox = (await copySource.boundingBox())!;
      const sourceLinkBox = (await sourceLink.boundingBox())!;
      expect(sourceLinkBox.y).toBeCloseTo(copySourceBox.y);
      expect(sourceLinkBox.x).toBeGreaterThan(copySourceBox.x);
      expect(await sourceLink.textContent()).toBe("");
      await copySource.click();
      expect(
        await page.evaluate(() => sessionStorage.getItem("copiedCommand")),
      ).toBe(launchSource);

      const headerBox = (await header.boundingBox())!;
      const navBox = (await navigation.boundingBox())!;
      const workspaceBox = (await workspace.boundingBox())!;
      const inspectorBox = (await inspector.boundingBox())!;
      const framesBox = (await frameList.boundingBox())!;
      expect(
        await frameList
          .getByRole("button", { name: "Launch post", exact: true })
          .getAttribute("aria-current"),
      ).toBe("true");
      await frameList
        .getByRole("button", { name: "Banner", exact: true })
        .waitFor();
      expect(
        await frameList
          .getByRole("button", { name: "Field Notes", exact: true })
          .count(),
      ).toBe(0);
      expect(
        await frameList
          .getByRole("button", { name: "Social Media", exact: true })
          .count(),
      ).toBe(0);
      expect(workspaceBox.y).toBe(headerBox.y + headerBox.height);
      expect(
        await header.evaluate(
          (node) => getComputedStyle(node).borderBottomWidth,
        ),
      ).toBe("1px");
      expect(navBox.y).toBeGreaterThanOrEqual(headerBox.y);
      expect(navBox.y + navBox.height).toBeLessThan(workspaceBox.y);
      expect(workspaceBox.x).toBe(0);
      const footer = (await page.getByRole("contentinfo").boundingBox())!;
      expect(framesBox.x).toBe(workspaceBox.x);
      expect(inspectorBox.x + inspectorBox.width).toBe(
        workspaceBox.x + workspaceBox.width,
      );
      for (const sidebar of [framesBox, inspectorBox]) {
        expect(sidebar.y).toBe(workspaceBox.y);
        expect(sidebar.y + sidebar.height).toBe(footer.y);
      }
      expect(footer.y + footer.height).toBe(page.viewportSize()!.height);
      expect(
        await page
          .getByLabel("Canvas controls")
          .evaluate((node) => Boolean(node.closest("footer"))),
      ).toBe(true);

      const launchBox = (await launch.boundingBox())!;
      const bannerBox = (await banner.boundingBox())!;
      expect(launchBox.y).toBeCloseTo(bannerBox.y);
      expect(launchBox.x).toBeGreaterThan(framesBox.x + framesBox.width);
      expect(bannerBox.x).toBeGreaterThan(launchBox.x + launchBox.width);
      expect(bannerBox.x + bannerBox.width).toBeLessThan(inspectorBox.x);

      const dismiss = header.getByRole("button", {
        name: "Dismiss export result",
      });
      async function exportScope(label: string, summary: string | RegExp) {
        await header.getByRole("button", { name: label, exact: true }).click();
        await confirmExport(page);
        await header
          .getByRole("status")
          .getByText(summary, { exact: true })
          .waitFor();
        await dismiss.click();
      }
      const exportPath = "output/field-notes/social/launch.png";
      const exportPathRow = inspector.getByText(exportPath, { exact: true });
      const pageExportButton = header.getByRole("button", {
        name: "Export page",
        exact: true,
      });
      await pageExportButton.click();
      const exportPreview = page.getByRole("dialog", {
        name: "Export preview",
      });
      await exportPreview
        .getByText("Will render · 1080 × 1080 px", { exact: true })
        .waitFor();
      expect(
        await exportPreview.getByText(exportPath, { exact: true }).count(),
      ).toBe(1);
      await page.keyboard.press("Control+k");
      expect(
        await page
          .getByRole("dialog", { name: "Search workspace" })
          .isVisible(),
      ).toBe(false);
      await page.keyboard.press("Escape");
      await exportPreview.waitFor({ state: "hidden" });
      expect(
        await pageExportButton.evaluate(
          (button) => document.activeElement === button,
        ),
      ).toBe(true);
      await expect(realpath(join(project, "output"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      await exportScope("Export page", "2 rendered · 0 reused");
      await exportPathRow.waitFor();
      const folder = await realpath(join(project, dirname(exportPath)));
      expect(opened).toEqual([folder]);
      await exportScope("Export page", "0 rendered · 2 reused");
      expect(opened).toEqual([folder, folder]);

      expect(
        await inspector
          .getByRole("heading", { name: "Source", exact: true })
          .count(),
      ).toBe(0);
      const copy = inspector.getByRole("button", { name: "Copy CLI command" });
      expect(
        await copy.evaluate((node) => getComputedStyle(node).backgroundColor),
      ).toBe("rgb(96, 70, 191)");
      const frameDocument = page.frameLocator('iframe[title="Launch post"]');
      expect(
        await frameDocument
          .locator("html")
          .evaluate((node) =>
            getComputedStyle(node).getPropertyValue("--spacing"),
          ),
      ).toBe("");
      const tooltip = page.getByRole("tooltip");
      await copy.hover();
      await tooltip.getByText("Copy the CLI command for this export").waitFor();
      await page.keyboard.press("Escape");
      await tooltip.waitFor({ state: "hidden" });
      await copy.click();
      await inspector
        .locator("#dk-export")
        .getByRole("status")
        .getByText("Copied", { exact: true })
        .waitFor();
      expect(
        await page.evaluate(() => sessionStorage.getItem("copiedCommand")),
      ).toBe("npx designkit export --frame field-notes/social/launch");
      const format = inspector.getByLabel("Format");
      await format.selectOption("webp");
      await inspector.getByLabel("Scale").selectOption("2");
      await copy.press("Enter");
      expect(
        await page.evaluate(() => sessionStorage.getItem("copiedCommand")),
      ).toBe(
        "npx designkit export --frame field-notes/social/launch --format webp --scale 2",
      );
      const blockedPath = "output/field-notes/social/launch@2x.webp";
      await mkdir(join(project, blockedPath));
      await inspector
        .getByRole("button", { name: "Export selected", exact: true })
        .click();
      await exportPreview.getByText("Blocked · 2160 × 2160 px").waitFor();
      expect(
        await exportPreview.getByText(blockedPath, { exact: true }).count(),
      ).toBe(1);
      expect(
        await exportPreview
          .getByRole("button", { name: "Confirm export" })
          .isEnabled(),
      ).toBe(false);
      await exportPreview
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await rm(join(project, blockedPath), { recursive: true });
      await format.selectOption("");
      await inspector
        .getByRole("button", { name: "Export selected", exact: true })
        .click();
      await exportPreview
        .getByText("Will reuse · 1080 × 1080 px", { exact: true })
        .waitFor();
      await confirmExport(page);
      await inspector
        .getByText("Reused existing export", { exact: true })
        .waitFor();
      expect(await exportPathRow.count()).toBe(1);
      expect(await exportPathRow.getAttribute("title")).toBe(exportPath);
      expect(
        await exportPathRow.evaluate(
          (node) => getComputedStyle(node).whiteSpace,
        ),
      ).toBe("nowrap");
      expect(opened).toEqual([folder, folder, folder]);

      const canvas = page.getByRole("region", { name: /^Design canvas/ });
      const artboards = canvas.locator("[data-artboard]");
      const active = canvas.locator("[data-artboard][data-active]");
      const background = () =>
        canvas.evaluate((node) =>
          getComputedStyle(node).backgroundPosition.split(" ").map(parseFloat),
        );
      const [x, y] = await background();
      const desktopCanvas = (await canvas.boundingBox())!;
      const blankX = desktopCanvas.x + 8;
      const blankY = desktopCanvas.y + 12;
      await page.mouse.move(blankX, blankY);
      await page.mouse.down();
      await page.mouse.move(blankX + 43, blankY + 36, { steps: 4 });
      await page.mouse.up();
      expect(await background()).toEqual([x + 43, y + 36]);
      expect((await launch.boundingBox())!.x).toBeCloseTo(launchBox.x + 43);
      expect(await active.count()).toBe(1);
      expect(
        await canvas.evaluate((node) => getComputedStyle(node).outlineStyle),
      ).toBe("none");

      await page.mouse.click(blankX, blankY);
      expect(await active.count()).toBe(0);
      await inspector.getByText("Select a frame to inspect.").waitFor();
      await frameList.waitFor();
      expect(
        await header
          .getByRole("button", { name: "Export page", exact: true })
          .isEnabled(),
      ).toBe(true);
      await page.reload();
      await banner.waitFor();
      expect(await active.count()).toBe(0);

      expect(
        await navigation.getByRole("button", { name: "Switch frame" }).count(),
      ).toBe(0);
      await frameList
        .getByRole("button", { name: "Banner", exact: true })
        .click();
      await inspector.getByRole("heading", { name: "Banner" }).waitFor();
      expect(await active.getAttribute("data-artboard")).toBe("banner");

      const badge = frameList.getByRole("button", {
        name: "Field notes badge",
      });
      await badge.click();
      await inspector
        .getByText("field-notes/social/launch/badge", { exact: true })
        .waitFor();
      await inspector
        .getByText("src/designs/social.design.tsx:12:9", { exact: true })
        .waitFor();
      expect(await sourceLink.getAttribute("href")).toMatch(
        /\/src\/designs\/social\.design\.tsx:12:9$/,
      );
      expect(await badge.getAttribute("aria-current")).toBe("true");
      expect(await artboards.count()).toBe(2);
      await frameList
        .getByRole("button", { name: "Launch post", exact: true })
        .click();
      expect(
        await navigation.getByRole("button", { name: "Switch frame" }).count(),
      ).toBe(0);
      const frameTitle = inspector.getByRole("heading", {
        name: "Launch post",
        exact: true,
      });
      const openFrame = inspector.getByRole("button", { name: "Open frame" });
      expect(
        await inspector
          .getByRole("heading", { name: "Frame", exact: true })
          .count(),
      ).toBe(0);
      expect(await openFrame.textContent()).toBe("");
      expect((await openFrame.boundingBox())!.x).toBeGreaterThan(
        (await frameTitle.boundingBox())!.x,
      );
      await openFrame.press("Enter");
      await navigation
        .getByRole("button", { name: "Frame: Launch post" })
        .waitFor();
      expect(await artboards.count()).toBe(1);
      await badge.waitFor();
      expect(
        await frameList
          .getByRole("button", { name: "Launch post", exact: true })
          .count(),
      ).toBe(0);
      expect(await openFrame.count()).toBe(0);
      expect(
        await canvas.evaluate((node) => getComputedStyle(node).backgroundImage),
      ).toBe("none");
      expect(
        await artboards.evaluate((node) => getComputedStyle(node).outlineStyle),
      ).toBe("none");
      expect(await canvas.locator("[data-artboard-label]").count()).toBe(0);

      await exportScope("Export frame", "0 rendered · 1 reused");

      const switchFrame = navigation.getByRole("button", {
        name: "Switch frame",
      });
      expect(await switchFrame.boundingBox()).toMatchObject({
        width: 24,
        height: 24,
      });
      await switchFrame.press("Enter");
      await page.keyboard.press("Tab");
      expect(
        await navigation
          .getByRole("button", { name: "Launch post", exact: true })
          .evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await page.keyboard.press("Escape");
      expect(await switchFrame.getAttribute("aria-expanded")).toBe("false");
      await expect
        .poll(() =>
          switchFrame.evaluate((node) => node === document.activeElement),
        )
        .toBe(true);

      await switchFrame.click();
      await navigation
        .getByRole("button", { name: "Banner", exact: true })
        .click();
      expect(await artboards.getAttribute("data-artboard")).toBe("banner");
      expect(await frameList.count()).toBe(0);
      // History navigation is within the shell, even after iframes have loaded.
      await page.evaluate(() => history.back());
      await page.getByRole("button", { name: "Frame: Launch post" }).waitFor();
      expect(await artboards.getAttribute("data-artboard")).toBe("launch");
      await badge.click();
      await inspector
        .getByRole("heading", { name: "Field notes badge" })
        .waitFor();
      expect(await badge.getAttribute("aria-current")).toBe("true");
      await navigation
        .getByRole("button", { name: "Page: Social Media" })
        .click();
      expect(await artboards.count()).toBe(2);
      await frameList
        .getByRole("button", { name: "Launch post", exact: true })
        .click();

      await page.setViewportSize({ width: 390, height: 700 });
      const mobileWorkspace = (await workspace.boundingBox())!;
      const mobileFrames = (await frameList.boundingBox())!;
      const mobileInspector = (await inspector.boundingBox())!;
      expect(mobileFrames.x + mobileFrames.width).toBe(mobileInspector.x);
      for (const sidebar of [mobileFrames, mobileInspector]) {
        expect(sidebar.y).toBeGreaterThan(
          mobileWorkspace.y + mobileWorkspace.height / 2,
        );
        expect(sidebar.y + sidebar.height).toBe(
          mobileWorkspace.y + mobileWorkspace.height,
        );
      }
      await page
        .getByRole("button", { name: "Fit selected frame", exact: true })
        .click();
      await expect
        .poll(async () => {
          const artboard = (await active.boundingBox())!;
          return artboard.y + artboard.height;
        })
        .toBeLessThan(Math.min(mobileFrames.y, mobileInspector.y));
      const toolbar = (await page.getByLabel("Canvas controls").boundingBox())!;
      expect(toolbar.y).toBeGreaterThan(
        mobileInspector.y + mobileInspector.height,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(390);
      const switchPage = navigation.getByRole("button", {
        name: "Switch page",
      });
      expect(await switchPage.boundingBox()).toMatchObject({
        width: 24,
        height: 24,
      });
      await switchPage.click();
      const pageOptions = navigation.getByRole("dialog", {
        name: "Switch page",
      });
      const popup = (await pageOptions.boundingBox())!;
      expect(popup.x).toBeGreaterThanOrEqual(11);
      expect(popup.x + popup.width).toBeLessThanOrEqual(379);
      await page.keyboard.press("Escape");
      await pageOptions.waitFor({ state: "hidden" });
      const zoomTrigger = page.getByLabel("Zoom level");
      await zoomTrigger.click();
      const zoomOptions = page.getByRole("dialog", { name: "Zoom options" });
      const zoomPopup = (await zoomOptions.boundingBox())!;
      expect(zoomPopup.y + zoomPopup.height).toBeLessThan(toolbar.y);
      await page.keyboard.press("Escape");
      await zoomOptions.waitFor({ state: "hidden" });
      await navigation
        .getByRole("button", { name: "Project: Field Notes" })
        .click();
      await exportScope("Export project", "0 rendered · 2 reused");
      expect(opened.at(-1)).toBe(
        await realpath(join(project, "output/field-notes")),
      );
      expect(
        await navigation
          .getByRole("button", { name: "Switch project" })
          .boundingBox(),
      ).toMatchObject({ width: 24, height: 24 });
      await header.getByRole("button", { name: "Designkit Studio" }).click();
      await exportScope("Export all", /^[1-9]\d* rendered · 2 reused$/);
      expect(opened.at(-1)).toBe(await realpath(join(project, "output")));
      expect(
        (
          await readFile(
            join(project, "output/studio/announcements/banner.png"),
          )
        ).readUInt32BE(16),
      ).toBe(1200);
    } finally {
      await browser.close();
    }
  });
}, 60_000);

test("updates Studio discovery on source edits, additions and deletions", async () => {
  await withStudio(async ({ project, origin }) => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      await page.goto(origin);
      const navigation = page.getByRole("navigation", {
        name: "Design navigation",
      });
      const workspace = page.getByRole("main");
      await navigation
        .getByRole("button", { name: "Page: Social Media" })
        .waitFor();
      await workspace.locator("[data-artboard]").dblclick();
      await navigation.getByRole("button", { name: "Switch frame" }).click();
      const badge = page
        .getByRole("dialog", { name: "Switch frame" })
        .getByRole("button", { name: "Field notes badge", exact: true });
      await badge.press("Enter");
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      await inspector
        .getByText("field-notes/social/launch/badge", { exact: true })
        .waitFor();
      const focusedArtwork = workspace.locator("[data-artboard]");
      expect(
        await focusedArtwork.evaluate(
          (node) => getComputedStyle(node).clipPath,
        ),
      ).toMatch(/^inset\(/);
      const zoom = page.getByLabel("Zoom level");
      const before = await zoom.textContent();
      await page.getByRole("button", { name: "Zoom in" }).press("Enter");
      await expect.poll(() => zoom.textContent()).not.toBe(before);
      await page
        .getByRole("button", { name: "Export selected" })
        .press("Enter");
      await confirmExport(page);
      await inspector
        .getByRole("status")
        .getByText("output/field-notes/social/launch/badge.png", {
          exact: true,
        })
        .waitFor();
      expect(
        (
          await readFile(
            join(project, "output/field-notes/social/launch/badge.png"),
          )
        ).readUInt32BE(16),
      ).toBe(264);
      await inspector
        .getByText("Rendered new export", { exact: true })
        .waitFor();
      const sourcePath = join(project, "src/designs/social.design.tsx");
      const source = await readFile(sourcePath, "utf8");
      await writeFile(
        sourcePath,
        source.replace("Social Media", "Social Posts"),
      );
      await navigation
        .getByRole("button", { name: "Page: Social Posts" })
        .waitFor();
      await inspector
        .getByText("Render inputs changed since export", { exact: true })
        .waitFor();
      const switchProject = navigation.getByRole("button", {
        name: "Switch project",
      });
      const home = page.getByRole("button", { name: "Designkit Studio" });
      await home.click();
      await workspace.getByRole("heading", { name: "Projects" }).waitFor();
      expect(await navigation.count()).toBe(0);
      await workspace
        .getByRole("button", {
          name: "Field Notes 1 page · 1 frame",
          exact: true,
        })
        .waitFor();
      await workspace
        .getByRole("button", {
          name: "Studio Graphics 1 page · 2 frames",
          exact: true,
        })
        .click();
      expect(
        await navigation.getByRole("button", { name: "Switch page" }).count(),
      ).toBe(0);
      expect(
        await navigation.getByRole("button", { name: "Switch frame" }).count(),
      ).toBe(0);
      await workspace
        .getByRole("heading", { name: "Studio Graphics" })
        .waitFor();
      await workspace.getByRole("button", { name: /^Announcements/ }).click();
      await workspace.locator('[data-artboard="banner"]').waitFor();
      await switchProject.click();
      await navigation
        .getByRole("button", { name: "Field Notes", exact: true })
        .click();
      await workspace.getByRole("heading", { name: "Field Notes" }).waitFor();
      await workspace.getByRole("button", { name: /^Social Posts/ }).waitFor();
      expect(await workspace.locator("[data-artboard]").count()).toBe(0);

      const added = join(project, "src/designs/new.design.tsx");
      await writeFile(
        added,
        `import { Page } from '@sashaangelm/designkit'; export default function NewPage() { return <Page id="new" name="Second page" />; }`,
      );
      const rootPath = join(project, "src/designkit.root.tsx");
      const root = await readFile(rootPath, "utf8");
      expect(
        await workspace.getByRole("button", { name: /^Second page/ }).count(),
      ).toBe(0);
      await writeFile(
        rootPath,
        'import NewPage from "./designs/new.design.js";\n' +
          root.replace("<SocialPage />", "<SocialPage /><NewPage />"),
      );
      await workspace.getByRole("button", { name: /^Second page/ }).waitFor();
      expect(
        await navigation.getByRole("button", { name: "Switch page" }).count(),
      ).toBe(0);
      await workspace.getByRole("button", { name: /^Social Posts/ }).click();
      const switchPage = navigation.getByRole("button", {
        name: "Switch page",
      });
      await switchPage.click();
      await navigation
        .getByRole("button", { name: "Second page", exact: true })
        .click();
      await workspace.getByText("No frames on this page").waitFor();
      await navigation
        .getByRole("button", { name: "Project: Field Notes" })
        .click();
      await workspace.getByRole("button", { name: /^Second page/ }).waitFor();

      await writeFile(rootPath, root);
      await rm(added);
      await workspace
        .getByRole("button", { name: /^Second page/ })
        .waitFor({ state: "detached" });
    } finally {
      await browser.close();
    }
  });
}, 35_000);

test("selects artboards by their labels, exports only the selection, and changes zoom from its menu", async () => {
  await withStudio(async ({ project, origin }) => {
    const sourcePath = join(project, "src/designs/social.design.tsx");
    const source = await readFile(sourcePath, "utf8");
    await writeFile(
      sourcePath,
      source.replace(
        "</Page>",
        `
      <Frame id="banner" name="Banner" width={720} height={480} />
      <Frame id="other" name="Other" width={540} height={320} />
    </Page>`,
      ),
    );

    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1080, height: 680 },
      });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: (text: string) => {
              sessionStorage.setItem("copiedCommand", text);
              return Promise.resolve();
            },
          },
        });
      });
      await page.goto(origin);
      const wordmark = page.getByRole("button", { name: "Designkit Studio" });
      await wordmark.waitFor();
      expect(await wordmark.textContent()).toBe("designkit studio");
      expect(
        await page.evaluate(async () =>
          (
            await Promise.all(
              [300, 700].map((weight) =>
                document.fonts.load(`${weight} 17px "Studio Space Grotesk"`),
              ),
            )
          ).every(
            (faces) => faces.length === 1 && faces[0].status === "loaded",
          ),
        ),
      ).toBe(true);

      const canvas = page.getByRole("region", { name: /^Design canvas/ });
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      const frames = page.getByRole("navigation", {
        name: "Frames",
        exact: true,
      });
      const launch = canvas.getByRole("button", {
        name: "Launch post · 1080 × 1080",
        exact: true,
      });
      const banner = canvas.getByRole("button", {
        name: "Banner · 720 × 480",
        exact: true,
      });
      const navigation = page.getByRole("navigation", {
        name: "Design navigation",
      });
      const projectButton = navigation.getByRole("button", {
        name: "Project: Field Notes",
      });
      const projectToggle = navigation.getByRole("button", {
        name: "Switch project",
      });
      expect(
        (await navigation.boundingBox())!.x -
          ((await wordmark.boundingBox())!.x +
            (await wordmark.boundingBox())!.width),
      ).toBeGreaterThan(16);
      expect(
        await projectButton.evaluate(
          (node) => getComputedStyle(node).borderTopWidth,
        ),
      ).toBe("0px");
      const mainButton = (await projectButton.boundingBox())!;
      const toggleButton = (await projectToggle.boundingBox())!;
      expect(toggleButton.x + toggleButton.width).toBeLessThanOrEqual(
        mainButton.x + mainButton.width,
      );
      expect(
        await navigation.locator("[data-breadcrumb-separator]").count(),
      ).toBe(1);
      expect(
        await wordmark.evaluate(
          (node) =>
            Number.parseFloat(
              getComputedStyle(node.querySelector("[data-brand-edition]")!)
                .fontSize,
            ) <
            Number.parseFloat(
              getComputedStyle(node.querySelector("[data-brand-name]")!)
                .fontSize,
            ),
        ),
      ).toBe(true);

      const world = canvas.locator("[data-canvas-world]");
      await world.evaluate((node) => {
        node.setAttribute("data-view-updates", "0");
        new MutationObserver((records) => {
          const total =
            Number(node.getAttribute("data-view-updates")) + records.length;
          node.setAttribute("data-view-updates", String(total));
        }).observe(node, { attributes: true, attributeFilter: ["style"] });
      });
      const zoom = page.getByLabel("Zoom level");
      const initialZoom = Number.parseFloat((await zoom.textContent()) ?? "");
      await banner.click();
      await inspector.getByRole("heading", { name: "Banner" }).waitFor();
      const framesBox = (await frames.boundingBox())!;
      const inspectorBox = (await inspector.boundingBox())!;
      const center = (framesBox.x + framesBox.width + inspectorBox.x) / 2;
      const bannerBox = () =>
        canvas.locator('[data-artboard="banner"]').boundingBox();
      await expect
        .poll(async () => {
          const box = (await bannerBox())!;
          return box.x + box.width / 2;
        })
        .toBeCloseTo(center, 0);
      expect(
        Number.parseFloat((await zoom.textContent()) ?? ""),
      ).toBeGreaterThan(initialZoom);
      expect(
        Number(await world.getAttribute("data-view-updates")),
      ).toBeGreaterThan(2);
      await expect
        .poll(() =>
          world.evaluate(async (node) => {
            const element = node as HTMLElement;
            const before = element.style.transform;
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            return element.style.transform === before;
          }),
        )
        .toBe(true);
      const transform = await world.evaluate(
        (node) => (node as HTMLElement).style.transform,
      );
      await frames
        .getByRole("button", { name: "Launch post", exact: true })
        .click({ modifiers: ["Shift"] });
      expect(
        await world.evaluate((node) => (node as HTMLElement).style.transform),
      ).toBe(transform);
      await inspector
        .getByRole("heading", { name: "2 frames selected" })
        .waitFor();
      expect(await canvas.locator("[data-artboard][data-active]").count()).toBe(
        2,
      );
      expect(await launch.getAttribute("aria-pressed")).toBe("true");
      await frames
        .getByRole("button", { name: "Launch post", exact: true })
        .click({ modifiers: ["Shift"] });
      await inspector.getByRole("heading", { name: "Banner" }).waitFor();
      await frames
        .getByRole("button", { name: "Launch post", exact: true })
        .press("Shift+Enter");
      await inspector
        .getByRole("heading", { name: "2 frames selected" })
        .waitFor();
      await page.reload();
      await inspector
        .getByRole("heading", { name: "2 frames selected" })
        .waitFor();

      await inspector.getByRole("button", { name: "Copy CLI command" }).click();
      expect(
        await page.evaluate(() => sessionStorage.getItem("copiedCommand")),
      ).toBe(
        "npx designkit export --frame field-notes/social/banner --frame field-notes/social/launch",
      );
      await inspector.getByRole("button", { name: "Export selected" }).click();
      await confirmExport(page);
      await inspector
        .getByText("output/field-notes/social/banner.png", { exact: true })
        .waitFor();
      await inspector
        .getByText("output/field-notes/social/launch.png", { exact: true })
        .waitFor();
      await expect(
        readFile(join(project, "output/field-notes/social/other.png")),
      ).rejects.toMatchObject({ code: "ENOENT" });

      await zoom.click();
      await page.getByRole("button", { name: "100%", exact: true }).click();
      await expect
        .poll(
          async () =>
            (await canvas.locator('[data-artboard="launch"]').boundingBox())
              ?.width,
        )
        .toBeCloseTo(1080);
      expect((await zoom.textContent())?.trim()).toBe("100%");
      await zoom.press("Enter");
      const choices = page.getByRole("dialog", { name: "Zoom options" });
      await page.keyboard.press("Tab");
      expect(
        await choices
          .getByRole("button", { name: "25%", exact: true })
          .evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await choices
        .getByRole("button", { name: "Fit selected frames", exact: true })
        .press("Enter");
      await choices.waitFor({ state: "hidden" });
      await expect
        .poll(() => zoom.evaluate((node) => node === document.activeElement))
        .toBe(true);
      await expect
        .poll(async () => (await zoom.textContent())?.trim())
        .not.toBe("100%");
      await page.emulateMedia({ reducedMotion: "reduce" });
      const transformImmediately = await world.evaluate(
        (node) => (node as HTMLElement).style.transform,
      );
      const sidebarBanner = frames.getByRole("button", {
        name: "Banner",
        exact: true,
      });
      await sidebarBanner.click();
      const reduced = await world.evaluate(async (node) => {
        const initial = (node as HTMLElement).style.transform;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        return [initial, (node as HTMLElement).style.transform];
      });
      expect(reduced[0]).not.toBe(transformImmediately);
      expect(reduced[0]).toBe(reduced[1]);
      await sidebarBanner.dblclick();
      await navigation.getByRole("button", { name: "Frame: Banner" }).waitFor();
      expect(await canvas.locator("[data-artboard]").count()).toBe(1);
      expect(
        await navigation.locator("[data-breadcrumb-separator]").count(),
      ).toBe(2);
    } finally {
      await browser.close();
    }
  });
}, 25_000);

test("centers pages that fit, keeps oversized pages top-left, and copies the frame selector", async () => {
  await withStudio(async ({ project, origin }) => {
    await writeFile(
      join(project, "src/designkit.root.tsx"),
      `
      import { Frame, Page, Project, Root } from "@sashaangelm/designkit";
      export default function App() {
        return <Root><Project id="layout" name="Layout">
          <Page id="single" name="Single">
            <Frame id="first" name="First" width={160} height={100} />
          </Page>
          <Page id="group" name="Group">
            <Frame id="first" name="First" width={160} height={100} />
            <Frame id="second" name="Second" width={140} height={80} />
          </Page>
          <Page id="wide" name="Wide">
            <Frame id="first" name="First" width={800} height={250} />
            <Frame id="second" name="Second" width={600} height={200} />
          </Page>
        </Project></Root>;
      }
    `,
    );
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1100, height: 720 },
      });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: (text: string) => {
              sessionStorage.setItem("copiedSelector", text);
              return Promise.resolve();
            },
          },
        });
      });
      const canvas = page.getByRole("region", { name: /^Design canvas/ });
      const frames = page.getByRole("navigation", {
        name: "Frames",
        exact: true,
      });
      const first = canvas.locator('[data-artboard="first"]');
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      for (const pageId of ["single", "group", "wide"]) {
        await page.goto(`${origin}/?view=page&frame=layout/${pageId}`);
        await first.waitFor();
        await frames.waitFor();
        const frame = (await first.boundingBox())!;
        const sidebar = (await frames.boundingBox())!;
        const viewport = (await canvas.boundingBox())!;
        const availableLeft = sidebar.x + sidebar.width;
        if (pageId === "wide") {
          expect(frame.width).toBeLessThan(800);
          expect(frame.x).toBeCloseTo(availableLeft + 24);
          expect(frame.y).toBeCloseTo(viewport.y + 34);
        } else {
          const last =
            pageId === "single"
              ? frame
              : (await canvas
                  .locator('[data-artboard="second"]')
                  .boundingBox())!;
          expect(frame.width).toBeCloseTo(160);
          expect((frame.x + last.x + last.width) / 2).toBeCloseTo(
            (availableLeft + viewport.x + viewport.width) / 2,
          );
          expect(frame.y + frame.height / 2).toBeCloseTo(
            viewport.y + viewport.height / 2 + 2,
          );
        }
      }
      await frames.getByRole("button", { name: "Second", exact: true }).click();
      const copy = inspector.getByRole("button", {
        name: "Copy frame selector",
        exact: true,
      });
      await copy.press("Enter");
      expect(
        await page.evaluate(() => sessionStorage.getItem("copiedSelector")),
      ).toBe("layout/wide/second");
      await page
        .getByRole("tooltip")
        .getByText("Copied", { exact: true })
        .waitFor();
    } finally {
      await browser.close();
    }
  });
}, 25_000);

test("saves exact frame and page pins and copies an agent brief", async () => {
  await withStudio(async ({ project, origin }) => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(5000);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (text: string) =>
              sessionStorage.setItem("agentBrief", text),
          },
        });
      });
      await page.goto(origin + "/?view=page&frame=field-notes/social");
      const artboard = page.locator('[data-artboard="launch"]');
      const badge = page
        .frameLocator('iframe[title="Launch post"]')
        .locator('[data-designkit-frame="badge"]');
      const panel = page.getByRole("region", { name: "Threads" });
      const buttons = page.getByLabel("Canvas controls");
      const draft = page.getByRole("region", { name: "New thread" });
      const popup = page.getByRole("region", { name: /^Thread [0-9]+$/ });
      await artboard.waitFor();
      await page
        .getByRole("button", { name: "Field notes badge", exact: true })
        .waitFor();
      const threadsToggle = panel.getByRole("button", {
        name: "Threads",
        exact: true,
      });
      await threadsToggle.click();
      expect(
        await panel.getByRole("button", { name: "Create thread" }).count(),
      ).toBe(0);
      await threadsToggle.click();
      await buttons.getByRole("button", { name: "Zoom out" }).click();
      await panel
        .getByRole("button", { name: "Create thread", exact: true })
        .click();
      const frameBox = (await artboard.boundingBox())!;
      const scale = frameBox.width / 1080;
      const badgeBox = (await badge.boundingBox())!;
      await page.mouse.click(badgeBox.x + 60 * scale, badgeBox.y + 28 * scale);
      const opener = draft.getByRole("textbox", { name: "Opening comment" });
      await opener.waitFor();
      expect(
        await opener.evaluate((input) => input === document.activeElement),
      ).toBe(true);
      await opener.fill("Give the badge more space.");
      const crumb = page.getByRole("button", {
        name: "Page: Social Media",
        exact: true,
      });
      await crumb.click();
      expect(await opener.inputValue()).toBe("Give the badge more space.");
      await threadsToggle.click();
      expect(await threadsToggle.getAttribute("aria-expanded")).toBe("true");
      expect(await opener.inputValue()).toBe("Give the badge more space.");
      await draft.getByRole("button", { name: "Post comment" }).click();
      await popup.getByRole("heading", { name: "Thread 1" }).waitFor();
      const sendReply = popup.getByRole("button", {
        name: "Reply",
        exact: true,
      });
      expect(await sendReply.isDisabled()).toBe(true);
      await popup.getByRole("button", { name: "Thread actions" }).click();
      await page.getByRole("button", { name: "Copy thread prompt" }).click();
      const single = await page.evaluate(() =>
        sessionStorage.getItem("agentBrief"),
      );
      expect(single).toContain("Read the thread’s full conversation");
      expect(single).toContain(
        "Post one concise agent reply in the selected thread",
      );
      expect(single).toContain("Frame: field-notes/social/launch/badge");
      expect(single).toMatch(
        /Source: src\/designs\/social\.design\.tsx:\d+:\d+/,
      );

      const canvas = page.getByRole("region", {
        name: "Design canvas",
        exact: false,
      });
      const canvasBox = (await canvas.boundingBox())!;
      const clickCanvasBackground = () =>
        page.mouse.click(canvasBox.x + canvasBox.width - 12, canvasBox.y + 15);
      await popup
        .getByRole("button", { name: "Opening comment actions" })
        .click();
      await page.getByRole("button", { name: "Edit opening comment" }).click();
      const editor = popup.getByRole("textbox", { name: "Opening comment" });
      await editor.fill("Unsaved changes");
      await clickCanvasBackground();
      expect(await editor.inputValue()).toBe("Unsaved changes");
      await editor.fill("Give the badge more space.");
      await clickCanvasBackground();
      await popup.waitFor({ state: "hidden" });

      await panel.getByRole("button", { name: "Place pin on canvas" }).click();
      await page.mouse.click(
        canvasBox.x + canvasBox.width / 2,
        canvasBox.y + 15,
      );
      await draft
        .getByRole("textbox", { name: /Opening comment/i })
        .fill("Add a story version here.");
      await draft.getByRole("button", { name: "Post comment" }).click();
      await popup.getByRole("heading", { name: "Thread 2" }).waitFor();

      const { stdout } = await execFile(
        process.execPath,
        [join(sdk, "dist/cli.js"), "threads", "list", "--json"],
        { cwd: project },
      );
      const { threads } = JSON.parse(stdout);
      const frame = threads.find(
        (comment: { anchor: { kind: string } }) =>
          comment.anchor.kind === "frame",
      );
      expect(frame.anchor).toMatchObject({
        selector: "field-notes/social/launch/badge",
        width: 264,
        height: 56,
      });
      expect(frame.anchor.x).toBeCloseTo(60, 0);
      expect(frame.anchor.y).toBeCloseTo(28, 0);
      expect(single).toContain(
        `Thread ${frame.id}\nFrame: ${frame.anchor.selector}\nPin: (${frame.anchor.x}, ${frame.anchor.y}) CSS px from the frame origin\nFrame at capture: 264 × 56 CSS px`,
      );
      expect(single).toContain(
        `User (${frame.createdAt}):\nGive the badge more space.`,
      );
      const pageThread = threads.find(
        (comment: { anchor: { kind: string } }) =>
          comment.anchor.kind === "page",
      );
      expect(pageThread).toMatchObject({
        anchor: {
          selector: "field-notes/social",
          x: expect.any(Number),
          y: expect.any(Number),
        },
        text: "Add a story version here.",
      });
      await panel.getByRole("button", { name: "Copy open threads" }).click();
      const batch = await page.evaluate(() =>
        sessionStorage.getItem("agentBrief"),
      );
      expect(batch).toContain("Read each thread’s full conversation");
      expect(batch).toContain(
        "Batch-export the affected frames with repeatable `--frame` flags",
      );
      expect(batch).toContain(
        "Post one concise agent reply per selected thread",
      );
      expect(batch).toContain(
        "`npx designkit threads reply <thread-id> --body-file <path>`",
      );
      expect(batch).toContain(
        `Thread ${frame.id}\nFrame: ${frame.anchor.selector}`,
      );
      expect(batch).toContain(
        `Thread ${pageThread.id}\nPage: field-notes/social\nPin: (${pageThread.anchor.x}, ${pageThread.anchor.y}) CSS px from the page origin`,
      );
      expect(batch).toContain(
        `User (${pageThread.createdAt}):\nAdd a story version here.`,
      );

      const pin = page.getByRole("button", {
        name: "Thread pin 1",
        exact: true,
      });
      const pinBefore = (await pin.boundingBox())!;
      await canvas.focus();
      await page.keyboard.press("ArrowLeft");
      expect((await pin.boundingBox())!.x).toBeCloseTo(pinBefore.x + 45);
      for (let i = 0; i < 12; i++)
        await page.keyboard.press("Shift+ArrowRight");
      await panel
        .getByRole("button", { name: /Give the badge more space/ })
        .click();
      const focusedPin = (await pin.boundingBox())!;
      const popupBox = (await popup.boundingBox())!;
      expect(focusedPin.x).toBeGreaterThan(canvasBox.x + 210);
      expect(popupBox.width).toBeCloseTo(288);
      expect(focusedPin.width).toBeCloseTo(29);
      expect(focusedPin.height).toBeCloseTo(29);
      expect(await pin.getAttribute("aria-pressed")).toBe("true");
      expect(
        await panel
          .getByRole("button", { name: /User Give the badge more space/ })
          .getAttribute("aria-current"),
      ).toBe("true");
      expect(
        popupBox.x + popupBox.width <= focusedPin.x ||
          focusedPin.x + focusedPin.width <= popupBox.x ||
          popupBox.y + popupBox.height <= focusedPin.y ||
          focusedPin.y + focusedPin.height <= popupBox.y,
      ).toBe(true);
      await page.keyboard.press("Escape");
      await pin.click();
      await popup.getByRole("heading", { name: "Thread 1" }).waitFor();
      expect(await pin.boundingBox()).toEqual(focusedPin);
      await page.keyboard.press("Escape");
      await popup.waitFor({ state: "hidden" });
      expect(
        await pin.evaluate((button) => button === document.activeElement),
      ).toBe(true);
      await page
        .getByRole("button", { name: "Page: Social Media", exact: true })
        .click();
      const dragPin = (await pin.boundingBox())!;
      await page.mouse.move(
        dragPin.x + dragPin.width / 2,
        dragPin.y + dragPin.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(dragPin.x - 45, dragPin.y - 48, { steps: 5 });
      await page.mouse.up();
      const readThread = async () =>
        JSON.parse(
          await readFile(
            join(project, ".designkit/threads", `${frame.id}.json`),
            "utf8",
          ),
        );
      await expect
        .poll(async () => (await readThread()).anchor.selector)
        .toBe("field-notes/social/launch");
      await panel
        .getByRole("button", { name: /Give the badge more space/ })
        .click();
      await popup.getByRole("button", { name: "Thread actions" }).click();
      await page
        .getByRole("button", { name: "Resolve thread", exact: true })
        .click();
      await popup.waitFor({ state: "hidden" });
      expect((await readThread()).status).toBe("resolved");
      expect(await pin.isVisible()).toBe(false);
      const row = panel.getByRole("button", {
        name: /Give the badge more space/,
      });
      expect(await row.isVisible()).toBe(false);
      await panel
        .getByRole("button", { name: "Resolved 1", exact: true })
        .click();
      await row.click();
      await popup.getByText("Resolved", { exact: true }).waitFor();
      await popup.getByRole("button", { name: "Thread actions" }).click();
      await page
        .getByRole("button", { name: "Reopen thread", exact: true })
        .click();
      await expect.poll(async () => (await readThread()).status).toBe("open");
      await popup
        .getByText("Resolved", { exact: true })
        .waitFor({ state: "hidden" });
      await page.keyboard.press("Escape");
      await popup.waitFor({ state: "hidden" });
      await page.setViewportSize({ width: 390, height: 850 });
      await row.click();
      const mobilePin = (await pin.boundingBox())!;
      const mobilePopup = (await popup.boundingBox())!;
      expect(mobilePopup.x).toBeGreaterThanOrEqual(0);
      expect(mobilePopup.x + mobilePopup.width).toBeLessThanOrEqual(390);
      expect(mobilePin.width).toBeCloseTo(29);
      expect(mobilePopup.y + mobilePopup.height).toBeLessThanOrEqual(850);
      await popup
        .getByRole("textbox", { name: "Reply" })
        .fill("A follow-up from a narrow viewport.");
      await crumb.press("Enter");
      expect(
        await popup.getByRole("textbox", { name: "Reply" }).inputValue(),
      ).toBe("A follow-up from a narrow viewport.");
      await popup.getByRole("button", { name: "Reply", exact: true }).click();
      await popup
        .getByText("A follow-up from a narrow viewport.", { exact: true })
        .waitFor();
      const replyButton = (await sendReply.boundingBox())!;
      const resizedPopup = (await popup.boundingBox())!;
      expect(replyButton.y + replyButton.height).toBeLessThanOrEqual(
        resizedPopup.y + resizedPopup.height,
      );
    } finally {
      await browser.close();
    }
  });
}, 30_000);

test("resets the page and fits threads to their frames, including in focused view", async () => {
  await withStudio(async ({ project, origin }) => {
    const sourcePath = join(project, "src/designs/social.design.tsx");
    const source = await readFile(sourcePath, "utf8");
    await writeFile(
      sourcePath,
      source.replace(
        "</Page>",
        '<Frame id="banner" name="Banner" width={700} height={260}>Banner</Frame></Page>',
      ),
    );
    const root = "field-notes/social";
    const anchor = {
      kind: "frame",
      selector: root + "/launch",
      x: 90,
      y: 80,
      width: 1080,
      height: 1080,
    } as const;
    await saveThread(project, {
      action: "create",
      anchor,
      text: "Launch thread",
    });
    await saveThread(project, {
      action: "create",
      anchor: {
        ...anchor,
        selector: root + "/banner",
        width: 700,
        height: 260,
      },
      text: "Banner thread",
    });
    await saveThread(project, {
      action: "create",
      anchor: { kind: "page", selector: root, x: 1600, y: 950 },
      text: "Page thread",
    });
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      page.setDefaultTimeout(5000);
      await page.goto(origin + "/?view=page&frame=" + root);
      const panel = page.getByRole("region", { name: "Threads" });
      const frames = page.getByRole("navigation", { name: "Frames" });
      const canvas = page.getByRole("region", { name: /^Design canvas/ });
      const toolbar = page.getByLabel("Canvas controls");
      const popup = page.getByRole("region", { name: /^Thread [0-9]+$/ });
      const launch = page.locator('[data-artboard="launch"]');
      const banner = page.locator('[data-artboard="banner"]');
      const row = panel.getByRole("button", { name: /Launch thread/ });
      const crumb = page.getByRole("button", {
        name: "Page: Social Media",
        exact: true,
      });
      await row.waitFor();
      const bannerActions = panel
        .getByRole("listitem")
        .filter({ hasText: "Banner thread" })
        .getByRole("button", { name: /^Thread \d+ actions$/ });
      const bannerNumber = (
        await bannerActions.getAttribute("aria-label")
      )?.split(" ")[1];
      expect(bannerNumber).toMatch(/^[1-3]$/);
      await frames.getByRole("button", { name: "Field notes badge" }).waitFor();
      const framesToggle = frames.getByRole("button", {
        name: "Frames",
        exact: true,
      });
      const threadsToggle = panel.getByRole("button", {
        name: "Threads",
        exact: true,
      });
      await framesToggle.press("Space");
      expect(await framesToggle.getAttribute("aria-expanded")).toBe("false");
      expect(
        await frames.getByRole("button", { name: "Field notes badge" }).count(),
      ).toBe(0);
      expect(await threadsToggle.getAttribute("aria-expanded")).toBe("true");
      await framesToggle.press("Enter");
      await frames.getByRole("button", { name: "Field notes badge" }).waitFor();
      const initial = await launch.boundingBox();
      expect(
        await toolbar
          .getByRole("button", { name: "Threads", exact: true })
          .count(),
      ).toBe(0);
      const transform = launch.locator("..");
      const recorded = await transform.evaluateHandle((element) => {
        const values = new Set<string>();
        const observer = new MutationObserver(() =>
          values.add((element as HTMLElement).style.transform),
        );
        observer.observe(element, {
          attributes: true,
          attributeFilter: ["style"],
        });
        return values;
      });
      await toolbar.getByRole("button", { name: "Zoom in" }).click();
      await expect
        .poll(() => recorded.evaluate((values) => values.size))
        .toBeGreaterThan(1);
      await crumb.click();
      await expect.poll(() => launch.boundingBox()).toEqual(initial);

      await recorded.evaluate((values) => values.clear());
      await row.click();
      await popup.waitFor();
      await expect
        .poll(() => recorded.evaluate((values) => values.size))
        .toBeGreaterThan(1);
      await frames.getByRole("button", { name: "Banner", exact: true }).click();
      await expect
        .poll(async () => (await banner.boundingBox())?.width)
        .toBeCloseTo(700);
      await recorded.evaluate((values) => values.clear());
      await crumb.click();
      await expect.poll(() => launch.boundingBox()).toEqual(initial);
      expect(await recorded.evaluate((values) => values.size)).toBeGreaterThan(
        1,
      );

      await page.emulateMedia({ reducedMotion: "reduce" });
      await frames
        .getByRole("button", { name: "Launch post", exact: true })
        .click();
      const expectedFrameFit = await launch.boundingBox();
      await toolbar.getByRole("button", { name: "Zoom out" }).click();
      await row.click();
      await expect.poll(() => launch.boundingBox()).toEqual(expectedFrameFit);
      await frames.getByRole("button", { name: "Banner", exact: true }).click();
      await popup.waitFor({ state: "hidden" });
      await crumb.click();
      await expect.poll(() => launch.boundingBox()).toEqual(initial);
      await row.click();
      const canvasBox = (await canvas.boundingBox())!;
      await page.mouse.click(
        canvasBox.x + canvasBox.width - 12,
        canvasBox.y + 15,
      );
      await popup.waitFor({ state: "hidden" });

      await frames
        .getByRole("button", { name: "Banner", exact: true })
        .dblclick();
      await page.getByRole("button", { name: "Frame: Banner" }).waitFor();
      await panel.getByText("Banner thread").waitFor();
      expect(await panel.getByText("Launch thread").count()).toBe(0);
      expect(await panel.getByText("Page thread").count()).toBe(0);
      const pin = page.getByRole("button", {
        name: `Thread pin ${bannerNumber}`,
        exact: true,
      });
      await pin.waitFor();
      expect(
        await page.getByRole("button", { name: /^Thread pin/ }).count(),
      ).toBe(1);
      expect(await banner.isVisible()).toBe(true);
      await pin.click();
      await popup.waitFor();
      await threadsToggle.click();
      expect(await threadsToggle.getAttribute("aria-expanded")).toBe("false");
      expect(await popup.isVisible()).toBe(false);
      expect(await pin.isVisible()).toBe(false);
      expect(
        await panel.getByRole("button", { name: /Banner thread/ }).count(),
      ).toBe(0);
      await threadsToggle.press("Enter");
      await pin.waitFor();
      await panel.getByRole("button", { name: "Place pin on canvas" }).click();
      expect(await canvas.getAttribute("data-placing-thread")).not.toBeNull();
      await threadsToggle.click();
      expect(await canvas.getAttribute("data-placing-thread")).toBeNull();
      await threadsToggle.click();
      const openGroup = panel.getByRole("button", { name: /^Open/ });
      await openGroup.click();
      await threadsToggle.click();
      await threadsToggle.click();
      expect(await openGroup.getAttribute("aria-expanded")).toBe("false");
      expect(await pin.isVisible()).toBe(false);
      await openGroup.click();
      await pin.waitFor();
      await bannerActions.click();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Delete thread", exact: true })
        .click();
      await panel.getByRole("button", { name: "Create thread" }).waitFor();
      expect(await pin.count()).toBe(0);
    } finally {
      await browser.close();
    }
  });
}, 30_000);

test("comment requests protect writes and leave image exports reusable", async () => {
  await withStudio(async ({ project, origin }) => {
    const html = await (await fetch(origin)).text();
    const token = html.match(
      /name="designkit-token" content="([a-f0-9]+)"/,
    )?.[1];
    const request = (payload: unknown, requestOrigin = origin) =>
      fetch(origin + "/api/threads", {
        method: "POST",
        headers: {
          origin: requestOrigin,
          "x-designkit-token": token!,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    const frame = "field-notes/social/launch";
    const first = await exportProject(project, { frame: [frame] });
    expect(first.errors).toEqual([]);
    expect(first.files[0].status).toBe("rendered");
    const originalImage = await readFile(join(project, first.files[0].path));
    const input = {
      action: "create",
      anchor: {
        kind: "frame",
        selector: frame,
        x: 20,
        y: 30,
        width: 1080,
        height: 1080,
      },
      text: "Adjust spacing",
    };
    expect((await fetch(origin + "/api/threads")).status).toBe(405);
    expect((await request(input, "http://127.0.0.1:9")).status).toBe(403);
    expect(
      (
        await request({
          ...input,
          anchor: { ...input.anchor, selector: "../outside" },
        })
      ).status,
    ).toBe(400);
    expect(
      (await request({ ...input, anchor: { ...input.anchor, x: 1200 } }))
        .status,
    ).toBe(400);
    const created = await request(input);
    expect(created.status).toBe(201);
    const { thread } = await created.json();
    expect(
      (
        await request({
          action: "reply",
          id: thread.id,
          text: "Pretend",
          author: "agent",
        })
      ).status,
    ).toBe(400);
    expect(
      (await request({ action: "reply", id: thread.id, text: "Follow-up" }))
        .status,
    ).toBe(201);
    const update = {
      action: "update",
      id: thread.id,
      revision: thread.revision,
      text: "Updated comment",
      status: "open",
    };
    const competing = await Promise.all([request(update), request(update)]);
    expect(competing.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await request(update)).status).toBe(409);
    const exported = await exportProject(project, { frame: [frame] });
    expect(exported.errors).toEqual([]);
    expect(exported.files[0].status).toBe("cached");
    expect(await readFile(join(project, exported.files[0].path))).toEqual(
      originalImage,
    );
    const forced = await exportProject(project, {
      frame: [frame],
      force: true,
    });
    expect(forced.errors).toEqual([]);
    expect(forced.files[0].status).toBe("rendered");
    expect(await readFile(join(project, forced.files[0].path))).toEqual(
      originalImage,
    );
  });
}, 30_000);

test("syncs comments from disk, reattaches an orphan, and launches the selected brief", async () => {
  await withStudio(async ({ project, origin }) => {
    const html = await (await fetch(origin)).text();
    const token = html.match(
      /name="designkit-token" content="([a-f0-9]+)"/,
    )?.[1];
    const request = (payload: unknown, requestOrigin = origin) =>
      fetch(origin + "/api/threads", {
        method: "POST",
        headers: {
          origin: requestOrigin,
          "x-designkit-token": token!,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      page.setDefaultTimeout(7000);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (text: string) =>
              sessionStorage.setItem("agentBrief", text),
          },
        });
      });
      await page.goto(origin + "/?view=page&frame=field-notes/social");
      await page.locator('[data-artboard="launch"]').waitFor();
      const panel = page.getByRole("region", { name: "Threads" });
      const popup = page.getByRole("region", { name: /^Thread [0-9]+$/ });
      await panel.getByRole("button", { name: "Create thread" }).waitFor();

      const create = async (selector: string, text: string) => {
        const response = await request({
          action: "create",
          text,
          anchor: { kind: "page", selector, x: 10, y: 20 },
        });
        expect(response.status).toBe(201);
        return (await response.json()).thread;
      };
      const orphan = await create("retired/page", "Move this old note.");
      const current = await create(
        "field-notes/social",
        "Adjust the story frame.",
      );
      const excluded = await create(
        "field-notes/social",
        "Leave this separate.",
      );
      await panel
        .getByRole("button", { name: /Adjust the story frame/ })
        .click();
      await popup.getByLabel("Opening comment actions").click();
      await page.getByRole("button", { name: "Edit opening comment" }).click();
      const editor = popup.getByRole("textbox", { name: /Opening comment/i });
      await editor.fill("A draft still in progress.");
      const currentFile = join(
        project,
        ".designkit/threads",
        `${current.id}.json`,
      );
      await writeFile(
        currentFile,
        JSON.stringify({
          ...JSON.parse(await readFile(currentFile, "utf8")),
          text: "Updated on disk.",
          revision: randomUUID(),
        }),
      );
      await popup.getByText("This thread changed on disk.").waitFor();
      expect(await editor.inputValue()).toBe("A draft still in progress.");
      expect(
        await popup.getByRole("button", { name: "Save changes" }).isDisabled(),
      ).toBe(true);
      await popup.getByRole("button", { name: "Load latest thread" }).click();
      await popup.getByText("Updated on disk.", { exact: true }).waitFor();

      const conversation = popup.getByRole("region", { name: "Conversation" });
      const reply = conversation.getByRole("textbox", { name: "Reply" });
      await reply.fill("Please keep the existing color.");
      const replyBody = join(project, ".designkit/threads/agent-reply.txt");
      await writeFile(
        replyBody,
        "Adjusted the layout.\nThe export check passed.",
      );
      const { stdout: replyReport } = await execFile(
        process.execPath,
        [
          join(sdk, "dist/cli.js"),
          "threads",
          "reply",
          current.id,
          "--body-file",
          replyBody,
          "--json",
        ],
        { cwd: project },
      );
      expect(JSON.parse(replyReport)).toMatchObject({
        threadId: current.id,
        reply: {
          author: "agent",
          text: "Adjusted the layout.\nThe export check passed.",
        },
      });
      const agentReply = conversation
        .getByRole("listitem")
        .filter({ hasText: "Adjusted the layout." });
      await agentReply.getByText("Agent", { exact: true }).waitFor();
      expect(await reply.inputValue()).toBe("Please keep the existing color.");
      await conversation
        .getByRole("button", { name: "Reply", exact: true })
        .click();
      const userReply = conversation
        .getByRole("listitem")
        .filter({ hasText: "Please keep the existing color." });
      await userReply.getByText("User", { exact: true }).waitFor();
      await userReply.getByLabel("Reply actions").click();
      await page.getByRole("button", { name: "Edit reply" }).click();
      await userReply
        .getByRole("textbox", { name: "Reply" })
        .fill("Please keep the existing color and type.");
      await conversation.getByRole("button", { name: "Save changes" }).click();
      const editedReply = conversation
        .getByRole("listitem")
        .filter({ hasText: "Please keep the existing color and type." });
      await editedReply
        .getByText("Please keep the existing color and type.", { exact: true })
        .waitFor();
      await editedReply.getByLabel("Reply actions").click();
      await page.getByRole("button", { name: "Delete reply" }).click();
      await editedReply.getByRole("button", { name: "Delete comment" }).click();
      await editedReply.waitFor({ state: "detached" });
      await reply.fill("Please keep the existing color.");
      await conversation
        .getByRole("button", { name: "Reply", exact: true })
        .click();
      await userReply.getByText("User", { exact: true }).waitFor();
      const { threads: savedThreads } = await (
        await request({ action: "list" })
      ).json();
      const discussion = savedThreads.find(
        ({ id }: { id: string }) => id === current.id,
      );
      expect(discussion.status).toBe("open");
      expect(
        discussion.replies.map(({ author }: { author: string }) => author),
      ).toEqual(["agent", "user"]);

      await panel.getByRole("button", { name: /Move this old note/ }).click();
      await popup.getByText("The original page is unavailable.").waitFor();
      await popup.getByRole("button", { name: "Thread actions" }).click();
      await page.getByRole("button", { name: "Move pin", exact: true }).click();
      const artboard = page.locator('[data-artboard="launch"]');
      const box = (await artboard.boundingBox())!;
      await page.mouse.click(box.x + box.width / 3, box.y + box.height / 2);
      await page
        .getByRole("region", { name: "Move pin" })
        .getByRole("button", { name: "Save pin position" })
        .click();
      await expect
        .poll(async () =>
          JSON.parse(
            await readFile(
              join(project, ".designkit/threads", `${orphan.id}.json`),
              "utf8",
            ),
          ),
        )
        .toMatchObject({
          id: orphan.id,
          text: orphan.text,
          anchor: { kind: "frame", selector: "field-notes/social/launch" },
        });

      const resultFile = join(project, "agent-result.json");
      const launchInput = {
        action: "launch",
        threads: [
          {
            id: current.id,
            revision: current.revision,
            conversationRevision: current.conversationRevision,
          },
        ],
      };
      expect((await request(launchInput, "http://127.0.0.1:9")).status).toBe(
        403,
      );
      expect((await request(launchInput)).status).toBe(409);
      expect(
        (
          await request({
            action: "launch",
            threads: [
              {
                id: current.id,
                revision: discussion.revision,
                conversationRevision: current.conversationRevision,
              },
            ],
          })
        ).status,
      ).toBe(409);
      await expect(readFile(resultFile)).rejects.toMatchObject({
        code: "ENOENT",
      });

      expect(await panel.getByRole("checkbox").count()).toBe(0);
      await panel.getByRole("button", { name: "Select threads" }).click();
      for (const comment of [orphan, current]) {
        const label =
          comment.id === orphan.id ? orphan.text : "Updated on disk.";
        const row = panel.getByRole("listitem").filter({
          has: page.getByRole("button", { name: new RegExp(label) }),
        });
        await row.getByRole("checkbox").check();
      }
      await panel.getByRole("button", { name: "Copy selected" }).click();
      const copied = await page.evaluate(() =>
        sessionStorage.getItem("agentBrief"),
      );
      expect(copied).toContain(`Thread ${orphan.id}`);
      expect(copied).toContain(`Thread ${current.id}`);
      expect(copied).not.toContain(`Thread ${excluded.id}`);
      expect(copied).toContain(
        [
          `User (${discussion.createdAt}):\nUpdated on disk.`,
          `Agent (${discussion.replies[0].createdAt}):\nAdjusted the layout.\nThe export check passed.`,
          `User (${discussion.replies[1].createdAt}):\nPlease keep the existing color.`,
        ].join("\n\n"),
      );
      await panel
        .getByRole("button", { name: "Run selected in agent" })
        .click();
      const confirm = panel.getByRole("group", {
        name: "Confirm agent launch",
      });
      await confirm.getByText("Open Test launcher with 2 threads?").waitFor();
      await expect(readFile(resultFile)).rejects.toMatchObject({
        code: "ENOENT",
      });
      await confirm.getByRole("button", { name: "Start agent" }).click();
      await panel.getByText("Started Test launcher.").waitFor();
      await expect
        .poll(async () => {
          return readFile(resultFile, "utf8")
            .then(JSON.parse)
            .catch(() => undefined);
        })
        .toBeDefined();
      const { brief, briefPath, cwd } = JSON.parse(
        await readFile(resultFile, "utf8"),
      );
      expect(cwd).toBe(await realpath(project));
      expect(brief).toContain("Frame: field-notes/social/launch");
      expect(brief).toContain("Move this old note.");
      expect(brief).toContain("Updated on disk.");
      expect(brief).toContain("Agent (reply):\nAdjusted the layout.");
      expect(brief).toContain("User (reply):\nPlease keep the existing color.");
      expect(brief).toContain(`threads reply ${current.id} --body-file`);
      expect(brief).not.toContain(excluded.text);
      await expect
        .poll(async () =>
          readFile(briefPath).then(
            () => "exists",
            (error) => error.code,
          ),
        )
        .toBe("ENOENT");
    } finally {
      await browser.close();
    }
  }, true);
}, 30_000);

test("navigates artboards spatially and sidebar rows in display order", async () => {
  await withStudio(async ({ project, origin }) => {
    await writeFile(
      join(project, "src/designkit.root.tsx"),
      `
      import { Root, Project, Page, Frame } from "@sashaangelm/designkit";
      export default function Design() {
        return <Root><Project id="test" name="Test"><Page id="keys" name="Keys">
          <Frame id="start" name="Start" width={200} height={200} x={0} y={0}>
            <Frame id="detail" name="Detail" width={40} height={40} />
          </Frame>
          <Frame id="below" name="Below" width={100} height={100} x={0} y={400} />
          <Frame id="right" name="Right" width={120} height={100} x={375} y={20} />
        </Page></Project></Root>;
      }
    `,
    );
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      await page.goto(origin + "/?view=page&frame=test/keys");
      const rows = page.locator("#dk-frame-list");
      await rows.getByRole("button", { name: "Detail" }).waitFor();
      await page
        .locator('[data-artboard="start"] [data-artboard-label]')
        .click();
      await page.keyboard.press("ArrowRight");
      await expect
        .poll(() => new URL(page.url()).searchParams.get("frame"))
        .toBe("test/keys/right");
      await page.keyboard.press("ArrowRight");
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "test/keys/right",
      );
      const start = rows.getByRole("button", { name: "Start" });
      await start.click();
      await page.keyboard.press("ArrowLeft");
      expect(
        await rows.getByRole("button", { name: "Detail" }).isVisible(),
      ).toBe(false);
      await page.keyboard.press("ArrowDown");
      expect(
        await rows
          .getByRole("button", { name: "Below" })
          .evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect
        .poll(() => new URL(page.url()).searchParams.get("frame"))
        .toBe("test/keys/start/detail");
      expect(new URL(page.url()).searchParams.get("view")).toBe("frame");
    } finally {
      await browser.close();
    }
  });
});

test("browses variant branches, compares artwork and finds historical variants across the workspace", async () => {
  await withStudio(async ({ project, origin }) => {
    const path = join(project, "src/designkit.root.tsx");
    const source = (active: string, original = true) => `
      import { Root, Project, Page, Frame, Variant } from "@sashaangelm/designkit";
      export default function Design() {
        return <Root>
          <Project id="design" name="Design">
            <Page id="identity" name="Identity">
              <Frame id="mark" name="Studio logo" width={1080} height={1440} activeVariant="${active}">
                ${original ? '<Variant id="original" name="Original"><Frame id="detail" name="Detail" width={1080} height={1440} background="red" /></Variant>' : ""}
                <Variant id="contrast" name="High contrast" ${original ? 'parent="original"' : ""}><div style={{ color: "blue" }}>Contrast artwork</div></Variant>
                <Variant id="minimal" name="Minimal" parent="${original ? "original" : "contrast"}"><div>Minimal artwork</div></Variant>
              </Frame>
            </Page>
            <Page id="social" name="Social">
              <Frame id="logo" name="Social logo" width={100} height={100} />
            </Page>
          </Project>
          <Project id="brand" name="Brand">
            <Page id="launch" name="Launch">
              <Frame id="logo" name="Launch logo" width={100} height={100} />
            </Page>
          </Project>
        </Root>;
      }
    `;
    await writeFile(path, source("contrast"));
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        reducedMotion: "reduce",
        viewport: { width: 1440, height: 900 },
      });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (text: string) =>
              sessionStorage.setItem("variantsBrief", text),
          },
        });
      });
      await page.goto(origin + "/?view=page&frame=design/identity");
      const artboard = page.locator(
        "[data-artboard='mark']:not([data-artboard-variant])",
      );
      const variantArtboard = (id: string) =>
        page.locator(`[data-artboard-variant="${id}"]`);
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      await artboard.getByText("3 variants", { exact: true }).waitFor();
      await artboard
        .frameLocator("iframe")
        .getByText("Contrast artwork")
        .waitFor();
      await artboard.dblclick();
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "design/identity/mark",
      );
      const graph = page.getByRole("listbox", {
        name: "Frame history variants",
      });
      const original = graph.getByRole("option", { name: /Original/ });
      const contrast = graph.getByRole("option", {
        name: /High contrast.*Active/,
      });
      const minimal = graph.getByRole("option", { name: /Minimal/ });
      expect(await graph.getByRole("option").count()).toBe(3);
      expect((await original.boundingBox())!.x).toBeLessThan(
        (await contrast.boundingBox())!.x,
      );
      expect((await contrast.boundingBox())!.x).toBeCloseTo(
        (await minimal.boundingBox())!.x,
      );
      expect((await contrast.boundingBox())!.y).toBeLessThan(
        (await minimal.boundingBox())!.y,
      );
      const initial = (await variantArtboard("original").boundingBox())!;
      expect(initial.width / initial.height).toBeCloseTo(1080 / 1440, 4);
      await original.click();
      await inspector
        .getByRole("heading", { name: "Original", exact: true })
        .waitFor();
      expect(await graph.getByRole("option").count()).toBe(3);
      expect(await original.getAttribute("aria-selected")).toBe("true");
      const zoomed = (await variantArtboard("original").boundingBox())!;
      expect(zoomed.width / zoomed.height).toBeCloseTo(1080 / 1440, 4);
      expect(zoomed.height).toBeGreaterThan(initial.height);
      const canvas = (await page
        .getByRole("region", { name: /^Design canvas/ })
        .boundingBox())!;
      expect(zoomed.x + zoomed.width / 2).toBeCloseTo(
        canvas.x + canvas.width / 2,
        0,
      );
      await page
        .getByRole("button", { name: "Fit variants", exact: true })
        .click();
      expect(
        (await variantArtboard("original").boundingBox())!.height,
      ).toBeCloseTo(initial.height, 0);
      await contrast.focus();
      await page.keyboard.press("ArrowDown");
      await expect
        .poll(() => minimal.getAttribute("aria-selected"))
        .toBe("true");
      await page.getByRole("button", { name: "Compare variants" }).click();
      expect(await page.getByLabel("Variant A").inputValue()).toBe("minimal");
      expect(await page.getByLabel("Variant B").inputValue()).toBe("original");
      await page.getByLabel("Variant A").selectOption("contrast");
      await page.getByLabel("Variant B").selectOption("minimal");
      expect(
        await page
          .locator("[data-canvas-world] iframe")
          .evaluateAll((items) =>
            items.map((item) => item.getAttribute("src")),
          ),
      ).toEqual([
        "/render/design/identity/mark@contrast",
        "/render/design/identity/mark@minimal",
      ]);
      await page.setViewportSize({ width: 390, height: 850 });
      const comparisonControls = await page
        .getByRole("button", { name: "Fit both", exact: true })
        .boundingBox();
      const zoomControls = await page
        .getByLabel("Canvas controls")
        .boundingBox();
      expect(zoomControls!.y).toBeGreaterThan(
        comparisonControls!.y + comparisonControls!.height,
      );
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole("button", { name: "Back to variants" }).click();
      expect(
        await minimal.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await page.keyboard.press("Enter");
      await variantArtboard("minimal")
        .frameLocator("iframe")
        .getByText("Minimal artwork")
        .waitFor();
      expect(await graph.getByRole("option").count()).toBe(3);
      await page.keyboard.press("Escape");
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "design/identity/mark",
      );
      const direct = await original.getAttribute("href");
      expect(new URL(direct!).searchParams.get("frame")).toBe(
        "design/identity/mark@original",
      );
      await page.goto(direct!);
      await page
        .locator("#dk-frame-list")
        .getByRole("button", { name: "Detail", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Create thread", exact: true })
        .click();
      await variantArtboard("original").click();
      await page
        .getByRole("textbox", { name: "Opening comment" })
        .fill("Keep the original mark aligned.");
      await page.getByRole("button", { name: "Post comment" }).click();
      const conversation = page.getByRole("region", {
        name: "Thread 1",
        exact: true,
      });
      await conversation.getByText("Keep the original mark aligned.").waitFor();
      const [pinned] = (
        await (
          await fetch(origin + "/api/threads", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Origin: origin,
              "x-designkit-token":
                (await page
                  .locator("meta[name='designkit-token']")
                  .getAttribute("content")) ?? "",
            },
            body: JSON.stringify({ action: "list" }),
          })
        ).json()
      ).threads;
      expect(pinned.anchor.selector).toBe(
        "design/identity/mark@original/detail",
      );
      await conversation
        .getByRole("button", { name: "Thread actions" })
        .click();
      await page.getByRole("button", { name: "Copy thread prompt" }).click();
      const brief = await page.evaluate(() =>
        sessionStorage.getItem("variantsBrief"),
      );
      expect(brief).toContain(
        "Inspect: npx designkit export --frame design/identity/mark@original/detail",
      );
      expect(brief).toContain("Source: src/designkit.root.tsx:");
      await conversation
        .getByRole("button", { name: "Close conversation" })
        .click();

      await writeFile(path, source("minimal"));
      await page
        .getByRole("button", { name: "Page: Identity", exact: true })
        .click();
      await artboard
        .frameLocator("iframe")
        .getByText("Minimal artwork")
        .waitFor();
      expect(
        await page
          .getByRole("button", { name: "Thread pin 1", exact: true })
          .count(),
      ).toBe(0);
      await page
        .locator("[data-thread-row]")
        .getByText("Keep the original mark aligned.")
        .click();
      await conversation.waitFor();
      await page
        .getByRole("button", { name: "Thread pin 1", exact: true })
        .waitFor();
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "design/identity/mark@original/detail",
      );

      await writeFile(path, source("minimal", false));
      await page
        .getByRole("button", { name: "Page: Identity", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Unattached 1", exact: true })
        .waitFor();
      await page
        .locator("[data-thread-row]")
        .getByText("Keep the original mark aligned.")
        .click();
      await conversation.getByText(/The pinned variant was removed/).waitFor();
      await conversation
        .getByLabel("Reattach to")
        .selectOption("design/identity/mark@contrast");
      await conversation
        .getByRole("button", { name: "Reattach thread" })
        .click();
      await variantArtboard("contrast")
        .frameLocator("iframe")
        .getByText("Contrast artwork")
        .waitFor();
      await variantArtboard("contrast").click();
      await page
        .getByRole("button", { name: "Save pin position", exact: true })
        .click();
      await expect
        .poll(() => page.getByRole("button", { name: "Unattached 1" }).count())
        .toBe(0);
      await conversation.waitFor();
      await conversation
        .getByRole("button", { name: "Close conversation" })
        .click();

      await page
        .getByRole("button", { name: "Search workspace", exact: true })
        .click();
      const search = page.getByRole("combobox", {
        name: "Search by frame, selector, variant name or ID",
      });
      await search.fill("logo");
      await page.getByRole("option", { name: /Social logo/ }).waitFor();
      await page.getByRole("option", { name: /Launch logo/ }).waitFor();
      await search.fill("launch logo");
      await search.press("Enter");
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "brand/launch/logo",
      );
      await page.keyboard.press("Control+k");
      await search.fill("design/identity/mark");
      await search.press("ArrowDown");
      await search.press("Enter");
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "design/identity/mark@contrast",
      );
      await variantArtboard("contrast")
        .frameLocator("iframe")
        .getByText("Contrast artwork")
        .waitFor();
      await page
        .getByRole("button", { name: "Search workspace", exact: true })
        .click();
      await search.fill("Studio logo");
      await search.press("Enter");
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "design/identity/mark",
      );
      expect(await graph.getByRole("option").count()).toBe(2);
      await variantArtboard("minimal")
        .frameLocator("iframe")
        .getByText("Minimal artwork")
        .waitFor();
      await page.setViewportSize({ width: 390, height: 850 });
      await page
        .getByRole("button", { name: "Search workspace", exact: true })
        .click();
      await search.fill("Studio logo");
      const result = page
        .getByRole("listbox", { name: "Workspace results" })
        .getByRole("option", {
          name: /Studio logo.*Identity.*design\/identity\/mark.*Frame/,
        });
      const title = await result
        .getByText("Studio logo", { exact: true })
        .boundingBox();
      const selector = await result
        .getByText("design/identity/mark", { exact: true })
        .boundingBox();
      expect(selector!.y).toBeGreaterThan(title!.y + title!.height);
    } finally {
      await browser.close();
    }
  });
}, 60_000);

test("uses one keyboard stop per thread list and returns conversation focus", async () => {
  await withStudio(async ({ project, origin }) => {
    const entry = join(project, "src/designkit.root.tsx");
    const source = await readFile(entry, "utf8");
    await writeFile(
      entry,
      source.replace(
        "<SocialPage />",
        '<SocialPage /><Page id="editorial" name="Editorial" />',
      ),
    );
    const addThread = (text: string, x: number) =>
      saveThread(project, {
        action: "create",
        text,
        anchor: { kind: "page", selector: "field-notes/social", x, y: 30 },
      });
    const first = await addThread("First pin", 100);
    const middle = await addThread("Hidden pin", 350);
    const last = await addThread("Last pin", 600);
    await saveThread(project, {
      action: "setStatus",
      id: middle.id,
      revision: middle.revision,
      status: "resolved",
    });
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      await page.goto(origin + "/?view=page&frame=field-notes/social");
      const firstRow = page.locator(`[data-thread-row="${first.id}"]`);
      const lastRow = page.locator(`[data-thread-row="${last.id}"]`);
      const firstPin = page.locator(`#pin-${first.id}`);
      const lastPin = page.locator(`#pin-${last.id}`);
      await firstRow.waitFor();
      await firstRow.focus();
      await page.keyboard.press("ArrowDown");
      expect(
        await lastRow.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      expect(await lastPin.getAttribute("aria-pressed")).toBe("true");
      expect(
        await page.locator("[data-thread-row][tabindex='0']").count(),
      ).toBe(1);
      expect(
        await page.locator(".studio-thread-pin[tabindex='0']").count(),
      ).toBe(1);
      await page.keyboard.press("Enter");
      const conversation = page.locator("[data-thread-conversation]");
      await conversation.waitFor();
      expect(
        await conversation.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      const reply = conversation.getByRole("textbox", { name: "Reply" });
      await reply.fill("Reply draft");
      await reply.press("ArrowLeft");
      expect(await reply.inputValue()).toBe("Reply draft");
      expect(
        await reply.evaluate(
          (field: HTMLTextAreaElement) => field.selectionStart,
        ),
      ).toBe(10);
      await page
        .getByRole("button", { name: "Search workspace" })
        .press("Enter");
      expect(await reply.inputValue()).toBe("Reply draft");
      await reply.fill("");
      await conversation
        .getByRole("button", { name: "Close conversation" })
        .click();
      expect(
        await lastRow.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await firstPin.focus();
      await page.keyboard.press("ArrowRight");
      expect(
        await lastPin.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await page.keyboard.press("Enter");
      await conversation.waitFor();
      await page.keyboard.press("Escape");
      expect(
        await lastPin.evaluate((node) => node === document.activeElement),
      ).toBe(true);
      await page.getByRole("button", { name: "Switch page" }).click();
      await page
        .getByRole("button", { name: "Social Media", exact: true })
        .press("ArrowDown");
      await page.keyboard.press("Enter");
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "field-notes/editorial",
      );
    } finally {
      await browser.close();
    }
  });
});

test("opens related frames in Flow and preserves Grid placement, pins, and exports", async () => {
  await withStudio(async ({ project, origin }) => {
    const root = "northstar/product";
    const entry = join(project, "src/designkit.root.tsx");
    const source = await readFile(
      join(project, "src/relationships.example.tsx"),
      "utf8",
    );
    await writeFile(entry, source);
    const flowPin = await saveThread(project, {
      action: "create",
      anchor: { kind: "page", selector: root, x: 660, y: 420, layout: "flow" },
      text: "Flow gap",
    });
    const gridPin = await saveThread(project, {
      action: "create",
      anchor: { kind: "page", selector: root, x: 660, y: 420 },
      text: "Grid gap",
    });
    const framePin = await saveThread(project, {
      action: "create",
      anchor: {
        kind: "frame",
        selector: root + "/login",
        x: 35,
        y: 60,
        width: 560,
        height: 280,
      },
      text: "Login artwork",
    });

    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      await page.goto(origin + "/?view=page&frame=" + root);
      const canvas = page.getByRole("region", { name: /^Design canvas/ });
      const modes = page.getByRole("group", { name: "Page layout" });
      const flow = modes.getByRole("button", { name: "Flow" });
      const grid = modes.getByRole("button", { name: "Grid" });
      const threads = page.getByRole("region", { name: "Threads" });
      const links = page.locator("[data-connectors] g");
      const selector = () => new URL(page.url()).searchParams.get("frame");
      const board = (id: string) => page.locator(`[data-artboard="${id}"]`);
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      const login = board("login");
      const position = () =>
        login.evaluate((node) => ({
          left: node.style.left,
          top: node.style.top,
        }));
      await expect.poll(() => flow.getAttribute("aria-pressed")).toBe("true");
      await expect.poll(() => links.count()).toBe(6);
      expect(await links.filter({ has: page.locator("path") }).count()).toBe(5);
      expect(
        await links.locator("..").first().getAttribute("aria-hidden"),
      ).toBe("true");
      const flowPosition = await position();
      expect(flowPosition.left).toBe("0px");
      const flowPinLocator = page.locator("#pin-" + flowPin.id);
      const gridPinLocator = page.locator("#pin-" + gridPin.id);
      const framePinLocator = page.locator("#pin-" + framePin.id);
      expect(await flowPinLocator.count()).toBe(1);
      expect(await gridPinLocator.count()).toBe(0);

      const assertFramePinAlignment = async () => {
        const box = (await login.boundingBox())!;
        const pin = (await framePinLocator.boundingBox())!;
        expect(pin.x + 2).toBeCloseTo(box.x + (35 * box.width) / 560, 0);
        expect(pin.y + pin.height - 2).toBeCloseTo(
          box.y + (60 * box.height) / 280,
          0,
        );
      };
      await assertFramePinAlignment();

      await threads.getByRole("button", { name: /Grid gap/ }).click();
      await expect.poll(() => grid.getAttribute("aria-pressed")).toBe("true");
      expect(await links.count()).toBe(0);
      expect(await position()).toEqual({ left: "1100px", top: "640px" });
      expect(await flowPinLocator.count()).toBe(0);
      await gridPinLocator.waitFor();
      await assertFramePinAlignment();

      await threads.getByRole("button", { name: /Flow gap/ }).click();
      await expect.poll(() => flow.getAttribute("aria-pressed")).toBe("true");
      expect(await position()).toEqual(flowPosition);
      const transform = () =>
        page
          .locator("[data-canvas-world]")
          .evaluate((node) => node.style.transform);
      const beforeZoom = await transform();
      await page.getByRole("button", { name: "Zoom in", exact: true }).click();
      expect(await transform()).not.toBe(beforeZoom);
      await assertFramePinAlignment();
      const beforePan = await transform();
      await canvas.press("Shift+ArrowRight");
      expect(await transform()).not.toBe(beforePan);
      await assertFramePinAlignment();

      const frames = page.locator("#dk-frame-list");
      await frames
        .getByRole("button", { name: "Dashboard", exact: true })
        .click();
      expect(
        await inspector
          .getByRole("list", { name: "Leads to" })
          .getByRole("button")
          .count(),
      ).toBe(4);
      expect(
        await page.locator('[data-connectors] [data-related="true"]').count(),
      ).toBe(5);
      await inspector
        .getByRole("button", { name: "Show relationship source" })
        .click();
      const relationshipSource = inspector.locator("#dk-relationship-source");
      await relationshipSource.waitFor();
      expect(await relationshipSource.textContent()).toMatch(
        /^src\/designkit\.root\.tsx:\d+:\d+$/,
      );
      await inspector
        .getByRole("button", { name: "Login", exact: true })
        .click();
      expect(selector()).toBe(root + "/login");
      await canvas.press("ArrowRight");
      expect(selector()).toBe(root + "/dashboard");
      await canvas.press("Enter");
      await page.getByText("Frame history · 1 variant").waitFor();
      expect(await modes.count()).toBe(0);
      expect(await links.count()).toBe(0);

      for (const mode of ["Flow", "Grid"]) {
        await page.goto(origin + "/?view=page&frame=" + root);
        await modes.getByRole("button", { name: mode, exact: true }).click();
        await expect
          .poll(() =>
            modes
              .getByRole("button", { name: mode, exact: true })
              .getAttribute("aria-pressed"),
          )
          .toBe("true");
        const viewport = (await canvas.boundingBox())!;
        const all = canvas.locator("[data-artboard]");
        expect(await all.count()).toBe(7);
        for (const artboard of await all.all()) {
          const box = (await artboard.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(viewport.x);
          expect(box.x + box.width).toBeLessThanOrEqual(
            viewport.x + viewport.width,
          );
          expect(box.y).toBeGreaterThanOrEqual(viewport.y);
          expect(box.y + box.height).toBeLessThanOrEqual(
            viewport.y + viewport.height,
          );
        }
        const dashboard = board("dashboard");
        const before = (await dashboard.boundingBox())!;
        await dashboard.click();
        expect(selector()).toBe(root + "/dashboard");
        expect(new URL(page.url()).searchParams.get("view")).toBe("page");
        const fitted = (await dashboard.boundingBox())!;
        expect(fitted.width).toBeGreaterThan(before.width);
        expect(fitted.x + fitted.width / 2).toBeCloseTo(
          viewport.x + viewport.width / 2,
          0,
        );
        await page
          .getByRole("button", { name: "Fit page", exact: true })
          .click();
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await dashboard.dblclick({ delay: 80 });
        await page.getByText("Frame history · 1 variant").waitFor();
        expect(selector()).toBe(root + "/dashboard");
        await expect
          .poll(() => canvas.locator(".dk-variant-card").count())
          .toBe(1);
        await page.emulateMedia({ reducedMotion: "reduce" });
      }
      await page.goto(origin + "/?view=page&frame=" + root);
      await grid.click();
      await page.reload();
      await expect.poll(() => grid.getAttribute("aria-pressed")).toBe("true");
      await frames
        .getByRole("button", { name: "Login · SSO", exact: true })
        .click();
      await inspector
        .getByRole("list", { name: "Siblings" })
        .getByRole("button", { name: "Login" })
        .click();
      expect(selector()).toBe(root + "/login");
      await flow.click();
      await expect.poll(() => links.count()).toBe(6);
      await writeFile(
        entry,
        source.replace(
          '{ kind: "sibling", from: "login", to: "login-sso" },',
          '{ kind: "flow", from: "login-sso", to: "dashboard" },',
        ),
      );
      await expect
        .poll(async () => ({
          links: await links.count(),
          siblings: await page
            .locator('[data-connectors] [data-kind="sibling"]')
            .count(),
        }))
        .toEqual({ links: 6, siblings: 0 });

      const target = root + "/dashboard";
      await frames
        .getByRole("button", { name: "Dashboard", exact: true })
        .click();
      const [studio] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.url() === origin + "/api/export" &&
            !response.request().postDataJSON().dryRun,
        ),
        (async () => {
          await inspector
            .getByRole("button", { name: "Export selected", exact: true })
            .click();
          await confirmExport(page);
        })(),
      ]);
      expect(studio.ok()).toBe(true);
      const image = join(project, "output", target + ".png");
      const pixels = await readFile(image);
      expect(pixels.readUInt32BE(16)).toBe(560);
      expect(pixels.readUInt32BE(20)).toBe(280);
      const cli = await execFile(
        process.execPath,
        [
          join(sdk, "dist/cli.js"),
          "export",
          "--frame",
          target,
          "--force",
          "--json",
        ],
        { cwd: project },
      );
      expect(JSON.parse(cli.stdout).ok).toBe(true);
      expect(await readFile(image)).toEqual(pixels);
    } finally {
      await browser.close();
    }
  });
}, 60_000);

test("shows group boundaries, sidebar membership and frame details in Flow", async () => {
  await withStudio(async ({ project, origin }) => {
    const source = await readFile(
      join(project, "src/relationships.example.tsx"),
      "utf8",
    );
    await writeFile(
      join(project, "src/designkit.root.tsx"),
      source.replace(
        "relationships={",
        'groups={[{ id: "entry", name: "Entry screens", frames: ["login", "login-sso"] }]} relationships={',
      ),
    );
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        reducedMotion: "reduce",
        viewport: { width: 1440, height: 900 },
      });
      await page.goto(origin + "/?view=page&frame=northstar/product");
      const boundary = page.locator('[data-frame-group="entry"]');
      await boundary.getByText("2 frames", { exact: true }).waitFor();
      const list = page.getByRole("list", { name: "Entry screens" });
      const login = list.getByRole("button", { name: "Login", exact: true });
      await login.click();
      expect(new URL(page.url()).searchParams.get("frame")).toBe(
        "northstar/product/login",
      );
      expect(await boundary.getAttribute("data-selected")).toBe("true");
      expect(
        await page
          .getByRole("region", { name: "Group", exact: true })
          .getByText("Entry screens")
          .isVisible(),
      ).toBe(true);
      expect(await page.locator("[data-connectors] g").count()).toBe(6);
      await page.getByRole("button", { name: "Grid", exact: true }).click();
      expect(await boundary.count()).toBe(0);
      expect(await login.isVisible()).toBe(true);
    } finally {
      await browser.close();
    }
  });
}, 30_000);

test("follows cross-page links in both directions and selects the exact remote frame", async () => {
  await withStudio(async ({ project, origin }) => {
    const source = await readFile(
      join(project, "src/relationships.example.tsx"),
      "utf8",
    );
    await writeFile(
      join(project, "src/designkit.root.tsx"),
      source
        .replace(
          "relationships={[",
          `relationships={[
      { kind: "flow", from: "login", to: "archive", toPage: "archive" },
      { kind: "flow", from: "dashboard", to: "archive", toPage: "archive" },
      { kind: "flow", from: "dashboard", to: "login", toPage: "billing" },`,
        )
        .replace(
          '<Page id="archive" name="Archive">',
          '<Page id="billing" name="Billing"><Frame id="login" name="Payment details" width={440} height={260} /></Page><Page id="archive" name="Archive">',
        ),
    );
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        reducedMotion: "reduce",
        viewport: { width: 1440, height: 900 },
      });
      await page.goto(origin + "/?view=page&frame=northstar/product/dashboard");
      const canvas = page.getByRole("region", { name: /^Design canvas/ });
      const outgoing = canvas.locator('[data-page-link="outgoing"]');
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      const selector = () => new URL(page.url()).searchParams.get("frame");
      await expect.poll(() => outgoing.count()).toBe(3);
      expect(await canvas.locator("[data-connectors] g").count()).toBe(6);
      await page.getByRole("button", { name: "Grid", exact: true }).click();
      expect(await outgoing.count()).toBe(0);
      await page.getByRole("button", { name: "Flow", exact: true }).click();
      const dashboard = canvas.locator('[data-artboard="dashboard"]');
      const toBilling = canvas.getByRole("button", {
        name: "To Billing, Payment details (linked to Dashboard)",
      });
      expect((await toBilling.boundingBox())!.x).toBeGreaterThan(
        (await dashboard.boundingBox())!.x +
          (await dashboard.boundingBox())!.width,
      );
      await toBilling.press("Enter");
      expect(selector()).toBe("northstar/billing/login");
      await expect
        .poll(() =>
          canvas.locator('[data-artboard="login"]').getAttribute("data-active"),
        )
        .toBe("true");
      const fromDashboard = canvas.getByRole("button", {
        name: "From Product flows, Dashboard (linked to Payment details)",
      });
      const fromBox = (await fromDashboard.boundingBox())!;
      expect(fromBox.x + fromBox.width).toBeLessThan(
        (await canvas.locator('[data-artboard="login"]').boundingBox())!.x,
      );
      await fromDashboard.click();
      expect(selector()).toBe("northstar/product/dashboard");
      await inspector
        .getByRole("list", { name: "Leads to other pages" })
        .getByRole("button", { name: "Archive Archive" })
        .click();
      expect(selector()).toBe("northstar/archive/archive");
      const incoming = canvas.locator('[data-page-link="incoming"]');
      await expect.poll(() => incoming.count()).toBe(2);
      const [first, second] = await Promise.all(
        (await incoming.all()).map((link) => link.boundingBox()),
      );
      expect(first!.y + first!.height).toBeLessThan(second!.y);
      await incoming.getByText("Login", { exact: true }).click();
      expect(selector()).toBe("northstar/product/login");
      await page.goBack();
      expect(selector()).toBe("northstar/archive/archive");
    } finally {
      await browser.close();
    }
  });
}, 30_000);
