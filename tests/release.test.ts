import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

const script = fileURLToPath(
  new URL("../scripts/publish-npm.sh", import.meta.url),
);
const sdkName = "@sashaangelm/designkit";
const initializerName = "@sashaangelm/create-designkit";
const version = "1.2.3";
const sdk = `sashaangelm-designkit-${version}.tgz`;
const initializer = `sashaangelm-create-designkit-${version}.tgz`;

test("sets the tag version in every release manifest and rejects invalid tags", async () => {
  const directory = await mkdtemp(join(tmpdir(), "designkit-version-test-"));
  const files = [
    "packages/designkit/package.json",
    "packages/create-designkit/package.json",
    "packages/designkit/template/package.json",
  ];
  const setter = fileURLToPath(
    new URL("../scripts/set-release-version.mjs", import.meta.url),
  );
  try {
    await Promise.all(
      files.map(async (file) => {
        const path = join(directory, file);
        await mkdir(join(path, ".."), { recursive: true });
        await copyFile(new URL(`../${file}`, import.meta.url), path);
      }),
    );
    const readManifests = async () =>
      Promise.all(
        files.map(async (file) =>
          JSON.parse(await readFile(join(directory, file), "utf8")),
        ),
      );
    const setVersion = (tag: string) =>
      spawnSync(process.execPath, [setter, tag], {
        cwd: directory,
        encoding: "utf8",
      });

    const original = await readManifests();
    for (const tag of ["main", "1.20.3", "v1.02.3", "v1.20.3-rc.1"]) {
      const invalid = setVersion(tag);
      expect(invalid.status).toBe(2);
      expect(invalid.stderr).toContain("stable release tag");
    }
    expect(await readManifests()).toEqual(original);

    const valid = setVersion("v1.20.3");
    expect(valid.status, valid.stderr).toBe(0);
    expect(await readManifests()).toEqual([
      { ...original[0], version: "1.20.3" },
      { ...original[1], version: "1.20.3" },
      {
        ...original[2],
        dependencies: { ...original[2].dependencies, [sdkName]: "1.20.3" },
      },
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

describe.skipIf(process.platform === "win32")("npm release publishing", () => {
  let directory: string;
  let packs: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "designkit-release-test-"));
    packs = join(directory, "dist", "releases", version);
    await Promise.all([
      mkdir(join(directory, "package")),
      mkdir(join(directory, "scripts")),
      mkdir(join(directory, "packages", "designkit"), { recursive: true }),
      mkdir(join(directory, "packages", "create-designkit"), {
        recursive: true,
      }),
      mkdir(packs, { recursive: true }),
    ]);
    await Promise.all([
      copyFile(script, join(directory, "scripts", "publish-npm.sh")),
      writeFile(
        join(directory, "packages", "designkit", "package.json"),
        JSON.stringify({ version }),
      ),
      writeFile(
        join(directory, "packages", "create-designkit", "package.json"),
        JSON.stringify({ version }),
      ),
    ]);
    await pack(sdk, sdkName);
    await pack(initializer, initializerName);
    await Promise.all([
      writeFile(
        join(directory, "npm"),
        `#!/bin/sh
set -eu
if [ "$1" = publish ]; then
  test -f "$2"
fi
cd "$(dirname "$0")"
case "$2" in
  ${sdkName}@${version}|*/${sdk}) package=sdk ;;
  ${initializerName}@${version}|*/${initializer}) package=initializer ;;
  *) exit 2 ;;
esac
printf '%s %s\\n' "$1" "$package" >> calls
case "$1" in
  view)
    if [ -f registry-error ]; then
      echo '{"error":{"code":"E503","summary":"Registry unavailable"}}'
      exit 1
    fi
    if [ -f "$package.visible" ]; then
      cat "$package.visible"
    else
      echo '{"error":{"code":"E404"}}'
      exit 1
    fi
    ;;
  publish)
    [ "$package" = sdk ] || [ -f sdk.visible ]
    case "$package" in
      sdk) echo '"${version}"' > sdk.pending ;;
      initializer) echo '"${version}"' > initializer.visible ;;
    esac
    ;;
  *) exit 2 ;;
esac
`,
        { mode: 0o755 },
      ),
      writeFile(
        join(directory, "sleep"),
        "#!/bin/sh\nmv sdk.pending sdk.visible\n",
        { mode: 0o755 },
      ),
      writeFile(
        join(directory, "pnpm"),
        '#!/bin/sh\necho "Unexpected build on publish" >&2\nexit 2\n',
        { mode: 0o755 },
      ),
    ]);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  async function pack(archive: string, name: string) {
    const manifest = { name, version, dependencies: { [sdkName]: version } };
    await writeFile(
      join(directory, "package", "package.json"),
      JSON.stringify(manifest),
    );
    const result = spawnSync(
      "tar",
      ["-czf", join(packs, archive), "package/package.json"],
      {
        cwd: directory,
        encoding: "utf8",
      },
    );
    expect(result.status, result.stderr).toBe(0);
  }

  function publish() {
    return spawnSync("sh", [join(directory, "scripts", "publish-npm.sh")], {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${directory}${delimiter}${process.env.PATH}`,
      },
      timeout: 10_000,
    });
  }

  async function uploads() {
    const calls = await readFile(join(directory, "calls"), "utf8");
    return calls.split("\n").filter((call) => call.startsWith("publish "));
  }

  test("publishes existing archives in dependency order and skips existing versions on retry", async () => {
    const first = publish();
    expect(first.status, first.stderr).toBe(0);
    await Promise.all([rm(join(packs, sdk)), rm(join(packs, initializer))]);
    const retry = publish();
    expect(retry.status, retry.stderr).toBe(0);
    expect(retry.stdout).toContain("is already published");
    expect(await uploads()).toEqual(["publish sdk", "publish initializer"]);
  });

  test("waits for an accepted SDK upload before publishing the initializer", async () => {
    await Promise.all([
      writeFile(join(packs, `${sdk}.submitted`), ""),
      writeFile(join(directory, "sdk.pending"), JSON.stringify(version)),
    ]);
    const result = publish();
    expect(result.status, result.stderr).toBe(0);
    expect(await uploads()).toEqual(["publish initializer"]);
  });

  test("publishes only the initializer when the SDK version is already available", async () => {
    await writeFile(join(directory, "sdk.visible"), JSON.stringify(version));
    await rm(join(packs, sdk));
    const result = publish();
    expect(result.status, result.stderr).toBe(0);
    expect(await uploads()).toEqual(["publish initializer"]);
  });

  test("checks both needed archives before uploading either package", async () => {
    await pack(initializer, sdkName);
    const result = publish();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Unexpected package manifest");
    expect(await uploads()).toEqual([]);
  });

  test("names the prepare command when an archive is missing without printing the path", async () => {
    await rm(join(packs, sdk));
    const result = publish();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Run pnpm release:prepare");
    expect(result.stderr).not.toContain(packs);
    expect(await uploads()).toEqual([]);
  });

  test("stops when the registry lookup fails", async () => {
    await writeFile(join(directory, "registry-error"), "");
    const result = publish();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Registry unavailable");
    expect(await uploads()).toEqual([]);
  });
});
