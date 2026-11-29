import type { ReactNode } from "react";

type IconName =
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
  | "eye"
  | "eyeOff";

const icons: Record<IconName, ReactNode> = {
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
  eye: (
    <>
      <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" />
      <circle cx="10" cy="10" r="2" />
    </>
  ),
  eyeOff: (
    <>
      <path d="m3 3 14 14M7 5.6c1-.4 2-.6 3-.6 5 0 8 5 8 5s-.7 1.2-2.1 2.4M4.1 7.6C2.7 8.8 2 10 2 10s3 5 8 5c1 0 2-.2 3-.6" />
      <path d="M8.6 8.6a2 2 0 0 0 2.8 2.8" />
    </>
  ),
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
