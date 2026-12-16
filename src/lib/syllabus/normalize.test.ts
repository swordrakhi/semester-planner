import { describe, expect, it } from "vitest";
import { normalizeDate, normalizeTime } from "./normalize";

describe("normalizeTime", () => {
  it.each([
    ["14:00", "14:00"],
    ["9:05", "09:05"],
    ["2:00 PM", "14:00"],
    ["2pm", "14:00"],
    ["11:59 p.m.", "23:59"],
    ["12:30 AM", "00:30"],
    ["12 pm", "12:00"],
    ["noon", "12:00"],
    ["25:00", null],
    ["13pm", null],
    ["TBA", null],
    [null, null],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeTime(input)).toBe(expected);
  });
});

describe("normalizeDate", () => {
  it("keeps valid dates and rejects others", () => {
    expect(normalizeDate("2027-02-25")).toBe("2027-02-25");
    expect(normalizeDate("2027-02-30")).toBeNull();
    expect(normalizeDate("Feb 25")).toBeNull();
  });
});
