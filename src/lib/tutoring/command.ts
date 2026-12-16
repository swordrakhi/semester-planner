// Plain-English schedule changes ("move Alex's Wednesday to Thursday 7pm"),
// parsed by rules in the browser: no AI call, no cost. Pure and unit-tested.
import { addDays, type DateKey, localParts, mondayOf, weekdayIndex } from "@/lib/time";
import { type Weekday } from "@/lib/types";

export interface CommandStudent {
  id: string;
  name: string;
  sessionMinutes: number;
  slot: { days: Weekday[]; start: string } | null;
}

export interface CommandSession {
  id: string;
  studentId: string;
  start: string;
  end: string;
}

export interface CommandContext {
  students: CommandStudent[];
  sessions: CommandSession[];
  /** Today in the calendar's time zone (YYYY-MM-DD). */
  today: DateKey;
  now: number;
  timeZone: string;
}

export type ScheduleAction =
  | { kind: "skip"; studentId: string; sessionId: string; label: string }
  | { kind: "move"; studentId: string; sessionId: string; date: DateKey; start: string; minutes: number; label: string }
  | { kind: "add"; studentId: string; date: DateKey; start: string; minutes: number; label: string }
  | { kind: "weekly"; studentId: string; days: Weekday[]; start: string; from: DateKey; label: string }
  | { kind: "stop"; studentId: string; label: string };

export type CommandResult = { ok: true; actions: ScheduleAction[] } | { ok: false; error: string };

// ---------------------------------------------------------------- tokens

const DAY_WORDS: [RegExp, number][] = [
  [/^sun/, 0],
  [/^mon/, 1],
  [/^tue/, 2],
  [/^wed/, 3],
  [/^thu/, 4],
  [/^fri/, 5],
  [/^sat/, 6],
];
const BY_INDEX: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

type DateRef = { kind: "date"; date: DateKey } | { kind: "weekday"; day: number; next: boolean; plural: boolean } | { kind: "week"; offset: number };

interface Token<T> {
  at: number;
  value: T;
}

/** Replace a match with spaces so later patterns don't see it, keeping positions. */
function blank(text: string, start: number, length: number): string {
  return text.slice(0, start) + " ".repeat(length) + text.slice(start + length);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** The first future-or-today date with this month and day. */
function nearestMonthDay(today: DateKey, month: number, day: number, year?: number): DateKey | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const y = year ?? Number(today.slice(0, 4));
  let key = `${y}-${pad(month)}-${pad(day)}`;
  if (!year && key < today) key = `${y + 1}-${pad(month)}-${pad(day)}`;
  return key;
}

function findDates(input: string, today: DateKey): { text: string; dates: Token<DateRef>[] } {
  let text = input;
  const dates: Token<DateRef>[] = [];
  const take = (re: RegExp, make: (m: RegExpExecArray) => DateRef | null) => {
    for (const m of [...text.matchAll(new RegExp(re.source, "g"))] as RegExpExecArray[]) {
      const ref = make(m);
      if (ref) dates.push({ at: m.index, value: ref });
      text = blank(text, m.index, m[0].length);
    }
  };

  take(/\b(this|next)\s+week\b/, (m) => ({ kind: "week", offset: m[1] === "next" ? 1 : 0 }));
  take(/\b(today|tonight|tonite)\b/, () => ({ kind: "date", date: today }));
  take(/\b(tomorrow|tmrw|tmr|tomorow)\b/, () => ({ kind: "date", date: addDays(today, 1) }));
  take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
    const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : undefined;
    const d = nearestMonthDay(today, Number(m[1]), Number(m[2]), year);
    return d ? { kind: "date", date: d } : null;
  });
  take(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/, (m) => {
    const d = nearestMonthDay(today, MONTHS.indexOf(m[1].slice(0, 3)) + 1, Number(m[2]));
    return d ? { kind: "date", date: d } : null;
  });
  take(/\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/, (m) => {
    const day = Number(m[1]);
    const [y, mo] = today.split("-").map(Number);
    let key = nearestMonthDay(today, mo, day, y);
    if (key && key < today) key = mo === 12 ? nearestMonthDay(today, 1, day, y + 1) : nearestMonthDay(today, mo + 1, day, y);
    return key ? { kind: "date", date: key } : null;
  });
  take(/\b(?:(this|next|on)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|tues|tue|weds|wed|thurs|thur|thu|fri|sat|sun|mon)(s)?\b/, (m) => {
    const word = m[2];
    const day = DAY_WORDS.find(([re]) => re.test(word))?.[1];
    if (day === undefined) return null;
    return { kind: "weekday", day, next: m[1] === "next", plural: word.endsWith("day") && Boolean(m[3]) };
  });
  return { text, dates: dates.sort((a, b) => a.at - b.at) };
}

