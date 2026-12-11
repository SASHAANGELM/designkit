import { expect, test } from "vitest";
import type { FrameRelationship } from "../packages/designkit/src/definitions.js";
import {
  gridPlacements,
  layoutFlow,
} from "../packages/designkit/src/studio-flow-layout.js";

import {
  layoutFlowPage,
  projectPageLinks,
} from "../packages/designkit/src/studio-page-links.js";
import type { PageInfo } from "../packages/designkit/src/render-types.js";

const flow = (from: string, to: string): FrameRelationship => ({
  kind: "flow",
  from,
  to,
});
const sibling = (from: string, to: string): FrameRelationship => ({
  kind: "sibling",
  from,
  to,
});
const frames = [
  "start",
  "alternate",
  "third",
  "dashboard",
  "overview",
  "settings",
  "end",
  "first",
  "second",
  "isolated",
].map((id, index) => ({
  id,
  name: id,
  width: 180 + index * 35,
  height: 120 + index * 10,
  ...(id === "start" && { x: -35, y: 800 }),
}));
const relationships = [
  flow("start", "dashboard"),
  flow("dashboard", "overview"),
  flow("dashboard", "settings"),
  flow("overview", "end"),
  flow("settings", "end"),
  flow("end", "dashboard"),
  flow("start", "end"),
  sibling("start", "alternate"),
  sibling("alternate", "third"),
  sibling("start", "third"),
  flow("first", "second"),
];

test("ranks fan-out, convergence and return links and keeps sibling groups and components together", () => {
  const result = layoutFlow(frames, relationships);
  expect(layoutFlow(frames, relationships)).toEqual(result);
  expect(gridPlacements(frames)[0]).toMatchObject({ x: -35, y: 800 });
  const [
    start,
    alternate,
    third,
    dashboard,
    overview,
    settings,
    end,
    first,
    second,
    isolated,
  ] = result.positions;
  expect(start.x).toBe(alternate.x);
  expect(start.x).toBe(third.x);
  expect(start.y + start.frame.height).toBeLessThan(alternate.y);
  expect(alternate.y + alternate.frame.height).toBeLessThan(third.y);
  expect(start.x).toBeLessThan(dashboard.x);
  expect(dashboard.x).toBeLessThan(overview.x);
  expect(overview.x).toBe(settings.x);
  expect(overview.y + overview.frame.height).toBeLessThan(settings.y);
  expect(settings.x).toBeLessThan(end.x);
  expect(first.y).toBeGreaterThan(settings.y + settings.frame.height);
  expect(second.x).toBeGreaterThan(first.x);
  expect(isolated.y).toBeGreaterThan(first.y + first.frame.height);
  expect(result.connectors).toHaveLength(relationships.length);
  expect(
    result.connectors.find(
      ({ from, to }) => from === "dashboard" && to === "overview",
    )?.points[1],
  ).toEqual(
    result.connectors.find(
      ({ from, to }) => from === "dashboard" && to === "settings",
    )?.points[1],
  );
  const back = result.connectors.find(
    ({ from, to }) => from === "end" && to === "dashboard",
  )!;
  const skipped = result.connectors.find(
    ({ from, to }) => from === "start" && to === "end",
  )!;
  expect(back.points[2].y).toBeGreaterThan(settings.y + settings.frame.height);
  expect(skipped.points[2].y).toBeGreaterThan(
    overview.y + overview.frame.height,
  );

  // Connectors may touch the edges of their own frames, but every segment stays outside artwork.
  for (const { points } of result.connectors) {
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1];
      const b = points[index];
      for (const { x, y, frame } of result.positions) {
        const crosses =
          a.y === b.y
            ? a.y > y &&
              a.y < y + frame.height &&
              Math.max(a.x, b.x) > x &&
              Math.min(a.x, b.x) < x + frame.width
            : a.x > x &&
              a.x < x + frame.width &&
              Math.max(a.y, b.y) > y &&
              Math.min(a.y, b.y) < y + frame.height;
        expect(crosses).toBe(false);
      }
    }
  }
});

