import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  FormEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  ReactNode,
  RefObject,
} from "react";
import { createRoot } from "react-dom/client";
import { workspaceRoot } from "virtual:designkit-registry";
import type {
  ThreadAnchor,
  DesignThread,
  ThreadGroup,
} from "./thread-types.js";
import type { ExportPreset } from "./definitions.js";
import type { ExportStatus } from "./export-metadata.js";
import type { ExportReport } from "./exporter.js";
import type {
  NestedInfo,
  PageInfo,
  RenderState,
  RootInfo,
} from "./render-types.js";
import { WorkspaceSearch } from "./studio-search.js";
import { ExportPreview } from "./studio-export-preview.js";
import { ThreadPin, ThreadsPanel, useStudioThreads } from "./studio-threads.js";
import { frameSelectorSchema, splitFrameSelector } from "./selection.js";
import {
  FrameHistory,
  VariantComparison,
  variantLink,
  historyLayout,
} from "./studio-history.js";
import { directionalNeighbor, rowNeighbor } from "./studio-navigation.js";
import {
  desktop,
  readTemporaryView,
  saveTemporaryView,
} from "./studio-desktop-state.js";
import type { FeedbackDraft } from "./studio-desktop-state.js";
import { exportFormatSchema, isVideo } from "./definitions.js";
import { FramePlayer, savedPlayer, savePlayer } from "./studio-player.js";
import { gridPlacements } from "./studio-flow-layout.js";
import type { Bounds, Placement } from "./studio-flow-layout.js";
import {
  ConnectorLayer,
  FrameGroupLayer,
  LayoutControl,
  PageLinkLayer,
  PageLinkInspector,
  RelationshipInspector,
} from "./studio-relationships.js";
import { layoutFlowPage, projectPageLinks } from "./studio-page-links.js";
import type { PageLink } from "./studio-page-links.js";
import type { PageLayout } from "./studio-relationships.js";
import { Button } from "./studio-ui/button.js";
import { Icon } from "./studio-ui/icon.js";
import { NativeSelect } from "./studio-ui/native-select.js";
import { SidebarSectionHeading } from "./studio-ui/sidebar-section-heading.js";
import {
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "./studio-ui/popover.js";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./studio-ui/tooltip.js";
import "./studio.css";

type Point = { x: number; y: number };
type View = Point & { scale: number };
type Destination = "home" | "project" | "page" | "frame";
const gridPagesKey = "designkit.grid-pages";

function NavigationButton({
  kind,
  name,
  current,
  onNavigate,
  children,
}: {
  kind: Exclude<Destination, "home">;
  name?: string;
  current: boolean;
  onNavigate: () => void;
  children?: ReactNode;
}) {
  const options = useRef<HTMLUListElement>(null);
  const focusEnd = useRef(false);
  const [open, setOpen] = useState(false);
  const label = kind[0].toUpperCase() + kind.slice(1);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative min-w-0">
          {kind !== "project" && (
            <span
              data-breadcrumb-separator
              className="pointer-events-none absolute start-[-8px] top-1/2 -translate-x-1/2 -translate-y-1/2 text-studio-muted"
              aria-hidden="true"
            >
              /
            </span>
          )}
          <Button
            variant="plain"
            className="flex min-h-7 w-full items-center gap-[5px] rounded-md pe-[30px] ps-1.5 hover:enabled:bg-studio-surface aria-[current=page]:bg-studio-accent-surface aria-[current=page]:text-studio-accent [&>svg]:shrink-0"
            aria-label={name ? `${label}: ${name}` : label}
            aria-current={current ? "page" : undefined}
            title={name ?? label}
            disabled={!name}
            onClick={() => {
              setOpen(false);
              onNavigate();
            }}
          >
            <Icon name={kind} />
            <span className="truncate">{name ?? label}</span>
          </Button>
          <PopoverTrigger asChild>
            <Button
              variant="plain"
              className="absolute inset-y-0.5 end-0.5 grid aspect-square place-items-center rounded-sm hover:enabled:bg-studio-surface aria-expanded:bg-studio-accent-surface aria-expanded:text-studio-accent [&>svg]:w-3"
              aria-label={`Switch ${kind}`}
              disabled={!children}
              onKeyDown={(event) => {
                if (
                  kind === "frame" ||
                  (event.key !== "ArrowDown" && event.key !== "ArrowUp")
                )
                  return;
                event.preventDefault();
                focusEnd.current = event.key === "ArrowUp";
                setOpen(true);
              }}
            >
              <Icon name="chevron" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={5}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              if (kind === "frame") return;
              const buttons = [
                ...(options.current?.querySelectorAll<HTMLButtonElement>(
                  "button",
                ) ?? []),
              ];
              (focusEnd.current
                ? buttons.at(-1)
                : (buttons.find(
                    (button) => button.getAttribute("aria-current") === "true",
                  ) ?? buttons[0])
              )?.focus();
              focusEnd.current = false;
            }}
            aria-label={`Switch ${kind}`}
            className="max-h-[min(50vh,360px)] w-60 max-[660px]:w-[calc(100vw-24px)]"
          >
            <ul
              className={navigationListClass}
              ref={options}
              data-keyboard-list
              onFocusCapture={(event) => {
                if (
                  kind === "frame" ||
                  !(event.target instanceof HTMLButtonElement)
                )
                  return;
                for (const button of event.currentTarget.querySelectorAll(
                  "button",
                )) {
                  button.tabIndex = button === event.target ? 0 : -1;
                }
              }}
              onKeyDown={(event) => {
                if (
                  kind === "frame" ||
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey
                )
                  return;
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown")
                  return;
                if (!(event.target instanceof HTMLButtonElement)) return;
                rowNeighbor(event.target, "button", event.key)?.focus();
                event.preventDefault();
              }}
              onClick={(event) => {
                if ((event.target as Element).closest("button")) setOpen(false);
              }}
            >
              {children}
            </ul>
          </PopoverContent>
        </div>
      </PopoverAnchor>
    </Popover>
  );
}

const navigationListClass = "m-0 list-none space-y-0.5 p-0";
const navigationButtonClass =
  "flex min-h-7 w-full items-center gap-2 rounded-md border border-solid border-transparent bg-transparent px-[7px] py-1 text-left hover:bg-studio-surface aria-[current=true]:bg-studio-accent-surface aria-[current=true]:text-[#eee6ff] aria-pressed:bg-studio-accent-surface aria-pressed:text-[#eee6ff] [&>span]:truncate [&>svg]:shrink-0 [&>svg]:text-studio-muted aria-[current=true]:[&>svg]:text-studio-accent aria-pressed:[&>svg]:text-studio-accent";
const overviewButtonClass =
  "flex w-full items-start gap-3 rounded-lg border border-solid border-studio-border bg-studio-surface p-3.5 text-left hover:border-studio-accent [&_small]:mt-[5px] [&_small]:block [&_small]:text-studio-muted [&_strong]:wrap-anywhere [&>svg]:shrink-0 [&>svg]:text-studio-accent";
const toolbarButtonClass =
  "grid h-[29px] min-w-[30px] place-items-center rounded-sm hover:enabled:bg-studio-border";

