import { describe, expect, it } from "vitest";
import {
  MAX_EXCLUDED_FOLDERS,
  MAX_MARKER_LENGTH,
  MAX_TAGS,
  defaultSettings,
  isValidMarker,
  sanitizeSettings,
} from "../src/settings-model";

describe("sanitizeSettings", () => {
  it("returns defaults for garbage input", () => {
    for (const bad of [null, undefined, 5, "x", [], true]) {
      expect(sanitizeSettings(bad)).toEqual(defaultSettings());
    }
  });

  it("defaults include TODO:", () => {
    expect(defaultSettings().tags[0].marker).toBe("TODO:");
  });

  it("drops invalid, duplicate and over-long markers", () => {
    const s = sanitizeSettings({
      tags: [
        { marker: "TODO:" },
        { marker: "TODO:" },
        { marker: "" },
        { marker: "   " },
        { marker: "a\nb" },
        { marker: "x".repeat(MAX_MARKER_LENGTH + 1) },
        { marker: "SECRET:", color: "red" },
        "nope",
        null,
      ],
    });
    expect(s.tags.map((t) => t.marker)).toEqual(["TODO:", "SECRET:"]);
  });

  it("allows an empty tag list (user disabled everything)", () => {
    expect(sanitizeSettings({ tags: [] }).tags).toEqual([]);
  });

  it("falls back to the gray preset for unknown colors (never free CSS)", () => {
    const s = sanitizeSettings({ tags: [{ marker: "A:", color: "url(javascript:x)" }] });
    expect(s.tags[0].color).toBe("gray");
  });

  it("generates unique ids and caps the tag count", () => {
    const tags = Array.from({ length: MAX_TAGS + 10 }, (_, i) => ({ marker: `T${i}:` }));
    const s = sanitizeSettings({ tags });
    expect(s.tags).toHaveLength(MAX_TAGS);
    expect(new Set(s.tags.map((t) => t.id)).size).toBe(MAX_TAGS);
    const same = sanitizeSettings({ tags: [{ marker: "A:" }, { marker: "A-" }, { marker: "A?" }] });
    expect(new Set(same.tags.map((t) => t.id)).size).toBe(3);
  });

  it("keeps valid stored ids and ignores unsafe or duplicate ones", () => {
    const s = sanitizeSettings({ tags: [{ id: "abc", marker: "A:" }, { id: "abc", marker: "B:" }, { id: "<x>", marker: "C:" }] });
    expect(s.tags[0].id).toBe("abc");
    expect(new Set(s.tags.map((x) => x.id)).size).toBe(3);
    expect(s.tags.every((x) => /^[a-z0-9-]+$/.test(x.id))).toBe(true);
  });

  it("derives a label when missing and trims long ones", () => {
    const s = sanitizeSettings({ tags: [{ marker: "SECRET:" }, { marker: "B:", label: "y".repeat(200) }] });
    expect(s.tags[0].label).toBe("SECRET");
    expect(s.tags[1].label.length).toBe(40);
  });

  it("normalizes, dedupes and caps excluded folders", () => {
    const s = sanitizeSettings({ excludedFolders: ["/CLI/", "CLI", "a\\b", 4, "", null] });
    expect(s.excludedFolders).toEqual(["CLI", "a/b"]);
    const many = Array.from({ length: MAX_EXCLUDED_FOLDERS + 20 }, (_, i) => `f${i}`);
    expect(sanitizeSettings({ excludedFolders: many }).excludedFolders).toHaveLength(MAX_EXCLUDED_FOLDERS);
  });

  it("highlightInNotes defaults on and only accepts booleans", () => {
    expect(defaultSettings().highlightInNotes).toBe(true);
    expect(sanitizeSettings({ highlightInNotes: false }).highlightInNotes).toBe(false);
    expect(sanitizeSettings({ highlightInNotes: "no" }).highlightInNotes).toBe(true);
  });

  it("validates enums for scope and grouping", () => {
    expect(sanitizeSettings({ scope: "page", grouping: "tag" })).toMatchObject({ scope: "page", grouping: "tag" });
    expect(sanitizeSettings({ scope: "evil", grouping: 3 })).toMatchObject({ scope: "project", grouping: "file" });
  });
});

describe("isValidMarker", () => {
  it("accepts normal markers and rejects bad ones", () => {
    expect(isValidMarker("TODO:")).toBe(true);
    expect(isValidMarker("")).toBe(false);
    expect(isValidMarker(" ")).toBe(false);
    expect(isValidMarker("a\rb")).toBe(false);
  });
});
