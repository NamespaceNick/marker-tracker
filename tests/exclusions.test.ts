import { describe, expect, it } from "vitest";
import { isExcluded } from "../src/exclusions";

describe("isExcluded", () => {
  it("excludes files inside the root folder at any depth below it", () => {
    expect(isExcluded("CLI/a.md", ["CLI"])).toBe(true);
    expect(isExcluded("CLI/deep/er/a.md", ["CLI"])).toBe(true);
    expect(isExcluded("notes/CLI/a.md", ["CLI"])).toBe(false);
    expect(isExcluded("a/b/CLI/c.md", ["CLI"])).toBe(false);
  });

  it("does not exclude a CLI folder nested inside another folder (fixture layout)", () => {
    expect(isExcluded("Marker Tracker Tests/CLI/Imported Data.md", ["CLI"])).toBe(false);
    expect(isExcluded("Marker Tracker Tests/CLI/Imported Data.md", ["Marker Tracker Tests/CLI"])).toBe(true);
    expect(isExcluded("CLI/Imported Data.md", ["CLI"])).toBe(true);
  });

  it("matches whole path segments only", () => {
    expect(isExcluded("CLIENTS/a.md", ["CLI"])).toBe(false);
    expect(isExcluded("MYCLI/a.md", ["CLI"])).toBe(false);
  });

  it("does not treat a file named like the folder as excluded", () => {
    expect(isExcluded("notes/CLI.md", ["CLI"])).toBe(false);
    expect(isExcluded("CLI", ["CLI"])).toBe(false);
  });

  it("supports multi-segment folder entries", () => {
    expect(isExcluded("Imports/CLI/a.md", ["Imports/CLI"])).toBe(true);
    expect(isExcluded("x/Imports/CLI/a.md", ["Imports/CLI"])).toBe(false);
    expect(isExcluded("Imports/CLI/deep/a.md", ["Imports/CLI"])).toBe(true);
    expect(isExcluded("Imports/a.md", ["Imports/CLI"])).toBe(false);
    expect(isExcluded("Imports/Other/a.md", ["Imports/CLI"])).toBe(false);
    expect(isExcluded("CLI/Imports/a.md", ["Imports/CLI"])).toBe(false);
  });

  it("normalizes slashes and case by default", () => {
    expect(isExcluded("cli/a.md", ["/CLI/"])).toBe(true);
    expect(isExcluded("Imports\\CLI\\a.md", ["imports\\cli"])).toBe(true);
  });

  it("can be case-sensitive", () => {
    expect(isExcluded("cli/a.md", ["CLI"], false)).toBe(false);
    expect(isExcluded("CLI/a.md", ["CLI"], false)).toBe(true);
  });

  it("ignores empty entries and empty lists", () => {
    expect(isExcluded("a/b.md", [])).toBe(false);
    expect(isExcluded("a/b.md", ["", "/"])).toBe(false);
  });
});
