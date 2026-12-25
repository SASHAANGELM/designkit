import { expect, test } from "vitest";
import { exportPresetSchema } from "../src/definitions.js";
import { exportFilename, presetKey } from "../src/export-metadata.js";
import type { LoadedProject } from "../src/project.js";
import { resolvePreset } from "../src/selection.js";
import {
  click,
  expectText,
  mark,
  press,
  scheduleTimeline,
  timelineSchema,
  typeText,
  wait,
} from "../src/timeline.js";

test("schedules steps in order and gives cursor movement and typing time", () => {
  const { events, marks, duration } = scheduleTimeline([
    wait(100),
    click("#a", { move: 200 }),
    mark("picked"),
    typeText("#b", "hi", { delay: 50 }),
    press("Enter"),
  ]);
  expect(events.map(({ time, index, part }) => [time, index, part])).toEqual([
    [100, 1, "move"],
    [300, 1, undefined],
    [300, 2, undefined],
    [300, 3, 0],
    [350, 3, 1],
    [400, 4, undefined],
  ]);
  expect(marks).toEqual([{ name: "picked", time: 300 }]);
  expect(duration).toBe(400);
});

test("rejects duplicate marks, malformed steps, and long timelines", () => {
  expect(timelineSchema.safeParse([mark("a"), mark("a")]).success).toBe(false);
  expect(timelineSchema.safeParse([mark("1a")]).success).toBe(false);
  expect(timelineSchema.safeParse([{ type: "jump" }]).success).toBe(false);
  expect(timelineSchema.safeParse([wait(200_000), wait(200_000)]).success).toBe(
    false,
  );
  expect(timelineSchema.safeParse([wait(1), expectText("x")]).success).toBe(
    true,
  );
});

test("validates and names motion presets", () => {
  const valid = (preset: object) =>
    exportPresetSchema.safeParse(preset).success;
  expect(valid({ format: "png", at: 300 })).toBe(true);
  expect(valid({ format: "webm", fps: 60, duration: 1000 })).toBe(true);
  for (const preset of [
    { format: "webm", at: 300 },
    { format: "mp4", strip: 4 },
    { format: "mp4", transparent: true },
    { format: "png", fps: 30 },
    { format: "png", duration: 300 },
    { format: "png", at: 300, strip: 4 },
  ])
    expect(valid(preset), JSON.stringify(preset)).toBe(false);

  const config = { output: "output" } as LoadedProject;
  const name = (preset: object) =>
    exportFilename(config, "a/b/c", exportPresetSchema.parse(preset));
  expect(name({ format: "png", scale: 2, at: 300 })).toBe(
    "output/a/b/c@2x@300ms.png",
  );
  expect(name({ format: "png", at: "picked" })).toBe(
    "output/a/b/c@at-picked.png",
  );
  expect(name({ format: "png", strip: 4 })).toBe("output/a/b/c@strip.png");
  expect(name({ format: "mp4" })).toBe("output/a/b/c.mp4");
  expect(presetKey(exportPresetSchema.parse({ format: "png" }))).not.toBe(
    presetKey(exportPresetSchema.parse({ format: "png", at: 0 })),
  );
});

test("drops incompatible defaults when a command changes the format", () => {
  const video = exportPresetSchema.parse({ format: "webm", fps: 60 });
  expect(resolvePreset({ format: "png" }, video)).toMatchObject({
    format: "png",
    fps: undefined,
  });
  const clear = exportPresetSchema.parse({ format: "png", transparent: true });
  expect(resolvePreset({ format: "mp4" }, clear)).toMatchObject({
    format: "mp4",
    transparent: undefined,
  });
  expect(resolvePreset({ at: 300 }, clear)).toMatchObject({ at: 300 });
});
