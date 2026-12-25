import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "playwright";
import type { Browser, BrowserContext, Page, Request } from "playwright";
import type { RenderState } from "./render-types.js";

export async function setupBrowser() {
  const require = createRequire(import.meta.url);
  const cli = join(
    dirname(require.resolve("playwright/package.json")),
    "cli.js",
  );
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [cli, "install", "--only-shell", "chromium"],
      { stdio: "inherit" },
    );
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            "Chromium setup failed. On Linux, Playwright may require additional system libraries. See https://playwright.dev/docs/browsers#install-system-dependencies.",
          ),
        );
    });
  });
}

export async function launchBrowser(handleSIGINT = true) {
  try {
    return await chromium.launch({ chromiumSandbox: true, handleSIGINT });
  } catch (error) {
    if (String(error).includes("Executable doesn't exist")) {
      throw new Error("Pinned Chromium is missing. Run designkit setup.", {
        cause: error,
      });
    }
    throw error;
  }
}

export async function createContext(
  browser: Browser,
  origin: string,
  viewport: { width: number; height: number },
  scale = 1,
  reducedMotion: "reduce" | "no-preference" = "reduce",
) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion,
    serviceWorkers: "block",
  });
  try {
    await context.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      return route.abort("blockedbyclient");
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    return context;
  } catch (error) {
    await context.close();
    throw error;
  }
}

export function watchResources(page: Page) {
  const errors: string[] = [];
  const assets = new Set(["script", "stylesheet", "image", "font", "media"]);
  const pending = new Set<Request>();
  page.on("request", (request) => {
    if (assets.has(request.resourceType())) pending.add(request);
  });
  page.on("requestfinished", (request) => pending.delete(request));
  page.on("requestfailed", (request) => {
    pending.delete(request);
    if (assets.has(request.resourceType()))
      errors.push(`${request.url()}: ${request.failure()?.errorText}`);
  });
  page.on("response", (response) => {
    if (
      response.status() >= 400 &&
      assets.has(response.request().resourceType())
    ) {
      errors.push(`${response.url()}: HTTP ${response.status()}`);
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return {
    errors,
    async settle() {
      const deadline = Date.now() + 15_000;
      while (pending.size && !errors.length && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      if (pending.size && !errors.length) {
        errors.push(
          "Timed out loading resources: " +
            [...pending].map((request) => request.url()).join(", "),
        );
      }
    },
  };
}

export async function readState(context: BrowserContext, url: string) {
  const page = await context.newPage();
  const { errors, settle } = watchResources(page);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15_000 });
  // Poll from Node because a controlled clock freezes the page's own timers.
  let state: RenderState | undefined;
  const deadline = Date.now() + 15_000;
  while (!state || state.status === "loading") {
    if (Date.now() >= deadline)
      throw new Error(
        errors.join("\n") ||
          `Render did not become ready within 15 seconds: ${new URL(url).pathname}`,
      );
    await new Promise((resolve) => setTimeout(resolve, 10));
    state = await page.evaluate(() => window.designkitRender);
  }
  if (state.status === "error") throw new Error(state.error);
  if (!state.registry) await settle();
  return { page, state, errors };
}
