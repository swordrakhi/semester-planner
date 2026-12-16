import { describe, expect, it } from "vitest";
import { applyClassTimeToExams, classMeetingOn, examReplacedDates } from "./classTime";
import type { ExtractedSyllabus } from "./schema";
import { SyllabusImportSchema } from "./schema";
import { syllabusToEvents } from "./toEvents";

const lecture = { kind: "lecture" as const, days: ["TU" as const, "TH" as const], startTime: "14:00", endTime: "15:15", location: null, needsReview: false, note: null };
const lab = { kind: "lab" as const, days: ["TH" as const], startTime: "09:00", endTime: "11:50", location: null, needsReview: false, note: null };

function syllabus(deadlines: ExtractedSyllabus["deadlines"], extra: Partial<ExtractedSyllabus> = {}): ExtractedSyllabus {
  return {
    course: { code: "BIO 110", title: "Biology", termStart: "2027-01-19", termEnd: "2027-05-07" },
    meetings: [lab, lecture],
    deadlines,
    noClassDates: [],
    warnings: [],
    ...extra,
  };
}

const exam = (title: string, date: string, time: string | null = null) => ({
  kind: "exam" as const,
  title,
  date,
  time,
  endTime: null,
  needsReview: false,
  note: null,
});

describe("classMeetingOn", () => {
  it("prefers the lecture over a lab on the same day", () => {
    expect(classMeetingOn([lab, lecture], "2027-02-25")?.kind).toBe("lecture"); // Thursday
  });
  it("returns null on a day without class", () => {
    expect(classMeetingOn([lab, lecture], "2027-02-24")).toBeNull(); // Wednesday
  });
});

describe("applyClassTimeToExams", () => {
  it("puts a date-only midterm in the class slot and flags it for review", () => {
    const out = applyClassTimeToExams(syllabus([exam("Midterm 1", "2027-02-25")]));
    expect(out.deadlines[0]).toMatchObject({ time: "14:00", endTime: "15:15", needsReview: true });
    expect(out.deadlines[0].note).toMatch(/Assumed during class/);
  });

  it("leaves finals, stated times, non-class days and no-class dates alone", () => {
    const out = applyClassTimeToExams(
      syllabus(
        [
          exam("Final Exam", "2027-04-29"),
          exam("Midterm 2", "2027-03-25", "19:00"),
          exam("Take-home exam", "2027-03-24"),
          exam("Midterm 3", "2027-03-18"),
        ],
        { noClassDates: [{ date: "2027-03-18", reason: "Spring break" }] },
      ),
    );
    expect(out.deadlines.map((d) => d.time)).toEqual([null, "19:00", null, null]);
  });

  it("ignores exams outside the term", () => {
    const out = applyClassTimeToExams(syllabus([exam("Midterm", "2027-05-13")]));
    expect(out.deadlines[0].time).toBeNull();
  });
});

describe("examReplacedDates", () => {
  it("finds the class occurrences an exam overlaps", () => {
    const exams = [
      { kind: "exam", date: "2027-02-25", time: "14:00", endTime: "15:15" }, // in class
      { kind: "exam", date: "2027-03-04", time: "19:00", endTime: "21:00" }, // evening: class still meets
      { kind: "homework", date: "2027-03-09", time: "14:00", endTime: null }, // not an exam
    ];
    expect(examReplacedDates(lecture, exams, 75)).toEqual(["2027-02-25"]);
    expect(examReplacedDates(lab, exams, 75)).toEqual([]);
  });

  it("drops the lecture on the midterm day in the generated recurrence", () => {
    const parsed = SyllabusImportSchema.parse({
      course: { code: "BIO 110", title: "Biology", termStart: "2027-01-19", termEnd: "2027-05-07" },
      meetings: [{ kind: "lecture", days: ["TU", "TH"], startTime: "14:00", endTime: "15:15", location: null }],
      deadlines: [{ kind: "exam", title: "Midterm 1", date: "2027-02-25", time: "14:00", endTime: "15:15" }],
      noClassDates: ["2027-03-16"],
    });
    const [lectureDraft] = syllabusToEvents(parsed, { timeZone: "America/Chicago", colorId: "10" });
    expect(lectureDraft.body.recurrence?.[1]).toBe("EXDATE;TZID=America/Chicago:20270225T140000,20270316T140000");
  });
});
