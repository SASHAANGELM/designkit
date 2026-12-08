import { readFileSync, writeFileSync } from "node:fs";

const [tag, ...extra] = process.argv.slice(2);
if (
  !tag ||
  !/^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(tag) ||
  extra.length
) {
  console.error("Pass one stable release tag, such as v0.6.0.");
  process.exit(2);
}

const version = tag.slice(1);
const sdkName = "@sashaangelm/designkit";
const sdkPath = "packages/designkit/package.json";
const initializerPath = "packages/create-designkit/package.json";
const starterPath = "packages/designkit/template/package.json";

const sdk = JSON.parse(readFileSync(sdkPath, "utf8"));
const initializer = JSON.parse(readFileSync(initializerPath, "utf8"));
const starter = JSON.parse(readFileSync(starterPath, "utf8"));

sdk.version = version;
initializer.version = version;
starter.dependencies[sdkName] = version;

writeFileSync(sdkPath, JSON.stringify(sdk, null, 2) + "\n");
writeFileSync(initializerPath, JSON.stringify(initializer, null, 2) + "\n");
writeFileSync(starterPath, JSON.stringify(starter, null, 2) + "\n");
