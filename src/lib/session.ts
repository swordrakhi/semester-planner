import "server-only";
import { getIronSession, type IronSession } from "iron-session";
import { cookies } from "next/headers";
import { DEFAULT_PREFS, type StudyPrefs } from "@/lib/types";

export interface StoredTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
}

export interface SessionData {
  tokens?: StoredTokens;
  user?: { email: string; name: string; picture?: string };
  /** The "Classes" calendar's id, once found or created. */
  calendarId?: string;
  /** The "Tutoring" calendar's id and its roster spreadsheet, once found or created. */
  tutoringCalendarId?: string;
  rosterId?: string;
  /** OAuth scopes the user granted. */
  scopes?: string[];
  /** Where to go after the OAuth round trip. */
  returnTo?: string;
  timeZone?: string;
  prefs?: StudyPrefs;
  /** CSRF state for the Google OAuth round trip. */
  oauthState?: string;
}

export type Session = IronSession<SessionData>;

function sessionPassword(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters (see .env.example).");
  }
  return secret;
}

export async function getSession(): Promise<Session> {
  return getIronSession<SessionData>(await cookies(), {
    cookieName: "semester_planner",
    password: sessionPassword(),
    ttl: 60 * 60 * 24 * 30,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  });
}

export function sessionPrefs(session: SessionData): StudyPrefs {
  return { ...DEFAULT_PREFS, ...session.prefs };
}
