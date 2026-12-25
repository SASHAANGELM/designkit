import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, normalizePath, searchForWorkspaceRoot } from "vite";
import type { Plugin, ViteDevServer } from "vite";
import { annotationDirectories } from "./thread-types.js";
import { exportCacheDirectories } from "./workspace-metadata.js";
import { isInside } from "./output.js";
import { loadProject, projectFile } from "./project.js";

const registryId = "virtual:designkit-registry";
const renderEntry = normalizePath(
  fileURLToPath(new URL("./render.js", import.meta.url)),
);

const encoderEntry = normalizePath(
  fileURLToPath(new URL("./encoder.js", import.meta.url)),
);

const cssId = "virtual:designkit-css";
const frameJsx = normalizePath(
  fileURLToPath(new URL("./frame-jsx.js", import.meta.url)),
);

export async function startServer(
  project: string,
  config?: Awaited<ReturnType<typeof loadProject>>,
  studio?: { port?: number; plugin: Plugin },
) {
  config ??= await loadProject(project);
  const { root, globalCss, entry } = config;
  const registry: Plugin = {
    name: "designkit-registry",
    enforce: "pre",
    resolveId(id, importer) {
      if (id === registryId || id === cssId) return "\0" + id;
      if (
        id === "react/jsx-dev-runtime" &&
        importer &&
        /\.[jt]sx$/.test(importer) &&
        isInside(root, importer) &&
        !normalizePath(importer).includes("/node_modules/")
      ) {
        return frameJsx;
      }
    },
    async load(id) {
      if (id === "\0" + cssId) {
        return globalCss
          ? `import ${JSON.stringify("/@fs/" + normalizePath(globalCss))}`
          : "";
      }
      if (id !== "\0" + registryId) return;
      try {
        const path = normalizePath(await projectFile(root, entry));
        return `export const source = ${JSON.stringify(entry)};
          export const workspaceRoot = ${JSON.stringify(normalizePath(root))};
          export default () => import(${JSON.stringify("/@fs/" + path)});`;
      } catch (error) {
        return `export const source = ${JSON.stringify(entry)};
          export const workspaceRoot = ${JSON.stringify(normalizePath(root))};
          export default () => { throw new Error(${JSON.stringify(String(error))}); };`;
      }
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split("?")[0];
        const encoder = pathname === "/encoder";
        if (
          !encoder &&
          pathname !== "/registry" &&
          !pathname?.startsWith("/render/")
        )
          return next();
        if (request.method !== "GET" && request.method !== "HEAD") {
          response.writeHead(405).end();
          return;
        }
        try {
          const html = await server.transformIndexHtml(
            pathname,
            `<!doctype html>
            <html lang="en"><head><meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Designkit render</title>
            <style>html,body{margin:0;padding:0}#app{width:max-content;height:max-content}</style>
            </head><body><div id="app"></div>
            <script type="module" src="/@fs/${encoder ? encoderEntry : renderEntry}"></script></body></html>`,
          );
          response
            .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
            .end(html);
        } catch (error) {
          next(error);
        }
      });
    },
  };

  const cacheDir = await mkdtemp(join(tmpdir(), "designkit-vite-"));
  let server: ViteDevServer | undefined;
  try {
    server = await createServer({
      root,
      cacheDir,
      configFile: false,
      appType: "custom",
      logLevel: "silent",
      clearScreen: false,
      plugins: [registry, ...(studio ? [studio.plugin] : [])],
      resolve: {
        // The artwork and the renderer must share the CLI's SDK context.
        alias: [
          {
            find: /^@sashaangelm\/designkit$/,
            replacement: normalizePath(
              fileURLToPath(new URL("./index.js", import.meta.url)),
            ),
          },
        ],
        dedupe: ["react", "react-dom"],
      },
      optimizeDeps: {
        noDiscovery: true,
        include: [
          "react",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
          "react-dom/client",
          // Studio tooltips import React DOM's portal API directly.
          ...(studio ? ["react-dom"] : []),
        ],
      },
      server: {
        host: "127.0.0.1",
        port: studio?.port ?? 0,
        watch: studio
          ? {
              ignored: [
                config.output,
                ...exportCacheDirectories,
                ...annotationDirectories,
              ].flatMap((directory) => {
                const path = normalizePath(resolve(root, directory));
                return [path, path + "/**"];
              }),
            }
          : null,
        ws: studio ? {} : false,
        strictPort: Boolean(studio?.port),
        cors: false,
        fs: {
          allow: [searchForWorkspaceRoot(root), dirname(renderEntry), cacheDir],
        },
      },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("No local render port available");
    const stop = server.close.bind(server);
    server.close = async () => {
      try {
        await stop();
      } finally {
        await rm(cacheDir, { recursive: true, force: true });
      }
    };
    return { server, config, origin: `http://127.0.0.1:${address.port}` };
  } catch (error) {
    try {
      await server?.close();
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
    throw error;
  }
}
