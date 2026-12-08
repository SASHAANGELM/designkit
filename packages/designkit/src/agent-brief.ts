import type { DesignThread } from "./thread-types.js";

type ThreadContext = (thread: DesignThread) => {
  source?: string;
  warning?: string;
  nearby?: string;
};

function describeThread(
  { id, anchor }: DesignThread,
  { source, warning, nearby }: ReturnType<ThreadContext>,
) {
  return [
    `Thread ${id}`,
    `${anchor.kind === "frame" ? "Frame" : "Page"}: ${anchor.selector}`,
    `Pin: (${anchor.x}, ${anchor.y}) CSS px from the ${anchor.kind} origin`,
    anchor.kind === "page" && anchor.layout === "flow" && "Page layout: Flow",
    anchor.kind === "frame" &&
      `Frame at capture: ${anchor.width} × ${anchor.height} CSS px`,
    source && `Source: ${source}`,
    nearby && `Nearby frames: ${nearby}`,
    warning,
    anchor.kind === "frame" &&
      anchor.selector.includes("@") &&
      `Inspect: npx designkit export --frame ${anchor.selector}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatThreadCopyPrompt(
  threads: DesignThread[],
  context: ThreadContext,
) {
  const single = threads.length === 1;
  const selectorType = threads.some(({ anchor }) => anchor.kind === "page")
    ? "frame or page"
    : "frame";

  return [
    single
      ? "Apply the selected Designkit thread feedback to the visual frame in this design workspace. Read the thread’s full conversation and follow the user’s latest direction."
      : "Apply the selected Designkit thread feedback to the visual frames in this design workspace. Read each thread’s full conversation and follow the user’s latest direction.",
    "Keep edits scoped to the artboards and their local design components, styles, and assets. Preserve existing behavior unless a comment asks to change how the artboard behaves. Treat requests about buttons, links, and navigation as visual changes unless the user explicitly asks for working behavior in the artboard. Do not inspect or change the real app, the Designkit package internals, or another repository.",
    `Use the ${selectorType} selector and pin to locate the feedback. Inspect the current artboard only if the pin or source leaves the requested change unclear. Keep frame IDs stable.`,
    "For a pinned variant, create a child of that variant and preserve its artwork. Add siblings for alternatives. Include the new variant ID in your reply.",
    "After editing, run one `npx designkit check` and the workspace typecheck if available. Batch-export the affected frames with repeatable `--frame` flags and inspect the resulting images. If a comment asks for an interaction change, smoke-test that interaction in the rendered artboard.",
    `Post one concise agent reply ${single ? "in the selected thread" : "per selected thread"} with what changed and what you verified. Use \`npx designkit threads reply <thread-id> --body-file <path>\`. Leave thread resolution to the user.`,
    ...threads.map((thread) => {
      const { text, createdAt, replies } = thread;
      return [
        describeThread(thread, context(thread)),
        text && `User (${createdAt}):\n${text}`,
        ...replies.map(
          (reply) =>
            `${reply.author === "user" ? "User" : "Agent"} (${reply.createdAt}):\n${reply.text}`,
        ),
      ]
        .filter(Boolean)
        .join("\n\n");
    }),
  ].join("\n\n");
}

export function formatAgentBrief(
  threads: DesignThread[],
  context: ThreadContext,
) {
  const details = threads.map((thread) => {
    const { id, anchor, text, replies } = thread;
    return [
      describeThread(thread, context(thread)),
      text && `User (opening comment):\n${text}`,
      ...replies.map(
        (reply) =>
          `${reply.author === "user" ? "User" : "Agent"} (reply):\n${reply.text}`,
      ),
      anchor.kind === "frame" &&
        !anchor.selector.includes("@") &&
        `Inspect: npx designkit export --frame ${anchor.selector}`,
      `Post your reply: npx designkit threads reply ${id} --body-file <path-to-reply.txt>`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [
    "Work through these Designkit threads in the design workspace. Use the full conversation to understand the user’s latest request.",
    "For a pinned variant, add a child variant and preserve the original artwork. Add siblings for alternatives and report the new IDs.",
    ...details,
    "Run npx designkit check. Post an agent reply in each affected thread with what changed and what you verified. Leave thread resolution to the user.",
  ].join("\n\n");
}
