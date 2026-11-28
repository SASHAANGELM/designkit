import { useEffect, useMemo, useRef, useState } from "react";
import type {
  FormEvent,
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  RefObject,
} from "react";
import { createRoot } from "react-dom/client";
import type { ExportPreset } from "./definitions.js";
import type {
  Diagnostic,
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
type IconName =
  | "frame"
  | "project"
  | "page"
  | "minus"
  | "plus"
  | "fit"
  | "export"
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
  minus: <path d="M4 10h12" />,
  plus: <path d="M4 10h12m-6-6v12" />,
  fit: <path d="M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4" />,
  export: <path d="M10 3v10M6 9l4 4 4-4M4 14v3h12v-3" />,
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

function pageBounds(positions: Placement[]): Bounds {
  const x = Math.min(...positions.map((position) => position.x));
  const y = Math.min(...positions.map((position) => position.y));
  return {
    x,
    y,
    width: Math.max(...positions.map(({ x, frame }) => x + frame.width)) - x,
    height: Math.max(...positions.map(({ y, frame }) => y + frame.height)) - y,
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
  selectedNested,
  state,
  onState,
}: {
  page: PageInfo;
  placement: Placement;
  active: boolean;
  selectedNested?: NestedInfo;
  state?: RenderState;
  onState: (state: RenderState) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const { frame, x, y } = placement;
  const selector = `${page.projectId}/${page.id}/${frame.id}`;
  useFrameState(ref, loaded || active, onState);
  const path = `/render/${selector}`;
  return (
    <div
      className={active ? "dk-artboard is-active" : "dk-artboard"}
      style={{ left: x, top: y, width: frame.width, height: frame.height }}
      data-artboard={frame.id}
    >
      <div className="dk-artboard-label" aria-hidden="true">
        {frame.name} · {scaledDimensions(frame.width, frame.height)}
      </div>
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
      {selectedNested && (
        <div
          className="dk-nested-outline"
          style={{
            left: selectedNested.x,
            top: selectedNested.y,
            width: selectedNested.width,
            height: selectedNested.height,
          }}
        />
      )}
      {state?.status === "error" && (
        <div className="dk-preview-error" aria-hidden="true">
          <Icon name="warning" />
        </div>
      )}
    </div>
  );
}

function Inspector({
  page,
  frame,
  nested,
  state,
  exportFormat,
}: {
  page?: PageInfo;
  frame?: RootInfo;
  nested?: NestedInfo;
  state?: RenderState;
  exportFormat: RefObject<HTMLSelectElement | null>;
}) {
  const [format, setFormat] = useState<ExportPreset["format"] | "">("");
  const [scale, setScale] = useState("1");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ files: string[]; errors: string[] }>();
  const selected = nested ?? frame;
  const selector =
    page &&
    frame &&
    [page.projectId, page.id, frame.id, nested?.id].filter(Boolean).join("/");
  const error = state?.error ?? nested?.exportError;
  const canExport = selector && state?.status === "ready" && !error && !busy;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canExport) return;
    setBusy(true);
    setResult(undefined);
    const token = document.querySelector<HTMLMetaElement>(
      'meta[name="designkit-token"]',
    )?.content;
    try {
      const response = await fetch("/api/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-designkit-token": token ?? "",
        },
        body: JSON.stringify({
          selector,
          overwrite,
          ...(format ? { format, scale: Number(scale) } : {}),
        }),
      });
      const data = (await response.json()) as {
        files?: { path: string }[];
        errors?: Diagnostic[];
      };
      const files = data.files?.map((file) => file.path) ?? [];
      const errors = data.errors?.map((item) => item.message) ?? [];
      if (!response.ok && !errors.length)
        errors.push(`Export failed (HTTP ${response.status}).`);
      setResult({ files, errors });
    } catch (error) {
      setResult({
        files: [],
        errors: [error instanceof Error ? error.message : String(error)],
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="dk-inspector" aria-label="Inspector">
      {!selected ? (
        <p className="dk-empty">Select a frame to view its details.</p>
      ) : (
        <>
          <section className="dk-inspector-section">
            <h2 className="dk-panel-title">
              {nested ? "Nested frame" : "Frame"}
            </h2>
            <h3>{selected.name}</h3>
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
                <dd>
                  <code>{selector}</code>
                </dd>
              </div>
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
          <form className="dk-inspector-section dk-export" onSubmit={submit}>
            <h3>Export</h3>
            <div className="dk-export-settings">
              <label>
                Format
                <select
                  ref={exportFormat}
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
            <label className="dk-checkbox">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(event) => setOverwrite(event.target.checked)}
              />{" "}
              Replace existing exports
            </label>
            <button className="dk-export-button" disabled={!canExport}>
              <Icon name="export" />
              {busy ? "Exporting…" : "Export selected"}
            </button>
            {result && (
              <div className="dk-export-result" role="status">
                {result.files.map((path) => (
                  <code key={path}>{path}</code>
                ))}
                {result.errors.map((message, i) => (
                  <p className="dk-error" key={i}>
                    {message}
                  </p>
                ))}
              </div>
            )}
          </form>
          <section className="dk-inspector-section dk-source">
            <h2 className="dk-panel-title">Source</h2>
            <code>{page?.source}</code>
          </section>
        </>
      )}
    </aside>
  );
}

