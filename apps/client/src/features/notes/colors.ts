/** Preset note colors. A note stores the name (so dark mode can map it later) or a custom "#rrggbb". */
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

export const PALETTE_NAMES = Object.keys(PALETTE) as PaletteName[];

export function isPaletteName(color: string): color is PaletteName {
  return Object.hasOwn(PALETTE, color);
}

export function colorHex(color: string): string {
  return isPaletteName(color) ? PALETTE[color] : color;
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

export const FONTS = ["Segoe UI", "Tahoma", "Arial", "Times New Roman", "Courier New", "Segoe Print", "Comic Sans MS"];

export const FONT_SIZES = [11, 12, 13, 14, 16, 18, 20, 24, 28];
