import { defaultWindowIcon } from "@tauri-apps/api/app";
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { translate, type Key } from "../../i18n";
import { listGroups } from "../groups/groups";
import { useSettings } from "../settings/settings";

export type TrayActions = {
  newNote: () => unknown;
  quickCapture: () => unknown;
  showAll: () => unknown;
  hideAll: () => unknown;
  bringToFront: () => unknown;
  cascade: () => unknown;
  showGroup: (id: string | null) => unknown;
  manager: () => unknown;
  settings: () => unknown;
  syncNow: () => unknown;
  quit: () => unknown;
};

const TRAY_ID = "main";

// Kept so the tray resource isn't dropped while the app runs.
let tray: TrayIcon | null = null;

let clickTimer: ReturnType<typeof setTimeout> | undefined;

let skipClick = false;

// shortcut: Windows' default double-click time; read GetDoubleClickTime in Rust if users change theirs.
const DOUBLE_CLICK_MS = 500;

/** Creates the tray icon, or rebuilds its menu (language, groups or shown group changed). */
export async function refreshTray(actions: TrayActions) {
  const { prefs, device } = useSettings.getState();

  const t = (key: Key) => translate(prefs.language, key);

  const item = (text: string, action: () => unknown) => MenuItem.new({ text, action: () => void action() });

  const separator = () => PredefinedMenuItem.new({ item: "Separator" });

  const groups = await listGroups();

  const groupItems = await Promise.all([
    CheckMenuItem.new({
      text: t("manager.allNotes"),
      checked: device.visibleGroup === null,
      action: () => void actions.showGroup(null),
    }),
    ...groups.map((g) =>
      CheckMenuItem.new({
        text: g.name,
        checked: device.visibleGroup === g.id,
        action: () => void actions.showGroup(g.id),
      }),
    ),
  ]);

  const menu = await Menu.new({
    items: [
      await item(t("manager.newNote"), actions.newNote),
      await item(t("tray.quickCapture"), actions.quickCapture),
      await separator(),
      await item(t("tray.showAll"), actions.showAll),
      await item(t("tray.hideAll"), actions.hideAll),
      await item(t("tray.bringToFront"), actions.bringToFront),
      await item(t("tray.cascade"), actions.cascade),
      await Submenu.new({ text: t("tray.showGroup"), items: groupItems }),
      await separator(),
      await item(t("manager.title"), actions.manager),
      await item(t("tray.syncNow"), actions.syncNow),
      await item(t("manager.settings"), actions.settings),
      await separator(),
      await item(t("tray.quit"), actions.quit),
    ],
  });

  tray ??= await TrayIcon.getById(TRAY_ID);

  if (tray) {
    await tray.setMenu(menu);

    await tray.setTooltip(t("app.name"));

    return;
  }

  tray = await TrayIcon.new({
    id: TRAY_ID,
    icon: (await defaultWindowIcon()) ?? undefined,
    tooltip: t("app.name"),
    menu,
    showMenuOnLeftClick: false,
    // Click opens the manager, double-click makes a note. Windows sends a click before the double-click
    // and one after it, so a click waits a moment, and a double-click cancels it and skips the next one.
    action: (e) => {
      if (e.type === "Click" && e.button === "Left" && e.buttonState === "Up") {
        if (skipClick) {
          skipClick = false;

          return;
        }

        clearTimeout(clickTimer);

        clickTimer = setTimeout(() => void actions.manager(), DOUBLE_CLICK_MS);
      } else if (e.type === "DoubleClick" && e.button === "Left") {
        clearTimeout(clickTimer);

        skipClick = true;

        void actions.newNote();
      }
    },
  });
}
