import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
  agentThreadLimit,
  legacyCommentsDirectory,
  threadsDirectory,
  commentTextLimit,
} from "./thread-types.js";
import type {
  DesignThread,
  ThreadChange,
  ThreadRecord,
  ThreadReply,
} from "./thread-types.js";
import { outputPath, writeOutput } from "./output.js";

const id = z.uuid();
const coordinate = z.number().min(-1e9).max(1e9);
const position = { x: coordinate, y: coordinate };
const selector = (min: number, max: number) =>
  z
    .string()
    .max(512)
    .regex(
      new RegExp(
        `^[a-zA-Z0-9][a-zA-Z0-9_-]*(?:/[a-zA-Z0-9][a-zA-Z0-9_-]*){${min},${max}}$`,
      ),
    );
const anchor = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("page"),
    selector: selector(1, 1),
    ...position,
  }),
  z
    .strictObject({
      kind: z.literal("frame"),
      selector: selector(2, 3),
      ...position,
      width: z.number().positive().max(1e9),
      height: z.number().positive().max(1e9),
    })
    .refine(
      ({ x, y, width, height }) =>
        x >= 0 && x <= width && y >= 0 && y <= height,
      "The pin must be inside the frame.",
    ),
]);
const text = z.string().trim().min(1).max(commentTextLimit);
const status = z.enum(["open", "resolved"]);
const replySchema = z.strictObject({
  version: z.literal(1),
  id,
  author: z.enum(["user", "agent"]),
  text,
  createdAt: z.iso.datetime(),
});
const threadSchema = z.strictObject({
  version: z.literal(1),
  id,
  revision: id,
  anchor,
  text: z.union([text, z.literal("")]),
  replies: z.array(replySchema).optional(),
  status,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
const deletedThreadSchema = z.strictObject({
  version: z.literal(1),
  id,
  deleted: z.literal(true),
});
const storedThreadSchema = z.union([threadSchema, deletedThreadSchema]);
const conversationRevision = z.string().regex(/^[a-f0-9]{64}$/);
const commentTarget = { id, revision: id, conversationRevision, commentId: id };

export const threadRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("launch"),
    threads: z
      .array(
        z.strictObject({
          id,
          revision: id,
          conversationRevision,
          source: z.string().max(240).optional(),
          nearby: z.string().max(160).optional(),
        }),
      )
      .min(1)
      .max(agentThreadLimit),
  }),
  z.strictObject({ action: z.literal("create"), anchor, text }),
  z.strictObject({ action: z.literal("reply"), id, text }),
  z.strictObject({ action: z.literal("editComment"), ...commentTarget, text }),
  z.strictObject({ action: z.literal("deleteComment"), ...commentTarget }),
  z.strictObject({
    action: z.literal("deleteThread"),
    id,
    revision: id,
    conversationRevision,
  }),
  z.strictObject({ action: z.literal("setStatus"), id, revision: id, status }),
  z.strictObject({ action: z.literal("reattach"), id, revision: id, anchor }),
  z.strictObject({
    action: z.literal("update"),
    id,
    revision: id,
    text,
    status,
  }),
]);

function isMissing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

function threadPath(threadId: string) {
  return `${threadsDirectory}/${threadId}/thread.json`;
}

async function directoryExists(root: string, directory: string) {
  let path = root;
  for (const part of directory.split("/")) {
    path = join(path, part);
    const info = await lstat(path).catch((error) => {
      if (!isMissing(error)) throw error;
    });
    if (!info) return false;
    if (!info.isDirectory())
      throw new Error(`Unsafe annotation directory: ${directory}`);
  }
  return true;
}

async function readRecord<T extends { id: string }>(
  root: string,
  path: string,
  expectedId: string,
  schema: z.ZodType<T>,
  sizeLimit = Infinity,
) {
  const absolute = join(root, path);
  try {
    const info = await lstat(absolute);
    if (!info.isFile() || info.size > sizeLimit)
      throw new Error(`Invalid annotation file: ${path}`);
    const contents = await readFile(absolute, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(contents);
    } catch {
      throw new Error(`Invalid JSON in annotation file: ${path}`);
    }
    const record = schema.safeParse(parsed);
    if (!record.success || record.data.id !== expectedId)
      throw new Error(`Invalid annotation file: ${path}`);
    return record.data;
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

async function readThread(root: string, threadId: string) {
  if (await directoryExists(root, `${threadsDirectory}/${threadId}`)) {
    const current = await readRecord(
      root,
      threadPath(threadId),
      threadId,
      storedThreadSchema,
    );
    if (current) return "deleted" in current ? undefined : current;
  }
  if (await directoryExists(root, legacyCommentsDirectory)) {
    const previous = await readRecord(
      root,
      `${legacyCommentsDirectory}/${threadId}.json`,
      threadId,
      threadSchema,
    );
    if (previous) return previous;
  }
}

async function entries(root: string, directory: string) {
  if (!(await directoryExists(root, directory))) return [];
  return readdir(join(root, directory)).catch((error) => {
    if (!isMissing(error)) throw error;
    return [];
  });
}

function jsonIds(files: string[]) {
  return files
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -5))
    .filter((item) => id.safeParse(item).success);
}

