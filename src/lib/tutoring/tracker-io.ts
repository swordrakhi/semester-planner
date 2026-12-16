import "server-only";
import { readDropdowns, readValues, type Sheets, sheetInfo } from "@/lib/google/sheets";
import { HttpError } from "@/lib/http";
import type { TrackerPreview } from "./api-types";
import { findLayout, nextRowIndex, nextSessionNumber, spreadsheetIdFromUrl, tabRef, TRACKER_FIELDS, type TrackerField, type TrackerLayout } from "./tracker";

const WHAT = "that tracker";

export interface LoadedTracker {
  id: string;
  title: string;
  tabs: string[];
  tab: string;
  rows: string[][];
  layout: TrackerLayout;
  /** 0-based row the next session goes in. */
  nextRow: number;
  /** Dropdown options in that row, for single-field columns. */
  choices: Partial<Record<TrackerField, string[]>>;
}

/** Open a student's tracker and find its columns. */
export async function loadTracker(api: Sheets, url: string, tab: string): Promise<LoadedTracker> {
  const id = spreadsheetIdFromUrl(url);
  if (!id) throw new HttpError(400, "invalid", "Paste the tracker's Google Sheets link (it contains /spreadsheets/d/…).");
  const info = await sheetInfo(api, id, WHAT);
  const tabs = info.tabs.map((t) => t.title);
  const chosen = tab && tabs.includes(tab) ? tab : tabs[0];
  if (!chosen) throw new HttpError(422, "tracker_empty", "That spreadsheet has no tabs.");
  const rows = await readValues(api, id, `${tabRef(chosen)}!A1:AZ2000`, WHAT);
  const layout = findLayout(rows);
  if (!layout) {
    throw new HttpError(
      422,
      "tracker_columns",
      `Couldn't find the tracker's header row in "${chosen}". It needs columns like Date, Session #, HW Assigned and Next-Session Focus in one of the first 10 rows.`,
    );
  }
  const nextRow = nextRowIndex(rows, layout);
  const choices: Partial<Record<TrackerField, string[]>> = {};
  try {
    const dropdowns = await readDropdowns(api, id, `${tabRef(chosen)}!A${nextRow + 1}:AZ${nextRow + 1}`, WHAT);
    const shared = new Map<number, number>();
    for (const col of Object.values(layout.columns) as number[]) shared.set(col, (shared.get(col) ?? 0) + 1);
    for (const [field, col] of Object.entries(layout.columns) as [TrackerField, number][]) {
      const options = dropdowns.get(col);
      if (options && shared.get(col) === 1) choices[field] = options;
    }
  } catch (error) {
    console.warn("Couldn't read the tracker's dropdowns", (error as Error).message);
  }
  return { id, title: info.title, tabs, tab: chosen, rows, layout, nextRow, choices };
}

export function previewOf(t: LoadedTracker, url: string): TrackerPreview {
  const header = t.rows[t.layout.headerRow] ?? [];
  return {
    title: t.title,
    tabs: t.tabs,
    tab: t.tab,
    mapped: TRACKER_FIELDS.filter((f) => t.layout.columns[f.key] !== undefined).map((f) => ({
      field: f.key,
      label: f.label,
      header: header[t.layout.columns[f.key]!] ?? f.label,
    })),
    missing: TRACKER_FIELDS.filter((f) => t.layout.columns[f.key] === undefined).map((f) => f.label),
    unknown: t.layout.unknown,
    nextSession: nextSessionNumber(t.rows, t.layout),
    nextRow: t.nextRow + 1,
    choices: t.choices,
    url,
  };
}
