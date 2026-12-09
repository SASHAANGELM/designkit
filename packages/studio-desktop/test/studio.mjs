import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";

const selector = "field-notes/social/launch";
const sourcePath = "src/designs/social.design.tsx";
const port = (url) => new URL(url).origin;

export async function prepareStudioFixtures(legacy, custom, home, work) {
  for (const [folder, label] of [
    [legacy, "Legacy"],
    [custom, "Custom"],
  ]) {
    const path = join(folder, sourcePath);
    const source = await readFile(path, "utf8");
    await writeFile(
      path,
      source
        .replace(
          "Frame, Page, Stack, Text",
          "Frame, Page, Stack, Text, Variant",
        )
        .replace(
          '<Frame id="launch"',
          '<Frame activeVariant="original" id="launch"',
        )
        .replace(
          "<LaunchArtwork />",
          `<Variant id="original" name="Original"><LaunchArtwork /></Variant>
         <Variant id="revision" name="Revision" parent="original">
           <h1 style={{ margin: 0, minHeight: "100%", boxSizing: "border-box", padding: 72, background: "white" }}>${label} revision</h1>
         </Variant>`,
        ),
    );
  }
  const control = join(work, "launcher-release");
  const program = join(work, "test-agent.sh");
  await mkdir(join(home, ".designkit"));
  await writeFile(
    join(home, ".designkit/agent.json"),
    JSON.stringify({
      name: "Desktop test agent",
      executable: "/bin/sh",
      args: [program, control],
    }),
  );
  // The launcher always appends its brief after configured arguments.
  await writeFile(
    program,
    `#!/bin/sh
while [ ! -e "$1" ]; do sleep 0.1; done
cat "$2" > output/agent-result.md
printf '%s' "$2" > output/agent-brief-path
`,
  );
  return control;
}

function writeFromAnotherProcess(path, source) {
  execFileSync(process.execPath, [
    "-e",
    "require('node:fs').writeFileSync(process.argv[1], process.argv[2])",
    path,
    source,
  ]);
}

async function waitFor(predicate) {
  const limit = Date.now() + 15_000;
  while (Date.now() < limit) {
    if (await predicate()) return;
    await setTimeout(50);
  }
  throw new Error("Timed out waiting for desktop Studio.");
}