test("places a flow with only cyclic links in stable columns and supports navigation within a sibling group", () => {
  const cycle = layoutFlow(frames.slice(0, 3), [
    flow("start", "alternate"),
    flow("alternate", "third"),
    flow("third", "start"),
  ]);
  expect(cycle.positions.map(({ x }) => x)).toEqual([0, 380, 795]);
  const peers = layoutFlow(frames.slice(0, 2), [
    sibling("start", "alternate"),
    flow("start", "alternate"),
  ]);
  expect(peers.positions.map(({ x }) => x)).toEqual([0, 0]);
  expect(peers.connectors).toHaveLength(2);
});

test("measures group footprints independently and connects the original frame endpoints", () => {
  const items = frames.slice(0, 6);
  const groups = [
    { id: "entry", name: "Entry", frames: ["start", "alternate"] },
    {
      id: "product",
      name: "Product",
      frames: ["third", "dashboard", "overview"],
    },
  ];
  const internal = [sibling("start", "alternate"), flow("third", "dashboard")];
  const crossing = [
    flow("alternate", "third"),
    flow("start", "dashboard"),
    flow("third", "settings"),
    flow("settings", "start"),
    sibling("overview", "settings"),
  ];
  const baseline = layoutFlow(items, internal, groups);
  const linked = layoutFlow(items, [...internal, ...crossing], groups);
  for (const result of [baseline, linked]) {
    expect(result.positions.map(({ frame }) => frame.id)).toEqual(
      items.map(({ id }) => id),
    );
    for (const box of result.groups) {
      const original = baseline.groups.find(
        ({ group }) => group.id === box.group.id,
      )!;
      expect([box.width, box.height]).toEqual([
        original.width,
        original.height,
      ]);
      for (const id of box.group.frames) {
        const a = baseline.positions.find(({ frame }) => frame.id === id)!;
        const b = result.positions.find(({ frame }) => frame.id === id)!;
        expect([b.x - box.x, b.y - box.y]).toEqual([
          a.x - original.x,
          a.y - original.y,
        ]);
      }
    }
  }
  expect(linked.connectors).toHaveLength(internal.length + crossing.length);
  for (const relation of crossing.filter(({ kind }) => kind === "flow")) {
    const from = linked.positions.find(
      ({ frame }) => frame.id === relation.from,
    )!;
    const to = linked.positions.find(({ frame }) => frame.id === relation.to)!;
    const { points } = linked.connectors.find(
      (link) => link.from === relation.from && link.to === relation.to,
    )!;
    expect(points[0]).toEqual({
      x: from.x + from.frame.width,
      y: from.y + from.frame.height / 2,
    });
    expect(points.at(-1)).toEqual({ x: to.x, y: to.y + to.frame.height / 2 });
  }
});

test("lays out sibling rows inside a group alongside a standalone desktop frame", () => {
  const items = [
    { id: "desktop", name: "Desktop", width: 1280, height: 1170 },
    { id: "mobile", name: "Mobile", width: 390, height: 844 },
    { id: "list", name: "List", width: 390, height: 844 },
    { id: "detail", name: "Detail", width: 390, height: 844 },
  ];
  const { positions, connectors } = layoutFlow(
    items,
    [
      sibling("mobile", "list"),
      flow("mobile", "detail"),
      flow("list", "detail"),
    ],
    [{ id: "catalog", name: "Catalog", frames: ["desktop", "mobile", "list"] }],
  );
  const [desktop, mobile, list] = positions;
  expect(desktop.y + desktop.frame.height).toBeLessThan(mobile.y);
  expect(mobile.y).toBe(list.y);
  expect(mobile.x + mobile.frame.width).toBeLessThan(list.x);
  for (const { points } of connectors) {
    for (const [index, a] of points.slice(0, -1).entries()) {
      const b = points[index + 1];
      expect(a.y === b.y || a.x === b.x).toBe(true);
      for (const { x, y, frame } of positions) {
        const crosses =
          a.y === b.y
            ? a.y > y &&
              a.y < y + frame.height &&
              Math.max(a.x, b.x) > x &&
              Math.min(a.x, b.x) < x + frame.width
            : a.x > x &&
              a.x < x + frame.width &&
              Math.max(a.y, b.y) > y &&
              Math.min(a.y, b.y) < y + frame.height;
        expect(crosses).toBe(false);
      }
    }
  }
});

