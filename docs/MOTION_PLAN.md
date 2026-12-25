# Motion plan after 0.8.0

**Status:** Planned. The [Motion Canvas comparison](MOTION_CANVAS_COMPARISON.md) explains why these features were chosen and shows the suggested APIs.

## Goal

Agents build complete videos in code, with sound, footage, and captions. Studio plays them, shows their timing, and collects comments. Studio never writes source.

## Decisions

- Designkit includes `<Sound>`, `<Clip>`, and `<Footage>`. Agents build video the same way in every project, and Studio can understand it.
- Shared elements and complex animation start as guides that use Motion or GSAP. Neither becomes a Designkit dependency.
- The timing overview follows sound and clips, because it needs both to be useful.

## Releases

| Release | What you get                                   | Steps |
| ------- | ---------------------------------------------- | ----- |
| 0.9.0   | Comments at a moment, and partial video export | 1–2   |
| 0.10.0  | Sound                                          | 3     |
| 0.11.0  | Clips and footage                              | 4–5   |
| 0.12.0  | Timing overview, guides, and platform checks   | 6–8   |

Each release needs separate approval. Version numbers can change if other work ships first.

## Steps and commits

Each row under a step is one commit. Every commit includes its tests, and leaves `main` runnable.

### 1. Comments at a moment

| Commit                                     | Contents                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `Store a time and scene on frame threads`  | Optional `time` and `scene` fields in `thread-types.ts` and `threads.ts`                    |
| `Pin comments to a moment in the player`   | Place a pin while paused, show markers on the slider, and jump to a comment                 |
| `Give agents the time of a pinned comment` | Time, scene, and an `export --at` command in the agent brief, copied prompts, and `threads` |

**Done when:** A comment made at 2.4 seconds reopens at that time, and an agent can export the same moment from its brief. Existing threads still open. Studio warns when the saved scene is no longer the one on screen at that time.

### 2. Partial video export

| Commit                             | Contents                                                           |
| ---------------------------------- | ------------------------------------------------------------------ |
| `Export video from a time or mark` | `--from <ms or mark>`, used with `--duration`, plus export presets |

**Done when:** A partial export starts with the same picture that `--at` gives for that time. A start past the end gives a clear error.

### 3. Sound

| Commit                                    | Contents                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Declare sounds in source`                | `<Sound>` and `playSound()`, which report start, stop, trim, volume, fade, and speed           |
| `Mix sound into exported video`           | Mix with `OfflineAudioContext`, and encode Opus for WebM and AAC for MP4                       |
| `Play sound in Studio`                    | Web Audio playback that follows pause and seek, with a mute button                             |
| `Report broken sounds and add an example` | `check` diagnostics, SDK reference, starter agent instructions, and sound in the story example |

**Done when:** A click sound lands within one video frame of its scripted click in WebM and MP4. Two mixes of the same story are identical. A one-minute story with real music stays in sync.

**Test first:** Decoding MP3 and WAV files, AAC support on Linux and Windows, and memory use for a five-minute mix. The existing prototype used generated tones on macOS only.

### 4. Clips

| Commit                                   | Contents                                                     |
| ---------------------------------------- | ------------------------------------------------------------ |
| `Show content for part of a scene`       | `<Clip at duration>`, including overlapping and nested clips |
| `Add captions and titles to the example` | Example, SDK reference, and starter agent instructions       |

**Done when:** Clips appear and disappear on the correct frame in Studio and in video. Leaving a scene removes its clips.

### 5. Footage

| Commit                             | Contents                                                                            |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| `Place trimmed footage in a scene` | `<Footage src trim rate loop>`, with the exact source frame for each exported frame |
| `Mix footage sound into video`     | Send the footage's own sound through the mixer from step 3                          |

**Done when:** A test video with numbered frames exports the expected number at each time, including when trimmed, sped up, and looped.

**Test first:** Seek speed on a long 1080p file. If exact seeking is too slow, decode with Mediabunny.

### 6. Timing overview

| Commit                                | Contents                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `List timing with check`              | Scenes, clips, sounds, and marks with their start and end times in `check --json` |
| `Show timing under the Studio player` | Read-only rows, jump to an item, and copy its source location when available      |

**Done when:** Studio and `check --json` report the same times, and those times match the exported video.

### 7. Guides and examples

| Commit                                        | Contents                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `Document shared elements and complex motion` | Tested recipes for moving an element between scenes, parallel and staggered animation, code, and charts |

**Done when:** An agent can follow each recipe in a new project, and its film strip is the same on two runs.

### 8. Platform checks

| Commit                            | Contents                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `Verify motion on every platform` | Record results and fix problems on Linux, Windows, and the packaged desktop app |

**Done when:** The story example plays and exports WebM on each platform. MP4 either exports or gives a clear error that suggests WebM.

Platform problems found during earlier steps should be fixed there, not saved for this one.

## For every step

1. Create a Linear issue in the Designkit project and reference it in each commit.
2. Test the riskiest part with a small prototype before settling the API.
3. Run build, typecheck, lint, and the full test suite.
4. Export a real story and look at the result.
5. Update the SDK reference, [Motion guide](MOTION.md), starter agent instructions, and decisions.

## Later

- Follow links between frames in the player
- A presentation view for stepping through scenes
- Faster rewinding, if long videos prove slow

Editing on a visual timeline is not planned. It would require Studio to write source.
