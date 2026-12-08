import type { FrameRelationship } from "./definitions.js";
import type { RootInfo } from "./render-types.js";

type Point = { x: number; y: number };
export type Placement = Point & { frame: RootInfo };
export type Bounds = Point & { width: number; height: number };
export type Connector = FrameRelationship & { points: Point[] };

const rowGap = 112;
const columnGap = 200;
const bandGap = 192;
const laneGap = 36;

export function gridPlacements(
  frames: RootInfo[],
  useAuthoredPositions = true,
): Placement[] {
  const gap = 96;
  const columns = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(frames.length))));
  const widths = Array.from({ length: columns }, (_, column) =>
    Math.max(
      0,
      ...frames
        .filter((_, i) => i % columns === column)
        .map((frame) => frame.width),
    ),
  );
  let y = 0;
  let rowHeight = 0;
  return frames.map((frame, i) => {
    const column = i % columns;
    if (!column && i) {
      y += rowHeight + gap;
      rowHeight = 0;
    }
    rowHeight = Math.max(rowHeight, frame.height);
    const x = widths
      .slice(0, column)
      .reduce((sum, width) => sum + width + gap, 0);
    return {
      frame,
      x: useAuthoredPositions ? (frame.x ?? x) : x,
      y: useAuthoredPositions ? (frame.y ?? y) : y,
    };
  });
}

function connected<T>(
  start: T,
  neighbors: (item: T) => Iterable<T>,
  seen: Set<T>,
) {
  const members = new Set<T>([start]);
  const queue = [start];
  seen.add(start);
  for (const item of queue) {
    for (const neighbor of neighbors(item)) {
      if (seen.has(neighbor)) continue;
      seen.add(neighbor);
      members.add(neighbor);
      queue.push(neighbor);
    }
  }
  return members;
}

type Group = {
  frames: RootInfo[];
  incoming: Set<Group>;
  outgoing: Set<Group>;
};

function rankGroups(groups: Group[]) {
  const roots = groups.filter(({ incoming }) => !incoming.size);
  const order = new Map(groups.map((group, index) => [group, index]));
  const edgesOf = (group: Group) =>
    [...group.outgoing].sort((a, b) => order.get(a)! - order.get(b)!).values();
  const rankedEdges = new Map<Group, Set<Group>>();
  const active = new Set<Group>();
  const finished: Group[] = [];

  // Skip edges to ancestors during DFS. Keep them in the connector layer.
  for (const root of [...roots, ...groups]) {
    if (rankedEdges.has(root)) continue;
    const stack = [{ group: root, edges: edgesOf(root) }];
    active.add(root);
    rankedEdges.set(root, new Set());
    while (stack.length) {
      const { group, edges } = stack[stack.length - 1];
      const next = edges.next();
      if (next.done) {
        active.delete(group);
        finished.push(group);
        stack.pop();
        continue;
      }
      const target = next.value;
      if (active.has(target)) continue;
      rankedEdges.get(group)!.add(target);
      if (rankedEdges.has(target)) continue;
      rankedEdges.set(target, new Set());
      active.add(target);
      stack.push({ group: target, edges: edgesOf(target) });
    }
  }

  const ranks = new Map(groups.map((group) => [group, 0]));
  for (const group of finished.reverse()) {
    for (const target of rankedEdges.get(group)!) {
      ranks.set(target, Math.max(ranks.get(target)!, ranks.get(group)! + 1));
    }
  }
  return ranks;
}

