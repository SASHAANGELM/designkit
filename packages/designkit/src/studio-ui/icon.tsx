import type { ReactNode } from "react";

type IconName =
  | "frameGroup"
  | "frame"
  | "project"
  | "page"
  | "chevron"
  | "minus"
  | "plus"
  | "fit"
  | "export"
  | "copy"
  | "warning"
  | "comment"
  | "addComment"
  | "close"
  | "more"
  | "select"
  | "openFrame"
  | "editor"
  | "search"
  | "history"
  | "flow"
  | "grid"
  | "leadsFrom"
  | "leadsTo"
  | "sibling"
  | "play"
  | "pause";

const icons: Record<IconName, ReactNode> = {
  play: <path d="M6 4v12l10-6z" fill="currentColor" />,
  pause: <path d="M7 4v12M13 4v12" strokeWidth="2.5" />,
  flow: <path d="M2 8h4v4H2zM14 3h4v4h-4zM14 13h4v4h-4zM6 10h4m4-5h-4v10h4" />,
  grid: <path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z" />,
  leadsTo: <path d="M3 10h14m-5-4 5 4-5 4" />,
  leadsFrom: <path d="M17 10H3m5-4-5 4 5 4" />,
  sibling: <path d="M2 10h3m3.5 0h3m3.5 0h3" />,
  search: (
    <>
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4 4" />
    </>
  ),
  history: <path d="M3 10a7 7 0 1 0 2-5L3 7m0-4v4h4m3-1v4l3 2" />,
  frameGroup: (
    <rect x="3" y="4" width="14" height="12" rx="2" strokeDasharray="2 2" />
  ),
  frame: (
    <>
      <path d="M6 3 4 17M12 3l-2 14M3 8h13M2 12h13" />
    </>
  ),
  project: <path d="M2 6h6l2 2h8v8H2z" />,
  page: (
    <>
      <path d="M6 5V3h9v11h-2" />
      <rect x="3" y="6" width="9" height="11" rx="1" />
    </>
  ),
  chevron: <path d="m5 8 5 5 5-5" />,
  minus: <path d="M4 10h12" />,
  plus: <path d="M4 10h12m-6-6v12" />,
  fit: <path d="M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4" />,
  export: <path d="M10 3v10M6 9l4 4 4-4M4 14v3h12v-3" />,
  copy: (
    <>
      <rect x="7" y="6" width="10" height="11" rx="2" />
      <path d="M13 3H5a2 2 0 0 0-2 2v8" />
    </>
  ),
  comment: (
    <path d="M5 3h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8l-5 3V5a2 2 0 0 1 2-2Z" />
  ),
  addComment: (
    <>
      <path d="M9 3H5a2 2 0 0 0-2 2v12l5-3h7a2 2 0 0 0 2-2v-2" />
      <path d="M14 2v6m-3-3h6" />
    </>
  ),
  close: <path d="m5 5 10 10M15 5 5 15" />,
  more: <path d="M4 10h.01m6 0h.01m6 0h.01" strokeWidth="2.5" />,
  openFrame: (
    <>
      <path d="M9 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-4" />
      <path d="M12 4h4v4m0-4-6 6" />
    </>
  ),
  editor: <path d="m7 6-4 4 4 4m6-8 4 4-4 4m-2-10-2 12" />,
  select: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="3" />
      <path d="m6.5 10 2.5 2.5 4.5-5" />
    </>
  ),
  warning: (
    <path d="M10 5v5m0 3v1M9 2 2 15a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2L11 2a1 1 0 0 0-2 0Z" />
  ),
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}
