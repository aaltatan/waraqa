import { getSchema } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { noteExtensions } from "./extensions";
import { noteIdOf, noteLinkHref } from "./noteLink";

describe("links to notes", () => {
  it("reads back the note's id, and only from links to notes", () => {
    expect(noteIdOf(noteLinkHref("0193-abc"))).toBe("0193-abc");

    expect(noteIdOf("https://example.com/waraqa://note/x")).toBeNull();

    expect(noteIdOf("waraqa://note/")).toBeNull();

    expect(noteIdOf(null)).toBeNull();
  });

  it("keeps the address when the link is drawn, but still drops unsafe ones", () => {
    const { link } = getSchema(noteExtensions(() => "")).marks;

    const href = (address: string) => {
      const drawn = link.spec.toDOM?.(link.create({ href: address }), true) as unknown as [string, { href: string }];

      return drawn[1].href;
    };

    expect(href(noteLinkHref("n1"))).toBe("waraqa://note/n1");

    expect(href("javascript:alert(1)")).toBe("");
  });
});
