// POST: write a session row into the student's tracker. PATCH: mark its summary email as sent.
import { z } from "zod";
import { getEvent, patchEvent } from "@/lib/google/calendar";
import { writeCells } from "@/lib/google/sheets";
import { HttpError, readJson, route } from "@/lib/http";
import type { LogResponse } from "@/lib/tutoring/api-types";
import { findStudent, readyTutoring } from "@/lib/tutoring/context";
import { SessionLogSchema } from "@/lib/tutoring/schema";
import { buildRow, logValues } from "@/lib/tutoring/tracker";
import { loadTracker } from "@/lib/tutoring/tracker-io";

export const maxDuration = 60;

/** "Pending" unless the column is a dropdown without that option; then left blank. */
function pendingValue(options: string[] | undefined): string {
  if (!options) return "Pending";
  return options.find((o) => /pending/i.test(o)) ?? "";
}

/** "Yes", or the dropdown's own spelling of it. */
function sentValue(options: string[] | undefined): string {
  return options?.find((o) => /^(yes|sent|y)\b/i.test(o.trim())) ?? "Yes";
}

const PostBody = z.object({ studentId: z.string().min(1), eventId: z.string().optional(), log: SessionLogSchema });

export const POST = route(async (request: Request) => {
  const { studentId, eventId, log } = PostBody.parse(await readJson(request));
  const ctx = await readyTutoring();
  const student = findStudent(ctx.roster, studentId);
  if (!student.trackerUrl) throw new HttpError(422, "no_tracker", `${student.name} has no tracker link yet. Add it from the Tutoring page.`);

  const tracker = await loadTracker(ctx.sheets, student.trackerUrl, student.trackerTab);
  const row = tracker.nextRow;
  const pending = pendingValue(tracker.choices.emailSent);
  const { startCol, cells } = buildRow(tracker.rows[row], tracker.layout, logValues(log, pending));
  await writeCells(ctx.sheets, tracker.id, tracker.tab, row, startCol, cells, "that tracker");

  if (eventId) {
    // Mark the calendar session as logged; keep its other private properties.
    try {
      const event = await getEvent(ctx.cal, ctx.calendarId, eventId);
      const props = { ...(event.extendedProperties?.private ?? {}), logged: String(log.sessionNo), logRow: String(row + 1) };
      await patchEvent(ctx.cal, ctx.calendarId, eventId, { extendedProperties: { ...event.extendedProperties, private: props } });
    } catch (error) {
      console.warn("Logged to the tracker, but couldn't mark the calendar session", (error as Error).message);
    }
  }
  return Response.json({
    row: row + 1,
    tab: tracker.tab,
    sessionNo: log.sessionNo,
    trackerUrl: student.trackerUrl,
    emailColumn: tracker.layout.columns.emailSent !== undefined,
  } satisfies LogResponse);
});

const PatchBody = z.object({ studentId: z.string().min(1), row: z.number().int().min(2) });

export const PATCH = route(async (request: Request) => {
  const { studentId, row } = PatchBody.parse(await readJson(request));
  const ctx = await readyTutoring();
  const student = findStudent(ctx.roster, studentId);
  const tracker = await loadTracker(ctx.sheets, student.trackerUrl, student.trackerTab);
  const col = tracker.layout.columns.emailSent;
  if (col === undefined) throw new HttpError(422, "no_email_column", "The tracker has no Summary Email Sent column.");
  await writeCells(ctx.sheets, tracker.id, tracker.tab, row - 1, col, [sentValue(tracker.choices.emailSent)], "that tracker");
  return Response.json({ ok: true });
});
