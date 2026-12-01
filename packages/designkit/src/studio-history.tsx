import { directionalNeighbor } from "./studio-navigation.js";
import { Icon } from "./studio-ui/icon.js";
import { NativeSelect } from "./studio-ui/native-select.js";
import type { RootInfo, VariantInfo } from "./render-types.js";

export const cardWidth = 480;
export const cardHeight = 212;
const previewHeight = 152;

export function historyLayout(variants: VariantInfo[]) {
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
      : nextRow++ * (cardHeight + 50);
    points.set(variant.id, { x: depth * (cardWidth + 240), y });
    return y;
  }
  for (const root of children.get(undefined) ?? []) arrange(root, 0);
  return variants.map((variant) => ({
    ...variant,
    ...points.get(variant.id)!,
  }));
}

function VariantArtwork({
  selector,
  title,
  frame,
}: {
  selector: string;
  title: string;
  frame: RootInfo;
}) {
  const scale = Math.min(cardWidth / frame.width, previewHeight / frame.height);
  return (
    <div className="dk-variant-preview">
      <div style={{ width: frame.width * scale, height: frame.height * scale }}>
        <iframe
          src={`/render/${selector}`}
          title={title}
          width={frame.width}
          height={frame.height}
          style={{ transform: `scale(${scale})` }}
          tabIndex={-1}
          loading="lazy"
          className="studio-transparency-grid"
        />
      </div>
    </div>
  );
}

function Branch({
  parent,
  child,
}: {
  parent: { x: number; y: number };
  child: { x: number; y: number };
}) {
  const offset = 36 + previewHeight / 2;
  const left = parent.x + cardWidth;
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
  view,
  onFocus,
  onInspect,
  onReveal,
}: {
  frame: RootInfo;
  selector: string;
  graph: GraphCard[];
  selected?: string;
  view: View;
  onFocus: (id: string) => void;
  onInspect: (id: string) => void;
  onReveal: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
}) {
  const byId = new Map(graph.map((card) => [card.id, card]));
  return (
    <div
      data-canvas-world
      className="absolute top-0 left-0 size-px origin-top-left"
      style={{
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
      }}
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
              tabIndex={selected === card.id ? 0 : -1}
              href={variantLink(exact)}
              style={{ left: card.x, top: card.y }}
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                if (event.detail === 0) onInspect(card.id);
                else onFocus(card.id);
              }}
              onDoubleClick={() => onInspect(card.id)}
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
                const next = directionalNeighbor(
                  graph,
                  card,
                  event.key,
                  (item) => item,
                );
                if (next) {
                  onFocus(next.id);
                  onReveal({
                    x: next.x,
                    y: next.y,
                    width: cardWidth,
                    height: cardHeight,
                  });
                }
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
              <VariantArtwork
                selector={exact}
                title={card.name + " preview"}
                frame={frame}
              />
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
