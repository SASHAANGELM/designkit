import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import {
  Ellipse,
  exportPresetSchema,
  Frame,
  Group,
  Image,
  Rectangle,
  Stack,
  Text,
} from "../src/index.js";

import { frameSchema } from "../src/definitions.js";

const artboard = {
  id: "launch",
  name: "告知",
  width: 1080,
  height: 1080,
};

test.each([{ id: "../launch" }, { width: 0 }, { height: 1.5 }])(
  "rejects invalid frame metadata %j",
  (invalid) =>
    expect(() => frameSchema.parse({ ...artboard, ...invalid })).toThrow(),
);

test("renders native elements with nested IDs, CSS sizing and flex layout", () => {
  const markup = renderToStaticMarkup(
    createElement(
      Frame,
      { id: "badge", width: "50%", height: 120 },
      createElement(
        Stack,
        { direction: "horizontal", gap: 12, align: "center" },
        createElement(Text, null, "Release"),
      ),
    ),
  );
  expect(markup).toContain('data-designkit-frame="badge"');
  expect(markup).toContain("width:50%;height:120px");
  expect(markup).toContain(
    "display:flex;flex-direction:row;gap:12px;align-items:center",
  );
  expect(markup).toContain("<span>Release</span>");
});

test("normalizes presets in definitions and identified nested frames", () => {
  const exports = [{ format: "webp" as const, transparent: true }];
  expect(frameSchema.parse({ ...artboard, exports }).exports).toEqual([
    { format: "webp", scale: 1, transparent: true },
  ]);
  const markup = renderToStaticMarkup(
    createElement(Frame, { id: "badge", exports }),
  );
  expect(markup).toContain(
    'data-designkit-exports="[{&quot;format&quot;:&quot;webp&quot;,&quot;scale&quot;:1,&quot;transparent&quot;:true}]"',
  );
  expect(() => renderToStaticMarkup(createElement(Frame, { exports }))).toThrow(
    "Frame export presets require a frame ID",
  );
});

test.each([
  { format: "gif" },
  { format: "png", quality: 90 },
  { format: "png", scale: 0 },
  { format: "webp", scale: 9 },
  { format: "jpeg", transparent: true },
  { format: "jpeg", quality: 101 },
])("rejects invalid export preset %j", (preset) => {
  expect(exportPresetSchema.safeParse(preset).success).toBe(false);
});

test("renders remaining primitives to standard DOM elements", () => {
  const markup = renderToStaticMarkup(
    createElement(
      Group,
      { className: "shapes" },
      createElement(Image, {
        src: "./icon.svg",
        alt: "A star",
        loading: "lazy",
      }),
      createElement(Rectangle, {
        width: 12,
        height: "50%",
        background: "blue",
      }),
      createElement(Ellipse, { width: 24, height: 36, background: "red" }),
    ),
  );
  expect(markup).toContain('<div class="shapes">');
  expect(markup).toContain(
    '<img src="./icon.svg" alt="A star" loading="lazy"/>',
  );
  expect(markup).toContain("width:12px;height:50%;background:blue");
  expect(markup).toContain("border-radius:50%");
  expect(markup).toContain("width:24px;height:36px;background:red");
});
