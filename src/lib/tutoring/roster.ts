import "server-only";
import { appendRow, createSpreadsheet, deleteRow, readValues, type Sheets, sheetInfo, writeRanges } from "@/lib/google/sheets";
import { HttpError } from "@/lib/http";
import type { Student, TutoringSettings } from "./schema";
import { columnLetter, tabRef } from "./tracker";

// The roster is a spreadsheet in the user's Drive: one row per student, plus settings.
export const ROSTER_TITLE = "Semester Planner – Tutoring";
const STUDENTS_TAB = "Students";
const SETTINGS_TAB = "Settings";
const WHAT = "your tutoring roster sheet";

const STUDENT_COLUMNS: { key: keyof Student; header: string }[] = [
  { key: "id", header: "ID" },
  { key: "name", header: "Name" },
  { key: "parentName", header: "Parent name" },
  { key: "parentEmail", header: "Parent email" },
  { key: "studentEmail", header: "Student email" },
  { key: "trackerUrl", header: "Tracker link" },
  { key: "trackerTab", header: "Tracker tab" },
  { key: "colorId", header: "Calendar color" },
  { key: "sessionMinutes", header: "Session length (min)" },
  { key: "location", header: "Location or meeting link" },
  { key: "seriesId", header: "Weekly series (set by the app)" },
  { key: "active", header: "Active" },
  { key: "notes", header: "Notes" },
];

const SETTING_ROWS: { key: keyof TutoringSettings; label: string }[] = [
  { key: "signOffName", label: "Email sign-off name" },
  { key: "businessName", label: "Business name" },
  { key: "teamEmail", label: "Team email (CC)" },
  { key: "satChecks", label: "SAT onboarding checks" },
];

export interface RosterStudent extends Student {
  /** 0-based row in the Students tab. */
  row: number;
}

export interface Roster {
  students: RosterStudent[];
  settings: TutoringSettings | null;
  /** Student field -> 0-based column in the Students tab. */
  columns: Map<keyof Student, number>;
}

export async function createRoster(api: Sheets): Promise<string> {
  return createSpreadsheet(api, ROSTER_TITLE, [
    { title: STUDENTS_TAB, header: STUDENT_COLUMNS.map((c) => c.header) },
    { title: SETTINGS_TAB, header: ["Setting", "Value"] },
  ]);
}

function studentFromRow(row: string[], index: Map<keyof Student, number>, rowNumber: number): RosterStudent | null {
  const get = (key: keyof Student) => {
    const col = index.get(key);
    return col === undefined ? "" : (row[col] ?? "").trim();
  };
  const id = get("id");
  const name = get("name");
  if (!id || !name) return null;
  const minutes = parseInt(get("sessionMinutes"), 10);
  return {
    row: rowNumber,
    id,
    name,
    parentName: get("parentName"),
    parentEmail: get("parentEmail"),
    studentEmail: get("studentEmail"),
    trackerUrl: get("trackerUrl"),
    trackerTab: get("trackerTab"),
    colorId: get("colorId"),
    sessionMinutes: Number.isFinite(minutes) && minutes >= 15 ? minutes : 60,
    location: get("location"),
    seriesId: get("seriesId"),
    active: !/^(no|false|0)$/i.test(get("active")),
    notes: get("notes"),
  };
}

export async function readRoster(api: Sheets, rosterId: string): Promise<Roster> {
  const [studentRows, settingRows] = await Promise.all([
    readValues(api, rosterId, tabRef(STUDENTS_TAB), WHAT),
    readValues(api, rosterId, tabRef(SETTINGS_TAB), WHAT),
  ]);
  const header = studentRows[0] ?? [];
  // Columns are found by header, so the user can reorder or add columns.
  const index = new Map<keyof Student, number>();
  STUDENT_COLUMNS.forEach((c, position) => {
    const found = header.findIndex((h) => h.trim().toLowerCase() === c.header.toLowerCase());
    index.set(c.key, found >= 0 ? found : position);
  });
  const students = studentRows
    .slice(1)
    .map((row, i) => studentFromRow(row, index, i + 1))
    .filter((s): s is RosterStudent => s !== null);

  const values = new Map(settingRows.slice(1).map((r) => [(r[0] ?? "").trim().toLowerCase(), (r[1] ?? "").trim()]));
  const value = (key: keyof TutoringSettings) => values.get(SETTING_ROWS.find((s) => s.key === key)!.label.toLowerCase()) ?? "";
  const signOffName = value("signOffName");
  const settings: TutoringSettings | null = signOffName
    ? { signOffName, businessName: value("businessName"), teamEmail: value("teamEmail"), satChecks: !/^(no|false|off|0)$/i.test(value("satChecks")) }
    : null;
  return { students, settings, columns: index };
}

function cellValue(student: Student, key: keyof Student): string {
  const v = student[key];
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v ?? "");
}

function studentCells(student: Student): string[] {
  return STUDENT_COLUMNS.map((c) => cellValue(student, c.key));
}

export async function addStudent(api: Sheets, rosterId: string, student: Student): Promise<void> {
  await appendRow(api, rosterId, STUDENTS_TAB, studentCells(student), WHAT);
}

/** Rewrite a student's cells, each in the column its header is in. */
export async function updateStudent(api: Sheets, rosterId: string, roster: Roster, student: RosterStudent): Promise<void> {
  const data = STUDENT_COLUMNS.map((c) => ({
    range: `${tabRef(STUDENTS_TAB)}!${columnLetter(roster.columns.get(c.key) ?? 0)}${student.row + 1}`,
    values: [[cellValue(student, c.key)]],
  }));
  await writeRanges(api, rosterId, data, WHAT);
}

export async function removeStudent(api: Sheets, rosterId: string, student: RosterStudent): Promise<void> {
  const info = await sheetInfo(api, rosterId, WHAT);
  const tab = info.tabs.find((t) => t.title === STUDENTS_TAB);
  if (!tab) throw new HttpError(409, "roster_changed", "The roster sheet's Students tab is missing.");
  await deleteRow(api, rosterId, tab.sheetId, student.row, WHAT);
}

export async function writeSettings(api: Sheets, rosterId: string, settings: TutoringSettings): Promise<void> {
  const rows = SETTING_ROWS.map((s) => {
    const v = settings[s.key];
    return [s.label, typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)];
  });
  await writeRanges(api, rosterId, [{ range: `${tabRef(SETTINGS_TAB)}!A2:B${rows.length + 1}`, values: rows }], WHAT);
}

export function sheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}
