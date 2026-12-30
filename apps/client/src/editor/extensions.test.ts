import { flattenExtensions, sortExtensions } from "@tiptap/react";
import { expect, it } from "vitest";
import { noteExtensions } from "./extensions";

it("leaves Tab to tables and lists before inserting a tab character", () => {
  // The order TipTap asks the extensions' keys in (ExtensionManager.plugins).
  const order = sortExtensions(flattenExtensions(noteExtensions(() => "")).reverse()).map((e) => e.name);

  expect(order.at(-1)).toBe("tabIndent");

  expect(order).toEqual(expect.arrayContaining(["table", "listItem", "taskItem"]));
});
