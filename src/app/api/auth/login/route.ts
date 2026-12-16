import { connection, type NextRequest, NextResponse } from "next/server";
import { appUrl, createOAuthClient, GOOGLE_SCOPES, isConfigured, SHEETS_SCOPE } from "@/lib/google/auth";
import { getSession } from "@/lib/session";

/** ?scope=sheets also asks for Google Sheets (tutoring); ?return=/path comes back there. */
export async function GET(request: NextRequest) {
  // Per request: the state cookie and the env config must never be baked in at build time.
  await connection();
  if (!isConfigured()) return NextResponse.redirect(new URL("/?error=not_configured", appUrl()));
  try {
    const session = await getSession();
    const state = crypto.randomUUID();
    session.oauthState = state;
    const back = request.nextUrl.searchParams.get("return") ?? "";
    session.returnTo = /^\/[a-z/-]*$/.test(back) ? back : undefined;
    const wantsSheets = request.nextUrl.searchParams.get("scope") === "sheets" || Boolean(session.scopes?.includes(SHEETS_SCOPE));
    await session.save();
    const url = createOAuthClient().generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: true,
      scope: wantsSheets ? [...GOOGLE_SCOPES, SHEETS_SCOPE] : GOOGLE_SCOPES,
      state,
    });
    return NextResponse.redirect(url);
  } catch (error) {
    console.error("Login failed", error);
    return NextResponse.redirect(new URL("/?error=login_failed", appUrl()));
  }
}
