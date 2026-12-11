import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { ZodType } from "zod";
import {
  frameGroupSchema,
  frameRelationshipSchema,
  namedSchema,
} from "./definitions.js";
import type { FrameGroup, FrameRelationship } from "./definitions.js";
import type { FrameSource } from "./render-types.js";

type Runtime = {
  selection?: {
    project: string;
    page: string;
    frame: string;
    variant?: string;
  };
  scope: "entry" | "root" | "project" | "page" | "artwork";
};

export const CatalogContext = createContext<Runtime | null>(null);

export interface RootProps {
  children?: ReactNode;
}

export interface ProjectProps extends RootProps {
  id: string;
  name: string;
}

export interface PageProps extends ProjectProps {
  groups?: readonly FrameGroup[];
  relationships?: readonly FrameRelationship[];
}

export type CatalogEntry<T> = T | { error: string };

function catalogEntries<T>(
  input: unknown,
  field: string,
  schema: ZodType<T>,
): CatalogEntry<T>[] {
  if (!Array.isArray(input)) return [{ error: `Expected a ${field} array.` }];
  return Array.from(input, (entry) => {
    const parsed = schema.safeParse(entry);
    if (parsed.success) return parsed.data;
    return {
      error: parsed.error.issues
        .map(
          ({ path, message }) =>
            `${path.length ? `${path.join(".")}: ` : ""}${message}`,
        )
        .join(". "),
    };
  });
}

export function Root({ children }: RootProps) {
  const runtime = useContext(CatalogContext);
  if (!runtime) return <>{children}</>;
  if (runtime.scope !== "entry") {
    throw new Error("Declare one <Root> in the DesignKit entry component.");
  }
  return (
    <CatalogContext.Provider value={{ ...runtime, scope: "root" }}>
      {runtime.selection ? (
        children
      ) : (
        <div data-designkit-catalog>{children}</div>
      )}
    </CatalogContext.Provider>
  );
}

export function Project({ children, ...props }: ProjectProps) {
  const runtime = useContext(CatalogContext);
  if (!runtime || runtime.scope !== "root") {
    throw new Error("Place <Project> inside <Root>.");
  }
  const project = namedSchema.parse(props);
  if (runtime.selection && runtime.selection.project !== project.id)
    return null;
  return (
    <CatalogContext.Provider value={{ ...runtime, scope: "project" }}>
      {runtime.selection ? (
        children
      ) : (
        <div data-designkit-project={JSON.stringify(project)}>{children}</div>
      )}
    </CatalogContext.Provider>
  );
}

export function Page({ children, groups, relationships, ...props }: PageProps) {
  const runtime = useContext(CatalogContext);
  if (!runtime || runtime.scope !== "project") {
    throw new Error("Place <Page> inside <Project>.");
  }
  const page = namedSchema.parse(props);
  const declaration = (props as { __designkitSource?: FrameSource })
    .__designkitSource;
  if (runtime.selection && runtime.selection.page !== page.id) return null;
  return (
    <CatalogContext.Provider value={{ ...runtime, scope: "page" }}>
      {runtime.selection ? (
        children
      ) : (
        <div
          data-designkit-page={JSON.stringify({
            ...page,
            ...((groups !== undefined || relationships !== undefined) && {
              declaration,
            }),
            ...(groups !== undefined && {
              groups: catalogEntries(groups, "groups", frameGroupSchema),
            }),
            ...(relationships !== undefined && {
              relationships: catalogEntries(
                relationships,
                "relationships",
                frameRelationshipSchema,
              ),
            }),
          })}
        >
          {children}
        </div>
      )}
    </CatalogContext.Provider>
  );
}
