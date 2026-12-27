import { useCallback } from "react";
import { z } from "zod";
import { create } from "zustand";
import { execute, select } from "../../db";
import { applyDocumentLang, translate, type Key, type Vars } from "../../i18n";
import { notifyChange } from "../../lib/events";
import { PALETTE_SET_NAMES } from "../notes/colors";
import { SORTS } from "../search/filter";
import { SEARCH_METHODS } from "../search/methods";

/** App accent colors (Settings → Accent color); gray is the default black/white look. Each is dark enough for white text in light and dark mode. */
export const ACCENTS = {
  gray: null,
  blue: "#2563eb",
  teal: "#0d9488",
  green: "#16a34a",
  purple: "#7c3aed",
  pink: "#db2777",
  orange: "#ea580c",
} as const;

export const ACCENT_NAMES = Object.keys(ACCENTS) as (keyof typeof ACCENTS)[];

// `.catch` gives every field a default, so a missing or damaged row still parses.

/** A note to start new notes from (Note menu → Save as template). */
const Template = z.object({
  id: z.string(),
  name: z.string(),
  content: z.string(),
  contentText: z.string(),
  color: z.string(),
  fontFamily: z.string(),
  fontSize: z.number(),
});

export type Template = z.infer<typeof Template>;

/** Synced preferences. */
export const Prefs = z.object({
  language: z.enum(["en", "ar"]).catch("en"),
  theme: z.enum(["system", "light", "dark"]).catch("system"),
  noteColor: z.string().catch("yellow"),
  noteFontFamily: z.string().catch("JetBrains Mono"),
  noteFontSize: z.number().catch(14),
  /** Rounded corners on desktop note windows. */
  roundedNotes: z.boolean().catch(true),
  /** Which set of the preset note colors to use in light mode (features/notes/colors.ts). */
  palette: z.enum(PALETTE_SET_NAMES).catch("standard"),
  /** The app's accent color: primary buttons and selection rings (index.css). */
  accent: z.enum(ACCENT_NAMES as [keyof typeof ACCENTS, ...(keyof typeof ACCENTS)[]]).catch("gray"),
  /** Typing one of `wrapPairs` over selected text puts it around the text instead of replacing it. */
  wrapSelection: z.boolean().catch(true),
  /** Two characters each: the one typed (goes before the text) and the one that goes after it. */
  wrapPairs: z
    .array(z.string().refine((p) => [...p].length === 2))
    .catch(["''", '""', "``", "()", "[]", "{}", "<>"]),
  // shortcut: one synced field for the whole list, so templates added on two devices at the same
  // time keep only one device's list; give templates their own entity if that starts to matter.
  templates: z.array(Template).catch([]),
});

export type Prefs = z.infer<typeof Prefs>;

const Hotkeys = z.object({
  newNote: z.string().catch("Ctrl+Alt+N"),
  toggleAll: z.string().catch("Ctrl+Alt+S"),
  bringToFront: z.string().catch("Ctrl+Alt+F"),
  nextNote: z.string().catch("Ctrl+Alt+G"),
  manager: z.string().catch("Ctrl+Alt+M"),
  search: z.string().catch("Ctrl+Alt+K"),
  quickCapture: z.string().catch("Ctrl+Alt+V"),
});

export type HotkeyAction = keyof z.infer<typeof Hotkeys>;

/** Every hotkey, in the order Settings lists them. */
export const HOTKEY_ACTIONS = Hotkeys.keyof().options;

/** Device-local, never synced. */
export const DeviceSettings = z.object({
  hotkeys: Hotkeys.catch(() => Hotkeys.parse({})),
  /** Group shown on the desktop; null = all notes. */
  visibleGroup: z.string().nullable().catch(null),
  fadeUnfocused: z.boolean().catch(false),
  /** A soft shadow under desktop notes (the window keeps its margin for it either way). */
  noteShadow: z.boolean().catch(true),
  /** Pin and roll-up show only while the mouse is over a note; false shows them always. */
  hoverButtons: z.boolean().catch(true),
  /** The note's title shows in its title bar always; false shows it only while the mouse is over the note. */
  showTitle: z.boolean().catch(true),
  /** When a desktop note shows its formatting bar (everything in it is also in the right-click menu). */
  formatBar: z.enum(["focus", "always", "never"]).catch("focus"),
  /** The Windows notification sound for reminders (Settings → This computer); Silent plays none. */
  reminderSound: z.enum(["Reminder", "Default", "Alarm", "Call", "Silent", "File"]).catch("Reminder"),
  /** The .wav file played when reminderSound is File (src-tauri/src/reminders.rs). */
  reminderSoundFile: z.string().catch(""),
  /** The Notes Manager shows cards, or one row per note. */
  managerLayout: z.enum(["grid", "list"]).catch("grid"),
  /** Order of note lists (pinned notes always come first). */
  sortBy: z.enum(SORTS).catch("updated"),
  /** The Google account this device syncs with (the tokens themselves are in Credential Manager). */
  account: z.object({ id: z.string(), name: z.string() }).nullable().catch(null),
  /** Shown to the other devices (Settings → Google Drive sync); empty = "Windows" or "Android". */
  deviceName: z.string().catch(""),
  /** A daily backup into the app's data folder (features/backup); the last one, epoch ms. */
  autoBackup: z.boolean().catch(true),
  lastBackupAt: z.number().catch(0),
  /** How the note finder (command palette) matches; see features/search/methods.ts. */
  searchMethod: z.enum(SEARCH_METHODS).catch("keywords"),
  /** Seconds between checks for other devices' changes (Settings → Google Drive sync). */
  syncEvery: z.number().int().min(5).catch(10),
  /** A notification when another device adds or edits a note. */
  notifyRemote: z.boolean().catch(true),
  /** Android: already asked to allow notifications because of sync (a reminder asks again). */
  notifyAsked: z.boolean().catch(false),
  /** Words the spell check skips, in lower case (right-click a word → Ignore). */
  ignoredWords: z.array(z.string()).catch([]),
});

