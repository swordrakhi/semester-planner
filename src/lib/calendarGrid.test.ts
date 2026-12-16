import { describe, expect, it } from "vitest";
import {
  addMonths,
  compactClock,
  daysBetween,
  hourBounds,
  monthCellOrder,
  packColumns,
  placeEvents,
  shortTitle,
  stepAnchor,
  visibleRange,
} from "./calendarGrid";
import type { AppEvent } from "./types";

const tz = "America/New_York";

function ev(partial: Partial<AppEvent> & Pick<AppEvent, "start" | "end">): AppEvent {
  return {
    id: partial.id ?? Math.random().toString(36).slice(2),
    recurringEventId: null,
    title: "[CS 220] Lecture",
    course: "CS 220",
    kind: "lecture",
    colorId: "9",
    allDay: false,
    studyFor: null,
    location: null,
    htmlLink: null,
    ...partial,
  };
}

describe("visibleRange", () => {
  it("covers whole Monday-to-Sunday weeks of the month", () => {
    // Feb 2027 starts on a Monday and ends on a Sunday: exactly four weeks.
    expect(visibleRange("month", "2027-02-17")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    // Dec 2026: Tue Dec 1 .. Thu Dec 31.
    expect(visibleRange("month", "2026-12-15")).toEqual({ from: "2026-11-30", to: "2027-01-03" });
    expect(daysBetween("2026-11-30", "2027-01-03")).toHaveLength(35);
  });

  it("gives the Monday-to-Sunday week for the week view", () => {
    expect(visibleRange("week", "2027-02-25")).toEqual({ from: "2027-02-22", to: "2027-02-28" });
    expect(visibleRange("week", "2027-02-28")).toEqual({ from: "2027-02-22", to: "2027-02-28" });
  });
});

describe("addMonths and stepAnchor", () => {
  it("crosses year boundaries", () => {
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-01");
    expect(addMonths("2027-01-31", -1)).toBe("2026-12-01");
    expect(addMonths("2027-03-10", -14)).toBe("2026-01-01");
  });

  it("moves by month or week, landing on today in the current month", () => {
    expect(stepAnchor("month", "2027-01-20", 1, "2026-12-15")).toBe("2027-02-01");
    expect(stepAnchor("month", "2027-01-20", -1, "2026-12-15")).toBe("2026-12-15");
    expect(stepAnchor("week", "2027-02-25", 1, "2026-12-15")).toBe("2027-03-04");
  });
});

describe("labels", () => {
  it("strips the course prefix the app adds to titles", () => {
    expect(shortTitle({ title: "[CS 220] Midterm 1", course: "CS 220" })).toBe("Midterm 1");
    expect(shortTitle({ title: "Study: [MATH 221] Midterm 2", course: "MATH 221" })).toBe("Study: Midterm 2");
    expect(shortTitle({ title: "Office hours", course: "CS 220" })).toBe("Office hours");
  });

  it("writes compact 12-hour times", () => {
    expect(compactClock(14 * 60)).toBe("2p");
    expect(compactClock(10 * 60 + 30)).toBe("10:30a");
    expect(compactClock(23 * 60 + 59)).toBe("11:59p");
    expect(compactClock(0)).toBe("12a");
    expect(compactClock(12 * 60)).toBe("12p");
  });
});

describe("placeEvents", () => {
  it("puts classes on the grid and assignments in the due row, by local day", () => {
    const lecture = ev({ start: "2027-02-25T19:00:00Z", end: "2027-02-25T20:15:00Z" }); // 2:00-3:15 PM EST
    const ps = ev({
      kind: "homework",
      title: "[CS 220] PS4",
      start: "2027-02-20T04:29:00Z", // 11:29 PM Feb 19 EST
      end: "2027-02-20T04:59:00Z", // 11:59 PM Feb 19 EST
    });
    const essay = ev({ kind: "project", title: "[WRIT 150] Essay", course: "WRIT 150", allDay: true, start: "2027-02-26", end: "2027-02-27" });
    const placed = placeEvents([lecture, ps, essay], tz);

    expect(placed.get("2027-02-25")).toEqual([{ event: lecture, day: "2027-02-25", banner: false, start: 14 * 60, end: 15 * 60 + 15 }]);
    // Due 11:59 PM local on the 19th, even though that is the 20th in UTC.
    expect(placed.get("2027-02-19")).toEqual([{ event: ps, day: "2027-02-19", banner: true, start: 23 * 60 + 59, end: 23 * 60 + 59 }]);
    expect(placed.get("2027-02-26")?.[0]).toMatchObject({ banner: true, start: -1 });
    expect(placed.has("2027-02-27")).toBe(false);
  });

  it("keeps exams on the time grid", () => {
    const exam = ev({ kind: "exam", title: "[CS 220] Midterm 1", start: "2027-02-25T19:00:00Z", end: "2027-02-25T20:15:00Z" });
    expect(placeEvents([exam], tz).get("2027-02-25")?.[0]).toMatchObject({ banner: false, start: 840, end: 915 });
  });

  it("orders month cells with exams and projects first", () => {
    const lecture = ev({ start: "2027-02-25T14:00:00Z", end: "2027-02-25T15:00:00Z" });
    const quiz = ev({ kind: "quiz", title: "[CS 220] Quiz", start: "2027-02-25T22:00:00Z", end: "2027-02-25T22:30:00Z" });
    const exam = ev({ kind: "exam", title: "[CS 220] Midterm", start: "2027-02-25T19:00:00Z", end: "2027-02-25T20:15:00Z" });
    const order = [...placeEvents([lecture, quiz, exam], tz).get("2027-02-25")!].sort(monthCellOrder).map((p) => p.event.kind);
    expect(order).toEqual(["exam", "quiz", "lecture"]);
  });
});

describe("hourBounds", () => {
  it("uses the study window, widened for early or late classes", () => {
    expect(hourBounds([], "09:00", "22:00")).toEqual({ startHour: 9, endHour: 22 });
    const early = { banner: false, start: 8 * 60, end: 8 * 60 + 50 } as never;
    const dueLate = { banner: true, start: 23 * 60 + 59, end: 23 * 60 + 59 } as never;
    expect(hourBounds([early, dueLate], "09:00", "22:00")).toEqual({ startHour: 8, endHour: 22 });
  });
});

describe("packColumns", () => {
  it("lays overlapping events side by side and resets after a gap", () => {
    const a = { id: "a", start: 600, end: 690 };
    const b = { id: "b", start: 630, end: 660 };
    const c = { id: "c", start: 665, end: 700 }; // overlaps a only; reuses b's column
    const d = { id: "d", start: 720, end: 780 }; // after the group
    const out = packColumns([d, c, b, a]);
    const by = Object.fromEntries(out.map((p) => [p.item.id, [p.column, p.columns]]));
    expect(by).toEqual({ a: [0, 2], b: [1, 2], c: [1, 2], d: [0, 1] });
  });
});
