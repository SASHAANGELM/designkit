import { relative, resolve, sep } from "node:path";
import { watch } from "chokidar";
import { annotationDirectories } from "./thread-types.js";
import { exportCacheDirectories } from "./workspace-metadata.js";
import { isInside } from "./output.js";
import type { LoadedProject } from "./project.js";

export async function watchExports(
  config: LoadedProject,
  run: () => Promise<void>,
) {
  const output = resolve(config.root, config.output);
  const cache = exportCacheDirectories.map((path) =>
    resolve(config.root, path),
  );
  const annotations = annotationDirectories.map((path) =>
    resolve(config.root, path),
  );
  const ignored = new Set([".git", "node_modules", ".DS_Store"]);
  const watcher = watch(config.root, {
    ignoreInitial: true,
    followSymlinks: false,
    ignored: (path) =>
      isInside(output, path) ||
      cache.some((directory) => isInside(directory, path)) ||
      annotations.some((directory) => isInside(directory, path)) ||
      relative(config.root, path)
        .split(sep)
        .some((part) => ignored.has(part)),
  });

  let active: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let stopped = false;
  let finish: (() => void) | undefined;
  const stop = () => finish?.();

  try {
    await new Promise<void>((resolve, reject) => {
      finish = resolve;
      function start() {
        if (stopped || active) return;
        pending = false;
        active = run()
          .catch(reject)
          .finally(() => {
            active = undefined;
            if (pending) start();
          });
      }

      watcher.once("ready", () => {
        watcher.on("all", (event) => {
          if (
            stopped ||
            (event !== "add" && event !== "unlink" && event !== "change")
          )
            return;
          clearTimeout(timer);
          pending = false;
          timer = setTimeout(() => {
            pending = true;
            start();
          }, 150);
        });
        start();
      });
      watcher.on("error", reject);
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    });
  } finally {
    stopped = true;
    clearTimeout(timer);
    try {
      await watcher.close();
    } finally {
      await active;
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  }
}
