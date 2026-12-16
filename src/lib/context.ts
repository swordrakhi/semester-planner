import "server-only";
import type { OAuth2Client } from "google-auth-library";
import { authorizedClient } from "@/lib/google/auth";
import { type Cal, calendarApi, userTimeZone } from "@/lib/google/calendar";
import { getSession, type Session, sessionPrefs } from "@/lib/session";
import type { StudyPrefs } from "@/lib/types";

export interface CalendarContext {
  session: Session;
  auth: OAuth2Client;
  cal: Cal;
  timeZone: string;
  prefs: StudyPrefs;
}

/** Everything a calendar route needs; throws a 401 HttpError when signed out. */
export async function calendarContext(): Promise<CalendarContext> {
  const session = await getSession();
  const auth = await authorizedClient(session);
  const cal = calendarApi(auth);
  const timeZone = await userTimeZone(cal, session);
  return { session, auth, cal, timeZone, prefs: sessionPrefs(session) };
}