function oldestFirst(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string },
) {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

async function withReplies(
  root: string,
  record: ThreadRecord & { replies?: ThreadReply[] },
): Promise<DesignThread> {
  const directory = `${threadsDirectory}/${record.id}/replies`;
  const storedReplies =
    record.replies ??
    (
      await Promise.all(
        jsonIds(await entries(root, directory)).map((replyId) =>
          readRecord(
            root,
            `${directory}/${replyId}.json`,
            replyId,
            replySchema,
            8192,
          ),
        ),
      )
    ).filter((reply) => reply !== undefined);
  const replies = [...storedReplies].sort(oldestFirst);
  const conversationRevision = createHash("sha256")
    .update(JSON.stringify(replies))
    .digest("hex");
  return { ...record, replies, conversationRevision };
}

export async function listThreads(root: string) {
  const current = (await entries(root, threadsDirectory)).filter(
    (item) => id.safeParse(item).success,
  );
  const legacy = jsonIds(await entries(root, legacyCommentsDirectory));
  const threads = await Promise.all(
    [...new Set([...current, ...legacy])].map(async (threadId) => {
      const thread = await readThread(root, threadId);
      if (thread) return withReplies(root, thread);
    }),
  );
  return threads.filter((thread) => thread !== undefined).sort(oldestFirst);
}

export class ThreadConflict extends Error {}

async function updateThread<T>(
  root: string,
  threadId: string,
  update: (
    current: ThreadRecord & { replies: ThreadReply[] },
    conversationRevision: string,
  ) => {
    record: ThreadRecord & { replies: ThreadReply[] };
    result: T;
    remove?: boolean;
  },
) {
  const path = await outputPath(root, threadPath(id.parse(threadId)), true);
  const lock = path + ".lock";
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (attempt === 40)
        throw new ThreadConflict(
          "This thread is being saved. Reload threads and try again.",
        );
      await delay(25);
    }
  }
  try {
    const stored = await readThread(root, threadId);
    if (!stored) throw new ThreadConflict("This thread was removed.");
    const { conversationRevision, ...current } = await withReplies(
      root,
      stored,
    );
    const { record, result, remove } = update(current, conversationRevision);
    // A marker also suppresses legacy records and replies for this ID.
    const data = remove
      ? Buffer.from(
          JSON.stringify({ version: 1, id: threadId, deleted: true }) + "\n",
        )
      : serialize(record);
    await writeOutput(path, data, true);
    return { result, thread: await withReplies(root, record) };
  } finally {
    await rmdir(lock);
  }
}

async function appendReply(
  root: string,
  threadId: string,
  body: string,
  author: ThreadReply["author"],
) {
  const message = text.parse(body);
  return updateThread(root, threadId, (current) => {
    const reply: ThreadReply = {
      version: 1,
      id: randomUUID(),
      author,
      text: message,
      createdAt: new Date().toISOString(),
    };
    return {
      record: {
        ...current,
        replies: [...current.replies, reply].sort(oldestFirst),
      },
      result: reply,
    };
  });
}

export async function replyToThread(
  root: string,
  threadId: string,
  body: string,
  author: ThreadReply["author"],
) {
  return (await appendReply(root, threadId, body, author)).result;
}

export async function saveThread(
  root: string,
  input: ThreadChange,
): Promise<DesignThread> {
  if (input.action === "create") {
    const now = new Date().toISOString();
    const thread: ThreadRecord & { replies: ThreadReply[] } = {
      version: 1,
      id: randomUUID(),
      revision: randomUUID(),
      anchor: input.anchor,
      text: input.text,
      status: "open",
      createdAt: now,
      updatedAt: now,
      replies: [],
    };
    const path = await outputPath(root, threadPath(thread.id));
    await writeOutput(path, serialize(thread), false);
    return withReplies(root, thread);
  }
  if (input.action === "reply")
    return (await appendReply(root, input.id, input.text, "user")).thread;

  return (
    await updateThread(root, input.id, (record, conversationRevision) => {
      if (record.revision !== input.revision)
        throw new ThreadConflict(
          "This thread changed. Reload threads before saving again.",
        );
      const updated = {
        ...record,
        revision: randomUUID(),
        updatedAt: new Date().toISOString(),
      };
      switch (input.action) {
        case "deleteThread":
          if (conversationRevision !== input.conversationRevision)
            throw new ThreadConflict(
              "This conversation changed. Reload threads before deleting it.",
            );
          return { record: updated, result: undefined, remove: true };
        case "reattach":
          updated.anchor = input.anchor;
          break;
        case "update":
          updated.text = input.text;
          updated.status = input.status;
          break;
        case "setStatus":
          updated.status = input.status;
          break;
        case "editComment":
        case "deleteComment": {
          const body = input.action === "editComment" ? input.text : "";
          if (input.commentId === record.id && record.text) {
            updated.text = body;
            break;
          }
          if (
            conversationRevision !== input.conversationRevision ||
            !record.replies.some(({ id }) => id === input.commentId)
          )
            throw new ThreadConflict(
              "This comment changed. Reload threads before saving again.",
            );
          updated.replies = record.replies.flatMap((reply) =>
            reply.id !== input.commentId
              ? [reply]
              : body
                ? [{ ...reply, text: body }]
                : [],
          );
          break;
        }
      }
      return { record: updated, result: undefined };
    })
  ).thread;
}

function serialize(record: ThreadRecord & { replies: ThreadReply[] }) {
  return Buffer.from(JSON.stringify(record, null, 2) + "\n");
}
