# Motion, stories, and video

**Status:** Stages 1 and 2 are part of Designkit 0.8.0. Stage 3 is planned. The [first review](MOTION_REVIEW.md) records the measurements behind this plan. The [Motion Canvas comparison](MOTION_CANVAS_COMPARISON.md) explains the direction for stage 3, and the [motion plan](MOTION_PLAN.md) lists its steps.

## Goal

An agent should be able to build a whole story in one project: screens, states, transitions, and the choices that lead between them. The same source should play in Studio, respond to a person, pass automated checks, and export as video.

## How it fits together

| Piece        | Job                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------- |
| `<Story>`    | Holds the scenes and shows one at a time, with transitions between them                      |
| `<Scene>`    | One state or screen. It can leave after a set time, or wait for an interaction               |
| `useStory()` | Lets artwork change scenes from a click, a key, or any other code                            |
| `timeline`   | A script on the frame: wait, click, type, check, and name moments                            |
| Clock        | Controls timers, `Date`, animation frames, CSS motion, Web Animations, and video in the page |
| Player       | Runs the timeline on that clock. Studio, `check`, and export all use it                      |

Time and interaction both drive a story. `<Scene duration={1800}>` moves on by itself. A scene without a duration stays until something calls `go()`. The timeline plays the part of the person, so the video shows real clicks changing real state.

```tsx
<Frame
  id="story"
  name="Perk story"
  width={1280}
  height={720}
  timeline={[
    wait(3000),
    click("text=Bolt"),
    wait(2500),
    click("#forever"),
    wait(1500),
    expectText("Bolt unlocked"),
    mark("result"),
    wait(1500),
  ]}
>
  <PerkStory />
</Frame>
```

[Complete example](../examples/basic/src/story.example.tsx) · [API reference](SDK.md#animate-a-frame)

## In Studio

Select a frame and choose **Play**.

- **Timeline** plays the script with the cursor visible. Pause, drag the slider, jump to a mark, or change speed from 0.25× to 2×.
- **Interact** hands the frame to you. Click, type, and take a different path from the script.
- Studio reopens the player after a source change, so you can watch while an agent edits.
- Choose **WebM video** or **MP4 video** under **Export** to save it.

Source code remains the only place designs are edited. Studio plays and reviews.

## Stages

### 1. Correct stills and fast discovery — done

Still exports show where finite animations end. `list` reads the catalog only, and `--nested` adds nested frames.

### 2. Stories, playback, and video — done

Everything in the table above, plus `--at`, `--strip`, `--format webm`, and `--format mp4`.

### 3. Editing in code — planned

The [motion plan](MOTION_PLAN.md) covers comments at a moment, partial export, sound, clips, footage, and a timing overview, in that order.

A visual timeline editor would let Studio write source, which the project currently rules out. That needs a separate decision.

## Limits

- Pages cannot run backwards. Studio rewinds by reloading the frame and fast-forwarding.
- Timeline clicks and keys are simulated inside the page. React handlers, focus, and form fields work. CSS `:hover` and native controls such as open select menus do not respond. Use **Interact** for those.
- Web Workers, animated GIF or WebP images, SVG SMIL, and scroll-driven animations do not follow the clock. Animations paused by script are also not tracked reliably.
- `<video autoPlay muted>` follows the clock. Calling `play()` from code is not covered.
- Network responses arrive in real time, so keep data local for repeatable output.
- MP4 depends on H.264 support in the installed Chromium. WebM is the portable choice. Video has no audio yet.
- Tested on macOS arm64 with CSS, Web Animations, timers, Motion 15.0.3, and GSAP 3.15.1. Linux, Windows, and the desktop app still need a pass.
