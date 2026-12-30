import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { loadSettings } from "./features/settings/settings";
import { onChange } from "./lib/events";
import { isMobile } from "./lib/platform";
import "./index.css";

const label = getCurrentWindow().label;

const isNote = label.startsWith("note-");

/** A note's Rename window (windows.rs open_rename). */
const isRename = label.startsWith("rename-");

/** A note's Fill in and copy window (windows.rs open_fill). */
const isFill = label.startsWith("fill-");

/** Android's background sync (SyncCheckWorker.kt): a page without a screen. */
const isBackground = label === "background";

// Each kind of window loads only its own code: a desktop full of notes then doesn't parse the
// manager, settings and sync engine once per note.
const Manager = lazy(() => import("./app/manager/Manager"));

const MobileApp = lazy(() => import("./app/mobile/MobileApp"));

const NoteWindow = lazy(() => import("./app/note/NoteWindow"));

const RenameWindow = lazy(() => import("./app/note/RenameWindow"));

const FillWindow = lazy(() => import("./app/note/FillWindow"));

// Module scope, not an effect: runs once per page even under StrictMode.
if (isBackground) {
  void import("./app/mobile/background").then((m) => m.runBackground());
} else if (isMobile) {
  void import("./app/mobile/controller").then((m) => m.startMobile());
} else if (isNote || isRename || isFill) {
  void loadSettings();

  void onChange((c) => (c.type === "settings" || c.type === "device") && void loadSettings());
} else {
  void import("./app/manager/controller").then((m) => m.startDesktop());
}

// A file dropped outside a note's text would replace the whole page with that file.
for (const type of ["dragover", "drop"] as const) {
  window.addEventListener(type, (e) => {
    if (!e.defaultPrevented && e.dataTransfer?.types.includes("Files")) {
      e.preventDefault();

      e.dataTransfer.dropEffect = "none";
    }
  });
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

  if (isFill) {
    return <FillWindow />;
  }

  return <Manager />;
}

if (!isBackground) {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <Suspense fallback={null}>
        <Root />
      </Suspense>
    </React.StrictMode>,
  );
}
