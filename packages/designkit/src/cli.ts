#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { Command, InvalidArgumentError, Option } from "commander";
import { launchBrowser, setupBrowser } from "./browser.js";
import { exportFormatSchema } from "./definitions.js";
import { listThreads, replyToThread } from "./threads.js";
import { readExportStatus } from "./export-metadata.js";
import { exportProject, inspectProject } from "./exporter.js";
import { migrateProject } from "./migrations.js";
import { loadProject } from "./project.js";
import type { Diagnostic, FrameSource } from "./render-types.js";
import { scaffoldProject } from "./scaffold.js";
import { resolvePreset, validateSelection } from "./selection.js";
import type { ExportOptions } from "./selection.js";
import { openBrowser, startStudio } from "./studio-server.js";
import { watchExports } from "./watch-export.js";

const args = process.argv.slice(2);
const json =
  args.includes("--json") &&
  !args.some((arg) => ["-h", "--help", "-V", "--version"].includes(arg));
const writeReport = process.stdout.write.bind(process.stdout);
if (json) process.stdout.write = process.stderr.write.bind(process.stderr);

function declarationLocation(declaration: FrameSource) {
  return `${declaration.file}:${declaration.line}:${declaration.column}`;
}

function report(
  command: string,
  result: { errors: Diagnostic[] },
  code = result.errors.length ? 1 : 0,
) {
  if (json) {
    writeReport(
      JSON.stringify({ version: 2, command, ok: code === 0, ...result }) + "\n",
    );
  } else {
    for (const error of result.errors) {
      const source = error.declaration
        ? declarationLocation(error.declaration)
        : error.source;
      const location = [source, error.selector].filter(Boolean).join(" ");
      console.error(
        `[${error.code}]${location ? " " + location + ":" : ""} ${error.message}`,
      );
    }
  }
  process.exitCode = code;
}

function reportRuntimeFailure(command: string, error: unknown) {
  report(command, {
    errors: [
      {
        code: "RUNTIME_FAILED",
        message: error instanceof Error ? error.message : String(error),
      },
    ],
  });
}

const program = new Command();
let parserError = "";
const { version }: { version: string } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

program
  .name("designkit")
  .description("Render React designs locally")
  .version(version)
  .exitOverride()
  .configureOutput({
    writeErr: (message) => {
      parserError += message;
      if (!json) process.stderr.write(message);
    },
  });

const threads = program
  .command("threads")
  .description("Read and reply to design threads");
threads
  .command("list")
  .option("--json", "Output a JSON report")
  .action(async () => {
    const { root } = await loadProject(process.cwd());
    const threads = await listThreads(root);
    if (!json) {
      if (!threads.length) console.log("No design threads.");
      for (const { id, anchor, text, status, replies } of threads) {
        console.log(
          `${id} [${status}] ${anchor.selector} (${anchor.x}, ${anchor.y})\n  User: ${text}`,
        );
        for (const reply of replies)
          console.log(
            `  ${reply.author === "agent" ? "Agent" : "User"}: ${reply.text}`,
          );
      }
    }
    const result = { threads, errors: [] };
    report("threads list", result);
  });

threads
  .command("reply <thread-id>")
  .description("Add an agent reply to a thread")
  .requiredOption("--body-file <path>", "Read reply text from a UTF-8 file")
  .option("--json", "Output a JSON report")
  .action(async (id: string, { bodyFile }: { bodyFile: string }) => {
    const command = "threads reply";
    try {
      const { root } = await loadProject(process.cwd());
      const info = await stat(bodyFile);
      if (!info.isFile() || info.size > 8192)
        throw new Error("Use a regular UTF-8 reply file under 8 KB.");
      const reply = await replyToThread(
        root,
        id,
        await readFile(bodyFile, "utf8"),
        "agent",
      );
      if (!json) console.log(`Posted agent reply to thread ${id}.`);
      const result = { threadId: id, reply, errors: [] };
      report(command, result);
    } catch (error) {
      reportRuntimeFailure(command, error);
    }
  });

function numeric(value: string) {
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(value))
    throw new InvalidArgumentError("Expected a number.");
  return Number(value);
}

function format(value: string) {
  const parsed = exportFormatSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new InvalidArgumentError("Use png, jpeg, webp, webm, or mp4.");
}

function milliseconds(value: string) {
  const match = /^(\d+(?:\.\d+)?)(ms|s)?$/.exec(value);
  if (!match)
    throw new InvalidArgumentError("Use milliseconds, such as 300 or 1.5s.");
  return Math.round(Number(match[1]) * (match[2] === "s" ? 1000 : 1));
}

