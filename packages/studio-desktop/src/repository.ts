import { realpath, stat } from "node:fs/promises";
import { join } from "node:path";

export async function identifyFolder(path: string) {
  const root = await realpath(path);
  const directory = await stat(root, { bigint: true });
  if (!directory.isDirectory()) throw new Error("Choose a workspace folder.");
  return {
    root,
    identity: [directory.dev, directory.ino, directory.birthtimeNs].join(":"),
  };
}

export async function inspectFolder(path: string) {
  const folder = await identifyFolder(path);
  const { root } = folder;
  const markers = await Promise.all(
    ["designkit.config.ts", "designkit.root.tsx", "src/designkit.root.tsx"].map(
      (name) =>
        stat(join(root, name)).then(
          (file) => file.isFile(),
          (error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT" || error.code === "ENOTDIR")
              return false;
            throw error;
          },
        ),
    ),
  );
  if (!markers.some(Boolean))
    throw new Error("This folder has no Designkit config or entry file.");
  return folder;
}
