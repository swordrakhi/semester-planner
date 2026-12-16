import "server-only";
import { type Cal, deleteEvent, freeBusy, insertEvent, listAppEvents, mapLimit } from "@/lib/google/calendar";
import { stableHash } from "@/lib/hash";
import { privateProps } from "@/lib/syllabus/toEvents";
import { addDays, dateKeyOf, zonedInstant } from "@/lib/time";
import { type AppEvent, isDeadlineKind, STUDY_DAYS_BEFORE, type StudyPrefs } from "@/lib/types";
import { dueInstant } from "@/lib/workload";
import { findStudySlots, type Interval } from "./slots";

export interface StudyContext {
  cal: Cal;
  calendarId: string;
  timeZone: string;
  prefs: StudyPrefs;
  /** Calendars whose events count as busy (see busyCalendarIds). */
  busyIds: string[];
}

export interface StudyOutcome {
  eventId: string;
  title: string;
  blocks: { start: string; end: string }[];
  /** Local dates in the prep window that had no free hour. */
  skippedDays: string[];
}

/** Remove every study block generated for `eventId`. Returns how many were removed. */
export async function removeStudyBlocks(cal: Cal, calendarId: string, eventId: string): Promise<number> {
  const existing = await listAppEvents(cal, calendarId, { filters: [`studyFor=${eventId}`] });
  const results = await mapLimit(existing, 4, (e) => deleteEvent(cal, calendarId, e.id!));
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
  return existing.length;
}

/**
 * Plan blocks for several deadlines in date order, feeding each one's new
 * blocks into the next so they never overlap. A failure on one deadline is
 * recorded and does not stop the rest.
 */
export async function planStudyForMany(ctx: StudyContext, targets: AppEvent[]): Promise<StudyOutcome[]> {
  const ordered = [...targets].sort((a, b) => dueInstant(a, ctx.timeZone) - dueInstant(b, ctx.timeZone));
  const extraBusy: Interval[] = [];
  const outcomes: StudyOutcome[] = [];
  for (const target of ordered) {
    try {
      const { outcome, created } = await planStudyBlocks(ctx, target, extraBusy);
      extraBusy.push(...created);
      outcomes.push(outcome);
    } catch (error) {
      console.error("Study planning failed for", target.id, error);
      outcomes.push({ eventId: target.id, title: target.title, blocks: [], skippedDays: [] });
    }
  }
  return outcomes;
}

/** Deadlines that should get study blocks automatically: trigger kinds still in the future. */
export function needsStudyPlan(event: AppEvent, prefs: StudyPrefs, timeZone: string, now = Date.now()): boolean {
  return isDeadlineKind(event.kind) && prefs.triggerKinds.includes(event.kind) && dueInstant(event, timeZone) > now;
}

/**
 * (Re)generate 1-hour prep blocks for an exam or deadline: drop the old
 * blocks, ask freebusy for the prep window, pick free slots, insert them.
 * `extraBusy` carries blocks created moments ago for other exams, so several
 * exams planned in one go never share a slot.
 */
export async function planStudyBlocks(ctx: StudyContext, target: AppEvent, extraBusy: Interval[] = []): Promise<{ outcome: StudyOutcome; created: Interval[] }> {
  if (!isDeadlineKind(target.kind)) throw new Error(`Cannot plan study blocks for a ${target.kind}`);
  const { cal, calendarId, timeZone, prefs } = ctx;

  await removeStudyBlocks(cal, calendarId, target.id);

  const now = Date.now();
  const deadline = dueInstant(target, timeZone);
  const firstDay = addDays(dateKeyOf(deadline, timeZone), -STUDY_DAYS_BEFORE);
  const timeMin = Math.max(zonedInstant(firstDay, "00:00", timeZone), now);
  const busy = [...(await freeBusy(cal, ctx.busyIds, timeMin, deadline)), ...extraBusy];

  const { slots, skippedDays } = findStudySlots({ busy, deadline, prefs, now, timeZone });

  const results = await mapLimit(slots, 4, (slot, i) =>
    insertEvent(cal, calendarId, {
      summary: `Study: ${target.title}`,
      description: `Prep block ${i + 1} of ${slots.length} for ${target.title}.\nAdded by Semester Planner`,
      start: { dateTime: new Date(slot.start).toISOString(), timeZone },
      end: { dateTime: new Date(slot.end).toISOString(), timeZone },
      colorId: target.colorId ?? undefined,
      transparency: "opaque",
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
      extendedProperties: privateProps(target.course, "study", stableHash(`study|${target.id}|${slot.start}`), { studyFor: target.id }),
    }),
  );
  const created = slots.filter((_, i) => results[i].status === "fulfilled");
  const failed = results.find((r) => r.status === "rejected");
  if (failed && created.length === 0) throw (failed as PromiseRejectedResult).reason;

  return {
    outcome: {
      eventId: target.id,
      title: target.title,
      blocks: created.map((s) => ({ start: new Date(s.start).toISOString(), end: new Date(s.end).toISOString() })),
      skippedDays,
    },
    created,
  };
}
