import { mkdir, mkdtemp, rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { startStudio } from "../packages/designkit/dist/studio-server.js";
import { listThreads, saveThread } from "../packages/designkit/dist/threads.js";

test("a draining Studio waits for a locked thread save and rejects new writes", async () => {
  const example = fileURLToPath(new URL("../examples/basic", import.meta.url));
  const project = await mkdtemp(join(example, ".desktop-drain-"));
  let close: (() => Promise<void>) | undefined;
  try {
    const anchor = {
      kind: "page",
      selector: "workspace/main",
      x: 1,
      y: 1,
    } as const;
    const thread = await saveThread(project, {
      action: "create",
      anchor,
      text: "Opening comment",
    });
    const lock = join(
      project,
      ".designkit",
      "threads",
      thread.id + ".json.lock",
    );
    await mkdir(lock);
    const studio = await startStudio(project, 0);
    close = () => studio.server.close();
    const html = await (await fetch(studio.origin)).text();
    const token = html.match(/name="designkit-token" content="([^"]+)"/)?.[1];
    expect(token).toBeTruthy();
    const send = (body: unknown) =>
      fetch(studio.origin + "/api/threads", {
        method: "POST",
        headers: {
          Origin: studio.origin,
          "Content-Type": "application/json",
          "x-designkit-token": token!,
        },
        body: JSON.stringify(body),
      });
    const accepted = send({
      action: "reply",
      id: thread.id,
      text: "Accepted before switch",
    });
    // The lock holds the accepted request inside saveThread while shutdown starts.
    await wait(100);
    const messages: string[] = [];
    const drained = studio.drain((message) => messages.push(message));
    expect(messages).toEqual([
      "Waiting for Studio to finish saving or exporting…",
    ]);
    expect(
      (
        await send({
          action: "reply",
          id: thread.id,
          text: "Rejected during switch",
        })
      ).status,
    ).toBe(503);
    await rmdir(lock);
    expect((await accepted).status).toBe(201);
    await drained;
    expect(
      (await listThreads(project))[0].replies.map(({ text }) => text),
    ).toEqual(["Accepted before switch"]);
  } finally {
    await close?.();
    await rm(project, { recursive: true, force: true });
  }
});
