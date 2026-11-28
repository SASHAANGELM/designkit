#!/usr/bin/env node
import { parseArgs } from "node:util";
import { scaffoldProject } from "@sashaangelm/designkit/scaffold";

function help() {
  console.log("Usage: create-designkit <directory>");
}

async function main() {
  let args: ReturnType<typeof parseArgs>;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: { help: { type: "boolean", short: "h" } },
    });
    if (!args.values.help && args.positionals.length !== 1) {
      throw new Error("Provide one directory for the new design project.");
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.error("Usage: create-designkit <directory>");
    process.exitCode = 2;
    return;
  }
  if (args.values.help) {
    help();
    return;
  }

  const result = await scaffoldProject(args.positionals[0], { mode: "create" });
  console.log(
    `Created ${result.created.length} starter files in ${result.root}.`,
  );
  if (result.skipped.length) {
    console.log(`Kept existing files: ${result.skipped.join(", ")}`);
  }
  console.log(
    "Open the project's README.md for install, setup, and export commands.",
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
