/** Same rules for indexed text and queries (CLAUDE.md §10), so أحمد, احمد and أَحْمَد all match. */
const MAP: Record<string, string> = {
  أ: "ا",
  إ: "ا",
  آ: "ا",
  ٱ: "ا",
  ى: "ي",
  ؤ: "و",
  ئ: "ي",
  ة: "ه",
};

export function normalizeArabic(text: string): string {
  return (
    text
      // Tashkeel, superscript alef, tatweel.
      .replace(/[ً-ْٰـ]/g, "")
      .replace(/[أإآٱىؤئة]/g, (c) => MAP[c] ?? c)
      // Arabic-Indic and Eastern Arabic-Indic digits.
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  );
}

/** Joined prefixes (and, the, with the, …), longest first; normalizeArabic has already run. */
const PREFIXES = ["وال", "بال", "كال", "فال", "لل", "ال", "و"];

/** The word without a joined prefix, if at least three letters are left; else the word itself. */
export function bareWord(word: string): string {
  const prefix = PREFIXES.find((p) => word.startsWith(p) && word.length - p.length >= 3);

  return prefix ? word.slice(prefix.length) : word;
}

/**
 * For the index: adds each Arabic word again without its joined prefix. Queries use bareWord, so
 * حليب, الحليب and والحليب all find each other.
 */
export function withBareWords(normalized: string): string {
  const extra = normalized
    .split(/\s+/)
    .map((word) => [word, bareWord(word)])
    .filter(([word, bare]) => word !== bare)
    .map(([, bare]) => bare);

  return extra.length > 0 ? `${normalized}\n${extra.join(" ")}` : normalized;
}
