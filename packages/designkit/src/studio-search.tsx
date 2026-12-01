import { useEffect, useMemo, useRef, useState } from "react";
import type { ProjectInfo } from "./render-types.js";
import { Button } from "./studio-ui/button.js";
import { Icon } from "./studio-ui/icon.js";

type SearchResult = {
  name: string;
  context: string;
  selector: string;
  variant?: "Active variant" | "Variant";
};

export function WorkspaceSearch({
  projects,
  onOpen,
}: {
  projects: ProjectInfo[];
  onOpen: (result: SearchResult) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const entries = useMemo(
    () =>
      projects.flatMap((project) =>
        project.pages.flatMap((page) =>
          page.frames.flatMap((frame): SearchResult[] => {
            const context = `${project.name} / ${page.name}`;
            const selector = `${project.id}/${page.id}/${frame.id}`;
            return [
              { name: frame.name, context, selector },
              ...(frame.variants ?? []).map(({ id, name }) => ({
                name,
                context: `${context} / ${frame.name}`,
                selector: `${selector}@${id}`,
                variant:
                  id === frame.activeVariant
                    ? ("Active variant" as const)
                    : ("Variant" as const),
              })),
            ];
          }),
        ),
      ),
    [projects],
  );
  const terms = query.toLowerCase().trim().split(/\s+/);
  const results = entries.filter(({ name, selector, context }) => {
    const text = `${name} ${selector} ${context}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const selected = Math.min(cursor, results.length - 1);

  useEffect(() => {
    const shortcut = (event: globalThis.KeyboardEvent) => {
      if ((!event.ctrlKey && !event.metaKey) || event.key.toLowerCase() !== "k")
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, select, [contenteditable]")
      )
        return;
      const dirty = Array.from(
        document.querySelectorAll<HTMLTextAreaElement>(
          "[data-thread-conversation] textarea",
        ),
      ).some((field) => field.value !== (field.dataset.savedText ?? ""));
      if (dirty) return;
      event.preventDefault();
      if (!dialog.current?.open) trigger.current?.click();
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  function open() {
    setQuery("");
    setCursor(0);
    dialog.current?.showModal();
    input.current?.focus();
  }

  function choose(result: SearchResult) {
    dialog.current?.close();
    onOpen(result);
  }

  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        className="min-h-[26px] px-2"
        onClick={open}
        aria-label="Search workspace"
        title="Search workspace (Ctrl or ⌘ + K)"
      >
        <Icon name="search" />
        <span className="max-[980px]:hidden">Search workspace</span>
      </Button>
      <dialog
        ref={dialog}
        aria-label="Search workspace"
        className="dk-search-dialog"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const { left, top, right, bottom } =
              event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < left ||
              event.clientX > right ||
              event.clientY < top ||
              event.clientY > bottom
            )
              dialog.current?.close();
          }
        }}
      >
        <div className="dk-search-input">
          <Icon name="search" />
          <input
            ref={input}
            role="combobox"
            aria-label="Search by frame, selector, variant name or ID"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="dk-search-results"
            aria-activedescendant={
              selected >= 0 ? `dk-search-result-${selected}` : undefined
            }
            placeholder="Search frames and variants…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
              document
                .getElementById("dk-search-results")
                ?.scrollTo({ top: 0 });
            }}
            onKeyDown={(event) => {
              if (
                event.nativeEvent.isComposing ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey
              )
                return;
              if (event.key === "Enter" && results[selected]) {
                event.preventDefault();
                choose(results[selected]);
              } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                const next = Math.max(
                  0,
                  Math.min(
                    results.length - 1,
                    selected + (event.key === "ArrowUp" ? -1 : 1),
                  ),
                );
                setCursor(next);
                document
                  .getElementById(`dk-search-result-${next}`)
                  ?.scrollIntoView({ block: "nearest" });
              }
            }}
          />
          <Button
            variant="outline"
            className="px-2 py-1"
            aria-label="Close search"
            onClick={() => dialog.current?.close()}
          >
            Esc
          </Button>
        </div>
        <div className="dk-search-scope">
          All projects and pages{" "}
          <span role="status">
            {results.length} {results.length === 1 ? "result" : "results"}
          </span>
        </div>
        <div
          id="dk-search-results"
          className="dk-search-results"
          role="listbox"
          aria-label="Workspace results"
        >
          {results.map((item, index) => (
            <Button
              key={item.selector}
              id={`dk-search-result-${index}`}
              role="option"
              aria-selected={index === selected}
              tabIndex={-1}
              variant="plain"
              className="dk-search-result"
              onClick={() => choose(item)}
            >
              <Icon name={item.variant ? "history" : "frame"} />
              <span>
                <strong>{item.name}</strong>
                <small>{item.context}</small>
              </span>
              <code>{item.selector}</code>
              <span className="dk-variant-badge">
                {item.variant ?? "Frame"}
              </span>
            </Button>
          ))}
          {!results.length && <p>No frames or variants match “{query}”.</p>}
        </div>
        <div className="dk-search-help">
          <kbd>↑</kbd> <kbd>↓</kbd> Navigate <kbd>↵</kbd> Open result
        </div>
      </dialog>
    </>
  );
}
