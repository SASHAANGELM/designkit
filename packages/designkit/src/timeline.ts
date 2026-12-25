import { z } from "zod";

export const maxDuration = 300_000;
const targetSchema = z.string().min(1).max(512);
const milliseconds = z.number().int().min(0).max(maxDuration);

export const markSchema = z
  .string()
  .regex(
    /^[a-zA-Z][a-zA-Z0-9_-]*$/,
    "Start a mark name with a letter, followed by letters, numbers, underscores or hyphens",
  );

const stepSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("wait"), ms: milliseconds }),
  z.strictObject({
    type: z.literal("click"),
    target: targetSchema,
    move: milliseconds,
  }),
  z.strictObject({
    type: z.literal("hover"),
    target: targetSchema,
    move: milliseconds,
  }),
  z.strictObject({ type: z.literal("press"), key: z.string().min(1).max(32) }),
  z.strictObject({
    type: z.literal("type"),
    target: targetSchema,
    text: z.string().min(1).max(1000),
    delay: milliseconds,
  }),
  z.strictObject({ type: z.literal("mark"), name: markSchema }),
  z.strictObject({
    type: z.literal("expect"),
    text: z.string().min(1).max(1000),
    visible: z.boolean(),
  }),
]);

export type TimelineStep = z.infer<typeof stepSchema>;

export const timelineSchema = z
  .array(stepSchema)
  .min(1)
  .max(1000)
  .superRefine((steps, context) => {
    const marks = new Set<string>();
    for (const [index, step] of steps.entries()) {
      if (step.type !== "mark") continue;
      if (marks.has(step.name))
        context.addIssue({
          code: "custom",
          path: [index, "name"],
          message: `Duplicate mark "${step.name}"`,
        });
      marks.add(step.name);
    }
    if (scheduleTimeline(steps).duration > maxDuration)
      context.addIssue({
        code: "custom",
        message: `Timelines can last up to ${maxDuration / 1000} seconds`,
      });
  });

/** Let time pass. */
export function wait(ms: number): TimelineStep {
  return { type: "wait", ms };
}

/** Move the cursor to an element and click it. */
export function click(
  target: string,
  { move = 500 }: { move?: number } = {},
): TimelineStep {
  return { type: "click", target, move };
}

/** Move the cursor over an element. */
export function hover(
  target: string,
  { move = 500 }: { move?: number } = {},
): TimelineStep {
  return { type: "hover", target, move };
}

/** Press a key on the focused element, such as "Enter" or "ArrowRight". */
export function press(key: string): TimelineStep {
  return { type: "press", key };
}

/** Type into a text field, one character at a time. */
export function typeText(
  target: string,
  text: string,
  { delay = 60 }: { delay?: number } = {},
): TimelineStep {
  return { type: "type", target, text, delay };
}

/** Name this moment for `--at` and export presets. */
export function mark(name: string): TimelineStep {
  return { type: "mark", name };
}

/** Fail check and export unless the text is visible at this moment. */
export function expectText(text: string): TimelineStep {
  return { type: "expect", text, visible: true };
}

/** Fail check and export if the text is visible at this moment. */
export function expectHidden(text: string): TimelineStep {
  return { type: "expect", text, visible: false };
}

export type TimelineEvent = {
  time: number;
  index: number;
  step: TimelineStep;
  /** Set when an event starts the cursor movement or types one character. */
  part?: "move" | number;
};

export type TimelineMark = { name: string; time: number };

export interface TimelineInfo {
  duration: number;
  marks: TimelineMark[];
  steps: TimelineStep[];
}

export function scheduleTimeline(steps: readonly TimelineStep[]) {
  const events: TimelineEvent[] = [];
  const marks: TimelineMark[] = [];
  let time = 0;
  for (const [index, step] of steps.entries()) {
    if (step.type === "wait") {
      time += step.ms;
      continue;
    }
    if (step.type === "type") {
      for (let part = 0; part < step.text.length; part++) {
        events.push({ time, index, step, part });
        time += step.delay;
      }
      continue;
    }
    if (step.type === "click" || step.type === "hover") {
      events.push({ time, index, step, part: "move" });
      time += step.move;
    }
    if (step.type === "mark") marks.push({ name: step.name, time });
    events.push({ time, index, step });
  }
  return { events, marks, duration: time };
}

export function describeTimeline(steps: TimelineStep[]): TimelineInfo {
  const { duration, marks } = scheduleTimeline(steps);
  return { duration, marks, steps };
}
