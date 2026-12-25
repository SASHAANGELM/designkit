import { exportPresetSchema, idSchema } from "./definitions.js";
import type { FrameSource, NestedInfo } from "./render-types.js";

function checkBounds(element: Element, root: Element, bounds: DOMRect) {
  let clipped = false;
  for (
    let ancestor: Element | null = element;
    ancestor;
    ancestor = ancestor.parentElement
  ) {
    const style = getComputedStyle(ancestor);
    if (
      !["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(style.transform) ||
      !["none", "0deg"].includes(style.rotate) ||
      !["none", "1"].includes(style.scale) ||
      !["none", "0px"].includes(style.translate) ||
      style.perspective !== "none"
    ) {
      return "Transformed nested frame bounds are unsupported.";
    }
    if (ancestor !== element) {
      const box = ancestor.getBoundingClientRect();
      const left = box.left + ancestor.clientLeft;
      const top = box.top + ancestor.clientTop;
      const outsideX =
        bounds.left < left - 0.01 ||
        bounds.right > left + ancestor.clientWidth + 0.01;
      const outsideY =
        bounds.top < top - 0.01 ||
        bounds.bottom > top + ancestor.clientHeight + 0.01;
      clipped ||=
        (outsideX && (ancestor === root || style.overflowX !== "visible")) ||
        (outsideY && (ancestor === root || style.overflowY !== "visible"));
      if (style.clipPath !== "none" || style.maskImage !== "none") {
        return "Nested frame may be clipped by an ancestor mask or clip-path.";
      }
    }
    if (ancestor === root) break;
  }
  if (clipped)
    return "Nested frame extends outside its artboard or a clipping ancestor.";
  if (bounds.width <= 0 || bounds.height <= 0)
    return "Nested frame has empty bounds.";
}

export function inspectNested(root: Element): NestedInfo[] {
  const ids = new Set<string>();
  return Array.from(
    root.querySelectorAll("[data-designkit-frame]"),
    (element) => {
      const id = element.getAttribute("data-designkit-frame")!;
      if (!idSchema.safeParse(id).success)
        throw new Error(`Invalid nested frame ID "${id}"`);
      if (ids.has(id)) throw new Error(`Duplicate nested frame ID "${id}"`);
      ids.add(id);
      const presets = element.getAttribute("data-designkit-exports");
      const source = element.getAttribute("data-designkit-source");
      const bounds = element.getBoundingClientRect();
      return {
        id,
        name: element.getAttribute("data-designkit-name") ?? id,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        exports: presets
          ? exportPresetSchema.array().parse(JSON.parse(presets))
          : undefined,
        exportError: checkBounds(element, root, bounds),
        declaration: source ? (JSON.parse(source) as FrameSource) : undefined,
      };
    },
  );
}
