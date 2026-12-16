// POST: create the Tutoring calendar and roster sheet (first time) and save settings.
import { readJson, route } from "@/lib/http";
import { HttpError } from "@/lib/http";
import { tutoringContext } from "@/lib/tutoring/context";
import { writeSettings } from "@/lib/tutoring/roster";
import { TutoringSettingsSchema } from "@/lib/tutoring/schema";

export const maxDuration = 60;

export const POST = route(async (request: Request) => {
  const settings = TutoringSettingsSchema.parse(await readJson(request));
  const ctx = await tutoringContext({ create: true });
  if (!ctx.hasSheets || !ctx.rosterId) throw new HttpError(409, "needs_sheets", "Allow Google Sheets access to use tutoring.");
  await writeSettings(ctx.sheets, ctx.rosterId, settings);
  return Response.json({ ok: true });
});
