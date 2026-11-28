import { exportPresetSchema, idSchema } from "./definitions.js";
import type { ExportPreset } from "./definitions.js";

export interface Selection {
  all?: boolean;
  page?: string;
  frame?: string[];
}

export interface ExportOptions extends Selection {
  format?: ExportPreset["format"];
  scale?: number;
  quality?: number;
  transparent?: boolean;
  overwrite?: boolean;
}

export function validateSelection({ all, page, frame }: Selection) {
  if (
    Number(Boolean(all)) +
      Number(Boolean(page)) +
      Number(Boolean(frame?.length)) >
    1
  ) {
    throw new Error("Choose one selection mode: --all, --page, or --frame.");
  }
  if (page !== undefined && !idSchema.safeParse(page).success)
    throw new Error("Invalid page ID.");
  for (const selector of frame ?? []) {
    const ids = selector.split("/");
    if (
      ids.length < 2 ||
      ids.length > 3 ||
      ids.some((id) => !idSchema.safeParse(id).success)
    ) {
      throw new Error(
        `Invalid selector "${selector}". Use page/root or page/root/nested.`,
      );
    }
  }
  if (new Set(frame).size !== (frame?.length ?? 0))
    throw new Error("Frame selectors must be unique.");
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
