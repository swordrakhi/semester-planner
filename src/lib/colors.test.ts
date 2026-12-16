import { describe, expect, it } from "vitest";
import { assignCourseColor, COLOR_ORDER } from "./colors";

describe("assignCourseColor", () => {
  it("gives the first course the first color", () => {
    expect(assignCourseColor(new Map(), "CS 101")).toBe("9");
  });

  it("keeps an existing course's color", () => {
    expect(assignCourseColor(new Map([["CS 101", "4"]]), "CS 101")).toBe("4");
  });

  it("gives each new course a color not yet used", () => {
    const map = new Map<string, string>();
    for (let i = 0; i < COLOR_ORDER.length; i++) map.set(`C${i}`, assignCourseColor(map, `C${i}`));
    expect(new Set(map.values()).size).toBe(COLOR_ORDER.length);
  });

  it("reuses a freed color before wrapping", () => {
    expect(assignCourseColor(new Map([["A", "9"], ["B", "10"]]), "C")).toBe("11");
  });

  it("wraps around after eleven courses", () => {
    const map = new Map(COLOR_ORDER.map((id, i) => [`C${i}`, id] as [string, string]));
    expect(assignCourseColor(map, "Twelfth")).toBe(COLOR_ORDER[0]);
  });
});
