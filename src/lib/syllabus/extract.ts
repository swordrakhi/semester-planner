import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { HttpError } from "@/lib/http";
import { applyClassTimeToExams } from "./classTime";
import { type ExtractedSyllabus, ExtractedSyllabusSchema } from "./schema";

export const SYLLABUS_MODEL = "claude-opus-5-5";
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_TEXT_CHARS = 200_000;

const SYSTEM_PROMPT = `You read college course syllabi and extract the schedule so it can be added to a student's Google Calendar.

What to extract:
- course: the course code as students write it (e.g. "CS 101") and the full title; the first and last days of classes when stated or clearly implied by a week-by-week schedule.
- meetings: each recurring weekly class meeting — lectures; recitations, discussion sections and tutorials ("recitation"); labs — with weekdays and 24-hour start/end times. If several sections are listed and the student's section is unclear, include the first one, set needsReview and say so in the note.
- deadlines: every dated exam, quiz, homework or problem set, project, paper, presentation and other deliverable. Midterms, finals and tests are "exam"; papers, essays and presentations are "project". Expand repeating rules ("problem sets due every Friday") into one entry per due date inside the term when the term dates are known, and set needsReview on those entries.
- noClassDates: every individual date without class (holidays, breaks, cancelled sessions). List each class day of a break separately.

Rules:
- Never invent a date or time. Use null for a time that is not stated. If an exam is "in class" or only has a date, leave its time null: the app fills in the class time itself.
- Resolve relative dates ("Week 5 Thursday", "Tue 2/14") from the term start. Week 1 is the week containing the first day of classes. If a year is missing, pick the year that puts the date in the term closest to today.
- Dates are YYYY-MM-DD. Times are 24-hour HH:MM ("11:59 PM" is "23:59", "noon" is "12:00").
- Whenever you infer rather than read something, set needsReview to true and give a short reason in note.
- Put anything the student should double-check in warnings, in short sentences (for example "Final exam time is TBA").`;

export interface ExtractInput {
  pdf?: { data: Buffer; name: string };
  text?: string;
  timeZone: string;
  today: string;
  termStart?: string;
  termEnd?: string;
  courseHint?: string;
}

function contextLines(input: ExtractInput): string {
  const lines = [`Today is ${input.today}. The student's calendar time zone is ${input.timeZone}.`];
  if (input.termStart || input.termEnd) {
    lines.push(`The student says the term runs ${input.termStart ?? "?"} to ${input.termEnd ?? "?"}; use these dates when the syllabus does not give them.`);
  }
  if (input.courseHint) lines.push(`The student calls this course "${input.courseHint}".`);
  lines.push("Extract the schedule from the syllabus above.");
  return lines.join("\n");
}

/**
 * One Claude call that turns a syllabus PDF or pasted text into structured
 * meetings, deadlines and no-class dates. Midterms with only a date are then
 * placed in their class slot (see applyClassTimeToExams).
 */
export async function extractSyllabus(input: ExtractInput): Promise<ExtractedSyllabus> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.pdf) {
    content.push({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: input.pdf.data.toString("base64") },
      title: input.pdf.name,
    });
  } else if (input.text) {
    content.push({ type: "text", text: `<syllabus>\n${input.text}\n</syllabus>` });
  } else {
    throw new HttpError(400, "invalid", "Upload a PDF or paste the course schedule.");
  }
  content.push({ type: "text", text: contextLines(input) });

  const client = new Anthropic();
  // Streaming keeps a long syllabus (and its thinking) from hitting HTTP timeouts.
  const message = await client.beta.messages
    .stream({
      model: SYLLABUS_MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "high", format: betaZodOutputFormat(ExtractedSyllabusSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content }],
    })
    .finalMessage();

  if (message.stop_reason === "refusal") {
    throw new HttpError(422, "refused", "Claude declined to process this document. Try pasting just the schedule section as text.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new HttpError(422, "too_long", "This syllabus is too long to process in one pass. Try pasting just the schedule section.");
  }
  if (!message.parsed_output) {
    throw new HttpError(502, "parse_failed", "Claude's answer could not be read. Please try again.");
  }
  return applyClassTimeToExams(message.parsed_output);
}
