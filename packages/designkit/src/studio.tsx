import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import type { ExportPreset } from "./definitions.js";
import type { ExportStatus } from "./export-metadata.js";
import type { ExportReport } from "./exporter.js";
import type {
  NestedInfo,
  PageInfo,
  RenderState,
  RootInfo,
} from "./render-types.js";
import "./studio.css";

type Point = { x: number; y: number };
type View = Point & { scale: number };
type Placement = Point & { frame: RootInfo };
type Bounds = Point & { width: number; height: number };
type Destination = "home" | "project" | "page" | "frame";
type IconName =
  | "frame"
  | "project"
  | "page"
  | "chevron"
  | "minus"
  | "plus"
  | "fit"
  | "export"
  | "copy"
  | "warning";

const icons: Record<IconName, ReactNode> = {
  frame: (
    <>
      <path d="M6 3 4 17M12 3l-2 14M3 8h13M2 12h13" />
    </>
  ),
  project: <path d="M2 6h6l2 2h8v8H2z" />,
  page: (
    <>
      <path d="M6 5V3h9v11h-2" />
      <rect x="3" y="6" width="9" height="11" rx="1" />
    </>
  ),
  chevron: <path d="m5 8 5 5 5-5" />,
  minus: <path d="M4 10h12" />,
  plus: <path d="M4 10h12m-6-6v12" />,
  fit: <path d="M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4" />,
  export: <path d="M10 3v10M6 9l4 4 4-4M4 14v3h12v-3" />,
  copy: (
    <>
      <rect x="7" y="6" width="10" height="11" rx="2" />
      <path d="M13 3H5a2 2 0 0 0-2 2v8" />
    </>
  ),
  warning: (
    <path d="M10 5v5m0 3v1M9 2 2 15a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2L11 2a1 1 0 0 0-2 0Z" />
  ),
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}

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
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const options = useId();
  const label = kind[0].toUpperCase() + kind.slice(1);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: globalThis.PointerEvent) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div
      className="dk-destination"
      ref={group}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        toggle.current?.focus();
        setOpen(false);
      }}
    >
      <div className="dk-destination-trigger">
        {kind !== "project" && (
          <span className="dk-breadcrumb-separator" aria-hidden="true">
            /
          </span>
        )}
        <button
          type="button"
          className="dk-destination-main"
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
          <span>{name ?? label}</span>
        </button>
        <button
          type="button"
          className="dk-destination-toggle"
          ref={toggle}
          aria-label={`Switch ${kind}`}
          aria-expanded={open}
          aria-controls={options}
          disabled={!children}
          onClick={() => setOpen(!open)}
        >
          <Icon name="chevron" />
        </button>
      </div>
      <ul
        className="dk-nav-list dk-options"
        id={options}
        hidden={!open}
        onClick={(event) => {
          if (!(event.target as Element).closest("button")) return;
          toggle.current?.focus();
          setOpen(false);
        }}
      >
        {open && children}
      </ul>
    </div>
  );
}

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
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  function close(restoreFocus = false) {
    if (!menu.current?.open) return;
    menu.current.open = false;
    if (restoreFocus) trigger.current?.focus();
  }

  useEffect(() => {
    const dismiss = (event: globalThis.PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  const percent = Number((scale * 100).toFixed(1));
  return (
    <details
      className="dk-zoom"
      ref={menu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") close(true);
      }}
    >
      <summary
        ref={trigger}
        aria-label={`Zoom level ${percent}%`}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : undefined}
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
      >
        {percent}% <Icon name="chevron" />
      </summary>
      <ul className="dk-zoom-options dk-nav-list">
        {[25, 50, 75, 100, 150, 200, 400].map((zoom) => (
          <li key={zoom}>
            <button
              type="button"
              className="dk-nav-button"
              aria-pressed={percent === zoom}
              onClick={() => {
                onZoom(zoom / 100);
                close(true);
              }}
            >
              {zoom}%
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="dk-nav-button"
            onClick={() => {
              onFit();
              close(true);
            }}
          >
            {fitLabel}
          </button>
        </li>
      </ul>
    </details>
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

function placements(frames: RootInfo[]): Placement[] {
  const gap = 96;
  const columns = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(frames.length))));
  const widths = Array.from({ length: columns }, (_, column) =>
    Math.max(
      0,
      ...frames
        .filter((_, i) => i % columns === column)
        .map((frame) => frame.width),
    ),
  );
  let y = 0;
  let rowHeight = 0;
  return frames.map((frame, i) => {
    const column = i % columns;
    if (!column && i) {
      y += rowHeight + gap;
      rowHeight = 0;
    }
    rowHeight = Math.max(rowHeight, frame.height);
    const x = widths
      .slice(0, column)
      .reduce((sum, width) => sum + width + gap, 0);
    return { frame, x: frame.x ?? x, y: frame.y ?? y };
  });
}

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

function pageBounds(positions: Placement[]): Bounds {
  return combinedBounds(positions.map((position) => boundsOf(position)));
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
  state,
  onState,
}: {
  page: PageInfo;
  placement: Placement;
  active: boolean;
  selected: boolean;
  selectedNested: NestedInfo[];
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  focused: boolean;
  state?: RenderState;
  onState: (state: RenderState) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const { frame, x, y } = placement;
  const selector = `${page.projectId}/${page.id}/${frame.id}`;
  useFrameState(ref, loaded || active, onState);
  const path = `/render/${selector}`;
  const crop = focused && selectedNested[0];
  const clipPath = crop
    ? `inset(${crop.y}px ${frame.width - crop.x - crop.width}px ${frame.height - crop.y - crop.height}px ${crop.x}px)`
    : undefined;
  return (
    <div
      className={active ? "dk-artboard is-active" : "dk-artboard"}
      style={{
        left: x,
        top: y,
        width: frame.width,
        height: frame.height,
        clipPath,
      }}
      data-artboard={frame.id}
    >
      {!focused && (
        <button
          type="button"
          className="dk-artboard-label"
          aria-pressed={selected}
          onClick={onSelect}
        >
          {frame.name} · {scaledDimensions(frame.width, frame.height)}
        </button>
      )}
      <iframe
        ref={ref}
        title={frame.name}
        src={path}
        loading={active ? "eager" : "lazy"}
        onLoad={() => setLoaded(true)}
        tabIndex={-1}
        width={frame.width}
        height={frame.height}
      />
      {!focused &&
        selectedNested.map((nested) => (
          <div
            key={nested.id}
            className="dk-nested-outline"
            style={{
              left: nested.x,
              top: nested.y,
              width: nested.width,
              height: nested.height,
            }}
          />
        ))}
      {state?.status === "error" && (
        <div className="dk-preview-error" aria-hidden="true">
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
type StudioExport = { files: ExportReport["files"]; errors: string[] };

async function requestExport(options: ExportRequest): Promise<StudioExport> {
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
      body: JSON.stringify({ ...options, reveal: true }),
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
      errors: [...errors, ...(data.warnings ?? [])],
    };
  } catch (error) {
    return {
      files: [],
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

function CopyButton({
  text,
  label,
  hint,
  className,
}: {
  text: string;
  label: string;
  hint: string;
  className: string;
}) {
  const tooltip = useId();
  const [feedback, setFeedback] = useState<{ text: string; message: string }>();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ text, message: "Copied" });
    } catch {
      setFeedback({ text, message: "Could not copy" });
    }
  }

  return (
    <div className="dk-copy">
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-describedby={tooltip}
        onClick={copy}
      >
        <Icon name="copy" />
      </button>
      <span
        id={tooltip}
        className="dk-copy-tooltip"
        role="tooltip"
        aria-live="polite"
      >
        {feedback?.text === text ? feedback.message : hint}
      </span>
    </div>
  );
}

function Inspector({
  panelRef,
  selectors,
  selectionReady,
  frame,
  nested,
  state,
  onOpenFrame,
  exporting,
  runExport,
}: {
  panelRef: RefObject<HTMLElement | null>;
  selectors: string[];
  selectionReady: boolean;
  frame: RootInfo;
  nested?: NestedInfo;
  state?: RenderState;
  onOpenFrame?: () => void;
  exporting: boolean;
  runExport: (options: ExportRequest) => Promise<StudioExport>;
}) {
  const [format, setFormat] = useState<ExportPreset["format"] | "">("");
  const [scale, setScale] = useState("1");
  const [result, setResult] = useState<StudioExport>();
  const [freshness, setFreshness] = useState<ExportStatus[] | null>();
  const selected = nested ?? frame;
  const declaration = selected.declaration;
  const sourceLocation =
    declaration &&
    `${declaration.file}:${declaration.line}:${declaration.column}`;
  const editorPath =
    declaration &&
    `${workspaceRoot}/${declaration.file}`
      .split("/")
      .map((part, index) =>
        index === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part),
      )
      .join("/");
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canExport) return;
    setResult(undefined);
    setResult(await runExport({ selectors, ...settings }));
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
    <aside
      className="dk-sidebar dk-inspector"
      aria-label="Inspector"
      ref={panelRef}
    >
      {multiple ? (
        <section className="dk-inspector-section">
          <h2 className="dk-panel-title">{selectors.length} frames selected</h2>
          {!selectionReady && (
            <p className="dk-muted">
              Some selected frames are loading or unavailable.
            </p>
          )}
        </section>
      ) : (
        <section className="dk-inspector-section">
          <h2 className="dk-panel-title">
            {nested ? "Nested frame" : "Frame"}
          </h2>
          <h3>{selected.name}</h3>
          {onOpenFrame && (
            <button
              className="dk-open-frame"
              type="button"
              onClick={onOpenFrame}
            >
              Open frame
            </button>
          )}
          <dl className="dk-properties">
            <div>
              <dt>Dimensions</dt>
              <dd className="dk-dimensions">
                <span>
                  <abbr title="Width">W</abbr> {selected.width}
                </span>
                <span>
                  <abbr title="Height">H</abbr> {selected.height}
                </span>
              </dd>
            </div>
            <div>
              <dt>Selector</dt>
              <dd className="dk-selector">
                <code>{selector}</code>
                <CopyButton
                  text={selector}
                  label="Copy frame selector"
                  hint="Copy the frame selector"
                  className="dk-selector-copy"
                />
              </dd>
            </div>
            {declaration && sourceLocation && editorPath && (
              <div>
                <dt>Source</dt>
                <dd className="dk-source">
                  <div className="dk-selector">
                    <code>{sourceLocation}</code>
                    <CopyButton
                      text={sourceLocation}
                      label="Copy source location"
                      hint="Copy the project-relative source location"
                      className="dk-selector-copy"
                    />
                  </div>
                  <a
                    className="dk-open-editor"
                    href={`vscode://file/${editorPath.replace(/^\//, "")}:${declaration.line}:${declaration.column}`}
                    title="Open in VS Code"
                  >
                    Open in editor
                  </a>
                </dd>
              </div>
            )}
            <div>
              <dt>Presets</dt>
              <dd>
                {selected.exports?.length
                  ? selected.exports
                      .map(
                        (preset) =>
                          `${preset.format.toUpperCase()} ${preset.scale}×`,
                      )
                      .join(", ")
                  : "Project default"}
              </dd>
            </div>
          </dl>
          {error && (
            <p className="dk-error" role="alert">
              {error}
            </p>
          )}
          {state?.status !== "ready" && !error && (
            <p className="dk-muted">Loading frame…</p>
          )}
        </section>
      )}
      <form
        id="dk-export"
        className="dk-inspector-section dk-export"
        onSubmit={submit}
      >
        <h3>Export</h3>
        <div className="dk-export-settings">
          <label>
            Format
            <select
              value={format}
              onChange={(event) => {
                const value = event.target.value;
                if (
                  value === "" ||
                  value === "png" ||
                  value === "jpeg" ||
                  value === "webp"
                )
                  setFormat(value);
              }}
            >
              <option value="">Presets</option>
              <option value="png">PNG</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
            </select>
          </label>
          <label>
            Scale
            <select
              disabled={!format}
              value={scale}
              onChange={(event) => setScale(event.target.value)}
            >
              <option value="1">1×</option>
              <option value="2">2×</option>
              <option value="3">3×</option>
              <option value="4">4×</option>
            </select>
          </label>
        </div>
        <div className="dk-export-actions">
          <button className="dk-export-button" disabled={!canExport}>
            <Icon name="export" />
            {exporting ? "Exporting…" : "Export selected"}
          </button>
          <CopyButton
            text={command}
            label="Copy CLI command"
            hint="Copy the CLI command for this export"
            className="dk-export-button"
          />
        </div>
        <div className="dk-export-result" role="status">
          {[...outputs].map(([path, { freshness, result }]) => (
            <div key={path} className="dk-export-output">
              <code title={path}>{path}</code>
              {result && (
                <span>
                  {result === "cached"
                    ? "Reused existing export"
                    : "Rendered new export"}
                </span>
              )}
              {freshness === "stale" ? (
                <span className="dk-export-stale">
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
            <p className="dk-error" key={i}>
              {message}
            </p>
          ))}
          {freshness === null && (
            <p className="dk-muted">Export freshness unavailable.</p>
          )}
          {freshness?.length === 0 && !outputs.size && (
            <p className="dk-muted">No exports yet.</p>
          )}
        </div>
      </form>
    </aside>
  );
}

function Studio() {
  const registry = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const frameList = useRef<HTMLElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const [exporting, setExporting] = useState(false);
  const [headerResult, setHeaderResult] = useState<{
    label: string;
    result: StudioExport;
  }>();
  const [report, setReport] = useState<RenderState>();
  const [renders, setRenders] = useState<Record<string, RenderState>>({});
  const [route, setRoute] = useState(readLocation);
  const { destination, selectors } = route;
  const selector = selectors.at(-1) ?? "";
  const home = destination === "home";
  const projectView = destination === "project";
  const overview = home || projectView;
  const focused = destination === "frame";
  const animation = useRef<number>(0);
  const [focusRequest, setFocusRequest] = useState<Bounds>();
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setDragging] = useState(false);
  const lastFit = useRef<string | undefined>(undefined);
  const drag = useRef<
    (Point & { view: View; frame?: string; moved: boolean }) | null
  >(null);
  const projects = report?.registry?.projects ?? [];
  const [projectId, pageId] = selector.split("/");
  const project = projects.find((item) => item.id === projectId) ?? projects[0];
  const pages = project?.pages ?? [];
  const page = pages.find((item) => item.id === pageId) ?? pages[0];
  const pageKey = page && `${page.projectId}/${page.id}`;
  const positions = useMemo(() => placements(page?.frames ?? []), [page]);
  const pageSelection = [...new Set(selectors)].filter((key) => {
    const parts = key.split("/");
    return (
      (parts.length === 3 || parts.length === 4) &&
      key.startsWith(`${pageKey}/`) &&
      positions.some(({ frame }) => frame.id === parts[2])
    );
  });
  if (route.legacy && !pageSelection.length && positions.length)
    pageSelection.push(`${pageKey}/${positions[0].frame.id}`);
  const frameKey = pageSelection.at(-1);
  const [, , requestedRoot, nestedId] = frameKey?.split("/") ?? [];
  const active = positions.find(({ frame }) => frame.id === requestedRoot);
  const activeKey = active && `${pageKey}/${active.frame.id}`;
  const activeState = activeKey ? renders[activeKey] : undefined;
  const selectedNested = activeState?.nested?.find(({ id }) => id === nestedId);
  const selectedKeys = focused ? (frameKey ? [frameKey] : []) : pageSelection;
  const selectionReady = selectedKeys.every((key) => {
    const [project, page, frame, nested] = key.split("/");
    const state = renders[`${project}/${page}/${frame}`];
    return (
      state?.status === "ready" &&
      (!nested ||
        state.nested?.some(
          ({ id, exportError }) => id === nested && !exportError,
        ))
    );
  });
  const context = frameKey ?? pageKey ?? project?.id ?? "";
  const fitLabel =
    selectedKeys.length > 1
      ? "Fit selected frames"
      : active
        ? "Fit selected frame"
        : "Fit page";
  const visiblePositions = focused ? (active ? [active] : []) : positions;
  useFrameState(registry, true, setReport);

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
        activeState?.status === "ready" &&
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

  async function exportFromHeader() {
    if (!exportScope || exporting) return;
    setHeaderResult(undefined);
    const result = await runExport(exportScope);
    setHeaderResult({
      label: exportName ? `Export · ${exportName}` : exportLabel,
      result,
    });
  }

  function stopAnimation() {
    cancelAnimationFrame(animation.current);
    animation.current = 0;
  }

  useEffect(() => stopAnimation, []);

  function fit(bounds: Bounds, { page = false, animate = false } = {}) {
    const element = canvas.current;
    if (!element || bounds.width <= 0 || bounds.height <= 0) return;
    let top = 62;
    const padding = 26;
    let left = padding;
    let right = element.clientWidth - padding;
    let bottom = element.clientHeight - 52;
    for (const panel of [frameList.current, inspector.current]) {
      if (!panel) continue;
      // On narrow screens the panels leave room above them instead of between them.
      if (panel.offsetTop > element.clientHeight / 2) {
        top = 72;
        bottom = Math.min(bottom, panel.offsetTop - 12);
      } else if (panel === frameList.current)
        left = panel.offsetLeft + panel.offsetWidth + padding;
      else right = panel.offsetLeft - padding;
    }
    const fitScale = Math.min(
      (right - left) / bounds.width,
      (bottom - top) / bounds.height,
    );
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
    stopAnimation();
    if (
      !animate ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setView(target);
      return;
    }
    const start = performance.now();
    const duration = 320;
    function step(now: number) {
      const progress = Math.max(0, Math.min((now - start) / duration, 1));
      if (progress === 1) {
        setView(target);
        animation.current = 0;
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
    if (focusRequest) fit(focusRequest, { animate: true });
  }, [focusRequest]);

  useLayoutEffect(() => {
    const fitKey = focused
      ? `frame/${activeKey}/${selectedNested?.id ?? ""}`
      : `${destination}/${pageKey}`;
    if (lastFit.current === fitKey) return;
    lastFit.current = fitKey;
    if (overview || !positions.length) return;
    if (
      active &&
      (focused || (route.legacy && selector.split("/").length >= 3))
    )
      fit(boundsOf(active, selectedNested));
    else if (!focused) fit(pageBounds(positions), { page: true });
  }, [
    destination,
    overview,
    focused,
    pageKey,
    activeKey,
    active,
    positions,
    selector,
    route.legacy,
    selectedNested,
  ]);

  useEffect(() => {
    const restore = () => {
      stopAnimation();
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
    for (const key of typeof next === "string" ? [next] : next) {
      if (key) url.searchParams.append("frame", key);
    }
    if (url.href === location.href) return;
    if (view !== destination) stopAnimation();
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    setRoute(readLocation());
  }

  function zoom(factor: number, absolute = false) {
    stopAnimation();
    const point = {
      x: (canvas.current?.clientWidth ?? 0) / 2,
      y: (canvas.current?.clientHeight ?? 0) / 2,
    };
    setView((previous) =>
      zoomAt(previous, absolute ? factor / previous.scale : factor, point),
    );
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
    const [project, page, root, nested] = key.split("/");
    const position = positions.find(({ frame }) => frame.id === root);
    const detail = renders[`${project}/${page}/${root}`]?.nested?.find(
      ({ id }) => id === nested,
    );
    return position && boundsOf(position, detail);
  }

  function fitSelection() {
    if (selectedKeys.length) {
      const bounds = selectedKeys
        .map(boundsForFrame)
        .filter((item) => item !== undefined);
      if (bounds.length) fit(combinedBounds(bounds));
    } else if (!focused && positions.length)
      fit(pageBounds(positions), { page: true });
  }

  function selectOnPage(
    key: string | undefined,
    event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean },
  ) {
    if (!pageKey) return;
    stopAnimation();
    let next = key ? [key] : [];
    if (key && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      next = pageSelection.includes(key)
        ? pageSelection.filter((selected) => selected !== key)
        : [...pageSelection, key];
    } else if (key) {
      setFocusRequest(boundsForFrame(key));
    }
    navigate("page", next.length ? next : pageKey, true);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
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
        setView((previous) => ({ ...previous, x: previous.x + pan }));
        break;
      case "ArrowRight":
        setView((previous) => ({ ...previous, x: previous.x - pan }));
        break;
      case "ArrowUp":
        setView((previous) => ({ ...previous, y: previous.y + pan }));
        break;
      case "ArrowDown":
        setView((previous) => ({ ...previous, y: previous.y - pan }));
        break;
      default:
        return;
    }
    stopAnimation();
    event.preventDefault();
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as Element;
    if (target.closest("button")) return;
    stopAnimation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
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
    start.moved = true;
    setDragging(true);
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
      start.moved ||
      focused
    )
      return;
    selectOnPage(start.frame ? `${pageKey}/${start.frame}` : undefined, event);
  }

  function frameItems(destination: "page" | "frame") {
    const select = (key: string, event: MouseEvent<HTMLButtonElement>) => {
      if (destination === "page") selectOnPage(key, event);
      else navigate("frame", key);
    };
    const open = (key: string, event: MouseEvent<HTMLButtonElement>) => {
      if (
        destination === "page" &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey
      )
        navigate("frame", key);
    };
    return positions.map(({ frame }) => {
      const key = `${pageKey}/${frame.id}`;
      const state = renders[key];
      return (
        <li key={key}>
          <button
            className="dk-nav-button"
            aria-current={key === frameKey ? "true" : undefined}
            aria-pressed={
              destination === "page" ? selectedKeys.includes(key) : undefined
            }
            onClick={(event) => select(key, event)}
            onDoubleClick={(event) => open(key, event)}
          >
            <Icon name={state?.status === "error" ? "warning" : "frame"} />
            <span>{frame.name}</span>
          </button>
          {!!state?.nested?.length && (
            <ul className="dk-nav-list dk-nested-list">
              {state.nested.map((nested) => {
                const nestedKey = `${key}/${nested.id}`;
                return (
                  <li key={nested.id}>
                    <button
                      className="dk-nav-button"
                      aria-current={nestedKey === frameKey ? "true" : undefined}
                      aria-pressed={
                        destination === "page"
                          ? selectedKeys.includes(nestedKey)
                          : undefined
                      }
                      onClick={(event) => select(nestedKey, event)}
                      onDoubleClick={(event) => open(nestedKey, event)}
                    >
                      <Icon name="frame" />
                      <span>{nested.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      );
    });
  }

  return (
    <div className="dk-shell">
      <iframe ref={registry} src="/registry" title="Design registry" hidden />
      <header className="dk-topbar">
        <button
          type="button"
          className="dk-wordmark"
          aria-current={home ? "page" : undefined}
          aria-label="Designkit Studio"
          onClick={() => navigate("home", "")}
        >
          <span aria-hidden="true" className="dk-logo">
            <i />
          </span>
          <span className="dk-brand-name">designkit</span>{" "}
          <span className="dk-brand-edition">studio</span>
        </button>
        {!home && (
          <nav className="dk-navigation" aria-label="Design navigation">
            <NavigationButton
              kind="project"
              name={project?.name}
              current={projectView}
              onNavigate={() => navigate("project", context)}
            >
              {projects.length
                ? projects.map((item) => (
                    <li key={item.id}>
                      <button
                        className="dk-nav-button"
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
                      </button>
                    </li>
                  ))
                : undefined}
            </NavigationButton>
            {!projectView && (
              <NavigationButton
                kind="page"
                name={page?.name}
                current={destination === "page"}
                onNavigate={() =>
                  navigate(
                    "page",
                    destination === "page" && selectedKeys.length
                      ? selectedKeys
                      : context,
                  )
                }
              >
                {pages.length
                  ? pages.map((item) => (
                      <li key={item.id}>
                        <button
                          className="dk-nav-button"
                          aria-current={
                            item.id === page?.id ? "true" : undefined
                          }
                          onClick={() =>
                            navigate(
                              "page",
                              item.id === page?.id
                                ? context
                                : `${item.projectId}/${item.id}`,
                            )
                          }
                        >
                          <Icon name="page" />
                          <span>{item.name}</span>
                        </button>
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
        <button
          className="dk-header-export dk-export-button"
          type="button"
          title={`${exportName ? `Export ${exportName}` : exportLabel} using configured presets`}
          disabled={!exportScope || exporting}
          onClick={exportFromHeader}
        >
          {exporting ? "Exporting…" : exportLabel}
        </button>
        {headerResult && (
          <div className="dk-header-export-result">
            <button
              type="button"
              aria-label="Dismiss export result"
              onClick={() => setHeaderResult(undefined)}
            >
              ×
            </button>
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
                <p className="dk-error" key={i}>
                  {error}
                </p>
              ))}
            </div>
          </div>
        )}
      </header>
      <main className={overview ? "dk-workspace dk-overview" : "dk-workspace"}>
        {report?.registry?.errors.length || report?.error ? (
          <div className="dk-diagnostics">
            {report.registry?.errors.map((error, i) => (
              <p key={i} className="dk-error" role="alert">
                {error.source && <strong>{error.source}</strong>}
                {error.message}
              </p>
            ))}
            {report.error && (
              <p className="dk-error" role="alert">
                {report.error}
              </p>
            )}
          </div>
        ) : null}
        {overview ? (
          <>
            <h1>{home ? "Projects" : (project?.name ?? "Project")}</h1>
            {(home ? projects : pages).length ? (
              <ul className="dk-overview-list">
                {home
                  ? projects.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => navigate("project", item.id)}
                        >
                          <Icon name="project" />
                          <span>
                            <strong>{item.name}</strong>
                            <small>
                              {item.pages.length}{" "}
                              {item.pages.length === 1 ? "page" : "pages"}
                            </small>
                          </span>
                        </button>
                      </li>
                    ))
                  : pages.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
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
                        </button>
                      </li>
                    ))}
              </ul>
            ) : (
              <p className="dk-muted">
                {!report
                  ? "Loading designs…"
                  : home
                    ? "No projects found"
                    : "No pages in this project"}
              </p>
            )}
          </>
        ) : (
          <>
            <div
              className="dk-canvas"
              data-focused={focused || undefined}
              style={
                focused
                  ? undefined
                  : { backgroundPosition: `${view.x}px ${view.y}px` }
              }
              ref={canvas}
              tabIndex={0}
              role="region"
              aria-label="Design canvas. Arrow keys pan, plus and minus zoom, and zero fits the selected frame."
              data-dragging={isDragging || undefined}
              onKeyDown={keyDown}
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onDoubleClick={(event) => {
                if (
                  focused ||
                  !pageKey ||
                  event.shiftKey ||
                  event.metaKey ||
                  event.ctrlKey
                )
                  return;
                const artboard = document
                  .elementFromPoint(event.clientX, event.clientY)
                  ?.closest<HTMLElement>("[data-artboard]")?.dataset.artboard;
                if (artboard) navigate("frame", `${pageKey}/${artboard}`);
              }}
            >
              {page && visiblePositions.length ? (
                <div
                  className="dk-world"
                  style={
                    {
                      transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
                      "--canvas-scale": view.scale,
                      "--artboard-outline": `${1.5 / view.scale}px`,
                    } as React.CSSProperties
                  }
                >
                  {visiblePositions.map((position) => {
                    const key = `${page.projectId}/${page.id}/${position.frame.id}`;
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
                        state={renders[key]}
                        selectedNested={nested}
                        onSelect={(event) => selectOnPage(key, event)}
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
                <div className="dk-canvas-empty">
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
            </div>
            <div className="dk-canvas-toolbar" aria-label="Canvas controls">
              <button
                type="button"
                title="Zoom out (−)"
                aria-label="Zoom out"
                onClick={() => zoom(1 / 1.2)}
                disabled={!visiblePositions.length}
              >
                <Icon name="minus" />
              </button>
              <ZoomMenu
                scale={view.scale}
                disabled={!visiblePositions.length}
                onZoom={(scale) => zoom(scale, true)}
                onFit={fitSelection}
                fitLabel={fitLabel}
              />
              <button
                type="button"
                title="Zoom in (+)"
                aria-label="Zoom in"
                onClick={() => zoom(1.2)}
                disabled={!visiblePositions.length}
              >
                <Icon name="plus" />
              </button>
              <button
                type="button"
                title={`${fitLabel} (0)`}
                aria-label={fitLabel}
                onClick={fitSelection}
                disabled={!visiblePositions.length}
              >
                <Icon name="fit" />
              </button>
            </div>
          </>
        )}
        {destination === "page" && page && (
          <nav
            className="dk-sidebar dk-frames"
            aria-labelledby="dk-frames-heading"
            ref={frameList}
          >
            <h2
              id="dk-frames-heading"
              className="dk-panel-title"
              title="Shift-click or Ctrl/Command-click to select multiple frames"
            >
              Frames
            </h2>
            <ul className="dk-nav-list">{frameItems("page")}</ul>
          </nav>
        )}
        {!overview && page && active && (
          <Inspector
            key={selectedKeys.join(",")}
            panelRef={inspector}
            selectors={selectedKeys}
            selectionReady={selectionReady}
            frame={active.frame}
            nested={selectedNested}
            state={activeState}
            exporting={exporting}
            runExport={runExport}
            onOpenFrame={
              !focused && frameKey && selectedKeys.length === 1
                ? () => navigate("frame", frameKey)
                : undefined
            }
          />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("app")!).render(<Studio />);
