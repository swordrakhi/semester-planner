import { describe, expect, it } from "vitest";
import { dailyMinutes, sessionFlags } from "./checks";
import { emailBody, emailSubject, mailtoLink, recipients } from "./email";
import { endRecurrence, firstOccurrence, oneOffEvent, sessionCompleted, slotFromSeries, slotLabel, untilFromSeries, weeklySeriesEvent } from "./schedule";
import type { SessionLog, Student } from "./schema";
import {
  buildRow,
  columnLetter,
  fieldForHeader,
  findLayout,
  logValues,
  nextRowIndex,
  nextSessionNumber,
  safeCell,
  spreadsheetIdFromUrl,
  tabRef,
} from "./tracker";

const SC_HEADERS = [
  "Date",
  "Session #",
  "Punctuality",
  "HW Assigned",
  "HW Completed",
  "Materials Used",
  "Concepts / Strategies Covered",
  "Test Data",
  "Engagement & Behavior",
  "Motivation Concerns",
  "Weak Points / Patterns",
  "Next-Session Focus",
  "Summary Email Sent",
];

const log: SessionLog = {
  date: "2027-01-12",
  sessionNo: 3,
  punctuality: "On time",
  hwAssigned: "1 hr portal daily",
  hwCompleted: "Yes",
  materials: "Math eval slides",
  concepts: "Linear equations",
  testData: "",
  engagement: "Focused",
  motivation: "",
  weakPoints: "Rushes word problems",
  nextFocus: "English review",
};

describe("tracker headers", () => {
  it("matches a standard tracker's columns exactly", () => {
    const layout = findLayout([SC_HEADERS])!;
    expect(layout.headerRow).toBe(0);
    expect(Object.keys(layout.columns)).toHaveLength(13);
    expect(layout.columns.engagement).toBe(8);
    expect(layout.columns.sessionNo).toBe(1);
    expect(layout.unknown).toEqual([]);
  });

  it("tolerates a title row, renamed and extra columns", () => {
    const rows = [
      ["Jordan Lee – Tracker"],
      [],
      ["Session", "Date of session", "Homework assigned", "homework done", "Parent notes", "Next session"],
    ];
    const layout = findLayout(rows)!;
    expect(layout.headerRow).toBe(2);
    expect(layout.columns).toEqual({ sessionNo: 0, date: 1, hwAssigned: 2, hwCompleted: 3, nextFocus: 5 });
    expect(layout.unknown).toEqual(["Parent notes"]);
  });

  it("needs at least three known columns", () => {
    expect(findLayout([["Name", "Grade", "Date"]])).toBeNull();
    expect(fieldForHeader("Engagement and behaviour")).toBe("engagement");
    expect(fieldForHeader("Session No.")).toBe("sessionNo");
  });
});

describe("next row and session number", () => {
  const layout = findLayout([SC_HEADERS])!;

  it("goes after the last row with content, ignoring pre-filled session numbers", () => {
    const rows = [SC_HEADERS, ["1/5/2027", "1", "On time"], ["1/8/2027", "2", "Late 5 min"], ["", "3"], ["", "4"]];
    expect(nextRowIndex(rows, layout)).toBe(3);
    expect(nextSessionNumber(rows, layout)).toBe(3);
  });

  it("starts at session 1 on an empty tracker", () => {
    expect(nextRowIndex([SC_HEADERS], layout)).toBe(1);
    expect(nextSessionNumber([SC_HEADERS], layout)).toBe(1);
  });

  it("counts rows when session numbers are missing", () => {
    const rows = [SC_HEADERS, ["1/5/2027", "", "On time"], ["1/8/2027", "", "On time"]];
    expect(nextSessionNumber(rows, layout)).toBe(3);
  });
});

