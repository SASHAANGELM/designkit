import type { ExportPreset } from "./definitions.js";

export interface FrameInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  exports?: ExportPreset[];
}

export interface NestedInfo extends FrameInfo {
  x: number;
  y: number;
  exportError?: string;
}

export interface RootInfo extends FrameInfo {
  x?: number;
  y?: number;
  nested?: NestedInfo[];
}

export interface PageInfo {
  id: string;
  name: string;
  source: string;
  frames: RootInfo[];
}

export interface Diagnostic {
  code: string;
  message: string;
  source?: string;
  selector?: string;
}

export interface RegistryReport {
  pages: PageInfo[];
  errors: Diagnostic[];
}

export interface RenderState {
  status: "loading" | "ready" | "error";
  error?: string;
  registry?: RegistryReport;
  nested?: NestedInfo[];
}

declare global {
  interface Window {
    designkitRender?: RenderState;
  }
}
