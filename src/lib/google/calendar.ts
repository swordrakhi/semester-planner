import "server-only";
import { calendar, type calendar_v3 } from "@googleapis/calendar";
import type { OAuth2Client } from "google-auth-library";
import { googleReason, googleStatus } from "@/lib/http";
import type { Session } from "@/lib/session";
import type { Interval } from "@/lib/study/slots";
import { isValidTimeZone } from "@/lib/time";
import { sessionCompleted } from "@/lib/tutoring/schedule";
import { type AppEvent, type EventKind, isDeadlineKind, isMeetingKind } from "@/lib/types";

export type Cal = calendar_v3.Calendar;
export type GEvent = calendar_v3.Schema$Event;

export const CLASSES_CALENDAR_NAME = "Classes";
const CALENDAR_MARKER = "[semester-planner]";

export function calendarApi(auth: OAuth2Client): Cal {
  return calendar({ version: "v3", auth });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retry Google rate limits and transient server errors with exponential backoff. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (error) {
      const status = googleStatus(error);
      const reason = googleReason(error) ?? "";
      const retryable =
        status === 429 || (status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(reason)) || (status !== undefined && status >= 500);
      if (!retryable || i >= attempts - 1) throw error;
      await sleep(400 * 2 ** i + Math.random() * 250);
    }
  }
}

/** Run `fn` over items with at most `limit` in flight; results keep input order. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await fn(items[index], index) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export async function fetchUserTimeZone(cal: Cal): Promise<string> {
  try {
    const res = await withRetry(() => cal.settings.get({ setting: "timezone" }));
    const value = res.data.value;
    if (value && isValidTimeZone(value)) return value;
  } catch (error) {
    console.warn("Could not read calendar time zone", googleStatus(error));
  }
  return "UTC";
}

/** The user's time zone, cached in the session. */
export async function userTimeZone(cal: Cal, session: Session): Promise<string> {
  if (session.timeZone) return session.timeZone;
  session.timeZone = await fetchUserTimeZone(cal);
  await session.save();
  return session.timeZone;
}

