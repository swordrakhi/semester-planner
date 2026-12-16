import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface GoogleishError {
  status?: number;
  code?: number | string;
  response?: { status?: number; data?: { error?: { message?: string; errors?: { reason?: string }[] } | string } };
  errors?: { reason?: string }[];
  message?: string;
}

/** HTTP status of a Google API (gaxios) error, if it is one. */
export function googleStatus(error: unknown): number | undefined {
  const e = error as GoogleishError;
  const status = e?.status ?? e?.response?.status ?? (typeof e?.code === "number" ? e.code : undefined);
  return typeof status === "number" ? status : undefined;
}

export function googleReason(error: unknown): string | undefined {
  const e = error as GoogleishError;
  const data = e?.response?.data;
  const fromData = typeof data === "object" && data?.error && typeof data.error === "object" ? data.error.errors?.[0]?.reason : undefined;
  return e?.errors?.[0]?.reason ?? fromData;
}

function toResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const where = first?.path.length ? ` (${first.path.join(".")})` : "";
    return Response.json({ error: `${first?.message ?? "Invalid input"}${where}`, code: "invalid", issues: error.issues }, { status: 400 });
  }
  if (error instanceof Anthropic.CredentialsError) {
    return Response.json(
      { error: "No Claude credentials found. Set ANTHROPIC_API_KEY in .env.local or run `ant auth login`, then restart the dev server.", code: "claude_credentials" },
      { status: 500 },
    );
  }
  if (error instanceof Anthropic.APIError) {
    console.error("Claude API error", error.status, error.message);
    const message =
      error instanceof Anthropic.AuthenticationError
        ? "Claude credentials are missing or invalid. Set ANTHROPIC_API_KEY or run `ant auth login` (see README)."
        : error instanceof Anthropic.RateLimitError
          ? "Claude is rate limited right now. Try again in a minute."
          : `Claude API error (${error.status ?? "network"}). Try again.`;
    return Response.json({ error: message, code: "claude_error" }, { status: 502 });
  }
  const status = googleStatus(error);
  if (status === 401) {
    return Response.json({ error: "Google rejected the request. Please reconnect your calendar.", code: "reauth" }, { status: 401 });
  }
  if (status === 403 || status === 404 || status === 409 || status === 429) {
    const reason = googleReason(error);
    console.error("Google API error", status, reason, (error as Error).message);
    return Response.json({ error: `Google Calendar error (${status}${reason ? `: ${reason}` : ""}).`, code: "google_error" }, { status: 502 });
  }
  console.error(error);
  return Response.json({ error: "Something went wrong. Check the server log for details.", code: "internal" }, { status: 500 });
}

/**
 * Wrap a route handler so thrown errors become JSON responses. Every wrapped
 * handler runs per request (never prerendered at build time): they all read
 * the session cookie or per-user configuration.
 */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    await connection();
    try {
      return await handler(...args);
    } catch (error) {
      unstable_rethrow(error);
      return toResponse(error);
    }
  };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "invalid", "Request body must be JSON.");
  }
}
