import { realpath, stat } from "node:fs/promises";
import { app, shell, utilityProcess } from "electron";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  DesktopOperation,
  WorkerCommand,
  WorkerEvent,
} from "./protocol.js";

const workerFile = fileURLToPath(new URL("worker.js", import.meta.url));

async function runOperation(root: string, operation: DesktopOperation) {
  const target = await realpath(operation.path);
  const local = relative(root, target);
  if (isAbsolute(local) || local === ".." || local.startsWith(".." + sep)) {
    throw new Error("Expected a path inside the active workspace.");
  }
  const info = await stat(target);
  if (operation.type === "reveal") {
    if (!info.isDirectory())
      throw new Error("The export folder is unavailable.");
    const error = await shell.openPath(target);
    if (error) throw new Error(error);
    return;
  }
  const { line, column } = operation;
  if (
    !info.isFile() ||
    !/\.[cm]?[jt]sx?$/i.test(local) ||
    ![line, column].every((value) => Number.isSafeInteger(value) && value > 0)
  ) {
    throw new Error("Expected a source location in the active workspace.");
  }
  const path = target
    .replaceAll(sep, "/")
    .replace(/^\//, "")
    .split("/")
    .map((part, index) =>
      index === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part),
    )
    .join("/");
  await shell.openExternal(`vscode://file/${path}:${line}:${column}`);
}

export function launchWorker(root: string, onExit: () => void) {
  const child = utilityProcess.fork(workerFile, [root], {
    cwd: root,
    serviceName: "Designkit Studio",
    env: {
      ...process.env,
      ...(app.isPackaged
        ? { PLAYWRIGHT_BROWSERS_PATH: join(process.resourcesPath, "browsers") }
        : {}),
    },
  });
  const send = (command: WorkerCommand) => child.postMessage(command);
  let stopping = false;
  let started = false;
  let hasExited = false;
  let waiting: ((message: string) => void) | undefined;
  let resolveDrain!: () => void;
  const drained = new Promise<void>((resolve) => {
    resolveDrain = resolve;
  });
  const exited = new Promise<void>((resolve) => {
    child.once("exit", () => {
      hasExited = true;
      resolve();
      resolveDrain();
      if (!stopping) onExit();
    });
  });
  let timeout: ReturnType<typeof setTimeout>;
  const ready = new Promise<string>((resolve, reject) => {
    timeout = setTimeout(
      () => reject(new Error("Studio startup timed out.")),
      30_000,
    );
    child.on("message", (event: WorkerEvent) => {
      switch (event.type) {
        case "error":
          reject(new Error(event.message));
          break;
        case "ready":
          started = true;
          resolve(event.origin);
          break;
        case "waiting":
          waiting?.(event.message);
          break;
        case "drained":
          resolveDrain();
          break;
        case "operation":
          void runOperation(root, event.operation).then(
            () => send({ type: "operation-result", id: event.id }),
            (error: Error) =>
              send({
                type: "operation-result",
                id: event.id,
                error: error.message,
              }),
          );
          break;
      }
    });
    void exited.then(() => reject(new Error("The Studio worker exited.")));
    child.once("error", (_type, location, report) =>
      reject(new Error(report || location)),
    );
  }).finally(() => clearTimeout(timeout));

  return {
    ready,
    async drain(status: (message: string) => void) {
      if (!started || hasExited) return;
      waiting = status;
      send({ type: "drain" });
      await drained;
    },
    async stop() {
      if (hasExited) return;
      if (!stopping) {
        stopping = true;
        send({ type: "stop" });
      }
      const timeout = setTimeout(() => child.kill(), 5_000);
      try {
        await exited;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
