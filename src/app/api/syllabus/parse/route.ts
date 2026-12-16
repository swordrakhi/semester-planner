import type { ParseResponse } from "@/lib/api-types";
import { calendarContext } from "@/lib/context";
import { HttpError, route } from "@/lib/http";
import { MAX_PDF_BYTES, pdfTooLargeMessage } from "@/lib/limits";
import { extractSyllabus, MAX_TEXT_CHARS } from "@/lib/syllabus/extract";
import { dateKeyOf, isDateKey } from "@/lib/time";

// Reading a long PDF with Claude can take a while.
export const maxDuration = 300;

function optionalDate(value: FormDataEntryValue | null): string | undefined {
  return typeof value === "string" && isDateKey(value) ? value : undefined;
}

export const POST = route(async (request: Request) => {
  // Signed-in users only, and their calendar time zone anchors the dates.
  const { timeZone } = await calendarContext();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "invalid", "Send the syllabus as a form upload.");
  }

  const file = form.get("file");
  const text = form.get("text");
  let pdf: { data: Buffer; name: string } | undefined;

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PDF_BYTES) throw new HttpError(413, "too_large", pdfTooLargeMessage());
    const data = Buffer.from(await file.arrayBuffer());
    if (data.subarray(0, 5).toString("latin1") !== "%PDF-") throw new HttpError(400, "invalid", "That file is not a PDF.");
    pdf = { data, name: file.name || "syllabus.pdf" };
  }

  const pasted = typeof text === "string" ? text.trim() : "";
  if (!pdf && !pasted) throw new HttpError(400, "invalid", "Upload a PDF or paste the course schedule.");
  if (!pdf && pasted.length > MAX_TEXT_CHARS) throw new HttpError(413, "too_large", "That text is too long. Paste just the schedule section.");

  const courseHint = form.get("courseHint");
  const syllabus = await extractSyllabus({
    pdf,
    text: pdf ? undefined : pasted,
    timeZone,
    today: dateKeyOf(Date.now(), timeZone),
    termStart: optionalDate(form.get("termStart")),
    termEnd: optionalDate(form.get("termEnd")),
    courseHint: typeof courseHint === "string" && courseHint.trim() ? courseHint.trim().slice(0, 60) : undefined,
  });

  return Response.json({ syllabus } satisfies ParseResponse);
});
