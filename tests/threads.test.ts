import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  listThreads,
  replyToThread,
  saveThread,
} from "../packages/designkit/src/threads.js";

test("opens a legacy pin in place and promotes it on its first reply", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "designkit-thread-test-")),
  );
  try {
    const directory = join(root, ".designkit", "comments");
    await mkdir(directory, { recursive: true });
    const time = "2026-01-01T12:00:00.000Z";
    const legacy = {
      version: 1,
      id: randomUUID(),
      revision: randomUUID(),
      anchor: { kind: "page", selector: "workspace/main", x: 3, y: 4 },
      text: "An earlier note",
      status: "resolved",
      createdAt: time,
      updatedAt: time,
    };
    const original = join(directory, legacy.id + ".json");
    const originalText = JSON.stringify(legacy);
    await writeFile(original, originalText);
    const modern = join(root, ".designkit", "threads", legacy.id);
    const [first] = await listThreads(root);
    expect(first).toMatchObject({ ...legacy, replies: [] });
    await expect(readdir(modern)).rejects.toMatchObject({ code: "ENOENT" });

    await Promise.all([
      replyToThread(root, legacy.id, "A verified fix", "agent"),
      saveThread(root, { action: "reply", id: legacy.id, text: "Thanks" }),
    ]);
    const [promoted] = await listThreads(root);
    expect(promoted).toMatchObject(legacy);
    expect(promoted.replies).toHaveLength(2);
    expect(promoted.replies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ author: "agent", text: "A verified fix" }),
        expect.objectContaining({ author: "user", text: "Thanks" }),
      ]),
    );
    expect(promoted.conversationRevision).not.toBe(first.conversationRevision);
    expect(await readdir(join(modern, "replies"))).toHaveLength(2);
    expect(await readFile(original, "utf8")).toBe(originalText);
    expect(
      JSON.parse(await readFile(join(modern, "thread.json"), "utf8")),
    ).toEqual(legacy);
    await expect(
      replyToThread(root, "../escape", "Hello", "agent"),
    ).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
