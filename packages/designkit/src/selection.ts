import { z } from "zod";
import { exportPresetSchema, idSchema, isVideo } from "./definitions.js";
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
  at?: ExportPreset["at"];
  strip?: number;
  fps?: number;
  duration?: number;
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
  const { format, scale, quality, transparent, at, strip, fps, duration } =
    options;
  if (
    format === undefined &&
    scale === undefined &&
    quality === undefined &&
    transparent === undefined &&
    at === undefined &&
    strip === undefined &&
    fps === undefined &&
    duration === undefined
  )
    return;
  const outputFormat = format ?? fallback.format;
  const opaque = outputFormat === "jpeg" || isVideo(outputFormat);
  const inherited =
    isVideo(outputFormat) === isVideo(fallback.format) ? fallback : undefined;
  const moment = at === undefined && strip === undefined;
  return exportPresetSchema.parse({
    format: outputFormat,
    scale: scale ?? fallback.scale,
    quality: quality ?? (outputFormat === "png" ? undefined : fallback.quality),
    transparent: transparent ?? (opaque ? undefined : fallback.transparent),
    at: moment ? inherited?.at : at,
    strip: moment ? inherited?.strip : strip,
    fps: fps ?? inherited?.fps,
    duration: duration ?? (at === undefined ? inherited?.duration : undefined),
  });
}