export async function verifyStudio({
  electron,
  shell,
  custom,
  legacy,
  output,
  control,
  activeUrl,
  waitForFolder,
  sharp,
}) {
  const picker = shell.getByRole("combobox", { name: "Repository" });
  const actions = shell.getByRole("combobox", { name: "Folder actions" });
  const customId = await picker.inputValue();
  const legacyId = await picker
    .locator("option", { hasText: "Legacy café" })
    .getAttribute("value");
  const currentPage = async () => {
    const url = await activeUrl();
    const page = electron
      .context()
      .pages()
      .find((candidate) => candidate.url() === url);
    assert(page, `Expected the active Studio view at ${url}.`);
    page.setDefaultTimeout(15_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    return page;
  };
  const card = (page, id = "revision") =>
    page.locator(`[data-artboard-variant="${id}"]`);
  const revision = (page, text) =>
    card(page)
      .frameLocator("iframe")
      .getByRole("heading", { name: text, exact: true });
  const search = async (page, id) => {
    await page
      .getByRole("button", { name: "Search workspace", exact: true })
      .click();
    const field = page.getByRole("combobox", {
      name: "Search by frame, selector, variant name or ID",
    });
    const exact = `${selector}@${id}`;
    await field.fill(exact);
    await page
      .getByRole("listbox", { name: "Workspace results" })
      .getByRole("option")
      .filter({ hasText: exact })
      .click();
    await card(page, id).waitFor();
    assert.equal(
      new URL(page.url()).searchParams.get("frame"),
      `${selector}@${id}`,
    );
  };
  const post = async (page, endpoint, body) => {
    const origin = port(page.url());
    return fetch(origin + endpoint, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "x-designkit-token": await page
          .locator('meta[name="designkit-token"]')
          .getAttribute("content"),
      },
      body: JSON.stringify(body),
    });
  };

  let page = await currentPage();
  assert.deepEqual(
    await page.evaluate(() => [typeof window.desktop, typeof window.require]),
    ["undefined", "undefined"],
  );
  assert.equal(
    await page.evaluate(() => window.open("https://example.invalid/") === null),
    true,
  );
  await search(page, "revision");
  await revision(page, "Custom revision").waitFor();
  await page.getByRole("button", { name: "Compare variants" }).click();
  assert.equal(await page.getByLabel("Variant A").inputValue(), "revision");
  await page.getByRole("button", { name: "Back to variants" }).click();
  await page
    .getByRole("button", { name: "Copy variant selector", exact: true })
    .click();
  await page.getByRole("status").getByText("Copied", { exact: true }).waitFor();
  assert.equal(
    await electron.evaluate(({ clipboard }) => clipboard.readText()),
    selector + "@revision",
  );
  await page.getByRole("link", { name: "Open in editor" }).click();
  await waitFor(() =>
    electron.evaluate(() => Boolean(globalThis.openedSource)),
  );
  assert.match(
    await electron.evaluate(() => globalThis.openedSource),
    /^vscode:\/\/file\/.*social\.design\.tsx:\d+:\d+$/,
  );
  assert.equal(
    (
      await post(page, "/api/editor", {
        file: "../test-agent.sh",
        line: 1,
        column: 1,
      })
    ).ok,
    false,
  );

  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const camera = () =>
    page
      .locator("[data-canvas-world]")
      .evaluate((node) => node.style.transform);
  const beforeReload = await camera();
  await page
    .getByRole("button", { name: "Create thread", exact: true })
    .click();
  await card(page).click();
  const draft = page.getByRole("textbox", { name: "Opening comment" });
  await draft.fill("Desktop draft survives source reload.");
  const customSource = join(custom, sourcePath);
  const original = await readFile(customSource, "utf8");
  writeFromAnotherProcess(customSource, original + "\n// Agent save one\n");
  const revised = original.replace("Custom revision", "Custom live update");
  writeFromAnotherProcess(customSource, revised);
  await revision(page, "Custom live update").waitFor();
  await draft.waitFor();
  assert.equal(
    await draft.inputValue(),
    "Desktop draft survives source reload.",
  );
  assert.equal(await camera(), beforeReload);

  const replyText = "Desktop feedback reply.";
  await page.getByRole("button", { name: "Post comment", exact: true }).click();
  const reply = page.getByRole("textbox", { name: "Reply", exact: true });
  await reply.fill(replyText);
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  const conversation = page.getByRole("region", {
    name: "Thread 1",
    exact: true,
  });
  await conversation.getByText(replyText, { exact: true }).waitFor();
  await reply.fill("Do not discard this yet.");
  await electron.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      response: 0,
      checkboxChecked: false,
    });
  });
  const activeBeforeCancel = await activeUrl();
  await shell.evaluate((id) => window.desktop.act("open", id), legacyId);
  assert.equal(await activeUrl(), activeBeforeCancel);
  assert.equal(await reply.inputValue(), "Do not discard this yet.");
  await electron.evaluate(({ app }) => app.quit());
  assert.equal(await reply.inputValue(), "Do not discard this yet.");
  await reply.fill("");
  await conversation
    .getByRole("button", { name: "Close conversation" })
    .click();

  writeFromAnotherProcess(customSource, "export default (");
  const syntaxError = page.getByRole("alert").first();
  await syntaxError.waitFor();
  assert.match(
    await syntaxError.textContent(),
    /Failed to fetch|social\.design|Transform failed|Unexpected/,
  );
  writeFromAnotherProcess(customSource, revised);
  await revision(page, "Custom live update").waitFor();
  const customConfig = join(custom, "designkit.config.ts");
  const validConfig = await readFile(customConfig, "utf8");
  writeFromAnotherProcess(customConfig, "export default (");
  await actions.selectOption("restart");
  await shell
    .getByRole("alert")
    .filter({ hasText: "designkit.config.ts" })
    .waitFor();
  writeFromAnotherProcess(customConfig, validConfig);
  await actions.selectOption("retry");
  await waitForFolder(shell, custom);
  page = await currentPage();
  await revision(page, "Custom live update").waitFor();
  assert.equal(
    new URL(page.url()).searchParams.get("frame"),
    selector + "@revision",
  );

  const list = await (
    await post(page, "/api/threads", { action: "list" })
  ).json();
  const [{ id, revision: version, conversationRevision }] = list.threads;
  const launcher = await post(page, "/api/threads", {
    action: "launch",
    threads: [{ id, revision: version, conversationRevision }],
  });
  assert.equal(launcher.status, 202, await launcher.text());

  await electron.evaluate(({ shell }) => {
    shell.openPath = async (target) => {
      globalThis.openedFolder = target;
      return new Promise((resolve) => {
        globalThis.releaseReveal = () => resolve("");
      });
    };
  });
  const exportResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/export") &&
      !response.request().postDataJSON().dryRun,
  );
  await page
    .getByRole("button", { name: "Export selected", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm export", exact: true })
    .click();
  await waitFor(() =>
    electron.evaluate(() => Boolean(globalThis.releaseReveal)),
  );
  const legacySource = join(legacy, sourcePath);
  writeFromAnotherProcess(
    legacySource,
    (await readFile(legacySource, "utf8")).replace(
      "Legacy revision",
      "Inactive folder updated",
    ),
  );
  const customOrigin = port(page.url());
  await picker.selectOption(legacyId);
  try {
    await shell.getByText(/Waiting for Studio to finish/).waitFor();
    const rejected = await post(page, "/api/threads", {
      action: "reply",
      id,
      text: "Too late",
    });
    assert.equal(rejected.status, 503);
    await electron.evaluate(() => globalThis.releaseReveal?.());
    await shell.getByText(/Waiting for Desktop test agent/).waitFor();
    assert.equal((await fetch(customOrigin)).status, 200);
  } finally {
    await electron.evaluate(({ shell }) => {
      globalThis.releaseReveal?.();
      shell.openPath = async (target) => {
        globalThis.openedFolder = target;
        return "";
      };
    });
    await writeFile(control, "");
  }
  const exportedCustom = await exportResponse;
  assert(exportedCustom.ok());
  const customReport = await exportedCustom.json();
  assert.equal(
    await electron.evaluate(() => globalThis.openedFolder),
    await realpath(dirname(join(custom, customReport.files[0].path))),
  );
  await waitForFolder(shell, legacy);
  await assert.rejects(fetch(customOrigin));
  assert.match(
    await readFile(join(custom, "output/agent-result.md"), "utf8"),
    /Desktop feedback reply/,
  );
  await assert.rejects(
    readFile(await readFile(join(custom, "output/agent-brief-path"), "utf8")),
  );
  assert.equal((await readdir(join(custom, ".designkit/threads"))).length, 1);
  await assert.rejects(readdir(join(legacy, ".designkit/threads")));

  page = await currentPage();
  await search(page, "revision");
  await revision(page, "Inactive folder updated").waitFor();
  await page.getByRole("button", { name: "Compare variants" }).click();
  await page.getByRole("button", { name: "Back to variants" }).click();
  await page
    .getByRole("button", { name: "Create thread", exact: true })
    .click();
  await card(page).click();
  await page
    .getByRole("textbox", { name: "Opening comment" })
    .fill("Legacy folder feedback.");
  await page.getByRole("button", { name: "Post comment", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Reply", exact: true })
    .fill("Legacy reply.");
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await page
    .getByRole("region", { name: "Thread 1", exact: true })
    .getByText("Legacy reply.", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Close conversation" }).click();
  const legacyExport = page.waitForResponse(
    (res) =>
      res.url().endsWith("/api/export") && !res.request().postDataJSON().dryRun,
  );
  await page
    .getByRole("button", { name: "Export selected", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm export", exact: true })
    .click();
  const exportedLegacy = await legacyExport;
  assert(exportedLegacy.ok());
  const legacyReport = await exportedLegacy.json();
  for (const [folder, label, report] of [
    [custom, "custom", customReport],
    [legacy, "legacy", legacyReport],
  ]) {
    const image = join(folder, report.files[0].path);
    const { width, height } = await sharp(image).metadata();
    assert.equal(width, 1080);
    assert.equal(height, 1080);
    await cp(image, join(output, `${label}-revision.png`));
  }

  await picker.selectOption(customId);
  await waitForFolder(shell, custom);
  page = await currentPage();
  await revision(page, "Custom live update").waitFor();
  assert.equal(
    new URL(page.url()).searchParams.get("frame"),
    selector + "@revision",
  );
  writeFromAnotherProcess(
    customSource,
    revised.replace(/<Variant id="revision"[^>]*>[\s\S]*?<\/Variant>/, ""),
  );
  await page.waitForURL((url) => url.searchParams.get("view") === "home");
  const before = await activeUrl();
  await electron.evaluate(({ webContents }) => {
    const active = webContents
      .getAllWebContents()
      .find((content) => content.getURL().startsWith("http://127.0.0.1:"));
    active.once("will-navigate", (event) => {
      globalThis.attemptedNavigation = event.url;
    });
  });
  await page.evaluate(() =>
    setTimeout(() => {
      location.href = "https://example.invalid/";
    }, 0),
  );
  await waitFor(() =>
    electron.evaluate(() => Boolean(globalThis.attemptedNavigation)),
  );
  assert.equal(await activeUrl(), before);
  assert.equal(
    await electron.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    1,
  );
  console.log(
    "Verified desktop Studio navigation, drafts, HMR, restart, launcher and export drain, clipboard/editor, and repository-scoped writes.",
  );
}
