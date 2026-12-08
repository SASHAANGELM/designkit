import type { ReactNode } from "react";
import { directionalNeighbor } from "./studio-navigation.js";
import { Icon } from "./studio-ui/icon.js";
import { NativeSelect } from "./studio-ui/native-select.js";
import type { RootInfo, VariantInfo } from "./render-types.js";

export function historyLayout(
  { width, height }: Pick<RootInfo, "width" | "height">,
  variants: VariantInfo[],
) {
  const children = new Map<string | undefined, VariantInfo[]>();
  for (const variant of variants) {
    const siblings = children.get(variant.parent) ?? [];
    siblings.push(variant);
    children.set(variant.parent, siblings);
  }
  const points = new Map<string, { x: number; y: number }>();
  let nextRow = 0;
  function arrange(variant: VariantInfo, depth: number): number {
    const branch = children.get(variant.id) ?? [];
    const rows = branch.map((child) => arrange(child, depth + 1));
    const y = rows.length
      ? (rows[0] + rows.at(-1)!) / 2
      : nextRow++ * (height + Math.max(height * 0.35, width * 0.2));
    points.set(variant.id, {
      x: depth * (width + Math.max(width * 0.35, height * 0.2)),
      y,
    });
    return y;
  }
  for (const root of children.get(undefined) ?? []) arrange(root, 0);
  return variants.map((variant) => ({
    ...variant,
    ...points.get(variant.id)!,
    width,
    height,
  }));
}

function Branch({ parent, child }: { parent: GraphCard; child: GraphCard }) {
  const offset = parent.height / 2;
  const left = parent.x + parent.width;
  const width = child.x - left;
  const top = Math.min(parent.y, child.y) + offset;
  const height = Math.abs(parent.y - child.y);
  const parentY = parent.y <= child.y ? 0 : height;
  return (
    <div
      className="dk-variant-branch"
      aria-hidden="true"
      style={{ left, top, width, height }}
    >
      <i style={{ left: 0, top: parentY, width: width / 2, height: 1 }} />
      <i style={{ left: width / 2, top: 0, width: 1, height }} />
      <i
        style={{
          left: width / 2,
          top: height - parentY,
          width: width / 2,
          height: 1,
        }}
      />
    </div>
  );
}

type View = { x: number; y: number; scale: number };
type GraphCard = ReturnType<typeof historyLayout>[number];

export function variantLink(selector: string) {
  const url = new URL(location.origin);
  url.searchParams.set("view", "frame");
  url.searchParams.set("frame", selector);
  return url.href;
}

export function FrameHistory({
  frame,
  selector,
  graph,
  selected,
  tabVariant,
  view,
  onFocus,
  renderArtwork,
}: {
  frame: RootInfo;
  selector: string;
  graph: GraphCard[];
  selected?: string;
  tabVariant?: string;
  view: View;
  onFocus: (id: string) => void;
  renderArtwork: (card: GraphCard) => ReactNode;
}) {
  const byId = new Map(graph.map((card) => [card.id, card]));
  return (
    <div
      data-canvas-world
      className="absolute top-0 left-0 size-px origin-top-left"
      style={
        {
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          "--canvas-scale": view.scale,
          "--artboard-outline": `${1.5 / view.scale}px`,
          "--label-scale": Math.min(
            1 / view.scale,
            Math.min(frame.width, frame.height) / 150,
          ),
        } as React.CSSProperties
      }
    >
      {graph.map((child) => {
        const parent = child.parent && byId.get(child.parent);
        return (
          parent && <Branch key={child.id} parent={parent} child={child} />
        );
      })}
      <div role="listbox" aria-label="Frame history variants">
        {graph.map((card) => {
          const exact = `${selector}@${card.id}`;
          return (
            <a
              key={card.id}
              id={`variant-card-${card.id}`}
              className="dk-variant-card"
              role="option"
              aria-selected={selected === card.id}
              tabIndex={tabVariant === card.id ? 0 : -1}
              href={variantLink(exact)}
              style={{
                left: card.x,
                top: card.y,
                width: card.width,
                height: card.height,
              }}
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                onFocus(card.id);
              }}
              onKeyDown={(event) => {
                if (
                  !event.key.startsWith("Arrow") ||
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey
                )
                  return;
                event.preventDefault();
                const vertical =
                  event.key === "ArrowUp" || event.key === "ArrowDown";
                const next =
                  (vertical &&
                    directionalNeighbor(
                      graph.filter((item) => item.x === card.x),
                      card,
                      event.key,
                      (item) => item,
                    )) ||
                  directionalNeighbor(graph, card, event.key, (item) => item);
                if (next) onFocus(next.id);
              }}
            >
              <span className="dk-variant-card-header">
                <Icon name="frame" />
                <strong>{card.name}</strong>
                {!card.parent && <span className="dk-variant-badge">Root</span>}
                {card.id === frame.activeVariant && (
                  <span className="dk-variant-badge">Active</span>
                )}
              </span>
              {renderArtwork(card)}
              <span className="dk-variant-card-footer">
                <code>{card.id}</code>
                <span>
                  {frame.width} × {frame.height}
                </span>
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function VariantComparison({
  frame,
  selector,
  variants,
  sides,
  view,
  onInspect,
  onChange,
}: {
  frame: RootInfo;
  selector: string;
  variants: VariantInfo[];
  sides: VariantInfo[];
  view: View;
  onInspect: (id: string) => void;
  onChange: (side: number, id: string) => void;
}) {
  return (
    <div
      className="dk-comparison"
      data-canvas-world
      aria-label="Variant comparison"
    >
      {sides.map((card, index) => {
        const side = index === 0 ? "A" : "B";
        const exact = `${selector}@${card.id}`;
        return (
          <section
            className="dk-comparison-pane"
            key={side}
            aria-label={`Comparison ${side}`}
          >
            <header>
              <label className="flex items-center gap-2">
                <span className="dk-variant-badge">{side}</span>
                <NativeSelect
                  aria-label={`Variant ${side}`}
                  value={card.id}
                  onChange={(event) => onChange(index, event.target.value)}
                >
                  {variants.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <span className="dk-variant-badge">
                {card.id === frame.activeVariant ? "Active" : "Historical"}
              </span>
            </header>
            <div className="dk-comparison-preview">
              <iframe
                title={`${card.name} preview ${side}`}
                src={`/render/${exact}`}
                width={frame.width}
                height={frame.height}
                tabIndex={-1}
                className="studio-transparency-grid"
                style={{
                  marginLeft: -frame.width / 2,
                  marginTop: -frame.height / 2,
                  transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
                }}
              />
            </div>
            <footer>
              <a
                href={variantLink(exact)}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  onInspect(card.id);
                }}
              >
                <code>{exact}</code>
              </a>
              <span>
                {frame.width} × {frame.height}
              </span>
            </footer>
          </section>
        );
      })}
    </div>
  );
}
