import { api } from "@electron-forge/core";
import { execFileSync } from "node:child_process";
import {
  cp,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const make = process.argv.includes("--make");
const mac = process.platform === "darwin" && process.arch === "arm64";
const linux = process.platform === "linux" && process.arch === "x64";
if (make && !mac && !linux) {
  throw new Error(
    "Installer builds target macOS arm64 and Debian-based Linux x64.",
  );
}

const here = fileURLToPath(new URL(".", import.meta.url));
const repository = fileURLToPath(new URL("../../", import.meta.url));
const outDir = join(here, "out");
const manifest = JSON.parse(await readFile(join(here, "package.json"), "utf8"));
const temp = await mkdtemp(join(tmpdir(), "designkit-desktop-"));
const stage = join(temp, "app");
const browsers = join(temp, "browsers");
try {
  execFileSync(
    "pnpm",
    ["--filter", manifest.name, "deploy", "--legacy", "--prod", stage],
    {
      cwd: here,
      stdio: "inherit",
    },
  );
  execFileSync(
    process.execPath,
    [
      join(stage, "node_modules/playwright/cli.js"),
      "install",
      "--only-shell",
      "chromium",
    ],
    {
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsers },
      stdio: "inherit",
    },
  );
  for (const child of await readdir(browsers)) {
    if (child.startsWith("ffmpeg-") || child === ".links") {
      await rm(join(browsers, child), { recursive: true, force: true });
    }
  }

  const packagerConfig = {
    executableName:
      process.platform === "linux" ? "designkit-studio" : "Designkit Studio",
    appBundleId: "com.sashaangelm.designkit.studio",
    asar: false,
    derefSymlinks: false,
    prune: false,
    extraResource: [
      browsers,
      join(repository, "LICENSE"),
      join(repository, "packages/designkit/THIRD_PARTY_NOTICES.md"),
    ],
  };
  const makerModule = mac
    ? new URL("./make-dmg.mjs", import.meta.url).href
    : make
      ? import.meta.resolve("@electron-forge/maker-deb")
      : undefined;
  const maker = make
    ? `const { default: Installer } = await import(${JSON.stringify(makerModule)});\n`
    : "";
  const linuxOptions = {
    options: { name: "designkit-studio", bin: "designkit-studio" },
  };
  await writeFile(
    join(stage, "forge.config.mjs"),
    `${maker}
export default {
  packagerConfig: {
    ...${JSON.stringify(packagerConfig)},
    ignore: [/^\\/out\\//, /^\\/forge\\.config\\.mjs$/],
  },
  makers: ${make ? `[new Installer(${linux ? JSON.stringify(linuxOptions) : ""})]` : "[]"},
};
`,
  );

  const targets = await api.package({ dir: stage, outDir });
  if (process.platform === "darwin") {
    for (const { packagedPath } of targets) {
      const bundle = join(packagedPath, "Designkit Studio.app");
      const resources = join(bundle, "Contents", "Resources");
      await cp(
        join(packagedPath, "LICENSE"),
        join(resources, "Electron-LICENSE"),
      );
      await cp(
        join(packagedPath, "LICENSES.chromium.html"),
        join(resources, "Electron-LICENSES.chromium.html"),
      );
      // Ad hoc signing seals the local test bundle after its notices are copied.
      execFileSync(
        "/usr/bin/codesign",
        ["--force", "--deep", "--sign", "-", bundle],
        { stdio: "inherit" },
      );
      execFileSync(
        "/usr/bin/codesign",
        ["--verify", "--deep", "--strict", bundle],
        { stdio: "inherit" },
      );
    }
  }
  if (make) {
    for (const result of await api.make({
      dir: stage,
      outDir,
      skipPackage: true,
    })) {
      for (const file of result.artifacts) console.log(file);
    }
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
