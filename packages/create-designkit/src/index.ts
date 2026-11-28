#!/usr/bin/env node
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { scaffoldProject } from "@sashaangelm/designkit/scaffold";

const usage = "Usage: create-designkit <directory> [--skip-setup]";

function runNpm(command: "install" | "run setup", cwd: string) {
  return new Promise<void>((resolve, reject) => {
    // Windows runs npm through its command shim. The project path is only used as cwd.
    const child = spawn(`npm --workspaces=false ${command}`, {
      cwd,
      shell: true,
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`npm ${command} exited with ${signal ?? code}.`));
    });
  });
}

async function main() {
  let args: ReturnType<typeof parseArgs>;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        "skip-setup": { type: "boolean" },
      },
    });
    if (!args.values.help && args.positionals.length !== 1) {
      throw new Error("Provide one directory for the new design project.");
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
      "Installs dependencies and Chromium by default. Use --skip-setup to create files only.",
    );
    return;
  }

  const result = await scaffoldProject(args.positionals[0], { mode: "create" });
  console.log(
    `Created ${result.created.length} starter files in ${result.root}.`,
  );
  if (result.skipped.length) {
    console.log(`Kept existing files: ${result.skipped.join(", ")}`);
  }
  if (args.values["skip-setup"]) {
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
