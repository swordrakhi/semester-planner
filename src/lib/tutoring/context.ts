import "server-only";
import { type CalendarContext, calendarContext } from "@/lib/context";
import { SHEETS_SCOPE } from "@/lib/google/auth";
import { readRosterRef, tutoringCalendarId, writeRosterRef } from "@/lib/google/calendar";
import { type Sheets, sheetsApi } from "@/lib/google/sheets";
import { HttpError } from "@/lib/http";
import { createRoster, type Roster, readRoster } from "./roster";
import type { TutoringSettings } from "./schema";

export interface TutoringContext extends CalendarContext {
  sheets: Sheets;
  hasSheets: boolean;
  calendarId: string | null;
  rosterId: string | null;
}

/** Calendar context plus the Tutoring calendar and roster sheet (created when `create`). */
export async function tutoringContext(opts: { create?: boolean } = {}): Promise<TutoringContext> {
  const ctx = await calendarContext();
  const sheets = sheetsApi(ctx.auth);
  const hasSheets = Boolean(ctx.session.scopes?.includes(SHEETS_SCOPE));
  if (!hasSheets) return { ...ctx, sheets, hasSheets, calendarId: null, rosterId: null };

  const calendarId = await tutoringCalendarId(ctx.cal, ctx.session, { create: Boolean(opts.create), timeZone: ctx.timeZone });
  if (!calendarId) return { ...ctx, sheets, hasSheets, calendarId: null, rosterId: null };

  let rosterId = ctx.session.rosterId ?? (await readRosterRef(ctx.cal, calendarId));
  if (!rosterId && opts.create) {
    rosterId = await createRoster(sheets);
    await writeRosterRef(ctx.cal, calendarId, rosterId);
  }
  if (rosterId && rosterId !== ctx.session.rosterId) {
    ctx.session.rosterId = rosterId;
    await ctx.session.save();
  }
  return { ...ctx, sheets, hasSheets, calendarId, rosterId };
}

export interface ReadyTutoring extends TutoringContext {
  calendarId: string;
  rosterId: string;
  roster: Roster;
  settings: TutoringSettings;
}

/** For routes that need tutoring fully set up; throws a 409 with what's missing otherwise. */
export async function readyTutoring(): Promise<ReadyTutoring> {
  const ctx = await tutoringContext();
  if (!ctx.hasSheets) throw new HttpError(409, "needs_sheets", "Allow Google Sheets access to use tutoring.");
  if (!ctx.calendarId || !ctx.rosterId) throw new HttpError(409, "needs_setup", "Set up tutoring first.");
  const roster = await readRoster(ctx.sheets, ctx.rosterId);
  if (!roster.settings) throw new HttpError(409, "needs_setup", "Set up tutoring first.");
  return { ...ctx, calendarId: ctx.calendarId, rosterId: ctx.rosterId, roster, settings: roster.settings };
}

export function findStudent(roster: Roster, id: string) {
  const student = roster.students.find((s) => s.id === id);
  if (!student) throw new HttpError(404, "no_student", "That student isn't on your roster anymore.");
  return student;
}
