import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { z } from "zod";
import { FillForm } from "../../features/notes/FillForm";
import { useSettings } from "../../features/settings/settings";

declare global {
  interface Window {
    /** The text to fill in, put there by windows.rs open_fill before the page loads. */
    __FILL_TEXT__?: unknown;
  }
}

const Text = z.string();

const close = () => void getCurrentWindow().close();

/** Fill in and copy on Windows: a small window of its own, since a note can be too small for the form. */
export default function FillWindow() {
  const loaded = useSettings((s) => s.loaded);

  const [text, setText] = useState(() => ({ value: Text.catch("").parse(window.__FILL_TEXT__), at: 0 }));

  useEffect(() => {
    // The command ran again while this window was open: start over with the new text.
    const unlisten = getCurrentWindow().listen("fill:text", (e) => {
      const next = Text.safeParse(e.payload);

      if (next.success) {
        setText((old) => ({ value: next.data, at: old.at + 1 }));
      }
    });

    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);

      void unlisten.then((stop) => stop());
    };
  }, []);

  return (
    <div className="flex h-full flex-col bg-white">
      {loaded && <FillForm key={text.at} text={text.value} onClose={close} />}
    </div>
  );
}
