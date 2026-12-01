import { rowNeighbor } from "./studio-navigation.js";
import type { KeyboardEvent } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { formatThreadCopyPrompt } from "./agent-brief.js";
import { agentThreadLimit, commentTextLimit } from "./thread-types.js";
import type {
  AgentThreadSelection,
  AgentLauncherStatus,
  ThreadAnchor,
  ThreadChange,
  ThreadRequest,
  DesignThread,
  ThreadGroup,
} from "./thread-types.js";
import { Button } from "./studio-ui/button.js";
import { NativeSelect } from "./studio-ui/native-select.js";
import { Icon } from "./studio-ui/icon.js";
import { SidebarSectionHeading } from "./studio-ui/sidebar-section-heading.js";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverPortal,
  PopoverTrigger,
} from "./studio-ui/popover.js";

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
    deleted?: string;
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

  async function remove(thread: DesignThread) {
    const data = await act({
      action: "deleteThread",
      id: thread.id,
      revision: thread.revision,
      conversationRevision: thread.conversationRevision,
    });
    if (data?.deleted !== thread.id) return false;
    setThreads((previous) => previous?.filter(({ id }) => id !== thread.id));
    return true;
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
    remove,
    refresh,
    launcher,
    launch,
  };
}

type ThreadContext = {
  label: string;
  warning?: string;
  unattached?: boolean;
  source?: string;
  nearby?: string;
  point?: { x: number; y: number };
};

const iconButtonClass =
  "grid size-[26px] shrink-0 cursor-pointer list-none place-items-center rounded-[5px] border border-solid border-studio-border bg-studio-surface text-studio-muted hover:border-studio-accent hover:text-studio-accent focus-visible:outline-2 focus-visible:outline-studio-accent aria-pressed:border-studio-accent aria-pressed:text-studio-accent [&::-webkit-details-marker]:hidden";

const menuItemClass =
  "w-full rounded px-2 py-1.5 text-left text-xs hover:enabled:bg-studio-surface focus-visible:bg-studio-surface";

