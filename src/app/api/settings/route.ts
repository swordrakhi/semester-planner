import { z } from "zod";
import type { SettingsResponse } from "@/lib/api-types";
import { authorizedClient } from "@/lib/google/auth";
import { calendarApi, fetchUserTimeZone } from "@/lib/google/calendar";
import { HttpError, readJson, route } from "@/lib/http";
import { getSession, sessionPrefs } from "@/lib/session";
import { isTime, parseTime } from "@/lib/time";
import { DEADLINE_KINDS, TUTORING_WEIGHTS } from "@/lib/types";

const time = z.string().refine(isTime, "Use HH:MM");

const PrefsSchema = z
  .object({
    dayStart: time,
    dayEnd: time,
    preferredStart: time,
    blocksPerDay: z.number().int().min(1).max(3),
    bufferMinutes: z.number().int().min(0).max(60),
    triggerKinds: z.array(z.enum(DEADLINE_KINDS)).max(DEADLINE_KINDS.length),
    heavyThreshold: z.number().int().min(2).max(6),
    busyAt: z.number().int().min(1).max(15),
    panicAt: z.number().int().min(2).max(20),
    tutoringOnRadar: z.boolean(),
    tutoringWeight: z.number().refine((w) => (TUTORING_WEIGHTS as readonly number[]).includes(w), "Pick one of the listed amounts"),
  })
  .refine((p) => parseTime(p.dayEnd) - parseTime(p.dayStart) >= 60, { message: "The study window must be at least an hour long", path: ["dayEnd"] })
  .refine((p) => p.panicAt > p.busyAt, { message: "Panic mode has to start above Busy", path: ["panicAt"] });

const Body = z.object({ prefs: PrefsSchema.optional(), refreshTimeZone: z.boolean().optional() });

async function signedInSession() {
  const session = await getSession();
  if (!session.tokens) throw new HttpError(401, "signed_out", "Connect your Google Calendar first.");
  return session;
}

export const GET = route(async () => {
  const session = await signedInSession();
  return Response.json({ prefs: sessionPrefs(session), timeZone: session.timeZone ?? "UTC" } satisfies SettingsResponse);
});

export const PUT = route(async (request: Request) => {
  const body = Body.parse(await readJson(request));
  const session = await signedInSession();
  if (body.prefs) session.prefs = body.prefs;
  if (body.refreshTimeZone) {
    session.timeZone = await fetchUserTimeZone(calendarApi(await authorizedClient(session)));
  }
  await session.save();
  return Response.json({ prefs: sessionPrefs(session), timeZone: session.timeZone ?? "UTC" } satisfies SettingsResponse);
});