function ZoomMenu({
  scale,
  disabled,
  onZoom,
  onFit,
  fitLabel,
}: {
  scale: number;
  disabled: boolean;
  onZoom: (scale: number) => void;
  onFit: () => void;
  fitLabel: string;
}) {
  const percent = Number((scale * 100).toFixed(1));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="plain"
          className="flex h-[29px] min-w-14 items-center justify-center gap-[3px] rounded-sm px-1.5 text-[12px] tabular-nums hover:enabled:bg-studio-border aria-expanded:bg-studio-border [&>svg]:w-3"
          aria-label={`Zoom level ${percent}%`}
          disabled={disabled}
        >
          {percent}% <Icon name="chevron" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={11}
        aria-label="Zoom options"
        className="max-h-[min(50vh,300px)] min-w-[124px]"
      >
        <ul className={navigationListClass}>
          {[25, 50, 75, 100, 150, 200, 400].map((zoom) => (
            <li key={zoom}>
              <PopoverClose asChild>
                <Button
                  variant="plain"
                  className={navigationButtonClass}
                  aria-pressed={percent === zoom}
                  onClick={() => onZoom(zoom / 100)}
                >
                  {zoom}%
                </Button>
              </PopoverClose>
            </li>
          ))}
          <li>
            <PopoverClose asChild>
              <Button
                variant="plain"
                className={navigationButtonClass}
                onClick={onFit}
              >
                {fitLabel}
              </Button>
            </PopoverClose>
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function readLocation() {
  const query = new URLSearchParams(location.search);
  const view = query.get("view");
  return {
    destination:
      view === "home" || view === "project" || view === "frame" ? view : "page",
    selectors: query.getAll("frame"),
    legacy: !query.has("view"),
  } satisfies {
    destination: Destination;
    selectors: string[];
    legacy: boolean;
  };
}

function useFrameState(
  ref: RefObject<HTMLIFrameElement | null>,
  enabled: boolean,
  onState: (state: RenderState) => void,
) {
  const callback = useRef(onState);
  useEffect(() => {
    callback.current = onState;
  }, [onState]);
  useEffect(() => {
    if (!enabled) return;
    const start = performance.now();
    const interval = window.setInterval(() => {
      try {
        const state = ref.current?.contentWindow?.designkitRender;
        if (state && state.status !== "loading") {
          callback.current(state);
          window.clearInterval(interval);
          return;
        }
        if (performance.now() - start > 20_000) {
          callback.current({
            status: "error",
            error: "The render did not become ready within 20 seconds.",
          });
          window.clearInterval(interval);
        }
      } catch {
        callback.current({
          status: "error",
          error: "The render document could not be read.",
        });
        window.clearInterval(interval);
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [enabled, ref]);
}

const noPageLinks: PageLink[] = [];

function boundsOf({ frame, x, y }: Placement, nested?: NestedInfo): Bounds {
  if (!nested) return { x, y, width: frame.width, height: frame.height };
  return {
    x: x + nested.x,
    y: y + nested.y,
    width: nested.width,
    height: nested.height,
  };
}

function combinedBounds(bounds: Bounds[]): Bounds {
  const x = Math.min(...bounds.map((item) => item.x));
  const y = Math.min(...bounds.map((item) => item.y));
  return {
    x,
    y,
    width: Math.max(...bounds.map((item) => item.x + item.width)) - x,
    height: Math.max(...bounds.map((item) => item.y + item.height)) - y,
  };
}

function scaleInRange(value: number) {
  return Math.min(8, Math.max(0.002, value));
}

function zoomAt(previous: View, factor: number, point: Point): View {
  const scale = scaleInRange(previous.scale * factor);
  const ratio = scale / previous.scale;
  return {
    scale,
    x: point.x - (point.x - previous.x) * ratio,
    y: point.y - (point.y - previous.y) * ratio,
  };
}

function scaledDimensions(width: number, height: number) {
  return `${Number(width.toFixed(2))} × ${Number(height.toFixed(2))}`;
}

function Preview({
  page,
  placement,
  active,
  selected,
  selectedNested,
  onSelect,
  focused,
  grouped,
  state,
  onState,
  variant,
  cropNested = focused,
}: {
  variant?: string;
  cropNested?: boolean;
  page: PageInfo;
  placement: Placement;
  active: boolean;
  selected: boolean;
  selectedNested: NestedInfo[];
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  focused: boolean;
  grouped?: boolean;
  state?: RenderState;
  onState: (state: RenderState) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const { frame, x, y } = placement;
  const selector = `${page.projectId}/${page.id}/${frame.id}`;
  useFrameState(ref, loaded || active, onState);
  const path = `/render/${selector}${variant ? `@${variant}` : ""}`;
  const crop = cropNested && selectedNested[0];
  const clipPath = crop
    ? `inset(${crop.y}px ${frame.width - crop.x - crop.width}px ${frame.height - crop.y - crop.height}px ${crop.x}px)`
    : undefined;
  return (
    <div
      className="absolute bg-studio-surface outline-solid outline-studio-border [outline-width:var(--artboard-outline)] group-data-focused/canvas:outline-none data-active:outline-studio-accent"
      style={{
        left: x,
        top: y,
        width: frame.width,
        height: frame.height,
        clipPath,
      }}
      data-artboard={frame.id}
      data-artboard-variant={variant}
      data-grouped={grouped || undefined}
      data-active={active || undefined}
    >
      {!focused && (
        <Button
          variant="plain"
          data-artboard-label
          tabIndex={-1}
          className="studio-artboard-label-scale absolute bottom-full truncate pb-2 text-left text-[11px] text-studio-muted hover:text-studio-accent aria-pressed:text-studio-accent"
          aria-pressed={selected}
          onClick={onSelect}
        >
          {frame.name} · {scaledDimensions(frame.width, frame.height)}
          {frame.timeline && (
            <span className="ms-2">
              ▶ {(frame.timeline.duration / 1000).toFixed(1)} s
            </span>
          )}
          {frame.variants && (
            <span className="dk-variant-count ms-2">
              {frame.variants.length}{" "}
              {frame.variants.length === 1 ? "variant" : "variants"}
            </span>
          )}
        </Button>
      )}
      <iframe
        ref={ref}
        className="studio-transparency-grid pointer-events-none block border-0 scheme-light"
        title={frame.name}
        src={path}
        loading={active ? "eager" : "lazy"}
        onLoad={() => setLoaded(true)}
        tabIndex={-1}
        width={frame.width}
        height={frame.height}
      />
      {!cropNested &&
        selectedNested.map((nested) => (
          <div
            key={nested.id}
            className="pointer-events-none absolute outline-solid outline-studio-accent [outline-width:var(--artboard-outline)]"
            style={{
              left: nested.x,
              top: nested.y,
              width: nested.width,
              height: nested.height,
            }}
          />
        ))}
      {state?.status === "error" && (
        <div
          className="pointer-events-none absolute inset-0 grid place-items-center bg-studio-error-surface text-studio-error [&>svg]:h-auto [&>svg]:w-[10%]"
          aria-hidden="true"
        >
          <Icon name="warning" />
        </div>
      )}
    </div>
  );
}

type ExportScope =
  | { all: true }
  | { project: string }
  | { page: string }
  | { selector: string }
  | { selectors: string[] };
type ExportRequest = ExportScope & {
  format?: ExportPreset["format"];
  scale?: number;
};
type StudioExport = {
  files: ExportReport["files"];
  plan?: ExportReport["plan"];
  errors: string[];
};

async function requestExport(
  options: ExportRequest,
  dryRun = false,
): Promise<StudioExport> {
  try {
    const response = await fetch("/api/export", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-designkit-token":
          document.querySelector<HTMLMetaElement>(
            'meta[name="designkit-token"]',
          )?.content ?? "",
      },
      body: JSON.stringify(
        dryRun ? { ...options, dryRun: true } : { ...options, reveal: true },
      ),
    });
    const data = (await response.json()) as Partial<ExportReport> & {
      revealError?: string;
    };
    const errors = data.errors?.map((item) => item.message) ?? [];
    if (!response.ok && !errors.length)
      errors.push(`Export failed (HTTP ${response.status}).`);
    if (data.revealError) errors.push(data.revealError);
    return {
      files: data.files ?? [],
      plan: data.plan,
      errors: [...errors, ...(data.warnings ?? [])],
    };
  } catch (error) {
    return {
      files: [],
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

const inspectorIconClass =
  "grid size-[26px] shrink-0 place-items-center rounded-[5px] border border-solid border-studio-border bg-studio-surface p-0 text-studio-muted hover:border-studio-accent hover:text-studio-accent";

function CopyButton({
  text,
  label,
  hint,
  exportAction = false,
}: {
  text: string;
  label: string;
  hint: string;
  exportAction?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; message: string }>();
  const message = feedback?.text === text ? feedback.message : undefined;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ text, message: "Copied" });
    } catch {
      setFeedback({ text, message: "Could not copy" });
    }
    setOpen(true);
  }

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <Button
          variant={exportAction ? "default" : "plain"}
          className={
            exportAction ? "min-h-8 rounded-l-none px-0" : inspectorIconClass
          }
          aria-label={label}
          onClick={copy}
        >
          <Icon name="copy" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" align="end">
        {message ?? hint}
      </TooltipContent>
      <span className="sr-only" role="status">
        {message}
      </span>
    </Tooltip>
  );
}

const panelClass =
  "min-h-0 min-w-0 overflow-auto overscroll-contain bg-studio-panel";
const panelTitleClass = "m-0 pb-[7px] text-[12px] font-[670]";
const inspectorSectionClass =
  "border-0 border-b border-solid border-studio-border p-[13px]";
const inspectorTitleClass = "m-0 wrap-anywhere text-[12px] font-[620]";
const inspectorPropertyClass = "grid gap-[5px]";
const selectorClass = "flex items-center justify-between gap-[5px]";
const diagnosticTextClass =
  "wrap-anywhere text-[12px] leading-[1.45] whitespace-pre-wrap text-studio-error";

function editorUrl(declaration: {
  file: string;
  line: number;
  column: number;
}) {
  const parts = `${workspaceRoot}/${declaration.file}`
    .replace(/^\//, "")
    .split("/");
  const path = parts
    .map((part, index) =>
      index === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part),
    )
    .join("/");
  return `vscode://file/${path}:${declaration.line}:${declaration.column}`;
}

function Inspector({
  selectors,
  selectionReady,
  frame,
  nested,
  state,
  onOpenFrame,
  relationships,
  exporting,
  previewExport,
}: {
  selectors: string[];
  selectionReady: boolean;
  frame: RootInfo;
  nested?: NestedInfo;
  state?: RenderState;
  onOpenFrame?: () => void;
  relationships?: ReactNode;
  exporting: boolean;
  previewExport: (
    options: ExportRequest,
    onComplete: (result: StudioExport) => void,
  ) => void;
}) {
  const [format, setFormat] = useState<ExportPreset["format"] | "">("");
  const [scale, setScale] = useState("1");
  const [editorError, setEditorError] = useState<string>();
  const [result, setResult] = useState<StudioExport>();
  const [freshness, setFreshness] = useState<ExportStatus[] | null>();
  const selected = nested ?? frame;
  const declaration = selected.declaration;
  const sourceLocation =
    declaration &&
    `${declaration.file}:${declaration.line}:${declaration.column}`;
  const selector = selectors[0];
  const multiple = selectors.length > 1;
  const selectionKey = selectors.join(",");
  const error = state?.error ?? nested?.exportError;
  const canExport = (multiple || selectionReady) && !exporting;

  useEffect(() => {
    if (!selectionReady || exporting) return;
    const request = new AbortController();
    void fetch("/api/export-status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-designkit-token":
          document.querySelector<HTMLMetaElement>(
            'meta[name="designkit-token"]',
          )?.content ?? "",
      },
      body: JSON.stringify({ selectors: selectionKey.split(",") }),
      signal: request.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not check export freshness");
        const data: { exports: ExportStatus[] } = await response.json();
        if (!request.signal.aborted) setFreshness(data.exports);
      })
      .catch(() => {
        if (!request.signal.aborted) setFreshness(null);
      });
    return () => request.abort();
  }, [selectionKey, selectionReady, exporting]);

  async function openEditor(event: MouseEvent<HTMLAnchorElement>) {
    if (!desktop || !declaration) return;
    event.preventDefault();
    setEditorError(undefined);
    try {
      const response = await fetch("/api/editor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-designkit-token":
            document.querySelector<HTMLMetaElement>(
              'meta[name="designkit-token"]',
            )?.content ?? "",
        },
        body: JSON.stringify(declaration),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(
          result.errors?.[0]?.message ??
            "Could not open the source in VS Code.",
        );
      }
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : String(error));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canExport) return;
    previewExport({ selectors, ...settings }, setResult);
  }

  const settings = format ? { format, scale: Number(scale) } : {};
  const command = `npx designkit export ${selectors.map((item) => `--frame ${item}`).join(" ")}${format ? ` --format ${format} --scale ${scale}` : ""}`;
  const outputs = new Map<
    string,
    {
      freshness?: ExportStatus["status"];
      result?: ExportReport["files"][number]["status"];
    }
  >(freshness?.map(({ path, status }) => [path, { freshness: status }]));
  for (const { path, status } of result?.files ?? []) {
    outputs.set(path, {
      freshness: outputs.get(path)?.freshness,
      result: status,
    });
  }

  return (
    <aside className={panelClass + " dk-inspector"} aria-label="Inspector">
      {multiple ? (
        <section className={inspectorSectionClass}>
          <h2 className={panelTitleClass}>
            {selectors.length} frames selected
          </h2>
          {!selectionReady && (
            <p className="text-studio-muted">
              Some selected frames are loading or unavailable.
            </p>
          )}
        </section>
      ) : (
        <section className={inspectorSectionClass}>
          <div className="flex min-h-[26px] items-center gap-2">
            <h2 className="m-0 min-w-0 wrap-anywhere text-[13px] font-[670]">
              {selected.name}
            </h2>
            {onOpenFrame && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="plain"
                    className={inspectorIconClass}
                    aria-label="Open frame"
                    onClick={onOpenFrame}
                  >
                    <Icon name="openFrame" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">Open frame</TooltipContent>
              </Tooltip>
            )}
          </div>
          <dl className="mt-3 mb-0 grid gap-3 text-[11px] [&_code]:font-studio-mono [&_dd]:m-0 [&_dd]:wrap-anywhere [&_dd]:tabular-nums [&_dt]:text-studio-muted">
            <div className={inspectorPropertyClass}>
              <dt>Dimensions</dt>
              <dd className="grid grid-cols-2 gap-[5px] [&>span]:rounded-sm [&>span]:bg-studio-surface [&>span]:px-[7px] [&>span]:py-1.5 [&_abbr]:no-underline">
                <span>
                  <abbr title="Width">W</abbr> {selected.width}
                </span>
                <span>
                  <abbr title="Height">H</abbr> {selected.height}
                </span>
              </dd>
            </div>
            <div className={inspectorPropertyClass}>
              <dt>Selector</dt>
              <dd className={selectorClass}>
                <code>{selector}</code>
                <CopyButton
                  text={selector}
                  label="Copy frame selector"
                  hint="Copy the frame selector"
                />
              </dd>
            </div>
            {declaration && sourceLocation && (
              <div className={inspectorPropertyClass}>
                <dt>Source</dt>
                <dd className={selectorClass}>
                  <code className="min-w-0">{sourceLocation}</code>
                  <div className="flex shrink-0 items-center gap-1">
                    <CopyButton
                      text={sourceLocation}
                      label="Copy source location"
                      hint="Copy the project-relative source location"
                    />
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <a
                          className={
                            inspectorIconClass +
                            " no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent"
                          }
                          href={editorUrl(declaration)}
                          onClick={openEditor}
                          aria-label="Open in editor"
                        >
                          <Icon name="editor" />
                        </a>
                      </TooltipTrigger>
                      <TooltipContent side="top" align="end">
                        Open in editor
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </dd>
              </div>
            )}
            <div className={inspectorPropertyClass}>
              <dt>Presets</dt>
              <dd>
                {selected.exports?.length
                  ? selected.exports
                      .map(
                        (preset) =>
                          `${preset.format.toUpperCase()} ${preset.scale}×${preset.at === undefined ? "" : ` at ${preset.at}${typeof preset.at === "number" ? " ms" : ""}`}${preset.strip ? ` strip of ${preset.strip}` : ""}`,
                      )
                      .join(", ")
                  : "Project default"}
              </dd>
            </div>
          </dl>
          {editorError && (
            <p className={diagnosticTextClass} role="alert">
              {editorError}
            </p>
          )}
          {error && (
            <p className={diagnosticTextClass} role="alert">
              {error}
            </p>
          )}
          {state?.status !== "ready" && !error && (
            <p className="text-studio-muted">Loading frame…</p>
          )}
        </section>
      )}
      {relationships}
      <form id="dk-export" className={inspectorSectionClass} onSubmit={submit}>
        <h3 className={inspectorTitleClass}>Export</h3>
        <div className="my-3 grid grid-cols-[1.1fr_1fr] gap-2 text-[11px] text-studio-muted max-[660px]:grid-cols-2 [&>label]:grid [&>label]:gap-[5px]">
          <label>
            Format
            <NativeSelect
              value={format}
              onChange={(event) => {
                const { value } = event.target;
                const parsed = exportFormatSchema.safeParse(value);
                setFormat(parsed.success ? parsed.data : "");
                if (isVideo(value)) setScale("1");
              }}
            >
              <option value="">Presets</option>
              <option value="png">PNG</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
              <option value="webm">WebM video</option>
              <option value="mp4">MP4 video</option>
            </NativeSelect>
          </label>
          <label>
            Scale
            <NativeSelect
              disabled={!format}
              value={scale}
              onChange={(event) => setScale(event.target.value)}
            >
              <option value="1">1×</option>
              <option value="2">2×</option>
              <option value="3">3×</option>
              <option value="4">4×</option>
            </NativeSelect>
          </label>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_32px] gap-0.5">
          <Button
            type="submit"
            className="min-h-8 rounded-r-none"
            disabled={!canExport}
          >
            <Icon name="export" />
            {exporting ? "Exporting…" : "Export selected"}
          </Button>
          <CopyButton
            text={command}
            label="Copy CLI command"
            hint="Copy the CLI command for this export"
            exportAction
          />
        </div>
        <div role="status">
          {[...outputs].map(([path, { freshness, result }]) => (
            <div
              key={path}
              className="mt-2.5 grid min-w-0 gap-[3px] text-[11px] text-studio-muted"
            >
              <code
                className="truncate font-studio-mono text-studio-accent"
                title={path}
              >
                {path}
              </code>
              {result && (
                <span>
                  {result === "cached"
                    ? "Reused existing export"
                    : "Rendered new export"}
                </span>
              )}
              {freshness === "stale" ? (
                <span className="text-studio-stale">
                  Render inputs changed since export
                </span>
              ) : (
                !result &&
                freshness && (
                  <span>
                    {freshness === "unchanged"
                      ? "Render inputs unchanged since export"
                      : "Export freshness unknown"}
                  </span>
                )
              )}
            </div>
          ))}
          {result?.errors.map((message, i) => (
            <p className={diagnosticTextClass} key={i}>
              {message}
            </p>
          ))}
          {freshness === null && (
            <p className="text-studio-muted">Export freshness unavailable.</p>
          )}
          {freshness?.length === 0 && !outputs.size && (
            <p className="text-studio-muted">No exports yet.</p>
          )}
        </div>
      </form>
    </aside>
  );
}

