import { glob, mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, normalizePath, searchForWorkspaceRoot } from "vite";
import type { Plugin, ViteDevServer } from "vite";
import { isInside } from "./output.js";
import { loadProject } from "./project.js";

const registryId = "virtual:designkit-registry";
const renderEntry = normalizePath(
  fileURLToPath(new URL("./render.js", import.meta.url)),
);

const cssId = "virtual:designkit-css";

export async function startServer(
  project: string,
  config?: Awaited<ReturnType<typeof loadProject>>,
  studio?: { port?: number; plugin: Plugin },
) {
  config ??= await loadProject(project);
  const { root, globalCss, designs } = config;
  const registry: Plugin = {
    name: "designkit-registry",
    resolveId(id) {
      if (id === registryId || id === cssId) return "\0" + id;
    },
    async load(id) {
      if (id === "\0" + cssId) {
        return globalCss
          ? `import ${JSON.stringify("/@fs/" + normalizePath(globalCss))}`
          : "";
      }
      if (id !== "\0" + registryId) return;
      const sources: string[] = [];
      for await (const entry of glob(designs, {
        cwd: root,
        exclude: ["**/node_modules/**", "**/.git/**"],
      })) {
        const path = resolve(root, entry);
        const canonical = await realpath(path).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          },
        );
        if (
          canonical &&
          isInside(root, canonical) &&
          (await stat(canonical)).isFile()
        ) {
          sources.push(normalizePath(entry));
        }
      }
      const imports = sources.sort().map((source) => {
        const url = "/" + source;
        return `{ source: ${JSON.stringify(source)}, load: () => import(${JSON.stringify(url)}) }`;
      });
      return `export default [${imports.join(",")}];`;
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split("?")[0];
        if (pathname !== "/registry" && !pathname?.startsWith("/render/"))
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
            <script type="module" src="/@fs/${renderEntry}"></script></body></html>`,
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
      resolve: { dedupe: ["react", "react-dom"] },
      optimizeDeps: {
        noDiscovery: true,
        include: [
          "react",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
          "react-dom/client",
        ],
      },
      server: {
        host: "127.0.0.1",
        port: studio?.port ?? 0,
        watch: studio
          ? { ignored: [normalizePath(resolve(root, config.output)) + "/**"] }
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