function moment(value: string) {
  return /^\d/.test(value) ? milliseconds(value) : value;
}

program
  .command("setup")
  .description("Install pinned Chromium")
  .action(setupBrowser);

program
  .command("init")
  .description(
    "Add an example and missing Designkit files to the current project",
  )
  .action(async () => {
    const result = await scaffoldProject(process.cwd(), { mode: "init" });
    console.log(`Designkit project: ${result.root}`);
    for (const path of result.created) console.log(`  Added ${path}`);
    for (const path of result.skipped) console.log(`  Kept ${path}`);
    if (result.skipped.includes("package.json")) {
      console.log(
        "Install @sashaangelm/designkit in this project if needed. Run npx designkit setup, then npx designkit check.",
      );
    } else {
      console.log(
        "Install the Designkit tarball, then run npm run setup and npm run check.",
      );
    }
  });

program
  .command("migrate [directory]")
  .description("Preview or apply migrations for an existing Designkit project")
  .addOption(
    new Option("--dry-run", "Preview changes (default)").conflicts("apply"),
  )
  .option("--apply", "Write the proposed changes")
  .option("--json", "Output a JSON report")
  .action(
    async (directory: string | undefined, { apply }: { apply?: boolean }) => {
      const result = await migrateProject(
        directory ?? process.cwd(),
        apply === true,
      );
      if (!json) {
        if (!result.changes.length) {
          console.log(
            "No automatic migrations apply. See the SDK migration guide for custom configurations.",
          );
        }
        for (const change of result.changes) {
          console.log(
            `${result.dryRun ? "Would update" : "Updated"} ${change.file} (${change.id}). ${change.description}`,
          );
        }
        if (result.dryRun && result.changes.length) {
          console.log("Run again with --apply to write the changes.");
        }
      }
      report("migrate", result);
    },
  );

program
  .command("studio")
  .description("Open the local read-only Studio")
  .option("--port <port>", "Local port", (value) => {
    const port = numeric(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new InvalidArgumentError("Use an integer port from 1 to 65535.");
    }
    return port;
  })
  .option("--no-open", "Print the Studio URL without opening a browser")
  .action(async ({ port, open }) => {
    const { server, origin } = await startStudio(process.cwd(), port);
    console.log(`Designkit Studio: ${origin}`);
    const close = async () => {
      process.off("SIGINT", close);
      process.off("SIGTERM", close);
      await server.close();
    };
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
    if (open) openBrowser(origin);
  });

for (const command of ["list", "check"]) {
  const inspection = program
    .command(command)
    .option("--json", "Output a JSON report");
  if (command === "check")
    inspection.option(
      "--frame <selector>",
      "Check one frame, variant, or nested frame",
    );
  else
    inspection.option("--nested", "Render every frame to find nested frames");
  type InspectionOptions = { frame?: string; nested?: boolean };
  inspection.action(async ({ frame, nested }: InspectionOptions) => {
    if (frame !== undefined) {
      try {
        validateSelection({ frame: [frame] });
      } catch (error) {
        report(
          command,
          { errors: [{ code: "INVALID_USAGE", message: String(error) }] },
          2,
        );
        return;
      }
    }
    const result = await inspectProject(
      process.cwd(),
      command === "check",
      frame,
      nested === true,
    );
    if (frame !== undefined) {
      if (!json && !result.errors.length) console.log(`Checked ${frame}`);
    } else if (!json) {
      for (const project of result.projects) {
        console.log(project.name);
        for (const page of project.pages) {
          console.log(`  ${page.name} (${page.source})`);
          for (const root of page.frames) {
            const selector = `${project.id}/${page.id}/${root.id}`;
            const frames = [root, ...(root.nested ?? [])];
            for (const [index, frame] of frames.entries()) {
              const name = index === 0 ? selector : `${selector}/${frame.id}`;
              const indent = index === 0 ? "    " : "      ";
              const location = frame.declaration
                ? `  ${declarationLocation(frame.declaration)}`
                : "";
              console.log(
                `${indent}${name}  ${frame.width}×${frame.height}${location}`,
              );
            }
          }
        }
      }
    }
    report(command, result);
  });
}

