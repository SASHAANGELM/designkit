import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("workspace uses strict TypeScript", () => {
  const config = JSON.parse(
    readFileSync(new URL("../tsconfig.base.json", import.meta.url), "utf8"),
  );
  expect(config.compilerOptions.strict).toBe(true);
});
