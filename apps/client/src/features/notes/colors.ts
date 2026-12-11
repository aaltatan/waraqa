/** Preset note colors. A note stores the name (so dark mode can swap in DARK_PALETTE) or a custom "#rrggbb". */
export const PALETTE = {
  yellow: "#fff3a3",
  green: "#ccf2c2",
  blue: "#cbe4ff",
  pink: "#ffd3e4",
  purple: "#e3d4ff",
  orange: "#ffd9a6",
  gray: "#e2e2e2",
  white: "#ffffff",
} as const;

export type PaletteName = keyof typeof PALETTE;

/** The same colors for dark mode: deep enough for light text. Custom colors stay as chosen. */
const DARK_PALETTE: Record<PaletteName, string> = {
  yellow: "#4f4720",
  green: "#2b472a",
  blue: "#253a52",
  pink: "#522b3c",
  purple: "#3d3157",
  orange: "#573b1f",
  gray: "#3a3a3c",
  white: "#2c2c2e",
};

export const PALETTE_NAMES = Object.keys(PALETTE) as PaletteName[];

/**
 * More colors under the presets in the color panel (Toolbar): a stronger row and a deep row for
 * light text. Saved as plain "#rrggbb" like a custom color, so older app versions show them too.
 * shortcut: no dark-mode variants (custom colors keep theirs as chosen); add some if they look harsh.
 */
export const EXTRA_COLORS = [
  "#ffd54f",
  "#aed581",
  "#4dd0e1",
  "#64b5f6",
  "#f06292",
  "#ba68c8",
  "#ff8a65",
  "#a1887f",
  "#c62828",
  "#2e7d32",
  "#00695c",
  "#1565c0",
  "#283593",
  "#6a1b9a",
  "#4e342e",
  "#37474f",
];

export function isPaletteName(color: string): color is PaletteName {
  return Object.hasOwn(PALETTE, color);
}

/** Other sets of the same colors (Settings → Palette). Dark mode keeps DARK_PALETTE whichever is chosen. */
const PALETTE_SETS: Record<PaletteSet, Record<PaletteName, string>> = {
  standard: PALETTE,
  pastel: {
    yellow: "#fff8cc",
    green: "#e3f7dc",
    blue: "#e1effe",
    pink: "#ffe6ef",
    purple: "#efe7ff",
    orange: "#ffe9cc",
    gray: "#eeeeee",
    white: "#ffffff",
  },
  bright: {
    yellow: "#ffe066",
    green: "#9be38a",
    blue: "#94c9ff",
    pink: "#ff9ec4",
    purple: "#c4a6ff",
    orange: "#ffb35c",
    gray: "#c8c8c8",
    white: "#ffffff",
  },
};

export const PALETTE_SET_NAMES = ["standard", "pastel", "bright"] as const;

export type PaletteSet = (typeof PALETTE_SET_NAMES)[number];

export function colorHex(color: string, dark = false, palette: PaletteSet = "standard"): string {
  return isPaletteName(color) ? (dark ? DARK_PALETTE : PALETTE_SETS[palette])[color] : color;
}

const DARK = "#1f1f1f";

const LIGHT = "#ffffff";

/** Dark or light text, whichever has more contrast (WCAG relative luminance) on `background`. */
export function readableTextColor(background: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(background);

  if (!match) {
    return DARK;
  }

  const n = parseInt(match[1], 16);

  const channel = (shift: number) => {
    const c = ((n >> shift) & 0xff) / 255;

    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };

  const l = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);

  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? DARK : LIGHT;
}

// The last two are bundled with the app (index.css), so they also work on Android.
export const FONTS = [
  "Segoe UI",
  "Tahoma",
  "Arial",
  "Times New Roman",
  "Courier New",
  "Segoe Print",
  "Comic Sans MS",
  "JetBrains Mono",
  "MesloLGM Nerd Font",
];

export const FONT_SIZES = [11, 12, 13, 14, 16, 18, 20, 24, 28];

/** Patterns behind a note's text; a note stores the name, or null for plain paper. */
export const PAPERS = ["dots", "lines", "grid"] as const;

export type Paper = (typeof PAPERS)[number];

/**
 * CSS for a paper pattern, drawn in a faint shade of the text color. Sizes are in em, so lines
 * follow the note's font size; "local" makes the pattern scroll with the text.
 */
export function paperStyle(paper: Paper | null, textColor: string) {
  if (!paper) {
    return {};
  }

  const ink = `color-mix(in srgb, ${textColor} 18%, transparent)`;

  const line = (to: string) => `linear-gradient(to ${to}, transparent calc(100% - 1px), ${ink} calc(100% - 1px))`;

  const patterns = {
    dots: { backgroundImage: `radial-gradient(circle, ${ink} 1px, transparent 1.5px)`, backgroundSize: "1.2em 1.2em" },
    lines: { backgroundImage: line("bottom"), backgroundSize: "100% 1.5em" },
    grid: { backgroundImage: `${line("bottom")}, ${line("right")}`, backgroundSize: "1.2em 1.2em" },
  };

  return { ...patterns[paper], backgroundAttachment: "local" };
}
