import Highlight from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { GridTable } from "./gridTable";

/** Editor setup shared by every note. Paragraph direction comes from the editor's `textDirection: "auto"`. */
export function noteExtensions(placeholder: () => string) {
  return [
    // shortcut: links aren't opened on click (the webview would navigate away); opening them in the browser needs the opener plugin.
    StarterKit.configure({ link: { openOnClick: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    Placeholder.configure({ placeholder }),
    TableKit.configure({ table: { resizable: false } }),
    GridTable,
  ];
}
