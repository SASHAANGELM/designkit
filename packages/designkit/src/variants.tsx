import { Children, Fragment, isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { z } from "zod";
import { idSchema } from "./definitions.js";
import type { FrameSource } from "./render-types.js";

export interface VariantProps {
  id: string;
  name: string;
  parent?: string;
  children?: ReactNode;
}

export function Variant({ id }: VariantProps): never {
  throw new Error(
    `Declare <Variant id="${id}"> directly inside a top-level <Frame>.`,
  );
}

type Declaration = VariantProps & { __designkitSource?: FrameSource };

function flattenFragments(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
      ? flattenFragments(child.props.children)
      : [child],
  );
}

const variantSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  parent: idSchema.optional(),
});

export function frameHistory(children: ReactNode, active: string | undefined) {
  const items = flattenFragments(children).filter(
    (item) => typeof item !== "string" || item.trim(),
  );
  const variants = items.filter(
    (item): item is ReactElement<Declaration> =>
      isValidElement(item) && item.type === Variant,
  );
  if (!variants.length && active === undefined) return;
  if (!variants.length || items.length !== variants.length)
    throw new Error(
      "A frame with history must contain only <Variant> declarations.",
    );

  const metadata = variants.map(({ props }) => ({
    ...variantSchema.parse({
      id: props.id,
      name: props.name ?? props.id,
      parent: props.parent,
    }),
    declaration: props.__designkitSource,
  }));
  const ids = new Set<string>();
  for (const { id } of metadata) {
    if (ids.has(id)) throw new Error(`Duplicate variant ID "${id}".`);
    ids.add(id);
  }
  const roots = metadata.filter(({ parent }) => parent === undefined);
  for (const { id, parent } of metadata) {
    if (parent !== undefined && !ids.has(parent))
      throw new Error(`Variant "${id}" has unknown parent "${parent}".`);
  }
  if (roots.length !== 1)
    throw new Error("A variant history needs exactly one root.");
  const childrenByParent = new Map<string, string[]>();
  for (const { id, parent } of metadata) {
    if (parent === undefined) continue;
    const siblings = childrenByParent.get(parent) ?? [];
    siblings.push(id);
    childrenByParent.set(parent, siblings);
  }
  const reachable = new Set<string>();
  const pending = [roots[0].id];
  while (pending.length) {
    const id = pending.pop()!;
    reachable.add(id);
    for (const child of childrenByParent.get(id) ?? []) pending.push(child);
  }
  const disconnected = metadata.find(({ id }) => !reachable.has(id));
  if (disconnected)
    throw new Error(`Cycle in variant ancestry for "${disconnected.id}".`);
  const activeVariant =
    active ?? (metadata.length === 1 ? roots[0].id : undefined);
  if (activeVariant === undefined)
    throw new Error("Set activeVariant when a frame has multiple variants.");
  if (!ids.has(activeVariant))
    throw new Error(`Unknown activeVariant "${activeVariant}".`);
  return {
    activeVariant,
    variants: metadata,
    artwork: new Map(variants.map(({ props }) => [props.id, props.children])),
  };
}
