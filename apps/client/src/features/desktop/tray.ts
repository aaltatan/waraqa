import { defaultWindowIcon } from "@tauri-apps/api/app";
import { CheckMenuItem, IconMenuItem, Menu, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { translate, type Key } from "../../i18n";
import type { IconName } from "../../lib/Icon";
import { menuIcon } from "../../lib/menuIcon";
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

/** Creates the tray icon, or rebuilds its menu (language, groups or shown group changed). */
export async function refreshTray(actions: TrayActions) {
  const { prefs, device } = useSettings.getState();

  const t = (key: Key) => translate(prefs.language, key);

  const item = async (text: string, icon: IconName, action: () => unknown) =>
    IconMenuItem.new({ text, icon: await menuIcon(icon), action: () => void action() });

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
      await item(t("manager.newNote"), "plus", actions.newNote),
      await item(t("tray.quickCapture"), "paste", actions.quickCapture),
      await separator(),
      await item(t("tray.showAll"), "eye", actions.showAll),
      await item(t("tray.hideAll"), "eyeOff", actions.hideAll),
      await item(t("tray.bringToFront"), "layers", actions.bringToFront),
      await item(t("tray.cascade"), "copy", actions.cascade),
      await Submenu.new({ text: t("tray.showGroup"), icon: await menuIcon("folder"), items: groupItems }),
      await separator(),
      await item(t("manager.title"), "grid", actions.manager),
      await item(t("tray.syncNow"), "sync", actions.syncNow),
      await item(t("manager.settings"), "settings", actions.settings),
      await separator(),
      await item(t("tray.quit"), "logOut", actions.quit),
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
    // A double-click is just two clicks here: it opens the manager too, and never makes a note.
    action: (e) => {
      if (e.type === "Click" && e.button === "Left" && e.buttonState === "Up") {
        void actions.manager();
      }
    },
  });
}