function Studio() {
  const registry = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const exportFormat = useRef<HTMLSelectElement>(null);
  const [report, setReport] = useState<RenderState>();
  const [renders, setRenders] = useState<Record<string, RenderState>>({});
  const [selection, setSelection] = useState(
    () => new URLSearchParams(location.search).get("frame") ?? "",
  );
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setDragging] = useState(false);
  const initialFit = useRef(false);
  const drag = useRef<
    (Point & { view: View; frame?: string; moved: boolean }) | null
  >(null);
  const projects = report?.registry?.projects ?? [];
  const [projectId, pageId, frameId, nestedId] = selection.split("/");
  const project = projects.find((item) => item.id === projectId) ?? projects[0];
  const pages = project?.pages ?? [];
  const page = pages.find((item) => item.id === pageId) ?? pages[0];
  const positions = useMemo(() => placements(page?.frames ?? []), [page]);
  const requestedRoot =
    page?.projectId === projectId && page.id === pageId ? frameId : undefined;
  const active =
    positions.find(({ frame }) => frame.id === requestedRoot) ?? positions[0];
  const activeKey =
    page && active && `${page.projectId}/${page.id}/${active.frame.id}`;
  const activeState = activeKey ? renders[activeKey] : undefined;
  const selectedNested =
    active?.frame.id === requestedRoot
      ? activeState?.nested?.find(({ id }) => id === nestedId)
      : undefined;
  useFrameState(registry, true, setReport);

  function fit(bounds: Bounds, alignTopLeft = false) {
    const element = canvas.current;
    if (!element || bounds.width <= 0 || bounds.height <= 0) return;
    const scale = scaleInRange(
      Math.min(
        (element.clientWidth - 52) / bounds.width,
        (element.clientHeight - 114) / bounds.height,
        1,
      ),
    );
    setView({
      scale,
      x:
        (alignTopLeft ? 26 : (element.clientWidth - bounds.width * scale) / 2) -
        bounds.x * scale,
      y:
        (alignTopLeft
          ? 62
          : (element.clientHeight - bounds.height * scale) / 2 - 10) -
        bounds.y * scale,
    });
  }

  useEffect(() => {
    if (active && !initialFit.current) {
      initialFit.current = true;
      if (requestedRoot) fit(boundsOf(active));
      else fit(pageBounds(positions), true);
    }
  }, [active, positions, requestedRoot]);

  function navigate(selector: string) {
    setSelection(selector);
    const url = new URL(location.href);
    url.searchParams.set("frame", selector);
    history.replaceState(null, "", url);
  }

  function select(
    nextPage: PageInfo,
    position?: Placement,
    nested?: NestedInfo,
    fitFrame = true,
  ) {
    navigate(
      [nextPage.projectId, nextPage.id, position?.frame.id, nested?.id]
        .filter(Boolean)
        .join("/"),
    );
    if (fitFrame && position) fit(boundsOf(position, nested));
  }

  function zoom(factor: number) {
    const point = {
      x: (canvas.current?.clientWidth ?? 0) / 2,
      y: (canvas.current?.clientHeight ?? 0) / 2,
    };
    setView((previous) => zoomAt(previous, factor, point));
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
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
  }, []);

  function fitSelection() {
    if (active) fit(boundsOf(active, selectedNested));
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
    event.preventDefault();
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as Element;
    if (target.closest("button")) return;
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
    if (event.type === "pointerup" && page && start?.frame && !start.moved) {
      const position = positions.find(({ frame }) => frame.id === start.frame);
      if (position) select(page, position, undefined, false);
    }
  }

  return (
    <div className="dk-shell">
      <iframe ref={registry} src="/registry" title="Design registry" hidden />
      <header className="dk-topbar">
        <div className="dk-wordmark">
          <span aria-hidden="true" className="dk-logo">
            <i />
            <i />
            <i />
            <i />
          </span>
          Designkit
        </div>
        <div className="dk-breadcrumb">
          <span aria-hidden="true">/</span> {project?.name ?? "Studio"}
          {page && (
            <>
              {" "}
              <span aria-hidden="true">/</span> {page.name}
            </>
          )}
        </div>
        <button
          className="dk-header-export dk-export-button"
          type="button"
          disabled={!active}
          onClick={() => exportFormat.current?.focus()}
        >
          Export
        </button>
      </header>
      <nav className="dk-navigation" aria-label="Design navigation">
        <h2 className="dk-panel-title">Projects</h2>
        <ul className="dk-nav-list">
          {projects.map((item) => (
            <li key={item.id}>
              <button
                className="dk-nav-button"
                aria-current={item.id === project?.id ? "true" : undefined}
                onClick={() => {
                  navigate(item.id);
                  const nextPositions = placements(item.pages[0]?.frames ?? []);
                  if (nextPositions.length)
                    fit(pageBounds(nextPositions), true);
                }}
              >
                <Icon name="project" />
                <span>{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {project && (
          <>
            <h2 className="dk-panel-title dk-frames-title">Pages</h2>
            <ul className="dk-nav-list">
              {pages.map((item) => (
                <li key={item.id}>
                  <button
                    className="dk-nav-button"
                    aria-current={item.id === page?.id ? "page" : undefined}
                    onClick={() => {
                      const nextPositions = placements(item.frames);
                      select(item);
                      if (nextPositions.length)
                        fit(pageBounds(nextPositions), true);
                    }}
                  >
                    <Icon name="page" />
                    <span>{item.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {report?.registry?.errors.map((error, i) => (
          <p key={i} className="dk-error dk-nav-error" role="alert">
            {error.source && <strong>{error.source}</strong>}
            {error.message}
          </p>
        ))}
        {report?.error && (
          <p className="dk-error dk-nav-error" role="alert">
            {report.error}
          </p>
        )}
        {page && (
          <>
            <h2 className="dk-panel-title dk-frames-title">Frames</h2>
            <ul className="dk-nav-list">
              {positions.map((position) => {
                const { frame } = position;
                const state =
                  renders[`${page.projectId}/${page.id}/${frame.id}`];
                const isActive = frame.id === active?.frame.id;
                return (
                  <li key={frame.id}>
                    <button
                      className="dk-nav-button"
                      aria-current={
                        isActive && !selectedNested ? "true" : undefined
                      }
                      onClick={() => select(page, position)}
                    >
                      <Icon
                        name={state?.status === "error" ? "warning" : "frame"}
                      />
                      <span>{frame.name}</span>
                    </button>
                    {state?.nested?.length ? (
                      <ul className="dk-nav-list dk-nested-list">
                        {state.nested.map((nested) => (
                          <li key={nested.id}>
                            <button
                              className="dk-nav-button"
                              aria-current={
                                isActive && selectedNested?.id === nested.id
                                  ? "true"
                                  : undefined
                              }
                              onClick={() => select(page, position, nested)}
                            >
                              <Icon name="frame" />
                              <span>{nested.name}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </nav>
      <main className="dk-workspace">
        <div
          className="dk-canvas"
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
        >
          {page && positions.length ? (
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
              {positions.map((position) => {
                const key = `${page.projectId}/${page.id}/${position.frame.id}`;
                const isActive = key === activeKey;
                return (
                  <Preview
                    key={key}
                    page={page}
                    placement={position}
                    active={isActive}
                    state={renders[key]}
                    selectedNested={isActive ? selectedNested : undefined}
                    onState={(state) =>
                      setRenders((previous) => ({ ...previous, [key]: state }))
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
            disabled={!active}
          >
            <Icon name="minus" />
          </button>
          <output aria-label="Zoom level">
            {Number((view.scale * 100).toFixed(1))}%
          </output>
          <button
            type="button"
            title="Zoom in (+)"
            aria-label="Zoom in"
            onClick={() => zoom(1.2)}
            disabled={!active}
          >
            <Icon name="plus" />
          </button>
          <button
            type="button"
            title="Fit selected frame (0)"
            aria-label="Fit selected frame"
            onClick={fitSelection}
            disabled={!active}
          >
            <Icon name="fit" />
          </button>
        </div>
      </main>
      <Inspector
        key={`${activeKey}/${selectedNested?.id}`}
        page={page}
        frame={active?.frame}
        nested={selectedNested}
        state={activeState}
        exportFormat={exportFormat}
      />
    </div>
  );
}

createRoot(document.getElementById("app")!).render(<Studio />);
