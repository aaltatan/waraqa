import { TaskItem, TaskList } from "@tiptap/extension-list";
import { EditorState, Plugin } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { checkNested } from "./nestedChecks";

const schema = getSchema([StarterKit, TaskList, TaskItem.configure({ nested: true })]);

const task = (text: string, nested: object[] = []) => ({
  type: "taskItem",
  attrs: { checked: false },
  content: [
    { type: "paragraph", content: [{ type: "text", text }] },
    ...(nested.length ? [{ type: "taskList", content: nested }] : []),
  ],
});

const doc = schema.nodeFromJSON({
  type: "doc",
  content: [{ type: "taskList", content: [task("trip", [task("tickets"), task("bags", [task("socks")])]), task("other")] }],
});

const checks = (state: EditorState) => {
  const out: boolean[] = [];

  state.doc.descendants((n) => {
    if (n.type.name === "taskItem") {
      out.push(n.attrs.checked as boolean);
    }
  });

  return out;
};

const start = () => EditorState.create({ doc, plugins: [new Plugin({ appendTransaction: checkNested })] });

/** What a checkbox click does: change the item at `pos` in place. */
const toggle = (state: EditorState, pos: number, checked: boolean) => {
  const node = state.doc.nodeAt(pos);

  return state.apply(state.tr.setNodeMarkup(pos, undefined, { ...node?.attrs, checked }));
};

describe("checkNested", () => {
  it("checks and unchecks every item nested under the clicked one", () => {
    let state = toggle(start(), 1, true);

    expect(checks(state)).toEqual([true, true, true, true, false]);

    state = toggle(state, 1, false);

    expect(checks(state)).toEqual([false, false, false, false, false]);
  });

  it("leaves the parent alone when a nested item is checked", () => {
    const state = start();

    let bags = 0;

    state.doc.descendants((n, pos) => {
      if (n.type.name === "taskItem" && n.textContent.startsWith("bags")) {
        bags = pos;
      }
    });

    expect(checks(toggle(state, bags, true))).toEqual([false, false, true, true, false]);
  });
});
