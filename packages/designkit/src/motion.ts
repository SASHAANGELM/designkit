import type { Browser, Page } from "playwright";
import sharp from "sharp";
import type { ExportPreset } from "./definitions.js";
import type { EncoderSettings } from "./encoder.js";
import type { TimelineMark } from "./timeline.js";
import type {} from "./player.js";

type Size = { width: number; height: number };
type MotionJob = { selector: string; preset: ExportPreset };

export async function openPlayer(page: Page) {
  const { duration, marks } = await page.evaluate(() => {
    const { duration, marks } = window.designkitPlayer!;
    return { duration, marks };
  });
  return {
    duration,
    marks: marks as TimelineMark[],
    async seek(target: number | string) {
      // Return failures as data to keep page stack traces out of reports.
      const error = await page.evaluate(
        (target) =>
          window.designkitPlayer!.seek(target).then(
            () => undefined,
            (error: unknown) =>
              error instanceof Error ? error.message : String(error),
          ),
        target,
      );
      if (error) throw new Error(error);
    },
  };
}

const screenshot = (page: Page) =>
  page.screenshot({ animations: "allow", timeout: 15_000 });

/** Video encoders need even dimensions, so an odd edge loses one pixel. */
export function videoSize({ width, height }: Size): Size {
  const size = { width: width & ~1, height: height & ~1 };
  if (size.width < 16 || size.height < 16)
    throw new Error("Video needs at least 16 pixels per edge.");
  if (size.width > 4096 || size.height > 4096)
    throw new Error("Video must fit within 4096 pixels per edge.");
  return size;
}

export async function captureVideo(
  browser: Browser,
  origin: string,
  page: Page,
  { preset }: MotionJob,
) {
  const player = await openPlayer(page);
  const { fps = 30, duration = player.duration, quality = 95 } = preset;
  const viewport = page.viewportSize()!;
  const size = videoSize({
    width: Math.round(viewport.width * preset.scale),
    height: Math.round(viewport.height * preset.scale),
  });
  const context = await browser.newContext();
  try {
    const encoder = await context.newPage();
    await encoder.goto(origin + "/encoder");
    await encoder.waitForFunction(() => window.designkitEncoder, undefined, {
      timeout: 15_000,
    });
    await encoder.evaluate(
      (settings) => window.designkitEncoder!.start(settings),
      { format: preset.format, ...size, fps, quality } as EncoderSettings,
    );
    const count = Math.max(1, Math.round((duration / 1000) * fps));
    for (let frame = 0; frame < count; frame++) {
      await player.seek((frame * 1000) / fps);
      // Chromium writes JPEG several times faster than PNG, and video
      // encoding discards more detail than this does.
      const image = await page.screenshot({
        type: "jpeg",
        quality: 100,
        animations: "allow",
        timeout: 15_000,
      });
      await encoder.evaluate(
        (image) => window.designkitEncoder!.add(image),
        image.toString("base64"),
      );
    }
    // Run the remaining steps, so a failed final check stops the export.
    await player.seek(Math.max(duration, ((count - 1) * 1000) / fps));
    const video = await encoder.evaluate(() =>
      window.designkitEncoder!.finish(),
    );
    return { buffer: Buffer.from(video, "base64"), ...size };
  } finally {
    await context.close();
  }
}

const gap = 12;
const label = 28;

export function stripLayout({ width, height }: Size, count: number) {
  const portrait = height > width;
  const columns = Math.min(count, portrait ? 6 : 4);
  const ratio = Math.min(1, (portrait ? 320 : 480) / width);
  const cell = {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
  const rows = Math.ceil(count / columns);
  return {
    cell,
    columns,
    width: gap + columns * (cell.width + gap),
    height: gap + rows * (cell.height + label + gap),
  };
}

export async function captureStrip(page: Page, { preset }: MotionJob) {
  const player = await openPlayer(page);
  const { strip: count = 8, duration = player.duration } = preset;
  const layers: { input: Buffer; left: number; top: number }[] = [];
  let layout: ReturnType<typeof stripLayout> | undefined;
  for (let index = 0; index < count; index++) {
    const time = Math.round((duration * index) / (count - 1));
    await player.seek(time);
    const image = sharp(await screenshot(page));
    layout ??= stripLayout(await image.metadata(), count);
    const { cell, columns } = layout;
    const left = gap + (index % columns) * (cell.width + gap);
    const top = gap + Math.floor(index / columns) * (cell.height + label + gap);
    layers.push(
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${cell.width}" height="${label}"><text x="2" y="18" font-family="sans-serif" font-size="14" fill="#d8d4e4">${time} ms</text></svg>`,
        ),
        left,
        top,
      },
      {
        input: await image.resize(cell.width, cell.height).png().toBuffer(),
        left,
        top: top + label,
      },
    );
  }
  const { width, height } = layout!;
  return sharp({
    create: { width, height, channels: 4, background: "#1c1a22" },
  })
    .composite(layers)
    .png()
    .toBuffer();
}
