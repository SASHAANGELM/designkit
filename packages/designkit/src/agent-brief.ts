import type { DesignThread } from "./thread-types.js";

export function formatAgentBrief(
  threads: DesignThread[],
  context: (thread: DesignThread) => {
    source?: string;
    warning?: string;
    nearby?: string;
  },
) {
  const details = threads.map((thread) => {
    const { id, anchor, text, replies } = thread;
    const { source, warning, nearby } = context(thread);
    return [
      `Thread ${id}`,
      `${anchor.kind === "frame" ? "Frame" : "Page"}: ${anchor.selector}`,
      `Pin: (${anchor.x}, ${anchor.y}) CSS px from the ${anchor.kind} origin`,
      anchor.kind === "frame" &&
        `Frame at capture: ${anchor.width} × ${anchor.height} CSS px`,
      source && `Source: ${source}`,
      nearby && `Nearby frames: ${nearby}`,
      warning,
      text && `User (opening comment):\n${text}`,
      ...replies.map(
        (reply) =>
          `${reply.author === "user" ? "User" : "Agent"} (reply):\n${reply.text}`,
      ),
      anchor.kind === "frame" &&
        `Inspect: npx designkit export --frame ${anchor.selector}`,
      `Post your reply: npx designkit threads reply ${id} --body-file <path-to-reply.txt>`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [
    "Work through these Designkit threads in the design workspace. Use the full conversation to understand the user’s latest request.",
    ...details,
    "Run npx designkit check. Post an agent reply in each affected thread with what changed and what you verified. Leave thread resolution to the user.",
  ].join("\n\n");
}