describe("descriptive tracker layout", () => {
  // Same shape as the real trackers: an info block above, long headers, an example row, pre-filled session numbers.
  const header = [
    "Session #",
    "Date",
    "Punctuality",
    " Previous Homework Completed? (Y/N)",
    "Subject Area/What Was Covered+ Material Used",
    "Homework Assigned",
    "Notes From Session/Tutor Feedback. Did the Student show up on time? Overall Engagement?",
    "Email Summary + Next Session Focus SENT (CC team, Student and Parent)",
  ];
  const rows = [
    ["Student Tracker instructions can be found in the Tutor Training"],
    ["Tutor Name", "Short Intro Text", "Grade", "Student Full Name", "Parent Name", "Signup Starting Score Provided", "1st Session Start Date", "Target Score"],
    ["Tutor", "", "11th", "Student", "Parent", "990", "11/23/2026"],
    ["Test Date(s)", "1st Portal Practice Test", "2nd Portal (2-3 Weeks in)", "3rd Portal", "4th Portal"],
    [],
    [],
    header,
    ["EXAMPLE", "1/1/2001", "Student Joined Ontime or Early", "Partial: Incomplete", "Slides", "PDF", "Engaged", ""],
    ["1", "11/23/2026", "", "NA", "Intro", "Math 1 and 2", "Engaged", "Yes"],
    ["2", "11/30/2026", "On time", "Yes", "Math eval", "Portal", "Good", "Yes"],
    ["3"],
    ["4"],
  ];

  it("finds the session header under the info block, with combined columns", () => {
    const layout = findLayout(rows)!;
    expect(layout.headerRow).toBe(6);
    expect(layout.columns).toMatchObject({
      sessionNo: 0,
      date: 1,
      punctuality: 2,
      hwCompleted: 3,
      concepts: 4,
      materials: 4,
      hwAssigned: 5,
      engagement: 6,
      weakPoints: 6,
      emailSent: 7,
    });
    expect(layout.columns.nextFocus).toBeUndefined();
  });

  it("uses the pre-filled session number of the next row", () => {
    const layout = findLayout(rows)!;
    expect(nextRowIndex(rows, layout)).toBe(10);
    expect(nextSessionNumber(rows, layout)).toBe(3);
  });

  it("skips a reminder banner row", () => {
    const layout = findLayout(rows)!;
    const withBanner = [...rows.slice(0, 10), ["Assign 2nd Practice Test and Record Above!"], ["3"]];
    expect(nextRowIndex(withBanner, layout)).toBe(11);
    expect(nextSessionNumber(withBanner, layout)).toBe(3);
  });

  it("combines fields that share a column", () => {
    const layout = findLayout(rows)!;
    const values = logValues({ ...log, engagement: "Focused", weakPoints: "Rushes word problems", testData: "", motivation: "" }, "");
    const { startCol, cells } = buildRow(rows[10], layout, values);
    expect(startCol).toBe(0);
    expect(cells[4]).toBe(`Covered: ${log.concepts}\nMaterials: ${log.materials}`);
    expect(cells[6]).toBe("Engagement: Focused\nWeak points: Rushes word problems");
    expect(cells[7]).toBe("");
  });
});

