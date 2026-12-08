import { expect, test } from "vitest";
import type { FrameRelationship } from "../packages/designkit/src/definitions.js";
import {
  gridPlacements,
  layoutFlow,
} from "../packages/designkit/src/studio-flow-layout.js";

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
