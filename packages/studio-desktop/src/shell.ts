import type { ShellAction, ShellState } from "./protocol.js";

declare global {
  interface Window {
    desktop: {
      act(action: ShellAction, id?: string): Promise<void>;
      subscribe(show: (state: ShellState) => void): void;
    };
  }
}

const picker = document.querySelector<HTMLSelectElement>("#repositories")!;
const actions = document.querySelector<HTMLSelectElement>("#folder-actions")!;
const status = document.querySelector<HTMLElement>("#status")!;
const error = document.querySelector<HTMLElement>("#error")!;

window.desktop.subscribe((state) => {
  const placeholder = new Option("Select a folder", "");
  placeholder.disabled = true;
  const choices = [placeholder];
  const counts = new Map<string, number>();
  for (const { name } of state.repositories)
    counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const { name, root, id, error } of state.repositories) {
    const label = counts.get(name) === 1 ? name : `${name} · ${root}`;
    const option = new Option(label + (error ? " (Needs attention)" : ""), id);
    option.title = root;
    choices.push(option);
  }
  picker.replaceChildren(...choices);
  picker.value = state.activeId ?? "";
  picker.disabled = !state.repositories.length;
  actions.disabled = !state.activeId;
  status.textContent = state.message;
  status.title = state.message;
  status.setAttribute("aria-busy", String(state.loading));
  error.textContent = state.error ?? "";
  error.title = state.error ?? "";
});

async function act(action: ShellAction) {
  try {
    await window.desktop.act(action, picker.value || undefined);
  } catch (cause) {
    error.textContent = cause instanceof Error ? cause.message : String(cause);
  }
}

picker.addEventListener("change", () => void act("open"));
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "button[data-action]",
)) {
  button.addEventListener(
    "click",
    () => void act(button.dataset.action as ShellAction),
  );
}

actions.addEventListener("change", () => {
  const action = actions.value as ShellAction;
  actions.value = "";
  if (action) void act(action);
});