describe("row building", () => {
  it("fills known columns, keeps unknown ones, and marks blanks", () => {
    const layout = findLayout([["Date", "Session #", "Tutor initials", "Punctuality", "HW Assigned"]])!;
    const row = buildRow(["", "", "MK"], layout, logValues({ ...log, punctuality: "" }, "Pending"));
    expect(row.startCol).toBe(0);
    expect(row.cells).toEqual(["1/12/2027", "3", "MK", "—", "1 hr portal daily"]);
  });

  it("defaults motivation concerns to None and guards formulas", () => {
    expect(logValues(log, "Pending").motivation).toBe("None");
    expect(safeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(safeCell("-3 on math")).toBe("'-3 on math");
    expect(safeCell("Fine")).toBe("Fine");
  });

  it("formats sheet references", () => {
    expect(columnLetter(0)).toBe("A");
    expect(columnLetter(25)).toBe("Z");
    expect(columnLetter(26)).toBe("AA");
    expect(tabRef("Sam's tracker")).toBe("'Sam''s tracker'");
    expect(spreadsheetIdFromUrl("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0")).toBe(
      "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
    );
    expect(spreadsheetIdFromUrl("https://example.com")).toBeNull();
  });
});

describe("session checks", () => {
  it("reads daily homework time", () => {
    expect(dailyMinutes("30 min portal a day")).toBe(30);
    expect(dailyMinutes("1 hr daily")).toBe(60);
    expect(dailyMinutes("1.5 hours of sets")).toBe(90);
    expect(dailyMinutes("2 math sets")).toBeNull();
  });

  it("flags light homework and an off-order next session", () => {
    expect(sessionFlags({ sessionNo: 5, hwAssigned: "1 hr portal daily", nextFocus: "Geometry" })).toEqual([]);
    expect(sessionFlags({ sessionNo: 5, hwAssigned: "30 min portal", nextFocus: "Geometry" })[0]).toMatch(/30 minutes/);
    expect(sessionFlags({ sessionNo: 5, hwAssigned: "—", nextFocus: "" })[0]).toMatch(/No homework/);
    expect(sessionFlags({ sessionNo: 1, hwAssigned: "1 hr daily", nextFocus: "English eval" })).toEqual([]);
    expect(sessionFlags({ sessionNo: 1, hwAssigned: "1 hr daily", nextFocus: "Math review" })[0]).toMatch(/English eval/);
    expect(sessionFlags({ sessionNo: 2, hwAssigned: "1 hr daily", nextFocus: "Math review" })[0]).toMatch(/Bluebook/);
  });
});

describe("summary email", () => {
  const draft = { workedOn: "Linear equations", progress: "Solved 8/10", areasToImprove: ["Reading the question", "Units"], homework: "Portal set 4", nextSteps: "English review", closing: "Sam was focused today." };

  it("builds subject and body", () => {
    expect(emailSubject("Sam Lee", "2027-01-12")).toBe("Sam Lee — Session Summary 1/12");
    const body = emailBody(draft, { parentName: "Dana Lee", settings: { signOffName: "Alex Tutor", businessName: "Acme Tutoring" } });
    expect(body.startsWith("Hi Dana,")).toBe(true);
    expect(body).toContain("- Reading the question\n- Units");
    expect(body).toContain("Sam was focused today. I'm confident we'll keep making progress");
    expect(body.endsWith("Alex Tutor\nAcme Tutoring")).toBe(true);
  });

  it("builds recipients and a mailto link", () => {
    const r = recipients({ parentEmail: "p@example.com", studentEmail: "", teamEmail: "team@example.com" });
    expect(r).toEqual({ to: ["p@example.com"], cc: ["team@example.com"] });
    const link = mailtoLink(r.to, r.cc, "A & B", "line1\nline2");
    expect(link).toBe("mailto:p%40example.com?cc=team%40example.com&subject=A%20%26%20B&body=line1%0D%0Aline2");
  });
});

describe("tutoring schedule", () => {
  const student: Student = {
    id: "s1",
    name: "Sam Lee",
    parentName: "",
    parentEmail: "",
    studentEmail: "",
    trackerUrl: "",
    trackerTab: "",
    colorId: "7",
    sessionMinutes: 90,
    location: "Zoom",
    notes: "",
    seriesId: "",
    active: true,
  };

  it("starts a weekly series on the first matching weekday", () => {
    // 2027-01-12 is a Tuesday.
    expect(firstOccurrence("2027-01-12", ["TH"])).toBe("2027-01-14");
    expect(firstOccurrence("2027-01-12", ["TU", "TH"])).toBe("2027-01-12");
    const event = weeklySeriesEvent(student, { days: ["TH", "TU"], start: "18:00", from: "2027-01-10", until: "" }, "America/Chicago");
    expect(event.start).toEqual({ dateTime: "2027-01-12T18:00:00", timeZone: "America/Chicago" });
    expect(event.end).toEqual({ dateTime: "2027-01-12T19:30:00", timeZone: "America/Chicago" });
    expect(event.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=TU,TH"]);
    expect(event.extendedProperties?.private).toMatchObject({ acad: "1", kind: "tutoring", student: "s1" });
  });

  it("round-trips slots and ends series", () => {
    expect(slotFromSeries(["RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270530T045959Z"], "2027-01-12", "18:00")).toEqual({ days: ["TU", "TH"], start: "18:00" });
    expect(untilFromSeries(["RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270530T045959Z"])).toBe("2027-05-30");
    expect(endRecurrence(["RRULE:FREQ=WEEKLY;BYDAY=TU"], "2027-02-01", "UTC")).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270201T235959Z"]);
    expect(slotLabel({ days: ["TH", "TU"], start: "18:30" })).toBe("Tue & Thu at 6:30 PM");
    expect(oneOffEvent(student, "2027-01-15", "23:30", 60, "UTC").end).toEqual({ dateTime: "2027-01-16T00:30:00", timeZone: "UTC" });
  });
});

describe("sessionCompleted", () => {
  it("counts a logged session or one marked complete, and undoing it", () => {
    expect(sessionCompleted({ kind: "tutoring", student: "a1" })).toBe(false);
    expect(sessionCompleted({ kind: "tutoring", student: "a1", logged: "4", logRow: "6" })).toBe(true);
    expect(sessionCompleted({ kind: "tutoring", student: "a1", done: "1" })).toBe(true);
    expect(sessionCompleted({ kind: "tutoring", student: "a1", done: "0" })).toBe(false);
    // Logged stays done even if a mark-complete is undone.
    expect(sessionCompleted({ kind: "tutoring", student: "a1", logged: "4", done: "0" })).toBe(true);
  });
});
