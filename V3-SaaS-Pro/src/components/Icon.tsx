import type { ReactNode } from 'react';

const paths = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
    </>
  ),
  history: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  income: <path d="M6 18 18 6M9 6h9v9" />,
  expense: <path d="M6 6l12 12M9 18h9V9" />,
  wallet: (
    <path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a1 1 0 0 1 1 1v2m0 4v2a1 1 0 0 1-1 1H6a3 3 0 0 1-3-3V7m14 6h4v4h-4a2 2 0 0 1 0-4Z" />
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="m15 15 4.5 4.5" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />,
  warning: (
    <path d="M10.3 4.7a2 2 0 0 1 3.4 0l7 12.3a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3zM12 9v4m0 4h.01" />
  ),
  restore: <path d="M3 12a9 9 0 1 1 3 6.7M3 5v7h7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M7 3v4m10-4v4M4 10h16" />
    </>
  ),
  flow: <path d="M4 19h16M7 16V9m5 7V5m5 11v-5" />,
  spend: <path d="M4 7h15M4 12h10m-10 5h6" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 32 32">
          <rect
            x="4"
            y="10"
            width="24"
            height="3.5"
            rx="1.5"
            transform="rotate(-18 16 11.75)"
            fill="#c7dcf5"
          />
          <rect
            x="4"
            y="21"
            width="24"
            height="3.5"
            rx="1.5"
            transform="rotate(-18 16 22.75)"
            fill="#7899c1"
          />
          <path d="m12 13 7 8.5" stroke="#c7dcf5" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      </span>
      <span>Kaudal</span>
    </div>
  );
}
