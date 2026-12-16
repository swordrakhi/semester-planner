// Gentle reminders shown while logging a session (SAT program conventions).
import type { SessionLog } from "./schema";

/** Expected focus of the session after session 1, 2 and 3. */
const ONBOARDING_NEXT: Record<number, { words: string[]; label: string }> = {
  1: { words: ["english", "eval"], label: "English eval" },
  2: { words: ["math", "review"], label: "Math review" },
  3: { words: ["english", "review"], label: "English review" },
};

const DAILY_GOAL_MINUTES = 60;

/** Minutes per day mentioned in a homework note, if it states one ("30 min a day", "1 hr daily", "45 minutes"). */
export function dailyMinutes(text: string): number | null {
  const t = text.toLowerCase();
  const hours = t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
  const minutes = t.match(/(\d+)\s*(?:minutes?|mins?|m)\b/);
  if (!hours && !minutes) return null;
  return (hours ? parseFloat(hours[1]) * 60 : 0) + (minutes ? parseInt(minutes[1], 10) : 0);
}

const isEmpty = (v: string) => !v.trim() || /^(—|-|none|n\/a|na)$/i.test(v.trim());

export function sessionFlags(log: Pick<SessionLog, "sessionNo" | "hwAssigned" | "nextFocus">): string[] {
  const flags: string[] = [];
  if (isEmpty(log.hwAssigned)) {
    flags.push("No homework assigned. The expectation is about 1 hour of portal work a day.");
  } else {
    const minutes = dailyMinutes(log.hwAssigned);
    if (minutes !== null && minutes < DAILY_GOAL_MINUTES) {
      flags.push(`Homework looks like ${minutes} minutes a day, under the usual 1 hour of portal work.`);
    }
  }
  if (log.sessionNo === 2 && !/bluebook/i.test(log.hwAssigned)) {
    flags.push("After session 2, a Bluebook full practice test is usually assigned.");
  }
  const expected = ONBOARDING_NEXT[log.sessionNo];
  if (expected && !isEmpty(log.nextFocus)) {
    const focus = log.nextFocus.toLowerCase();
    if (!expected.words.every((w) => focus.includes(w))) {
      flags.push(`Session ${log.sessionNo + 1} is usually the ${expected.label} (Math eval → English eval → Math review → English review).`);
    }
  }
  return flags;
}
