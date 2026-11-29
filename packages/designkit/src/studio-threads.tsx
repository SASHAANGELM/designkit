import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { formatAgentBrief } from "./agent-brief.js";
import { agentThreadLimit, commentTextLimit } from "./thread-types.js";
import type {
  AgentThreadSelection,
  AgentLauncherStatus,
  ThreadAnchor,
  ThreadChange,
  ThreadRequest,
  DesignThread,
} from "./thread-types.js";
import { Button } from "./studio-ui/button.js";

async function threadRequest(request: ThreadRequest, signal?: AbortSignal) {
  const response = await fetch("/api/threads", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-designkit-token":
        document.querySelector<HTMLMetaElement>('meta[name="designkit-token"]')
          ?.content ?? "",
    },
    body: JSON.stringify(request),
    signal,
  });
  const data = (await response.json()) as {
    threads?: DesignThread[];
    thread?: DesignThread;
    launcher?: AgentLauncherStatus;
    errors?: { message: string }[];
  };
  if (!response.ok)
    throw new Error(data.errors?.[0]?.message ?? "Could not load threads.");
  return data;
}

export function useStudioThreads(open: boolean) {
  const [threads, setThreads] = useState<DesignThread[]>();
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [launcher, setLauncher] = useState<AgentLauncherStatus>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!open || busy) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const data = await threadRequest({ action: "list" }, controller.signal);
        if (controller.signal.aborted) return;
        setThreads((previous) =>
          JSON.stringify(previous) === JSON.stringify(data.threads)
            ? previous
            : data.threads,
        );
        setLauncher((previous) =>
          previous?.name === data.launcher?.name &&
          previous?.running === data.launcher?.running &&
          previous?.error === data.launcher?.error
            ? previous
            : data.launcher,
        );
        setListError("");
      } catch (error) {
        if (!controller.signal.aborted)
          setListError(error instanceof Error ? error.message : String(error));
      } finally {
        if (!controller.signal.aborted)
          timer = window.setTimeout(() => void load(), 2000);
      }
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, reload, busy]);

  async function act(
    request:
      ThreadChange | { action: "launch"; threads: AgentThreadSelection[] },
  ) {
    setBusy(true);
    setActionError("");
    try {
      return await threadRequest(request);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(request: ThreadChange) {
    const data = await act(request);
    const thread = data?.thread;
    if (thread)
      setThreads((previous = []) =>
        previous.some((item) => item.id === thread.id)
          ? previous.map((item) => (item.id === thread.id ? thread : item))
          : [...previous, thread],
      );
    return thread;
  }

  async function launch(threads: AgentThreadSelection[]) {
    const data = await act({ action: "launch", threads });
    if (!data?.launcher) return false;
    setLauncher(data.launcher);
    return true;
  }

  function refresh() {
    setActionError("");
    setListError("");
    setReload((previous) => previous + 1);
  }
  return {
    threads,
    error: actionError || listError,
    busy,
    save,
    refresh,
    launcher,
    launch,
  };
}

type ThreadContext = {
  label: string;
  warning?: string;
  source?: string;
  nearby?: string;
  point?: { x: number; y: number };
};

type Point = { x: number; y: number };
type ElementRef = RefObject<HTMLElement | null>;

export function ThreadsPanel({
  threads,
  selected,
  draft,
  placing,
  moving,
  store,
  describe,
  onClose,
  onPlace,
  onMove,
  onSelect,
  onCancelDraft,
  onSaved,
  viewport,
  sidebar,
  inspector,
  screenPoint,
}: {
  threads: DesignThread[];
  selected?: DesignThread;
  draft?: ThreadAnchor;
  placing: boolean;
  moving: boolean;
  store: ReturnType<typeof useStudioThreads>;
  describe: (anchor: ThreadAnchor, includeNearby?: boolean) => ThreadContext;
  onClose: () => void;
  onPlace: () => void;
  onMove: () => void;
  onSelect: (thread?: DesignThread) => void;
  onCancelDraft: () => void;
  onSaved: (thread: DesignThread) => void;
  viewport: ElementRef;
  sidebar: ElementRef;
  inspector: ElementRef;
  screenPoint?: Point;
}) {
  const [feedback, setFeedback] = useState("");
  const [popupFeedback, setPopupFeedback] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [launchItems, setLaunchItems] = useState<DesignThread[]>();
  const [launchFromPopup, setLaunchFromPopup] = useState(false);
  const anchor = draft ?? selected?.anchor;
  const open = threads.filter(({ status }) => status === "open");
  const checkedOpen = open.filter(({ id }) => checked.includes(id));
  const latest =
    selected && store.threads?.find(({ id }) => id === selected.id);
  const stale = Boolean(
    selected &&
    store.threads &&
    (!latest || latest.revision !== selected.revision),
  );
  if (launchFromPopup && launchItems && launchItems[0].id !== selected?.id)
    setLaunchItems(undefined);
  const launchChanged = launchItems?.some(
    (item) =>
      !store.threads?.some(
        ({ id, revision, conversationRevision, status }) =>
          id === item.id &&
          revision === item.revision &&
          conversationRevision === item.conversationRevision &&
          status === "open",
      ),
  );
  const launcher = store.launcher;

  function select(thread?: DesignThread) {
    setPopupFeedback("");
    if (launchFromPopup) setLaunchItems(undefined);
    onSelect(thread);
  }

  async function copy(items: DesignThread[], report = setFeedback) {
    try {
      await navigator.clipboard.writeText(
        formatAgentBrief(items, ({ anchor }) => describe(anchor, true)),
      );
      report("Agent brief copied.");
    } catch {
      report("Could not copy the agent brief.");
    }
  }

  async function launch(items: DesignThread[]) {
    const started = await store.launch(
      items.map(({ id, revision, conversationRevision, anchor }) => {
        const { source, nearby } = describe(anchor, true);
        return {
          id,
          revision,
          conversationRevision,
          source: source?.slice(0, 240),
          nearby: nearby?.slice(0, 160),
        };
      }),
    );
    if (started) {
      setLaunchItems(undefined);
      (launchFromPopup ? setPopupFeedback : setFeedback)(
        `Started ${launcher?.name}.`,
      );
    }
  }

  const confirmLaunch = launchItems && (
    <div
      className="grid gap-2 rounded-md border border-solid border-studio-border p-2"
      role="group"
      aria-label="Confirm agent launch"
    >
      <p className="m-0 font-semibold">
        Open {launcher?.name} with {launchItems.length}{" "}
        {launchItems.length === 1 ? "thread" : "threads"}?
      </p>
      <ul className="m-0 grid gap-1 ps-5">
        {launchItems.map(({ id, anchor, text }) => (
          <li key={id} className="break-words">
            {describe(anchor).label} · {text}
          </li>
        ))}
      </ul>
      {launchChanged && (
        <p className="m-0">
          A thread changed. Review the latest threads and select them again.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          disabled={store.busy || launcher?.running || launchChanged}
          onClick={() => void launch(launchItems)}
        >
          Start agent
        </Button>
        <Button
          variant="ghost"
          disabled={store.busy}
          onClick={() => setLaunchItems(undefined)}
        >
          Cancel
        </Button>
      </div>
    </div>
  );

  function threadRows(items: DesignThread[]) {
    return (
      <ul className="m-0 grid grid-cols-1 list-none gap-1 p-0">
        {items.map((thread) => (
          <li key={thread.id} className="flex min-w-0 items-center gap-1">
            {thread.status === "open" && (
              <input
                type="checkbox"
                aria-label={`Select thread ${threads.indexOf(thread) + 1}`}
                checked={checked.includes(thread.id)}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  setChecked((ids) =>
                    enabled
                      ? [...ids, thread.id]
                      : ids.filter((id) => id !== thread.id),
                  );
                }}
              />
            )}
            <Button
              variant="ghost"
              className="flex min-h-6 min-w-0 flex-1 justify-start gap-2 overflow-hidden px-1 text-left aria-current:bg-studio-accent-surface"
              aria-current={
                thread.id === selected?.id && !draft ? "true" : undefined
              }
              disabled={store.busy}
              onClick={() => select(thread)}
            >
              <span>{threads.indexOf(thread) + 1}</span>
              <span className="min-w-0 flex-1 truncate">
                {thread.text || thread.replies[0]?.text || "Empty thread"}
              </span>
              {thread.replies.length > 0 && (
                <small
                  aria-label={`${thread.replies.length} ${thread.replies.length === 1 ? "reply" : "replies"}`}
                  className="ms-auto tabular-nums"
                >
                  {thread.replies.length}
                </small>
              )}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="dk-threads-title"
      className="grid min-h-0 flex-1 grid-cols-1 content-start gap-2 overflow-x-hidden overflow-y-auto border-0 border-t border-solid border-studio-border px-1 pt-2"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !store.busy) {
          event.stopPropagation();
          if (launchItems) setLaunchItems(undefined);
          else if (draft || placing) onCancelDraft();
          else onClose();
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="dk-threads-title" className="m-0 text-[13px] font-semibold">
          Threads
        </h2>
        <Button
          variant="plain"
          aria-label="Close threads"
          disabled={store.busy}
          onClick={onClose}
        >
          ×
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          variant="ghost"
          disabled={!store.threads || store.busy}
          aria-pressed={placing}
          className="min-h-6 px-1.5"
          onClick={onPlace}
        >
          {placing ? "Cancel placement" : "Place pin"}
        </Button>
        <Button
          variant="ghost"
          disabled={!open.length}
          className="min-h-6 px-1.5"
          onClick={() => void copy(open)}
        >
          Copy open threads
        </Button>
        {checkedOpen.length > 0 && (
          <Button variant="ghost" onClick={() => void copy(checkedOpen)}>
            Copy selected
          </Button>
        )}
        {launcher?.name && checkedOpen.length > 0 && (
          <Button
            variant="ghost"
            disabled={
              store.busy ||
              launcher.running ||
              checkedOpen.length > agentThreadLimit
            }
            onClick={() => {
              setLaunchFromPopup(false);
              setLaunchItems(checkedOpen);
            }}
          >
            Run selected in agent
          </Button>
        )}
      </div>
      {launcher?.error && (
        <p className="m-0" role="alert">
          {launcher.error}
        </p>
      )}
      {launcher?.running && (
        <p className="m-0 text-studio-muted" role="status">
          {launcher.name} launcher is running.
        </p>
      )}
      {checkedOpen.length > agentThreadLimit && (
        <p className="m-0 text-studio-muted">
          Run up to {agentThreadLimit} threads at a time.
        </p>
      )}
      {!launchFromPopup && confirmLaunch}
      {placing && (
        <p className="m-0 text-studio-muted" role="status">
          {moving
            ? "Click a frame or the canvas to move the pin."
            : "Click a frame or the canvas to place a pin."}
        </p>
      )}
      {store.error && (
        <p className="m-0" role="alert">
          {store.error}{" "}
          <Button variant="ghost" onClick={store.refresh}>
            Reload threads
          </Button>
        </p>
      )}
      {!store.threads && !store.error && (
        <p className="m-0 text-studio-muted">Loading threads…</p>
      )}
      {feedback && (
        <p className="m-0 text-studio-muted" role="status">
          {feedback}
        </p>
      )}
      {anchor && (!moving || draft) && (
        <ThreadPopup
          key={draft ? "draft" : selected?.id}
          viewport={viewport}
          sidebar={sidebar}
          inspector={inspector}
          point={screenPoint}
          label={draft && !moving ? "New thread" : "Thread conversation"}
          onClose={() => {
            if (store.busy) return;
            if (launchFromPopup && launchItems) setLaunchItems(undefined);
            else if (draft) onCancelDraft();
            else select();
          }}
        >
          {stale && (
            <div role="alert">
              {latest
                ? "This thread changed on disk."
                : "This thread was removed from disk."}{" "}
              <Button variant="ghost" onClick={() => select(latest)}>
                {latest ? "Load latest thread" : "Dismiss"}
              </Button>
            </div>
          )}
          {store.error && (
            <p className="m-0" role="alert">
              {store.error}
            </p>
          )}
          {moving && draft && selected ? (
            <div className="grid gap-2">
              <strong>New pin · {describe(draft).label}</strong>
              <div className="flex flex-wrap gap-1">
                <Button
                  disabled={stale || store.busy}
                  onClick={async () => {
                    const result = await store.save({
                      action: "reattach",
                      id: selected.id,
                      revision: selected.revision,
                      anchor: draft,
                    });
                    if (result) onSaved(result);
                  }}
                >
                  Save pin position
                </Button>
                <Button
                  variant="ghost"
                  disabled={store.busy}
                  onClick={onCancelDraft}
                >
                  Cancel move
                </Button>
              </div>
            </div>
          ) : draft ? (
            <form
              className="grid gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                const text = new FormData(event.currentTarget).get("text");
                if (store.busy || typeof text !== "string" || !text.trim())
                  return;
                const result = await store.save({
                  action: "create",
                  anchor: draft,
                  text,
                });
                if (result) onSaved(result);
              }}
            >
              <strong>{describe(draft).label}</strong>
              <label className="grid gap-1">
                Opening comment
                <textarea
                  autoFocus
                  name="text"
                  className={textareaClass}
                  maxLength={commentTextLimit}
                  required
                  disabled={store.busy}
                />
              </label>
              <div className="flex gap-1">
                <Button type="submit" disabled={store.busy}>
                  Start thread
                </Button>
                <Button
                  variant="ghost"
                  disabled={store.busy}
                  onClick={onCancelDraft}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            selected && (
              <>
                <div className="grid gap-1">
                  <strong className="wrap-anywhere">
                    {describe(anchor).label}
                  </strong>
                  {describe(anchor).warning && (
                    <p className="m-0 text-studio-muted">
                      {describe(anchor).warning}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1">
                    <Button
                      variant="outline"
                      disabled={!latest}
                      onClick={() =>
                        latest && void copy([latest], setPopupFeedback)
                      }
                    >
                      Copy agent brief
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={store.busy || stale}
                      onClick={async () => {
                        const result = await store.save({
                          action: "setStatus",
                          id: selected.id,
                          revision: selected.revision,
                          status:
                            selected.status === "open" ? "resolved" : "open",
                        });
                        if (result) onSaved(result);
                      }}
                    >
                      {selected.status === "open" ? "Resolve" : "Reopen"}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={store.busy || stale}
                      onClick={onMove}
                    >
                      Move pin
                    </Button>
                    {latest?.status === "open" &&
                      launcher?.name &&
                      !launcher.running && (
                        <Button
                          variant="ghost"
                          disabled={store.busy || stale}
                          onClick={() => {
                            setLaunchFromPopup(true);
                            setLaunchItems([latest]);
                          }}
                        >
                          Run in agent
                        </Button>
                      )}
                  </div>
                </div>
                {popupFeedback && (
                  <p className="m-0 text-studio-muted" role="status">
                    {popupFeedback}
                  </p>
                )}
                {launchFromPopup && confirmLaunch}
                <ThreadConversation
                  key={selected.id}
                  selected={selected}
                  latest={latest}
                  stale={stale}
                  busy={store.busy}
                  save={store.save}
                  onSaved={onSaved}
                />
              </>
            )
          )}
        </ThreadPopup>
      )}
      {threads.length ? (
        <>
          <h3 className="m-0 text-xs font-semibold">Open ({open.length})</h3>
          {open.length ? (
            threadRows(open)
          ) : (
            <p className="m-0 text-studio-muted">No open threads.</p>
          )}
          <details>
            <summary className="cursor-pointer text-xs font-semibold">
              Closed ({threads.length - open.length})
            </summary>
            {threadRows(threads.filter(({ status }) => status === "resolved"))}
          </details>
        </>
      ) : store.threads && !placing ? (
        <p className="m-0 text-studio-muted">No threads on this page.</p>
      ) : null}
    </section>
  );
}

const textareaClass =
  "min-h-16 w-full resize-y rounded border border-solid border-studio-border bg-studio-canvas p-2 text-inherit";

function ThreadPopup({
  viewport,
  sidebar,
  inspector,
  point,
  label,
  onClose,
  children,
}: {
  viewport: ElementRef;
  sidebar: ElementRef;
  inspector: ElementRef;
  point?: Point;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const popup = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (label !== "Thread conversation") return;
    const active = document.activeElement;
    previousFocus.current = active instanceof HTMLElement ? active : null;
    popup.current?.focus({ preventScroll: true });
  }, [label]);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    const element = viewport.current;
    const panel = popup.current;
    if (!element || !panel) return;
    const update = () => {
      const { clientWidth, clientHeight } = element;
      let left = 12;
      let right = clientWidth - 12;
      let top = clientWidth <= 660 ? 52 : 12;
      let bottom = clientHeight - (clientWidth <= 660 ? 12 : 52);
      for (const obstacle of [sidebar.current, inspector.current]) {
        if (!obstacle) continue;
        if (obstacle.offsetTop > clientHeight / 2)
          bottom = Math.min(bottom, obstacle.offsetTop - 8);
        else if (obstacle === sidebar.current)
          left = obstacle.offsetLeft + obstacle.offsetWidth + 8;
        else right = obstacle.offsetLeft - 8;
      }
      if (right - left < 275) {
        left = 12;
        right = clientWidth - 12;
      }
      if (bottom - top < 220) {
        top = 12;
        bottom = clientHeight - 12;
      }
      const width = Math.max(1, Math.min(420, right - left));
      let maxHeight = Math.max(1, Math.min(520, bottom - top));
      let height = Math.min(panel.offsetHeight, maxHeight);
      const clamp = (value: number, min: number, max: number) =>
        Math.min(Math.max(value, min), max);
      let x = left;
      let y = top;
      if (point) {
        const gap = 22;
        const abovePin = 40;
        const sides = [
          {
            space: right - point.x - gap,
            size: width,
            x: point.x + gap,
            y: point.y - height / 2,
          },
          {
            space: point.x - left - gap,
            size: width,
            x: point.x - width - gap,
            y: point.y - height / 2,
          },
          {
            space: bottom - point.y - gap,
            size: height,
            x: point.x - width / 2,
            y: point.y + gap,
          },
          {
            space: point.y - top - abovePin,
            size: height,
            x: point.x - width / 2,
            y: point.y - height - abovePin,
          },
        ];
        const best = sides.reduce((a, b) =>
          Math.min(b.space / b.size, 1) > Math.min(a.space / a.size, 1) ||
          (b.space >= b.size &&
            a.space >= a.size &&
            b.space - b.size > a.space - a.size)
            ? b
            : a,
        );
        x = best.x;
        y = best.y;
        if (
          clientWidth <= 660 &&
          sides[0].space < width &&
          sides[1].space < width
        ) {
          const below = sides[2].space;
          const above = sides[3].space;
          const room = Math.max(below, above);
          if (room >= 176) {
            maxHeight = Math.min(maxHeight, room);
            height = Math.min(height, maxHeight);
            x = point.x - width / 2;
            y = below >= above ? point.y + gap : point.y - abovePin - height;
          }
        }
      }
      const next = {
        width,
        maxHeight,
        left: clamp(x, left, right - width),
        top: clamp(y, top, bottom - height),
      };
      setStyle((old) =>
        old.width === next.width &&
        old.maxHeight === next.maxHeight &&
        old.left === next.left &&
        old.top === next.top
          ? old
          : next,
      );
    };
    const observer = new ResizeObserver(update);
    for (const target of [element, panel, sidebar.current, inspector.current]) {
      if (target) observer.observe(target);
    }
    update();
    return () => observer.disconnect();
  }, [viewport, sidebar, inspector, point?.x, point?.y]);

  function close() {
    onClose();
    if (previousFocus.current?.isConnected)
      previousFocus.current.focus({ preventScroll: true });
  }

  const host = viewport.current?.parentElement;
  if (!host) return null;
  return createPortal(
    <section
      ref={popup}
      aria-label={label}
      tabIndex={-1}
      style={style}
      className="absolute z-3 flex min-h-0 flex-col gap-2 overflow-auto overscroll-contain rounded-lg border border-solid border-studio-border bg-studio-surface p-3 shadow-[0_8px_24px_#0005] focus:outline-none"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    >
      <header className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[13px] font-semibold">{label}</h2>
        <Button variant="plain" aria-label="Close thread" onClick={close}>
          ×
        </Button>
      </header>
      {children}
    </section>,
    host,
  );
}

function ThreadConversation({
  selected,
  latest,
  stale,
  busy,
  save,
  onSaved,
}: {
  selected: DesignThread;
  latest?: DesignThread;
  stale: boolean;
  busy: boolean;
  save: ReturnType<typeof useStudioThreads>["save"];
  onSaved: (thread: DesignThread) => void;
}) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    original: string;
    text: string;
  }>();
  const [deleting, setDeleting] = useState<{ id: string; text: string }>();
  const [loadedRevision, setLoadedRevision] = useState(selected.revision);
  if (loadedRevision !== selected.revision) {
    setLoadedRevision(selected.revision);
    setEditing(undefined);
    setDeleting(undefined);
  }

  const comments = [
    ...(selected.text
      ? [{ id: selected.id, author: "user", text: selected.text }]
      : []),
    ...(latest?.replies ?? selected.replies),
  ];
  async function changeComment(commentId: string, body?: string) {
    if (!latest || busy || stale) return;
    const target = {
      id: selected.id,
      revision: selected.revision,
      conversationRevision: latest.conversationRevision,
      commentId,
    };
    const result = await save(
      body === undefined
        ? { ...target, action: "deleteComment" }
        : { ...target, action: "editComment", text: body },
    );
    if (result) onSaved(result);
  }

  return (
    <section
      aria-label="Conversation"
      className="flex min-h-44 flex-col gap-2 border-0 border-t border-solid border-studio-border pt-2"
    >
      <ol
        aria-label="Comments"
        className="m-0 grid min-h-0 flex-1 list-none content-start gap-2 overflow-auto overscroll-contain p-0"
      >
        {comments.map((comment) => {
          const label =
            comment.id === selected.id ? "Opening comment" : "Reply";
          return (
            <li
              key={comment.id}
              className={
                comment.author === "agent"
                  ? "rounded-md bg-studio-accent-surface p-2"
                  : "rounded-md bg-studio-canvas p-2"
              }
            >
              <div className="flex items-center justify-between gap-1">
                <strong
                  className={
                    comment.author === "agent"
                      ? "text-studio-accent"
                      : undefined
                  }
                >
                  {comment.author === "agent" ? "Agent" : "User"}
                </strong>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    aria-label={`Edit ${label.toLowerCase()}`}
                    disabled={busy || stale}
                    onClick={() => {
                      setDeleting(undefined);
                      setEditing({
                        id: comment.id,
                        original: comment.text,
                        text: comment.text,
                      });
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Delete ${label.toLowerCase()}`}
                    disabled={busy || stale}
                    onClick={() => {
                      setEditing(undefined);
                      setDeleting({ id: comment.id, text: comment.text });
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
              {editing?.id === comment.id ? (
                <form
                  className="grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (
                      editing.text.trim() &&
                      editing.original === comment.text
                    )
                      void changeComment(comment.id, editing.text);
                  }}
                >
                  <label className="grid gap-1">
                    {label}
                    <textarea
                      autoFocus
                      className={textareaClass}
                      maxLength={commentTextLimit}
                      value={editing.text}
                      onChange={(event) =>
                        setEditing({ ...editing, text: event.target.value })
                      }
                    />
                  </label>
                  {editing.original !== comment.text && (
                    <p className="m-0" role="alert">
                      This comment changed on disk.
                    </p>
                  )}
                  <div className="flex gap-1">
                    <Button
                      type="submit"
                      disabled={
                        busy ||
                        stale ||
                        editing.original !== comment.text ||
                        !editing.text.trim() ||
                        editing.text.trim() === comment.text
                      }
                    >
                      Save changes
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setEditing(undefined)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                  {comment.text}
                </p>
              )}
              {deleting?.id === comment.id && (
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  <span>
                    {deleting.text === comment.text
                      ? "Delete this comment?"
                      : "This comment changed on disk."}
                  </span>
                  <Button
                    variant="outline"
                    disabled={busy || stale || deleting.text !== comment.text}
                    onClick={() => void changeComment(comment.id)}
                  >
                    Delete comment
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setDeleting(undefined)}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <form
        className="grid shrink-0 gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            !busy &&
            text.trim() &&
            (await save({ action: "reply", id: selected.id, text }))
          )
            setText("");
        }}
      >
        <label className="grid gap-1">
          Reply
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={textareaClass}
            maxLength={commentTextLimit}
            required
            disabled={busy || !latest}
          />
        </label>
        <Button
          type="submit"
          className="justify-self-start"
          disabled={busy || !latest || !text.trim()}
        >
          Post reply
        </Button>
      </form>
    </section>
  );
}

export function ThreadPin({
  point,
  number,
  selected,
  resolved,
  disabled,
  placing,
  onSelect,
  onDrop,
}: {
  point: Point;
  number: number;
  selected: boolean;
  resolved: boolean;
  disabled: boolean;
  placing: boolean;
  onSelect: () => void;
  onDrop: (x: number, y: number) => void;
}) {
  const start = useRef<{ pointer: number; x: number; y: number }>(null);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState<Point>();
  return (
    <Button
      variant="plain"
      className="absolute z-1 grid size-6 -translate-x-1/2 translate-y-[-85%] rotate-45 cursor-grab touch-none place-items-center rounded-t-full rounded-bl-full border-2 border-solid border-white bg-studio-primary p-0 text-[10px] font-semibold text-white shadow-md active:cursor-grabbing aria-pressed:outline-2 aria-pressed:outline-studio-accent data-resolved:bg-studio-surface data-resolved:text-studio-muted"
      style={{
        left: point.x + (offset?.x ?? 0),
        top: point.y + (offset?.y ?? 0),
        pointerEvents: placing ? "none" : undefined,
      }}
      aria-label={`Thread pin ${number}${resolved ? ", resolved" : ""}`}
      aria-pressed={selected}
      data-resolved={resolved || undefined}
      disabled={disabled}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = {
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
        suppressClick.current = false;
      }}
      onPointerMove={(event) => {
        const origin = start.current;
        if (origin?.pointer !== event.pointerId) return;
        const delta = {
          x: event.clientX - origin.x,
          y: event.clientY - origin.y,
        };
        if (Math.hypot(delta.x, delta.y) < 4 && !suppressClick.current) return;
        suppressClick.current = true;
        setOffset(delta);
      }}
      onPointerUp={(event) => {
        const origin = start.current;
        if (origin?.pointer !== event.pointerId) return;
        start.current = null;
        setOffset(undefined);
        if (!suppressClick.current) return;
        const rect = event.currentTarget
          .closest("[data-thread-canvas]")
          ?.getBoundingClientRect();
        if (rect)
          onDrop(
            rect.left + point.x + event.clientX - origin.x,
            rect.top + point.y + event.clientY - origin.y,
          );
      }}
      onLostPointerCapture={() => {
        start.current = null;
        setOffset(undefined);
      }}
      onClick={(event) => {
        if (!suppressClick.current || event.detail === 0) onSelect();
        suppressClick.current = false;
      }}
    >
      <span className="-rotate-45">{number}</span>
    </Button>
  );
}
