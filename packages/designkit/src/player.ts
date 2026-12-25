import type { Clock } from "./clock.js";
import { realTime } from "./clock.js";
import { maxDuration, scheduleTimeline } from "./timeline.js";
import type { TimelineEvent, TimelineMark, TimelineStep } from "./timeline.js";

export type Player = {
  readonly duration: number;
  readonly marks: TimelineMark[];
  readonly time: number;
  readonly playing: boolean;
  readonly error?: string;
  /** Moves forward to a time or mark. Rewinding requires a page reload. */
  seek(target: number | string): Promise<void>;
  play(speed?: number): void;
  pause(): void;
};

declare global {
  interface Window {
    designkitPlayer?: Player;
  }
}

const focusable =
  'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';

function isVisible(element: Element) {
  return (
    !element.closest("[inert]") &&
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  );
}

function withText(root: Element, matches: (text: string) => boolean) {
  const found = [root, ...root.querySelectorAll("*")].filter(
    (element) =>
      !["SCRIPT", "STYLE"].includes(element.tagName) &&
      isVisible(element) &&
      matches((element.textContent ?? "").replace(/\s+/g, " ").trim()),
  );
  // Keep the innermost elements, which are the ones showing the text.
  return found.filter(
    (element) =>
      !found.some((other) => other !== element && element.contains(other)),
  );
}

function findTarget(root: Element, target: string) {
  if (target.startsWith("text=")) {
    const text = target.slice(5).trim();
    const found = withText(root, (value) => value === text)[0];
    if (found) return found;
  } else {
    let elements: Element[];
    try {
      elements = [...root.querySelectorAll(target)];
    } catch {
      throw new Error(`"${target}" is not a valid CSS selector.`);
    }
    const found = elements.find(isVisible);
    if (found) return found;
  }
  throw new Error(`No visible element matches "${target}".`);
}

function createCursor(root: Element) {
  const cursor = document.createElement("div");
  cursor.setAttribute("aria-hidden", "true");
  cursor.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;opacity:0";
  cursor.innerHTML =
    '<span style="position:absolute;left:-18px;top:-18px;width:36px;height:36px;border-radius:50%;background:#7c6cff;opacity:0"></span>' +
    '<svg width="28" height="28" viewBox="0 0 28 28" style="position:absolute;left:-3px;top:-3px;overflow:visible;filter:drop-shadow(0 1px 2px #0006)"><path d="M3 3v19l5.2-4.7 3.4 7.6 3.6-1.6-3.4-7.5h7z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  document.body.append(cursor);
  const bounds = root.getBoundingClientRect();
  let position = { x: bounds.width * 0.6, y: bounds.height * 0.8 };
  let shown = false;
  return {
    get position() {
      return position;
    },
    move(next: { x: number; y: number }, duration: number) {
      const at = ({ x, y }: typeof next) => `translate(${x}px, ${y}px)`;
      cursor.animate(
        [
          { transform: at(position), opacity: shown ? 1 : 0 },
          { opacity: 1, offset: 0.2 },
          { transform: at(next), opacity: 1 },
        ],
        { duration, easing: "cubic-bezier(.3,0,.2,1)", fill: "forwards" },
      );
      position = next;
      shown = true;
    },
    pulse() {
      cursor.firstElementChild!.animate(
        [
          { transform: "scale(.3)", opacity: 0.55 },
          { transform: "scale(1.2)", opacity: 0 },
        ],
        { duration: 350, easing: "ease-out" },
      );
    },
  };
}

function insertText(field: Element, text: string) {
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  ))
    throw new Error("Typing needs an input or textarea.");
  // React tracks the value property, so use the native setter.
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field) as object,
    "value",
  )!.set!.call(field, field.value + text);
  field.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      data: text,
      inputType: "insertText",
    }),
  );
}

function pressKey(root: Element, key: string) {
  const target = document.activeElement ?? document.body;
  const init = {
    key,
    code: key === " " ? "Space" : key,
    bubbles: true,
    cancelable: true,
    composed: true,
  };
  const proceed = target.dispatchEvent(new KeyboardEvent("keydown", init));
  if (proceed) {
    if (key === "Tab") {
      const items = [...root.querySelectorAll<HTMLElement>(focusable)].filter(
        (item) => !item.matches(":disabled") && isVisible(item),
      );
      const next = items[items.indexOf(target as HTMLElement) + 1] ?? items[0];
      next?.focus({ focusVisible: true } as FocusOptions);
    } else if (
      (key === "Enter" && target.matches("a[href],button")) ||
      (key === " " && target.matches("button,input[type=checkbox]"))
    ) {
      (target as HTMLElement).click();
    } else if ([...key].length === 1 && target.matches("input,textarea")) {
      insertText(target, key);
    }
  }
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keyup", init),
  );
}

function describe(step: TimelineStep) {
  if (step.type === "press") return `press "${step.key}"`;
  if (step.type === "expect")
    return `expect${step.visible ? "Text" : "Hidden"} "${step.text}"`;
  if ("target" in step) return `${step.type} "${step.target}"`;
  return step.type;
}

function defaultDuration(root: Element) {
  let duration = 0;
  for (const animation of document.getAnimations()) {
    const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
    if (Number.isFinite(end)) duration = Math.max(duration, end);
  }
  for (const story of root.querySelectorAll("[data-designkit-story]"))
    duration = Math.max(
      duration,
      Number(story.getAttribute("data-designkit-story")),
    );
  return Math.min(Math.ceil(duration) || 2000, maxDuration);
}

