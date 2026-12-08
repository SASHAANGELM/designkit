import { useState } from "react";
import type { PageInfo } from "./render-types.js";
import type { Connector } from "./studio-flow-layout.js";
import { Button } from "./studio-ui/button.js";
import { Icon } from "./studio-ui/icon.js";

export type PageLayout = "flow" | "grid";

export function LayoutControl({
  layout,
  onChange,
  disabled,
}: {
  layout: PageLayout;
  onChange: (layout: PageLayout) => void;
  disabled: boolean;
}) {
  return (
    <div className="dk-layout-bar">
      <div className="dk-layout-options" role="group" aria-label="Page layout">
        {(["flow", "grid"] as const).map((mode) => (
          <Button
            key={mode}
            variant="plain"
            aria-pressed={layout === mode}
            disabled={disabled}
            onClick={() => onChange(mode)}
          >
            <Icon name={mode} /> {mode === "flow" ? "Flow" : "Grid"}
          </Button>
        ))}
      </div>
      {layout === "flow" && (
        <div className="dk-relationship-legend" aria-label="Relationship key">
          <span>
            <Icon name="leadsTo" /> Leads to
          </span>
          <span>
            <Icon name="sibling" /> Sibling
          </span>
        </div>
      )}
    </div>
  );
}

export function ConnectorLayer({
  links,
  selected,
  scale,
}: {
  links: Connector[];
  selected?: string;
  scale: number;
}) {
  const arrow = Math.min(28, 8 / scale);
  return (
    <svg
      aria-hidden="true"
      className="dk-connectors"
      data-connectors
      width="1"
      height="1"
    >
      {links.map(({ kind, from, to, points }) => {
        const last = points[points.length - 1];
        return (
          <g
            key={`${kind}/${from}/${to}`}
            data-kind={kind}
            data-related={!selected || selected === from || selected === to}
          >
            <polyline
              points={points.map(({ x, y }) => `${x},${y}`).join(" ")}
            />
            {kind === "flow" && (
              <path
                d={`M${last.x},${last.y} l${-arrow},${-arrow / 2} v${arrow} Z`}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function RelationshipInspector({
  page,
  frame,
  onSelect,
}: {
  page: PageInfo;
  frame: string;
  onSelect: (id: string) => void;
}) {
  const [showSource, setShowSource] = useState(false);
  const groups = {
    leadsFrom: [] as string[],
    leadsTo: [] as string[],
    sibling: [] as string[],
  };
  for (const { kind, from, to } of page.relationships ?? []) {
    if (kind === "sibling") {
      if (from === frame) groups.sibling.push(to);
      else if (to === frame) groups.sibling.push(from);
    } else if (from === frame) groups.leadsTo.push(to);
    else if (to === frame) groups.leadsFrom.push(from);
  }
  if (!Object.values(groups).some((ids) => ids.length)) return null;
  const names = new Map(page.frames.map(({ id, name }) => [id, name]));
  const labels = {
    leadsFrom: "Leads from",
    leadsTo: "Leads to",
    sibling: "Siblings",
  };
  const source = page.declaration;
  return (
    <section className="dk-relationship-inspector">
      <div>
        <h3>Relationships</h3>
        <Button
          variant="ghost"
          title="Show relationship source"
          aria-label="Show relationship source"
          aria-expanded={showSource}
          aria-controls="dk-relationship-source"
          onClick={() => setShowSource(!showSource)}
        >
          <Icon name="editor" />
        </Button>
      </div>
      <code id="dk-relationship-source" hidden={!showSource}>
        {source
          ? `${source.file}:${source.line}:${source.column}`
          : page.source}
      </code>
      {(Object.keys(labels) as (keyof typeof labels)[]).map(
        (kind) =>
          groups[kind].length > 0 && (
            <div className="dk-relationship-group" key={kind}>
              <p>{labels[kind]}</p>
              <ul aria-label={labels[kind]}>
                {groups[kind].map((id) => (
                  <li key={id}>
                    <Button
                      variant="plain"
                      data-kind={kind}
                      onClick={() => onSelect(id)}
                    >
                      <Icon name={kind} />
                      <span>{names.get(id)}</span>
                      <Icon name="chevron" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
    </section>
  );
}