function ThreadMenu({
  label,
  children,
  inPopup = false,
}: {
  label: string;
  children: ReactNode;
  inPopup?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="plain"
          className="grid size-6 shrink-0 place-items-center rounded-[5px] text-studio-muted hover:bg-studio-surface aria-expanded:bg-studio-surface"
          aria-label={label}
          title={label}
          data-thread-trigger
        >
          <Icon name="more" />
        </Button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          data-thread-menu
          data-thread-popup-menu={inPopup ? "" : undefined}
          aria-label={label}
          onOpenAutoFocus={undefined}
          align="end"
          sideOffset={4}
          className="grid w-max min-w-[152px] rounded-[7px] border-[#494552] p-1"
        >
          {children}
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}

type Point = { x: number; y: number };
type ElementRef = RefObject<HTMLElement | null>;

export function ThreadsPanel({
  threads,
  numberOf,
  visible,
  expanded,
  onToggle,
  onToggleSection,
  selected,
  draft,
  placing,
  moving,
  store,
  describe,
  reattachOptions,
  onDismiss,
  onPlace,
  onMove,
  onSelect,
  onHighlight,
  onCancelDraft,
  onSaved,
  viewport,
  sidebar,
  inspector,
  screenPoint,
}: {
  threads: DesignThread[];
  numberOf: (thread: DesignThread) => number;
  visible: boolean;
  expanded: Record<ThreadGroup, boolean>;
  onToggle: () => void;
  onToggleSection: (status: ThreadGroup) => void;
  selected?: DesignThread;
  draft?: ThreadAnchor;
  placing: boolean;
  moving: boolean;
  store: ReturnType<typeof useStudioThreads>;
  describe: (anchor: ThreadAnchor, includeNearby?: boolean) => ThreadContext;
  onDismiss: () => void;
  onPlace: () => void;
  onMove: (thread: DesignThread, target?: string) => void;
  reattachOptions: (
    thread: DesignThread,
  ) => { selector: string; name: string }[];
  onSelect: (thread?: DesignThread) => void;
  onHighlight: (id?: string) => void;
  onCancelDraft: () => void;
  onSaved: (thread: DesignThread) => void;
  viewport: ElementRef;
  sidebar: ElementRef;
  inspector: ElementRef;
  screenPoint?: Point;
}) {
  const [reattachTarget, setReattachTarget] = useState("");
  const [cursor, setCursor] = useState<string>();
  const [feedback, setFeedback] = useState("");
  const [popupFeedback, setPopupFeedback] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [launchItems, setLaunchItems] = useState<DesignThread[]>();
  const [launchFromPopup, setLaunchFromPopup] = useState(false);
  const anchor = draft ?? selected?.anchor;
  const selectedNumber = selected && numberOf(selected);
  const unattached = threads.filter(
    ({ anchor }) => describe(anchor).unattached,
  );
  const open = threads.filter(
    (thread) => thread.status === "open" && !unattached.includes(thread),
  );
  const resolved = threads.filter(
    (thread) => thread.status === "resolved" && !unattached.includes(thread),
  );
  const visibleRows = [
    ...(expanded.open ? open : []),
    ...(expanded.resolved ? resolved : []),
    ...(expanded.unattached ? unattached : []),
  ];
  const tabRow = visibleRows.find(({ id }) => id === cursor) ?? visibleRows[0];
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
    setReattachTarget("");
    if (launchFromPopup) setLaunchItems(undefined);
    onSelect(thread);
  }

  async function copy(items: DesignThread[], report = setFeedback) {
    try {
      await navigator.clipboard.writeText(
        formatThreadCopyPrompt(items, ({ anchor }) => describe(anchor, true)),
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

  function actionsFor(thread: DesignThread, fromPopup = false) {
    const current = store.threads?.find(({ id }) => id === thread.id);
    const detached = Boolean(describe(thread.anchor).unattached);
    const outdated = !current || current.revision !== thread.revision;
    const disabled = store.busy || outdated;
    const action = (
      label: string,
      onClick: () => void,
      unavailable = disabled,
      danger = false,
    ) => (
      <PopoverClose asChild>
        <Button
          variant="plain"
          className={menuItemClass + (danger ? " text-studio-error" : "")}
          disabled={unavailable}
          onClick={onClick}
        >
          {label}
        </Button>
      </PopoverClose>
    );

    return (
      <>
        {action(
          "Copy thread prompt",
          () =>
            current &&
            void copy([current], fromPopup ? setPopupFeedback : setFeedback),
          !current,
        )}
        {action(
          thread.status === "open" ? "Resolve thread" : "Reopen thread",
          async () => {
            const result = await store.save({
              action: "setStatus",
              id: thread.id,
              revision: thread.revision,
              status: thread.status === "open" ? "resolved" : "open",
            });
            if (result && selected?.id === result.id) onSaved(result);
          },
        )}
        {!detached && action("Move pin", () => onMove(thread))}
        {!detached &&
          current?.status === "open" &&
          launcher?.name &&
          !launcher.running &&
          action("Run in agent", () => {
            setLaunchFromPopup(fromPopup);
            setLaunchItems([current]);
          })}
        {action(
          "Delete thread",
          async () => {
            if (
              !window.confirm(
                `Delete thread ${numberOf(thread)} and its comments?`,
              )
            )
              return;
            if (await store.remove(thread)) {
              if (selected?.id === thread.id) select();
              setFeedback("Thread deleted.");
            }
          },
          disabled ||
            current?.conversationRevision !== thread.conversationRevision,
          true,
        )}
      </>
    );
  }

  function threadRows(items: DesignThread[]) {
    return (
      <ul className="m-0 grid grid-cols-1 list-none gap-1 p-0">
        {items.map((thread) => {
          const firstReply = thread.replies[0];
          const anchorLabel = thread.anchor.selector.includes("@")
            ? describe(thread.anchor).label
            : undefined;
          const author =
            !thread.text && firstReply?.author === "agent" ? "Agent" : "User";
          return (
            <li
              key={thread.id}
              className="relative flex min-w-0 items-center gap-1"
            >
              {selecting && thread.status === "open" && (
                <input
                  type="checkbox"
                  aria-label={`Select thread ${numberOf(thread)}`}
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
                variant="plain"
                data-thread-trigger
                data-thread-row={thread.id}
                tabIndex={thread === tabRow ? 0 : -1}
                onFocus={() => {
                  setCursor(thread.id);
                  onHighlight(thread.id);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown")
                    return;
                  if (
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey
                  )
                    return;
                  rowNeighbor(
                    event.currentTarget,
                    "[data-thread-row]",
                    event.key,
                  )?.focus();
                  event.preventDefault();
                }}
                className="flex min-w-0 flex-1 items-start justify-start gap-2 overflow-hidden rounded-md border border-solid border-transparent p-[7px] pe-[34px] text-left text-studio-foreground hover:bg-studio-surface aria-current:border-[#51436e] aria-current:bg-studio-accent-surface"
                aria-current={
                  thread.id === selected?.id && !draft ? "true" : undefined
                }
                disabled={store.busy}
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true });
                  select(thread.id === selected?.id ? undefined : thread);
                }}
              >
                <span
                  className="grid size-[21px] shrink-0 place-items-center rounded-[7px_7px_7px_2px] border border-solid border-[#51436e] bg-studio-accent-surface text-[11px] font-[650] text-[#ded4ff] data-resolved:border-[#706c7b] data-resolved:bg-[#373541] data-resolved:text-[#e1deeb]"
                  data-resolved={thread.status === "resolved" || undefined}
                >
                  {numberOf(thread)}
                </span>
                <span className="grid min-w-0 gap-[3px] text-xs">
                  <strong>
                    {thread.text || firstReply ? author : "Empty thread"}
                  </strong>
                  {anchorLabel && (
                    <small className="truncate text-studio-muted">
                      {anchorLabel}
                    </small>
                  )}
                  {(thread.text || firstReply) && (
                    <span className="truncate font-normal text-studio-muted">
                      {thread.text || firstReply?.text}
                    </span>
                  )}
                </span>
              </Button>
              <div className="absolute end-[5px] top-[5px]">
                <ThreadMenu label={`Thread ${numberOf(thread)} actions`}>
                  {actionsFor(thread)}
                </ThreadMenu>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section
      data-keyboard-list
      aria-labelledby="dk-threads-title"
      className="grid min-h-0 flex-1 grid-cols-1 content-start gap-[7px] overflow-x-hidden overflow-y-auto p-px"
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          !store.busy &&
          !(
            event.target instanceof Element &&
            event.target.closest("[data-thread-menu]")
          )
        ) {
          event.stopPropagation();
          if (launchItems) setLaunchItems(undefined);
          else if (draft || placing) onCancelDraft();
          else if (selected) onDismiss();
        }
      }}
    >
      <div className="flex items-center gap-1">
        <SidebarSectionHeading
          id="dk-threads-title"
          label="Threads"
          controls="dk-thread-content"
          expanded={visible}
          disabled={store.busy}
          onToggle={() => {
            setLaunchItems(undefined);
            onToggle();
          }}
        />
        {visible && (
          <div className="flex gap-1">
            <Button
              variant="outline"
              className={iconButtonClass}
              title={
                placing
                  ? "Cancel placement"
                  : threads.length
                    ? "Place pin"
                    : "Create thread"
              }
              aria-label={
                placing
                  ? "Cancel pin placement"
                  : threads.length
                    ? "Place pin on canvas"
                    : "Create thread"
              }
              aria-pressed={placing}
              disabled={!store.threads || store.busy || Boolean(store.error)}
              onClick={onPlace}
            >
              <Icon name="addComment" />
            </Button>
            {threads.length > 0 && (
              <Button
                variant="outline"
                className={iconButtonClass}
                title="Copy open threads"
                aria-label="Copy open threads"
                disabled={!open.length}
                onClick={() => void copy(open)}
              >
                <Icon name="copy" />
              </Button>
            )}
          </div>
        )}
      </div>
      <div
        id="dk-thread-content"
        className={visible ? "grid gap-[7px]" : "hidden"}
      >
        {checkedOpen.length > 0 && (
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" onClick={() => void copy(checkedOpen)}>
              Copy selected
            </Button>
            {launcher?.name && (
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
        )}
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
        {visible && anchor && (!moving || draft) && (
          <ThreadPopup
            key={draft ? "draft" : selected?.id}
            threadId={!draft ? selected?.id : undefined}
            viewport={viewport}
            sidebar={sidebar}
            inspector={inspector}
            point={screenPoint}
            title={
              draft
                ? moving
                  ? "Move pin"
                  : "New thread"
                : selectedNumber
                  ? `Thread ${selectedNumber}`
                  : "Thread conversation"
            }
            focusComposer={Boolean(draft && !moving)}
            actions={
              !draft &&
              selected &&
              actionsFor(
                latest && latest.revision === selected.revision
                  ? latest
                  : selected,
                true,
              )
            }
            resolved={!draft && selected?.status === "resolved"}
            onClose={() => {
              if (store.busy) return;
              if (draft) onCancelDraft();
              else select();
            }}
            onOutsideClick={() => {
              if (!store.busy) {
                setPopupFeedback("");
                setLaunchItems(undefined);
                onDismiss();
              }
            }}
          >
            {stale && (
              <div className="px-3 pt-2" role="alert">
                {latest
                  ? "This thread changed on disk."
                  : "This thread was removed from disk."}{" "}
                <Button variant="ghost" onClick={() => select(latest)}>
                  {latest ? "Load latest thread" : "Dismiss"}
                </Button>
              </div>
            )}
            {store.error && (
              <p className="m-0 px-3 pt-2" role="alert">
                {store.error}
              </p>
            )}
            {moving && draft && selected ? (
              <div className="grid gap-2 p-3">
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
                className="grid gap-2 p-3"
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
                  <span className="sr-only">Opening comment</span>
                  <textarea
                    name="text"
                    placeholder="Write a comment…"
                    className={textareaClass}
                    maxLength={commentTextLimit}
                    required
                    disabled={store.busy}
                  />
                </label>
                <div className="flex justify-end gap-1">
                  <Button
                    type="submit"
                    className={composerButtonClass}
                    disabled={store.busy}
                  >
                    Post comment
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
                  {describe(anchor).warning && (
                    <p className="m-0 px-3 pt-2 text-studio-muted">
                      {describe(anchor).warning}
                    </p>
                  )}
                  {describe(anchor).unattached && (
                    <form
                      className="grid gap-2 px-3 pt-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const options = reattachOptions(selected);
                        const target =
                          options.find(
                            ({ selector }) => selector === reattachTarget,
                          ) ?? options[0];
                        onMove(selected, target?.selector);
                      }}
                    >
                      {reattachOptions(selected).length > 0 && (
                        <label className="grid gap-1">
                          Reattach to
                          <NativeSelect
                            value={
                              reattachTarget ||
                              reattachOptions(selected)[0].selector
                            }
                            onChange={(event) =>
                              setReattachTarget(event.target.value)
                            }
                          >
                            {reattachOptions(selected).map(
                              ({ selector, name }) => (
                                <option key={selector} value={selector}>
                                  {name}
                                </option>
                              ),
                            )}
                          </NativeSelect>
                        </label>
                      )}
                      <Button
                        variant="outline"
                        className="justify-self-start px-2 py-1"
                        disabled={store.busy || stale}
                        type="submit"
                      >
                        Reattach thread
                      </Button>
                    </form>
                  )}
                  {popupFeedback && (
                    <p
                      className="m-0 px-3 pt-2 text-studio-muted"
                      role="status"
                    >
                      {popupFeedback}
                    </p>
                  )}
                  {launchFromPopup && confirmLaunch && (
                    <div className="p-2">{confirmLaunch}</div>
                  )}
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
        <div hidden={!threads.length}>
          {(
            [
              ["open", "Open", open],
              ["resolved", "Resolved", resolved],
              ["unattached", "Unattached", unattached],
            ] as const
          ).map(
            ([status, label, items]) =>
              items.length > 0 && (
                <div
                  key={status}
                  className="mt-[7px] first:mt-0 [&+div]:border-0 [&+div]:border-t [&+div]:border-solid [&+div]:border-studio-border [&+div]:pt-[7px]"
                >
                  <div className="flex items-center gap-1">
                    <h3 className="m-0 min-w-0 flex-1 text-[13px] font-normal">
                      <Button
                        variant="plain"
                        className="flex min-h-7 w-full items-center gap-1.5 rounded-[5px] px-[7px] hover:bg-studio-surface [&>svg]:size-[13px] [&>svg]:-rotate-90 [&>svg]:text-studio-muted aria-expanded:[&>svg]:rotate-0"
                        aria-expanded={expanded[status]}
                        aria-controls={`dk-thread-group-${status}`}
                        onClick={() => onToggleSection(status)}
                      >
                        <Icon name="chevron" />
                        {label}
                        <span className="ms-auto text-studio-muted tabular-nums">
                          {items.length}
                        </span>
                      </Button>
                    </h3>
                    {status === "open" && expanded.open && (
                      <Button
                        variant="plain"
                        className="grid size-6 shrink-0 place-items-center rounded-[5px] text-studio-muted hover:bg-studio-surface aria-pressed:bg-studio-accent-surface"
                        title="Select threads"
                        aria-label="Select threads"
                        aria-pressed={selecting}
                        onClick={() => {
                          setSelecting(!selecting);
                          setChecked([]);
                        }}
                      >
                        <Icon name="select" />
                      </Button>
                    )}
                  </div>
                  <div
                    id={`dk-thread-group-${status}`}
                    hidden={!expanded[status]}
                    className="mt-[3px]"
                  >
                    {threadRows(items)}
                  </div>
                </div>
              ),
          )}
        </div>
      </div>
    </section>
  );
}

const textareaClass =
  "min-h-[52px] w-full resize-y rounded-md border border-solid border-studio-border bg-studio-shell p-2 text-studio-foreground [font:inherit] placeholder:text-studio-muted";
const composerButtonClass = "min-h-[26px] px-2.5 text-xs";

function ThreadPopup({
  threadId,
  viewport,
  sidebar,
  inspector,
  point,
  title,
  focusComposer,
  actions,
  resolved,
  onClose,
  onOutsideClick,
  children,
}: {
  threadId?: string;
  viewport: ElementRef;
  sidebar: ElementRef;
  inspector: ElementRef;
  point?: Point;
  title: string;
  focusComposer: boolean;
  actions?: ReactNode;
  resolved: boolean;
  onClose: () => void;
  onOutsideClick: () => void;
  children: ReactNode;
}) {
  const popup = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  const positioned = style.visibility !== "hidden";
  useLayoutEffect(() => {
    const panel = popup.current;
    if (!positioned || !panel) return;
    const active = document.activeElement;
    previousFocus.current = active instanceof HTMLElement ? active : null;
    const composer = focusComposer && panel.querySelector("textarea");
    (composer || panel).focus({ preventScroll: true });
  }, [focusComposer, positioned]);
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
      const width = Math.max(1, Math.min(288, right - left));
      let maxHeight = Math.max(1, Math.min(520, bottom - top));
      let height = Math.min(panel.offsetHeight, maxHeight);
      const clamp = (value: number, min: number, max: number) =>
        Math.min(Math.max(value, min), max);
      let x = left;
      let y = top;
      if (point) {
        const rightOfPin = 30;
        const leftOfPin = 6;
        const belowPin = 8;
        const abovePin = 32;
        const sides = [
          {
            space: right - point.x - rightOfPin,
            size: width,
            x: point.x + rightOfPin,
            y: point.y - 16,
          },
          {
            space: point.x - left - leftOfPin,
            size: width,
            x: point.x - width - leftOfPin,
            y: point.y - 16,
          },
          {
            space: bottom - point.y - belowPin,
            size: height,
            x: point.x - width / 2,
            y: point.y + belowPin,
          },
          {
            space: point.y - top - abovePin,
            size: height,
            x: point.x - width / 2,
            y: point.y - height - abovePin,
          },
        ];
        const best = sides.reduce((a, b) =>
          Math.min(b.space / b.size, 1) > Math.min(a.space / a.size, 1) ? b : a,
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
            y =
              below >= above ? point.y + belowPin : point.y - abovePin - height;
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

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        popup.current?.contains(target) ||
        target.closest("[data-thread-popup-menu]")
      )
        return;
      const hasDraft = Array.from(
        popup.current?.querySelectorAll("textarea") ?? [],
      ).some((field) => field.value !== (field.dataset.savedText ?? ""));
      if (hasDraft) {
        // Outside controls can also close or replace the popup themselves.
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (target.closest("[data-thread-trigger], [data-thread-menu]")) return;
      if (event.type === "pointerdown" || event.detail === 0) onOutsideClick();
    }
    document.addEventListener("pointerdown", handleOutside, true);
    document.addEventListener("click", handleOutside, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutside, true);
      document.removeEventListener("click", handleOutside, true);
    };
  }, [onOutsideClick]);

  function close() {
    onClose();
    const opener = previousFocus.current;
    const row =
      threadId &&
      document.querySelector<HTMLElement>(`[data-thread-row="${threadId}"]`);
    const list = document.querySelector<HTMLElement>(
      "[data-thread-row][tabindex='0'],  #dk-threads-title button",
    );
    const fallback =
      opener?.matches("[data-thread-row]") || opener === document.body
        ? row && row.getClientRects().length
          ? row
          : (list ?? viewport.current)
        : viewport.current;
    const target =
      opener &&
      opener !== document.body &&
      opener.isConnected &&
      opener.getClientRects().length
        ? opener
        : fallback;
    target?.focus({ preventScroll: true });
  }

  const host = viewport.current?.parentElement;
  if (!host) return null;
  return createPortal(
    <section
      ref={popup}
      aria-label={title}
      data-thread-conversation
      tabIndex={-1}
      style={style}
      className="absolute z-3 flex min-h-0 flex-col overflow-auto overscroll-contain rounded-[10px] border border-solid border-[#494552] bg-studio-popover shadow-[0_12px_32px_#0008] focus:outline-none"
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          !(
            event.target instanceof Element &&
            event.target.closest("[data-thread-menu]")
          )
        ) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <header className="flex min-h-[42px] shrink-0 items-center justify-between gap-1.5 border-0 border-b border-solid border-studio-border py-[7px] pr-2.5 pl-[13px]">
        <h2 className="m-0 text-[13px] font-[650]">{title}</h2>
        {resolved && (
          <span className="me-auto text-[11px] text-studio-muted">
            Resolved
          </span>
        )}
        {actions && (
          <ThreadMenu label="Thread actions" inPopup>
            {actions}
          </ThreadMenu>
        )}
        {threadId && (
          <Button
            variant="plain"
            className={iconButtonClass}
            aria-label="Close conversation"
            onClick={close}
          >
            <Icon name="close" />
          </Button>
        )}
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
      className={`flex flex-col${comments.length ? " min-h-[170px]" : ""}`}
    >
      <ol
        aria-label="Comments"
        className="m-0 grid min-h-0 max-h-[180px] list-none content-start gap-[13px] overflow-auto overscroll-contain p-[13px] empty:hidden"
      >
        {comments.map((comment) => {
          const label =
            comment.id === selected.id ? "Opening comment" : "Reply";
          return (
            <li
              key={comment.id}
              className="grid grid-cols-[26px_minmax(0,1fr)] items-start gap-2"
            >
              <span
                aria-hidden="true"
                className="grid size-[26px] place-items-center rounded-full bg-studio-accent-surface text-[10px] font-[650] text-[#ded4ff]"
              >
                {comment.author === "agent" ? "A" : "U"}
              </span>
              <div className="relative min-w-0 text-xs">
                <strong className="block pr-7">
                  {comment.author === "agent" ? "Agent" : "User"}
                </strong>
                <div className="absolute -top-1 end-0">
                  <ThreadMenu label={`${label} actions`} inPopup>
                    <PopoverClose asChild>
                      <Button
                        variant="plain"
                        className={menuItemClass}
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
                        Edit comment
                      </Button>
                    </PopoverClose>
                    <PopoverClose asChild>
                      <Button
                        variant="plain"
                        className={menuItemClass + " text-studio-error"}
                        aria-label={`Delete ${label.toLowerCase()}`}
                        disabled={busy || stale}
                        onClick={() => {
                          setEditing(undefined);
                          setDeleting({ id: comment.id, text: comment.text });
                        }}
                      >
                        Delete comment
                      </Button>
                    </PopoverClose>
                  </ThreadMenu>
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
                        data-saved-text={editing.original.replace(
                          /\r\n?/g,
                          "\n",
                        )}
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
                  <p className="mt-[3px] mb-0 leading-[1.45] whitespace-pre-wrap wrap-anywhere text-studio-muted">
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
              </div>
            </li>
          );
        })}
      </ol>
      <form
        className={
          "grid shrink-0 gap-2 px-3 pt-2.5 pb-3" +
          (comments.length
            ? " border-0 border-t border-solid border-studio-border"
            : "")
        }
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
          <span className="sr-only">Reply</span>
          <textarea
            placeholder="Write a reply…"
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
          className={composerButtonClass + " justify-self-end"}
          disabled={busy || !latest || !text.trim()}
        >
          Reply
        </Button>
      </form>
    </section>
  );
}

export function ThreadPin({
  id,
  tabIndex,
  onFocus,
  onNavigate,
  point,
  number,
  selected,
  resolved,
  disabled,
  placing,
  onSelect,
  onDrop,
}: {
  id: string;
  tabIndex: number;
  onFocus: () => void;
  onNavigate: (event: KeyboardEvent<HTMLButtonElement>) => void;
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
      id={id}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onKeyDown={(event) => {
        if (
          !event.key.startsWith("Arrow") ||
          event.shiftKey ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return;
        event.preventDefault();
        onNavigate(event);
      }}
      className="studio-thread-pin cursor-grab touch-none active:cursor-grabbing aria-pressed:z-2"
      style={{
        left: point.x + (offset?.x ?? 0),
        top: point.y + (offset?.y ?? 0),
        pointerEvents: placing ? "none" : undefined,
      }}
      data-thread-trigger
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
        if (!suppressClick.current || event.detail === 0) {
          event.currentTarget.focus({ preventScroll: true });
          onSelect();
        }
        suppressClick.current = false;
      }}
    >
      {number}
    </Button>
  );
}
