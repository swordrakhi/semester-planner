import "server-only";
import { sheets, type sheets_v4 } from "@googleapis/sheets";
import type { OAuth2Client } from "google-auth-library";
import { withRetry } from "@/lib/google/calendar";
import { googleStatus, HttpError } from "@/lib/http";
import { columnLetter, tabRef } from "@/lib/tutoring/tracker";

export type Sheets = sheets_v4.Sheets;

export function sheetsApi(auth: OAuth2Client): Sheets {
  return sheets({ version: "v4", auth });
}

/** Turn "no access" and "not found" into messages about the spreadsheet, not the calendar. */
async function friendly<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await withRetry(fn);
  } catch (error) {
    const status = googleStatus(error);
    if (status === 403) throw new HttpError(403, "sheet_forbidden", `Can't open ${what}. Make sure your Google account can edit it.`);
    if (status === 404) throw new HttpError(404, "sheet_missing", `${what[0].toUpperCase()}${what.slice(1)} wasn't found. Check the link.`);
    if (status === 400) throw new HttpError(400, "sheet_invalid", `Google Sheets couldn't read ${what}: ${(error as Error).message}`);
    throw error;
  }
}

export interface SheetInfo {
  title: string;
  tabs: { title: string; sheetId: number }[];
}

export async function sheetInfo(api: Sheets, spreadsheetId: string, what = "that spreadsheet"): Promise<SheetInfo> {
  const res = await friendly(what, () => api.spreadsheets.get({ spreadsheetId, fields: "properties.title,sheets.properties(title,sheetId)" }));
  return {
    title: res.data.properties?.title ?? "Untitled",
    tabs: (res.data.sheets ?? []).map((s) => ({ title: s.properties?.title ?? "", sheetId: s.properties?.sheetId ?? 0 })),
  };
}

/** All cell values of a tab (or range), as strings. */
/** Dropdown options (list validation) for each cell of one row, keyed by 0-based column. */
export async function readDropdowns(api: Sheets, spreadsheetId: string, range: string, what = "that spreadsheet"): Promise<Map<number, string[]>> {
  const res = await friendly(what, () =>
    api.spreadsheets.get({ spreadsheetId, ranges: [range], includeGridData: true, fields: "sheets.data(startColumn,rowData.values.dataValidation.condition)" }),
  );
  const out = new Map<number, string[]>();
  const data = res.data.sheets?.[0]?.data?.[0];
  const start = data?.startColumn ?? 0;
  (data?.rowData?.[0]?.values ?? []).forEach((cell, i) => {
    const cond = cell.dataValidation?.condition;
    if (cond?.type !== "ONE_OF_LIST") return;
    const options = (cond.values ?? []).map((v) => v.userEnteredValue ?? "").filter(Boolean);
    if (options.length) out.set(start + i, options);
  });
  return out;
}

export async function readValues(api: Sheets, spreadsheetId: string, range: string, what = "that spreadsheet"): Promise<string[][]> {
  const res = await friendly(what, () => api.spreadsheets.values.get({ spreadsheetId, range, valueRenderOption: "FORMATTED_VALUE" }));
  return (res.data.values ?? []).map((row) => row.map((cell) => (cell === null || cell === undefined ? "" : String(cell))));
}

/** Write cells to one row starting at a column (0-based row and column). */
export async function writeCells(api: Sheets, spreadsheetId: string, tab: string, row: number, startCol: number, cells: string[], what = "that spreadsheet") {
  const range = `${tabRef(tab)}!${columnLetter(startCol)}${row + 1}`;
  await friendly(what, () =>
    api.spreadsheets.values.update({ spreadsheetId, range, valueInputOption: "USER_ENTERED", requestBody: { values: [cells] } }),
  );
}

/** Write several single cells or rows at once: [range, values] pairs in A1 notation. */
export async function writeRanges(api: Sheets, spreadsheetId: string, data: { range: string; values: string[][] }[], what = "that spreadsheet") {
  if (data.length === 0) return;
  await friendly(what, () => api.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: "RAW", data } }));
}

export async function appendRow(api: Sheets, spreadsheetId: string, tab: string, cells: string[], what = "that spreadsheet") {
  await friendly(what, () =>
    api.spreadsheets.values.append({
      spreadsheetId,
      range: `${tabRef(tab)}!A1`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [cells] },
    }),
  );
}

export async function deleteRow(api: Sheets, spreadsheetId: string, sheetId: number, row: number, what = "that spreadsheet") {
  await friendly(what, () =>
    api.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: row, endIndex: row + 1 } } }] },
    }),
  );
}

/** A new spreadsheet with the given tabs and frozen, bold header rows. */
export async function createSpreadsheet(api: Sheets, title: string, tabs: { title: string; header: string[] }[]): Promise<string> {
  const res = await friendly("the new spreadsheet", () =>
    api.spreadsheets.create({
      requestBody: {
        properties: { title },
        sheets: tabs.map((tab, i) => ({
          properties: { sheetId: i, title: tab.title, gridProperties: { frozenRowCount: 1 } },
          data: [{ startRow: 0, startColumn: 0, rowData: [{ values: tab.header.map((h) => ({ userEnteredValue: { stringValue: h }, userEnteredFormat: { textFormat: { bold: true } } })) }] }],
        })),
      },
    }),
  );
  if (!res.data.spreadsheetId) throw new Error("Google Sheets did not return a spreadsheet id");
  return res.data.spreadsheetId;
}
