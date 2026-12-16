import { connection, NextResponse } from "next/server";
import { appUrl, createOAuthClient, GOOGLE_SCOPES, isConfigured } from "@/lib/google/auth";
import { getSession } from "@/lib/session";

export async function GET() {
  // Per request: the state cookie and the env config must never be baked in at build time.
  await connection();
  if (!isConfigured()) return NextResponse.redirect(new URL("/?error=not_configured", appUrl()));
  try {
    const session = await getSession();
    const state = crypto.randomUUID();
    session.oauthState = state;
    await session.save();
    const url = createOAuthClient().generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: true,
      scope: GOOGLE_SCOPES,
      state,
    });
    return NextResponse.redirect(url);
  } catch (error) {
    console.error("Login failed", error);
    return NextResponse.redirect(new URL("/?error=login_failed", appUrl()));
  }
}
