import { NextResponse, type NextRequest } from "next/server";
import { appUrl, createOAuthClient, GOOGLE_SCOPES, googleConfig } from "@/lib/google/auth";
import { calendarApi, fetchUserTimeZone } from "@/lib/google/calendar";
import { getSession } from "@/lib/session";

const home = (error?: string) => NextResponse.redirect(new URL(error ? `/?error=${error}` : "/", appUrl()));

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return home("access_denied");
  const code = params.get("code");
  const state = params.get("state");

  try {
    const session = await getSession();
    if (!code || !state || state !== session.oauthState) return home("state_mismatch");

    const client = createOAuthClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.access_token) return home("login_failed");

    // With granular consent, people can untick the calendar permission.
    const calendarScope = GOOGLE_SCOPES[GOOGLE_SCOPES.length - 1];
    if (tokens.scope && !tokens.scope.split(" ").includes(calendarScope)) return home("calendar_scope_missing");

    let user = { email: "", name: "", picture: undefined as string | undefined };
    if (tokens.id_token) {
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: googleConfig()!.clientId });
      const payload = ticket.getPayload();
      user = { email: payload?.email ?? "", name: payload?.name ?? payload?.email ?? "", picture: payload?.picture };
    }

    client.setCredentials(tokens);
    const timeZone = await fetchUserTimeZone(calendarApi(client));

    session.tokens = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token ?? session.tokens?.refresh_token,
      expiry_date: tokens.expiry_date ?? undefined,
    };
    session.user = user;
    session.timeZone = timeZone;
    session.calendarId = undefined;
    session.oauthState = undefined;
    await session.save();
    return home();
  } catch (error) {
    console.error("OAuth callback failed", error);
    return home("login_failed");
  }
}
