import { jsxDEV as reactJsxDEV } from "react/jsx-dev-runtime";
import { workspaceRoot } from "virtual:designkit-registry";
import { Frame } from "./primitives.js";
import { Page } from "./catalog.js";

import { Variant } from "./variants.js";

export { Fragment } from "react/jsx-dev-runtime";

export const jsxDEV: typeof reactJsxDEV = (
  type,
  props,
  key,
  staticChildren,
  source,
  self,
) => {
  if (
    (type === Frame || type === Variant || type === Page) &&
    source?.fileName &&
    source.lineNumber &&
    source.columnNumber
  ) {
    const filename = source.fileName.replaceAll("\\", "/");
    const prefix = workspaceRoot.endsWith("/")
      ? workspaceRoot
      : workspaceRoot + "/";
    if (filename.startsWith(prefix)) {
      props = {
        ...(props as object),
        __designkitSource: {
          file: filename.slice(prefix.length),
          line: source.lineNumber,
          column: source.columnNumber,
        },
      };
    }
  }
  return reactJsxDEV(type, props, key, staticChildren, source, self);
};
