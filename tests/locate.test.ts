import { describe, expect, it } from "vitest";
import { locateLine } from "../src/locate";

describe("locateLine", () => {
  const lines = ["a", "b", "TODO: x", "c"];

  it("returns the stored line when unchanged", () => {
    expect(locateLine(lines, { line: 2, lineText: "TODO: x" }, "TODO:")).toBe(2);
  });

  it("follows the line after lines were inserted above", () => {
    const edited = ["new", "new2", ...lines];
    expect(locateLine(edited, { line: 2, lineText: "TODO: x" }, "TODO:")).toBe(4);
  });

  it("prefers the nearest of several identical lines", () => {
    const dup = ["TODO: x", "a", "b", "c", "TODO: x"];
    expect(locateLine(dup, { line: 3, lineText: "TODO: x" }, "TODO:")).toBe(4);
    expect(locateLine(dup, { line: 1, lineText: "TODO: x" }, "TODO:")).toBe(0);
  });

  it("falls back to the nearest line with the marker when the text was edited", () => {
    const edited = ["a", "TODO: changed text", "c"];
    expect(locateLine(edited, { line: 2, lineText: "TODO: x" }, "TODO:")).toBe(1);
  });

  it("returns null when the marker is gone, and for empty notes", () => {
    expect(locateLine(["a", "b"], { line: 0, lineText: "TODO: x" }, "TODO:")).toBeNull();
    expect(locateLine([], { line: 0, lineText: "TODO: x" }, "TODO:")).toBeNull();
  });

  it("clamps a stored line beyond the end of the file", () => {
    expect(locateLine(["TODO: x"], { line: 40, lineText: "TODO: x" }, "TODO:")).toBe(0);
  });

  it("matches long lines through the same cap used when scanning", () => {
    const long = "TODO: " + "y".repeat(400);
    const stored = { line: 0, lineText: long.slice(0, 200) + "…" };
    expect(locateLine([long], stored, "TODO:")).toBe(0);
  });
});
