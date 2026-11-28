import type { ReactNode } from "react";
import { z } from "zod";

export const idSchema = z
  .string()
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/,
    "Use a letter or number first, followed by letters, numbers, underscores or hyphens",
  );

export const exportPresetSchema = z
  .strictObject({
    format: z.enum(["png", "jpeg", "webp"]),
    scale: z.number().positive().max(8).default(1),
    quality: z.number().int().min(1).max(100).optional(),
    transparent: z.boolean().optional(),
  })
  .superRefine((preset, context) => {
    if (preset.format === "png" && preset.quality !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["quality"],
        message: "Quality applies to JPEG and WebP",
      });
    }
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

export const frameSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  background: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  exports: z.array(exportPresetSchema).optional(),
  render: z.custom<() => ReactNode>((value) => typeof value === "function", {
    message: "Expected a React render function",
  }),
});

export const pageSchema = z
  .strictObject({
    id: idSchema,
    name: z.string().min(1),
    frames: z.array(frameSchema),
  })
  .superRefine(({ frames }, context) => {
    const ids = new Set<string>();
    for (const [index, frame] of frames.entries()) {
      if (ids.has(frame.id)) {
        context.addIssue({
          code: "custom",
          path: ["frames", index, "id"],
          message: `Duplicate frame ID "${frame.id}"`,
        });
      }
      ids.add(frame.id);
    }
  });

export type FrameDefinition = z.infer<typeof frameSchema>;
export type PageDefinition = z.infer<typeof pageSchema>;

export function defineFrame(
  definition: z.input<typeof frameSchema>,
): FrameDefinition {
  return frameSchema.parse(definition);
}

export function definePage(
  definition: z.input<typeof pageSchema>,
): PageDefinition {
  return pageSchema.parse(definition);
}
