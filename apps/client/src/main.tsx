import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Manager from "./app/manager/Manager";
import { startDesktop } from "./app/manager/controller";
import NoteWindow from "./app/note/NoteWindow";
import { loadSettings } from "./features/settings/settings";
import { onChange } from "./lib/events";
import "./index.css";

const label = getCurrentWindow().label;

const isNote = label.startsWith("note-");

// Module scope, not an effect: runs once per page even under StrictMode.
if (isNote) {
  void loadSettings();

  void onChange((c) => (c.type === "settings" || c.type === "device") && void loadSettings());
} else {
  void startDesktop();
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{isNote ? <NoteWindow id={label.slice("note-".length)} /> : <Manager />}</React.StrictMode>,
);
