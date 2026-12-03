import { uuidv7 } from "../../lib/ids";
import { savePrefs, useSettings, type Template } from "../settings/settings";
import { titleFromText, type Note } from "./notes";

/** Templates live in the synced settings, so every device has them. */
export function saveAsTemplate(note: Note, name: string) {
  const template: Template = {
    id: uuidv7(),
    name,
    content: note.content,
    contentText: note.content_text,
    color: note.color,
    fontFamily: note.font_family,
    fontSize: note.font_size,
  };

  return savePrefs({ templates: [...useSettings.getState().prefs.templates, template] });
}

export function deleteTemplate(id: string) {
  return savePrefs({ templates: useSettings.getState().prefs.templates.filter((t) => t.id !== id) });
}

/** The fields of a new note made from `template`. */
export function fromTemplate(template: Template) {
  return {
    title: titleFromText(template.contentText),
    content: template.content,
    content_text: template.contentText,
    color: template.color,
    font_family: template.fontFamily,
    font_size: template.fontSize,
  };
}
