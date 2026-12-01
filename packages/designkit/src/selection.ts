import { z } from "zod";
import { exportPresetSchema, idSchema } from "./definitions.js";
import type { ExportPreset } from "./definitions.js";

const id = "[a-zA-Z0-9][a-zA-Z0-9_-]*";
export const frameSelectorSchema = z
  .string()
  .regex(new RegExp(`^${id}/${id}/${id}(?:@${id})?(?:/${id})?$`));

export function splitFrameSelector(selector: string) {
  const [project, page, artboard = "", nested] = selector.split("/");
  const [frame, variant] = artboard.split("@");
  return { project, page, frame, variant, nested };
}

export interface Selection {
  all?: boolean;
  project?: string;
  page?: string;
  frame?: string[];
}

export interface ExportOptions extends Selection {
  format?: ExportPreset["format"];
  scale?: number;
  quality?: number;
  transparent?: boolean;
  dryRun?: boolean;
  force?: boolean;
  overwrite?: boolean;
}

export function validateSelection({ all, project, page, frame }: Selection) {
  if ([all, project, page, frame?.length].filter(Boolean).length > 1) {
    throw new Error(
      "Choose one selection mode: --all, --project, --page, or --frame.",
    );
  }
  if (project !== undefined && !idSchema.safeParse(project).success)
    throw new Error("Invalid project ID.");
  if (page !== undefined && !validSelector(page, 2, 2))
    throw new Error("Invalid page selector. Use project/page.");
  for (const selector of frame ?? []) {
    if (!frameSelectorSchema.safeParse(selector).success) {
      throw new Error(
        `Invalid selector "${selector}". Use project/page/frame[@variant][/nested].`,
      );
    }
  }
  if (new Set(frame).size !== (frame?.length ?? 0))
    throw new Error("Frame selectors must be unique.");
}

function validSelector(selector: string, min: number, max: number) {
  const ids = selector.split("/");
  return (
    ids.length >= min &&
    ids.length <= max &&
    ids.every((id) => idSchema.safeParse(id).success)
  );
}

export function resolvePreset(
  options: ExportOptions,
  fallback: ExportPreset,
): ExportPreset | undefined {
  const { format, scale, quality, transparent } = options;
  if (
    format === undefined &&
    scale === undefined &&
    quality === undefined &&
    transparent === undefined
  )
    return;
  const outputFormat = format ?? fallback.format;
  return exportPresetSchema.parse({
    format: outputFormat,
    scale: scale ?? fallback.scale,
    quality: quality ?? (outputFormat === "png" ? undefined : fallback.quality),
    transparent:
      transparent ??
      (outputFormat === "jpeg" ? undefined : fallback.transparent),
  });
}
