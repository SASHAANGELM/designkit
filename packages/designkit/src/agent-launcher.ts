import { spawn } from "node:child_process";
import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { formatAgentBrief } from "./agent-brief.js";
import { ThreadConflict, listThreads } from "./threads.js";
import type {
  AgentThreadSelection,
  AgentLauncherStatus,
} from "./thread-types.js";

const launcherSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  executable: z
    .string()
    .max(4096)
    .refine(isAbsolute, "Use an absolute executable path."),
  args: z.array(z.string().max(4096)).max(32).default([]),
});

export async function createAgentLauncher(
  root: string,
  settingsPath = join(homedir(), ".designkit", "agent.json"),
) {
  let settings: z.infer<typeof launcherSchema> | undefined;
  let error: string | undefined;
  let running = false;
  let idle = Promise.resolve();
  try {
    const info = await lstat(settingsPath);
    if (!info.isFile() || info.size > 16384)
      throw new Error("Expected a local agent settings file.");
    settings = launcherSchema.parse(
      JSON.parse(await readFile(settingsPath, "utf8")),
    );
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code !== "ENOENT")
      error = "Check your ~/.designkit/agent.json settings and restart Studio.";
  }

  function status(): AgentLauncherStatus {
    return { name: settings?.name, running, error };
  }

  async function launch(selection: AgentThreadSelection[]) {
    if (!settings)
      throw new ThreadConflict(
        "Configure a local agent launcher and restart Studio.",
      );
    if (running)
      throw new ThreadConflict("The configured launcher is already running.");
    const selected = new Map(selection.map((item) => [item.id, item]));
    if (selected.size !== selection.length)
      throw new ThreadConflict("Select each thread once.");

    running = true;
    let complete!: () => void;
    idle = new Promise<void>((resolve) => {
      complete = resolve;
    });
    error = undefined;
    let directory: string | undefined;
    try {
      const saved = new Map(
        (await listThreads(root)).map((item) => [item.id, item]),
      );
      const threads = selection.map(
        ({ id, revision, conversationRevision }) => {
          const thread = saved.get(id);
          if (
            !thread ||
            thread.revision !== revision ||
            thread.conversationRevision !== conversationRevision ||
            thread.status !== "open"
          )
            throw new ThreadConflict(
              "A selected thread changed or was resolved. Review the selection and try again.",
            );
          return thread;
        },
      );
      const brief = formatAgentBrief(
        threads,
        ({ id }) => selected.get(id) ?? {},
      );
      const briefDirectory = await mkdtemp(join(tmpdir(), "designkit-agent-"));
      directory = briefDirectory;
      const briefPath = join(briefDirectory, "brief.md");
      await writeFile(briefPath, brief + "\n", { flag: "wx", mode: 0o600 });
      const child = spawn(settings.executable, [...settings.args, briefPath], {
        cwd: root,
        shell: false,
        stdio: "inherit",
      });
      let spawned = false;
      child.once("close", async (code, signal) => {
        if (!spawned) return;
        if (signal || code !== 0)
          error =
            "The agent launcher ended with " +
            (signal ?? "exit code " + code) +
            ".";
        try {
          await rm(briefDirectory, { recursive: true, force: true });
        } catch {
          error ??= "Could not remove the temporary agent brief.";
        } finally {
          running = false;
          complete();
        }
      });
      await new Promise<void>((resolve, reject) => {
        child.once("spawn", () => {
          spawned = true;
          resolve();
        });
        child.once("error", reject);
      });
    } catch (failure) {
      try {
        if (directory) await rm(directory, { recursive: true, force: true });
      } finally {
        running = false;
        complete();
      }
      if (failure instanceof ThreadConflict) throw failure;
      error =
        "Could not start the configured agent launcher. Check its executable path and permissions.";
      throw new Error(error);
    }
    return status();
  }

  return { status, launch, whenIdle: () => idle };
}
