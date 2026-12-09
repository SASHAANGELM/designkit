import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import loadEntry, { source } from "virtual:designkit-registry";
import { CatalogContext } from "./catalog.js";
import type { PageRelationshipEntry } from "./catalog.js";
import type { FrameRelationship } from "./definitions.js";
import { frameSelectorSchema, splitFrameSelector } from "./selection.js";
import { inspectNested } from "./nested.js";
import { RenderReadinessContext } from "./render-readiness.js";
import type {
  FrameInfo,
  PageInfo,
  RegistryReport,
  RootInfo,
} from "./render-types.js";

const app = document.querySelector<HTMLElement>("#app")!;
window.designkitRender = { status: "loading" };

const discovering = location.pathname === "/registry";

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  window.designkitRender = discovering
    ? {
        status: "ready",
        registry: {
          projects: [],
          errors: [{ code: "INVALID_DESIGN", source, message }],
        },
      }
    : { status: "error", error: message };
}

const nextPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function Readiness({
  selector,
  pending,
}: {
  selector: string;
  pending: Set<object>;
}) {
  useLayoutEffect(() => {
    async function ready() {
      const roots = app.querySelectorAll("[data-designkit-root]");
      if (roots.length !== 1) {
        throw new Error(
          roots.length
            ? `Multiple artboards match: ${selector}`
            : `Unknown frame: ${selector}`,
        );
      }
      await nextPaint();
      const deadline = performance.now() + 10_000;
      while (pending.size) {
        if (performance.now() >= deadline)
          throw new Error(
            `Artwork did not become ready within 10 seconds: ${selector}`,
          );
        await nextPaint();
      }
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
        const nested = inspectNested(roots[0]);
        window.designkitRender = { status: "ready", nested };
      }
    }
    void ready().catch(fail);
  }, [selector, pending]);
  return null;
}

function readCatalog(): RegistryReport {
  const roots = app.querySelectorAll("[data-designkit-catalog]");
  if (roots.length !== 1) {
    throw new Error("The entry component must render exactly one <Root>.");
  }
  const errors: RegistryReport["errors"] = [];
  function collect<T extends Pick<FrameInfo, "id" | "name">>(
    parent: Element,
    attribute: string,
    kind: string,
    prefix: string,
  ) {
    const items = new Map<string, { metadata: T; element: Element }>();
    const duplicates = new Set<string>();
    for (const element of parent.querySelectorAll(`[${attribute}]`)) {
      const metadata = JSON.parse(element.getAttribute(attribute)!) as T;
      if (items.has(metadata.id)) {
        if (!duplicates.has(metadata.id)) {
          const selector = prefix + metadata.id;
          errors.push({
            code: `DUPLICATE_${kind.toUpperCase()}`,
            message: `Duplicate ${kind} ID "${metadata.id}" at "${selector}"`,
            selector,
            source,
          });
        }
        duplicates.add(metadata.id);
      }
      items.set(metadata.id, { metadata, element });
    }
    return Array.from(items.values()).filter(
      ({ metadata }) => !duplicates.has(metadata.id),
    );
  }
  type Named = Pick<FrameInfo, "id" | "name">;
  const projects = collect<Named>(
    roots[0],
    "data-designkit-project",
    "project",
    "",
  ).map(({ metadata: project, element }) => ({
    ...project,
    pages: collect<
      Named & {
        declaration?: PageInfo["declaration"];
        relationships?: PageRelationshipEntry[];
      }
    >(element, "data-designkit-page", "page", project.id + "/").map(
      ({ metadata: { relationships, ...page }, element }) => {
        const pageSelector = `${project.id}/${page.id}`;
        const frames = collect<RootInfo>(
          element,
          "data-designkit-artboard",
          "frame",
          `${pageSelector}/`,
        ).flatMap(({ metadata }) => {
          const { historyError, ...frame } = metadata as RootInfo & {
            historyError?: string;
          };
          if (!historyError) return [frame];
          const selector = `${pageSelector}/${frame.id}`;
          errors.push({
            code: "INVALID_VARIANTS",
            message: `${selector}: ${historyError}`,
            selector,
            source: frame.declaration?.file ?? source,
            declaration: frame.declaration,
          });
          return [];
        });
        return {
          ...page,
          projectId: project.id,
          source,
          frames,
          ...(relationships && {
            relationships: validateRelationships(
              relationships,
              frames,
              (index, message) => {
                errors.push({
                  code: "INVALID_FRAME_RELATIONSHIP",
                  message: `${pageSelector} relationship ${index + 1}: ${message}`,
                  selector: pageSelector,
                  source: page.declaration?.file ?? source,
                  declaration: page.declaration,
                });
              },
            ),
          }),
        };
      },
    ),
  }));
  return { projects, errors };
}

function validateRelationships(
  entries: PageRelationshipEntry[],
  frames: RootInfo[],
  report: (index: number, message: string) => void,
): FrameRelationship[] {
  const ids = new Set(frames.map(({ id }) => id));
  const seen = new Set<string>();
  return entries.flatMap((entry, index) => {
    if ("error" in entry) {
      report(index, entry.error);
      return [];
    }
    const { kind, from, to } = entry;
    const pair = kind === "sibling" ? [from, to].sort() : [from, to];
    const key = [kind, ...pair].join("/");
    const unknown = [from, to].find((id) => !ids.has(id));
    const error =
      unknown !== undefined
        ? `Unknown top-level frame "${unknown}".`
        : from === to
          ? "A frame cannot link to itself."
          : seen.has(key)
            ? "Duplicate relationship."
            : undefined;
    if (error) {
      report(index, `${kind} "${from}" to "${to}". ${error}`);
      return [];
    }
    seen.add(key);
    return [entry];
  });
}

function Discovery() {
  useLayoutEffect(() => {
    window.designkitRender = { status: "ready", registry: readCatalog() };
  }, []);
  return null;
}

async function main() {
  if (!discovering) await import("virtual:designkit-css");
  const { default: Entry } = await loadEntry();
  if (!Entry)
    throw new Error(`${source} must default-export an app component.`);
  const root = createRoot(app, { onUncaughtError: fail });
  if (discovering) {
    root.render(
      <CatalogContext.Provider value={{ scope: "entry" }}>
        <Entry />
        <Discovery />
      </CatalogContext.Provider>,
    );
    return;
  }

  const selector = location.pathname.slice("/render/".length);
  const { project, page, frame, variant, nested } =
    splitFrameSelector(selector);
  if (nested || !frameSelectorSchema.safeParse(selector).success) {
    throw new Error(`Unknown frame: ${selector}`);
  }
  if (new URLSearchParams(location.search).has("static")) {
    const style = document.createElement("style");
    style.textContent =
      "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}";
    document.head.append(style);
  }
  const pending = new Set<object>();
  root.render(
    <CatalogContext.Provider
      value={{ scope: "entry", selection: { project, page, frame, variant } }}
    >
      <RenderReadinessContext.Provider value={pending}>
        <Entry />
      </RenderReadinessContext.Provider>
      <Readiness selector={selector} pending={pending} />
    </CatalogContext.Provider>,
  );
}

void main().catch(fail);
