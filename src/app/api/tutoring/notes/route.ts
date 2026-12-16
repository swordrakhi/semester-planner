// POST: rough session notes -> tracker fields and a summary email draft (Claude).
import { z } from "zod";
import { readJson, route } from "@/lib/http";
import type { NotesResponse } from "@/lib/tutoring/api-types";
import { findStudent, readyTutoring } from "@/lib/tutoring/context";
import { MAX_NOTES_CHARS, sortNotes } from "@/lib/tutoring/notes";

export const maxDuration = 120;

const Body = z.object({
  studentId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sessionNo: z.number().int().min(1).max(999),
  notes: z.string().trim().min(10, "Write a few notes first").max(MAX_NOTES_CHARS),
  choices: z.record(z.string().max(40), z.array(z.string().max(200)).max(30)).optional(),
});

export const POST = route(async (request: Request) => {
  const input = Body.parse(await readJson(request));
  const ctx = await readyTutoring();
  const student = findStudent(ctx.roster, input.studentId);
  const sorted = await sortNotes({ notes: input.notes, studentName: student.name, date: input.date, sessionNo: input.sessionNo, choices: input.choices });
  return Response.json(sorted satisfies NotesResponse);
});
