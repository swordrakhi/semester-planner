import "server-only";
import { OAuth2Client } from "google-auth-library";
import type { Session } from "@/lib/session";
import { HttpError } from "@/lib/http";

// Needed to create the app's calendars, write events, and query free/busy.
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
// Asked for only when tutoring is turned on: the roster sheet and student trackers.
export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export const GOOGLE_SCOPES = ["openid", "email", "profile", CALENDAR_SCOPE];

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** APP_URL wins; on Vercel it defaults to the project's production domain. */
export function appUrl(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")).replace(/\/$/, "");
}

export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: `${appUrl()}/api/auth/callback` };
}

export function isConfigured(): boolean {
  return googleConfig() !== null && (process.env.SESSION_SECRET?.length ?? 0) >= 32;
}

export function createOAuthClient(): OAuth2Client {
  const config = googleConfig();
  if (!config) throw new HttpError(500, "not_configured", "Google OAuth is not configured. Fill in .env.local (see README).");
  return new OAuth2Client(config);
}

/**
 * An OAuth client for the signed-in user. Refreshes the access token when it
 * is about to expire and writes the new token back into the session cookie.
 */
export async function authorizedClient(session: Session): Promise<OAuth2Client> {
  const tokens = session.tokens;
  if (!tokens?.access_token) throw new HttpError(401, "signed_out", "Connect your Google Calendar first.");

  const client = createOAuthClient();
  client.setCredentials(tokens);

  const expiresSoon = !tokens.expiry_date || tokens.expiry_date < Date.now() + 60_000;
  if (expiresSoon) {
    if (!tokens.refresh_token) {
      session.tokens = undefined;
      await session.save();
      throw new HttpError(401, "reauth", "Your Google session expired. Please reconnect.");
    }
    try {
      const { token } = await client.getAccessToken();
      if (!token) throw new Error("No access token returned");
    } catch {
      // Revoked access, or a refresh token that expired (apps in Google's
      // "Testing" mode get 7-day refresh tokens).
      session.tokens = undefined;
      await session.save();
      throw new HttpError(401, "reauth", "Google access expired or was revoked. Please reconnect.");
    }
    const fresh = client.credentials;
    session.tokens = {
      access_token: fresh.access_token ?? tokens.access_token,
      refresh_token: fresh.refresh_token ?? tokens.refresh_token,
      expiry_date: fresh.expiry_date ?? undefined,
    };
    await session.save();
  }
  return client;
}
