# Motion and interaction review

**Status:** Accepted on 2026-12-25 and extended to full stories. See [Motion, stories, and video](MOTION.md) for the current design. This review describes 0.7.0, before that work. Its plan to run steps through Playwright changed: they now run inside the page, so Studio and export play the same thing.

## Summary

Designkit already renders live React, so motion works in the browser. What it lacks is control over **time**: it cannot stop a frame at a chosen moment, replay it, or drive it through an interaction.

- **The feedback is accurate.** I reproduced its main export problem and found a small fix.
- **One feature unlocks the rest.** A controlled clock in the render page makes timed stills, film strips, video, and Studio playback possible.
- **It is feasible.** A prototype produced identical pixels at five moments across three runs, covering CSS animations, transitions, Web Animations, timers, and `requestAnimationFrame`.
- **Start with two fixes:** the still export and the slow `list`. Both are useful even if we stop there.
- **Video needs your decision.** `PRD.md` lists "No video" as non-negotiable, and `AGENTS.md` repeats it.

## What we have today

| Area            | Current behavior                                                                                                         | Code                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Frame rendering | Each frame is a live page at `/render/project/page/frame`. State, keyboard, mouse, and CSS motion work there.            | [render.tsx](../packages/designkit/src/render.tsx)                                                                         |
| Still export    | Injects `animation: none !important` and `transition: none !important`, then takes a screenshot.                         | [render.tsx:318](../packages/designkit/src/render.tsx#L318), [exporter.ts:529](../packages/designkit/src/exporter.ts#L529) |
| Reduced motion  | `list`, `check`, and export always emulate `prefers-reduced-motion: reduce`.                                             | [browser.ts:57](../packages/designkit/src/browser.ts#L57)                                                                  |
| Studio preview  | Animations play, but the preview ignores the pointer and is not keyboard focusable. There is no replay, pause, or speed. | [studio.tsx:449](../packages/designkit/src/studio.tsx#L449)                                                                |
| `check`         | Validates definitions, resources, and nested bounds. It does not judge the picture or run interactions.                  | [exporter.ts:235](../packages/designkit/src/exporter.ts#L235)                                                              |
| `list`          | Opens a browser page for every frame to find its nested frames.                                                          | [exporter.ts:219](../packages/designkit/src/exporter.ts#L219)                                                              |
| Flow links      | Store `from`, `to`, and an optional `toPage`. They have no trigger, so they can only be drawn.                           | [definitions.ts:52](../packages/designkit/src/definitions.ts#L52)                                                          |
| Threads         | A pin stores a position, not a time.                                                                                     | [thread-types.ts:20](../packages/designkit/src/thread-types.ts#L20)                                                        |

## What I tested

The prototypes ran outside the repository on macOS arm64 with the pinned Chromium 159 and Playwright 1.65.1. They are not production code.

### The export bug is real, and the fix is small

I exported an element that fades from opacity 1 to 0.

| Setup                                             | Result                                 |
| ------------------------------------------------- | -------------------------------------- |
| Current export                                    | Fully visible, which is wrong          |
| Same capture without our injected animation style | Hidden, which is the correct end state |

We already pass `animations: "disabled"` to Playwright. It moves finite animations to their end and resets infinite ones. Our injected style removes the animations first, so Playwright has nothing to finish.

Deleting the style alone is not enough. Nested frames are measured before the screenshot, so they could be caught mid-animation. A finished `translateX(0)` also computes to an identity matrix, which `nested.ts` currently rejects as a transform. We need to settle animations before measuring and accept identity transforms.

### `list` does far more work than needed

| `my-designs`: 339 frames, 11 nested | Time   |
| ----------------------------------- | ------ |
| `list --json` today                 | 85 s   |
| Reading the catalog only            | 0.67 s |

Names, sizes, variants, and source locations are already available after the first step. The remaining time goes to finding 11 nested frames.

### Time can be controlled

| Approach                                       | Result                                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Playwright `page.clock` plus animation seeking | Controls everything tested, but time passes before the pause. Early moments differed between two runs.            |
| Our own clock, frozen before the artwork loads | Pixels matched across three runs at 0, 100, 300, 600, and 1000 ms, including a real key press before the last one |

The prototype's timers could fire one tick late because of fractional 60 fps steps. The real version should advance in whole milliseconds and define what happens at the exact boundary.

### Video is possible without a separate encoder install

I captured 60 frames at 960×1200, taking about 33 ms per frame.

| Output        | Encoder                                  | Encode time | Size   | New dependency                                 |
| ------------- | ---------------------------------------- | ----------- | ------ | ---------------------------------------------- |
| Animated WebP | Sharp                                    | 0.9 s       | 176 KB | None                                           |
| GIF at 20 fps | Sharp                                    | 0.6 s       | 104 KB | None                                           |
| WebM (VP9)    | Chromium WebCodecs, Mediabunny container | 0.2 s       | 126 KB | Mediabunny, MPL-2.0, about 246 KB when bundled |

The sizes come from a simple test frame, so real designs will be larger. The WebM opened in Chromium with the right duration and size.

Playwright's bundled FFmpeg is not suitable. It cannot read PNG input, and our desktop app leaves it out. Playwright's screencast records JPEG frames in real time, so it would lose quality and repeatability.

## How it would work

### One clock in the shared render page

Add a clock script that loads before the artwork, only when a page is opened for timed capture or playback. It replaces timers, `Date`, `performance.now()`, and `requestAnimationFrame`, and moves CSS and Web Animations to the same time. Our readiness checks keep using the browser's real clock, so fonts and images can load while artwork time stays at zero.

```text
load page → freeze at 0 → wait for fonts and images → advance → capture
```

I recommend this over `page.clock`, which the feedback suggested, because `page.clock` exists only inside Playwright. Studio runs in a normal browser and needs the same clock. Sharing one keeps preview and export the same. `@sinonjs/fake-timers` (BSD-3-Clause) worked in the prototype, and the whole script was 31 KB.

Timed capture must also use `prefers-reduced-motion: no-preference`. Otherwise a design with proper reduced-motion styles would export no motion.

### 1. Export a moment

```sh
npx designkit export --frame game/perks/choose --at 300
```

```tsx
<Frame exports={[{ format: "png" }, { format: "png", at: 300 }]} />
```

- Without `at`, export the end state.
- Put `at` on the export preset instead of on `<Frame>`. One frame can then export several moments through the existing preset system.
- Name the files `choose@300ms.png`. Time also has to be part of the cache key, collision checks, and `export-status`.

### 2. Film strip

```sh
npx designkit export --frame game/perks/choose --strip 0-1200 --count 8
```

This produces one PNG with evenly spaced, labeled moments. It should come before video, because agents can inspect it and it needs no new dependency.

### 3. Steps

```tsx
<Frame
  id="choose"
  steps={[
    press("Enter"),
    wait(100),
    shot("to-type"),
    press("ArrowRight"),
    press("Enter"),
    wait(300),
    shot("picked"),
    expectText("Permanent"),
  ]}
/>
```

- Steps are plain data checked during discovery. They contain no callbacks, so `list --json` can report them.
- I suggest `wait` and `shot` instead of the proposed `at(100, "to-type")`. There, `at` could mean 100 ms from the start or since the last action.
- Start with `press`, `click`, `hover`, `wait`, `shot`, `expectText`, and `expectFocus`.
- `check` runs the steps and reports the failing step. Export uses the same run for named stills, film strips, and video.
- Steps run in Playwright. In my test, a scripted Tab event did not move focus, while Playwright's Tab did. Studio should therefore show the rendered result of the steps instead of imitating them.

This is for checking a design, not a general test framework. Loops, conditions, and custom code belong in Playwright.

### 4. Studio playback

Add a **Motion** mode to the focused Frame view, for one frame at a time.

- **Controls:** replay, pause, a time slider, and 0.25×, 0.5×, and 1× speed.
- **Interact:** pass the mouse and keyboard to the frame. Escape returns control to Studio.
- **Rewind:** JavaScript cannot run backwards, so moving the slider back restarts the frame and fast-forwards. After live interaction, that would lose the input, so offer replay instead.
- **Timed comments:** add an optional time to a pin. The agent brief can then say "at 400 ms, this is too fast". Older Studio versions would skip those threads, as they already do with Flow page pins.

A quick test confirmed that Studio can pause, seek, and slow down CSS and Web Animations inside a preview. JavaScript motion needs the shared clock.

### 5. Animated export

```sh
npx designkit export --frame game/perks/choose --format webm --duration 1200 --fps 60
```

Advance the clock one picture at a time, so slow rendering never drops frames. At the measured speed, three seconds at 60 fps would take about six seconds to capture at 960×1200. Pictures should go to the encoder as they are captured, with limits on duration and total pixels.

Animated WebP could ship first because Sharp already supports it. WebM can follow. I would not promise MP4: this Chromium reported H.264 support on my Mac, but I have not checked other platforms or the licensing. Audio stays out.

### 6. Playable flows

Mark an element in the artwork with its target frame. A **Play** view in Studio opens that frame when the element is clicked. The current links need this extra information because they do not say what triggers them. Opening a new frame starts it fresh, so shared state between screens is out of scope.

## Limits to state clearly

- **Not tested:** Motion, GSAP, canvas, WebGL, SVG SMIL animation, Linux, and Windows. Canvas and most libraries should follow timers and `requestAnimationFrame`, but need fixtures before we claim support.
- **Outside the clock:** `<video>`, animated images, Web Workers, and scroll-driven animations.
- **Needs care:** custom playback rates and animations the author has paused. The prototype ignores both.
- **End state is not always obvious.** Finishing CSS motion does not fire a three-second timer. The default should settle animations only, and `--at` should cover the rest.
- **Still exports will change** for designs that relied on motion being removed. This needs a release note.

## Suggested order

| Slice                                      | Size   | Result                                                     |
| ------------------------------------------ | ------ | ---------------------------------------------------------- |
| 1. Correct end state in still exports      | Small  | Fixes wrong images                                         |
| 2. Fast `list`, with `--nested` on request | Small  | 85 s becomes about 1 s on `my-designs`                     |
| 3. Shared clock and `--at`                 | Medium | Replaces the `freezeAt` hack and supports everything below |
| 4. Film strip                              | Small  | Agents can review motion                                   |
| 5. Steps in `check` and export             | Large  | Replaces the custom interaction scripts                    |
| 6. Studio Motion mode                      | Large  | People can review motion and leave timed comments          |
| 7. Animated WebP, then WebM                | Medium | Shareable motion                                           |
| 8. Playable flows                          | Medium | Clickable prototypes                                       |

This differs from the feedback in two places. The film strip moves ahead of steps because it is cheap and useful alone. Video moves after Studio playback because it helps sharing more than reviewing.

Slices 1–4 make a sensible first release. Slices 5 and 6 are independent of each other, so either can go next.

I agree with the feedback that we should not build an animation library or a keyframe editor. CSS and existing libraries cover that, and an editor would break the rule that source code is the only place designs are edited.

## Decisions for you

1. **Do we lift the "No video" rule?** I recommend replacing it with "No video editing, audio, or animation authoring; rendering a frame's own motion is allowed." Slices 1–6 do not depend on this.
2. **Can the default still export change to the end state?** I recommend yes. The current output is wrong for these designs, and an opt-in would keep the trap.
3. **Can `list` stop reporting nested frames by default?** I recommend yes, with `list --nested` for the full result. It changes the JSON output, and `list` would no longer notice a frame that fails to render. `check` still would.
4. **After the first release, steps or Studio playback?** I recommend steps if agents remain the main users, and Studio playback if you mostly review motion yourself.
