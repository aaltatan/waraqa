import { ar } from "./ar";
import { en } from "./en";

export type Lang = "en" | "ar";

export type Key = keyof typeof en;

export type Vars = Record<string, string | number>;

const dictionaries: Record<Lang, Record<Key, string>> = { en, ar };

/** `{name}` placeholders are filled from `vars`. */
export function translate(lang: Lang, key: Key, vars?: Vars): string {
  return dictionaries[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(vars?.[name] ?? ""));
}

export function applyDocumentLang(lang: Lang) {
  document.documentElement.lang = lang;

  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}