async function listCalendars(cal: Cal): Promise<calendar_v3.Schema$CalendarListEntry[]> {
  const entries: calendar_v3.Schema$CalendarListEntry[] = [];
  let pageToken: string | undefined;
  do {
    const res = await withRetry(() => cal.calendarList.list({ maxResults: 250, pageToken }));
    entries.push(...(res.data.items ?? []));
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return entries;
}

interface AppCalendarSpec {
  summary: string;
  marker: string;
  description: string;
  sessionKey: "calendarId" | "tutoringCalendarId";
}

const CLASSES_SPEC: AppCalendarSpec = {
  summary: CLASSES_CALENDAR_NAME,
  marker: CALENDAR_MARKER,
  description: `Lectures, deadlines and study blocks from Semester Planner. ${CALENDAR_MARKER}`,
  sessionKey: "calendarId",
};

export const TUTORING_CALENDAR_NAME = "Tutoring";
const TUTORING_MARKER = "[semester-planner:tutoring]";

const TUTORING_SPEC: AppCalendarSpec = {
  summary: TUTORING_CALENDAR_NAME,
  marker: TUTORING_MARKER,
  description: `Tutoring sessions from Semester Planner. ${TUTORING_MARKER}`,
  sessionKey: "tutoringCalendarId",
};

/** Find one of the app's calendars by name and marker, optionally creating it. */
async function appCalendarId(cal: Cal, session: Session, spec: AppCalendarSpec, opts: { create: boolean; timeZone?: string }): Promise<string | null> {
  const cached = session[spec.sessionKey];
  if (cached) {
    try {
      await withRetry(() => cal.calendars.get({ calendarId: cached }));
      return cached;
    } catch (error) {
      const status = googleStatus(error);
      if (status !== 404 && status !== 410) throw error;
      session[spec.sessionKey] = undefined;
    }
  }

  const existing = (await listCalendars(cal)).find(
    (c) => c.accessRole === "owner" && c.summary === spec.summary && (c.description ?? "").includes(spec.marker),
  );
  let id = existing?.id ?? null;

  if (!id && opts.create) {
    const created = await withRetry(() =>
      cal.calendars.insert({ requestBody: { summary: spec.summary, description: spec.description, timeZone: opts.timeZone } }),
    );
    id = created.data.id ?? null;
  }

  if (id && id !== session[spec.sessionKey]) {
    session[spec.sessionKey] = id;
    await session.save();
  }
  return id;
}

/** Find the app's "Classes" calendar, optionally creating it. */
export function classesCalendarId(cal: Cal, session: Session, opts: { create: boolean; timeZone?: string }): Promise<string | null> {
  return appCalendarId(cal, session, CLASSES_SPEC, opts);
}

/** Find the app's "Tutoring" calendar, optionally creating it. */
export function tutoringCalendarId(cal: Cal, session: Session, opts: { create: boolean; timeZone?: string }): Promise<string | null> {
  return appCalendarId(cal, session, TUTORING_SPEC, opts);
}

/** The roster spreadsheet id kept in the Tutoring calendar's description ("roster:<id>"). */
export async function readRosterRef(cal: Cal, calendarId: string): Promise<string | null> {
  const res = await withRetry(() => cal.calendars.get({ calendarId }));
  return res.data.description?.match(/roster:([a-zA-Z0-9_-]+)/)?.[1] ?? null;
}

export async function writeRosterRef(cal: Cal, calendarId: string, rosterId: string): Promise<void> {
  await withRetry(() => cal.calendars.patch({ calendarId, requestBody: { description: `${TUTORING_SPEC.description} roster:${rosterId}` } }));
}

/** Calendars whose events count as busy: primary, Classes, and any other calendar the user shows. */
export async function busyCalendarIds(cal: Cal, classesId: string): Promise<string[]> {
  const ids = new Set<string>([classesId]);
  for (const c of await listCalendars(cal)) {
    if (!c.id) continue;
    if (c.primary || (c.selected && !c.hidden)) ids.add(c.id);
  }
  if (ids.size === 1) ids.add("primary");
  return [...ids].slice(0, 45);
}

/** Every event (any app or none) on the given calendars that touches [timeMin, timeMax). Calendars that can't be read are skipped. */
export async function eventsBetween(cal: Cal, ids: string[], timeMin: number, timeMax: number): Promise<GEvent[]> {
  const results = await mapLimit(ids, 6, async (calendarId) => {
    const res = await withRetry(() =>
      cal.events.list({
        calendarId,
        singleEvents: true,
        orderBy: "startTime",
        timeMin: new Date(timeMin).toISOString(),
        timeMax: new Date(timeMax).toISOString(),
        maxResults: 50,
      }),
    );
    return res.data.items ?? [];
  });
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

export async function freeBusy(cal: Cal, ids: string[], timeMin: number, timeMax: number): Promise<Interval[]> {
  if (timeMax <= timeMin) return [];
  const res = await withRetry(() =>
    cal.freebusy.query({
      requestBody: {
        timeMin: new Date(timeMin).toISOString(),
        timeMax: new Date(timeMax).toISOString(),
        items: ids.map((id) => ({ id })),
      },
    }),
  );
  const busy: Interval[] = [];
  for (const entry of Object.values(res.data.calendars ?? {})) {
    for (const b of entry.busy ?? []) {
      if (b.start && b.end) busy.push({ start: Date.parse(b.start), end: Date.parse(b.end) });
    }
  }
  return busy;
}

export function normalizeEvent(e: GEvent): AppEvent | null {
  const props = e.extendedProperties?.private ?? {};
  const kind = props.kind as EventKind | undefined;
  if (!e.id || !kind || !(isMeetingKind(kind) || isDeadlineKind(kind) || kind === "study" || kind === "tutoring")) return null;
  const start = e.start?.dateTime ?? e.start?.date;
  const end = e.end?.dateTime ?? e.end?.date;
  if (!start || !end) return null;
  return {
    id: e.id,
    recurringEventId: e.recurringEventId ?? null,
    title: e.summary ?? "(untitled)",
    course: props.course ?? "",
    kind,
    colorId: e.colorId ?? null,
    start,
    end,
    allDay: !e.start?.dateTime,
    studyFor: props.studyFor ?? null,
    location: e.location ?? null,
    htmlLink: e.htmlLink ?? null,
    ...(kind === "tutoring"
      ? { student: props.student ?? null, logged: props.logged ? Number(props.logged) : null, completed: sessionCompleted(props) }
      : {}),
  };
}

/**
 * App events. With `expand` (default) recurring classes come back as single
 * occurrences inside the time range; without it, recurring series come back
 * once, as their master event.
 */
export async function listAppEvents(
  cal: Cal,
  calendarId: string,
  opts: { timeMin?: number; timeMax?: number; filters?: string[]; expand?: boolean } = {},
): Promise<GEvent[]> {
  const expand = opts.expand ?? true;
  const events: GEvent[] = [];
  let pageToken: string | undefined;
  do {
    const res = await withRetry(() =>
      cal.events.list({
        calendarId,
        privateExtendedProperty: ["acad=1", ...(opts.filters ?? [])],
        singleEvents: expand,
        orderBy: expand ? "startTime" : undefined,
        timeMin: opts.timeMin !== undefined ? new Date(opts.timeMin).toISOString() : undefined,
        timeMax: opts.timeMax !== undefined ? new Date(opts.timeMax).toISOString() : undefined,
        maxResults: 2500,
        pageToken,
      }),
    );
    events.push(...(res.data.items ?? []));
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return events.filter((e) => e.status !== "cancelled");
}

export async function insertEvent(cal: Cal, calendarId: string, body: GEvent): Promise<GEvent> {
  const res = await withRetry(() => cal.events.insert({ calendarId, requestBody: body }));
  return res.data;
}

export async function patchEvent(cal: Cal, calendarId: string, eventId: string, body: GEvent): Promise<GEvent> {
  const res = await withRetry(() => cal.events.patch({ calendarId, eventId, requestBody: body }));
  return res.data;
}

export async function getEvent(cal: Cal, calendarId: string, eventId: string): Promise<GEvent> {
  const res = await withRetry(() => cal.events.get({ calendarId, eventId }));
  return res.data;
}

/** Delete an event; already-deleted events are not an error. */
export async function deleteEvent(cal: Cal, calendarId: string, eventId: string): Promise<void> {
  try {
    await withRetry(() => cal.events.delete({ calendarId, eventId }));
  } catch (error) {
    const status = googleStatus(error);
    if (status !== 404 && status !== 410) throw error;
  }
}

/** Course -> colorId, taken from existing app events (first color seen wins). */
export function courseColorMap(events: GEvent[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const e of events) {
    const course = e.extendedProperties?.private?.course;
    if (course && e.colorId && !map.has(course)) map.set(course, e.colorId);
  }
  return map;
}
