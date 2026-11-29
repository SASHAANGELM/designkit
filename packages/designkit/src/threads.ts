import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, rmdir } from "node:fs/promises";
import { join } from "node:path";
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
import { OutputExistsError, outputPath, writeOutput } from "./output.js";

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
  text,
  status,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const threadRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("launch"),
    threads: z
      .array(
        z.strictObject({
          id,
          revision: id,
          conversationRevision: z.string().regex(/^[a-f0-9]{64}$/),
          source: z.string().max(240).optional(),
          nearby: z.string().max(160).optional(),
        }),
      )
      .min(1)
      .max(agentThreadLimit),
  }),
  z.strictObject({ action: z.literal("create"), anchor, text }),
  z.strictObject({ action: z.literal("reply"), id, text }),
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
) {
  const absolute = join(root, path);
  try {
    const info = await lstat(absolute);
    if (!info.isFile() || info.size > 8192)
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
      threadSchema,
    );
    if (current) return { record: current, legacy: false };
  }
  if (await directoryExists(root, legacyCommentsDirectory)) {
    const previous = await readRecord(
      root,
      `${legacyCommentsDirectory}/${threadId}.json`,
      threadId,
      threadSchema,
    );
    if (previous) return { record: previous, legacy: true };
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
  record: ThreadRecord,
): Promise<DesignThread> {
  const directory = `${threadsDirectory}/${record.id}/replies`;
  const replies = (
    await Promise.all(
      jsonIds(await entries(root, directory)).map((replyId) =>
        readRecord(root, `${directory}/${replyId}.json`, replyId, replySchema),
      ),
    )
  )
    .filter((reply) => reply !== undefined)
    .sort(oldestFirst);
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
      if (thread) return withReplies(root, thread.record);
    }),
  );
  return threads.filter((thread) => thread !== undefined).sort(oldestFirst);
}

async function copyLegacyThread(root: string, record: ThreadRecord) {
  try {
    const path = await outputPath(root, threadPath(record.id));
    await writeOutput(path, serialize(record), false);
  } catch (error) {
    if (
      !(error instanceof OutputExistsError) &&
      (error as NodeJS.ErrnoException).code !== "EEXIST"
    )
      throw error;
  }
}

export class ThreadConflict extends Error {}

export async function replyToThread(
  root: string,
  threadId: string,
  body: string,
  author: ThreadReply["author"],
) {
  const key = id.parse(threadId);
  const message = text.parse(body);
  const thread = await readThread(root, key);
  if (!thread) throw new ThreadConflict("Thread was not found.");
  if (thread.legacy) await copyLegacyThread(root, thread.record);
  const reply: ThreadReply = {
    version: 1,
    id: randomUUID(),
    author,
    text: message,
    createdAt: new Date().toISOString(),
  };
  const path = await outputPath(
    root,
    `${threadsDirectory}/${key}/replies/${reply.id}.json`,
  );
  await writeOutput(path, serialize(reply), false);
  return reply;
}

export async function saveThread(
  root: string,
  input: ThreadChange,
): Promise<DesignThread> {
  const now = new Date().toISOString();
  if (input.action === "create") {
    const thread: ThreadRecord = {
      version: 1,
      id: randomUUID(),
      revision: randomUUID(),
      anchor: input.anchor,
      text: input.text,
      status: "open",
      createdAt: now,
      updatedAt: now,
    };
    const path = await outputPath(root, threadPath(thread.id));
    await writeOutput(path, serialize(thread), false);
    return withReplies(root, thread);
  }

  if (input.action === "reply") {
    await replyToThread(root, input.id, input.text, "user");
    const saved = await readThread(root, input.id);
    if (!saved) throw new ThreadConflict("This thread was removed.");
    return withReplies(root, saved.record);
  }

  const path = await outputPath(root, threadPath(input.id), true);
  const lock = path + ".lock";
  try {
    await mkdir(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new ThreadConflict(
        "This thread is being saved. Reload threads and try again.",
      );
    throw error;
  }
  try {
    const current = await readThread(root, input.id);
    if (!current) throw new ThreadConflict("This thread was removed.");
    if (current.record.revision !== input.revision)
      throw new ThreadConflict(
        "This thread changed. Reload threads before saving again.",
      );
    const thread: ThreadRecord = {
      ...current.record,
      ...(input.action === "reattach"
        ? { anchor: input.anchor }
        : { text: input.text, status: input.status }),
      revision: randomUUID(),
      updatedAt: now,
    };
    await writeOutput(path, serialize(thread), true);
    return withReplies(root, thread);
  } finally {
    await rmdir(lock);
  }
}

function serialize(record: ThreadRecord | ThreadReply) {
  return Buffer.from(JSON.stringify(record, null, 2) + "\n");
}
