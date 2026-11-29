import { useEffect, useState } from "react";
import { formatAgentBrief } from "./agent-brief.js";
import { agentThreadLimit, commentTextLimit } from "./thread-types.js";
import type {
  AgentThreadSelection,
  AgentLauncherStatus,
  ThreadAnchor,
  ThreadChange,
  ThreadRequest,
  DesignThread,
  ThreadReply,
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
        setThreads(data.threads);
        setLauncher(data.launcher);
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
}) {
  const [feedback, setFeedback] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [launchItems, setLaunchItems] = useState<DesignThread[]>();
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

  async function copy(items: DesignThread[]) {
    try {
      await navigator.clipboard.writeText(
        formatAgentBrief(items, ({ anchor }) => describe(anchor, true)),
      );
      setFeedback("Agent brief copied.");
    } catch {
      setFeedback("Could not copy the agent brief.");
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
      setFeedback(`Started ${launcher?.name}.`);
    }
  }

  return (
    <section
      aria-labelledby="dk-threads-title"
      className="absolute top-3 right-3 z-3 grid max-h-[55%] w-[min(310px,calc(100%-24px))] content-start gap-3 overflow-auto rounded-lg border border-solid border-studio-border bg-studio-surface p-3 shadow-[0_8px_20px_#0004] max-[660px]:top-14"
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
      <div className="flex flex-wrap gap-2">
        <Button
          variant="ghost"
          disabled={!store.threads || store.busy}
          aria-pressed={placing}
          onClick={onPlace}
        >
          {placing ? "Cancel placement" : "Place pin"}
        </Button>
        <Button
          variant="ghost"
          disabled={!open.length}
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
            onClick={() => setLaunchItems(checkedOpen)}
          >
            Run selected in agent
          </Button>
        )}
      </div>
      {launcher && !launcher.name && !launcher.error && (
        <p className="m-0 text-studio-muted">
          To launch an agent here, set up <code>~/.designkit/agent.json</code>.
        </p>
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
      {launchItems && (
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
      )}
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
      {stale && (
        <p className="m-0" role="alert">
          {latest
            ? "This thread changed on disk."
            : "This thread was removed from disk."}{" "}
          <Button variant="ghost" onClick={() => onSelect(latest)}>
            {latest ? "Load latest thread" : "Dismiss"}
          </Button>
        </p>
      )}
      {moving && draft && selected && (
        <div className="flex flex-wrap items-center gap-2">
          <span>New pin · {describe(draft).label}</span>
          <Button
            disabled={stale || store.busy}
            onClick={async () => {
              const result = await store.save({
                action: "reattach",
                id: selected.id,
                revision: selected.revision,
                anchor: draft,
              });
              if (result) onSelect(result);
            }}
          >
            Save pin position
          </Button>
          <Button variant="ghost" disabled={store.busy} onClick={onCancelDraft}>
            Cancel move
          </Button>
        </div>
      )}
      {anchor && (draft || selected) && !moving && (
        <ThreadForm
          key={draft ? JSON.stringify(draft) : selected?.revision}
          draft={draft}
          selected={selected}
          context={describe(anchor)}
          busy={store.busy}
          stale={stale}
          onCancel={onCancelDraft}
          onCopy={latest && !draft ? () => void copy([latest]) : undefined}
          onMove={selected && !draft ? onMove : undefined}
          onLaunch={
            latest?.status === "open" &&
            !draft &&
            launcher?.name &&
            !launcher.running
              ? () => setLaunchItems([latest])
              : undefined
          }
          onSave={async (text, status) => {
            const result = await store.save(
              draft
                ? { action: "create", anchor: draft, text }
                : {
                    action: "update",
                    id: selected!.id,
                    revision: selected!.revision,
                    text,
                    status,
                  },
            );
            if (result) onSelect(result);
          }}
        />
      )}
      {selected && !draft && !moving && latest && (
        <ThreadConversation
          key={selected.id}
          replies={latest.replies}
          busy={store.busy}
          onReply={async (text) =>
            Boolean(
              await store.save({ action: "reply", id: selected.id, text }),
            )
          }
        />
      )}
      {threads.length ? (
        <ul className="m-0 grid list-none gap-1 p-0">
          {threads.map((thread, index) => (
            <li key={thread.id} className="flex items-center gap-1">
              {thread.status === "open" && (
                <input
                  type="checkbox"
                  aria-label={`Select thread ${index + 1}`}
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
                className="flex min-w-0 flex-1 justify-start gap-2 overflow-hidden text-left"
                aria-current={
                  thread.id === selected?.id && !draft ? "true" : undefined
                }
                disabled={store.busy}
                onClick={() => onSelect(thread)}
              >
                <span>{index + 1}</span>
                <span className="min-w-0 truncate">{thread.text}</span>
                {thread.replies.length > 0 && (
                  <small
                    aria-label={`${thread.replies.length} ${thread.replies.length === 1 ? "reply" : "replies"}`}
                    className="ms-auto tabular-nums"
                  >
                    {thread.replies.length}
                  </small>
                )}
                {thread.status === "resolved" && (
                  <small className="ms-auto">Resolved</small>
                )}
              </Button>
            </li>
          ))}
        </ul>
      ) : store.threads && !anchor && !placing ? (
        <p className="m-0 text-studio-muted">No threads on this page.</p>
      ) : null}
    </section>
  );
}

function ThreadForm({
  draft,
  selected,
  context,
  busy,
  stale,
  onCancel,
  onCopy,
  onMove,
  onLaunch,
  onSave,
}: {
  draft?: ThreadAnchor;
  selected?: DesignThread;
  context: ThreadContext;
  busy: boolean;
  stale: boolean;
  onCancel: () => void;
  onCopy?: () => void;
  onMove?: () => void;
  onLaunch?: () => void;
  onSave: (text: string, status: DesignThread["status"]) => Promise<void>;
}) {
  const [text, setText] = useState(draft ? "" : (selected?.text ?? ""));
  const status = draft ? "open" : (selected?.status ?? "open");
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !stale && text.trim()) void onSave(text, status);
      }}
    >
      <p className="m-0 break-words font-semibold">{context.label}</p>
      {context.warning && (
        <p className="m-0 text-studio-muted">{context.warning}</p>
      )}
      <label className="grid gap-1">
        {draft ? "Opening comment" : "User · Opening comment"}
        <textarea
          autoFocus={Boolean(draft)}
          className="min-h-20 resize-y rounded border border-solid border-studio-border bg-studio-canvas p-2 text-inherit"
          maxLength={commentTextLimit}
          required
          disabled={busy}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-1">
        <Button
          type="submit"
          disabled={
            busy ||
            stale ||
            !text.trim() ||
            (!draft && text.trim() === selected?.text)
          }
        >
          {draft ? "Start thread" : "Save changes"}
        </Button>
        {draft ? (
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              disabled={busy || stale || !text.trim()}
              onClick={() =>
                void onSave(text, status === "open" ? "resolved" : "open")
              }
            >
              {status === "open" ? "Resolve" : "Reopen"}
            </Button>
            <Button variant="ghost" onClick={onCopy}>
              Copy agent brief
            </Button>
            <Button variant="ghost" disabled={busy || stale} onClick={onMove}>
              Move pin
            </Button>
            {onLaunch && (
              <Button
                variant="ghost"
                disabled={busy || stale}
                onClick={onLaunch}
              >
                Run in agent
              </Button>
            )}
          </>
        )}
      </div>
    </form>
  );
}

