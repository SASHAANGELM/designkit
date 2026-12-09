export type DesktopOperation =
  | { type: "reveal"; path: string }
  | { type: "editor"; path: string; line: number; column: number };

export type WorkerCommand =
  | { type: "drain" }
  | { type: "stop" }
  | { type: "operation-result"; id: string; error?: string };

export type WorkerEvent =
  | { type: "ready"; origin: string }
  | { type: "error"; message: string }
  | { type: "waiting"; message: string }
  | { type: "drained" }
  | { type: "operation"; id: string; operation: DesktopOperation };

export type ShellAction =
  "add" | "open" | "retry" | "restart" | "locate" | "remove";

export interface ShellState {
  repositories: { id: string; name: string; root: string; error?: string }[];
  activeId?: string;
  message: string;
  loading: boolean;
  error?: string;
}
