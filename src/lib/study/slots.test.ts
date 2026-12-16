import { describe, expect, it } from "vitest";
import { localParts, zonedInstant } from "@/lib/time";
import { DEFAULT_PREFS } from "@/lib/types";
import { findStudySlots, freeGaps, type Interval, mergeIntervals } from "./slots";

const NY = "America/New_York";
const at = (date: string, time: string, tz = NY) => zonedInstant(date, time, tz);
const iso = (ms: number) => new Date(ms).toISOString();
const block = (date: string, time: string, tz = NY): Interval => {
  const start = at(date, time, tz);
  return { start, end: start + 3_600_000 };
};

describe("mergeIntervals / freeGaps", () => {
  it("merges overlapping and touching intervals", () => {
    expect(
      mergeIntervals([
        { start: 5, end: 8 },
        { start: 1, end: 3 },
        { start: 3, end: 4 },
        { start: 7, end: 10 },
      ]),
    ).toEqual([
      { start: 1, end: 4 },
      { start: 5, end: 10 },
    ]);
  });

  it("finds gaps inside a window", () => {
    expect(freeGaps({ start: 0, end: 100 }, [{ start: 10, end: 20 }, { start: 50, end: 120 }])).toEqual([
      { start: 0, end: 10 },
      { start: 20, end: 50 },
    ]);
  });
});

describe("findStudySlots", () => {
  const base = { prefs: DEFAULT_PREFS, timeZone: NY, now: at("2027-02-10", "12:00") };

  it("places one block per day at the preferred time on the 3 days before", () => {
    const { slots, skippedDays } = findStudySlots({ ...base, busy: [], deadline: at("2027-02-18", "10:00") });
    expect(slots).toEqual([block("2027-02-15", "16:00"), block("2027-02-16", "16:00"), block("2027-02-17", "16:00")]);
    expect(skippedDays).toEqual([]);
  });

  it("moves around busy time and keeps the buffer", () => {
    const busy = [{ start: at("2027-02-16", "15:30"), end: at("2027-02-16", "17:30") }];
    const { slots } = findStudySlots({ ...base, busy, deadline: at("2027-02-18", "10:00") });
    // Padded busy is 15:15-17:45; 14:00 and 18:00 are equally close, earlier wins.
    expect(slots[1]).toEqual(block("2027-02-16", "14:00"));
  });

  it("reports a fully booked day and falls back to the deadline day", () => {
    const busy = [{ start: at("2027-02-17", "08:00"), end: at("2027-02-17", "23:00") }];
    const { slots, skippedDays } = findStudySlots({ ...base, busy, deadline: at("2027-02-18", "18:00") });
    expect(skippedDays).toEqual(["2027-02-17"]);
    expect(slots).toEqual([block("2027-02-15", "16:00"), block("2027-02-16", "16:00"), block("2027-02-18", "16:00")]);
  });

  it("does not use the deadline day when there is no room before the deadline", () => {
    const busy = [{ start: at("2027-02-17", "08:00"), end: at("2027-02-17", "23:00") }];
    const { slots } = findStudySlots({ ...base, busy, deadline: at("2027-02-18", "10:00") });
    expect(slots).toHaveLength(2);
    expect(slots.every((s) => s.end <= at("2027-02-18", "09:45"))).toBe(true);
  });

  it("handles an exam added late: skips past days, never schedules in the past", () => {
    const now = at("2027-02-17", "20:00");
    const { slots, skippedDays } = findStudySlots({ ...base, now, busy: [], deadline: at("2027-02-18", "18:00") });
    expect(skippedDays).toEqual(["2027-02-15", "2027-02-16"]);
    expect(slots).toEqual([block("2027-02-17", "20:30"), block("2027-02-18", "14:30"), block("2027-02-18", "16:00")]);
    expect(slots.every((s) => s.start >= now + 30 * 60_000)).toBe(true);
  });

  it("supports several blocks per day without overlap", () => {
    const prefs = { ...DEFAULT_PREFS, blocksPerDay: 2 };
    const { slots } = findStudySlots({ ...base, prefs, busy: [], deadline: at("2027-02-18", "10:00") });
    expect(slots).toHaveLength(6);
    for (let i = 1; i < slots.length; i++) expect(slots[i].start).toBeGreaterThanOrEqual(slots[i - 1].end + 15 * 60_000);
  });

  it("keeps blocks for two exams from colliding when earlier blocks are passed as busy", () => {
    const first = findStudySlots({ ...base, busy: [], deadline: at("2027-02-18", "10:00") });
    const second = findStudySlots({ ...base, busy: first.slots, deadline: at("2027-02-18", "15:00") });
    for (const a of second.slots) {
      for (const b of first.slots) expect(a.end <= b.start || a.start >= b.end).toBe(true);
    }
    expect(second.slots).toHaveLength(3);
  });

  it("uses local wall-clock time across a DST change", () => {
    // DST in the US starts on Sunday 2027-03-14.
    const { slots } = findStudySlots({ ...base, now: at("2027-03-01", "09:00"), busy: [], deadline: at("2027-03-16", "12:00") });
    expect(slots.map((s) => iso(s.start))).toEqual([
      "2027-03-13T21:00:00.000Z", // 16:00 EST
      "2027-03-14T20:00:00.000Z", // 16:00 EDT
      "2027-03-15T20:00:00.000Z",
    ]);
  });

  it("snaps to :00/:30 local time in half-hour offset zones", () => {
    const tz = "Asia/Kolkata";
    const busy = [{ start: at("2027-02-16", "15:10", tz), end: at("2027-02-16", "17:20", tz) }];
    const { slots } = findStudySlots({
      ...base,
      timeZone: tz,
      now: at("2027-02-10", "12:00", tz),
      busy,
      deadline: at("2027-02-18", "10:00", tz),
    });
    for (const s of slots) expect(localParts(s.start, tz).minutes % 30).toBe(0);
    // Padded busy is 14:55-17:35: 13:30 is 2.5h from 16:00, 18:00 only 2h.
    expect(slots[1]).toEqual(block("2027-02-16", "18:00", tz));
  });
});
