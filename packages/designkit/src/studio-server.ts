import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePath } from "vite";
import type { Plugin } from "vite";
import { z } from "zod";
import { createAgentLauncher } from "./agent-launcher.js";
import {
  ThreadConflict,
  threadRequestSchema,
  listThreads,
  saveThread,
} from "./threads.js";
import { exportFormatSchema } from "./definitions.js";
import { readExportStatus } from "./export-metadata.js";
import { exportProject } from "./exporter.js";
import { outputPath } from "./output.js";
import { loadProject, projectFile } from "./project.js";
import { resolvePreset, validateSelection } from "./selection.js";
import { startServer } from "./server.js";

const entry = normalizePath(
  fileURLToPath(new URL("./studio.js", import.meta.url)),
);
const selectorInput = z.string().min(3).max(512);
const frameInput = {
  selector: selectorInput.optional(),
  selectors: z.array(selectorInput).min(1).optional(),
};
const statusInput = z
  .strictObject(frameInput)
  .refine(
    ({ selector, selectors }) => Boolean(selector) !== Boolean(selectors),
    "Choose one frame selection.",
  );
const exportInput = z
  .strictObject({
    ...frameInput,
    project: z.string().min(1).max(512).optional(),
    page: z.string().min(3).max(512).optional(),
    all: z.literal(true).optional(),
    format: exportFormatSchema.optional(),
    scale: z.number().positive().max(8).optional(),
    quality: z.number().int().min(1).max(100).optional(),
    transparent: z.boolean().optional(),
    reveal: z.boolean().optional(),
    dryRun: z.literal(true).optional(),
  })
  .refine(
    ({ selector, selectors, project, page, all }) =>
      [selector, selectors, project, page, all].filter(Boolean).length === 1,
    "Choose one export scope.",
  )
  .refine(
    ({ dryRun, reveal }) => !dryRun || !reveal,
    "Export previews cannot open the output folder.",
  );

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(data));
}

function reject(
  response: ServerResponse,
  status: number,
  code: string,
  message: string,
) {
  json(response, status, { files: [], errors: [{ code, message }] });
}

const editorInput = z.strictObject({
  file: z
    .string()
    .min(1)
    .max(4096)
    .refine(
      (file) => !isAbsolute(file) && /\.[cm]?[jt]sx?$/i.test(file),
      "Expected a project source file.",
    ),
  line: z
    .number()
    .int()
    .positive()
    .max(2 ** 31 - 1),
  column: z
    .number()
    .int()
    .positive()
    .max(2 ** 31 - 1),
});

