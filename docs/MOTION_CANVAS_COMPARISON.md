# Designkit and Motion Canvas

**Status:** Accepted. The [motion plan](MOTION_PLAN.md) sets the order and commits. Nothing described under "What to build" exists yet unless it says so.

## Short answer

[Motion Canvas](https://github.com/motion-canvas/motion-canvas) and Designkit both turn code into repeatable video. They start from different places. Motion Canvas draws an animation on a canvas and runs it like a script. Designkit plays a real React interface and lets a script or a person use it.

- **Keep our foundation.** React, CSS, and the page clock give us real interfaces, interaction, and automated checks. Motion Canvas has none of these.
- **Borrow its ideas for making video.** Sound, clips, and visible timing are the biggest gaps.
- **Do not depend on it.** Its elements cannot be used in our React frames, and development has nearly stopped.
- **Studio stays read-only.** Every feature below is written in code by an agent. Studio plays it, shows it, and collects comments.

I read the Motion Canvas source at commit `7b91435c`, but did not run it.

## The same story in both

A card appears, a sound plays, and the card moves.

**Motion Canvas:** a script draws and moves objects.

```tsx
export default makeScene2D(function* (view) {
  const card = createRef<Rect>();
  view.add(<Rect ref={card} width={300} height={180} fill="#fff" />);
  sound(whoosh).gain(-6).play();
  yield* all(card().x(400, 0.6), card().opacity(1, 0.3));
  yield* waitUntil("result");
});
```

**Designkit today:** the interface has scenes, and the timeline uses it.

```tsx
<Frame
  id="story"
  name="Story"
  width={1280}
  height={720}
  timeline={[wait(600), click("text=Continue"), wait(800), mark("result")]}
>
  <Story transition="slide-left">
    <Scene id="intro">
      <Intro />
    </Scene>
    <Scene id="result">
      <Result />
    </Scene>
  </Story>
</Frame>
```

## What is similar

| Idea                 | Motion Canvas                                         | Designkit                                        |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------ |
| Source of truth      | TypeScript                                            | TypeScript and React                             |
| Structure            | Scenes with transitions                               | Scenes with transitions                          |
| Repeatable output    | Time advances one frame at a time, with seeded random | The page clock controls time, with seeded random |
| Going back in time   | Restarts and fast-forwards                            | Restarts and fast-forwards                       |
| Named moments        | `waitUntil("name")`                                   | `mark("name")`                                   |
| Preview while coding | Browser editor with hot reload                        | Studio player reopens after a change             |
| Runs locally         | Yes                                                   | Yes                                              |
| Licence              | MIT                                                   | MIT                                              |

## What is different

| Area             | Motion Canvas                                               | Designkit                                                |
| ---------------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| Drawing          | Its own objects on a canvas. The JSX is not React           | Real React, HTML, and CSS                                |
| Interaction      | Watch only. Presentation mode can step through slides       | Click, type, and choose a path. A script can do the same |
| Scene order      | Fixed list                                                  | Can branch from user choices                             |
| Animation        | Script steps, parallel groups, springs, and reactive values | CSS, Web Animations, or a library such as Motion or GSAP |
| Sound            | Music track and sounds with trim, volume, and speed         | **None**                                                 |
| Video clips      | Play, pause, seek, loop, and speed                          | Only `<video autoPlay muted>`                            |
| Timeline view    | Scenes, named moments, slides, and sound wave               | Slider with marks                                        |
| Editor           | Writes timing changes to `.meta` files                      | Never writes source                                      |
| Export           | Button in the editor. MP4 needs an FFmpeg plugin            | CLI or Studio. WebM and MP4 without FFmpeg               |
| Checks           | None for the content of a video                             | `expectText`, `expectHidden`, `check`, and film strips   |
| Review           | None                                                        | Comment threads, variants, and an agent brief            |
| Special graphics | Code blocks, LaTeX, cameras, paths, and shaders             | Anything React can render, but no ready-made versions    |

**Where Motion Canvas is better:** sound, footage, precise choreography, and seeing the timing of a whole video.

**Where Designkit is better:** product interfaces, interactive stories, export without opening an editor, and letting an agent check its own work.

## Why not use Motion Canvas directly

- **Two ways to draw.** Its canvas objects cannot contain our React components. Adding them would break the "one shared render path" rule.
- **Little recent activity.** The last stable release, 3.17.2, was on 14 December 2024. Between 16 February 2025 and December 2026, the main branch gained one commit, which updated a docs domain.
- **FFmpeg licence.** Its MP4 plugin uses `ffmpeg-ffprobe-static`, which is GPL-3.0-or-later. Our export does not need FFmpeg.

The MIT licence lets us reuse ideas and small pieces of code, provided copied code keeps its notice.

## What to build

| Order | Feature                       | Size         | Why                                            |
| ----- | ----------------------------- | ------------ | ---------------------------------------------- |
| 1     | Comments at a moment          | Small        | Lets you direct the agent with exact timing    |
| 2     | Sound                         | Medium       | The biggest gap in finished video              |
| 3     | Clips and footage             | Medium–large | Turns stories into edited video                |
| 4     | Timing overview               | Medium       | Shows scenes, clips, and sounds at a glance    |
| 5     | Export part of a video        | Small        | Faster checks while an agent works             |
| 6     | Animation and graphics guides | Small        | Most of this already works with React packages |

The API names below are suggestions. The motion plan moves partial export earlier because it is small.

### 1. Comments at a moment

**You see:** Pause the player, click the artwork, and write "this is too fast". The comment appears on the slider at that time.

**The agent receives:** the frame, the pin, `Time: 2400 ms`, the active scene, and a ready command:

```sh
npx designkit export --frame game/perks/story --at 2400
```

**How:**

- Add optional `time` and `scene` fields to the frame anchor in `thread-types.ts` and `threads.ts`. Existing threads stay valid.
- Add pins and slider markers to `studio-player.tsx`.
- Add the time and command to `agent-brief.ts`.

**Watch for:** Timing changes can move a comment away from its subject. Saving the scene lets Studio warn about that. Comments start in Timeline mode only, because an Interact path cannot be replayed. Older Designkit versions will reject threads with the new fields.

### 2. Sound

**The agent writes:**

```tsx
<Scene id="intro" duration={2600}>
  <Sound src={music} volume={0.3} fadeOut={400} />
  <Sound src={whoosh} at={300} />
  <Intro />
</Scene>
```

A sound starts when it appears on screen, plus `at`. It stops when its scene leaves. For music across the whole video, place it outside `<Story>`. `playSound(click)` covers a button press, so a scripted click places its own sound in the video.

**How:**

1. `<Sound>` and `playSound` report the file, start, stop, trim, volume, and speed to the page clock.
2. Studio plays them through Web Audio and restarts them at the right position after a seek.
3. Export collects the same list while it captures frames, then mixes it in Chromium with `OfflineAudioContext`.
4. `encoder.ts` adds the mix as an audio track with Mediabunny, which we already use.
5. `check` reports missing or unreadable files.

**Tested:** A prototype mixed two generated tones and encoded them with video. The mix was identical on two runs, and the short sound landed at the right time in WebM (Opus) and MP4 (AAC). It did not test music files, long videos, or systems other than macOS.

**Watch for:** AAC support can vary by Chromium build, so export needs a clear error that suggests WebM. Studio should mute sound at speeds other than 1× in the first version.

### 3. Clips and footage

**The agent writes:**

```tsx
<Footage src={demo} trim={[2000, 8000]} rate={1.5} />

<Clip at={500} duration={2500}>
  <Title>Meet Bolt</Title>
</Clip>
<Clip at={2000} duration={3000}>
  <Caption>Pick a perk to continue</Caption>
</Clip>
```

`<Clip>` shows any React content for a period. Clips can overlap, and later ones sit on top, so tracks need no separate concept. Times count from the start of the scene. Outside a story, they count from the start of the frame.

**How:**

- `<Clip>` uses the page clock to mount and unmount its content.
- `<Footage>` sets the exact video time for each exported frame, building on the clock's current video support.
- The footage's own sound goes through the sound mixer from step 2.
- `check` reports a trim that is longer than the file.

**Watch for:** Seeking a video for every frame may be slow with long or sparsely keyed files. Measure this first. If it is too slow, decode footage with Mediabunny.

### 4. Timing overview in Studio

**You see:** Rows for scenes, clips, sounds, marks, and comments under the player. Select an item to jump there or copy its source location. You cannot drag to edit.

**How:** Run the timeline once without drawing it and record when each item starts and ends. Motion Canvas does a similar pass before playback. `check --json` can return the same list, so an agent can read the timing without looking at images.

**Watch for:** The overview describes the scripted path. Interact mode can take another one.

### 5. Export part of a video

```sh
npx designkit export --frame game/perks/story --format webm --from result --duration 1500
```

`--from` accepts milliseconds or a mark, like `--at`. The page still fast-forwards from zero, but it skips capturing and encoding the earlier frames.

### 6. Animation and graphics guides

Motion Canvas has built-in tools for these. React packages can cover them, so start with tested examples and agent instructions.

| Need                                   | Suggestion                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Move an element between scenes         | **Works in a prototype.** Motion's `layoutId` moved and resized a card across two scenes, identically in three runs |
| Run animations together or in sequence | **Works in a prototype.** GSAP and Motion also follow our clock. Add our own helpers only if agents still struggle  |
| Code, formulas, and charts             | Add examples with ordinary React packages. Not tested yet                                                           |
| Step through slides                    | Use **Interact** and `useStory().next()`. A presentation view can come later                                        |

This replaces the planned "shared elements" feature with a guide unless real projects show a need for more.

## What not to copy

- **Timing saved by the editor.** Motion Canvas stores dragged times in `.meta` files. Our times stay in source. You comment on the moment, and the agent changes the code.
- **Its canvas objects and reactive values.** React and CSS already do this job.
- **Export only from the editor.** The CLI must keep working without Studio.
- **Generator scripts as the main format.** They suit fixed animation, but our stories must also respond to people.

## Rewinding

Motion Canvas rewinds faster because it can restart from the beginning of a scene. We cannot safely do that in general: a scene may depend on earlier choices or typed text. Keep replaying from the start, and improve it only if long videos feel slow.

## Decisions

The [motion plan](MOTION_PLAN.md) adopts these recommendations:

1. Designkit includes `<Sound>`, `<Clip>`, and `<Footage>`.
2. Shared elements and complex animation start as guides, with Motion as an optional package in each design project.
3. The timing overview follows clips.
