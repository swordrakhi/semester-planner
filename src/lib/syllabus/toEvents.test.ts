import { describe, expect, it } from "vitest";
import { SyllabusImportSchema } from "./schema";
import { deadlineToEvent, firstMeetingDate, meetingToEvent, syllabusToEvents } from "./toEvents";

const ctx = { timeZone: "America/New_York", colorId: "9" };

describe("firstMeetingDate", () => {
  it("finds the first class day on or after the term start", () => {
    expect(firstMeetingDate("2027-01-19", ["MO", "WE"])).toBe("2027-01-20"); // Tue -> Wed
    expect(firstMeetingDate("2027-01-18", ["MO", "WE"])).toBe("2027-01-18"); // Mon itself
    expect(firstMeetingDate("2027-01-22", ["TU"])).toBe("2027-01-26"); // Fri -> next Tue
  });
});

describe("meetingToEvent", () => {
  const meeting = { kind: "lecture" as const, days: ["WE" as const, "MO" as const], startTime: "10:00", endTime: "11:15", location: "Hall 1" };

  it("builds a weekly recurring event starting on the first real class day", () => {
    const draft = meetingToEvent("CS 101", meeting, "2027-01-19", "2027-05-07", [], ctx)!;
    expect(draft.body.start).toEqual({ dateTime: "2027-01-20T10:00:00", timeZone: ctx.timeZone });
    expect(draft.body.end).toEqual({ dateTime: "2027-01-20T11:15:00", timeZone: ctx.timeZone });
    // 23:59:59 EDT on May 7 is 03:59:59Z on May 8.
    expect(draft.body.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270508T035959Z"]);
    expect(draft.body.summary).toBe("[CS 101] Lecture");
    expect(draft.body.colorId).toBe("9");
    expect(draft.body.extendedProperties?.private).toMatchObject({ acad: "1", course: "CS 101", kind: "lecture" });
  });

  it("excludes no-class days that fall on meeting days", () => {
    const draft = meetingToEvent(
      "CS 101",
      meeting,
      "2027-01-19",
      "2027-05-07",
      ["2027-03-15", "2027-03-16", "2027-03-17", "2027-01-01", "2027-03-15"],
      ctx,
    )!;
    expect(draft.body.recurrence?.[1]).toBe("EXDATE;TZID=America/New_York:20270315T100000,20270317T100000");
  });

  it("returns null when the term ends before the first meeting", () => {
    expect(meetingToEvent("CS 101", { ...meeting, days: ["FR"] }, "2027-01-18", "2027-01-20", [], ctx)).toBeNull();
  });
});

describe("deadlineToEvent", () => {
  it("makes all-day, transparent events for undated-time deadlines", () => {
    const d = deadlineToEvent("CS 101", { kind: "homework", title: "PS 1", date: "2027-02-01", time: null, endTime: null }, ctx);
    expect(d.body.start).toEqual({ date: "2027-02-01" });
    expect(d.body.end).toEqual({ date: "2027-02-02" });
    expect(d.body.transparency).toBe("transparent");
  });

  it("gives exams a default 75-minute length", () => {
    const d = deadlineToEvent("CS 101", { kind: "exam", title: "Midterm", date: "2027-03-03", time: "14:00", endTime: null }, ctx);
    expect(d.body.start?.dateTime).toBe("2027-03-03T14:00:00");
    expect(d.body.end?.dateTime).toBe("2027-03-03T15:15:00");
    expect(d.body.transparency).toBe("opaque");
  });

  it("uses an exam's end time when it is after the start", () => {
    const d = deadlineToEvent("CS 101", { kind: "exam", title: "Final", date: "2027-05-10", time: "09:00", endTime: "12:00" }, ctx);
    expect(d.body.end?.dateTime).toBe("2027-05-10T12:00:00");
  });

  it("ends timed deadlines at the due time, crossing midnight if needed", () => {
    const late = deadlineToEvent("CS 101", { kind: "project", title: "P1", date: "2027-02-05", time: "23:59", endTime: null }, ctx);
    expect(late.body.start?.dateTime).toBe("2027-02-05T23:29:00");
    expect(late.body.end?.dateTime).toBe("2027-02-05T23:59:00");
    const early = deadlineToEvent("CS 101", { kind: "homework", title: "HW", date: "2027-02-05", time: "00:15", endTime: null }, ctx);
    expect(early.body.start?.dateTime).toBe("2027-02-04T23:45:00");
  });

  it("produces the same key for the same deadline regardless of title case", () => {
    const a = deadlineToEvent("CS 101", { kind: "exam", title: "Midterm 1", date: "2027-03-03", time: null, endTime: null }, ctx);
    const b = deadlineToEvent("CS 101", { kind: "exam", title: "midterm 1 ", date: "2027-03-03", time: "14:00", endTime: null }, ctx);
    expect(a.key).toBe(b.key);
  });
});

describe("syllabusToEvents", () => {
  it("validates input and drops duplicate deadlines", () => {
    const syllabus = SyllabusImportSchema.parse({
      course: { code: "  CS   101 ", title: "Intro", termStart: "2027-01-19", termEnd: "2027-05-07" },
      meetings: [{ kind: "lecture", days: ["MO", "WE"], startTime: "10:00", endTime: "11:15", location: null }],
      deadlines: [
        { kind: "exam", title: "Midterm", date: "2027-03-03", time: "14:00", endTime: null },
        { kind: "exam", title: "Midterm", date: "2027-03-03", time: "14:00", endTime: null },
      ],
      noClassDates: [],
    });
    expect(syllabus.course.code).toBe("CS 101");
    const drafts = syllabusToEvents(syllabus, ctx);
    expect(drafts.map((d) => d.kind)).toEqual(["lecture", "exam"]);
  });

  it("requires term dates when there are weekly meetings", () => {
    const result = SyllabusImportSchema.safeParse({
      course: { code: "CS 101", title: "", termStart: null, termEnd: null },
      meetings: [{ kind: "lecture", days: ["MO"], startTime: "10:00", endTime: "11:00", location: null }],
      deadlines: [],
      noClassDates: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects malformed dates and times", () => {
    const result = SyllabusImportSchema.safeParse({
      course: { code: "CS 101", title: "", termStart: null, termEnd: null },
      meetings: [],
      deadlines: [{ kind: "homework", title: "HW", date: "2027-02-30", time: "25:00", endTime: null }],
      noClassDates: [],
    });
    expect(result.success).toBe(false);
  });
});
