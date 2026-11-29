export const threadsDirectory = ".designkit/threads";
export const legacyCommentsDirectory = ".designkit/comments";
export const annotationDirectories = [
  threadsDirectory,
  legacyCommentsDirectory,
];
export const commentTextLimit = 1000;
export const agentThreadLimit = 25;

export type AgentThreadSelection = {
  id: string;
  revision: string;
  conversationRevision: string;
  source?: string;
  nearby?: string;
};

export type AgentLauncherStatus = {
  name?: string;
  running: boolean;
  error?: string;
};

export type ThreadAnchor =
  | { kind: "page"; selector: string; x: number; y: number }
  | {
      kind: "frame";
      selector: string;
      x: number;
      y: number;
      width: number;
      height: number;
    };

export type ThreadRecord = {
  version: 1;
  id: string;
  revision: string;
  anchor: ThreadAnchor;
  text: string;
  status: "open" | "resolved";
  createdAt: string;
  updatedAt: string;
};

export type ThreadReply = {
  version: 1;
  id: string;
  author: "user" | "agent";
  text: string;
  createdAt: string;
};

export type DesignThread = ThreadRecord & {
  replies: ThreadReply[];
  conversationRevision: string;
};

export type ThreadChange =
  | { action: "create"; anchor: ThreadAnchor; text: string }
  | { action: "reply"; id: string; text: string }
  | ({
      id: string;
      revision: string;
      conversationRevision: string;
      commentId: string;
    } & ({ action: "editComment"; text: string } | { action: "deleteComment" }))
  | {
      action: "setStatus";
      id: string;
      revision: string;
      status: ThreadRecord["status"];
    }
  | {
      action: "deleteThread";
      id: string;
      revision: string;
      conversationRevision: string;
    }
  | { action: "reattach"; id: string; revision: string; anchor: ThreadAnchor }
  | {
      action: "update";
      id: string;
      revision: string;
      text: string;
      status: ThreadRecord["status"];
    };

export type ThreadRequest =
  | ThreadChange
  | { action: "list" }
  | { action: "launch"; threads: AgentThreadSelection[] };
