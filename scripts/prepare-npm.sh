#!/bin/sh
set -eu

if [ "$#" -ne 0 ]; then
  echo "Usage: pnpm release:prepare" >&2
  exit 2
fi

CDPATH= cd "$(dirname "$0")/.."
version="$(node --input-type=commonjs <<'CHECK'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { version } = require("./packages/designkit/package.json");
assert.match(version, /^\d+\.\d+\.\d+$/, "Use a stable SDK release version.");
assert.equal(require("./packages/create-designkit/package.json").version, version, "Update the initializer version.");
assert.equal(require("./packages/designkit/template/package.json").dependencies["@sashaangelm/designkit"], version, "Update the starter SDK version.");
assert.ok(readFileSync("packages/designkit/src/cli.ts", "utf8").includes(`.version("${version}")`), "Update the CLI version.");
console.log(version);
CHECK
)"

pnpm lint
# Remove generated files from previous builds before packing.
rm -rf packages/designkit/dist packages/create-designkit/dist
pnpm build
pnpm typecheck
node packages/designkit/dist/cli.js setup
pnpm test

mkdir -p dist/releases
packs="$(mktemp -d dist/releases/.prepare.XXXXXX)"
trap 'rm -rf "$packs"' EXIT
destination="dist/releases/$version"
pnpm --dir packages/designkit pack --silent --pack-destination "$PWD/$packs"
pnpm --dir packages/create-designkit pack --silent --pack-destination "$PWD/$packs"
mkdir -p "$destination"
mv "$packs"/*.tgz "$destination/"
printf 'Prepared both packages for release %s.\n' "$version"
