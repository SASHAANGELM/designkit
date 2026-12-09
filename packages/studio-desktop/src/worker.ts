import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import type {
  DesktopOperation,
  WorkerCommand,
  WorkerEvent,
} from "./protocol.js";

const port = process.parentPort;
const root = process.argv[2];
if (!port || !root)
  throw new Error("Studio must be started by the desktop app.");

function send(event: WorkerEvent) {
  port.postMessage(event);
}

const operations = new Map<string, (error?: string) => void>();
function requestOperation(operation: DesktopOperation): Promise<void> {
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    operations.set(id, (error) => {
      if (error) reject(new Error(error));
      else resolve();
    });
    send({ type: "operation", id, operation });
  });
}

const startup = (async () => {
  const workspaceRequire = createRequire(join(root, "package.json"));
  try {
    workspaceRequire.resolve("react");
    workspaceRequire.resolve("react-dom/client");
  } catch {
    throw new Error(
      "Install the project dependencies in this folder using its package manager, then choose Retry.",
    );
  }
  const { startStudio } =
    await import("@sashaangelm/designkit/internal/studio-server");
  return startStudio(
    root,
    0,
    (path) => requestOperation({ type: "reveal", path }),
    undefined,
    {
      openEditor: ({ file, line, column }) =>
        requestOperation({ type: "editor", path: file, line, column }),
    },
  );
})();

port.on("message", ({ data }: { data: WorkerCommand }) => {
  if (data.type === "operation-result") {
    operations.get(data.id)?.(data.error);
    operations.delete(data.id);
  } else if (data.type === "drain") {
    void startup.then(
      async (session) => {
        await session.drain((message) => send({ type: "waiting", message }));
        send({ type: "drained" });
      },
      () => send({ type: "drained" }),
    );
  } else if (data.type === "stop") {
    void startup
      .then(
        (session) => session.server.close(),
        () => {},
      )
      .then(
        () => process.exit(0),
        () => process.exit(1),
      );
  }
});

try {
  const { origin } = await startup;
  send({ type: "ready", origin });
} catch (error) {
  send({
    type: "error",
    message: error instanceof Error ? error.message : String(error),
  });
}
