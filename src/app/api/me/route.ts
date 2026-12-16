import { isConfigured } from "@/lib/google/auth";
import { route } from "@/lib/http";
import { getSession } from "@/lib/session";

export interface MeResponse {
  configured: boolean;
  signedIn: boolean;
  user: { email: string; name: string; picture?: string } | null;
  timeZone: string | null;
}

export const GET = route(async () => {
  if (!isConfigured()) {
    return Response.json({ configured: false, signedIn: false, user: null, timeZone: null } satisfies MeResponse);
  }
  const session = await getSession();
  const signedIn = Boolean(session.tokens?.access_token);
  return Response.json({
    configured: true,
    signedIn,
    user: signedIn ? (session.user ?? null) : null,
    timeZone: signedIn ? (session.timeZone ?? null) : null,
  } satisfies MeResponse);
});
