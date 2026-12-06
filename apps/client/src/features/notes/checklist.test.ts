import { describe, expect, it } from "vitest";
import { sinkChecked, taskProgress, uncheckAll, type DocNode } from "./checklist";

const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });

const task = (checked: boolean, t: string, sub?: DocNode) => ({
  type: "taskItem",
  attrs: { checked },
  content: sub ? [p(t), sub] : [p(t)],
});

const list = (...items: DocNode[]) => ({ type: "taskList", content: items });

const doc = (...content: DocNode[]) => ({ type: "doc", content });

const names = (l: DocNode) => (l.content ?? []).map((i) => `${i.attrs?.checked ? "x" : "o"}${String(i.content?.[0].content?.[0].text)}`);

describe("checklist", () => {
  const body = doc(p("Shopping"), list(task(true, "milk"), task(false, "bread", list(task(true, "rye"))), task(false, "eggs")));

  it("counts checked and total tasks, nested ones too", () => {
    expect(taskProgress(JSON.stringify(body))).toEqual({ done: 2, total: 4 });

    expect(taskProgress(JSON.stringify(doc(p("no tasks"))))).toBeNull();

    expect(taskProgress("not json")).toBeNull();
  });

  it("unchecks every task", () => {
    expect(taskProgress(JSON.stringify(uncheckAll(body)))).toEqual({ done: 0, total: 4 });
  });

  it("moves checked tasks to the bottom of each list, keeping the order", () => {
    const sunk = sinkChecked(doc(list(task(true, "a"), task(false, "b"), task(true, "c"), task(false, "d"))));

    expect(names(sunk.content?.[0] ?? {})).toEqual(["ob", "od", "xa", "xc"]);
  });
});
