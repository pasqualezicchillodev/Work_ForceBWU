import { ReactNode, SVGProps } from "react";

export type IconName =
  | "plans"
  | "teams"
  | "operators"
  | "absences"
  | "coverage"
  | "settings"
  | "search"
  | "download"
  | "refresh"
  | "plus"
  | "trash"
  | "upload"
  | "chat"
  | "close"
  | "send"
  | "warning"
  | "popout"
  | "dock"
  | "chevron"
  | "sun"
  | "moon";

const paths: Record<IconName, ReactNode> = {
  plans: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </>
  ),
  teams: (
    <>
      <circle cx="6" cy="5.5" r="2.3" />
      <path d="M1.8 13.2c0-2.2 1.9-3.6 4.2-3.6s4.2 1.4 4.2 3.6" />
      <path d="M10.8 3.6a2.3 2.3 0 0 1 0 4.4M11.6 9.9c1.6.4 2.6 1.6 2.6 3.3" />
    </>
  ),
  operators: (
    <>
      <circle cx="8" cy="5.2" r="2.6" />
      <path d="M3 13.4c0-2.4 2.2-3.9 5-3.9s5 1.5 5 3.9" />
    </>
  ),
  absences: (
    <>
      <rect x="2" y="3.2" width="12" height="10.8" rx="1.6" />
      <path d="M2 6.6h12M5.4 1.9v2.4M10.6 1.9v2.4" />
    </>
  ),
  coverage: <path d="M8 1.8 13.4 3.5v4.2c0 3.2-2.3 5.5-5.4 6.5-3.1-1-5.4-3.3-5.4-6.5V3.5z" />,
  settings: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M12.5 3.5l-1.3 1.3M4.8 11.2l-1.3 1.3" />
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4.6" />
      <path d="M10.4 10.4 14 14" />
    </>
  ),
  download: <path d="M8 2v8M4.8 6.8 8 10l3.2-3.2M2.6 13.4h10.8" />,
  refresh: (
    <>
      <path d="M13.6 7.2a5.6 5.6 0 1 0-1.7 4.3" />
      <path d="M13.9 3.6v3.6h-3.6" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  trash: <path d="M3.2 5h9.6M6.4 5V3.4h3.2V5M4.6 5l.5 8h5.8l.5-8" />,
  upload: <path d="M8 10.6V2M4.8 5.8 8 2.6l3.2 3.2M2.6 13.4h10.8" />,
  chat: (
    <path d="M13.6 8.4c0 3-2.5 5.2-5.6 5.2-.9 0-1.8-.2-2.6-.5L2.4 14l1-2.8A5 5 0 0 1 2.4 8.4C2.4 5.4 5 3.2 8 3.2s5.6 2.2 5.6 5.2z" />
  ),
  close: <path d="M18 6 6 18M6 6l12 12" />,
  send: <path d="M3 8h9M8.4 4.4 12 8l-3.6 3.6" />,
  popout: <path d="M9.6 2.4h4v4M13.6 2.4 8 8M11.6 9.6v4h-9.2V4.4h4" />,
  dock: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M10 3v10" />
    </>
  ),
  chevron: <path d="M6 3.5 10.5 8 6 12.5" />,
  sun: (
    <>
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.4v1.4M8 13.2v1.4M1.4 8h1.4M13.2 8h1.4M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1" />
    </>
  ),
  moon: <path d="M13.4 9.6A5.6 5.6 0 0 1 6.4 2.6a5.6 5.6 0 1 0 7 7z" />,
  warning: (
    <>
      <path d="M8 2.6 14.4 13.4H1.6z" />
      <path d="M8 6.4v3M8 11.4v.1" />
    </>
  ),
};

export type IconProps = SVGProps<SVGSVGElement> & {
  name: IconName;
  size?: number;
};

export function Icon({ name, size = 16, className = "", ...props }: IconProps) {
  const viewBox = name === "close" ? "0 0 24 24" : "0 0 16 16";
  return (
    <svg
      viewBox={viewBox}
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