export function layoutFlow(
  frames: RootInfo[],
  relationships: readonly FrameRelationship[],
) {
  const siblings = new Map<string, Set<string>>();
  const linked = new Set<string>();
  for (const { kind, from, to } of relationships) {
    linked.add(from);
    linked.add(to);
    if (kind !== "sibling") continue;
    if (!siblings.has(from)) siblings.set(from, new Set());
    if (!siblings.has(to)) siblings.set(to, new Set());
    siblings.get(from)!.add(to);
    siblings.get(to)!.add(from);
  }

  const groups: Group[] = [];
  const groupByFrame = new Map<string, Group>();
  const frameOrder = new Map(frames.map(({ id }, index) => [id, index]));
  const seenSiblings = new Set<string>();
  for (const frame of frames) {
    if (!linked.has(frame.id) || seenSiblings.has(frame.id)) continue;
    const members = connected(
      frame.id,
      (id) => siblings.get(id) ?? [],
      seenSiblings,
    );
    const group = {
      frames: [...members]
        .map((id) => frames[frameOrder.get(id)!])
        .sort((a, b) => frameOrder.get(a.id)! - frameOrder.get(b.id)!),
      incoming: new Set<Group>(),
      outgoing: new Set<Group>(),
    };
    groups.push(group);
    for (const member of members) groupByFrame.set(member, group);
  }
  const edgesByGroup = new Map(
    groups.map((group) => [group, [] as FrameRelationship[]]),
  );
  for (const relation of relationships) {
    const from = groupByFrame.get(relation.from)!;
    const to = groupByFrame.get(relation.to)!;
    edgesByGroup.get(from)!.push(relation);
    if (relation.kind === "flow" && from !== to) {
      from.outgoing.add(to);
      to.incoming.add(from);
    }
  }

  const positions = new Map<string, Placement>();
  const connectors: Connector[] = [];
  const seenGroups = new Set<Group>();
  const groupOrder = new Map(groups.map((group, index) => [group, index]));
  let bandTop = 0;
  for (const group of groups) {
    if (seenGroups.has(group)) continue;
    const component = [
      ...connected(
        group,
        (item) => [...item.outgoing, ...item.incoming],
        seenGroups,
      ),
    ].sort((a, b) => groupOrder.get(a)! - groupOrder.get(b)!);
    const ranks = rankGroups(component);
    const columns = Array.from(
      { length: Math.max(...ranks.values()) + 1 },
      () => [] as RootInfo[],
    );
    for (const member of component)
      columns[ranks.get(member)!].push(...member.frames);

    let x = 0;
    let bandBottom = bandTop;
    const metrics = columns.map((column) => {
      const height = column.reduce(
        (total, frame) => total + frame.height + rowGap,
        -rowGap,
      );
      const width = Math.max(...column.map((frame) => frame.width));
      const left = x;
      const top = column.every(
        (frame) =>
          groupByFrame.get(frame.id) === groupByFrame.get(column[0].id),
      )
        ? -column[0].height / 2
        : -height / 2;
      x += width + columnGap;
      return { left, right: left + width, top };
    });
    const top = Math.min(...metrics.map((column) => column.top));
    for (const [index, column] of columns.entries()) {
      const { left, top: columnTop } = metrics[index];
      let y = bandTop + columnTop - top;
      for (const frame of column) {
        positions.set(frame.id, { frame, x: left, y });
        bandBottom = Math.max(bandBottom, y + frame.height);
        y += frame.height + rowGap;
      }
    }

    let outside = bandBottom;
    const columnRows = columns.map(
      (column) => new Map(column.map(({ id }, index) => [id, index])),
    );
    for (const relation of component.flatMap((member) =>
      edgesByGroup.get(member)!,
    )) {
      const from = positions.get(relation.from)!;
      const to = positions.get(relation.to)!;
      const startRank = ranks.get(groupByFrame.get(relation.from)!)!;
      const endRank = ranks.get(groupByFrame.get(relation.to)!)!;
      const start = metrics[startRank];
      const end = metrics[endRank];
      const fromY = from.y + from.frame.height / 2;
      const toY = to.y + to.frame.height / 2;
      let points: Point[];

      if (relation.kind === "sibling") {
        const [upper, lower] = from.y < to.y ? [from, to] : [to, from];
        const rows = columnRows[startRank];
        const adjacent =
          rows.get(lower.frame.id)! - rows.get(upper.frame.id)! === 1;
        if (adjacent) {
          const center =
            upper.x + Math.min(upper.frame.width, lower.frame.width) / 2;
          points = [
            { x: center, y: upper.y + upper.frame.height },
            { x: center, y: lower.y },
          ];
        } else {
          const lane = start.left - laneGap;
          points = [
            { x: start.left, y: fromY },
            { x: lane, y: fromY },
            { x: lane, y: toY },
            { x: start.left, y: toY },
          ];
        }
      } else if (endRank === startRank + 1) {
        const lane = (start.right + end.left) / 2;
        points = [
          { x: from.x + from.frame.width, y: fromY },
          { x: lane, y: fromY },
          { x: lane, y: toY },
          { x: to.x, y: toY },
        ];
      } else {
        outside += laneGap;
        const startLane = start.right + laneGap;
        const endLane = end.left - laneGap * 2;
        points = [
          { x: from.x + from.frame.width, y: fromY },
          { x: startLane, y: fromY },
          { x: startLane, y: outside },
          { x: endLane, y: outside },
          { x: endLane, y: toY },
          { x: to.x, y: toY },
        ];
      }
      connectors.push({ ...relation, points });
    }
    bandTop = outside + bandGap;
  }

  for (const placement of gridPlacements(
    frames.filter(({ id }) => !linked.has(id)),
    false,
  )) {
    positions.set(placement.frame.id, {
      ...placement,
      y: placement.y + bandTop,
    });
  }
  return { positions: frames.map(({ id }) => positions.get(id)!), connectors };
}