test("reserves page-link rows on both sides of grouped artwork and keeps the local flow lane", () => {
  const sourceFrames = frames.slice(0, 3);
  const [start, alternate, third] = sourceFrames.map(({ id }) => id);
  const makePage = (
    id: string,
    frames: PageInfo["frames"],
    relationships: FrameRelationship[] = [],
  ): PageInfo => ({
    id,
    name: id,
    projectId: "shop",
    source: "src/designkit.root.tsx",
    frames,
    relationships,
  });
  const page = makePage("catalog", sourceFrames, [
    sibling(start, alternate),
    flow(start, third),
    ...frames.slice(0, 5).map(({ id }): FrameRelationship => ({
      kind: "flow",
      from: start,
      to: id,
      toPage: "checkout",
    })),
    { kind: "flow", from: alternate, to: start, toPage: "checkout" },
  ]);
  const checkout = makePage("checkout", frames.slice(0, 5), [
    { kind: "flow", from: start, to: start, toPage: "catalog" },
  ]);
  const links = projectPageLinks({
    id: "shop",
    name: "Shop",
    pages: [page, checkout],
  });
  const result = layoutFlowPage(
    sourceFrames,
    page.relationships!,
    [{ id: "customers", name: "Customers", frames: [start, alternate] }],
    links.get(page.id)!,
  );
  const [art] = result.positions;
  const [group] = result.groups;
  expect(result.connectors).toHaveLength(2);
  expect(result.pageLinks).toHaveLength(7);
  const outgoing = result.pageLinks.filter(
    (link) => link.frame === start && link.direction === "outgoing",
  );
  for (const [index, link] of outgoing.entries()) {
    expect(link.points[0].x).toBe(art.x + art.frame.width);
    expect(link.bounds.x).toBeGreaterThan(art.x + art.frame.width);
    expect(link.bounds.x + link.bounds.width).toBeLessThan(
      group.x + group.width,
    );
    expect(link.bounds.y).toBeGreaterThan(group.y);
    expect(link.bounds.y + link.bounds.height).toBeLessThan(
      group.y + group.height,
    );
    if (index)
      expect(
        outgoing[index - 1].bounds.y + outgoing[index - 1].bounds.height,
      ).toBeLessThan(link.bounds.y);
  }
  const incoming = result.pageLinks.find(
    (link) => link.direction === "incoming",
  )!;
  expect(incoming.points.at(-1)?.x).toBe(art.x);
  expect(incoming.bounds.x + incoming.bounds.width).toBeLessThan(art.x);
  expect(
    result.connectors.find(({ kind }) => kind === "flow")?.points[0],
  ).toEqual({
    x: art.x + art.frame.width,
    y: art.y + art.frame.height / 2,
  });
  expect(
    links
      .get("checkout")
      ?.filter((link) => link.frame === start && link.direction === "incoming")
      .map(({ selector }) => selector),
  ).toEqual(["shop/catalog/start", "shop/catalog/alternate"]);
});

test("keeps reversed sibling endpoints attached when page links expand a Flow group", () => {
  const items = frames.slice(0, 3);
  const siblingLink = sibling("third", "alternate");
  const result = layoutFlowPage(
    items,
    [siblingLink],
    [{ id: "entry", name: "Entry", frames: ["start"] }],
    [
      {
        direction: "outgoing",
        frame: "alternate",
        localFrameName: "Alternate",
        frameName: "Checkout",
        pageName: "Checkout",
        selector: "shop/checkout/main",
      },
    ],
  );
  const [, upper, lower] = result.positions;
  const points = result.connectors[0].points;
  expect(points[0].y).toBe(lower.y);
  expect(points.at(-1)?.y).toBe(upper.y + upper.frame.height);
});
