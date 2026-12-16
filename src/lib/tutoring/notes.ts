import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { HttpError } from "@/lib/http";
import { EmailDraftSchema, SessionNotesSchema } from "./schema";

export const NOTES_MODEL = "claude-opus-5-5";
export const MAX_NOTES_CHARS = 20_000;

const SortedNotesSchema = z.object({
  log: SessionNotesSchema,
  email: EmailDraftSchema,
  missing: z.array(z.string()).max(10),
});
export type SortedNotes = z.infer<typeof SortedNotesSchema>;

const SYSTEM_PROMPT = `You help a tutor turn rough notes from a tutoring session into (1) one row of the student's progress tracker and (2) a short same-day summary email to the parent.

Tracker fields (keep each to a phrase or two, in the tutor's own words — tighten, don't invent):
- punctuality: on time, or late and by how much
- hwAssigned: exactly what homework was assigned for next time
- hwCompleted: whether the homework due today was done, and how much
- materials: materials used (slides, question sets, practice tests, tools)
- concepts: concepts, strategies and foundations covered
- testData: diagnostic or practice-test scores and section breakdowns
- engagement: engagement and behavior
- motivation: motivation or commitment concerns; "None" if the notes show none
- weakPoints: weak points and repeated patterns
- nextFocus: the focus of the next session
Write "—" for any field the notes don't cover, and list those fields by name in missing.

Email parts (warm, polished, plain language a parent understands):
- workedOn: one or two sentences on what the session covered
- progress: one specific win from the notes; if the notes give none, say what the student practiced, without inventing a result
- areasToImprove: two or three specific patterns from the notes
- homework: the exact assignments
- nextSteps: what the next session will focus on
- closing: one honest sentence about the student (the app adds a standard closing line and the signature)
Never promise scores, admissions results or outcomes. Never invent details that aren't in the notes.`;

export interface SortNotesInput {
  notes: string;
  studentName: string;
  date: string;
  sessionNo: number;
  /** Fields whose tracker column is a dropdown: the answer must be one of these. */
  choices?: Partial<Record<string, string[]>>;
}

/** Tells Claude which fields are dropdowns in the sheet and what they allow. */
function choiceText(choices: SortNotesInput["choices"]): string {
  const lines = Object.entries(choices ?? {})
    .filter(([, options]) => options?.length)
    .map(([field, options]) => `- ${field}: ${options!.map((o) => JSON.stringify(o)).join(", ")}`);
  if (!lines.length) return "";
  return `These fields are dropdowns in the tracker. Use one of the listed values exactly, or "" if the notes don't say:\n${lines.join("\n")}\n\n`;
}

/** One Claude call: rough notes -> tracker fields + email parts. */
export async function sortNotes(input: SortNotesInput): Promise<SortedNotes> {
  const client = new Anthropic();
  const message = await client.beta.messages
    .stream({
      model: NOTES_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: betaZodOutputFormat(SortedNotesSchema) },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `<session student="${input.studentName.replace(/"/g, "'")}" date="${input.date}" number="${input.sessionNo}">\n${input.notes}\n</session>\n\n${choiceText(input.choices)}Sort these notes into the tracker fields and the email parts.`,
        },
      ],
    })
    .finalMessage();

  if (message.stop_reason === "refusal") throw new HttpError(422, "refused", "Claude declined to process these notes. Fill in the fields by hand instead.");
  if (message.stop_reason === "max_tokens") throw new HttpError(422, "too_long", "These notes are too long to sort in one pass. Try a shorter version.");
  if (!message.parsed_output) throw new HttpError(502, "parse_failed", "Claude's answer could not be read. Please try again.");
  return message.parsed_output;
}
