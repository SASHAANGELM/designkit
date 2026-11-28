import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import sources from "virtual:designkit-registry";
import { Frame, pageSchema } from "./index.js";
import { inspectNested } from "./nested.js";
import type { PageInfo, RegistryReport } from "./render-types.js";

const app = document.querySelector<HTMLElement>("#app")!;
window.designkitRender = { status: "loading" };

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  window.designkitRender = { status: "error", error: message };
}

const nextPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function Readiness() {
  useLayoutEffect(() => {
    async function ready() {
      await nextPaint();
      await document.fonts.ready;
      for (const font of document.fonts) {
        if (font.status === "error")
          throw new Error(`Could not load font ${font.family}`);
      }
      await Promise.all(
        Array.from(document.images, async (image) => {
          if (!image.getAttribute("src") && !image.getAttribute("srcset"))
            return;
          image.loading = "eager";
          try {
            await image.decode();
          } catch {
            throw new Error(
              `Could not decode image ${image.currentSrc || image.src}`,
            );
          }
        }),
      );
      await nextPaint();
      if (window.designkitRender?.status === "loading") {
        const nested = inspectNested(
          app.querySelector("[data-designkit-root]")!,
        );
        window.designkitRender = { status: "ready", nested };
      }
    }
    void ready().catch(fail);
  }, []);
  return null;
}

async function discover() {
  const report: RegistryReport = { pages: [], errors: [] };
  const loaded = await Promise.all(
    sources.map(async ({ source, load }) => {
      try {
        return { source, page: pageSchema.parse((await load()).default) };
      } catch (error) {
        report.errors.push({
          code: "INVALID_DESIGN",
          source,
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    }),
  );
  const byId = new Map<string, NonNullable<(typeof loaded)[number]>>();
  const duplicateIds = new Set<string>();
  for (const entry of loaded) {
    if (!entry) continue;
    const { page, source } = entry;
    const previous = byId.get(page.id);
    if (previous) {
      duplicateIds.add(page.id);
      report.errors.push({
        code: "DUPLICATE_PAGE",
        source,
        message: `Duplicate page ID "${page.id}" in ${previous.source} and ${source}`,
      });
      continue;
    }
    byId.set(page.id, entry);
    const metadata: PageInfo = {
      id: page.id,
      name: page.name,
      source,
      frames: page.frames.map(({ render: component, ...frame }) => {
        void component;
        return frame;
      }),
    };
    report.pages.push(metadata);
  }
  report.pages = report.pages.filter(({ id }) => !duplicateIds.has(id));
  report.errors.sort((first, second) =>
    (first.source ?? "").localeCompare(second.source ?? "", "en"),
  );

  return report;
}

async function resolveSource(pageId: string) {
  const iframe = document.createElement("iframe");
  iframe.hidden = true;
  iframe.src = "/registry";
  document.body.append(iframe);
  try {
    for (let attempt = 0; attempt < 150; attempt++) {
      const state = iframe.contentWindow?.designkitRender;
      if (state?.status === "ready")
        return (
          state.registry?.pages.find(({ id }) => id === pageId)?.source ?? null
        );
      if (state?.status === "error") throw new Error(state.error);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Registry did not become ready");
  } finally {
    iframe.remove();
  }
}

async function main() {
  if (location.pathname === "/registry") {
    window.designkitRender = { status: "ready", registry: await discover() };
    return;
  }

  const [, , pageId, frameId, ...extra] = location.pathname.split("/");
  let source = new URLSearchParams(location.search).get("source");
  if (!source) source = await resolveSource(pageId);
  await import("virtual:designkit-css");
  const entry = sources.find((entry) => entry.source === source);
  const page = entry && pageSchema.parse((await entry.load()).default);
  const frame =
    page && page.id === pageId && page.frames.find(({ id }) => id === frameId);
  if (!frame || extra.length)
    throw new Error(`Unknown frame: ${pageId}/${frameId}`);

  if (new URLSearchParams(location.search).has("static")) {
    const style = document.createElement("style");
    style.textContent =
      "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}";
    document.head.append(style);
  }
  const Component = frame.render;
  createRoot(app, { onUncaughtError: fail }).render(
    <>
      <Frame
        data-designkit-root
        id={frame.id}
        name={frame.name}
        width={frame.width}
        height={frame.height}
        background={frame.background}
        style={{
          position: "relative",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        <Component />
      </Frame>
      <Readiness />
    </>,
  );
}

void main().catch(fail);
