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

test("stores concurrent replies in one flat JSON file and removes it on deletion", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "designkit-thread-test-")),
  );
  try {
    const first = await saveThread(root, {
      action: "create",
      anchor: { kind: "page", selector: "workspace/main", x: 3, y: 4 },
      text: "Opening comment",
    });
    const directory = join(root, ".designkit", "threads");
    const name = `${first.id}.json`;
    const file = join(directory, name);
    const { conversationRevision, ...initialRecord } = first;
    expect(await readdir(directory)).toEqual([name]);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(initialRecord);
    expect(await listThreads(root)).toEqual([first]);

    await Promise.all([
      replyToThread(root, first.id, "A verified fix", "agent"),
      saveThread(root, { action: "reply", id: first.id, text: "Thanks" }),
    ]);
    const [updated] = await listThreads(root);
    expect(updated.replies).toHaveLength(2);
    expect(updated.replies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ author: "agent", text: "A verified fix" }),
        expect.objectContaining({ author: "user", text: "Thanks" }),
      ]),
    );
    expect(updated.conversationRevision).not.toBe(conversationRevision);
    expect(await readdir(directory)).toEqual([name]);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({
      ...initialRecord,
      replies: updated.replies,
    });
    await expect(
      replyToThread(root, "../escape", "Hello", "agent"),
    ).rejects.toThrow();

    const deletion = {
      action: "deleteThread" as const,
      id: first.id,
      revision: updated.revision,
      conversationRevision,
    };
    await expect(saveThread(root, deletion)).rejects.toThrow(
      "This conversation changed",
    );
    await saveThread(root, {
      ...deletion,
      conversationRevision: updated.conversationRevision,
    });
    expect(await listThreads(root)).toEqual([]);
    expect(await readdir(directory)).toEqual([]);
    await expect(
      replyToThread(root, first.id, "Late reply", "agent"),
    ).rejects.toThrow("This thread was removed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("edits and deletes comments in the flat JSON file", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "designkit-thread-test-")),
  );
  try {
    const thread = await saveThread(root, {
      action: "create",
      anchor: { kind: "page", selector: "workspace/main", x: 3, y: 4 },
      text: "Opening comment",
    });
    const reply = await replyToThread(
      root,
      thread.id,
      "Original reply",
      "agent",
    );
    const file = join(root, ".designkit", "threads", `${thread.id}.json`);
    const [original] = await listThreads(root);
    expect(original.replies).toEqual([reply]);

    const target = {
      id: original.id,
      revision: original.revision,
      conversationRevision: original.conversationRevision,
      commentId: reply.id,
    };
    const edited = await saveThread(root, {
      ...target,
      action: "editComment",
      text: "Edited reply",
    });
    expect(edited.replies).toEqual([{ ...reply, text: "Edited reply" }]);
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
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
      text: "",
      replies: [],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("ignores thread files in the previous layouts", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "designkit-thread-test-")),
  );
  try {
    const id = randomUUID();
    const nested = join(root, ".designkit", "threads", id);
    const comments = join(root, ".designkit", "comments");
    await mkdir(nested, { recursive: true });
    await mkdir(comments, { recursive: true });
    await writeFile(join(nested, "thread.json"), "unused");
    await writeFile(join(comments, `${id}.json`), "unused");

    expect(await listThreads(root)).toEqual([]);
    await expect(replyToThread(root, id, "Reply", "agent")).rejects.toThrow(
      "This thread was removed",
    );
    expect(await readdir(join(root, ".designkit", "threads"))).toEqual([id]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