program
  .command("doctor")
  .option("--json", "Output a JSON report")
  .action(async () => {
    const errors: Diagnostic[] = [];
    let chromium: string | null = null;
    try {
      const browser = await launchBrowser();
      try {
        chromium = browser.version();
      } finally {
        await browser.close();
      }
    } catch (error) {
      errors.push({
        code: "BROWSER_UNAVAILABLE",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    const result = {
      node: process.version,
      chromium,
      platform: process.platform,
      arch: process.arch,
      errors,
    };
    if (!json)
      console.log(
        `Node ${result.node} • ${result.platform}/${result.arch} • Chromium ${chromium ?? "unavailable"}`,
      );
    report("doctor", result);
  });

program
  .command("export")
  .description("Export designs to image and video files")
  .option("--all", "Export the default batch")
  .option("--project <id>", "Export one project")
  .option("--page <selector>", "Export one page (project/page)")
  .option(
    "--frame <selector>",
    "Export a frame (repeatable)",
    (value, previous: string[]) => [...previous, value],
    [],
  )
  .option("--format <format>", "png, jpeg, webp, webm, or mp4", format)
  .option("--scale <scale>", "Device pixel ratio", numeric)
  .option("--quality <quality>", "JPEG, WebP, or video quality", numeric)
  .option("--at <moment>", "Export one moment: 300, 1.5s, or a mark", moment)
  .option(
    "--strip <count>",
    "Export evenly spaced moments in one image",
    numeric,
  )
  .option("--fps <rate>", "Video frame rate (default 30)", numeric)
  .option("--duration <time>", "Video or film strip length", milliseconds)
  .option("--transparent", "Preserve alpha for PNG/WebP")
  .option("--no-transparent", "Composite against white")
  .option("--force", "Render again and allow replacing existing output files")
  .addOption(new Option("--overwrite").hideHelp())
  .option("--watch", "Export again when workspace files change")
  .option(
    "--dry-run",
    "Report planned exports without writing files or cache entries",
  )
  .option("--json", "Output JSON (one report per run in watch mode)")
  .action(
    async ({ watch, ...options }: ExportOptions & { watch?: boolean }) => {
      const project = process.cwd();
      try {
        validateSelection(options);
        if (watch && options.dryRun)
          throw new Error("Choose --watch or --dry-run.");
      } catch (error) {
        report(
          "export",
          {
            errors: [
              { code: "INVALID_USAGE", message: (error as Error).message },
            ],
          },
          2,
        );
        return;
      }
      const config = await loadProject(project);
      try {
        resolvePreset(options, config.export);
      } catch (error) {
        report(
          "export",
          {
            errors: [
              { code: "INVALID_USAGE", message: (error as Error).message },
            ],
          },
          2,
        );
        return;
      }
      const run = async () => {
        const result = await exportProject(
          project,
          options,
          undefined,
          config,
          !watch,
        );
        if (!json) {
          for (const job of result.plan ?? [])
            console.log(
              `${job.status} ${job.path} (${job.width}×${job.height})`,
            );
          for (const file of result.files)
            console.log(
              `${file.status === "cached" ? "Cached" : "Rendered"} ${file.path} (${file.width}×${file.height})`,
            );
          for (const warning of result.warnings ?? []) console.warn(warning);
        }
        report("export", result);
      };
      if (watch) {
        console.error("Watching for changes. Press Ctrl+C to stop.");
        await watchExports(config, () =>
          run().catch((error) => reportRuntimeFailure("export", error)),
        );
      } else {
        await run();
      }
    },
  );

program
  .command("export-status")
  .description("Check whether an image matches the current render inputs")
  .requiredOption(
    "--frame <selector>",
    "A project/page/frame or nested selector",
  )
  .option("--json", "Print a JSON report")
  .action(async ({ frame }: { frame: string }) => {
    try {
      validateSelection({ frame: [frame] });
    } catch (error) {
      report(
        "export-status",
        { errors: [{ code: "INVALID_USAGE", message: String(error) }] },
        2,
      );
      return;
    }
    const exports = await readExportStatus(
      await loadProject(process.cwd()),
      frame,
    );
    if (!json) {
      if (!exports.length) console.log("No exports found.");
      for (const { path, status } of exports) console.log(`${status}: ${path}`);
    }
    const result = { errors: [], exports };
    report("export-status", result);
  });

try {
  await program.parseAsync();
} catch (error) {
  const command = args[0] ?? "designkit";
  if (
    error &&
    typeof error === "object" &&
    "exitCode" in error &&
    typeof error.exitCode === "number"
  ) {
    if (error.exitCode === 0) process.exitCode = 0;
    else if (json)
      report(
        command,
        { errors: [{ code: "INVALID_USAGE", message: parserError.trim() }] },
        2,
      );
    else process.exitCode = 2;
  } else {
    reportRuntimeFailure(command, error);
  }
}
