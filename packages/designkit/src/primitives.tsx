import { useContext } from "react";
import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import { CatalogContext } from "./catalog.js";
import { exportPresetSchema, frameSchema } from "./definitions.js";
import type { ExportPresetInput } from "./definitions.js";
import type { FrameSource } from "./render-types.js";

export interface FrameProps extends ComponentPropsWithoutRef<"div"> {
  name?: string;
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  background?: CSSProperties["background"];
  x?: number;
  y?: number;
  exports?: readonly ExportPresetInput[];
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
    ? frameSchema.parse({ id, name, width, height, x, y, exports: presets })
    : undefined;
  if (metadata && !runtime?.selection) {
    return (
      <div
        data-designkit-artboard={JSON.stringify({ ...metadata, declaration })}
      />
    );
  }
  if (metadata && runtime?.selection?.frame !== metadata.id) return null;
  if (presets?.length && !id) {
    throw new Error("Frame export presets require a frame ID");
  }
  return (
    <div
      {...props}
      data-designkit-root={artboard || undefined}
      data-designkit-frame={id}
      data-designkit-name={name}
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
          {children}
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
