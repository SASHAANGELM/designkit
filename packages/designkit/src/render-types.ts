import type {
  ExportPreset,
  FrameGroup,
  FrameRelationship,
} from "./definitions.js";
import type { TimelineInfo } from "./timeline.js";

export interface FrameSource {
  file: string;
  line: number;
  column: number;
}

export interface FrameInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  exports?: ExportPreset[];
  declaration?: FrameSource;
}

export interface NestedInfo extends FrameInfo {
  x: number;
  y: number;
  exportError?: string;
}

export interface VariantInfo {
  id: string;
  name: string;
  parent?: string;
  declaration?: FrameSource;
}

export interface RootInfo extends FrameInfo {
  x?: number;
  y?: number;
  nested?: NestedInfo[];
  activeVariant?: string;
  variants?: VariantInfo[];
  timeline?: TimelineInfo;
}

export interface PageInfo {
  projectId: string;
  id: string;
  name: string;
  source: string;
  declaration?: FrameSource;
  groups?: FrameGroup[];
  relationships?: FrameRelationship[];
  frames: RootInfo[];
}

export interface ProjectInfo {
  id: string;
  name: string;
  pages: PageInfo[];
}

export interface Diagnostic {
  code: string;
  message: string;
  source?: string;
  declaration?: FrameSource;
  selector?: string;
}

export interface RegistryReport {
  projects: ProjectInfo[];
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
