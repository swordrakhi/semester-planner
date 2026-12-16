import { describe, expect, it } from "vitest";
import { findConflicts } from "./conflicts";

const at = (time: string) => `2026-12-17T${time}:00-05:00`;
const ev = (id: string, summary: string, start: string, end: string, extra: object = {}) => ({
  id,
  iCalUID: `${id}@google.com`,
  summary,
  start: { dateTime: at(start) },
  end: { dateTime: at(end) },
  ...extra,
});
const from = Date.parse(at("19:00"));
const to = Date.parse(at("20:00"));

describe("findConflicts", () => {
  it("lists overlapping timed events in start order", () => {
    const out = findConflicts([ev("2", "Study block", "19:30", "20:30"), ev("1", "Lecture", "18:30", "19:15")], from, to, null);
    expect(out.map((c) => c.title)).toEqual(["Lecture", "Study block"]);
  });

  it("ignores touching edges, the moved session, free, declined, cancelled and all-day events", () => {
    const events = [
      ev("edge1", "Before", "18:00", "19:00"),
      ev("edge2", "After", "20:00", "21:00"),
      ev("self", "Student – Tutoring", "19:00", "20:00"),
      ev("free", "Essay due", "19:00", "19:01", { transparency: "transparent" }),
      ev("declined", "Meeting", "19:00", "20:00", { attendees: [{ self: true, responseStatus: "declined" }] }),
      ev("gone", "Cancelled", "19:00", "20:00", { status: "cancelled" }),
      { id: "allday", summary: "Holiday", start: { date: "2026-12-17" }, end: { date: "2026-12-18" } },
    ];
    expect(findConflicts(events, from, to, "self")).toEqual([]);
  });

  it("counts an event seen on two calendars once and names untitled ones Busy", () => {
    const a = ev("x", "", "19:15", "19:45");
    expect(findConflicts([a, { ...a }], from, to, null)).toEqual([{ title: "Busy", start: at("19:15"), end: at("19:45") }]);
  });
});
