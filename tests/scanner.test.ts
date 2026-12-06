import { describe, expect, it } from "vitest";
import { scanText, maskInlineCode, MAX_MARKERS_PER_FILE } from "../src/scanner";

const TODO = [{ id: "todo", marker: "TODO:" }];
const BOTH = [
  { id: "todo", marker: "TODO:" },
  { id: "secret", marker: "SECRET:" },
];

describe("scanText: basics", () => {
  it("finds a TODO in prose with its text and 0-based line", () => {
    const r = scanText("hello\nTODO: buy milk\nbye", TODO);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tagId: "todo", line: 1, text: "buy milk" });
  });

  it("finds markers in list items and task lines", () => {
    const r = scanText("- TODO: a\n- [ ] TODO: b\n  * TODO: c", TODO);
    expect(r.map((m) => m.text)).toEqual(["a", "b", "c"]);
  });

  it("is case-sensitive and needs the colon", () => {
    expect(scanText("todo: x\nTODO x\nTodo: y", TODO)).toHaveLength(0);
  });

  it("does not match when glued to a preceding word character", () => {
    expect(scanText("MYTODO: nope\nmy_TODO: nope\n9TODO: nope", TODO)).toHaveLength(0);
    expect(scanText("(TODO: yes)", TODO)).toHaveLength(1);
    expect(scanText("see:TODO: yes", TODO)).toHaveLength(1);
  });

  it("finds a later valid occurrence after an invalid glued one", () => {
    const r = scanText("MYTODO: no TODO: yes", TODO);
    expect(r).toHaveLength(1);
    expect(r[0].text).toBe("yes");
  });

  it("captures only the first marker on a line", () => {
    const r = scanText("TODO: first TODO: second", TODO);
    expect(r).toHaveLength(1);
    expect(r[0].text).toBe("first TODO: second");
  });

  it("supports custom tags and picks the earliest on a line", () => {
    const r = scanText("SECRET: key is in vault\nfoo TODO: later SECRET: x", BOTH);
    expect(r.map((m) => m.tagId)).toEqual(["secret", "todo"]);
  });

  it("keeps an empty marker line with empty text", () => {
    const r = scanText("TODO:", TODO);
    expect(r).toHaveLength(1);
    expect(r[0].text).toBe("");
  });

  it("handles CRLF and CR line endings", () => {
    expect(scanText("a\r\nTODO: x\r\nb", TODO)[0].line).toBe(1);
    expect(scanText("a\rTODO: x\rb", TODO)[0].line).toBe(1);
  });

  it("returns [] for no tags or no match", () => {
    expect(scanText("TODO: x", [])).toEqual([]);
    expect(scanText("nothing here", TODO)).toEqual([]);
  });

  it("matches markers that start with a non-word character anywhere", () => {
    const r = scanText("a#todo: x", [{ id: "h", marker: "#todo:" }]);
    expect(r).toHaveLength(1);
  });
});

describe("scanText: skipped regions", () => {
  it("skips fenced code blocks (backticks and tildes)", () => {
    const text = "```js\n// TODO: in code\n```\nTODO: real\n~~~\nTODO: tilde code\n~~~";
    const r = scanText(text, TODO);
    expect(r.map((m) => m.text)).toEqual(["real"]);
  });

  it("requires the closing fence to be at least as long and the same char", () => {
    const text = "````\nTODO: a\n```\nTODO: still code\n````\nTODO: out";
    expect(scanText(text, TODO).map((m) => m.text)).toEqual(["out"]);
    const text2 = "```\nTODO: a\n~~~\nTODO: still code\n```\nTODO: out";
    expect(scanText(text2, TODO).map((m) => m.text)).toEqual(["out"]);
  });

  it("treats an unclosed fence as running to the end of the file", () => {
    expect(scanText("TODO: before\n```\nTODO: after", TODO).map((m) => m.text)).toEqual(["before"]);
  });

  it("handles indented fences inside list items", () => {
    const text = "- item\n    ```\n    TODO: in code\n    ```\n- TODO: out";
    expect(scanText(text, TODO).map((m) => m.text)).toEqual(["out"]);
  });

  it("a backtick fence line with a backtick in the info string is not a fence", () => {
    expect(scanText("``` `x` ```\nTODO: real", TODO)).toHaveLength(1);
  });

  it("skips inline code", () => {
    expect(scanText("write `TODO: x` in notes", TODO)).toHaveLength(0);
    expect(scanText("``a`b TODO: x`` then", TODO)).toHaveLength(0);
    const r = scanText("`code` TODO: real `more`", TODO);
    expect(r).toHaveLength(1);
    expect(r[0].text).toBe("real `more`");
  });

  it("treats unmatched backticks as literal text", () => {
    expect(scanText("a ` TODO: x", TODO)).toHaveLength(1);
  });

  it("skips YAML frontmatter only when properly closed at the top", () => {
    expect(scanText("---\ntitle: TODO: x\n---\nbody", TODO)).toHaveLength(0);
    expect(scanText("---\ntitle: a\n...\nTODO: y", TODO)).toHaveLength(1);
    // no closing marker: not frontmatter, so the line counts
    expect(scanText("---\nTODO: x\nmore", TODO)).toHaveLength(1);
    // not at the top: a horizontal rule, not frontmatter
    expect(scanText("intro\n---\nTODO: x\n---", TODO)).toHaveLength(1);
  });

  it("reports the true line number after frontmatter", () => {
    const r = scanText("---\na: b\n---\nTODO: x", TODO);
    expect(r[0].line).toBe(3);
  });
});

describe("scanText: comments and display text", () => {
  it("scans HTML comments and strips the closing -->", () => {
    const r = scanText("<!-- TODO: hidden -->", TODO);
    expect(r[0].text).toBe("hidden");
  });

  it("scans %% comments %% and strips the closing %%", () => {
    const r = scanText("%% TODO: obsidian comment %%", TODO);
    expect(r[0].text).toBe("obsidian comment");
  });

  it("keeps inline code in the displayed text", () => {
    expect(scanText("TODO: fix `foo()`", TODO)[0].text).toBe("fix `foo()`");
  });

  it("caps very long text", () => {
    const r = scanText("TODO: " + "x".repeat(2000), TODO);
    expect(r[0].text.length).toBeLessThanOrEqual(501);
  });
});

describe("scanText: context and limits", () => {
  it("stores two lines of context each side, trimmed", () => {
    const r = scanText("a\nb\n  c  \nTODO: x\nd\ne\nf", TODO);
    expect(r[0].before).toEqual(["b", "c"]);
    expect(r[0].after).toEqual(["d", "e"]);
    expect(r[0].lineText).toBe("TODO: x");
  });

  it("has less context at file edges", () => {
    const r = scanText("TODO: x\nb", TODO);
    expect(r[0].before).toEqual([]);
    expect(r[0].after).toEqual(["b"]);
  });

  it("caps markers per file", () => {
    const text = Array.from({ length: MAX_MARKERS_PER_FILE + 50 }, (_, i) => `TODO: ${i}`).join("\n");
    expect(scanText(text, TODO)).toHaveLength(MAX_MARKERS_PER_FILE);
  });
});

describe("maskInlineCode", () => {
  it("keeps string length and blanks the span", () => {
    const s = "a `b` c";
    const m = maskInlineCode(s);
    expect(m).toHaveLength(s.length);
    expect(m).toBe("a     c");
  });
});
