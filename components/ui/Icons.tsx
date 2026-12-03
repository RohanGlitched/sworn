// One SVG sprite for the whole site, rendered once in the layout; <I name="…"/> references it.
export type IconName =
  | "mark" | "search" | "chev" | "caret" | "list" | "bell" | "eye" | "log" | "seal" | "filter" | "display" | "link" | "up" | "down"
  | "flame" | "cube" | "gecko" | "doc" | "spark" | "shield" | "gavel" | "clock" | "arrow" | "sun" | "moon" | "copy" | "check"
  | "ext" | "x" | "play" | "book" | "code" | "users" | "coins" | "lock" | "chart" | "inbox" | "hash" | "layers";

export function I({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className={className}>
      <use href={`#i-${name}`} />
    </svg>
  );
}

export function Mark({ className = "mark" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <use href="#i-mark" />
    </svg>
  );
}

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function IconSprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <symbol id="i-mark" viewBox="0 0 20 20">
        <path fill="currentColor" d="M10 1.5 17.4 5.75v8.5L10 18.5 2.6 14.25v-8.5L10 1.5Zm0 2.31L4.6 6.9v6.2L10 16.19l5.4-3.1V6.9L10 3.81Z" />
        <path fill="currentColor" d="m8.9 12.6-2.6-2.6 1.15-1.15 1.45 1.45 3.65-3.65 1.15 1.15-4.8 4.8Z" />
      </symbol>
      <symbol id="i-search" viewBox="0 0 16 16">
        <circle cx="7" cy="7" r="4.25" {...S} strokeWidth={1.5} />
        <path d="m10.2 10.2 3.3 3.3" {...S} strokeWidth={1.5} />
      </symbol>
      <symbol id="i-chev" viewBox="0 0 16 16">
        <path d="m5 6.5 3 3 3-3" {...S} strokeWidth={1.5} />
      </symbol>
      <symbol id="i-caret" viewBox="0 0 16 16">
        <path d="M5 6.5h6L8 10Z" fill="currentColor" />
      </symbol>
      <symbol id="i-list" viewBox="0 0 16 16">
        <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" {...S} />
        <path d="M5.5 6h5M5.5 8h5M5.5 10h3" {...S} />
      </symbol>
      <symbol id="i-bell" viewBox="0 0 16 16">
        <path d="M4 11V7.2a4 4 0 0 1 8 0V11l1 1.2H3L4 11Z" {...S} />
        <path d="M6.6 13.6a1.5 1.5 0 0 0 2.8 0" {...S} />
      </symbol>
      <symbol id="i-eye" viewBox="0 0 16 16">
        <path d="M1.8 8S4.2 3.8 8 3.8 14.2 8 14.2 8 11.8 12.2 8 12.2 1.8 8 1.8 8Z" {...S} />
        <circle cx="8" cy="8" r="1.9" fill="currentColor" />
      </symbol>
      <symbol id="i-log" viewBox="0 0 16 16">
        <rect x="2" y="3" width="12" height="10" rx="2.2" {...S} />
        <path d="m4.8 6.4 1.8 1.6-1.8 1.6M8.4 10h2.8" {...S} />
      </symbol>
      <symbol id="i-seal" viewBox="0 0 16 16">
        <path d="M8 1.8 13.3 4.9v6.2L8 14.2 2.7 11.1V4.9L8 1.8Z" {...S} />
        <path d="M8 5.4v5.2M5.6 6.8 8 5.4l2.4 1.4" {...S} />
      </symbol>
      <symbol id="i-filter" viewBox="0 0 16 16">
        <path d="M2.5 4h11M4.5 8h7M6.5 12h3" {...S} />
      </symbol>
      <symbol id="i-display" viewBox="0 0 16 16">
        <path d="M3 5h4M10 5h3M3 11h1.5M7.5 11H13" {...S} />
        <circle cx="8.5" cy="5" r="1.5" {...S} />
        <circle cx="6" cy="11" r="1.5" {...S} />
      </symbol>
      <symbol id="i-link" viewBox="0 0 16 16">
        <path d="M6.8 9.2 9.2 6.8M7.4 4.6l1-1a2.6 2.6 0 0 1 3.7 3.7l-1 1M8.6 11.4l-1 1a2.6 2.6 0 0 1-3.7-3.7l1-1" {...S} />
      </symbol>
      <symbol id="i-up" viewBox="0 0 16 16">
        <path d="m4.5 9.5 3.5-3.5 3.5 3.5" {...S} strokeWidth={1.5} />
      </symbol>
      <symbol id="i-down" viewBox="0 0 16 16">
        <path d="m4.5 6.5 3.5 3.5 3.5-3.5" {...S} strokeWidth={1.5} />
      </symbol>
      <symbol id="i-flame" viewBox="0 0 16 16">
        <path d="M8 14c2.6 0 4.3-1.7 4.3-4.1 0-2.6-2-3.9-2.6-6.4-.9 1-1.4 2-1.4 3.2C7.4 5.6 6.4 4.6 6.2 2.5 4.6 3.8 3.7 6 3.7 9.9 3.7 12.3 5.4 14 8 14Z" {...S} />
      </symbol>
      <symbol id="i-cube" viewBox="0 0 16 16">
        <path d="M8 2 13.2 5v6L8 14 2.8 11V5L8 2Zm0 6v6M8 8l5.2-3M8 8 2.8 5" {...S} strokeWidth={1.3} />
      </symbol>
      <symbol id="i-gecko" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.8" {...S} />
        <circle cx="9.6" cy="6.6" r="1.3" fill="currentColor" />
      </symbol>
      <symbol id="i-doc" viewBox="0 0 16 16">
        <path d="M4 2.5h5.2L12 5.3v8.2H4Z" {...S} />
        <path d="M6 8.5h4M6 10.8h3" {...S} />
      </symbol>
      <symbol id="i-spark" viewBox="0 0 16 16">
        <path d="M8 2.2 9.3 6.7 13.8 8 9.3 9.3 8 13.8 6.7 9.3 2.2 8l4.5-1.3L8 2.2Z" {...S} strokeWidth={1.3} />
      </symbol>
      <symbol id="i-shield" viewBox="0 0 16 16">
        <path d="M8 2 13 3.8v4c0 3-2.1 5.2-5 6.2-2.9-1-5-3.2-5-6.2v-4L8 2Z" {...S} />
      </symbol>
      <symbol id="i-gavel" viewBox="0 0 16 16">
        <path d="M3 13.5h7M9.2 2.8l4 4M6.4 5.6l4 4M7.8 4.2l4 4-1.4 1.4-4-4ZM8 8.6 3.6 13" {...S} />
      </symbol>
      <symbol id="i-clock" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.8" {...S} />
        <path d="M8 5v3.2l2 1.3" {...S} />
      </symbol>
      <symbol id="i-arrow" viewBox="0 0 16 16">
        <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" {...S} strokeWidth={1.5} />
      </symbol>
      <symbol id="i-sun" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="2.8" {...S} />
        <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1" {...S} />
      </symbol>
      <symbol id="i-moon" viewBox="0 0 16 16">
        <path d="M13 9.6A5.4 5.4 0 0 1 6.4 3 5.4 5.4 0 1 0 13 9.6Z" {...S} />
      </symbol>
      <symbol id="i-copy" viewBox="0 0 16 16">
        <rect x="5.5" y="5.5" width="8" height="8" rx="2" {...S} />
        <path d="M10.5 3.6V3.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3.5V9A1.5 1.5 0 0 0 4 10.5h.1" {...S} />
      </symbol>
      <symbol id="i-check" viewBox="0 0 16 16">
        <path d="m3.5 8.4 2.9 2.9 6.1-6.6" {...S} strokeWidth={1.6} />
      </symbol>
      <symbol id="i-ext" viewBox="0 0 16 16">
        <path d="M6.5 3.5h-3v9h9v-3M9 3h4v4M13 3 7.5 8.5" {...S} />
      </symbol>
      <symbol id="i-x" viewBox="0 0 16 16">
        <path d="m4 4 8 8M12 4l-8 8" {...S} strokeWidth={1.5} />
      </symbol>
      <symbol id="i-play" viewBox="0 0 16 16">
        <path d="M5 3.6v8.8L12.2 8 5 3.6Z" {...S} />
      </symbol>
      <symbol id="i-book" viewBox="0 0 16 16">
        <path d="M3 3.2c1.8-.6 3.6-.5 5 .6 1.4-1.1 3.2-1.2 5-.6v9.4c-1.8-.6-3.6-.5-5 .6-1.4-1.1-3.2-1.2-5-.6V3.2ZM8 3.8v9.4" {...S} />
      </symbol>
      <symbol id="i-code" viewBox="0 0 16 16">
        <path d="m5.5 4.5-3.2 3.5 3.2 3.5M10.5 4.5l3.2 3.5-3.2 3.5" {...S} />
      </symbol>
      <symbol id="i-users" viewBox="0 0 16 16">
        <circle cx="6" cy="5.6" r="2.3" {...S} />
        <path d="M2 13c.4-2.3 2-3.6 4-3.6s3.6 1.3 4 3.6M10.6 3.6a2.2 2.2 0 0 1 0 4.2M12 9.6c1.1.5 1.8 1.6 2 3.4" {...S} />
      </symbol>
      <symbol id="i-coins" viewBox="0 0 16 16">
        <ellipse cx="6.5" cy="5" rx="3.8" ry="1.9" {...S} />
        <path d="M2.7 5v3c0 1 1.7 1.9 3.8 1.9M2.7 8v3c0 1 1.7 1.9 3.8 1.9" {...S} />
        <ellipse cx="10.5" cy="9.2" rx="3" ry="1.5" {...S} />
        <path d="M7.5 9.2v2.4c0 .8 1.3 1.5 3 1.5s3-.7 3-1.5V9.2" {...S} />
      </symbol>
      <symbol id="i-lock" viewBox="0 0 16 16">
        <rect x="3.2" y="7" width="9.6" height="6.6" rx="2" {...S} />
        <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" {...S} />
      </symbol>
      <symbol id="i-chart" viewBox="0 0 16 16">
        <path d="M2.5 13.5h11M4.5 11V8M7.5 11V5M10.5 11V7.5M13 11V3.5" {...S} />
      </symbol>
      <symbol id="i-inbox" viewBox="0 0 16 16">
        <path d="M2.5 9.2 4.3 3.5h7.4l1.8 5.7v3.3h-11V9.2Zm0 0h3.2l.8 1.6h3l.8-1.6h3.2" {...S} />
      </symbol>
      <symbol id="i-hash" viewBox="0 0 16 16">
        <path d="M6.2 2.5 5 13.5M11 2.5 9.8 13.5M2.8 6h11M2.2 10h11" {...S} />
      </symbol>
      <symbol id="i-layers" viewBox="0 0 16 16">
        <path d="M8 2.5 14 5.6 8 8.7 2 5.6 8 2.5ZM2 8.3l6 3.1 6-3.1M2 10.9 8 14l6-3.1" {...S} />
      </symbol>
    </svg>
  );
}
