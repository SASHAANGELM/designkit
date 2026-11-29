#!/usr/bin/env node
import { spawn } from "node:child_process";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { scaffoldProject } from "@sashaangelm/designkit/scaffold";

const usage =
  "Usage: create-designkit [directory] [--yes | --skip-setup] [--include-samples]";

function run(
  cwd: string,
  label: string,
  start: (cwd: string) => ReturnType<typeof spawn>,
) {
  return new Promise<void>((resolve, reject) => {
    const child = start(cwd);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${label} exited with ${signal ?? code}.`));
    });
  });
}

function runNpm(command: "install" | "run setup", cwd: string) {
  // Windows runs npm through its command shim. The project path is only used as cwd.
  return run(cwd, `npm ${command}`, (cwd) =>
    spawn(`npm --workspaces=false ${command}`, {
      cwd,
      shell: true,
      stdio: "inherit",
    }),
  );
}

async function setupGit(cwd: string) {
  const env = { ...process.env };
  for (const name of [
    "GIT_DIR",
    "GIT_COMMON_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  ])
    delete env[name];

  const git = (args: string[], quiet = false) =>
    run(cwd, `git ${args.join(" ")}`, (cwd) =>
      spawn("git", args, { cwd, env, stdio: quiet ? "ignore" : "inherit" }),
    );
  try {
    await git(["init"]);
    await git(
      ["-c", "user.useConfigOnly=true", "var", "GIT_AUTHOR_IDENT"],
      true,
    );
    await git(
      ["-c", "user.useConfigOnly=true", "var", "GIT_COMMITTER_IDENT"],
      true,
    );
    await git(["add", "--all"]);
    await git([
      "-c",
      "user.useConfigOnly=true",
      "commit",
      "-m",
      "Initial commit",
    ]);
  } catch (error) {
    console.warn(
      `Git setup incomplete. ${error instanceof Error ? error.message : error}`,
    );
    console.warn(
      "With Git installed and an author name and email configured, run git init, git add --all, and git commit inside the new project.",
    );
  }
}

async function main() {
  let args: ReturnType<typeof parseArgs>;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        yes: { type: "boolean", short: "y" },
        "skip-setup": { type: "boolean" },
        "include-samples": { type: "boolean" },
      },
    });
    if (
      !args.values.help &&
      (args.positionals.length > 1 ||
        (args.values.yes && args.values["skip-setup"]))
    ) {
      throw new Error(
        "Provide at most one directory and choose either --yes or --skip-setup.",
      );
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  if (args.values.help) {
    console.log(usage);
    console.log(
      "Recommended setup installs npm dependencies and Chromium, then initializes Git and commits when an identity is configured.",
    );
    console.log(
      "Use --yes to accept recommended setup without prompts, --skip-setup for files only, and --include-samples for demo projects.",
    );
    return;
  }

  let directory = args.positionals[0];
  let filesOnly = Boolean(args.values["skip-setup"]);
  let includeSamples = Boolean(args.values["include-samples"]);
  const interactive = stdin.isTTY && stdout.isTTY && !args.values.yes;
  if (interactive) {
    const prompt = createInterface({ input: stdin, output: stdout });
    const cancel = new AbortController();
    prompt.once("close", () => cancel.abort());
    prompt.once("SIGINT", () => cancel.abort());
    const ask = async (
      question: string,
      allowed: string[],
      fallback: string,
    ) => {
      for (;;) {
        const answer =
          (await prompt.question(question, { signal: cancel.signal }))
            .trim()
            .toLowerCase() || fallback;
        if (allowed.includes(answer)) return answer;
        console.log(`Choose ${allowed.join(" or ")}.`);
      }
    };
    try {
      directory ??=
        (
          await prompt.question("Project folder (my-designs): ", {
            signal: cancel.signal,
          })
        ).trim() || "my-designs";
      if (!filesOnly) {
        console.log(
          "1. Recommended — create files, install dependencies and Chromium, initialize Git and make the first commit",
        );
        console.log("2. Files only");
        filesOnly = (await ask("Setup (1): ", ["1", "2"], "1")) === "2";
      }
      if (!includeSamples)
        includeSamples = (
          await ask(
            "Include sample projects? (y/N): ",
            ["y", "n", "yes", "no"],
            "n",
          )
        ).startsWith("y");
    } finally {
      prompt.close();
    }
  }
  directory ??= "my-designs";

  const result = await scaffoldProject(directory, {
    mode: "create",
    includeSamples,
  });
  console.log(
    `Created ${result.created.length} starter files in ${result.root}.`,
  );
  if (result.skipped.length)
    console.log(`Kept existing files: ${result.skipped.join(", ")}`);
  if (filesOnly) {
    console.log(
      "In the new project, run npm install && npm run setup when ready.",
    );
    return;
  }

  try {
    await runNpm("install", result.root);
    await runNpm("run setup", result.root);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    throw new Error(
      `Project files are in ${result.root}. To retry setup, run npm install && npm run setup inside that directory.`,
    );
  }
  await setupGit(result.root);
  console.log(
    "Project ready. In the new directory, run npm run studio to start.",
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
