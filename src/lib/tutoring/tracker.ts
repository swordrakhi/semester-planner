// Reading and filling a student's Google Sheet tracker. Pure: works on the
// cell values the Sheets API returns, so it can be unit-tested.
import type { NoteField, SessionLog } from "./schema";

export type TrackerField = NoteField | "date" | "sessionNo" | "emailSent";

export const TRACKER_FIELDS: { key: TrackerField; label: string; aliases: string[] }[] = [
  { key: "date", label: "Date", aliases: ["date", "session date", "date of session"] },
  { key: "sessionNo", label: "Session #", aliases: ["session #", "session", "session number", "session no", "#"] },
  { key: "punctuality", label: "Punctuality", aliases: ["punctuality", "on time", "attendance", "arrival"] },
  { key: "hwAssigned", label: "HW Assigned", aliases: ["hw assigned", "homework assigned", "hw given", "assigned hw", "assigned homework"] },
  { key: "hwCompleted", label: "HW Completed", aliases: ["hw completed", "homework completed", "hw done", "homework done", "hw complete"] },
  { key: "materials", label: "Materials Used", aliases: ["materials used", "materials", "resources used", "resources"] },
  {
    key: "concepts",
    label: "Concepts / Strategies Covered",
    aliases: ["concepts strategies covered", "concepts covered", "concepts", "strategies covered", "topics covered", "concepts strategies foundations covered"],
  },
  { key: "testData", label: "Test Data", aliases: ["test data", "scores", "practice test data", "diagnostic data", "test scores"] },
  { key: "engagement", label: "Engagement & Behavior", aliases: ["engagement behavior", "engagement", "behavior", "engagement behaviour"] },
  { key: "motivation", label: "Motivation Concerns", aliases: ["motivation concerns", "motivation", "commitment concerns", "motivation commitment concerns"] },
  { key: "weakPoints", label: "Weak Points / Patterns", aliases: ["weak points patterns", "weak points", "patterns", "weaknesses", "weak areas"] },
  { key: "nextFocus", label: "Next-Session Focus", aliases: ["next session focus", "next focus", "next session", "focus next session"] },
  { key: "emailSent", label: "Summary Email Sent", aliases: ["summary email sent", "email sent", "summary sent", "summary email"] },
];

export const TRACKER_LABEL: Record<TrackerField, string> = Object.fromEntries(TRACKER_FIELDS.map((f) => [f.key, f.label])) as Record<TrackerField, string>;

