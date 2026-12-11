import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Manager from "./app/manager/Manager";
import { startDesktop } from "./app/manager/controller";
import MobileApp from "./app/mobile/MobileApp";
import { startMobile } from "./app/mobile/controller";
import NoteWindow from "./app/note/NoteWindow";
import RenameWindow from "./app/note/RenameWindow";
import { loadSettings } from "./features/settings/settings";
import { onChange } from "./lib/events";
import { isMobile } from "./lib/platform";
import "./index.css";

const label = getCurrentWindow().label;

const isNote = label.startsWith("note-");

/** A note's Rename window (windows.rs open_rename). */
const isRename = label.startsWith("rename-");

// Module scope, not an effect: runs once per page even under StrictMode.
if (isMobile) {
  void startMobile();
} else if (isNote || isRename) {
  void loadSettings();

  void onChange((c) => (c.type === "settings" || c.type === "device") && void loadSettings());
} else {
  void startDesktop();
}

function Root() {
  if (isMobile) {
    return <MobileApp />;
  }

  if (isNote) {
    return <NoteWindow id={label.slice("note-".length)} />;
  }

  if (isRename) {
    return <RenameWindow id={label.slice("rename-".length)} />;
  }

  return <Manager />;
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