/** Minutes (signed) from "an hour later", "30 min earlier", "push back 2 hours". */
function findShift(input: string): { text: string; shift: number | null } {
  const re = /\b(?:(back|later|earlier|up)\s+(?:by\s+)?)?(\d+(?:\.\d+)?|an?|one|half an?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b(?:\s+(later|earlier|back|forward|up))?/;
  const m = re.exec(input);
  if (!m) return { text: input, shift: null };
  const direction = m[4] ?? m[1];
  if (!direction) return { text: input, shift: null };
  const amount = /^half/.test(m[2]) ? 0.5 : /^(an?|one)$/.test(m[2]) ? 1 : Number(m[2]);
  const minutes = Math.round(amount * (/^h/.test(m[3]) ? 60 : 1));
  const sign = /earlier|up/.test(direction) ? -1 : 1;
  return { text: blank(input, m.index, m[0].length), shift: sign * minutes };
}

function findDuration(input: string): { text: string; minutes: number | null } {
  const m = /\bfor\s+(\d+(?:\.\d+)?|an?|one|half an?|an hour and a half)\s*(hours?|hrs?|h|minutes?|mins?|m)?\b/.exec(input);
  if (!m) return { text: input, minutes: null };
  let minutes: number;
  if (m[1] === "an hour and a half") minutes = 90;
  else {
    const amount = /^half/.test(m[1]) ? 0.5 : /^(an?|one)$/.test(m[1]) ? 1 : Number(m[1]);
    const unit = m[2] ?? (amount <= 4 ? "h" : "m");
    minutes = Math.round(amount * (/^h/.test(unit) ? 60 : 1));
  }
  if (minutes < 15 || minutes > 300) return { text: input, minutes: null };
  return { text: blank(input, m.index, m[0].length), minutes };
}

/** "8pm", "8:30 pm", "20:00", "at 8", "noon". Bare hours without am/pm are read as afternoon/evening. */
function findTimes(input: string): Token<string>[] {
  const out: Token<string>[] = [];
  for (const m of input.matchAll(/\b(noon|midnight)\b/g)) out.push({ at: m.index, value: m[1] === "noon" ? "12:00" : "00:00" });
  for (const m of input.matchAll(/(?:\b(at|@)\s*)?\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|a|p)?(?![\d/])/g)) {
    const [, at, h, min, ampm] = m;
    if (!at && !min && !ampm) continue;
    let hour = Number(h);
    const minutes = Number(min ?? 0);
    if (hour > 23 || minutes > 59) continue;
    if (ampm?.startsWith("p") && hour < 12) hour += 12;
    else if (ampm?.startsWith("a") && hour === 12) hour = 0;
    else if (!ampm && hour >= 1 && hour <= 10) hour += 12; // "at 7" means evening for tutoring
    out.push({ at: m.index, value: `${pad(hour)}:${pad(minutes)}` });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---------------------------------------------------------------- helpers

function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[,.!?;]+(?=\s|$)/g, " ")
    .replace(/\b(est|edt|et|eastern|pst|pdt|cst|cdt|mst|mdt)\b/g, " ")
    .replace(/\s+/g, " ")} `;
}

function findStudents(text: string, students: CommandStudent[]): CommandStudent[] {
  const words = (s: string) => s.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
  return students.filter((s) => {
    const full = s.name.toLowerCase();
    if (text.includes(` ${full} `)) return true;
    return words(s.name).some((w) => new RegExp(`\\b${w.replace(/[^a-z0-9]/g, "")}\\b`).test(text));
  });
}

function startOf(session: CommandSession, timeZone: string) {
  return localParts(Date.parse(session.start), timeZone);
}

function hhmm(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function formatWhen(date: DateKey, time: string | null): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  if (!time) return day;
  const [h, min] = time.split(":").map(Number);
  const clock = new Date(Date.UTC(2000, 0, 1, h, min)).toLocaleTimeString("en-US", { hour: "numeric", minute: min ? "2-digit" : undefined, timeZone: "UTC" });
  return `${day}, ${clock}`;
}

/** The dates a reference can mean, nearest first. */
function resolveDay(ref: DateRef, today: DateKey): DateKey[] {
  if (ref.kind === "date") return [ref.date];
  if (ref.kind === "week") {
    const monday = addDays(mondayOf(today), ref.offset * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => d >= today);
  }
  const ahead = (ref.day - weekdayIndex(today) + 7) % 7;
  return [addDays(today, ref.next && ahead === 0 ? 7 : ahead)];
}

function upcoming(ctx: CommandContext, studentId: string): CommandSession[] {
  return ctx.sessions.filter((s) => s.studentId === studentId && Date.parse(s.end) > ctx.now).sort((a, b) => a.start.localeCompare(b.start));
}

function sessionsOn(ctx: CommandContext, studentId: string, days: DateKey[]): CommandSession[] {
  return upcoming(ctx, studentId).filter((s) => days.includes(startOf(s, ctx.timeZone).date));
}

function describeSession(s: CommandSession, timeZone: string): string {
  const p = startOf(s, timeZone);
  return formatWhen(p.date, hhmm(p.minutes));
}

function slotText(days: Weekday[], start: string): string {
  const names: Record<Weekday, string> = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" };
  const order: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const list = order.filter((d) => days.includes(d)).map((d) => names[d]);
  return `${list.join(" & ")} at ${formatWhen("2000-01-01", start).split(", ").pop()}`;
}

// ---------------------------------------------------------------- parser

const STOP = /\b(stop|end|pause|no more|drop)\b.*\b(weekly|sessions?|tutoring|lessons?)\b|\bno more\b|\b(stop|end|pause)\b/;
const WEEKLY = /\b(every|each|weekly|from now on|going forward|permanently|regularly|now (on|meets|is|are))\b/;
const SKIP = /\b(skip|cancel|cancelled|canceled|cancell?ing|off|no session|not meeting|can'?t make|cannot make|won'?t make|remove|delete)\b/;
const MOVE = /\b(move|moved|reschedule|rescheduled|push|pushed|shift|change|switch|instead|bump)\b/;
const ADD = /\b(add|extra|another|book|schedule|also|plus|new session|makeup|make up|make-up)\b/;

/** Example phrasings; {a} and {b} become the first names of two of the tutor's students. */
export const COMMAND_EXAMPLES = [
  "Reschedule {a}'s Wednesday session to Thursday 7pm",
  "Skip {b} on Friday",
  "Add a session with {a} Saturday at 3pm for 90 min",
  "Push {b} tomorrow an hour later",
  "{a} is now Mondays and Thursdays at 7:30pm",
  "Cancel {b} next week",
];

export function parseScheduleCommand(input: string, ctx: CommandContext): CommandResult {
  const raw = normalize(input);
  if (raw.trim().length < 3) return { ok: false, error: "Type a change, like “Skip Alex on Friday”." };

  const mentioned = findStudents(raw, ctx.students);
  const everyone = /\b(everyone|everybody|all students|all sessions|all my sessions|all tutoring)\b/.test(raw);

  const { text: noShift, shift } = findShift(raw);
  const { text: noDuration, minutes: duration } = findDuration(noShift);
  const { text: rest, dates } = findDates(noDuration, ctx.today);
  const times = findTimes(rest);

  const plural = dates.some((d) => d.value.kind === "weekday" && d.value.plural);
  let kind: ScheduleAction["kind"];
  if (STOP.test(raw) && dates.length === 0 && times.length === 0) kind = "stop";
  else if (WEEKLY.test(raw) || plural) kind = "weekly";
  else if (SKIP.test(raw)) kind = "skip";
  else if (MOVE.test(raw) || shift !== null || /\bto\b/.test(raw)) kind = "move";
  else if (ADD.test(raw)) kind = "add";
  else return { ok: false, error: "Say what to do: skip, move, add a session, or set a new weekly time." };

  let targets = everyone && kind === "skip" ? ctx.students : mentioned;
  if (targets.length === 0) {
    // No name: fine when the date points at exactly one session.
    if (kind === "skip" || kind === "move") {
      const days = dates.length ? resolveDay(dates[0].value, ctx.today) : [];
      const found = ctx.students.filter((s) => sessionsOn(ctx, s.id, days).length > 0);
      if (found.length === 1) targets = found;
    }
    if (targets.length === 0) return { ok: false, error: `Which student? Mention a name, like ${ctx.students[0]?.name.split(" ")[0] ?? "Alex"}.` };
  }
  if (targets.length > 1 && kind !== "skip") return { ok: false, error: "Change one student at a time." };

  const actions: ScheduleAction[] = [];
  const tz = ctx.timeZone;

  for (const student of targets) {
    const first = student.name.split(" ")[0];

    if (kind === "stop") {
      if (!student.slot) return { ok: false, error: `${first} has no weekly sessions to stop.` };
      actions.push({ kind, studentId: student.id, label: `Stop ${first}'s weekly sessions (${slotText(student.slot.days, student.slot.start)}) from today. Past sessions stay.` });
      continue;
    }

    if (kind === "weekly") {
      const days = [...new Set(dates.filter((d) => d.value.kind === "weekday").map((d) => BY_INDEX[(d.value as { day: number }).day]))];
      if (days.length === 0) return { ok: false, error: "Which days? For example “Alex is now Mondays and Thursdays at 7pm”." };
      const start = times[0]?.value ?? student.slot?.start;
      if (!start) return { ok: false, error: "What time? For example “…at 7pm”." };
      const fromRef = /\b(starting|from|beginning|begin|effective|as of)\b/.test(raw) ? dates.find((d) => d.value.kind === "date") : undefined;
      const from = fromRef ? (fromRef.value as { date: DateKey }).date : ctx.today;
      actions.push({
        kind,
        studentId: student.id,
        days,
        start,
        from,
        label: `${first} meets every ${slotText(days, start)}, starting ${formatWhen(from, null)}${student.slot ? ` (was ${slotText(student.slot.days, student.slot.start)})` : ""}.`,
      });
      continue;
    }

    if (kind === "add") {
      const dateRef = dates[0];
      if (!dateRef) return { ok: false, error: "Which day? For example “Add a session with Alex Saturday at 3pm”." };
      const date = resolveDay(dateRef.value, ctx.today)[0];
      const start = times[0]?.value ?? student.slot?.start;
      if (!start) return { ok: false, error: "What time? For example “…at 3pm”." };
      const minutes = duration ?? student.sessionMinutes;
      actions.push({ kind, studentId: student.id, date, start, minutes, label: `Add a ${minutes}-minute session with ${first} on ${formatWhen(date, start)}.` });
      continue;
    }

    // skip / move: find which session(s) the text refers to.
    const split = kind === "move" ? /\b(to|until|till|into)\b/.exec(rest) : null;
    const splitAt = split ? split.index : Infinity;
    const sourceDates = dates.filter((d) => d.at < splitAt);
    const targetDates = dates.filter((d) => d.at > splitAt);
    const sourceTimes = times.filter((t) => t.at < splitAt);
    const targetTimes = times.filter((t) => t.at > splitAt);

    let candidates: CommandSession[];
    let wanted = "";
    if (sourceDates.length) {
      const days = sourceDates.flatMap((d) => resolveDay(d.value, ctx.today));
      candidates = sessionsOn(ctx, student.id, days);
      wanted = sourceDates[0].value.kind === "week" ? (sourceDates[0].value.offset ? " next week" : " this week") : ` on ${formatWhen(days[0], null)}`;
      if (sourceTimes.length) {
        const exact = candidates.filter((s) => hhmm(startOf(s, tz).minutes) === sourceTimes[0].value);
        if (exact.length) candidates = exact;
      }
    } else {
      // "next session" or nothing: the next one coming up.
      candidates = upcoming(ctx, student.id).slice(0, 1);
      wanted = " coming up";
    }
    if (candidates.length === 0) {
      if (everyone) continue;
      return { ok: false, error: `${first} has no session${wanted}.` };
    }

    if (kind === "skip") {
      const all = sourceDates.some((d) => d.value.kind === "week") || /\b(all|both)\b/.test(raw) ? candidates : candidates.slice(0, 1);
      for (const s of all) actions.push({ kind, studentId: student.id, sessionId: s.id, label: `Skip ${first} on ${describeSession(s, tz)}.` });
      continue;
    }

    const session = candidates[0];
    const from = startOf(session, tz);
    const length = Math.round((Date.parse(session.end) - Date.parse(session.start)) / 60_000);
    let date = from.date;
    let start = hhmm(from.minutes);
    if (shift !== null) {
      const total = from.minutes + shift;
      date = addDays(from.date, Math.floor(total / 1440));
      start = hhmm(((total % 1440) + 1440) % 1440);
    } else {
      // "to Thursday 7pm", "to 9pm"; without "to", a second date/time is the target.
      const tDate = targetDates[0] ?? (split ? undefined : sourceDates[1]);
      const tTime = targetTimes[0] ?? (split ? undefined : sourceDates.length ? sourceTimes.at(-1) : times[0]);
      if (!tDate && !tTime) return { ok: false, error: `Move ${first}'s session to when? For example “…to Thursday 7pm”.` };
      if (tDate) date = resolveDay(tDate.value, ctx.today)[0];
      if (tTime) start = tTime.value;
    }
    if (date < ctx.today) return { ok: false, error: "That new time is in the past." };
    actions.push({
      kind: "move",
      studentId: student.id,
      sessionId: session.id,
      date,
      start,
      minutes: duration ?? length,
      label: `Move ${first} from ${describeSession(session, tz)} to ${formatWhen(date, start)}.`,
    });
  }

  if (actions.length === 0) return { ok: false, error: "No matching sessions found." };
  return { ok: true, actions };
}