/** Lowercase letters and digits only, with "&"/"and" dropped: "Engagement & Behavior" -> "engagementbehavior". */
export function normalizeHeader(text: string): string {
  return text
    .toLowerCase()
    .replace(/&|\band\b/g, " ")
    .replace(/#/g, " hash ")
    .replace(/[^a-z0-9]+/g, "")
    .replace(/hash$/, "#");
}

const ALIAS_TO_FIELD = new Map<string, TrackerField>();
for (const field of TRACKER_FIELDS) {
  for (const alias of field.aliases) {
    const key = normalizeHeader(alias);
    if (key && !ALIAS_TO_FIELD.has(key)) ALIAS_TO_FIELD.set(key, field.key);
  }
}

/**
 * Long, descriptive headers ("Notes From Session/Tutor Feedback. Did the Student
 * show up on time? Overall Engagement?") are matched by what they contain. One
 * column can hold several fields; the first rule that matches wins.
 */
const CONTAINS_RULES: { test: RegExp; fields: TrackerField[] }[] = [
  { test: /emailsummary|summaryemail|emailsent|summarysent/, fields: ["emailSent"] },
  { test: /notesfromsession|sessionnotes|tutorfeedback|feedback|^notes/, fields: ["engagement", "testData", "motivation", "weakPoints"] },
  { test: /(covered|concepts|topics).*material|material.*(covered|concepts|topics)/, fields: ["concepts", "materials"] },
  { test: /(homework|hw)(was)?(completed|complete|done)/, fields: ["hwCompleted"] },
  { test: /(homework|hw)(was)?(assigned|given)/, fields: ["hwAssigned"] },
  { test: /whatwascovered|covered/, fields: ["concepts"] },
  { test: /nextsessionfocus|nextfocus/, fields: ["nextFocus"] },
  { test: /punctuality/, fields: ["punctuality"] },
];

/** The fields a header cell holds: usually one, sometimes several, often none. */
export function fieldsForHeader(text: string): TrackerField[] {
  const key = normalizeHeader(text);
  if (!key) return [];
  const exact = ALIAS_TO_FIELD.get(key);
  if (exact) return [exact];
  return CONTAINS_RULES.find((r) => r.test.test(key))?.fields ?? [];
}

export function fieldForHeader(text: string): TrackerField | null {
  return fieldsForHeader(text)[0] ?? null;
}

export interface TrackerLayout {
  /** 0-based index of the header row in the values grid. */
  headerRow: number;
  columns: Partial<Record<TrackerField, number>>;
  /** Header cells that matched nothing (kept blank when writing). */
  unknown: string[];
}

/** The row in the first 10 that matches the most known columns (at least 3). */
export function findLayout(rows: string[][]): TrackerLayout | null {
  let best: TrackerLayout | null = null;
  let bestCount = 0;
  rows.slice(0, 10).forEach((row, index) => {
    const columns: Partial<Record<TrackerField, number>> = {};
    const unknown: string[] = [];
    let matched = 0;
    row.forEach((cell, col) => {
      if (!cell?.trim()) return;
      const fields = fieldsForHeader(cell).filter((f) => columns[f] === undefined);
      if (fields.length === 0) {
        unknown.push(cell.trim());
        return;
      }
      matched++;
      for (const f of fields) columns[f] = col;
    });
    const count = matched;
    if (count >= 3 && count > bestCount) {
      best = { headerRow: index, columns, unknown };
      bestCount = count;
    }
  });
  return best;
}

/** Text in the session-number column that isn't a number, like a reminder banner. */
const isBanner = (cell: string | undefined) => Boolean(cell?.trim()) && !/^\d+$/.test(cell!.trim());

const filled = (row: string[] | undefined, col: number | undefined) => col !== undefined && Boolean(row?.[col]?.trim());

/**
 * Where the next session goes: the row after the last one with any content
 * other than the session number (trackers often have numbers pre-filled).
 */
export function nextRowIndex(rows: string[][], layout: TrackerLayout): number {
  const contentCols = Object.entries(layout.columns)
    .filter(([field]) => field !== "sessionNo")
    .map(([, col]) => col as number);
  let last = layout.headerRow;
  for (let r = layout.headerRow + 1; r < rows.length; r++) {
    if (contentCols.some((c) => filled(rows[r], c))) last = r;
  }
  // Skip banner rows ("Assign 2nd Practice Test…") written across the session-number column.
  const numCol = layout.columns.sessionNo;
  let next = last + 1;
  while (numCol !== undefined && next < rows.length && isBanner(rows[next]?.[numCol])) next++;
  return next;
}

/**
 * The number for the next session: the one pre-filled in the next row if there
 * is one, else one more than the highest logged, else logged rows plus one.
 */
export function nextSessionNumber(rows: string[][], layout: TrackerLayout): number {
  const end = nextRowIndex(rows, layout);
  const col = layout.columns.sessionNo;
  const num = (r: number) => (col !== undefined ? Number((rows[r]?.[col] ?? "").trim()) : NaN);
  const prefilled = num(end);
  if (Number.isInteger(prefilled) && prefilled > 0) return prefilled;
  let max = 0;
  for (let r = layout.headerRow + 1; r < end; r++) {
    const n = num(r);
    if (Number.isInteger(n) && n > 0) max = Math.max(max, n);
  }
  return max > 0 ? max + 1 : end - layout.headerRow;
}

/** Text that a spreadsheet would read as a formula gets a leading apostrophe. */
export function safeCell(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

/** M/D/YYYY, the way people type dates into Sheets. */
export function sheetDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${m}/${d}/${y}`;
}

export function logValues(log: SessionLog, emailSent: string): Record<TrackerField, string> {
  const blank = (v: string) => v.trim() || "—";
  return {
    date: sheetDate(log.date),
    sessionNo: String(log.sessionNo),
    punctuality: blank(log.punctuality),
    hwAssigned: blank(log.hwAssigned),
    hwCompleted: blank(log.hwCompleted),
    materials: blank(log.materials),
    concepts: blank(log.concepts),
    testData: blank(log.testData),
    engagement: blank(log.engagement),
    motivation: log.motivation.trim() || "None",
    weakPoints: blank(log.weakPoints),
    nextFocus: blank(log.nextFocus),
    emailSent,
  };
}

const PART_LABEL: Partial<Record<TrackerField, string>> = {
  concepts: "Covered",
  materials: "Materials",
  engagement: "Engagement",
  testData: "Test data",
  motivation: "Motivation",
  weakPoints: "Weak points",
};

const PART_ORDER = Object.keys(PART_LABEL) as TrackerField[];

/** Several fields sharing one column: "Engagement: … Weak points: …", skipping empty ones. */
export function combineParts(fields: TrackerField[], values: Record<TrackerField, string>): string {
  if (fields.length === 1) return values[fields[0]];
  const parts = [...fields]
    .sort((a, b) => PART_ORDER.indexOf(a) - PART_ORDER.indexOf(b))
    .map((f) => [f, values[f]?.trim() ?? ""] as const)
    .filter(([f, v]) => v && v !== "—" && !(f === "motivation" && v === "None"))
    .map(([f, v]) => `${PART_LABEL[f] ?? TRACKER_LABEL[f]}: ${v}`);
  return parts.join("\n") || "—";
}

/**
 * The cells to write for a new row, from the first to the last known column.
 * Cells in between that the app doesn't know keep whatever the sheet has.
 */
export function buildRow(existing: string[] | undefined, layout: TrackerLayout, values: Record<TrackerField, string>): { startCol: number; cells: string[] } {
  const byCol = new Map<number, TrackerField[]>();
  for (const f of TRACKER_FIELDS) {
    const col = layout.columns[f.key];
    if (col !== undefined) byCol.set(col, [...(byCol.get(col) ?? []), f.key]);
  }
  const cols = [...byCol.keys()];
  const startCol = Math.min(...cols);
  const endCol = Math.max(...cols);
  const cells: string[] = [];
  for (let c = startCol; c <= endCol; c++) cells.push(existing?.[c] ?? "");
  for (const [col, fields] of byCol) cells[col - startCol] = safeCell(combineParts(fields, values));
  return { startCol, cells };
}

/** 0-based column index -> "A", "B", ..., "Z", "AA". */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** A1 notation for a tab name, quoted for Sheets. */
export function tabRef(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

/** The spreadsheet id from a Google Sheets link (or a bare id). */
export function spreadsheetIdFromUrl(input: string): string | null {
  const text = input.trim();
  const match = text.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (match) return match[1];
  return /^[a-zA-Z0-9_-]{25,}$/.test(text) ? text : null;
}
