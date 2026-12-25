import { z } from "zod";
import { markSchema, maxDuration, timelineSchema } from "./timeline.js";

export const idSchema = z
  .string()
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/,
    "Use a letter or number first, followed by letters, numbers, underscores or hyphens",
  );

export const exportFormatSchema = z.enum([
  "png",
  "jpeg",
  "webp",
  "webm",
  "mp4",
]);

export function isVideo(format: string) {
  return format === "webm" || format === "mp4";
}

export const exportPresetSchema = z
  .strictObject({
    format: exportFormatSchema,
    scale: z.number().positive().max(8).default(1),
    quality: z.number().int().min(1).max(100).optional(),
    transparent: z.boolean().optional(),
    /** Milliseconds from the start, or a timeline mark. */
    at: z
      .union([z.number().int().min(0).max(maxDuration), markSchema])
      .optional(),
    /** Number of evenly spaced moments in one image. */
    strip: z.number().int().min(2).max(24).optional(),
    fps: z.number().int().min(1).max(60).optional(),
    /** Milliseconds to play. Defaults to the frame's timeline. */
    duration: z.number().int().min(1).max(maxDuration).optional(),
  })
  .superRefine((preset, context) => {
    if (preset.format === "png" && preset.quality !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["quality"],
        message: "Quality applies to JPEG, WebP, and video",
      });
    }
    const video = isVideo(preset.format);
    const invalid = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message });
    if (video && preset.transparent)
      invalid("transparent", "Video requires an opaque background");
    if (video && preset.at !== undefined)
      invalid("at", "Choose an image format to export one moment");
    if (video && preset.strip !== undefined)
      invalid("strip", "Choose an image format for a film strip");
    if (preset.at !== undefined && preset.strip !== undefined)
      invalid("strip", "Choose one moment or a film strip");
    if (!video && preset.fps !== undefined)
      invalid("fps", "Frame rate applies to WebM and MP4");
    if (!video && preset.strip === undefined && preset.duration !== undefined)
      invalid("duration", "Duration applies to video and film strips");
    if (preset.format === "jpeg" && preset.transparent) {
      context.addIssue({
        code: "custom",
        path: ["transparent"],
        message: "JPEG requires an opaque background",
      });
    }
  });

export type ExportPreset = z.output<typeof exportPresetSchema>;
export type ExportPresetInput = z.input<typeof exportPresetSchema>;

export const namedSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
});

export const frameGroupSchema = namedSchema
  .extend({
    frames: z.array(idSchema).min(1),
  })
  .strict();

export type FrameGroup = z.infer<typeof frameGroupSchema>;

const relationshipEndpoints = { from: idSchema, to: idSchema };

export const frameRelationshipSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("flow"),
    ...relationshipEndpoints,
    toPage: idSchema.optional(),
  }),
  z.strictObject({ kind: z.literal("sibling"), ...relationshipEndpoints }),
]);

export type FrameRelationship = z.infer<typeof frameRelationshipSchema>;

export const frameSchema = namedSchema.extend({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  background: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  exports: z.array(exportPresetSchema).optional(),
  timeline: timelineSchema.optional(),
});
