import { z } from "zod";
import { isDateKey, isTime, parseTime } from "@/lib/time";
import { DEADLINE_KINDS, MEETING_KINDS, WEEKDAYS } from "@/lib/types";

/**
 * What Claude returns from a syllabus. Kept to plain JSON-schema-friendly
 * types (no regex or length constraints), because structured outputs only
 * support a subset of JSON Schema. Formats are checked later by
 * SyllabusImportSchema, after the user has reviewed everything.
 */
export const ExtractedSyllabusSchema = z.object({
  course: z.object({
    code: z.string().describe("Short course code as students write it, e.g. 'CS 101' or 'MATH 221'. If none is given, a short subject name like 'Writing'."),
    title: z.string().describe("Full course title, e.g. 'Introduction to Computer Science'. Empty string if unknown."),
    termStart: z.string().nullable().describe("First day of classes, YYYY-MM-DD, or null if the syllabus does not say."),
    termEnd: z.string().nullable().describe("Last day of classes (not finals week unless classes run then), YYYY-MM-DD, or null."),
  }),
  meetings: z
    .array(
      z.object({
        kind: z.enum(MEETING_KINDS).describe("lecture, recitation (also discussion section or tutorial), or lab"),
        days: z.array(z.enum(WEEKDAYS)).describe("Weekdays this meeting repeats on, e.g. ['MO','WE']"),
        startTime: z.string().describe("Local start time, 24-hour HH:MM"),
        endTime: z.string().describe("Local end time, 24-hour HH:MM"),
        location: z.string().nullable(),
        needsReview: z.boolean().describe("true if any field was guessed or is ambiguous"),
        note: z.string().nullable().describe("Why it needs review, or other short context; null otherwise"),
      }),
    )
    .describe("Recurring weekly class meetings"),
  deadlines: z
    .array(
      z.object({
        kind: z.enum(DEADLINE_KINDS).describe("exam (midterms, finals, tests), project (projects, papers, essays, presentations), homework (problem sets, assignments, labs reports), quiz, or other"),
        title: z.string().describe("Short title without the course code, e.g. 'Midterm 1' or 'Problem Set 3'"),
        date: z.string().describe("Due or exam date, YYYY-MM-DD"),
        time: z.string().nullable().describe("Exam start time or due time, 24-hour HH:MM; null if no time is given"),
        endTime: z.string().nullable().describe("Exam end time, 24-hour HH:MM; null if unknown or not an exam"),
        needsReview: z.boolean().describe("true if the date or time was inferred rather than stated"),
        note: z.string().nullable(),
      }),
    )
    .describe("Every dated exam, assignment, project, quiz and other deliverable"),
  noClassDates: z
    .array(
      z.object({
        date: z.string().describe("YYYY-MM-DD"),
        reason: z.string().nullable(),
      }),
    )
    .describe("Individual dates with no class (holidays, breaks); list each day of a break separately"),
  warnings: z.array(z.string()).describe("Anything the student should double-check, in short sentences"),
});

export type ExtractedSyllabus = z.infer<typeof ExtractedSyllabusSchema>;

const dateKey = z.string().refine(isDateKey, "Use a YYYY-MM-DD date");
const time = z.string().refine(isTime, "Use a 24-hour HH:MM time");

export const CourseSchema = z.object({
  code: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(1, "Course code is required")
        .max(40)
        // Used in Calendar's "course=<code>" property filter.
        .refine((s) => !s.includes("="), "Course code can't contain '='"),
    ),
  title: z.string().trim().max(200).default(""),
  termStart: dateKey.nullable(),
  termEnd: dateKey.nullable(),
});

export const MeetingSchema = z
  .object({
    kind: z.enum(MEETING_KINDS),
    days: z.array(z.enum(WEEKDAYS)).min(1, "Pick at least one day"),
    startTime: time,
    endTime: time,
    location: z.string().trim().max(200).nullable().default(null),
  })
  .refine((m) => parseTime(m.endTime) > parseTime(m.startTime), "Class must end after it starts");

export const DeadlineSchema = z.object({
  kind: z.enum(DEADLINE_KINDS),
  title: z.string().trim().min(1, "Title is required").max(200),
  date: dateKey,
  time: time.nullable(),
  endTime: time.nullable().default(null),
});

/** What the review screen sends to the import endpoint. */
export const SyllabusImportSchema = z
  .object({
    course: CourseSchema,
    meetings: z.array(MeetingSchema).max(20),
    deadlines: z.array(DeadlineSchema).max(300),
    noClassDates: z.array(dateKey).max(120),
  })
  .superRefine((value, ctx) => {
    if (value.meetings.length === 0) return;
    const { termStart, termEnd } = value.course;
    if (!termStart || !termEnd) {
      ctx.addIssue({ code: "custom", path: ["course", "termStart"], message: "Term start and end dates are needed for weekly classes" });
    } else if (termEnd < termStart) {
      ctx.addIssue({ code: "custom", path: ["course", "termEnd"], message: "Term must end after it starts" });
    }
  });

export type SyllabusImport = z.infer<typeof SyllabusImportSchema>;
export type MeetingInput = z.infer<typeof MeetingSchema>;
export type DeadlineInput = z.infer<typeof DeadlineSchema>;
