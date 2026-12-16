import { describe, expect, it } from "vitest";
import type { AppEvent, EventKind } from "@/lib/types";
import { computeRadar, panicLevel } from "./workload";

const NY = "America/New_York";

let n = 0;
function ev(kind: EventKind, start: string, end: string, extra: Partial<AppEvent> = {}): AppEvent {
  const allDay = start.length === 10;
  return {
    id: `e${n++}`,
    recurringEventId: null,
    title: `${kind} ${n}`,
    course: "CS 101",
    kind,
    colorId: "9",
    start,
    end,
    allDay,
    studyFor: null,
    location: null,
    htmlLink: null,
    ...extra,
  };
}

// Wednesday 2027-02-10, 10:00 EST.
const NOW = Date.parse("2027-02-10T15:00:00Z");

describe("panicLevel", () => {
  it("classifies load", () => {
    expect(panicLevel(0, 0, 3)).toBe("calm");
    expect(panicLevel(2, 0, 3)).toBe("calm");
    expect(panicLevel(1, 1, 3)).toBe("busy");
    expect(panicLevel(5, 2, 3)).toBe("busy");
    expect(panicLevel(6, 0, 3)).toBe("panic");
    expect(panicLevel(3, 3, 3)).toBe("panic");
  });
});

describe("computeRadar", () => {
  const events = [
    ev("homework", "2027-02-09T23:29:00-05:00", "2027-02-09T23:59:00-05:00"), // yesterday: not due
    ev("homework", "2027-02-10", "2027-02-11"), // all-day today: due 23:59
    ev("exam", "2027-02-12T14:00:00-05:00", "2027-02-12T15:15:00-05:00", { course: "MATH 221", colorId: "11" }),
    ev("project", "2027-02-16T23:29:00-05:00", "2027-02-16T23:59:00-05:00"), // day 7 of the window
    ev("quiz", "2027-02-17T09:00:00-05:00", "2027-02-17T09:30:00-05:00"), // day 8: outside
    ev("lecture", "2027-02-11T10:00:00-05:00", "2027-02-11T11:15:00-05:00"),
    ev("study", "2027-02-11T16:00:00-05:00", "2027-02-11T17:00:00-05:00"),
    // A heavy week: three majors in the week of Monday 2027-03-01.
    ev("exam", "2027-03-01T10:00:00-05:00", "2027-03-01T11:15:00-05:00"),
    ev("exam", "2027-03-03T10:00:00-05:00", "2027-03-03T11:15:00-05:00", { course: "MATH 221" }),
    ev("project", "2027-03-07", "2027-03-08", { course: "WRIT 150" }), // Sunday: same week
    ev("homework", "2027-03-08", "2027-03-09"), // Monday: next week
  ];

  const radar = computeRadar(events, NOW, NY, 3);

  it("counts deadlines due in the next 7 days, excluding classes, study blocks and past items", () => {
    expect(radar.dueNext7.map((i) => i.kind)).toEqual(["homework", "exam", "project"]);
    expect(radar.majorsNext7).toBe(2);
    expect(radar.level).toBe("busy");
  });

  it("buckets the 7 days starting today", () => {
    expect(radar.days.map((d) => d.day)).toEqual([
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
      "2027-02-13",
      "2027-02-14",
      "2027-02-15",
      "2027-02-16",
    ]);
    expect(radar.days.map((d) => d.count)).toEqual([1, 0, 1, 0, 0, 0, 1]);
  });

  it("groups by course", () => {
    expect(radar.byCourse).toEqual([
      { course: "CS 101", colorId: "9", count: 2 },
      { course: "MATH 221", colorId: "11", count: 1 },
    ]);
  });

  it("builds Monday-Sunday weeks and flags heavy ones", () => {
    expect(radar.weeks.map((w) => w.weekStart)).toEqual(["2027-02-08", "2027-02-15", "2027-02-22", "2027-03-01", "2027-03-08"]);
    const march = radar.weeks[3];
    expect(march.majors).toBe(3);
    expect(march.heavy).toBe(true);
    expect(radar.weeks[4].deadlines).toBe(1);
    expect(radar.weeks[0].isCurrent).toBe(true);
    expect(radar.heavyWeeksAhead).toBe(1);
  });

  it("returns panic for a crowded week", () => {
    const crowded = Array.from({ length: 6 }, (_, i) => ev("homework", `2027-02-1${i + 1}`, `2027-02-1${i + 2}`));
    expect(computeRadar(crowded, NOW, NY, 3).level).toBe("panic");
  });

  it("handles no events", () => {
    const empty = computeRadar([], NOW, NY, 3);
    expect(empty.level).toBe("calm");
    expect(empty.weeks).toEqual([]);
  });
});