export const FORMAT_BAR = DeviceSettings.shape.formatBar.unwrap().options;

export const REMINDER_SOUNDS = DeviceSettings.shape.reminderSound.unwrap().options;

/** The choices for `syncEvery`, in seconds. */
export const SYNC_EVERY = [5, 10, 30, 60, 300] as const;

export type DeviceSettings = z.infer<typeof DeviceSettings>;

/** `dark`: the theme in effect (the setting, or Windows/Android's own when it's "system"). */
type State = { prefs: Prefs; device: DeviceSettings; loaded: boolean; dark: boolean };

export const useSettings = create<State>(() => ({
  prefs: Prefs.parse({}),
  device: DeviceSettings.parse({}),
  loaded: false,
  dark: false,
}));

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)");

let watching = false;

/** Switches html.dark (see index.css) and follows the system theme while the setting is "system". */
function applyTheme(theme: Prefs["theme"]) {
  if (!watching) {
    watching = true;

    systemDark().addEventListener("change", () => applyTheme(useSettings.getState().prefs.theme));
  }

  const dark = theme === "dark" || (theme === "system" && systemDark().matches);

  document.documentElement.classList.toggle("dark", dark);

  useSettings.setState({ dark });
}

/** Overrides index.css's --color-accent; gray removes it, back to the gray scale. */
function applyAccent(accent: Prefs["accent"]) {
  const style = document.documentElement.style;

  const hex = ACCENTS[accent];

  if (hex) {
    style.setProperty("--color-accent", hex);

    style.setProperty("--color-on-accent", "#ffffff");

    return;
  }

  style.removeProperty("--color-accent");

  style.removeProperty("--color-on-accent");
}

const Row = z.object({ value: z.string() });

async function readJson(table: "settings" | "device_settings"): Promise<unknown> {
  const [row] = await select(Row, `SELECT value FROM ${table} WHERE key = 'all'`);

  try {
    return row ? JSON.parse(row.value) : {};
  } catch {
    return {};
  }
}

async function writeDevice(value: DeviceSettings) {
  await execute(
    `INSERT INTO device_settings (key, value) VALUES ('all', $1) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [JSON.stringify(value)],
  );
}

export async function loadSettings() {
  const prefs = Prefs.parse(await readJson("settings"));

  const device = DeviceSettings.parse(await readJson("device_settings"));

  applyDocumentLang(prefs.language);

  applyTheme(prefs.theme);

  applyAccent(prefs.accent);

  useSettings.setState({ prefs, device, loaded: true });
}

export async function savePrefs(patch: Partial<Prefs>) {
  const prefs = { ...useSettings.getState().prefs, ...patch };

  // Only the patch is written: a full row would record every default as this user's choice, and drop
  // settings a newer app version added. Both would then sync to the other devices.
  await execute(
    `INSERT INTO settings (key, value) VALUES ('all', $1) ON CONFLICT(key) DO UPDATE
     SET value = CASE WHEN json_valid(value) THEN json_patch(value, excluded.value) ELSE excluded.value END`,
    [JSON.stringify(patch)],
  );

  useSettings.setState({ prefs });

  applyDocumentLang(prefs.language);

  applyTheme(prefs.theme);

  applyAccent(prefs.accent);

  await notifyChange({ type: "settings" });
}

export async function saveDevice(patch: Partial<DeviceSettings>) {
  const device = { ...useSettings.getState().device, ...patch };

  await writeDevice(device);

  useSettings.setState({ device });

  await notifyChange({ type: "device" });
}

/** Current-language translator for components; re-renders when the language changes. */
export function useT() {
  const lang = useSettings((s) => s.prefs.language);

  return useCallback((key: Key, vars?: Vars) => translate(lang, key, vars), [lang]);
}