function Studio() {
  const registry = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [exportPreview, setExportPreview] = useState<{
    result?: StudioExport;
    confirm: () => void;
  }>();
  const [headerResult, setHeaderResult] = useState<{
    label: string;
    result: StudioExport;
  }>();
  const [report, setReport] = useState<RenderState>();
  const [renders, setRenders] = useState<Record<string, RenderState>>({});
  const [route, setRoute] = useState(readLocation);
  const [temporary] = useState(readTemporaryView);
  const restoredCamera = useRef(temporary?.camera);
  const pendingDraft = useRef(temporary?.draft);
  const [recoveredDraft, setRecoveredDraft] = useState<FeedbackDraft>();
  const [comparison, setComparison] = useState<[string, string]>();
  const comparisonCenter = useRef<Point>({ x: 0, y: 0 });
  const historyFocus = useRef(false);
  const { destination, selectors } = route;
  const selector = selectors.at(-1) ?? "";
  const home = destination === "home";
  const projectView = destination === "project";
  const overview = home || projectView;
  const focused = destination === "frame";
  const animation = useRef<number>(0);
  const viewTarget = useRef<View>(undefined);
  const [focusRequest, setFocusRequest] = useState<{
    bounds: Bounds;
  }>();
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setDragging] = useState(false);
  const [frameCursor, setFrameCursor] = useState<string>();
  const [collapsedFrames, setCollapsedFrames] = useState<Set<string>>(
    new Set(),
  );
  const [pinCursor, setPinCursor] = useState<string>();
  const [threadHighlight, setThreadHighlight] = useState<string>();
  const [framesOpen, setFramesOpen] = useState(true);
  const [gridPages, setGridPages] = useState(() => {
    try {
      const stored: unknown = JSON.parse(
        sessionStorage.getItem(gridPagesKey) ?? "[]",
      );
      if (Array.isArray(stored))
        return new Set(
          stored.filter((page): page is string => typeof page === "string"),
        );
    } catch {
      // Studio can still keep the choice until the next reload.
    }
    return new Set<string>();
  });
  const [threadsOpen, setThreadsOpen] = useState(true);
  const [placingThread, setPlacingThread] = useState(false);
  const [threadDraft, setThreadDraft] = useState<ThreadAnchor>();
  const [selectedThread, setSelectedThread] = useState<DesignThread>();
  const [expandedThreads, setExpandedThreads] = useState({
    open: true,
    resolved: false,
    unattached: true,
  });
  const [movingThread, setMovingThread] = useState(false);
  const threadId = selectedThread?.id;
  const lastFit = useRef<string | undefined>(undefined);
  const pendingPagePin =
    useRef<Extract<ThreadAnchor, { kind: "page" }>>(undefined);
  const registryErrorPanel = useRef<HTMLDivElement>(null);
  const drag = useRef<
    (Point & { view: View; frame?: string; moved: boolean }) | null
  >(null);
  const pageClick = useRef<{ first?: string; pending?: string | null }>(null);
  const projects = report?.registry?.projects ?? [];
  const [projectId, pageId] = selector.split("/");
  const project = projects.find((item) => item.id === projectId) ?? projects[0];
  const pages = project?.pages ?? [];
  const page = pages.find((item) => item.id === pageId) ?? pages[0];
  const pageKey = page && `${page.projectId}/${page.id}`;
  const linksByPage = useMemo(() => projectPageLinks(project), [project]);
  const pageLinks = linksByPage.get(page?.id ?? "") ?? noPageLinks;
  const flow = useMemo(
    () =>
      page &&
      (page.relationships?.length || page.groups?.length || pageLinks.length)
        ? layoutFlowPage(
            page.frames,
            page.relationships ?? [],
            page.groups,
            pageLinks,
          )
        : undefined,
    [page, pageLinks],
  );
  const grid = useMemo(() => gridPlacements(page?.frames ?? []), [page]);
  const layout: PageLayout =
    flow && pageKey && !gridPages.has(pageKey) ? "flow" : "grid";
  const positions = layout === "flow" && flow ? flow.positions : grid;
  const connectors =
    !focused && layout === "flow" ? flow?.connectors : undefined;
  const canvasGroups = !focused && layout === "flow" ? flow?.groups : undefined;
  const canvasPageLinks =
    !focused && layout === "flow" ? flow?.pageLinks : undefined;
  const groupedFrameIds = useMemo(
    () => new Set(canvasGroups?.flatMap(({ group }) => group.frames)),
    [canvasGroups],
  );
  const showLayoutControl = !overview && !focused && Boolean(flow);
  const pageBounds = useMemo(
    () =>
      positions.length
        ? combinedBounds([
            ...positions.map((position) => boundsOf(position)),
            ...(canvasGroups ?? []),
            ...(canvasPageLinks?.map(({ bounds }) => bounds) ?? []),
            ...(connectors?.flatMap(({ points }) =>
              points.map(({ x, y }) => ({
                x: x - 12,
                y: y - 12,
                width: 24,
                height: 24,
              })),
            ) ?? []),
          ])
        : undefined,
    [positions, connectors, canvasGroups, canvasPageLinks],
  );
  const flowFitKey = useMemo(
    () =>
      JSON.stringify([
        connectors,
        canvasGroups,
        canvasPageLinks?.map(({ bounds }) => bounds),
      ]),
    [connectors, canvasGroups, canvasPageLinks],
  );
  const pageSelection = [...new Set(selectors)].filter((key) => {
    if (
      !frameSelectorSchema.safeParse(key).success ||
      !key.startsWith(`${pageKey}/`)
    )
      return false;
    const { frame: root, variant } = splitFrameSelector(key);
    return positions.some(
      ({ frame }) => frame.id === root && (focused || variant === undefined),
    );
  });
  if (route.legacy && !pageSelection.length && positions.length)
    pageSelection.push(`${pageKey}/${positions[0].frame.id}`);
  const frameKey = pageSelection.at(-1);
  const {
    frame: requestedRoot,
    variant,
    nested: nestedId,
  } = splitFrameSelector(frameKey ?? "");
  const active = positions.find(({ frame }) => frame.id === requestedRoot);
  const activeGroup = page?.groups?.find(({ frames }) =>
    frames.includes(requestedRoot),
  );
  const activeKey = active && `${pageKey}/${active.frame.id}`;
  const graphVariant =
    variant ?? (focused && nestedId ? active?.frame.activeVariant : undefined);
  const previewKey =
    activeKey && graphVariant ? `${activeKey}@${graphVariant}` : activeKey;
  const activeState = previewKey ? renders[previewKey] : undefined;
  const variantInfo = active?.frame.variants?.find(({ id }) => id === variant);
  const graph = useMemo(
    () =>
      active?.frame.variants
        ? historyLayout(active.frame, active.frame.variants)
        : [],
    [active?.frame],
  );
  const historyView = focused && graph.length > 0;
  const selectedCard = graph.find(({ id }) => id === graphVariant);
  const defaultCard =
    selectedCard ?? graph.find(({ id }) => id === active?.frame.activeVariant);
  const compareCards =
    historyView && comparison
      ? comparison
          .map((id) => graph.find((card) => card.id === id))
          .filter((item) => item !== undefined)
      : [];
  const comparing = compareCards.length === 2;
  const playable =
    !overview && active && activeKey && !comparing
      ? historyView
        ? defaultCard && `${activeKey}@${defaultCard.id}`
        : focused || pageSelection.length === 1
          ? activeKey
          : undefined
      : undefined;
  const [playing, setPlaying] = useState(savedPlayer);
  const changePlayer = (selector: string | undefined) => {
    savePlayer(selector);
    setPlaying(selector);
    if (!selector) canvas.current?.focus({ preventScroll: true });
  };
  const graphBounds = historyView
    ? comparing && active
      ? {
          x: -active.frame.width / 2,
          y: -active.frame.height / 2,
          width: active.frame.width,
          height: active.frame.height,
        }
      : combinedBounds(graph)
    : undefined;
  const selectedPlacement =
    active && selectedCard
      ? { frame: active.frame, x: selectedCard.x, y: selectedCard.y }
      : active;
  const showFrames = !focused || Boolean(activeState?.nested?.length);
  const selectedNested = activeState?.nested?.find(({ id }) => id === nestedId);
  const selectedKeys = focused ? (frameKey ? [frameKey] : []) : pageSelection;
  const selectionReady = selectedKeys.every((key) => {
    const { project, page, frame, variant, nested } = splitFrameSelector(key);
    const base = `${project}/${page}/${frame}`;
    const state =
      renders[variant ? `${base}@${variant}` : base] ??
      (focused && key === frameKey ? activeState : undefined);
    return (
      state?.status === "ready" &&
      (!nested ||
        state.nested?.some(
          ({ id, exportError }) => id === nested && !exportError,
        ))
    );
  });
  const context = frameKey ?? pageKey ?? project?.id ?? "";
  const fitLabel = historyView
    ? comparing
      ? "Fit comparison"
      : "Fit variants"
    : selectedKeys.length > 1
      ? "Fit selected frames"
      : active
        ? "Fit selected frame"
        : "Fit page";
  const visiblePositions = focused ? (active ? [active] : []) : positions;
  const threadStore = useStudioThreads(!overview);
  const knownPages = new Set(
    projects.flatMap(({ pages }) =>
      pages.map(({ projectId, id }) => `${projectId}/${id}`),
    ),
  );
  const pageThreads = !pageKey
    ? []
    : (threadStore.threads ?? []).filter(({ anchor }) => {
        const target = anchor.selector.split("/").slice(0, 2).join("/");
        return (
          target === pageKey ||
          (report?.status === "ready" &&
            !report.registry?.errors.length &&
            !knownPages.has(target))
        );
      });
  const threadNumbers = new Map(
    pageThreads.map(({ id }, index) => [id, index + 1]),
  );
  const viewThreads = focused
    ? pageThreads.filter(({ anchor }) => {
        if (anchor.kind !== "frame" || !activeKey) return false;
        const { project, page, frame } = splitFrameSelector(anchor.selector);
        if (`${project}/${page}/${frame}` !== activeKey) return false;
        return (
          !nestedId ||
          anchor.selector === frameKey ||
          Boolean(describeThread(anchor).point) ||
          describeThread(anchor).unattached === true
        );
      })
    : pageThreads;
  useFrameState(registry, true, setReport);

  function describeThread(anchor: ThreadAnchor, includeNearby = false) {
    if (anchor.selector.split("/").slice(0, 2).join("/") !== pageKey)
      return {
        label: anchor.selector,
        warning: "The original page is unavailable.",
      };
    if (anchor.kind === "page") {
      const anchorLayout = anchor.layout ?? "grid";
      const nearby = includeNearby
        ? (anchorLayout === "flow" ? (flow?.positions ?? []) : grid)
            .map(({ x, y, frame }) => ({
              name: frame.name,
              distance: Math.hypot(
                Math.max(x - anchor.x, 0, anchor.x - x - frame.width),
                Math.max(y - anchor.y, 0, anchor.y - y - frame.height),
              ),
            }))
            .sort((a, b) => a.distance - b.distance)
            .slice(0, 3)
            .map(({ name }) => name)
            .join(", ")
        : undefined;
      return {
        label: "Page canvas",
        source: page?.source,
        nearby,
        point: !focused && anchorLayout === layout ? anchor : undefined,
        warning:
          anchor.layout === "flow" && !flow
            ? "Flow layout is unavailable. Move this pin to reattach the conversation."
            : undefined,
        unattached: anchor.layout === "flow" && !flow,
      };
    }
    const {
      frame: root,
      variant: pinnedVariant,
      nested: nestedId,
    } = splitFrameSelector(anchor.selector);
    const placement = positions.find(({ frame }) => frame.id === root);
    if (!placement)
      return {
        label: anchor.selector,
        warning: "Frame is unavailable.",
        unattached: Boolean(pinnedVariant),
      };
    const { frame: board } = placement;
    const pinned = board.variants?.find(({ id }) => id === pinnedVariant);
    if (pinnedVariant && !pinned)
      return {
        label: anchor.selector,
        warning:
          "The pinned variant was removed. Choose an available variant and place a new pin to reattach this conversation.",
        unattached: true,
      };
    const anchorVariant = pinnedVariant ?? board.activeVariant;
    const base = `${pageKey}/${root}`;
    const exactKey = anchorVariant ? `${base}@${anchorVariant}` : base;
    const render =
      renders[exactKey] ??
      (anchorVariant === board.activeVariant ? renders[base] : undefined);
    const location = (declaration: RootInfo["declaration"]) =>
      declaration
        ? `${declaration.file}:${declaration.line}:${declaration.column}`
        : page?.source;
    const variantName = pinned ? ` · ${pinned.name}` : "";
    const nested =
      nestedId && render?.nested?.find(({ id }) => id === nestedId);
    if (nestedId && (!nested || nested.exportError))
      return {
        label: `${nestedId}${variantName}`,
        source: location(pinned?.declaration ?? board.declaration),
        warning:
          render?.status === "ready"
            ? "Nested frame is unavailable."
            : historyView || board.activeVariant === anchorVariant
              ? "Waiting for the frame preview."
              : undefined,
        unattached: Boolean(pinnedVariant && render?.status === "ready"),
      };
    const frame = nested || board;
    const card =
      historyView && placement === active
        ? graph.find(({ id }) => id === anchorVariant)
        : undefined;
    const pinPlacement = card
      ? { frame: board, x: card.x, y: card.y }
      : placement;
    const bounds = boundsOf(pinPlacement, nested || undefined);
    const point = { x: bounds.x + anchor.x, y: bounds.y + anchor.y };
    const visible = focused
      ? placement === active &&
        (historyView
          ? Boolean(card) && !comparing
          : !selectedNested ||
            (point.x >= placement.x + selectedNested.x &&
              point.y >= placement.y + selectedNested.y &&
              point.x <=
                placement.x + selectedNested.x + selectedNested.width &&
              point.y <=
                placement.y + selectedNested.y + selectedNested.height))
      : board.activeVariant === anchorVariant;
    const inside = anchor.x <= bounds.width && anchor.y <= bounds.height;
    const resized =
      Math.abs(anchor.width - bounds.width) > 0.01 ||
      Math.abs(anchor.height - bounds.height) > 0.01;
    return {
      label: frame.name + variantName,
      source: location(
        (nested || undefined)?.declaration ??
          pinned?.declaration ??
          frame.declaration,
      ),
      warning: resized
        ? "Frame size changed since the pin was placed."
        : undefined,
      point: inside && visible ? point : undefined,
    };
  }

  const registryReady =
    report?.status === "ready" && !report.registry?.errors.length;
  const missingDestination =
    registryReady &&
    selectors.some((key) => {
      const {
        project: projectId,
        page: pageId,
        frame: frameId,
        variant,
        nested,
      } = splitFrameSelector(key);
      const target = projects.find(({ id }) => id === projectId);
      if (!target) return true;
      if (destination === "project") return false;
      const page = target.pages.find(({ id }) => id === pageId);
      if (!page) return true;
      if (!frameId) return destination === "frame";
      const frame = page.frames.find(({ id }) => id === frameId);
      return (
        !frame ||
        Boolean(variant && !frame.variants?.some(({ id }) => id === variant)) ||
        Boolean(
          nested &&
          focused &&
          activeState?.status === "ready" &&
          !selectedNested,
        )
      );
    });

  useEffect(() => {
    if (!desktop || !missingDestination) return;
    pendingDraft.current = undefined;
    restoredCamera.current = undefined;
    navigate("home", "", true);
  }, [missingDestination]);

  useEffect(() => {
    const draft = pendingDraft.current;
    if (!draft || !registryReady || missingDestination) return;
    if (draft.threadId && !threadStore.threads) return;
    const thread = viewThreads.find(({ id }) => id === draft.threadId);
    const anchor = draft.anchor;
    const attachment = anchor && describeThread(anchor);
    if (anchor && attachment?.warning === "Waiting for the frame preview.")
      return;
    pendingDraft.current = undefined;
    if (anchor && attachment?.point) {
      setThreadDraft(anchor);
      setMovingThread(Boolean(draft.moving && thread));
    }
    if (thread) setSelectedThread(thread);
    if (thread || attachment?.point) setRecoveredDraft(draft);
  }, [
    registryReady,
    missingDestination,
    threadStore.threads,
    activeState,
    viewThreads,
  ]);

  useEffect(() => {
    if (!desktop || !registryReady || missingDestination) return;
    const save = () => {
      if (
        !pendingDraft.current &&
        document.querySelector("[data-canvas-world]")
      ) {
        saveTemporaryView(
          comparing ? undefined : (viewTarget.current ?? view),
          threadDraft,
          threadId,
          movingThread,
        );
      }
    };
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [
    registryReady,
    missingDestination,
    view,
    threadDraft,
    threadId,
    movingThread,
    comparing,
  ]);

  function clearThreadSelection() {
    pendingPagePin.current = undefined;
    cancelThreadPlacement();
    setSelectedThread(undefined);
    setRecoveredDraft(undefined);
  }

  function cancelThreadPlacement() {
    setPlacingThread(false);
    setThreadDraft(undefined);
    setMovingThread(false);
    setRecoveredDraft(undefined);
  }

  function toggleThreads() {
    clearThreadSelection();
    setThreadsOpen(!threadsOpen);
  }

  function threadGroup(thread: DesignThread): ThreadGroup {
    return describeThread(thread.anchor).unattached
      ? "unattached"
      : thread.status;
  }

  function toggleThreadSection(status: ThreadGroup) {
    if (
      expandedThreads[status] &&
      selectedThread &&
      threadGroup(selectedThread) === status
    )
      clearThreadSelection();
    setExpandedThreads({
      ...expandedThreads,
      [status]: !expandedThreads[status],
    });
  }

  function showSavedThread(thread: DesignThread) {
    cancelThreadPlacement();
    const group = threadGroup(thread);
    if (!expandedThreads[group] && thread.id === threadId) {
      setSelectedThread(undefined);
      return;
    }
    if (!expandedThreads[group])
      setExpandedThreads({ ...expandedThreads, [group]: true });
    setSelectedThread(thread);
  }

  function selectThread(thread?: DesignThread) {
    clearThreadSelection();
    if (!thread) return;
    const { anchor } = thread;
    const onPage = anchor.selector.split("/").slice(0, 2).join("/") === pageKey;
    if (onPage && anchor.kind === "frame") {
      const { frame: root, variant: pinnedVariant } = splitFrameSelector(
        anchor.selector,
      );
      const board = positions.find(({ frame }) => frame.id === root)?.frame;
      const visibleVariant = focused
        ? (variant ?? board?.activeVariant)
        : board?.activeVariant;
      if (
        pinnedVariant &&
        pinnedVariant !== visibleVariant &&
        !describeThread(anchor).unattached
      ) {
        navigate("frame", anchor.selector);
        setSelectedThread(thread);
        return;
      }
    }
    setSelectedThread(thread);
    if (!onPage) return;
    if (anchor.kind === "frame") {
      const bounds =
        focused && active
          ? boundsOf(selectedPlacement ?? active, selectedNested)
          : boundsForFrame(anchor.selector);
      if (bounds) setFocusRequest({ bounds });
    } else if (!focused && !describeThread(anchor).unattached) {
      const anchorLayout = anchor.layout ?? "grid";
      if (anchorLayout === layout) revealPagePin(anchor);
      else {
        pendingPagePin.current = anchor;
        changeLayout(anchorLayout);
      }
    }
  }

  function changeLayout(next: PageLayout) {
    if (!pageKey || next === layout) return;
    const updated = new Set(gridPages);
    if (next === "grid") updated.add(pageKey);
    else updated.delete(pageKey);
    setGridPages(updated);
    try {
      sessionStorage.setItem(gridPagesKey, JSON.stringify([...updated]));
    } catch {
      // Storage can be disabled independently of canvas controls.
    }
  }

  function revealPagePin(anchor: Point) {
    if (!canvas.current) return;
    const { left, right, top, bottom } = canvasArea(canvas.current);
    moveView({
      scale: view.scale,
      x: (left + right) / 2 - anchor.x * view.scale,
      y:
        top +
        (bottom - top) * (canvas.current.clientWidth <= 660 ? 0.24 : 0.5) -
        anchor.y * view.scale,
    });
  }

  const visiblePins =
    threadsOpen && !comparing
      ? viewThreads.flatMap((thread) => {
          const { point } = describeThread(thread.anchor);
          return expandedThreads[thread.status] && point
            ? [{ thread, point }]
            : [];
        })
      : [];
  const canvasWidth = canvas.current?.clientWidth ?? 0;
  const canvasHeight = canvas.current?.clientHeight ?? 0;
  const keyboardPins = visiblePins.filter(({ point }) => {
    const x = view.x + point.x * view.scale;
    const y = view.y + point.y * view.scale;
    return x >= 0 && x <= canvasWidth && y >= 0 && y <= canvasHeight;
  });
  const pinTab = keyboardPins.some(({ thread }) => thread.id === pinCursor)
    ? pinCursor
    : keyboardPins[0]?.thread.id;

  const popupAnchor = threadDraft ?? selectedThread?.anchor;
  const popupPoint = popupAnchor && describeThread(popupAnchor).point;
  const popupScreenPoint = popupPoint && {
    x: view.x + popupPoint.x * view.scale,
    y: view.y + popupPoint.y * view.scale,
  };

  function anchorAt(
    clientX: number,
    clientY: number,
  ): ThreadAnchor | undefined {
    if (!pageKey || !canvas.current) return;
    const canvasBox = canvas.current.getBoundingClientRect();
    if (
      clientX < canvasBox.left ||
      clientX >= canvasBox.right ||
      clientY < canvasBox.top ||
      clientY >= canvasBox.bottom
    )
      return;
    const point = {
      x: (clientX - canvasBox.left - view.x) / view.scale,
      y: (clientY - canvasBox.top - view.y) / view.scale,
    };
    const artboard = document
      .elementsFromPoint(clientX, clientY)
      .map((element) => element.closest<HTMLElement>("[data-artboard]"))
      .find(Boolean);
    const basePlacement = visiblePositions.find(
      ({ frame }) => frame.id === artboard?.dataset.artboard,
    );
    const card =
      historyView &&
      graph.find(({ id }) => id === artboard?.dataset.artboardVariant);
    const placement =
      card && basePlacement
        ? { frame: basePlacement.frame, x: card.x, y: card.y }
        : basePlacement;
    const round = (value: number) => Math.round(value * 100) / 100;
    if (placement && artboard) {
      const base = `${pageKey}/${placement.frame.id}`;
      const exact =
        artboard.dataset.artboardVariant ?? placement.frame.activeVariant;
      const root = exact ? `${base}@${exact}` : base;
      const renderKey = artboard.dataset.artboardVariant ? root : base;
      const hit = artboard
        .querySelector("iframe")
        ?.contentDocument?.elementsFromPoint(
          point.x - placement.x,
          point.y - placement.y,
        )
        .map((element) =>
          element
            .closest("[data-designkit-frame]")
            ?.getAttribute("data-designkit-frame"),
        )
        .find(Boolean);
      const nested = renders[renderKey]?.nested?.find(
        ({ id, exportError }) => id === hit && !exportError,
      );
      const bounds = boundsOf(placement, nested);
      return {
        kind: "frame",
        selector: nested ? `${root}/${nested.id}` : root,
        x: Math.min(bounds.width, Math.max(0, round(point.x - bounds.x))),
        y: Math.min(bounds.height, Math.max(0, round(point.y - bounds.y))),
        width: bounds.width,
        height: bounds.height,
      };
    }
    if (!focused)
      return {
        kind: "page",
        selector: pageKey,
        x: round(point.x),
        y: round(point.y),
        ...(layout === "flow" && { layout }),
      };
  }

  function placeThreadPin(clientX: number, clientY: number) {
    const anchor = anchorAt(clientX, clientY);
    if (!anchor) return;
    setThreadDraft(anchor);
    setPlacingThread(false);
    if (!movingThread) setSelectedThread(undefined);
  }

  const exportLabel = {
    home: "Export all",
    project: "Export project",
    page: "Export page",
    frame: "Export frame",
  }[destination];
  const exportName = {
    home: "all projects",
    project: project?.name,
    page: page?.name,
    frame: (selectedNested ?? active?.frame)?.name,
  }[destination];
  let exportScope: ExportScope | undefined;
  switch (destination) {
    case "home":
      if (
        projects.some(({ pages }) => pages.some(({ frames }) => frames.length))
      )
        exportScope = { all: true };
      break;
    case "project":
      if (project?.pages.some(({ frames }) => frames.length))
        exportScope = { project: project.id };
      break;
    case "page":
      if (pageKey && positions.length) exportScope = { page: pageKey };
      break;
    case "frame":
      if (
        frameKey &&
        (historyView || activeState?.status === "ready") &&
        (!nestedId || (selectedNested && !selectedNested.exportError))
      )
        exportScope = { selector: frameKey };
      break;
  }

  async function runExport(options: ExportRequest) {
    setExporting(true);
    try {
      return await requestExport(options);
    } finally {
      setExporting(false);
    }
  }

  function previewExport(
    options: ExportRequest,
    onComplete: (result: StudioExport) => void,
  ) {
    if (exporting || planning) return;
    setPlanning(true);
    const confirm = () => void runExport(options).then(onComplete);
    setExportPreview({ confirm });
    void requestExport(options, true).then((result) => {
      setExportPreview((current) =>
        current?.confirm === confirm ? { confirm, result } : current,
      );
      setPlanning(false);
    });
  }

  function exportFromHeader() {
    if (!exportScope) return;
    const label = exportName ? `Export · ${exportName}` : exportLabel;
    previewExport(exportScope, (result) => setHeaderResult({ label, result }));
  }

  function stopAnimation() {
    cancelAnimationFrame(animation.current);
    animation.current = 0;
    viewTarget.current = undefined;
  }

  useEffect(() => stopAnimation, []);

  function canvasArea(element: HTMLDivElement) {
    const errors = registryErrorPanel.current;
    return {
      left: 24,
      right: element.clientWidth - 24,
      top: Math.max(
        34,
        errors ? errors.offsetTop + errors.offsetHeight + 12 : 0,
      ),
      bottom: element.clientHeight - 30,
    };
  }

  function fit(bounds: Bounds, { page = false, animate = true } = {}) {
    const element = canvas.current;
    if (!element || bounds.width <= 0 || bounds.height <= 0) return;
    const { left, right, top, bottom } = canvasArea(element);
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
    if (comparing) comparisonCenter.current = center;
    const width = comparing
      ? (element.clientWidth - 42) / 2 - 24
      : right - left;
    const height = comparing ? element.clientHeight - 114 : bottom - top;
    const fitScale = Math.min(width / bounds.width, height / bounds.height);
    const scale = scaleInRange(Math.min(fitScale, 1));
    const alignTopLeft = page && fitScale < 1;
    const target: View = {
      scale,
      x:
        (alignTopLeft ? left : (left + right - bounds.width * scale) / 2) -
        bounds.x * scale,
      y:
        (alignTopLeft ? top : (top + bottom - bounds.height * scale) / 2) -
        bounds.y * scale,
    };
    moveView(target, animate);
  }

  function moveView(target: View, animate = true) {
    stopAnimation();
    if (
      !animate ||
      (target.x === view.x &&
        target.y === view.y &&
        target.scale === view.scale) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setView(target);
      return;
    }
    const start = performance.now();
    const duration = 320;
    viewTarget.current = target;
    function step(now: number) {
      const progress = Math.max(0, Math.min((now - start) / duration, 1));
      if (progress === 1) {
        setView(target);
        animation.current = 0;
        viewTarget.current = undefined;
        return;
      }
      const eased = 1 - (1 - progress) ** 3;
      setView({
        x: view.x + (target.x - view.x) * eased,
        y: view.y + (target.y - view.y) * eased,
        scale: view.scale + (target.scale - view.scale) * eased,
      });
      animation.current = requestAnimationFrame(step);
    }
    animation.current = requestAnimationFrame(step);
  }

  useLayoutEffect(() => {
    if (focusRequest) fit(focusRequest.bounds);
  }, [focusRequest]);

  useLayoutEffect(() => {
    if (overview || !positions.length) {
      if (overview || pageKey) lastFit.current = "";
      return;
    }
    const fitKey = focused
      ? `frame/${frameKey}/${selectedNested?.id ?? ""}/${graph.map(({ id, x, y, width, height }) => `${id}:${x},${y},${width},${height}`).join(";")}/${comparing}`
      : `${destination}/${pageKey}/${layout}/${flowFitKey}`;
    if (lastFit.current === fitKey) return;
    const animate = lastFit.current !== undefined;
    lastFit.current = fitKey;
    if (
      restoredCamera.current &&
      !missingDestination &&
      (!nestedId || selectedNested)
    ) {
      moveView(restoredCamera.current, false);
      restoredCamera.current = undefined;
      return;
    }
    const pin = pendingPagePin.current;
    if (pin && pin.selector === pageKey && (pin.layout ?? "grid") === layout) {
      pendingPagePin.current = undefined;
      revealPagePin(pin);
    } else if (historyView && selectedPlacement && selectedCard && !comparing)
      fit(boundsOf(selectedPlacement, selectedNested), { animate });
    else if (graphBounds) fit(graphBounds, { animate });
    else if (
      active &&
      (focused || (route.legacy && selector.split("/").length >= 3))
    )
      fit(boundsOf(active, selectedNested), { animate });
    else if (!focused && pageBounds) fit(pageBounds, { page: true, animate });
  }, [
    destination,
    overview,
    focused,
    pageKey,
    layout,
    flowFitKey,
    pageBounds,
    frameKey,
    historyView,
    comparing,
    graph,
    active,
    positions,
    selector,
    route.legacy,
    selectedNested,
    selectedPlacement,
    selectedCard,
  ]);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || !positions.length) return;
    let width = element.clientWidth;
    let height = element.clientHeight;
    const observer = new ResizeObserver(() => {
      if (width === element.clientWidth && height === element.clientHeight)
        return;
      width = element.clientWidth;
      height = element.clientHeight;
      if (historyView && selectedPlacement && selectedCard && !comparing)
        fit(boundsOf(selectedPlacement, selectedNested));
      else if (graphBounds) fit(graphBounds);
      else if (focused && active) fit(boundsOf(active, selectedNested));
      else if (pageBounds) fit(pageBounds, { page: true });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [
    overview,
    focused,
    comparing,
    active,
    selectedCard,
    selectedNested,
    pageBounds,
  ]);

  useEffect(() => {
    const restore = () => {
      stopAnimation();
      clearThreadSelection();
      setComparison(undefined);
      setRoute(readLocation());
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  function navigate(
    view: Destination,
    next: string | string[],
    replace = false,
  ) {
    const url = new URL(location.href);
    url.searchParams.set("view", view);
    url.searchParams.delete("frame");
    url.searchParams.delete("mode");
    for (const key of typeof next === "string" ? [next] : next) {
      if (key) url.searchParams.append("frame", key);
    }
    if (url.href === location.href) return;
    setComparison(undefined);
    if (view !== destination) stopAnimation();
    const nextPage = url.searchParams
      .get("frame")
      ?.split("/")
      .slice(0, 2)
      .join("/");
    if (view !== destination || nextPage !== pageKey) {
      if (movingThread) {
        setThreadDraft(undefined);
        setPlacingThread(true);
      } else clearThreadSelection();
    }
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    setRoute(readLocation());
  }

  function followPageLink(key: string) {
    pageClick.current = null;
    navigate("page", key);
    canvas.current?.focus({ preventScroll: true });
  }

  function resetPage() {
    if (!pageKey) return;
    clearThreadSelection();
    if (destination === "page" && !pageSelection.length && !route.legacy) {
      if (pageBounds) fit(pageBounds, { page: true });
      return;
    }
    lastFit.current = "";
    navigate("page", pageKey);
  }

  function zoom(factor: number, absolute = false) {
    const point = {
      x: (canvas.current?.clientWidth ?? 0) / 2,
      y: (canvas.current?.clientHeight ?? 0) / 2,
    };
    const previous = viewTarget.current ?? view;
    moveView(
      zoomAt(previous, absolute ? factor / previous.scale : factor, point),
    );
  }

  function panBy(x: number, y: number) {
    const previous = viewTarget.current ?? view;
    moveView({ ...previous, x: previous.x + x, y: previous.y + y });
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      stopAnimation();
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const { left, top } = element.getBoundingClientRect();
        const point = { x: event.clientX - left, y: event.clientY - top };
        const factor = Math.exp(-event.deltaY * 0.006);
        setView((previous) => zoomAt(previous, factor, point));
      } else {
        const unit =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? element.clientHeight
              : 1;
        setView((previous) => ({
          ...previous,
          x: previous.x - event.deltaX * unit,
          y: previous.y - event.deltaY * unit,
        }));
      }
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [overview]);

  function boundsForFrame(key: string) {
    const {
      project,
      page,
      frame: root,
      variant,
      nested,
    } = splitFrameSelector(key);
    const position = positions.find(({ frame }) => frame.id === root);
    const base = `${project}/${page}/${root}`;
    const exact = variant && renders[`${base}@${variant}`];
    const render =
      exact ||
      (variant === undefined || variant === position?.frame.activeVariant
        ? renders[base]
        : undefined);
    const detail = render?.nested?.find(({ id }) => id === nested);
    return position && boundsOf(position, detail);
  }

  function fitSelection() {
    if (graphBounds) return fit(graphBounds);
    if (selectedKeys.length) {
      const bounds = selectedKeys
        .map(boundsForFrame)
        .filter((item) => item !== undefined);
      if (bounds.length) fit(combinedBounds(bounds));
    } else if (!focused && pageBounds) fit(pageBounds, { page: true });
  }

  function selectOnPage(
    key: string | undefined,
    event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) {
    if (!pageKey) return;
    clearThreadSelection();
    stopAnimation();
    let next = key ? [key] : [];
    if (key && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      next = pageSelection.includes(key)
        ? pageSelection.filter((selected) => selected !== key)
        : [...pageSelection, key];
    } else if (key) {
      const bounds = boundsForFrame(key);
      if (bounds) setFocusRequest({ bounds });
    }

    navigate("page", next.length ? next : pageKey, true);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      (event.target !== event.currentTarget &&
        !(
          event.target instanceof Element &&
          event.target.closest(".dk-variant-card")
        ))
    )
      return;
    if (placingThread && event.key === "Escape") {
      cancelThreadPlacement();
      event.preventDefault();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (
      event.key === "Escape" &&
      historyView &&
      variant &&
      activeKey &&
      !selectedThread &&
      !comparing
    ) {
      navigate("frame", activeKey);
      event.preventDefault();
      return;
    }
    if (!focused && frameKey && active && !placingThread && !event.shiftKey) {
      if (event.key === "Enter") {
        navigate("frame", frameKey);
        event.preventDefault();
        return;
      }
      if (event.key.startsWith("Arrow")) {
        const center = ({ x, y, width, height }: Bounds) => ({
          x: x + width / 2,
          y: y + height / 2,
        });
        const primary = boundsForFrame(frameKey) ?? boundsOf(active);
        const next = directionalNeighbor(
          positions.filter((position) => position !== active),
          center(primary),
          event.key,
          (position) => center(boundsOf(position)),
        );
        if (next) selectOnPage(`${pageKey}/${next.frame.id}`, event);
        event.preventDefault();
        return;
      }
    }
    const pan = event.shiftKey ? 110 : 45;
    switch (event.key) {
      case "+":
      case "=":
        zoom(1.2);
        break;
      case "-":
        zoom(1 / 1.2);
        break;
      case "0":
        fitSelection();
        break;
      case "ArrowLeft":
        panBy(pan, 0);
        break;
      case "ArrowRight":
        panBy(-pan, 0);
        break;
      case "ArrowUp":
        panBy(0, pan);
        break;
      case "ArrowDown":
        panBy(0, -pan);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as Element;
    if (target.closest("button, input, textarea, select, label")) return;
    const link = target.closest("a");
    if (
      link &&
      (!link.matches(".dk-variant-card") ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey)
    )
      return;
    stopAnimation();
    if (!link || placingThread || event.button === 1) {
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      view,
      moved: false,
      frame: target.closest<HTMLElement>("[data-artboard]")?.dataset.artboard,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    if (!start.moved) {
      event.currentTarget.setPointerCapture(event.pointerId);
      start.moved = true;
      setDragging(true);
    }
    setView({
      scale: start.view.scale,
      x: start.view.x + dx,
      y: start.view.y + dy,
    });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    if (
      event.type !== "pointerup" ||
      event.button !== 0 ||
      !pageKey ||
      !start ||
      start.moved
    )
      return;
    if (placingThread) placeThreadPin(event.clientX, event.clientY);
    else if (!focused)
      pageClick.current = {
        first: pageClick.current?.first,
        pending: start.frame ?? null,
      };
  }

  function focusVariant(id: string) {
    if (!activeKey || placingThread) return;
    if (comparing) {
      setComparison(undefined);
      historyFocus.current = true;
    }
    const exact = `${activeKey}@${id}`;
    if (exact === frameKey && selectedCard && !comparing) fit(selectedCard);
    else navigate("frame", exact);
    document
      .getElementById(`variant-card-${id}`)
      ?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!historyFocus.current || comparing || !defaultCard) return;
    historyFocus.current = false;
    document
      .getElementById(`variant-card-${defaultCard.id}`)
      ?.focus({ preventScroll: true });
  }, [defaultCard, comparing]);

  function frameItems(view: "page" | "frame", nestedRoot?: string) {
    const select = (key: string, event: MouseEvent<HTMLButtonElement>) => {
      if (view === "frame") navigate("frame", key);
      else selectOnPage(key, event);
    };
    const open = (key: string, event: MouseEvent<HTMLButtonElement>) => {
      if (
        view === "page" &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey
      )
        navigate("frame", key);
    };
    const groups = view === "page" ? (page?.groups ?? []) : [];
    const groupByFrame = new Map(
      groups.flatMap((group) => group.frames.map((id) => [id, group] as const)),
    );
    const ordered = new Set(
      positions.flatMap(
        ({ frame }) => groupByFrame.get(frame.id)?.frames ?? [frame.id],
      ),
    );
    const roots = nestedRoot
      ? [nestedRoot]
      : Array.from(ordered, (id) => `${pageKey}/${id}`);
    const visibleKeys = roots.flatMap((key) => [
      ...(nestedRoot ? [] : [key]),
      ...(nestedRoot || !collapsedFrames.has(key)
        ? (renders[key]?.nested ?? []).map(({ id }) => `${key}/${id}`)
        : []),
    ]);
    const tabKey = visibleKeys.includes(frameCursor ?? "")
      ? frameCursor
      : visibleKeys.includes(frameKey ?? "")
        ? frameKey
        : visibleKeys[0];
    function rowProps(key: string, hasChildren = false) {
      return {
        "data-frame-row": key,
        tabIndex: key === tabKey ? 0 : -1,
        "aria-expanded": hasChildren ? !collapsedFrames.has(key) : undefined,
        onFocus: () => setFrameCursor(key),
        onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
            return;
          switch (event.key) {
            case "Enter":
              navigate("frame", key);
              break;
            case "ArrowUp":
            case "ArrowDown": {
              const next = rowNeighbor(
                event.currentTarget,
                "[data-frame-row]",
                event.key,
              );
              const target = next?.dataset.frameRow;
              if (target) {
                next?.focus();
                if (view === "page") selectOnPage(target, event);
                else navigate("frame", target, true);
              }
              break;
            }
            case "ArrowLeft":
            case "ArrowRight":
              if (hasChildren) {
                setCollapsedFrames((previous) => {
                  const next = new Set(previous);
                  if (event.key === "ArrowLeft") next.add(key);
                  else next.delete(key);
                  return next;
                });
              }
              break;
            default:
              return;
          }
          event.preventDefault();
        },
      };
    }
    function nestedItems(key: string) {
      return renders[key]?.nested?.map((nested) => {
        const nestedKey = `${key}/${nested.id}`;
        return (
          <li key={nested.id}>
            <Button
              variant="plain"
              className={navigationButtonClass}
              {...rowProps(nestedKey)}
              aria-current={nestedKey === frameKey ? "true" : undefined}
              aria-pressed={
                view === "page" ? selectedKeys.includes(nestedKey) : undefined
              }
              onClick={(event) => select(nestedKey, event)}
              onDoubleClick={(event) => open(nestedKey, event)}
            >
              <Icon name="frame" />
              <span>{nested.name}</span>
            </Button>
          </li>
        );
      });
    }
    if (nestedRoot) return nestedItems(nestedRoot);

    const rows = new Map(
      positions.map(({ frame }) => {
        const key = `${pageKey}/${frame.id}`;
        const state = renders[key];
        const children = nestedItems(key);
        return [
          frame.id,
          <li key={key}>
            <Button
              variant="plain"
              className={navigationButtonClass}
              {...rowProps(key, Boolean(children?.length))}
              aria-current={key === frameKey ? "true" : undefined}
              aria-pressed={
                view === "page" ? selectedKeys.includes(key) : undefined
              }
              onClick={(event) => {
                if (
                  children?.length &&
                  (event.target as Element).closest("[data-frame-disclosure]")
                ) {
                  setCollapsedFrames((previous) => {
                    const next = new Set(previous);
                    if (!next.delete(key)) next.add(key);
                    return next;
                  });
                  return;
                }
                select(key, event);
              }}
              onDoubleClick={(event) => open(key, event)}
            >
              <Icon name={state?.status === "error" ? "warning" : "frame"} />
              <span>{frame.name}</span>
              {frame.variants && (
                <span
                  aria-hidden="true"
                  title={`${frame.variants.length} variants`}
                  className="ms-auto text-[10px] text-studio-muted"
                >
                  {frame.variants.length}
                </span>
              )}
              {!!children?.length && (
                <span
                  data-frame-disclosure
                  className={
                    collapsedFrames.has(key) ? "-rotate-90" : undefined
                  }
                >
                  <Icon name="chevron" />
                </span>
              )}
            </Button>
            {!!children?.length && (
              <ul
                hidden={collapsedFrames.has(key)}
                className={
                  navigationListClass +
                  " mt-1 mb-1.5 ml-4 border-0 border-l border-solid border-studio-border pl-[7px] text-[12px] [&_svg]:size-3"
                }
              >
                {children}
              </ul>
            )}
          </li>,
        ] as const;
      }),
    );
    const shown = new Set<string>();
    return Array.from(ordered).flatMap((id) => {
      const group = groupByFrame.get(id);
      if (!group) return [rows.get(id)];
      if (shown.has(group.id)) return [];
      shown.add(group.id);
      return [
        <li key={`group/${group.id}`} className="dk-frame-group-tree">
          <h3>
            <Icon name="frameGroup" />
            {group.name}
          </h3>
          <ul aria-label={group.name} className={navigationListClass}>
            {group.frames.map((frame) => rows.get(frame))}
          </ul>
        </li>,
      ];
    });
  }

  const registryErrors =
    report?.registry?.errors.length || report?.error ? (
      <div
        ref={registryErrorPanel}
        className={`z-2 max-h-[35%] overflow-auto rounded-md border border-solid border-studio-border bg-studio-error-surface px-3 ${overview ? "" : "absolute inset-x-3 top-3"}`}
      >
        {report.registry?.errors.map((error, i) => (
          <p key={i} className={diagnosticTextClass} role="alert">
            {error.source && (
              <strong className="mb-1 block">{error.source}</strong>
            )}
            {error.message}
          </p>
        ))}
        {report.error && (
          <p className={diagnosticTextClass} role="alert">
            {report.error}
          </p>
        )}
      </div>
    ) : null;

  return (
    <div className="dk-studio grid h-dvh min-w-0 grid-cols-[minmax(0,1fr)] text-[13px]">
      <iframe ref={registry} src="/registry" title="Design registry" hidden />
      <header className="dk-studio-header relative z-2 col-span-full flex min-w-0 items-center gap-2.5 px-3 whitespace-nowrap max-[660px]:grid max-[660px]:grid-cols-[minmax(0,1fr)_auto] max-[660px]:gap-1.5 max-[660px]:py-2">
        <Button
          variant="plain"
          className="inline-flex w-max items-center gap-[0.18em] rounded-[5px] font-studio-wordmark text-[17px] leading-none whitespace-nowrap hover:text-studio-accent"
          aria-current={home ? "page" : undefined}
          aria-label="Designkit Studio"
          onClick={() => navigate("home", "")}
        >
          <span
            aria-hidden="true"
            className="relative me-[0.22em] grid size-[1.45em] shrink-0 place-items-center rounded-[0.31em] bg-[#6548df] text-[#ded4ff] after:studio-wordmark-spark after:absolute after:top-[0.26em] after:right-[0.25em] after:size-[0.42em] after:bg-current"
          >
            <span className="relative size-[1.15em] text-[0.72em] before:studio-wordmark-pointer before:absolute before:top-[0.2em] before:left-[0.08em] before:h-[0.92em] before:w-[0.82em] before:bg-current" />
          </span>
          <span data-brand-name className="font-bold tracking-[-0.055em]">
            designkit
          </span>{" "}
          <span
            data-brand-edition
            className="text-[0.85em] font-light tracking-[-0.045em] text-studio-muted"
          >
            studio
          </span>
        </Button>
        {!home && (
          <nav
            className="ms-3 flex min-w-0 gap-4 max-[660px]:col-span-full max-[660px]:row-start-2 max-[660px]:ms-0 max-[660px]:grid max-[660px]:auto-cols-fr max-[660px]:grid-flow-col"
            aria-label="Design navigation"
          >
            <NavigationButton
              kind="project"
              name={project?.name}
              current={projectView}
              onNavigate={() => navigate("project", context)}
            >
              {projects.length
                ? projects.map((item) => (
                    <li key={item.id}>
                      <Button
                        variant="plain"
                        className={navigationButtonClass}
                        aria-current={
                          item.id === project?.id ? "true" : undefined
                        }
                        onClick={() =>
                          navigate(
                            "project",
                            item.id === project?.id ? context : item.id,
                          )
                        }
                      >
                        <Icon name="project" />
                        <span>{item.name}</span>
                      </Button>
                    </li>
                  ))
                : undefined}
            </NavigationButton>
            {!projectView && (
              <NavigationButton
                kind="page"
                name={page?.name}
                current={destination === "page"}
                onNavigate={resetPage}
              >
                {pages.length
                  ? pages.map((item) => (
                      <li key={item.id}>
                        <Button
                          variant="plain"
                          className={navigationButtonClass}
                          aria-current={
                            item.id === page?.id ? "true" : undefined
                          }
                          onClick={() =>
                            item.id === page?.id
                              ? resetPage()
                              : navigate("page", `${item.projectId}/${item.id}`)
                          }
                        >
                          <Icon name="page" />
                          <span>{item.name}</span>
                        </Button>
                      </li>
                    ))
                  : undefined}
              </NavigationButton>
            )}
            {focused && (
              <NavigationButton
                kind="frame"
                name={selectedNested?.name ?? active?.frame.name}
                current={focused}
                onNavigate={() => {
                  if (frameKey) navigate("frame", frameKey);
                }}
              >
                {positions.length ? frameItems("frame") : undefined}
              </NavigationButton>
            )}
          </nav>
        )}
        <div className="ms-auto flex items-center gap-2 max-[660px]:col-start-2 max-[660px]:row-start-1">
          <WorkspaceSearch
            projects={projects}
            onOpen={({ selector }) => {
              navigate("frame", selector);
              canvas.current?.focus({ preventScroll: true });
            }}
          />
          <Button
            className="min-h-[26px] px-[9px] text-[12px]"
            title={`${exportName ? `Export ${exportName}` : exportLabel} using configured presets`}
            disabled={!exportScope || exporting}
            onClick={exportFromHeader}
          >
            {exporting ? "Exporting…" : exportLabel}
          </Button>
        </div>
        {headerResult && (
          <div className="absolute top-[calc(100%+8px)] right-3 max-h-[45vh] w-[min(300px,calc(100vw-24px))] overflow-auto rounded-lg border border-solid border-studio-border bg-studio-surface py-3 pr-8 pl-3 whitespace-normal shadow-[0_8px_20px_#0004] [&_p]:mt-1.5 [&_p]:mb-0">
            <Button
              variant="plain"
              className="absolute top-1.5 right-1.5 rounded-sm px-1.5 py-0.5 hover:bg-studio-border"
              aria-label="Dismiss export result"
              onClick={() => setHeaderResult(undefined)}
            >
              ×
            </Button>
            <div role="status">
              <strong>{headerResult.label}</strong>
              <p>
                {
                  headerResult.result.files.filter(
                    ({ status }) => status === "rendered",
                  ).length
                }{" "}
                rendered ·{" "}
                {
                  headerResult.result.files.filter(
                    ({ status }) => status === "cached",
                  ).length
                }{" "}
                reused
              </p>
              {headerResult.result.errors.map((error, i) => (
                <p className={diagnosticTextClass} key={i}>
                  {error}
                </p>
              ))}
            </div>
          </div>
        )}
      </header>
      {exportPreview && (
        <ExportPreview
          plan={exportPreview.result?.plan}
          errors={exportPreview.result?.errors}
          onClose={() => setExportPreview(undefined)}
          onConfirm={exportPreview.confirm}
        />
      )}
      <main
        className={
          overview
            ? "relative z-0 col-span-full min-h-0 min-w-0 overflow-auto border-0 border-t border-solid border-studio-border bg-studio-canvas p-[clamp(16px,4vw,44px)]"
            : "dk-workspace relative z-0 min-h-0 min-w-0"
        }
      >
        {overview && registryErrors}
        {overview ? (
          <>
            <h1 className="mt-0 mb-5 text-[22px]">
              {home ? "Projects" : (project?.name ?? "Project")}
            </h1>
            {(home ? projects : pages).length ? (
              <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-3 p-0">
                {home
                  ? projects.map((item) => {
                      const pageCount = item.pages.length;
                      const frameCount = item.pages.reduce(
                        (total, page) => total + page.frames.length,
                        0,
                      );
                      return (
                        <li key={item.id}>
                          <Button
                            variant="plain"
                            className={overviewButtonClass}
                            onClick={() => navigate("project", item.id)}
                          >
                            <Icon name="project" />
                            <span>
                              <strong>{item.name}</strong>
                              <small>
                                {pageCount} {pageCount === 1 ? "page" : "pages"}
                                {" · "}
                                {frameCount}{" "}
                                {frameCount === 1 ? "frame" : "frames"}
                              </small>
                            </span>
                          </Button>
                        </li>
                      );
                    })
                  : pages.map((item) => (
                      <li key={item.id}>
                        <Button
                          variant="plain"
                          className={overviewButtonClass}
                          onClick={() =>
                            navigate("page", `${item.projectId}/${item.id}`)
                          }
                        >
                          <Icon name="page" />
                          <span>
                            <strong>{item.name}</strong>
                            <small>
                              {item.frames.length}{" "}
                              {item.frames.length === 1 ? "frame" : "frames"}
                            </small>
                          </span>
                        </Button>
                      </li>
                    ))}
              </ul>
            ) : (
              <p className="text-studio-muted">
                {!report
                  ? "Loading designs…"
                  : home
                    ? "No projects found"
                    : "No pages in this project"}
              </p>
            )}
          </>
        ) : (
          <section
            className="dk-canvas-column"
            aria-label={focused ? "Frame view" : "Page view"}
          >
            <div className="dk-canvas-bar">
              {historyView && active && activeKey && defaultCard ? (
                <>
                  <strong>
                    {comparing
                      ? "Compare variants"
                      : `Frame history · ${graph.length} ${graph.length === 1 ? "variant" : "variants"}`}
                  </strong>
                  {comparing ? (
                    <>
                      <Button
                        variant="outline"
                        className="dk-history-action"
                        onClick={() =>
                          setComparison([
                            compareCards[1].id,
                            compareCards[0].id,
                          ])
                        }
                      >
                        Swap sides
                      </Button>
                      <Button
                        variant="outline"
                        className="dk-history-action"
                        onClick={fitSelection}
                      >
                        <Icon name="fit" /> Fit both
                      </Button>
                      <Button
                        variant="outline"
                        className="dk-history-action"
                        onClick={() => {
                          historyFocus.current = true;
                          setComparison(undefined);
                        }}
                      >
                        Back to variants
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        className="dk-history-action"
                        disabled={graph.length < 2}
                        onClick={() => {
                          const other =
                            defaultCard.parent ??
                            graph.find(({ id }) => id !== defaultCard.id)?.id;
                          if (other) setComparison([defaultCard.id, other]);
                        }}
                      >
                        Compare variants
                      </Button>
                      <CopyButton
                        label={
                          desktop
                            ? "Copy variant selector"
                            : "Copy variant link"
                        }
                        hint={
                          desktop
                            ? "Copy the exact variant selector"
                            : "Copy direct link to this variant"
                        }
                        text={
                          desktop
                            ? `${activeKey}@${defaultCard.id}`
                            : variantLink(`${activeKey}@${defaultCard.id}`)
                        }
                      />
                    </>
                  )}
                </>
              ) : (
                <>
                  <strong>{focused ? active?.frame.name : page?.name}</strong>
                  {showLayoutControl && (
                    <LayoutControl
                      layout={layout}
                      onChange={changeLayout}
                      hasPageLinks={pageLinks.length > 0}
                      disabled={placingThread || Boolean(threadDraft)}
                    />
                  )}
                </>
              )}
              {playable && (
                <Button
                  variant="outline"
                  className="dk-history-action"
                  disabled={placingThread || Boolean(threadDraft)}
                  aria-pressed={playing === playable}
                  onClick={() =>
                    changePlayer(playing === playable ? undefined : playable)
                  }
                >
                  <Icon name="play" /> Play
                </Button>
              )}
            </div>
            <div className="dk-canvas-viewport">
              {active && playable && playing === playable && (
                <FramePlayer
                  key={playable}
                  frame={active.frame}
                  selector={playable}
                  onClose={() => changePlayer(undefined)}
                />
              )}
              {registryErrors}
              <div
                className="group/canvas studio-canvas-grid relative size-full min-h-0 min-w-0 cursor-grab touch-none overflow-hidden overscroll-contain select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-studio-accent data-dragging:cursor-grabbing data-focused:bg-studio-canvas-focused data-focused:bg-none"
                data-focused={(focused && !historyView) || undefined}
                data-placing-thread={placingThread || undefined}
                data-thread-canvas
                style={{
                  cursor:
                    placingThread && !isDragging ? "crosshair" : undefined,
                  backgroundPosition:
                    focused && !historyView
                      ? undefined
                      : `${view.x}px ${view.y}px`,
                }}
                ref={canvas}
                tabIndex={0}
                role="region"
                aria-label="Design canvas. Arrow keys select frames or pan. Shift and arrows pan, plus and minus zoom, and zero fits."
                data-dragging={isDragging || undefined}
                onKeyDown={keyDown}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onClick={(event) => {
                  if (focused || !pageKey) return;
                  const click = pageClick.current;
                  pageClick.current = null;
                  const label = (
                    event.target as HTMLElement
                  ).closest<HTMLElement>("[data-artboard-label]");
                  const frame =
                    label?.closest<HTMLElement>("[data-artboard]")?.dataset
                      .artboard;
                  if (click?.pending === undefined && !frame) return;
                  const target = frame ?? click?.pending ?? undefined;
                  if (
                    event.detail === 2 &&
                    !placingThread &&
                    !threadDraft &&
                    !event.shiftKey &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.altKey
                  ) {
                    const opened = click?.first ?? target;
                    if (opened) navigate("frame", `${pageKey}/${opened}`);
                  } else if (!placingThread && !threadDraft) {
                    pageClick.current = { first: target };
                    if (!label)
                      selectOnPage(
                        target ? `${pageKey}/${target}` : undefined,
                        event,
                      );
                  }
                }}
              >
                {historyView && active && activeKey ? (
                  comparing ? (
                    <VariantComparison
                      frame={active.frame}
                      selector={activeKey}
                      variants={graph}
                      sides={compareCards}
                      view={{
                        x: view.x - comparisonCenter.current.x,
                        y: view.y - comparisonCenter.current.y,
                        scale: view.scale,
                      }}
                      onInspect={focusVariant}
                      onChange={(index, id) => {
                        const next: [string, string] = [
                          compareCards[0].id,
                          compareCards[1].id,
                        ];
                        next[index] = id;
                        setComparison(next);
                      }}
                    />
                  ) : (
                    <FrameHistory
                      frame={active.frame}
                      selector={activeKey}
                      graph={graph}
                      selected={selectedCard?.id}
                      tabVariant={defaultCard?.id}
                      view={view}
                      onFocus={focusVariant}
                      renderArtwork={(card) => {
                        const key = `${activeKey}@${card.id}`;
                        return (
                          <Preview
                            page={page}
                            placement={{ frame: active.frame, x: 0, y: 0 }}
                            active={selectedCard?.id === card.id}
                            selected={selectedCard?.id === card.id}
                            focused
                            cropNested={false}
                            variant={card.id}
                            state={renders[key]}
                            selectedNested={
                              selectedCard?.id === card.id && selectedNested
                                ? [selectedNested]
                                : []
                            }
                            onSelect={() => focusVariant(card.id)}
                            onState={(state) =>
                              setRenders((previous) => ({
                                ...previous,
                                [key]: state,
                              }))
                            }
                          />
                        );
                      }}
                    />
                  )
                ) : page && visiblePositions.length ? (
                  <div
                    data-canvas-world
                    className="absolute top-0 left-0 size-px origin-top-left"
                    style={
                      {
                        transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
                        "--canvas-scale": view.scale,
                        "--artboard-outline": `${1.5 / view.scale}px`,
                      } as React.CSSProperties
                    }
                  >
                    {canvasGroups && (
                      <FrameGroupLayer
                        groups={canvasGroups}
                        selected={requestedRoot}
                      />
                    )}
                    {connectors && (
                      <ConnectorLayer
                        links={connectors}
                        selected={
                          selectedKeys.length === 1 ? requestedRoot : undefined
                        }
                        scale={view.scale}
                      />
                    )}
                    {!!canvasPageLinks?.length && (
                      <PageLinkLayer
                        links={canvasPageLinks}
                        selected={
                          selectedKeys.length === 1 ? requestedRoot : undefined
                        }
                        scale={view.scale}
                        disabled={placingThread || Boolean(threadDraft)}
                        onNavigate={followPageLink}
                      />
                    )}
                    {visiblePositions.map((position) => {
                      const base = `${page.projectId}/${page.id}/${position.frame.id}`;
                      const key =
                        focused && variant ? `${base}@${variant}` : base;
                      const nested =
                        renders[key]?.nested?.filter(({ id }) =>
                          selectedKeys.includes(`${key}/${id}`),
                        ) ?? [];
                      const isActive =
                        selectedKeys.includes(key) ||
                        selectedKeys.some((selector) =>
                          selector.startsWith(`${key}/`),
                        );
                      return (
                        <Preview
                          key={key}
                          page={page}
                          placement={position}
                          active={isActive}
                          selected={selectedKeys.includes(key)}
                          focused={focused}
                          grouped={groupedFrameIds.has(position.frame.id)}
                          variant={focused ? variant : undefined}
                          state={renders[key]}
                          selectedNested={nested}
                          onSelect={(event) => {
                            canvas.current?.focus({ preventScroll: true });
                            selectOnPage(key, event);
                          }}
                          onState={(state) =>
                            setRenders((previous) => ({
                              ...previous,
                              [key]: state,
                            }))
                          }
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid h-full place-items-center text-studio-muted">
                    {!report
                      ? "Loading designs…"
                      : report.status === "error"
                        ? "Registry unavailable"
                        : focused
                          ? "Frame unavailable"
                          : page
                            ? "No frames on this page"
                            : project
                              ? "No pages in this project"
                              : "No designs found"}
                  </div>
                )}
                {visiblePins.map(({ thread, point }) => {
                  return (
                    <ThreadPin
                      key={thread.id}
                      point={{
                        x: view.x + point.x * view.scale,
                        y: view.y + point.y * view.scale,
                      }}
                      number={threadNumbers.get(thread.id)!}
                      selected={
                        thread.id === threadId || thread.id === threadHighlight
                      }
                      tabIndex={thread.id === pinTab ? 0 : -1}
                      onFocus={() => {
                        setPinCursor(thread.id);
                        setThreadHighlight(thread.id);
                      }}
                      onNavigate={(event) => {
                        const next = directionalNeighbor(
                          keyboardPins,
                          point,
                          event.key,
                          (item) => item.point,
                        );
                        if (next) {
                          const button = document.getElementById(
                            `pin-${next.thread.id}`,
                          );
                          button?.focus({ preventScroll: true });
                        }
                      }}
                      id={`pin-${thread.id}`}
                      resolved={thread.status === "resolved"}
                      disabled={threadStore.busy || placingThread}
                      placing={placingThread}
                      onSelect={() =>
                        selectThread(
                          thread.id === threadId ? undefined : thread,
                        )
                      }
                      onDrop={async (x, y) => {
                        const anchor = anchorAt(x, y);
                        if (!anchor) return;
                        const result = await threadStore.save({
                          action: "reattach",
                          id: thread.id,
                          revision: thread.revision,
                          anchor,
                        });
                        if (result && thread.id === threadId)
                          showSavedThread(result);
                      }}
                    />
                  );
                })}
                {threadsOpen &&
                  threadDraft &&
                  (() => {
                    const { point } = describeThread(threadDraft);
                    if (!point) return null;
                    return (
                      <span
                        aria-hidden="true"
                        className="studio-thread-pin pointer-events-none"
                        data-draft=""
                        data-unsaved-pin=""
                        style={{
                          left: view.x + point.x * view.scale,
                          top: view.y + point.y * view.scale,
                        }}
                      >
                        <Icon name="comment" />
                      </span>
                    );
                  })()}
              </div>
            </div>
          </section>
        )}
        {page && !overview && (
          <nav
            className={
              panelClass +
              " dk-sidebar flex flex-col gap-[22px] overflow-hidden px-2 py-3 max-[660px]:gap-2"
            }
            aria-labelledby={
              showFrames ? "dk-frames-heading" : "dk-threads-title"
            }
          >
            {!focused && pageLinks.length > 0 && (
              <section
                className="dk-flow-pages"
                aria-labelledby="dk-flow-pages-heading"
              >
                <h2 id="dk-flow-pages-heading">Pages</h2>
                <ul className={navigationListClass}>
                  {pages.map((item) => (
                    <li key={item.id}>
                      <Button
                        variant="plain"
                        className={navigationButtonClass}
                        aria-current={page.id === item.id ? "page" : undefined}
                        onClick={() =>
                          navigate("page", `${item.projectId}/${item.id}`)
                        }
                      >
                        <Icon name="page" />
                        <span>{item.name}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {showFrames && (
              <div className="max-h-[45%] shrink-0 overflow-auto p-px max-[660px]:max-h-[16dvh]">
                <SidebarSectionHeading
                  id="dk-frames-heading"
                  label="Frames"
                  controls="dk-frame-list"
                  expanded={framesOpen}
                  title={
                    focused
                      ? undefined
                      : "Shift-click or Ctrl/Command-click to select multiple frames"
                  }
                  onToggle={() => setFramesOpen((open) => !open)}
                />
                <div id="dk-frame-list" data-keyboard-list hidden={!framesOpen}>
                  <ul className={navigationListClass}>
                    {focused
                      ? frameItems("frame", previewKey)
                      : frameItems("page")}
                  </ul>
                </div>
              </div>
            )}
            {pageKey && (
              <ThreadsPanel
                key={focused ? activeKey : pageKey}
                threads={viewThreads}
                numberOf={(thread) => threadNumbers.get(thread.id) ?? 0}
                visible={threadsOpen}
                expanded={expandedThreads}
                onToggle={toggleThreads}
                onToggleSection={toggleThreadSection}
                selected={selectedThread}
                draft={threadDraft}
                recoveredDraft={recoveredDraft}
                placing={placingThread}
                moving={movingThread}
                store={threadStore}
                describe={describeThread}
                reattachOptions={(thread) => {
                  const { frame } = splitFrameSelector(thread.anchor.selector);
                  const match = positions.find(
                    (item) => item.frame.id === frame,
                  )?.frame;
                  if (!match) return [];
                  const base = `${pageKey}/${frame}`;
                  return (
                    match.variants?.map(({ id, name }) => ({
                      selector: `${base}@${id}`,
                      name,
                    })) ?? [{ selector: base, name: match.name }]
                  );
                }}
                onDismiss={clearThreadSelection}
                onSelect={selectThread}
                onHighlight={setThreadHighlight}
                onSaved={showSavedThread}
                viewport={canvas}
                screenPoint={popupScreenPoint}
                onPlace={() => {
                  clearThreadSelection();
                  setExpandedThreads({ ...expandedThreads, open: true });
                  setPlacingThread(!placingThread);
                  if (!placingThread)
                    canvas.current?.focus({ preventScroll: true });
                }}
                onMove={(thread, target) => {
                  clearThreadSelection();
                  if (target) navigate("frame", target);
                  setSelectedThread(thread);
                  setMovingThread(true);
                  setPlacingThread(true);
                  canvas.current?.focus({ preventScroll: true });
                }}
                onCancelDraft={cancelThreadPlacement}
              />
            )}
          </nav>
        )}
        {!overview &&
          page &&
          (active && (!historyView || (selectedCard && !comparing)) ? (
            <Inspector
              key={selectedKeys.join(",")}
              selectors={selectedKeys}
              selectionReady={selectionReady}
              frame={
                variantInfo
                  ? {
                      ...active.frame,
                      name: variantInfo.name,
                      declaration:
                        variantInfo.declaration ?? active.frame.declaration,
                    }
                  : active.frame
              }
              nested={selectedNested}
              state={activeState}
              exporting={exporting}
              previewExport={previewExport}
              onOpenFrame={
                !focused && frameKey && selectedKeys.length === 1
                  ? () => navigate("frame", frameKey)
                  : undefined
              }
              relationships={
                !focused && selectedKeys.length === 1 && !nestedId ? (
                  <>
                    {activeGroup && (
                      <section
                        className="dk-relationship-inspector dk-frame-group-inspector"
                        aria-label="Group"
                      >
                        <h3>Group</h3>
                        <strong>{activeGroup.name}</strong>
                        <p>
                          {activeGroup.frames.length}{" "}
                          {activeGroup.frames.length === 1 ? "frame" : "frames"}{" "}
                          · Independent layout
                        </p>
                      </section>
                    )}
                    <PageLinkInspector
                      links={pageLinks.filter(
                        ({ frame }) => frame === active.frame.id,
                      )}
                      disabled={placingThread || Boolean(threadDraft)}
                      onNavigate={followPageLink}
                    />
                    <RelationshipInspector
                      page={page}
                      frame={active.frame.id}
                      onSelect={(id) => {
                        selectOnPage(`${pageKey}/${id}`, {
                          shiftKey: false,
                          metaKey: false,
                          ctrlKey: false,
                        });
                        canvas.current?.focus({ preventScroll: true });
                      }}
                    />
                  </>
                ) : undefined
              }
            />
          ) : (
            <aside
              className={panelClass + " dk-inspector p-3 text-studio-muted"}
              aria-label="Inspector"
            >
              {comparing
                ? "Choose a variant to inspect."
                : historyView
                  ? "Select a variant to inspect."
                  : "Select a frame to inspect."}
            </aside>
          ))}
      </main>
      <footer className="dk-studio-footer">
        {!overview && (
          <>
            <div className="dk-canvas-hints">
              {historyView ? (
                comparing ? (
                  "Linked zoom and fit"
                ) : (
                  "Select a variant to zoom and inspect"
                )
              ) : focused ? (
                "Drag to pan"
              ) : (
                <>
                  <span>Click to zoom</span>
                  <span>Double-click to open frame</span>
                </>
              )}
            </div>
            <div className="dk-canvas-controls" aria-label="Canvas controls">
              <Button
                variant="plain"
                className={toolbarButtonClass}
                title="Zoom out (−)"
                aria-label="Zoom out"
                onClick={() => zoom(1 / 1.2)}
                disabled={!visiblePositions.length}
              >
                <Icon name="minus" />
              </Button>
              <ZoomMenu
                scale={view.scale}
                disabled={!visiblePositions.length}
                onZoom={(scale) => zoom(scale, true)}
                onFit={fitSelection}
                fitLabel={fitLabel}
              />
              <Button
                variant="plain"
                className={toolbarButtonClass}
                title="Zoom in (+)"
                aria-label="Zoom in"
                onClick={() => zoom(1.2)}
                disabled={!visiblePositions.length}
              >
                <Icon name="plus" />
              </Button>
              <Button
                variant="plain"
                className={toolbarButtonClass}
                title={`${fitLabel} (0)`}
                aria-label={fitLabel}
                onClick={fitSelection}
                disabled={!visiblePositions.length}
              >
                <Icon name="fit" />
              </Button>
              {!focused && active && pageBounds && (
                <Button
                  variant="plain"
                  className={toolbarButtonClass}
                  onClick={resetPage}
                >
                  Fit page
                </Button>
              )}
            </div>
          </>
        )}
      </footer>
    </div>
  );
}

createRoot(document.getElementById("app")!).render(
  <TooltipProvider delayDuration={0}>
    <Studio />
  </TooltipProvider>,
);
