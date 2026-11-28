import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchBrowser } from "../packages/designkit/dist/browser.js";
import { exportProject } from "../packages/designkit/dist/exporter.js";
import { startStudio } from "../packages/designkit/dist/studio-server.js";

const example = fileURLToPath(new URL("../examples/basic", import.meta.url));

async function withStudio(
  run: (info: { project: string; origin: string }) => Promise<void>,
) {
  const project = await mkdtemp(join(example, ".studio-test-"));
  try {
    for (const directory of [
      "designkit.root.tsx",
      "designs",
      "styles",
      "assets",
    ]) {
      await cp(join(example, directory), join(project, directory), {
        recursive: true,
      });
    }
    const { server, origin } = await startStudio(project);
    try {
      await run({ project, origin });
    } finally {
      await server.close();
    }
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

test("protects Studio exports and matches the headless CLI pipeline", async () => {
  await withStudio(async ({ project, origin }) => {
    const sourcePath = join(project, "designs/social.design.tsx");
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

    const response = await request({ selector: "field-notes/social/launch" });
    const studio = await response.json();
    expect(response.status, JSON.stringify(studio)).toBe(200);
    expect(studio.errors).toEqual([]);
    const image = join(project, "output/field-notes/social/launch.png");
    const bytes = await readFile(image);
    const cli = await exportProject(project, {
      frame: ["field-notes/social/launch"],
      overwrite: true,
    });
    expect(cli.errors).toEqual([]);
    expect(await readFile(image)).toEqual(bytes);
    expect(await readFile(sourcePath, "utf8")).toBe(source);
  });
}, 30_000);

test("lays out the Studio workspace and opens export settings from the header", async () => {
  await withStudio(async ({ project, origin }) => {
    const sourcePath = join(project, "designs/social.design.tsx");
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
      await page.goto(origin);
      const header = page.getByRole("banner");
      const navigation = page.getByRole("navigation");
      const workspace = page.getByRole("main");
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      const launch = page.getByText("Launch post · 1080 × 1080", {
        exact: true,
      });
      const banner = page.getByText("Banner · 1080 × 450", { exact: true });
      await banner.waitFor();

      const headerBox = (await header.boundingBox())!;
      const navBox = (await navigation.boundingBox())!;
      const workspaceBox = (await workspace.boundingBox())!;
      const inspectorBox = (await inspector.boundingBox())!;
      expect(workspaceBox.y).toBe(headerBox.y + headerBox.height);
      expect(
        await header.evaluate(
          (node) => getComputedStyle(node).borderBottomWidth,
        ),
      ).toBe("0px");
      expect(workspaceBox.x).toBe(navBox.x + navBox.width);
      expect(workspaceBox.x + workspaceBox.width).toBe(inspectorBox.x);

      const launchBox = (await launch.boundingBox())!;
      const bannerBox = (await banner.boundingBox())!;
      expect(launchBox.y).toBeCloseTo(bannerBox.y);
      expect(launchBox.x).toBeGreaterThan(workspaceBox.x);
      expect(bannerBox.x).toBeGreaterThan(launchBox.x + launchBox.width);
      expect(bannerBox.x + bannerBox.width).toBeLessThan(inspectorBox.x);

      await header.getByRole("button", { name: "Export" }).press("Enter");
      const format = inspector.getByRole("combobox", { name: "Format" });
      expect(
        await format.evaluate((node) => node === document.activeElement),
      ).toBe(true);

      await page.setViewportSize({ width: 390, height: 700 });
      expect((await inspector.boundingBox())!.y).toBeGreaterThan(
        workspaceBox.y,
      );
      const mobileWorkspace = (await workspace.boundingBox())!;
      expect((await inspector.boundingBox())!.y).toBe(
        mobileWorkspace.y + mobileWorkspace.height,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(390);
    } finally {
      await browser.close();
    }
  });
}, 25_000);

test("updates Studio discovery on source edits, additions and deletions", async () => {
  await withStudio(async ({ project, origin }) => {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      await page.goto(origin);
      await page
        .getByRole("button", { name: "Social Media", exact: true })
        .waitFor();
      await page
        .locator('iframe[src^="/render/field-notes/social/launch"]')
        .first()
        .waitFor({ state: "attached" });
      const badge = page.getByRole("button", {
        name: "Field notes badge",
        exact: true,
      });
      await badge.press("Enter");
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      await inspector
        .getByText("field-notes/social/launch/badge", { exact: true })
        .waitFor();
      const zoom = page.getByLabel("Zoom level");
      const before = await zoom.textContent();
      await page.getByRole("button", { name: "Zoom in" }).press("Enter");
      expect(await zoom.textContent()).not.toBe(before);
      await page
        .getByRole("button", { name: "Export selected" })
        .press("Enter");
      await inspector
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
      const sourcePath = join(project, "designs/social.design.tsx");
      const source = await readFile(sourcePath, "utf8");
      await writeFile(
        sourcePath,
        source.replace("Social Media", "Social Posts"),
      );
      await page
        .getByRole("button", { name: "Social Posts", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Studio Graphics" }).click();
      await page.getByRole("button", { name: "Newsletter banner" }).waitFor();
      await page
        .getByRole("button", { name: "Field Notes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Social Posts", exact: true })
        .waitFor();

      const added = join(project, "designs/new.design.tsx");
      await writeFile(
        added,
        `import { Page } from '@sashaangelm/designkit'; export default function NewPage() { return <Page id="new" name="Second page" />; }`,
      );
      const rootPath = join(project, "designkit.root.tsx");
      const root = await readFile(rootPath, "utf8");
      expect(
        await page.getByRole("button", { name: "Second page" }).count(),
      ).toBe(0);
      await writeFile(
        rootPath,
        'import NewPage from "./designs/new.design.js";\n' +
          root.replace("<SocialPage />", "<SocialPage /><NewPage />"),
      );
      await page.getByRole("button", { name: "Second page" }).waitFor();
      await writeFile(rootPath, root);
      await rm(added);
      await page
        .getByRole("button", { name: "Second page" })
        .waitFor({ state: "detached" });
    } finally {
      await browser.close();
    }
  });
}, 35_000);