const byteLimit = 8192;
async function readBody(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) {
      request.resume();
      return;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function startStudio(
  project: string,
  port?: number,
  openFolder = openExportFolder,
  agentSettingsPath?: string,
  desktop?: {
    openEditor(location: z.infer<typeof editorInput>): Promise<void>;
  },
) {
  const config = await loadProject(project);
  const launcher = await createAgentLauncher(config.root, agentSettingsPath);
  const token = randomBytes(32).toString("hex");
  let session: Awaited<ReturnType<typeof startServer>> | undefined = undefined;
  let exporting = false;
  let draining = false;
  const pending = new Set<Promise<unknown>>();

  async function track<T>(run: () => Promise<T>) {
    const operation = run();
    pending.add(operation);
    try {
      return await operation;
    } finally {
      pending.delete(operation);
    }
  }

  async function drain(status: (message: string) => void) {
    draining = true;
    if (pending.size) {
      status("Waiting for Studio to finish saving or exporting…");
      await Promise.allSettled(pending);
    }
    if (launcher.status().running) {
      status(
        `Waiting for ${launcher.status().name ?? "the local agent launcher"}…`,
      );
      await launcher.whenIdle();
    }
  }

  function acceptWrite(response: ServerResponse) {
    if (!draining) return true;
    reject(
      response,
      503,
      "STUDIO_CLOSING",
      "Studio is closing this workspace.",
    );
    return false;
  }

  const plugin: Plugin = {
    name: "designkit-studio",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = request.url?.split("?")[0];
        const statusRequest = path === "/api/export-status";
        const threadsRequest = path === "/api/threads";
        const editorRequest = desktop && path === "/api/editor";
        if (
          !threadsRequest &&
          !editorRequest &&
          !statusRequest &&
          path !== "/" &&
          path !== "/api/export"
        )
          return next();

        if (!session || request.headers.host !== new URL(session.origin).host) {
          reject(
            response,
            403,
            "FORBIDDEN",
            "Use the Studio loopback address.",
          );
          return;
        }
        if (path === "/") {
          if (request.method !== "GET" && request.method !== "HEAD") {
            response.setHeader("Allow", "GET, HEAD");
            response.writeHead(405).end();
            return;
          }
          try {
            const html = await server.transformIndexHtml(
              "/",
              `<!doctype html>
              <html lang="en"><head><meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <meta name="designkit-token" content="${token}">
              ${desktop ? '<meta name="designkit-desktop" content="true">' : ""}
              <title>Designkit Studio</title></head><body><div id="app"></div>
              <script type="module" src="/@fs/${entry}"></script></body></html>`,
            );
            response
              .writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "no-referrer",
              })
              .end(html);
          } catch (error) {
            next(error);
          }
          return;
        }

        if (request.method !== "POST") {
          response.setHeader("Allow", "POST");
          reject(
            response,
            405,
            "METHOD_NOT_ALLOWED",
            threadsRequest ? "Use POST for threads." : "Use POST for exports.",
          );
          return;
        }
        if (
          request.headers.origin !== session.origin ||
          request.headers["x-designkit-token"] !== token
        ) {
          reject(
            response,
            403,
            "FORBIDDEN",
            threadsRequest
              ? "The thread request must come from this Studio session."
              : "The export request must come from this Studio session.",
          );
          return;
        }
        const contentType = request.headers["content-type"]
          ?.split(";")[0]
          .trim()
          .toLowerCase();
        if (contentType !== "application/json") {
          reject(
            response,
            415,
            "INVALID_REQUEST",
            "Expected application/json.",
          );
          return;
        }
        const limit = threadsRequest ? 32768 : byteLimit;
        if (Number(request.headers["content-length"]) > limit) {
          reject(
            response,
            413,
            "REQUEST_TOO_LARGE",
            threadsRequest
              ? "The thread request is too large."
              : "The export request is too large.",
          );
          return;
        }
        let options;
        let reveal: boolean | undefined;
        try {
          const body = await readBody(request, limit);
          if (body === undefined) {
            reject(
              response,
              413,
              "REQUEST_TOO_LARGE",
              threadsRequest
                ? "The thread request is too large."
                : "The export request is too large.",
            );
            return;
          }
          const payload: unknown = JSON.parse(body);
          if (editorRequest) {
            if (!acceptWrite(response)) return;
            const location = editorInput.parse(payload);
            try {
              await track(async () =>
                desktop.openEditor({
                  ...location,
                  file: await projectFile(config.root, location.file),
                }),
              );
              json(response, 200, {});
            } catch (error) {
              reject(
                response,
                500,
                "EDITOR_FAILED",
                error instanceof Error ? error.message : String(error),
              );
            }
            return;
          }
          if (threadsRequest) {
            const input = threadRequestSchema.parse(payload);
            try {
              if (input.action === "list")
                json(response, 200, {
                  threads: await listThreads(config.root),
                  launcher: launcher.status(),
                });
              else if (acceptWrite(response)) {
                await track(async () => {
                  if (input.action === "launch") {
                    json(response, 202, {
                      launcher: await launcher.launch(input.threads),
                    });
                    return;
                  }
                  const saved = await saveThread(config.root, input);
                  json(
                    response,
                    input.action === "create" || input.action === "reply"
                      ? 201
                      : 200,
                    input.action === "deleteThread"
                      ? { deleted: saved.id }
                      : { thread: saved },
                  );
                });
              }
            } catch (error) {
              if (error instanceof ThreadConflict)
                reject(response, 409, "THREAD_CONFLICT", error.message);
              else
                reject(
                  response,
                  500,
                  "THREADS_FAILED",
                  error instanceof Error ? error.message : String(error),
                );
            }
            return;
          }
          if (statusRequest) {
            const { selector, selectors } = statusInput.parse(payload);
            const frames = selectors ?? (selector ? [selector] : []);
            validateSelection({ frame: frames });
            try {
              json(response, 200, {
                exports: await readExportStatus(config, frames),
              });
            } catch {
              reject(
                response,
                500,
                "EXPORT_STATUS_FAILED",
                "Could not read export freshness.",
              );
            }
            return;
          }
          const {
            selector,
            selectors,
            reveal: open,
            ...settings
          } = exportInput.parse(payload);
          reveal = open;
          options = {
            ...settings,
            frame: selectors ?? (selector ? [selector] : undefined),
          };
          validateSelection(options);
          resolvePreset(options, config.export);
        } catch (error) {
          reject(
            response,
            400,
            "INVALID_REQUEST",
            error instanceof Error ? error.message : String(error),
          );
          return;
        }
        if (!acceptWrite(response)) return;
        if (exporting) {
          reject(response, 409, "EXPORT_BUSY", "An export is already running.");
          return;
        }
        exporting = true;
        try {
          await track(async () => {
            const result = await exportProject(project, options, session);
            let revealError: string | undefined;
            const first = result.files[0];
            const blocked = result.errors.find((error) => error.existingPath);
            const exported = first?.path ?? blocked?.existingPath;
            const selector = first?.selector ?? blocked?.selector;
            if (reveal && exported) {
              try {
                const path = await outputPath(config.root, exported, true);
                if (!(await lstat(path)).isFile())
                  throw new Error("The export is unavailable.");
                let folder = dirname(path);
                let depth = options.all
                  ? 0
                  : options.project
                    ? 1
                    : options.page
                      ? 2
                      : undefined;
                if (selector && options.frame && options.frame.length > 1) {
                  const [projectId, pageId] = selector.split("/");
                  depth = options.frame.every((key) =>
                    key.startsWith(`${projectId}/${pageId}/`),
                  )
                    ? 2
                    : options.frame.every((key) =>
                          key.startsWith(`${projectId}/`),
                        )
                      ? 1
                      : 0;
                }
                if (depth !== undefined && selector) {
                  for (
                    let level =
                      exported.replace(config.output + "/", "").split("/")
                        .length - 1;
                    level > depth;
                    level--
                  )
                    folder = dirname(folder);
                }
                await openFolder(folder);
              } catch (error) {
                revealError = `Could not open the export folder: ${error instanceof Error ? error.message : String(error)}`;
              }
            }
            json(response, result.errors.length ? 422 : 200, {
              ...result,
              revealError,
            });
          });
        } catch (error) {
          reject(
            response,
            500,
            "EXPORT_FAILED",
            error instanceof Error ? error.message : String(error),
          );
        } finally {
          exporting = false;
        }
      });

      let reload: ReturnType<typeof setTimeout> | undefined;
      server.watcher.on("all", (event) => {
        if (!["add", "unlink", "change"].includes(event)) return;
        clearTimeout(reload);
        reload = setTimeout(() => {
          const registry = server.moduleGraph.getModuleById(
            "\0virtual:designkit-registry",
          );
          if (registry) server.moduleGraph.invalidateModule(registry);
          server.ws.send({ type: "full-reload", path: "*" });
        }, 100);
      });
      server.httpServer?.once("close", () => clearTimeout(reload));
    },
  };

  session = await startServer(project, config, {
    port: port ?? config.studio.port,
    plugin,
  });
  return { ...session, drain };
}

function openExportFolder(path: string): Promise<void> {
  const command =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "explorer.exe"
        : "xdg-open";
  return new Promise((resolve, reject) => {
    const child = spawn(command, [path], { stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export function openBrowser(url: string) {
  const [command, ...args] =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? ["rundll32.exe", "url.dll,FileProtocolHandler", url]
        : ["xdg-open", url];
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.once("error", () => console.error(`Open ${url} in your browser.`));
  child.unref();
}
