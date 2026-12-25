import { useCallback, useEffect, useRef, useState } from "react";
import type { Player } from "./player.js";
import type { RootInfo } from "./render-types.js";
import { Button } from "./studio-ui/button.js";
import { Icon } from "./studio-ui/icon.js";
import { NativeSelect } from "./studio-ui/native-select.js";

const storageKey = "designkit-player";

/** The player reopens after a source change reloads Studio. */
export function savedPlayer() {
  try {
    return sessionStorage.getItem(storageKey) ?? undefined;
  } catch {
    return undefined;
  }
}

export function savePlayer(selector: string | undefined) {
  try {
    if (selector) sessionStorage.setItem(storageKey, selector);
    else sessionStorage.removeItem(storageKey);
  } catch {
    // Playback works without persistence.
  }
}

type Mode = "timeline" | "interact";
type Status = Pick<Player, "time" | "duration" | "playing" | "marks">;
type Target = { time: number; play: boolean };

const seconds = (ms: number) => (ms / 1000).toFixed(2);
const modeClass =
  "min-h-7 px-2.5 text-xs aria-pressed:border-studio-accent aria-pressed:text-studio-accent";

async function openFrame(stage: HTMLElement, src: string, title: string) {
  const iframe = document.createElement("iframe");
  // Named when shown, so only one copy is exposed at a time.
  iframe.dataset.title = title;
  iframe.src = src;
  iframe.className = "studio-transparency-grid absolute inset-0 block border-0";
  iframe.style.cssText = "width:100%;height:100%;opacity:0";
  stage.append(iframe);
  const deadline = performance.now() + 20_000;
  while (iframe.isConnected) {
    const page = iframe.contentWindow;
    if (page?.designkitRender?.status === "error")
      throw new Error(page.designkitRender.error);
    if (page?.designkitRender?.status === "ready") break;
    if (performance.now() > deadline)
      throw new Error("The frame did not become ready within 20 seconds.");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return iframe;
}

export function FramePlayer({
  frame,
  selector,
  onClose,
}: {
  frame: RootInfo;
  selector: string;
  onClose: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLIFrameElement | null>(null);
  const player = useRef<Player | null>(null);
  const target = useRef<Target | null>(null);
  const busy = useRef(false);
  const speed = useRef(1);
  const [mode, setMode] = useState<Mode>("timeline");
  const [status, setStatus] = useState<Status>();
  const [scrub, setScrub] = useState<number>();
  const [error, setError] = useState<string>();
  const [rate, setRate] = useState(1);
  const [scale, setScale] = useState(1);

  const show = useCallback((iframe: HTMLIFrameElement) => {
    for (const other of [...(stage.current?.children ?? [])])
      if (other !== iframe) other.remove();
    iframe.style.opacity = "1";
    iframe.title = iframe.dataset.title!;
    current.current = iframe;
  }, []);

  // Artwork cannot run backwards, so rewinding loads the frame again and
  // fast-forwards. The previous picture stays up until the new one is ready.
  const request = useCallback(
    async (next: Target) => {
      target.current = next;
      setError(undefined);
      if (busy.current) return;
      busy.current = true;
      player.current?.pause();
      try {
        while (target.current) {
          const { time, play }: Target = target.current;
          let iframe = current.current;
          let active = player.current;
          if (!iframe || !active || active.error || time < active.time - 1) {
            if (!stage.current) return;
            iframe = await openFrame(
              stage.current,
              `/render/${selector}?clock=1`,
              `${frame.name} playback`,
            );
            iframe.style.pointerEvents = "none";
            iframe.tabIndex = -1;
            if (!iframe.isConnected) return;
            active = iframe.contentWindow!.designkitPlayer!;
          }
          player.current = active;
          try {
            await active.seek(
              Math.min(Math.max(time, active.time), active.duration),
            );
          } finally {
            if (iframe !== current.current) show(iframe);
          }
          if (target.current?.time !== time) continue;
          target.current = null;
          setScrub(undefined);
          if (play) active.play(speed.current);
        }
      } catch (reason) {
        target.current = null;
        setScrub(undefined);
        setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        busy.current = false;
      }
    },
    [frame.name, selector, show],
  );

  const interact = useCallback(async () => {
    player.current?.pause();
    player.current = null;
    setStatus(undefined);
    setError(undefined);
    try {
      const iframe = await openFrame(
        stage.current!,
        `/render/${selector}`,
        `${frame.name} interactive preview`,
      );
      if (!iframe.isConnected) return;
      show(iframe);
      iframe.contentWindow!.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !event.defaultPrevented)
          container.current?.focus();
      });
      iframe.contentWindow!.focus();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [frame.name, selector, show]);

  useEffect(() => {
    const element = stage.current!;
    if (mode === "timeline") void request({ time: 0, play: true });
    else void interact();
    return () => {
      player.current?.pause();
      player.current = null;
      current.current = null;
      target.current = null;
      busy.current = false;
      element.replaceChildren();
    };
  }, [mode, request, interact]);

  useEffect(() => {
    container.current?.focus();
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setScale(
        Math.max(
          0.01,
          Math.min(
            (contentRect.width - 32) / frame.width,
            (contentRect.height - 32) / frame.height,
          ),
        ),
      ),
    );
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, [frame.width, frame.height]);

  useEffect(() => {
    if (mode !== "timeline") return;
    let id = 0;
    const poll = () => {
      const active = player.current;
      if (active) {
        const { time, duration, playing, marks } = active;
        setStatus((previous) =>
          previous?.time === time &&
          previous.playing === playing &&
          previous.duration === duration
            ? previous
            : { time, duration, playing, marks },
        );
        if (active.error) setError(active.error);
      }
      id = requestAnimationFrame(poll);
    };
    id = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(id);
  }, [mode]);

  const time = scrub ?? status?.time ?? 0;
  const duration = status?.duration ?? frame.timeline?.duration ?? 0;
  const ended = Boolean(status) && time >= duration - 1;

  function toggle() {
    const active = player.current;
    if (!active) return;
    if (active.playing) active.pause();
    else void request({ time: ended ? 0 : active.time, play: true });
  }

  function seek(next: number) {
    setScrub(next);
    void request({ time: next, play: false });
  }

  return (
    <div
      ref={container}
      className="absolute inset-0 z-20 grid grid-rows-[minmax(0,1fr)_auto] bg-studio-canvas outline-none"
      role="region"
      aria-label={`${frame.name} player`}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") onClose();
        if (
          event.key === " " &&
          mode === "timeline" &&
          !(event.target as Element).matches("button,select")
        ) {
          event.preventDefault();
          toggle();
        }
      }}
    >
      <div
        ref={viewport}
        className="relative grid min-h-0 min-w-0 place-items-center overflow-hidden"
      >
        <div
          className="overflow-hidden"
          style={{
            width: Math.floor(frame.width * scale),
            height: Math.floor(frame.height * scale),
          }}
        >
          <div
            ref={stage}
            className="relative origin-top-left"
            style={{
              width: frame.width,
              height: frame.height,
              transform: `scale(${scale})`,
            }}
          />
        </div>
      </div>
      <div className="grid gap-2 border-0 border-t border-solid border-studio-border bg-studio-panel px-3 py-2.5 text-xs">
        {error && (
          <p className="m-0 break-words text-studio-error" role="alert">
            {error}
          </p>
        )}
        {mode === "timeline" && (
          <div className="relative pb-3">
            <input
              type="range"
              className="m-0 block w-full accent-studio-accent"
              aria-label="Timeline position"
              aria-valuetext={`${seconds(time)} of ${seconds(duration)} seconds`}
              min={0}
              max={duration}
              step={1}
              value={Math.min(time, duration)}
              onChange={(event) => seek(Number(event.target.value))}
            />
            {status?.marks.map(({ name, time }) => (
              <Button
                key={name}
                variant="plain"
                className="absolute top-[17px] -translate-x-1/2 border-0 bg-transparent p-0 text-[10px] text-studio-muted hover:text-studio-accent"
                style={{
                  left: `calc(8px + (100% - 16px) * ${duration ? time / duration : 0})`,
                }}
                aria-label={`Go to ${name}`}
                onClick={() => seek(time)}
              >
                {name}
              </Button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {mode === "timeline" ? (
            <>
              <Button
                className="min-h-7 w-20 px-2.5 text-xs"
                disabled={!status}
                onClick={toggle}
              >
                <Icon name={status?.playing ? "pause" : "play"} />
                {status?.playing ? "Pause" : ended ? "Replay" : "Play"}
              </Button>
              <output className="font-studio-mono tabular-nums">
                {seconds(time)} / {seconds(duration)} s
              </output>
              <NativeSelect
                className="!w-auto"
                aria-label="Playback speed"
                value={rate}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  speed.current = next;
                  setRate(next);
                  if (player.current?.playing) player.current.play(next);
                }}
              >
                {[0.25, 0.5, 1, 2].map((value) => (
                  <option key={value} value={value}>
                    {value}×
                  </option>
                ))}
              </NativeSelect>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                className="min-h-7 px-2.5 text-xs"
                onClick={() => void interact()}
              >
                <Icon name="history" /> Restart
              </Button>
              <span className="text-studio-muted">
                Click and type in the frame. Press Escape to leave it.
              </span>
            </>
          )}
          <span
            className="ms-auto flex gap-1"
            role="group"
            aria-label="Player mode"
          >
            <Button
              variant="outline"
              className={modeClass}
              aria-pressed={mode === "timeline"}
              onClick={() => setMode("timeline")}
            >
              Timeline
            </Button>
            <Button
              variant="outline"
              className={modeClass}
              aria-pressed={mode === "interact"}
              onClick={() => setMode("interact")}
            >
              Interact
            </Button>
          </span>
          <Button
            variant="ghost"
            className="min-h-7 px-2 text-xs"
            onClick={onClose}
          >
            <Icon name="close" /> Close player
          </Button>
        </div>
      </div>
    </div>
  );
}