function ThreadConversation({
  replies,
  busy,
  onReply,
}: {
  replies: ThreadReply[];
  busy: boolean;
  onReply: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  return (
    <section
      aria-label="Conversation"
      className="grid gap-2 border-0 border-t border-solid border-studio-border pt-2"
    >
      {replies.length > 0 && (
        <ol aria-label="Replies" className="m-0 grid list-none gap-2 p-0">
          {replies.map((reply) => (
            <li
              key={reply.id}
              className={
                reply.author === "agent"
                  ? "rounded-md bg-studio-accent-surface p-2"
                  : "rounded-md bg-studio-canvas p-2"
              }
            >
              <strong
                className={
                  reply.author === "agent"
                    ? "text-studio-accent"
                    : "text-studio-foreground"
                }
              >
                {reply.author === "agent" ? "Agent" : "User"}
              </strong>
              <p className="m-0 whitespace-pre-wrap break-words">
                {reply.text}
              </p>
            </li>
          ))}
        </ol>
      )}
      <form
        className="grid gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!busy && text.trim() && (await onReply(text))) setText("");
        }}
      >
        <label className="grid gap-1">
          Reply
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-h-16 resize-y rounded border border-solid border-studio-border bg-studio-canvas p-2 text-inherit"
            maxLength={commentTextLimit}
            required
            disabled={busy}
          />
        </label>
        <Button
          type="submit"
          className="justify-self-start"
          disabled={busy || !text.trim()}
        >
          Post reply
        </Button>
      </form>
    </section>
  );
}
