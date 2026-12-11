import type { FrameGroup, FrameRelationship } from "./definitions.js";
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

function layoutFrames(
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

function layoutSiblingRows(
  frames: RootInfo[],
  links: readonly FrameRelationship[],
) {
  const neighbors = new Map(frames.map(({ id }) => [id, new Set<string>()]));
  for (const { from, to } of links) {
    neighbors.get(from)!.add(to);
    neighbors.get(to)!.add(from);
  }
  const positions = new Map<string, Placement>();
  const seen = new Set<string>();
  let y = 0;
  for (const frame of frames) {
    if (seen.has(frame.id)) continue;
    const members = connected(frame.id, (id) => neighbors.get(id)!, seen);
    const row = frames.filter(({ id }) => members.has(id));
    let x = 0;
    for (const item of row) {
      positions.set(item.id, { frame: item, x, y });
      x += item.width + columnGap;
    }
    y += Math.max(...row.map(({ height }) => height)) + rowGap + laneGap;
  }
  const connectors = links.map((link) => {
    const endpoints = [positions.get(link.from)!, positions.get(link.to)!];
    const [left, right] = endpoints.sort((a, b) => a.x - b.x);
    const start = {
      x: left.x + left.frame.width,
      y: left.y + Math.min(left.frame.height, right.frame.height) / 2,
    };
    const end = { x: right.x, y: start.y };
    const points =
      end.x - start.x === columnGap
        ? [start, end]
        : [
            start,
            { x: start.x + laneGap, y: start.y },
            { x: start.x + laneGap, y: left.y - laneGap },
            { x: end.x - laneGap, y: left.y - laneGap },
            { x: end.x - laneGap, y: end.y },
            end,
          ];
    return {
      ...link,
      points: link.from === left.frame.id ? points : points.reverse(),
    };
  });
  return { positions: frames.map(({ id }) => positions.get(id)!), connectors };
}

function crossesBounds(a: Point, b: Point, box: Bounds) {
  if (a.y === b.y)
    return (
      a.y > box.y &&
      a.y < box.y + box.height &&
      Math.max(a.x, b.x) > box.x &&
      Math.min(a.x, b.x) < box.x + box.width
    );
  return (
    a.x > box.x &&
    a.x < box.x + box.width &&
    Math.max(a.y, b.y) > box.y &&
    Math.min(a.y, b.y) < box.y + box.height
  );
}

function routeThroughGaps(start: Point, end: Point, frames: Bounds[]) {
  const clearance = 8;
  const obstacles = frames.map(({ x, y, width, height }) => ({
    x: x - clearance,
    y: y - clearance,
    width: width + clearance * 2,
    height: height + clearance * 2,
  }));
  const xs = [
    ...new Set([
      start.x,
      end.x,
      ...obstacles.flatMap(({ x, width }) => [x, x + width]),
    ]),
  ].sort((a, b) => a - b);
  const ys = [
    ...new Set([
      start.y,
      end.y,
      ...obstacles.flatMap(({ y, height }) => [y, y + height]),
    ]),
  ].sort((a, b) => a - b);
  const columns = xs.length;
  const first = ys.indexOf(start.y) * columns + xs.indexOf(start.x);
  const last = ys.indexOf(end.y) * columns + xs.indexOf(end.x);
  const queue = [first];
  const previous = new Map<number, number>([[first, first]]);
  const pointAt = (index: number) => ({
    x: xs[index % columns],
    y: ys[Math.floor(index / columns)],
  });
  for (const index of queue) {
    if (index === last) {
      const points = [end];
      let current = index;
      while (current !== first) {
        current = previous.get(current)!;
        points.push(pointAt(current));
      }
      return points.reverse();
    }
    const column = index % columns;
    const row = Math.floor(index / columns);
    const point = pointAt(index);
    for (const [nextColumn, nextRow] of [
      [column + 1, row],
      [column - 1, row],
      [column, row + 1],
      [column, row - 1],
    ]) {
      if (xs[nextColumn] === undefined || ys[nextRow] === undefined) continue;
      const next = nextRow * columns + nextColumn;
      if (
        previous.has(next) ||
        obstacles.some((box) => crossesBounds(point, pointAt(next), box))
      )
        continue;
      previous.set(next, index);
      queue.push(next);
    }
  }
}

export type GroupPlacement = Bounds & { group: FrameGroup };

type FlowLayout = ReturnType<typeof layoutFrames> & {
  groups: GroupPlacement[];
};

export function layoutFlow(
  frames: RootInfo[],
  relationships: readonly FrameRelationship[],
  groups: readonly FrameGroup[] = [],
): FlowLayout {
  if (!groups.length)
    return { ...layoutFrames(frames, relationships), groups: [] };

  const byFrame = new Map<string, string>();
  for (const group of groups)
    for (const frame of group.frames) byFrame.set(frame, `group/${group.id}`);

  const members = new Map<string, RootInfo[]>();
  for (const frame of frames) {
    const unit = byFrame.get(frame.id) ?? frame.id;
    const list = members.get(unit) ?? [];
    list.push(frame);
    members.set(unit, list);
  }
  const groupByUnit = new Map(
    groups.map((group) => [`group/${group.id}`, group]),
  );
  const internal = new Map<string, FrameRelationship[]>();
  const external = new Map<string, FrameRelationship[]>();
  const unitsLinks: FrameRelationship[] = [];
  const linkKey = ({ kind, from, to }: FrameRelationship) =>
    `${kind}:${from}:${to}`;
  for (const relation of relationships) {
    let from = byFrame.get(relation.from) ?? relation.from;
    let to = byFrame.get(relation.to) ?? relation.to;
    if (from === to) {
      const list = internal.get(from) ?? [];
      list.push(relation);
      internal.set(from, list);
      continue;
    }
    if (relation.kind === "sibling" && from > to) [from, to] = [to, from];
    const edge = { kind: relation.kind, from, to };
    const key = linkKey(edge);
    const list = external.get(key) ?? [];
    if (!list.length) unitsLinks.push(edge);
    list.push(relation);
    external.set(key, list);
  }

  const padding = 36;
  const header = 96;
  const labelGap = 84;
  const layouts = new Map<string, ReturnType<typeof layoutFrames>>();
  const units = Array.from(members, ([id, items]) => {
    const group = groupByUnit.get(id);
    if (!group) return items[0];
    const edges = internal.get(id) ?? [];
    const layout = edges.length
      ? edges.every(({ kind }) => kind === "sibling")
        ? layoutSiblingRows(items, edges)
        : layoutFrames(items, edges)
      : { positions: gridPlacements(items, false), connectors: [] };
    const points = [
      ...layout.positions.flatMap(({ x, y, frame }) => [
        { x, y },
        { x: x + frame.width, y: y + frame.height },
      ]),
      ...layout.connectors.flatMap(({ points }) => points),
    ];
    const minX = Math.min(...points.map(({ x }) => x));
    const minY = Math.min(...points.map(({ y }) => y));
    const offset = ({ x, y }: Point) => ({
      x: x - minX + padding,
      y: y - minY + labelGap + header,
    });
    layouts.set(id, {
      positions: layout.positions.map((item) => ({ ...item, ...offset(item) })),
      connectors: layout.connectors.map((link) => ({
        ...link,
        points: link.points.map(offset),
      })),
    });
    return {
      id,
      name: group.name,
      width: Math.max(
        320,
        Math.max(...points.map(({ x }) => x)) - minX + padding * 2,
      ),
      height:
        Math.max(...points.map(({ y }) => y)) -
        minY +
        padding +
        labelGap +
        header,
    };
  });

  const page = unitsLinks.length
    ? layoutFrames(units, unitsLinks)
    : {
        positions: gridPlacements(units, false),
        connectors: [],
      };
  const positions = new Map<string, Placement>();
  const groupPlacements: GroupPlacement[] = [];
  const connectors: Connector[] = [];
  const placedUnits = new Map(
    page.positions.map((item) => [item.frame.id, item]),
  );
  for (const unit of page.positions) {
    const { x, y, frame } = unit;
    const group = groupByUnit.get(frame.id);
    if (!group) {
      positions.set(frame.id, unit);
      continue;
    }
    groupPlacements.push({
      group,
      x,
      y,
      width: frame.width,
      height: frame.height,
    });
    const layout = layouts.get(frame.id)!;
    const translate = (point: Point) => ({ x: point.x + x, y: point.y + y });
    for (const item of layout.positions)
      positions.set(item.frame.id, { ...item, ...translate(item) });
    for (const link of layout.connectors)
      connectors.push({ ...link, points: link.points.map(translate) });
  }

  function attach(
    unitId: string,
    frameId: string,
    anchor: Point,
    trailing: boolean,
  ): Point[] {
    const group = groupByUnit.get(unitId);
    if (!group) return [anchor];
    const unit = placedUnits.get(unitId)!;
    const item = positions.get(frameId)!;
    const start = {
      x: item.x + (trailing ? item.frame.width : 0),
      y: item.y + item.frame.height / 2,
    };
    const right = unit.x + unit.frame.width;
    const alignedEdge = trailing ? right : unit.x;
    const peers = group.frames.map((id) => positions.get(id)!);
    const blocked = peers.some(
      (peer) =>
        peer !== item &&
        start.y > peer.y &&
        start.y < peer.y + peer.frame.height &&
        (trailing ? peer.x >= start.x : peer.x + peer.frame.width <= start.x),
    );
    if (anchor.x === alignedEdge && !blocked) {
      const lane = anchor.x + (trailing ? -padding / 2 : padding / 2);
      return [start, { x: lane, y: start.y }, { x: lane, y: anchor.y }, anchor];
    }

    // Escape through the nearest column gutter and the padding below the artwork.
    const columnRight = Math.max(
      ...peers
        .filter(({ x }) => x === item.x)
        .map(({ x, frame }) => x + frame.width),
    );
    const lane = trailing ? columnRight + padding / 2 : item.x - padding / 2;
    const bottom = unit.y + unit.frame.height - padding / 2;
    const side =
      anchor.x === unit.x ? unit.x + padding / 2 : right - padding / 2;
    const path = [
      start,
      { x: lane, y: start.y },
      { x: lane, y: bottom },
      { x: side, y: bottom },
      { x: side, y: anchor.y },
      anchor,
    ];
    const bounds = peers.map(({ x, y, frame }) => ({
      x,
      y,
      width: frame.width,
      height: frame.height,
    }));
    if (
      path.every(
        (point, i) =>
          i === 0 ||
          !bounds.some((box) => crossesBounds(path[i - 1], point, box)),
      )
    )
      return path;
    // Different internal rows can use different column widths. Find a route
    // through their actual gutters when the straight escape lane is blocked.
    const exit = { x: start.x + (trailing ? 12 : -12), y: start.y };
    const detour = routeThroughGaps(exit, anchor, bounds);
    return detour ? [start, ...detour] : path;
  }

  for (const edge of page.connectors) {
    for (const relation of external.get(linkKey(edge))!) {
      const from = byFrame.get(relation.from) ?? relation.from;
      const to = byFrame.get(relation.to) ?? relation.to;
      const firstUnit =
        edge.kind === "sibling" &&
        edge.points.length === 2 &&
        placedUnits.get(edge.to)!.y < placedUnits.get(edge.from)!.y
          ? edge.to
          : edge.from;
      const points =
        from === firstUnit ? edge.points : [...edge.points].reverse();
      const start = attach(from, relation.from, points[0], true);
      const end = attach(to, relation.to, points[points.length - 1], false);
      connectors.push({
        ...relation,
        points: [...start, ...points.slice(1, -1), ...end.reverse()],
      });
    }
  }
  return {
    positions: frames.map(({ id }) => positions.get(id)!),
    connectors,
    groups: groupPlacements,
  };
}
