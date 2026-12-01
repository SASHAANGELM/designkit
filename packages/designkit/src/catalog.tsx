import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { namedSchema } from "./definitions.js";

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

export type PageProps = ProjectProps;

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

export function Page({ children, ...props }: PageProps) {
  const runtime = useContext(CatalogContext);
  if (!runtime || runtime.scope !== "project") {
    throw new Error("Place <Page> inside <Project>.");
  }
  const page = namedSchema.parse(props);
  if (runtime.selection && runtime.selection.page !== page.id) return null;
  return (
    <CatalogContext.Provider value={{ ...runtime, scope: "page" }}>
      {runtime.selection ? (
        children
      ) : (
        <div data-designkit-page={JSON.stringify(page)}>{children}</div>
      )}
    </CatalogContext.Provider>
  );
}
