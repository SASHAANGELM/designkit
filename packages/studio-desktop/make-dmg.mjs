import Maker from "@electron-forge/maker-base";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, symlink } from "node:fs/promises";
import { join } from "node:path";

export default class MakerDMG extends Maker {
  name = "designkit-dmg";
  defaultPlatforms = ["darwin"];

  isSupportedOnCurrentPlatform() {
    return process.platform === "darwin" && process.arch === "arm64";
  }

  async make({ dir, makeDir, appName, targetArch, packageJSON }) {
    await mkdir(makeDir, { recursive: true });
    const stage = await mkdtemp(join(makeDir, ".designkit-dmg-"));
    try {
      const contents = join(stage, "contents");
      const app = appName + ".app";
      const image = join(stage, "Studio.dmg");
      const artifact = join(
        makeDir,
        `Designkit-Studio-${packageJSON.version}-${targetArch}.dmg`,
      );
      await mkdir(contents);
      execFileSync("/usr/bin/ditto", [join(dir, app), join(contents, app)]);
      await symlink("/Applications", join(contents, "Applications"));
      execFileSync(
        "/usr/bin/hdiutil",
        [
          "create",
          "-srcfolder",
          contents,
          "-volname",
          appName,
          "-fs",
          "HFS+",
          "-format",
          "UDZO",
          image,
        ],
        { stdio: "inherit" },
      );
      await rename(image, artifact);
      return [artifact];
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }
}
