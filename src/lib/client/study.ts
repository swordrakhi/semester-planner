import type { StudyOutcomeDTO } from "@/lib/api-types";
import { formatDateTime, formatDay, plural } from "./format";

/** One-sentence summary of where study blocks landed. */
export function describeStudy(outcome: StudyOutcomeDTO, timeZone: string): string {
  const parts: string[] = [];
  if (outcome.blocks.length === 0) {
    parts.push(`No free hour found for “${outcome.title}” in the 3 days before it.`);
  } else {
    parts.push(`${plural(outcome.blocks.length, "study block")} for “${outcome.title}”: ${outcome.blocks.map((b) => formatDateTime(b.start, timeZone)).join(", ")}.`);
  }
  if (outcome.skippedDays.length > 0 && outcome.blocks.length > 0) {
    parts.push(`No room on ${outcome.skippedDays.map((d) => formatDay(d)).join(", ")}.`);
  }
  return parts.join(" ");
}
