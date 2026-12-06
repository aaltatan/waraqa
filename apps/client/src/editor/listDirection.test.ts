import { TaskItem, TaskList } from "@tiptap/extension-list";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { listItemDirs, textDir } from "./listDirection";

const schema = getSchema([StarterKit, TaskList, TaskItem]);

const item = (type: string, text: string) => ({
  type,
  ...(type === "taskItem" ? { attrs: { checked: false } } : {}),
  content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
});

describe("textDir", () => {
  it("follows the first letter, skipping digits and punctuation", () => {
    expect(textDir("1. حليب")).toBe("rtl");

    expect(textDir("- milk حليب")).toBe("ltr");

    expect(textDir("123 !")).toBeNull();
  });
});

describe("listItemDirs", () => {
  it("gives bullet, numbered and checklist items their own direction; empty items keep the previous one", () => {
    const doc = schema.nodeFromJSON({
      type: "doc",
      content: [
        { type: "bulletList", content: [item("listItem", "حليب"), item("listItem", "milk")] },
        { type: "orderedList", content: [item("listItem", "خبز"), item("listItem", "")] },
        { type: "taskList", content: [item("taskItem", "بيض")] },
      ],
    });

    expect(listItemDirs(doc).map((x) => x.dir)).toEqual(["rtl", "ltr", "rtl", "rtl", "rtl"]);
  });
});