export function createPlayer(
  clock: Clock,
  root: Element,
  onSettle: () => void,
): Player {
  const source = root.getAttribute("data-designkit-timeline");
  const { events, marks, duration } = source
    ? scheduleTimeline(JSON.parse(source) as TimelineStep[])
    : { events: [], marks: [], duration: defaultDuration(root) };
  const origin = clock.now;
  let position = 0;
  let playing = false;
  let rate = 1;
  let failure: string | undefined;
  let queue = Promise.resolve();
  let hovered: Element | undefined;
  let cursor: ReturnType<typeof createCursor> | undefined;

  function locate(target: string) {
    const element = findTarget(root, target);
    const box = element.getBoundingClientRect();
    return {
      element,
      point: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    };
  }

  function pointer(step: { type: "click" | "hover"; target: string }) {
    const { element, point } = locate(step.target);
    const hit = document.elementFromPoint(point.x, point.y);
    if (!hit || !(element.contains(hit) || hit.contains(element)))
      throw new Error(
        hit
          ? `"${step.target}" is covered by <${hit.tagName.toLowerCase()}>.`
          : `"${step.target}" is outside the frame.`,
      );
    const target = element.contains(hit) ? hit : element;
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: point.x,
      clientY: point.y,
      view: window,
    };
    // The target can move while the cursor travels to it.
    if (
      cursor &&
      (cursor.position.x !== point.x || cursor.position.y !== point.y)
    )
      cursor.move(point, 0);
    if (hovered !== target) {
      if (hovered?.isConnected)
        for (const type of ["pointerout", "mouseout"])
          hovered.dispatchEvent(
            new PointerEvent(type, { ...init, relatedTarget: target }),
          );
      for (const type of ["pointerover", "mouseover"])
        target.dispatchEvent(
          new PointerEvent(type, { ...init, relatedTarget: hovered }),
        );
      hovered = target;
    }
    for (const type of ["pointermove", "mousemove"])
      target.dispatchEvent(new PointerEvent(type, init));
    if (step.type === "hover") return;
    cursor?.pulse();
    const down = { ...init, button: 0, buttons: 1, detail: 1 };
    target.dispatchEvent(new PointerEvent("pointerdown", down));
    if (target.dispatchEvent(new MouseEvent("mousedown", down))) {
      const focus = target.closest<HTMLElement>(focusable);
      if (focus) focus.focus({ preventScroll: true });
      else (document.activeElement as HTMLElement | null)?.blur();
    }
    const up = { ...init, button: 0, buttons: 0, detail: 1 };
    target.dispatchEvent(new PointerEvent("pointerup", up));
    target.dispatchEvent(new MouseEvent("mouseup", up));
    target.dispatchEvent(new MouseEvent("click", up));
  }

  function perform({ step, part }: TimelineEvent) {
    switch (step.type) {
      case "click":
      case "hover":
        if (part === "move") {
          if (step.move)
            (cursor ??= createCursor(root)).move(
              locate(step.target).point,
              step.move,
            );
        } else pointer(step);
        break;
      case "press":
        pressKey(root, step.key);
        break;
      case "type": {
        const field = findTarget(root, step.target);
        if (part === 0) (field as HTMLElement).focus({ preventScroll: true });
        insertText(field, step.text[part as number]);
        break;
      }
      case "expect": {
        const found = withText(root, (text) => text.includes(step.text));
        if (Boolean(found.length) !== step.visible)
          throw new Error(
            step.visible
              ? `"${step.text}" is not visible.`
              : `"${step.text}" is visible.`,
          );
        break;
      }
    }
  }

  async function advance(time: number, last = events.length) {
    try {
      while (position < last && events[position].time <= time) {
        const event = events[position];
        await clock.advanceTo(origin + event.time);
        position++;
        try {
          perform(event);
        } catch (error) {
          throw new Error(
            `Timeline step ${event.index + 1} (${describe(event.step)}) at ${event.time} ms: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
          );
        }
        await clock.settle();
      }
      await clock.advanceTo(origin + time);
      onSettle();
    } catch (error) {
      failure ??= error instanceof Error ? error.message : String(error);
      playing = false;
      throw error;
    }
  }

  function enqueue(run: () => Promise<void>) {
    const result = queue.then(() => {
      if (failure) throw new Error(failure);
      return run();
    });
    queue = result.catch(() => {});
    return result;
  }

  const player: Player = {
    duration,
    marks,
    get time() {
      return clock.now - origin;
    },
    get playing() {
      return playing;
    },
    get error() {
      return failure;
    },
    seek(target) {
      return enqueue(() => {
        if (typeof target === "string") {
          const entry = marks.find(({ name }) => name === target);
          if (!entry) throw new Error(`Unknown timeline mark "${target}".`);
          // Steps after the mark can share its time, so stop at the mark.
          const index = events.findIndex(
            ({ step }) => step.type === "mark" && step.name === target,
          );
          return advance(entry.time, index + 1);
        }
        if (target < player.time - 1e-3)
          throw new Error("Reload the frame to rewind its timeline.");
        return advance(target);
      });
    },
    play(speed = 1) {
      rate = speed;
      if (playing) return;
      playing = true;
      let previous = realTime.now();
      const loop = async () => {
        while (playing) {
          await realTime.paint();
          const current = realTime.now();
          // A background tab or slow frame should not skip ahead.
          const elapsed = Math.min(current - previous, 100) * rate;
          previous = current;
          if (!playing) return;
          const next = Math.min(duration, player.time + elapsed);
          await enqueue(() => advance(next));
          if (next >= duration) playing = false;
        }
      };
      void loop().catch(() => {});
    },
    pause() {
      playing = false;
    },
  };
  return player;
}
