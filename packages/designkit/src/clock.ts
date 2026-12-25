// Imported first by the render page, so artwork and React see this clock.
// `?clock` freezes page time at zero. Loading still uses real time.

const nativeNow = performance.now.bind(performance);
const nativeFrame = window.requestAnimationFrame.bind(window);
const nativeTimeout = window.setTimeout.bind(window);

export const realTime = {
  now: nativeNow,
  paint: () => new Promise<void>((resolve) => nativeFrame(() => resolve())),
  wait: (ms: number) =>
    new Promise<void>((resolve) => void nativeTimeout(resolve, ms)),
};

const frameDuration = 1000 / 60;
const epoch = Date.UTC(2025, 0, 1);
const epsilon = 1e-6;

type Timer = { time: number; run: () => void; interval?: number };
type Tracked = { start: number; base: number; done: boolean };
type Clip = { start: number; base: number };

export type Clock = {
  readonly now: number;
  /** Runs work due up to an absolute time, then settles artwork and media. */
  advanceTo(target: number): Promise<void>;
  /** Lets React commit and starts new animations at the current time. */
  settle(): Promise<void>;
};

declare global {
  interface Window {
    designkitClock?: Clock;
  }
}

function installClock(): Clock {
  let now = 0;
  let nextId = 1_000_000;
  let running = false;
  let nextEnd = Infinity;
  const timers = new Map<number, Timer>();
  let frames = new Map<number, FrameRequestCallback>();
  let frameTime = 0;
  const animations = new WeakMap<Animation, Tracked>();
  const clips = new WeakMap<HTMLVideoElement, Clip>();

  const channel = new MessageChannel();
  const turn = () =>
    new Promise<void>((resolve) => {
      channel.port1.onmessage = () => resolve();
      channel.port2.postMessage(0);
    });
  // React commits in one task and flushes effects in the next.
  async function flush() {
    for (let index = 0; index < 4; index++) await turn();
  }

  function guard(run: () => void) {
    try {
      run();
    } catch (error) {
      reportError(error);
    }
  }

  function schedule(
    handler: TimerHandler,
    delay: number | undefined,
    args: unknown[],
    repeat: boolean,
  ) {
    if (typeof handler !== "function")
      throw new TypeError("Timers need a function.");
    // A minimum delay inside callbacks keeps zero-delay loops finite.
    const ms = Math.max(Number(delay) || 0, repeat || running ? 1 : 0);
    const id = nextId++;
    timers.set(id, {
      time: now + ms,
      run: () => handler(...args),
      interval: repeat ? ms : undefined,
    });
    return id;
  }

  const nativeClear = window.clearTimeout.bind(window);
  const clear = (id?: number) => {
    if (id !== undefined && !timers.delete(id)) nativeClear(id);
  };
  const replacements = {
    setTimeout: (handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      schedule(handler, delay, args, false),
    setInterval: (handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      schedule(handler, delay, args, true),
    clearTimeout: clear,
    clearInterval: clear,
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      if (!frames.size)
        frameTime =
          (Math.floor(now / frameDuration + epsilon) + 1) * frameDuration;
      const id = nextId++;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id: number) => void frames.delete(id),
    requestIdleCallback: (callback: IdleRequestCallback) =>
      schedule(
        () => callback({ didTimeout: false, timeRemaining: () => 10 }),
        1,
        [],
        false,
      ),
    cancelIdleCallback: clear,
    Date: new Proxy(Date, {
      construct: (target, args, newTarget) =>
        Reflect.construct(
          target,
          args.length ? args : [epoch + now],
          newTarget,
        ),
      apply: (target) => new target(epoch + now).toString(),
      get: (target, key, receiver) =>
        key === "now"
          ? () => Math.floor(epoch + now)
          : Reflect.get(target, key, receiver),
    }),
  };
  Object.assign(window, replacements);
  performance.now = () => now;
  // Repeated captures need repeatable particles, jitter, and IDs.
  let seed = 0x9e3779b9;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };

  function syncAnimations() {
    let finished = false;
    nextEnd = Infinity;
    for (const animation of document.getAnimations()) {
      if (animation.timeline !== document.timeline) continue;
      let tracked = animations.get(animation);
      if (!tracked || tracked.done) {
        if (animation.playState !== "running") continue;
        const rate = animation.playbackRate;
        const current = Number(animation.currentTime ?? 0);
        tracked = {
          start: now,
          base: rate < 0 || animation.pending ? current : 0,
          done: false,
        };
        animation.pause();
        animations.set(animation, tracked);
      }
      const rate = animation.playbackRate;
      if (!rate) continue;
      const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
      const local = tracked.base + (now - tracked.start) * rate;
      const left = rate > 0 ? (end - local) / rate : local / -rate;
      if (left <= epsilon) {
        animation.finish();
        tracked.done = true;
        finished = true;
      } else {
        animation.currentTime = local;
        nextEnd = Math.min(nextEnd, now + left);
      }
    }
    return finished;
  }

  async function sync() {
    for (let attempt = 0; attempt < 20; attempt++) {
      if (!syncAnimations()) return;
      // The browser dispatches animationend and finish on its next frame.
      await realTime.paint();
      await flush();
    }
  }

  async function syncClips() {
    for (const video of document.querySelectorAll("video")) {
      let clip = clips.get(video);
      if (!clip) {
        if (!video.autoplay && video.paused) continue;
        clip = { start: now, base: video.currentTime };
        clips.set(video, clip);
      }
      video.pause();
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)
        await media(video, "loadeddata");
      let time = clip.base + ((now - clip.start) / 1000) * video.playbackRate;
      if (video.loop && video.duration) time %= video.duration;
      time = Math.min(time, video.duration || 0);
      if (Math.abs(video.currentTime - time) < 0.001) continue;
      const seeked = media(video, "seeked");
      video.currentTime = time;
      await seeked;
    }
  }

  function media(video: HTMLVideoElement, event: "loadeddata" | "seeked") {
    return new Promise<void>((resolve, reject) => {
      const fail = () =>
        reject(
          new Error(`Could not read video ${video.currentSrc || video.src}`),
        );
      const timeout = nativeTimeout(fail, 15_000);
      const done = () => {
        nativeClear(timeout);
        video.removeEventListener(event, done);
        resolve();
      };
      if (video.error) return fail();
      video.addEventListener(event, done);
      video.addEventListener("error", fail, { once: true });
    });
  }

  // Later scenes can mount images and fonts long after the first commit.
  async function loadAssets() {
    await Promise.all(
      Array.from(document.images, async (image) => {
        if (image.complete || !image.currentSrc) return;
        image.loading = "eager";
        await image.decode().catch(() => {
          throw new Error(`Could not decode image ${image.currentSrc}`);
        });
      }),
    );
    if (document.fonts.status === "loading") await document.fonts.ready;
  }

  async function settle() {
    await flush();
    await sync();
    await loadAssets();
    await syncClips();
  }

  return {
    get now() {
      return now;
    },
    settle,
    async advanceTo(target) {
      for (;;) {
        let next = Math.min(nextEnd, frames.size ? frameTime : Infinity);
        for (const timer of timers.values()) next = Math.min(next, timer.time);
        if (next > target + epsilon) break;
        now = Math.max(now, next);
        let ran = false;
        running = true;
        const due = [...timers]
          .filter(([, timer]) => timer.time <= now + epsilon)
          .sort(([, a], [, b]) => a.time - b.time);
        for (const [id, timer] of due) {
          if (!timers.has(id)) continue;
          if (timer.interval) timer.time += timer.interval;
          else timers.delete(id);
          guard(timer.run);
          ran = true;
        }
        if (frames.size && frameTime <= now + epsilon) {
          const callbacks = frames;
          frames = new Map();
          for (const callback of callbacks.values()) guard(() => callback(now));
          ran = true;
        }
        running = false;
        if (ran) await flush();
        await sync();
      }
      now = Math.max(now, target);
      await settle();
    },
  };
}

if (new URLSearchParams(location.search).has("clock"))
  window.designkitClock = installClock();
