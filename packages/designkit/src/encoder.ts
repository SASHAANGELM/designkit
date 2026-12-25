import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeVideo,
} from "mediabunny";

export type EncoderSettings = {
  format: "webm" | "mp4";
  width: number;
  height: number;
  fps: number;
  quality: number;
};

export type Encoder = {
  start(settings: EncoderSettings): Promise<void>;
  add(jpeg: string): Promise<void>;
  finish(): Promise<string>;
};

declare global {
  interface Window {
    designkitEncoder?: Encoder;
  }
}

let active:
  | {
      context: OffscreenCanvasRenderingContext2D;
      output: Output<WebMOutputFormat | Mp4OutputFormat, BufferTarget>;
      source: CanvasSource;
      fps: number;
      frames: number;
    }
  | undefined;

window.designkitEncoder = {
  async start({ format, width, height, fps, quality }) {
    const codec = format === "webm" ? "vp9" : "avc";
    const bitrate = Math.max(
      1_000_000,
      Math.round(width * height * fps * 0.15 * (quality / 95)),
    );
    if (!(await canEncodeVideo(codec, { width, height, bitrate })))
      throw new Error(
        `This Chromium build cannot encode ${format.toUpperCase()} at ${width}×${height}.${format === "mp4" ? " Use --format webm." : ""}`,
      );
    const canvas = new OffscreenCanvas(width, height);
    const source = new CanvasSource(canvas, {
      codec,
      bitrate,
      keyFrameInterval: 2,
    });
    const output = new Output({
      format:
        format === "webm" ? new WebMOutputFormat() : new Mp4OutputFormat(),
      target: new BufferTarget(),
    });
    output.addVideoTrack(source, { frameRate: fps });
    await output.start();
    active = {
      context: canvas.getContext("2d", { alpha: false })!,
      output,
      source,
      fps,
      frames: 0,
    };
  },
  async add(jpeg) {
    const { context, source, fps } = active!;
    const bytes = Uint8Array.from(atob(jpeg), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(
      new Blob([bytes], { type: "image/jpeg" }),
    );
    context.drawImage(image, 0, 0);
    image.close();
    await source.add(active!.frames++ / fps, 1 / fps);
  },
  async finish() {
    const { output } = active!;
    await output.finalize();
    const blob = new Blob([output.target.buffer!]);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(",")[1]);
      reader.onerror = () => reject(new Error("Could not read the video."));
      reader.readAsDataURL(blob);
    });
  },
};
