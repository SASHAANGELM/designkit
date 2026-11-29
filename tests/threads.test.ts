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
    expect(await readdir(modern)).toEqual(["thread.json"]);
    expect(await readFile(original, "utf8")).toBe(originalText);
    expect(
      JSON.parse(await readFile(join(modern, "thread.json"), "utf8")),
    ).toEqual({ ...legacy, replies: promoted.replies });
    await expect(
      replyToThread(root, "../escape", "Hello", "agent"),
    ).rejects.toThrow();

    const deletion = {
      action: "deleteThread" as const,
      id: legacy.id,
      revision: promoted.revision,
      conversationRevision: first.conversationRevision,
    };
    await expect(saveThread(root, deletion)).rejects.toThrow(
      "This conversation changed",
    );
    await saveThread(root, {
      ...deletion,
      conversationRevision: promoted.conversationRevision,
    });
    expect(await listThreads(root)).toEqual([]);
    expect(await readFile(original, "utf8")).toBe(originalText);
    await expect(
      replyToThread(root, legacy.id, "Late reply", "agent"),
    ).rejects.toThrow("This thread was removed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("consolidates split replies and can edit and delete comments without restoring old copies", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "designkit-thread-test-")),
  );
  try {
    const thread = await saveThread(root, {
      action: "create",
      anchor: { kind: "page", selector: "workspace/main", x: 3, y: 4 },
      text: "Opening comment",
    });
    const metadata: Partial<typeof thread> = { ...thread };
    delete metadata.replies;
    delete metadata.conversationRevision;
    const directory = join(root, ".designkit", "threads", thread.id);
    const replyDir = join(directory, "replies");
    await mkdir(replyDir);
    const legacyReply = {
      version: 1,
      id: randomUUID(),
      author: "agent",
      text: "The old reply",
      createdAt: thread.createdAt,
    };
    const previous = join(replyDir, legacyReply.id + ".json");
    await writeFile(join(directory, "thread.json"), JSON.stringify(metadata));
    await writeFile(previous, JSON.stringify(legacyReply));
    const [original] = await listThreads(root);
    expect(original.replies).toEqual([legacyReply]);

    const target = {
      id: original.id,
      revision: original.revision,
      conversationRevision: original.conversationRevision,
      commentId: legacyReply.id,
    };
    const edited = await saveThread(root, {
      ...target,
      action: "editComment",
      text: "Edited reply",
    });
    expect(edited.replies).toEqual([{ ...legacyReply, text: "Edited reply" }]);
    await expect(
      saveThread(root, { ...target, action: "deleteComment" }),
    ).rejects.toThrow("This thread changed");

    const withoutReply = await saveThread(root, {
      ...target,
      revision: edited.revision,
      conversationRevision: edited.conversationRevision,
      action: "deleteComment",
    });
    const withoutOpening = await saveThread(root, {
      ...target,
      revision: withoutReply.revision,
      conversationRevision: withoutReply.conversationRevision,
      commentId: original.id,
      action: "deleteComment",
    });
    expect(withoutOpening).toMatchObject({ text: "", replies: [] });
    expect(await listThreads(root)).toEqual([withoutOpening]);
    expect(JSON.parse(await readFile(previous, "utf8"))).toEqual(legacyReply);
    expect(
      JSON.parse(await readFile(join(directory, "thread.json"), "utf8")),
    ).toMatchObject({ text: "", replies: [] });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
