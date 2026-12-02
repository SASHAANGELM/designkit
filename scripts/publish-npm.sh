#!/bin/sh
set -eu

if [ "$#" -ne 0 ]; then
  echo "Usage: pnpm release:publish" >&2
  exit 2
fi

CDPATH= cd "$(dirname "$0")/.."
version="$(node -p 'require("./packages/designkit/package.json").version')"
initializer_version="$(node -p 'require("./packages/create-designkit/package.json").version')"
if [ "$version" != "$initializer_version" ]; then
  echo "Set both package manifests to the same release version." >&2
  exit 1
fi

registry="https://registry.npmjs.org/"
packs="dist/releases/$version"
sdk_spec="@sashaangelm/designkit@$version"
initializer_spec="@sashaangelm/create-designkit@$version"
sdk="$packs/sashaangelm-designkit-$version.tgz"
initializer="$packs/sashaangelm-create-designkit-$version.tgz"

registry_version() {
  if result="$(npm view "$1" version --json --registry "$registry" --prefer-online 2>/dev/null)"; then
    printf '%s' "$result" | node -pe '
      const version = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
      if (version !== process.argv[1]) throw new Error("Registry returned an unexpected version.");
      version;
    ' "$version"
  else
    printf '%s' "$result" | node -e '
      const output = require("node:fs").readFileSync(0, "utf8");
      const error = output && JSON.parse(output).error;
      if (error?.code !== "E404") {
        console.error("Unable to look up " + process.argv[1] + ": " + (error?.summary ?? "npm returned no error details."));
        process.exitCode = 1;
      }
    ' "$1"
  fi
}

check_archive() {
  if ! manifest="$(tar -xOf "$1" package/package.json 2>/dev/null)"; then
    printf 'Unable to read the archive for %s. Run pnpm release:prepare.\n' "$2" >&2
    return 1
  fi
  printf '%s' "$manifest" | node -e '
    const { name, version, dependencies } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    const [expectedName, expectedVersion] = process.argv.slice(1);
    if (name !== expectedName || version !== expectedVersion ||
        (name === "@sashaangelm/create-designkit" && dependencies?.["@sashaangelm/designkit"] !== version)) {
      console.error("Unexpected package manifest for " + expectedName + ". Run pnpm release:prepare.");
      process.exitCode = 1;
    }
  ' "$2" "$version"
}

publish_package() {
  if [ -n "$3" ]; then
    printf '%s is already published.\n' "$1"
    return
  fi

  if [ ! -f "$2.submitted" ]; then
    (CDPATH= cd "$packs" && npm publish "./${2##*/}" --access public --registry "$registry")
    touch "$2.submitted"
  fi

  printf 'Waiting for %s to appear on npm.\n' "$1"
  attempt=0
  while [ "$attempt" -lt 40 ]; do
    published="$(registry_version "$1")"
    if [ -n "$published" ]; then
      printf 'Verified %s on npm.\n' "$1"
      return
    fi
    sleep 15
    attempt=$((attempt + 1))
  done
  printf '%s is still unavailable. Retry with pnpm release:publish.\n' "$1" >&2
  exit 1
}

sdk_published="$(registry_version "$sdk_spec")"
initializer_published="$(registry_version "$initializer_spec")"
if { [ -z "$sdk_published" ] && [ ! -f "$sdk" ]; } ||
   { [ -z "$initializer_published" ] && [ ! -f "$initializer" ]; }; then
  printf 'Missing a prepared archive for release %s. Run pnpm release:prepare.\n' "$version" >&2
  exit 1
fi

if [ -z "$sdk_published" ]; then
  check_archive "$sdk" "@sashaangelm/designkit"
fi
if [ -z "$initializer_published" ]; then
  check_archive "$initializer" "@sashaangelm/create-designkit"
fi

publish_package "$sdk_spec" "$sdk" "$sdk_published"
publish_package "$initializer_spec" "$initializer" "$initializer_published"
