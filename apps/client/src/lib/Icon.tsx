const PATHS = {
  menu: "M4 6h16M4 12h16M4 18h16",
  pin: "M12 17v5M9 3h6l-1 7 4 3H6l4-3z",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  back: "M15 6l-6 6 6 6",
  plus: "M12 5v14M5 12h14",
  bell: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4",
};

/** Small stroke icon; decorative, so the surrounding button carries the label. */
export function Icon({ name, className = "size-3.5" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
