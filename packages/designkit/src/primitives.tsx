import { useContext } from "react";
import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import { CatalogContext } from "./catalog.js";
import { exportPresetSchema, frameSchema } from "./definitions.js";
import type { ExportPresetInput } from "./definitions.js";
import { describeTimeline } from "./timeline.js";
import type { TimelineStep } from "./timeline.js";
import { frameHistory } from "./variants.js";
import type { FrameSource } from "./render-types.js";

export interface FrameProps extends ComponentPropsWithoutRef<"div"> {
  name?: string;
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  background?: CSSProperties["background"];
  x?: number;
  y?: number;
  exports?: readonly ExportPresetInput[];
  activeVariant?: string;
  /** A script that plays the frame in Studio, checks, and video exports. */
  timeline?: readonly TimelineStep[];
}

export function Frame(frameProps: FrameProps) {
  const {
    id,
    name,
    width,
    height,
    background,
    exports: presets,
    x,
    y,
    children,
    activeVariant,
    timeline,
    style,
    __designkitSource: declaration,
    ...props
  } = frameProps as FrameProps & { __designkitSource?: FrameSource };
  const runtime = useContext(CatalogContext);
  const artboard = runtime?.scope === "page";
  if (runtime && !artboard && runtime.scope !== "artwork") {
    throw new Error("Place an artboard <Frame> inside <Page>.");
  }
  const metadata = artboard
    ? frameSchema.parse({
        id,
        name,
        width,
        height,
        x,
        y,
        exports: presets,
        timeline,
      })
    : undefined;
  const selection = runtime?.selection;
  if (metadata && selection && selection.frame !== metadata.id) return null;
  if (!artboard && activeVariant !== undefined)
    throw new Error("activeVariant applies to top-level artboards.");
  if (runtime && !artboard && timeline !== undefined)
    throw new Error("timeline applies to top-level artboards.");
  let history: ReturnType<typeof frameHistory>;
  let historyError: string | undefined;
  if (artboard) {
    try {
      history = frameHistory(children, activeVariant);
    } catch (error) {
      historyError = error instanceof Error ? error.message : String(error);
      if (selection) throw new Error(`Frame "${id}": ${historyError}`);
    }
  }
  if (metadata && !selection) {
    return (
      <div
        data-designkit-artboard={JSON.stringify({
          ...metadata,
          timeline: metadata.timeline && describeTimeline(metadata.timeline),
          declaration,
          historyError,
          variants: history?.variants,
          activeVariant: history?.activeVariant,
        })}
      />
    );
  }
  const variant = selection?.variant ?? history?.activeVariant;
  if (variant !== undefined && !history?.artwork.has(variant))
    throw new Error(`Unknown variant "${variant}" for frame "${id}".`);
  if (presets?.length && !id) {
    throw new Error("Frame export presets require a frame ID");
  }
  return (
    <div
      {...props}
      data-designkit-root={artboard || undefined}
      data-designkit-frame={id}
      data-designkit-name={name}
      data-designkit-timeline={
        metadata?.timeline && JSON.stringify(metadata.timeline)
      }
      data-designkit-source={
        !artboard && id && declaration ? JSON.stringify(declaration) : undefined
      }
      data-designkit-exports={
        presets &&
        JSON.stringify(
          metadata?.exports ??
            presets.map((preset) => exportPresetSchema.parse(preset)),
        )
      }
      style={{
        position: "relative",
        boxSizing: "border-box",
        overflow: "hidden",
        width,
        height,
        background,
        ...style,
        ...(artboard ? { width, height, boxSizing: "border-box" } : {}),
      }}
    >
      {artboard ? (
        <CatalogContext.Provider value={{ scope: "artwork" }}>
          {variant === undefined ? children : history?.artwork.get(variant)}
        </CatalogContext.Provider>
      ) : (
        children
      )}
    </div>
  );
}

export interface StackProps extends ComponentPropsWithoutRef<"div"> {
  direction?: "vertical" | "horizontal";
  gap?: CSSProperties["gap"];
  padding?: CSSProperties["padding"];
  align?: CSSProperties["alignItems"];
  justify?: CSSProperties["justifyContent"];
}

export function Stack({
  direction = "vertical",
  gap,
  padding,
  align,
  justify,
  style,
  ...props
}: StackProps) {
  return (
    <div
      {...props}
      style={{
        display: "flex",
        flexDirection: direction === "vertical" ? "column" : "row",
        gap,
        padding,
        alignItems: align,
        justifyContent: justify,
        ...style,
      }}
    />
  );
}

export function Text(props: ComponentPropsWithoutRef<"span">) {
  return <span {...props} />;
}

export function Group(props: ComponentPropsWithoutRef<"div">) {
  return <div {...props} />;
}

export interface ImageProps extends ComponentPropsWithoutRef<"img"> {
  src: string;
  alt: string;
}

export function Image(props: ImageProps) {
  return <img {...props} />;
}

export interface ShapeProps extends ComponentPropsWithoutRef<"div"> {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  background?: CSSProperties["background"];
}

export function Rectangle({
  width,
  height,
  background,
  style,
  ...props
}: ShapeProps) {
  return (
    <div
      {...props}
      style={{ boxSizing: "border-box", width, height, background, ...style }}
    />
  );
}

export function Ellipse({ style, ...props }: ShapeProps) {
  return <Rectangle {...props} style={{ borderRadius: "50%", ...style }} />;
}
