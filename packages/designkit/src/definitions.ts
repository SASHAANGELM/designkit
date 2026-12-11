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
});
