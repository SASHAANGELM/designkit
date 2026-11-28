import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import { exportPresetSchema } from "./definitions.js";
import type { ExportPresetInput } from "./definitions.js";

export function Page(props: ComponentPropsWithoutRef<"section">) {
  return <section {...props} />;
}

export interface FrameProps extends ComponentPropsWithoutRef<"div"> {
  name?: string;
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  background?: CSSProperties["background"];
  exports?: readonly ExportPresetInput[];
}

export function Frame({
  id,
  name,
  width,
  height,
  background,
  exports: presets,
  style,
  ...props
}: FrameProps) {
  if (presets?.length && !id) {
    throw new Error("Frame export presets require a frame ID");
  }
  return (
    <div
      {...props}
      data-designkit-frame={id}
      data-designkit-name={name}
      data-designkit-exports={
        presets &&
        JSON.stringify(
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
      }}
    />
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
