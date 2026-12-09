import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright";
import { prepareStudioFixtures, verifyStudio } from "./studio.mjs";

const checkout = fileURLToPath(new URL("../../../", import.meta.url));
const require = createRequire(import.meta.resolve("@sashaangelm/designkit"));
const sharp = require("sharp");
const binary = process.argv[2];
assert(binary, "Pass the packaged app executable.");
const work = await mkdtemp(join(tmpdir(), "designkit packaged proof "));
const home = join(work, "home");
const userData = join(work, "state");
const output = join(work, "evidence");
let electron;

try {
  await mkdir(home);
  await mkdir(output);
  const starter = join(work, "0.4.0 starter");
  await mkdir(starter);
  const templatePath = "packages/designkit/template/";
  for (const file of [
    "package.json",
    "designkit.config.ts",
    "src/designkit.root.tsx",
  ]) {
    await mkdir(dirname(join(starter, file)), { recursive: true });
    const source = execFileSync(
      "git",
      ["show", `v0.4.0:${templatePath}${file}`],
      { cwd: checkout },
    );
    await writeFile(join(starter, file), source);
  }
  execFileSync("npm", ["install", "--omit=dev", "--no-audit", "--no-fund"], {
    cwd: starter,
    stdio: "inherit",
  });
  const legacy = join(work, "Legacy café");
  const custom = join(work, "Custom entry");
  for (const folder of [legacy, custom]) {
    await cp(starter, folder, { recursive: true, verbatimSymlinks: true });
    await cp(join(checkout, "examples/basic/src"), join(folder, "src"), {
      recursive: true,
    });
  }
  await rm(join(legacy, "designkit.config.ts"));
  // Keep the sample's relative imports working from a root entry.
  await writeFile(
    join(legacy, "designkit.root.tsx"),
    'export { default } from "./src/designkit.root.tsx";\n',
  );
  await rename(
    join(custom, "src/designkit.root.tsx"),
    join(custom, "src/custom.tsx"),
  );
  await writeFile(
    join(custom, "designkit.config.ts"),
    'export default { entry: "src/custom.tsx" };\n',
  );

  const extended = process.env.DESIGNKIT_SMOKE_STUDIO === "1";
  const control = extended
    ? await prepareStudioFixtures(legacy, custom, home, work)
    : undefined;
  let executablePath = resolve(binary);
  if (process.platform === "darwin") {
    const bundle = dirname(dirname(dirname(executablePath)));
    const installed = join(work, "Designkit Studio.app");
    execFileSync("/usr/bin/ditto", [bundle, installed]);
    executablePath = join(installed, "Contents/MacOS/Designkit Studio");
  }
  const offline = process.env.DESIGNKIT_SMOKE_OFFLINE === "1";
  const proxy = "http://127.0.0.1:1";
  const launchOptions = {
    executablePath,
    args: [
      `--user-data-dir=${userData}`,
      offline ? `--proxy-server=${proxy}` : "--no-proxy-server",
    ],
    cwd: work,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => key !== "ELECTRON_RUN_AS_NODE",
        ),
      ),
      HOME: home,
      ...(offline
        ? {
            HTTP_PROXY: proxy,
            HTTPS_PROXY: proxy,
            ALL_PROXY: proxy,
            NO_PROXY: "127.0.0.1,localhost",
            NODE_USE_ENV_PROXY: "1",
          }
        : {}),
      PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      PLAYWRIGHT_BROWSERS_PATH: join(home, "empty-browser-cache"),
    },
    chromiumSandbox: true,
    timeout: 30_000,
  };
  electron = await _electron.launch(launchOptions);
  const shell = await electron.firstWindow();
  shell.setDefaultTimeout(15_000);
  await electron.evaluate(({ shell }) => {
    shell.openPath = async (path) => {
      globalThis.openedFolder = path;
      return "";
    };
    shell.openExternal = async (url) => {
      globalThis.openedSource = url;
    };
  });
  const versions = await electron.evaluate(({ app }) => ({
    packaged: app.isPackaged,
    data: app.getPath("userData"),
    electron: process.versions.electron,
    node: process.versions.node,
    arch: process.arch,
  }));
  assert(versions.packaged);
  assert.equal(await realpath(versions.data), await realpath(userData));
  console.log(versions);

  if (offline) {
    const diagnostic = await electron.evaluate(async ({ net }) => {
      try {
        await net.fetch("http://192.0.2.1/");
        return "";
      } catch (error) {
        return String(error);
      }
    });
    assert.match(diagnostic, /ERR_PROXY_CONNECTION_FAILED/);
  }

  function activeUrl() {
    return electron.evaluate(({ webContents }) =>
      webContents
        .getAllWebContents()
        .find((content) => content.getURL().startsWith("http://127.0.0.1:"))
        ?.getURL(),
    );
  }

  async function waitForFolder(outer, folder) {
    await outer.waitForFunction(
      (path) => {
        const status = document.querySelector("#status");
        return (
          status?.textContent === path &&
          status.getAttribute("aria-busy") === "false"
        );
      },
      await realpath(folder),
    );
    assert.equal(await outer.locator("#error").textContent(), "");
  }

  async function mockPicker(folder, confirm = true) {
    await electron.evaluate(
      ({ dialog }, payload) => {
        dialog.showOpenDialog = async () => ({
          canceled: !payload.folder,
          filePaths: payload.folder ? [payload.folder] : [],
        });
        dialog.showMessageBox = async () => ({
          response: payload.confirm ? 1 : 0,
          checkboxChecked: false,
        });
      },
      { folder, confirm },
    );
  }

  for (const [folder, frame, headings] of [
    [starter, "Blank frame", null],
    [legacy, "Launch post", "Make room for ideas."],
    [custom, "Launch post", "Make room for ideas."],
  ]) {
    const previous = await activeUrl();
    await mockPicker(folder);
    await shell
      .getByRole("button", { name: "Add Folder", exact: true })
      .click();
    await waitForFolder(shell, folder);
    const studio = await activeUrl();
    assert(studio);
    if (previous) await assert.rejects(fetch(previous));
    const page = electron
      .context()
      .pages()
      .find((candidate) => candidate.url() === studio);
    assert(
      page,
      `Studio view unavailable. Pages: ${electron
        .context()
        .pages()
        .map((p) => p.url())}`,
    );
    page.setDefaultTimeout(15_000);
    await page
      .frameLocator(`iframe[title="${frame}"]`)
      .locator("[data-designkit-frame]")
      .first()
      .waitFor();
    if (headings) {
      await page
        .frameLocator(`iframe[title="${frame}"]`)
        .getByRole("heading", { name: headings, exact: true })
        .waitFor();
    }
    if (folder === custom) {
      const inspector = page.getByRole("complementary", { name: "Inspector" });
      for (const format of ["png", "webp"]) {
        await inspector.getByLabel("Format").selectOption(format);
        await inspector.getByLabel("Scale").selectOption("2");
        await page
          .getByRole("button", { name: "Export selected", exact: true })
          .click();
        const response = page.waitForResponse(
          (res) =>
            res.url().endsWith("/api/export") &&
            res.request().postDataJSON()?.dryRun !== true,
        );
        await page
          .getByRole("button", { name: "Confirm export", exact: true })
          .click();
        const result = await response;
        assert(result.ok(), await result.text());
        const image = join(
          folder,
          `output/field-notes/social/launch@2x.${format}`,
        );
        const metadata = await sharp(image).metadata();
        assert.equal(metadata.width, 2160);
        assert.equal(metadata.height, 2160);
        assert.equal(metadata.format, format);
        await cp(image, join(output, `launch@2x.${format}`));
        execFileSync(
          process.execPath,
          [
            join(checkout, "packages/designkit/dist/cli.js"),
            "export",
            "--frame",
            "field-notes/social/launch",
            "--scale",
            "2",
            "--format",
            format,
            "--force",
          ],
          { cwd: folder, stdio: "inherit" },
        );
        assert.deepEqual(
          await readFile(image),
          await readFile(join(output, `launch@2x.${format}`)),
        );
      }
    }
    console.log(`Previewed ${folder}`);
  }

  if (extended)
    await verifyStudio({
      electron,
      shell,
      custom,
      legacy,
      output,
      control,
      activeUrl,
      waitForFolder,
      sharp,
    });
  const customOrigin = await activeUrl();
  await mockPicker(work);
  await shell.getByRole("button", { name: "Add Folder", exact: true }).click();
  await shell
    .getByRole("alert")
    .getByText("This folder has no Designkit config or entry file.")
    .waitFor();
  assert.equal(await activeUrl(), customOrigin);
  await mockPicker(undefined);
  await shell.evaluate(() => window.desktop.act("add"));
  assert.equal(await activeUrl(), customOrigin);

  const picker = shell.getByRole("combobox", { name: "Repository" });
  const oldId = await picker
    .locator("option", { hasText: "Legacy café" })
    .getAttribute("value");
  await picker.selectOption(oldId);
  await waitForFolder(shell, legacy);
  const legacyOrigin = await activeUrl();
  await assert.rejects(fetch(customOrigin));
  assert.equal((await fetch(legacyOrigin)).status, 200);
  execFileSync(executablePath, [`--user-data-dir=${userData}`], {
    cwd: work,
    env: launchOptions.env,
    timeout: 10_000,
    stdio: "pipe",
  });
  assert.equal(
    await electron.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    1,
  );
  await electron.close();
  electron = undefined;
  await assert.rejects(fetch(legacyOrigin));

  electron = await _electron.launch(launchOptions);
  const restored = await electron.firstWindow();
  restored.setDefaultTimeout(15_000);
  await waitForFolder(restored, legacy);
  assert.equal(
    await restored.getByRole("combobox", { name: "Repository" }).inputValue(),
    oldId,
  );
  const relocated = join(work, "Moved café");
  const restoredOrigin = await activeUrl();
  await rename(legacy, relocated);
  await restored
    .getByRole("alert")
    .getByText(/folder is missing or has changed/)
    .waitFor();
  await assert.rejects(fetch(restoredOrigin));
  await mockPicker(relocated, false);
  const actions = restored.getByRole("combobox", { name: "Folder actions" });
  await restored.evaluate((id) => window.desktop.act("locate", id), oldId);
  assert.equal(await activeUrl(), undefined);
  await mockPicker(relocated);
  await actions.selectOption("locate");
  await waitForFolder(restored, relocated);
  const relocatedOrigin = await activeUrl();
  await actions.selectOption("remove");
  await restored
    .getByText("Choose a prepared Designkit workspace.", { exact: true })
    .waitFor();
  await assert.rejects(fetch(relocatedOrigin));
  assert.equal(
    await restored
      .getByRole("combobox", { name: "Repository" })
      .locator("option")
      .count(),
    3,
  );
  assert(
    (await readFile(join(relocated, "designkit.root.tsx"), "utf8")).includes(
      "designkit.root",
    ),
  );
  assert(
    (await readFile(join(custom, "designkit.config.ts"), "utf8")).includes(
      "src/custom.tsx",
    ),
  );
  await electron.close();
  electron = undefined;
  console.log(
    "Verified switching, instance focus, relaunch, relocation, removal, and port cleanup.",
  );
  const prior = process.env.DESIGNKIT_SMOKE_PREVIOUS_APP;
  if (prior) {
    assert.equal(process.platform, "darwin");
    const upgradeApp = join(work, "Upgrade", "Designkit Studio.app");
    const upgradeBinary = join(upgradeApp, "Contents/MacOS/Designkit Studio");
    const installedBundle = dirname(dirname(dirname(executablePath)));
    const upgradeOptions = {
      ...launchOptions,
      executablePath: upgradeBinary,
      args: [
        `--user-data-dir=${join(work, "upgrade-state")}`,
        ...launchOptions.args.slice(1),
      ],
    };
    await mkdir(dirname(upgradeApp));
    execFileSync("/usr/bin/ditto", [resolve(prior), upgradeApp]);
    electron = await _electron.launch(upgradeOptions);
    const oldShell = await electron.firstWindow();
    const oldVersion = await electron.evaluate(({ app }) => app.getVersion());
    await mockPicker(starter);
    await oldShell
      .getByRole("button", { name: "Add Folder", exact: true })
      .click();
    await waitForFolder(oldShell, starter);
    const oldOrigin = await activeUrl();
    await electron.close();
    electron = undefined;
    await assert.rejects(fetch(oldOrigin));

    await rm(upgradeApp, { recursive: true });
    execFileSync("/usr/bin/ditto", [installedBundle, upgradeApp]);
    electron = await _electron.launch(upgradeOptions);
    const upgradedShell = await electron.firstWindow();
    const newVersion = await electron.evaluate(({ app }) => app.getVersion());
    assert.notEqual(newVersion, oldVersion);
    await waitForFolder(upgradedShell, starter);
    const upgradedUrl = await activeUrl();
    assert.equal((await fetch(upgradedUrl)).status, 200);
    await electron.close();
    electron = undefined;
    await assert.rejects(fetch(upgradedUrl));
    console.log(
      `Verified replacing ${oldVersion} with ${newVersion} while retaining saved folders and trust.`,
    );
  }
  const evidenceDir = process.env.DESIGNKIT_SMOKE_OUTPUT;
  if (evidenceDir) await cp(output, evidenceDir, { recursive: true });
} finally {
  await writeFile(join(work, "launcher-release"), "").catch(() => {});
  await electron?.evaluate(() => globalThis.releaseReveal?.()).catch(() => {});
  await electron
    ?.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({
        response: 1,
        checkboxChecked: false,
      });
    })
    .catch(() => {});
  await electron?.close();
  await rm(work, { recursive: true, force: true });
}
