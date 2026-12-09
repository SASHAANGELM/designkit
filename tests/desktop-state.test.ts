import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { inspectFolder } from "../packages/studio-desktop/src/repository.js";
import {
  readAppState,
  writeAppState,
} from "../packages/studio-desktop/src/state.js";
import type { AppState } from "../packages/studio-desktop/src/state.js";

test("recognizes aliases and folder replacement while preserving distinct folders with identical names", async () => {
  const temp = await mkdtemp(join(tmpdir(), "desktop identity "));
  const first = join(temp, "a", "Projet partagé");
  const second = join(temp, "b", "Projet partagé");
  const alias = join(temp, "alias");
  try {
    for (const folder of [first, second]) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, "designkit.root.tsx"), "");
    }
    await symlink(first, alias, "junction");
    const original = await inspectFolder(first);
    expect(await inspectFolder(alias)).toEqual(original);
    expect((await inspectFolder(second)).identity).not.toBe(original.identity);
    await rename(first, join(temp, "moved"));
    await expect(inspectFolder(first)).rejects.toMatchObject({
      code: "ENOENT",
    });
    await mkdir(first);
    await writeFile(join(first, "designkit.root.tsx"), "");
    expect((await inspectFolder(first)).identity).not.toBe(original.identity);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("reads atomic repository state and recovers from invalid saved data", async () => {
  const temp = await mkdtemp(join(tmpdir(), "desktop state "));
  const file = join(temp, "app", "repositories.json");
  try {
    expect(await readAppState(file)).toEqual({
      data: { version: 1, repositories: [] },
    });
    const id = randomUUID();
    const state: AppState = {
      version: 1,
      repositories: [{ id, root: temp, identity: "1:2:3" }],
      activeId: id,
    };
    await writeAppState(file, state);
    expect(await readAppState(file)).toEqual({ data: state });
    for (const invalid of [
      "{",
      JSON.stringify({ ...state, activeId: randomUUID() }),
      JSON.stringify({ ...state, version: 2 }),
    ]) {
      await writeFile(file, invalid);
      expect(await readAppState(file)).toMatchObject({
        data: { version: 1, repositories: [] },
        error: expect.stringContaining("could not read"),
      });
    }
    await writeAppState(file, state);
    expect(await readAppState(file)).toEqual({ data: state });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("restores only recognized Studio destination fields and valid selectors", async () => {
  const { studioRoute } =
    await import("../packages/studio-desktop/src/route.js");
  expect(studioRoute("?view=frame&frame=workspace/main/title@draft")).toBe(
    "?view=frame&frame=workspace%2Fmain%2Ftitle%40draft",
  );
  expect(studioRoute("?view=page&frame=p/s/a&frame=p/s/b")).toBe(
    "?view=page&frame=p%2Fs%2Fa&frame=p%2Fs%2Fb",
  );
  expect(studioRoute("?view=home")).toBe("?view=home");
  for (const invalid of [
    "?view=frame&frame=../main/title",
    "?view=frame&frame=p/s/a&frame=p/s/b",
    "?view=home&frame=p",
    "?view=page&redirect=/render/p/s/a",
    "?view=home&view=frame",
  ])
    expect(studioRoute(invalid)).toBeUndefined();
});
