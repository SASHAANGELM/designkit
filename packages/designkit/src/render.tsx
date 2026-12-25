// The clock must replace page timers before React loads.
import { realTime } from "./clock.js";
import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import loadEntry, { source } from "virtual:designkit-registry";
import { CatalogContext } from "./catalog.js";
import type { CatalogEntry } from "./catalog.js";
import type { FrameGroup, FrameRelationship } from "./definitions.js";
import { frameSelectorSchema, splitFrameSelector } from "./selection.js";
import { inspectNested } from "./nested.js";
import { createPlayer } from "./player.js";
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

/** Leaves finite motion at its end and endless motion at its resting style. */
async function finishAnimations() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const running = document
      .getAnimations()
      .filter(({ playState }) => playState === "running");
    if (!running.length) return;
    for (const animation of running) {
      try {
        animation.finish();
      } catch {
        animation.cancel();
      }
    }
    // Completion events can start more motion after React commits.
    await realTime.paint();
    await realTime.paint();
  }
}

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
      const clock = window.designkitClock;
      await clock?.settle();
      await realTime.paint();
      const deadline = realTime.now() + 10_000;
      while (pending.size) {
        if (realTime.now() >= deadline)
          throw new Error(
            `Artwork did not become ready within 10 seconds: ${selector}`,
          );
        await realTime.paint();
        // Artwork can prepare itself with timers.
        await clock?.advanceTo(clock.now + 1000 / 60);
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
      if (new URLSearchParams(location.search).has("static"))
        await finishAnimations();
      await realTime.paint();
      if (window.designkitRender?.status === "loading") {
        const inspect = () => {
          window.designkitRender = {
            status: "ready",
            nested: inspectNested(roots[0]),
          };
        };
        if (clock) {
          await clock.settle();
          window.designkitPlayer = createPlayer(clock, roots[0], inspect);
        }
        inspect();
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
  ).map(({ metadata: project, element }) => {
    const discovered = collect<
      Named & {
        declaration?: PageInfo["declaration"];
        groups?: CatalogEntry<FrameGroup>[];
        relationships?: CatalogEntry<FrameRelationship>[];
      }
    >(element, "data-designkit-page", "page", project.id + "/").map(
      ({ metadata: { groups, relationships, ...page }, element }) => {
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
          ...(groups && {
            groups: validateGroups(groups, frames, (index, message) =>
              errors.push({
                code: "INVALID_FRAME_GROUP",
                message: `${pageSelector} group ${index + 1}: ${message}`,
                selector: pageSelector,
                source: page.declaration?.file ?? source,
                declaration: page.declaration,
              }),
            ),
          }),
          relationships,
        };
      },
    );
    const pageFrames = new Map(
      discovered.map(({ id, frames }) => [
        id,
        new Set(frames.map(({ id }) => id)),
      ]),
    );
    const pages = discovered.map(({ relationships, ...page }) => {
      if (!relationships) return page;
      const selector = `${project.id}/${page.id}`;
      return {
        ...page,
        relationships: validateRelationships(
          relationships,
          page.id,
          pageFrames,
          (index, message) => {
            errors.push({
              code: "INVALID_FRAME_RELATIONSHIP",
              message: `${selector} relationship ${index + 1}: ${message}`,
              selector,
              source: page.declaration?.file ?? source,
              declaration: page.declaration,
            });
          },
        ),
      };
    });
    return { ...project, pages };
  });
  return { projects, errors };
}

function validateGroups(
  entries: CatalogEntry<FrameGroup>[],
  frames: RootInfo[],
  report: (index: number, message: string) => void,
): FrameGroup[] {
  const available = new Set(frames.map(({ id }) => id));
  const groupIds = new Set<string>();
  const assigned = new Set<string>();
  return entries.flatMap((group, index) => {
    if ("error" in group) {
      report(index, group.error);
      return [];
    }
    const invalid = group.frames.find((id) => !available.has(id));
    const shared = group.frames.find((id) => assigned.has(id));
    const error = groupIds.has(group.id)
      ? "Duplicate group ID."
      : invalid !== undefined
        ? `Unknown top-level frame "${invalid}".`
        : new Set(group.frames).size !== group.frames.length
          ? "Duplicate frame in group."
          : shared !== undefined
            ? `Frame "${shared}" already belongs to a group.`
            : undefined;
    if (error) {
      report(index, `"${group.id}". ${error}`);
      return [];
    }
    groupIds.add(group.id);
    group.frames.forEach((id) => assigned.add(id));
    return [group];
  });
}

function validateRelationships(
  entries: CatalogEntry<FrameRelationship>[],
  page: string,
  pageFrames: ReadonlyMap<string, ReadonlySet<string>>,
  report: (index: number, message: string) => void,
): FrameRelationship[] {
  const ids = pageFrames.get(page)!;
  const seen = new Set<string>();
  return entries.flatMap((entry, index) => {
    if ("error" in entry) {
      report(index, entry.error);
      return [];
    }
    const { kind, from, to } = entry;
    const toPage = kind === "flow" ? entry.toPage : undefined;
    const pair = kind === "sibling" ? [from, to].sort() : [from, to];
    const key = [kind, toPage ?? page, ...pair].join("/");
    const targets = pageFrames.get(toPage ?? page);
    let error: string | undefined;
    if (!ids.has(from)) error = `Unknown top-level frame "${from}".`;
    else if (toPage === page)
      error = "Omit toPage for a relationship within the declaring page.";
    else if (!targets) error = `Unknown page "${toPage}" in this project.`;
    else if (!targets.has(to))
      error = `Unknown top-level frame "${to}"${toPage ? ` on page "${toPage}"` : ""}.`;
    else if (!toPage && from === to) error = "A frame cannot link to itself.";
    else if (seen.has(key)) error = "Duplicate relationship.";
    if (error) {
      report(
        index,
        `${kind} "${from}" to "${toPage ? `${toPage}/` : ""}${to}". ${error}`,
      );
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
    style.textContent = "*,*::before,*::after{scroll-behavior:auto!important}";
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
