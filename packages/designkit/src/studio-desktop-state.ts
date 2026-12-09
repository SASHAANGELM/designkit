import type { ThreadAnchor } from "./thread-types.js";

export const desktop = Boolean(
  document.querySelector('meta[name="designkit-desktop"]'),
);
const key = "designkit.desktop.view";

export interface FeedbackDraft {
  anchor?: ThreadAnchor;
  moving?: boolean;
  threadId?: string;
  opening?: string;
  reply?: string;
  edit?: { id: string; original: string; text: string };
}

interface TemporaryView {
  route: string;
  camera?: { x: number; y: number; scale: number };
  draft?: FeedbackDraft;
}

export function readTemporaryView(): TemporaryView | undefined {
  if (!desktop) return;
  try {
    const state = JSON.parse(
      sessionStorage.getItem(key) ?? "null",
    ) as TemporaryView | null;
    if (!state || state.route !== location.search) return;
    const camera = state.camera;
    if (
      camera &&
      (![camera.x, camera.y, camera.scale].every(Number.isFinite) ||
        camera.scale <= 0)
    )
      return;
    return state;
  } catch {
    // Session storage can be unavailable independently of Studio.
  }
}

export function saveTemporaryView(
  camera: TemporaryView["camera"],
  anchor?: ThreadAnchor,
  threadId?: string,
  moving?: boolean,
) {
  const draft: FeedbackDraft = { anchor, threadId, moving };
  for (const field of document.querySelectorAll<HTMLTextAreaElement>(
    "textarea[data-studio-draft]",
  )) {
    if (field.value === (field.dataset.savedText ?? "")) continue;
    if (field.dataset.studioDraft === "opening") draft.opening = field.value;
    if (field.dataset.studioDraft === "reply") draft.reply = field.value;
    if (field.dataset.studioDraft === "edit" && field.dataset.comment) {
      draft.edit = {
        id: field.dataset.comment,
        original: field.dataset.savedText ?? "",
        text: field.value,
      };
    }
  }
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        route: location.search,
        camera,
        draft: anchor || draft.reply || draft.edit ? draft : undefined,
      } satisfies TemporaryView),
    );
  } catch {
    // The running view still holds its current state.
  }
}
