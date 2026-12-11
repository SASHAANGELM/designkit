import type { FrameRelationship, FrameGroup } from "./definitions.js";
import type { PageInfo, ProjectInfo, RootInfo } from "./render-types.js";
import { layoutFlow } from "./studio-flow-layout.js";
import type { Bounds, Placement } from "./studio-flow-layout.js";

export type PageLink = {
  direction: "incoming" | "outgoing";
  frame: string;
  localFrameName: string;
  selector: string;
  pageName: string;
  frameName: string;
};

export type PageLinkPlacement = PageLink & {
  bounds: Bounds;
  points: { x: number; y: number }[];
};

export function isLocalRelationship(relationship: FrameRelationship) {
  return relationship.kind !== "flow" || relationship.toPage === undefined;
}

export function projectPageLinks(project?: ProjectInfo) {
  const links = new Map<string, PageLink[]>();
  if (!project) return links;
  const projectId = project.id;
  const pages = new Map(
    project.pages.map((page) => [
      page.id,
      {
        page,
        frames: new Map(page.frames.map((frame) => [frame.id, frame])),
      },
    ]),
  );
  function add(
    local: PageInfo,
    frame: RootInfo,
    remote: PageInfo,
    target: RootInfo,
    direction: PageLink["direction"],
  ) {
    const list = links.get(local.id) ?? [];
    list.push({
      direction,
      frame: frame.id,
      localFrameName: frame.name,
      selector: `${projectId}/${remote.id}/${target.id}`,
      pageName: remote.name,
      frameName: target.name,
    });
    links.set(local.id, list);
  }
  for (const { page, frames } of pages.values()) {
    for (const relationship of page.relationships ?? []) {
      if (relationship.kind !== "flow" || !relationship.toPage) continue;
      const remote = pages.get(relationship.toPage);
      const target = remote?.frames.get(relationship.to);
      const origin = frames.get(relationship.from);
      if (!remote || !target || !origin) continue;
      add(page, origin, remote.page, target, "outgoing");
      add(remote.page, target, page, origin, "incoming");
    }
  }
  return links;
}

export function layoutFlowPage(
  frames: RootInfo[],
  relationships: readonly FrameRelationship[],
  groups: readonly FrameGroup[] | undefined,
  links: readonly PageLink[],
) {
  const local = relationships.filter(isLocalRelationship);
  if (!links.length)
    return { ...layoutFlow(frames, local, groups), pageLinks: [] };

  // Reserve a slot on each linked edge. Local connectors keep their center
  // lane through the slot, with page links stacked above and below it.
  const cardWidth = 456;
  const cardHeight = 120;
  const rowPitch = 152;
  const stub = 80;
  const slots = new Map(
    frames.map((frame) => [
      frame.id,
      {
        frame,
        incoming: [] as PageLink[],
        outgoing: [] as PageLink[],
        left: 0,
        top: 0,
      },
    ]),
  );
  for (const link of links) slots.get(link.frame)?.[link.direction].push(link);

  const expanded = Array.from(slots.values(), (slot) => {
    const { frame, incoming, outgoing } = slot;
    const count = Math.max(incoming.length, outgoing.length);
    slot.left = incoming.length ? cardWidth + stub : 0;
    const right = outgoing.length ? cardWidth + stub : 0;
    const neededHeight = count ? Math.ceil(count / 2) * rowPitch * 2 + 56 : 0;
    const height = Math.max(frame.height, neededHeight);
    slot.top = (height - frame.height) / 2;
    return { ...frame, width: frame.width + slot.left + right, height };
  });
  const layout = layoutFlow(expanded, local, groups);
  const placed = new Map(
    layout.positions.map((position) => [position.frame.id, position]),
  );
  const artwork = new Map(
    Array.from(slots, ([id, { frame, left, top }]): [string, Placement] => {
      const position = placed.get(id)!;
      return [id, { frame, x: position.x + left, y: position.y + top }];
    }),
  );
  const pageLinks: PageLinkPlacement[] = [];
  for (const [id, { incoming, outgoing }] of slots) {
    const { x, y, frame } = artwork.get(id)!;
    const center = y + frame.height / 2;
    for (const list of [incoming, outgoing]) {
      list.forEach((link, index) => {
        const trailing = link.direction === "outgoing";
        const offset = index - Math.floor(list.length / 2);
        const distance = Math.abs(offset < 0 ? offset : offset + 1);
        const maxDistance = Math.ceil(list.length / 2);
        const row = (offset < 0 ? -1 : 1) * rowPitch * (distance - 0.25);
        const maxRow = rowPitch * (maxDistance - 0.25);
        const portY =
          center + row * Math.min(1, (frame.height * 0.44) / maxRow);
        const cardY = center + row;
        const edge = trailing ? x + frame.width : x;
        const cardEdge = edge + (trailing ? stub : -stub);
        const lane =
          edge + (cardEdge - edge) * (0.7 - (0.35 * distance) / maxDistance);
        const points = [
          { x: edge, y: portY },
          { x: lane, y: portY },
          { x: lane, y: cardY },
          { x: cardEdge, y: cardY },
        ];
        pageLinks.push({
          ...link,
          bounds: {
            x: trailing ? cardEdge : cardEdge - cardWidth,
            y: cardY - cardHeight / 2,
            width: cardWidth,
            height: cardHeight,
          },
          points: trailing ? points : points.reverse(),
        });
      });
    }
  }
  const connectors = layout.connectors.map((link) => {
    function attach(id: string, anchor: { x: number; y: number }) {
      const slot = placed.get(id)!;
      const art = artwork.get(id)!;
      if (anchor.x === slot.x || anchor.x === slot.x + slot.frame.width) {
        const x = anchor.x === slot.x ? art.x : art.x + art.frame.width;
        const y = art.y + art.frame.height / 2;
        return [
          { x, y },
          { x: anchor.x, y },
        ];
      }
      const x = Math.max(art.x, Math.min(anchor.x, art.x + art.frame.width));
      const y = anchor.y === slot.y ? art.y : art.y + art.frame.height;
      return [
        { x, y },
        { x, y: anchor.y },
      ];
    }
    let { from, to } = link;
    const points = link.points;
    if (link.kind === "sibling" && points.length === 2) {
      const first = placed.get(from)!;
      const { x, y } = points[0];
      const isFrom =
        x >= first.x &&
        x <= first.x + first.frame.width &&
        y >= first.y &&
        y <= first.y + first.frame.height;
      if (!isFrom) [from, to] = [to, from];
    }
    const start = points[0];
    const end = points[points.length - 1];
    return {
      ...link,
      points: [...attach(from, start), ...points, ...attach(to, end).reverse()],
    };
  });
  return { ...layout, positions: [...artwork.values()], connectors, pageLinks };
}
