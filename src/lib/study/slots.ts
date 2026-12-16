// Pure slot finder for the Smart Study Block Generator. Given busy intervals
// (from the freebusy API) and a deadline, pick 1-hour prep blocks in free gaps
// during the days leading up to it.
import {
  addDays,
  type DateKey,
  dateKeyOf,
  MINUTE,
  parseTime,
  zonedInstant,
} from "@/lib/time";
import { STUDY_BLOCK_MINUTES, STUDY_DAYS_BEFORE, type StudyPrefs } from "@/lib/types";

export interface Interval {
  start: number;
  end: number;
}

export interface SlotRequest {
  busy: Interval[];
  /** Instant the exam starts / the item is due. */
  deadline: number;
  prefs: Pick<StudyPrefs, "dayStart" | "dayEnd" | "preferredStart" | "blocksPerDay" | "bufferMinutes">;
  now: number;
  timeZone: string;
  /** Defaults to STUDY_DAYS_BEFORE. */
  daysBefore?: number;
  /** Defaults to STUDY_BLOCK_MINUTES. */
  blockMinutes?: number;
}

export interface SlotResult {
  slots: Interval[];
  /** Days in the prep window where no block could be placed (past, or fully booked). */
  skippedDays: DateKey[];
}

const SNAP = 30 * MINUTE;
/** A block never starts sooner than this from now. */
const LEAD_TIME = 30 * MINUTE;

/** Merge overlapping or touching intervals; returns a new sorted array. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .map((i) => ({ ...i }))
    .sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push(interval);
    }
  }
  return merged;
}

/** Free gaps inside `window` that do not touch any busy interval. */
export function freeGaps(window: Interval, busy: Interval[]): Interval[] {
  const gaps: Interval[] = [];
  let cursor = window.start;
  for (const b of mergeIntervals(busy)) {
    if (b.end <= cursor) continue;
    if (b.start >= window.end) break;
    if (b.start > cursor) gaps.push({ start: cursor, end: Math.min(b.start, window.end) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= window.end) break;
  }
  if (cursor < window.end) gaps.push({ start: cursor, end: window.end });
  return gaps;
}

/**
 * Choose up to `count` blocks on one local day. Candidates start on :00/:30
 * of local time; the one closest to the preferred start wins (earlier on ties).
 * Chosen blocks become busy (with buffer) before the next pick.
 */
function pickOnDay(
  day: DateKey,
  latestEnd: number,
  busy: Interval[],
  req: SlotRequest,
  count: number,
): Interval[] {
  const { prefs, timeZone, now } = req;
  const block = (req.blockMinutes ?? STUDY_BLOCK_MINUTES) * MINUTE;
  const buffer = prefs.bufferMinutes * MINUTE;
  const midnight = zonedInstant(day, "00:00", timeZone);
  const windowStart = Math.max(zonedInstant(day, prefs.dayStart, timeZone), now + LEAD_TIME);
  const windowEnd = Math.min(
    parseTime(prefs.dayEnd) === 0 ? zonedInstant(addDays(day, 1), "00:00", timeZone) : zonedInstant(day, prefs.dayEnd, timeZone),
    latestEnd,
  );
  if (windowEnd - windowStart < block) return [];

  const preferred = zonedInstant(day, prefs.preferredStart, timeZone);
  const padded = busy.map((b) => ({ start: b.start - buffer, end: b.end + buffer }));
  const chosen: Interval[] = [];

  for (let i = 0; i < count; i++) {
    const gaps = freeGaps({ start: windowStart, end: windowEnd }, padded);
    let best: Interval | null = null;
    let bestScore = Infinity;
    for (const gap of gaps) {
      // Snap relative to local midnight so :00/:30 holds in any UTC offset.
      let t = midnight + Math.ceil((gap.start - midnight) / SNAP) * SNAP;
      for (; t + block <= gap.end; t += SNAP) {
        const score = Math.abs(t - preferred);
        if (score < bestScore) {
          best = { start: t, end: t + block };
          bestScore = score;
        }
      }
    }
    if (!best) break;
    chosen.push(best);
    padded.push({ start: best.start - buffer, end: best.end + buffer });
  }
  return chosen;
}

/**
 * Find study slots for a deadline.
 *
 * - Primary days: the `daysBefore` local days before the deadline's day, each
 *   getting up to `blocksPerDay` blocks.
 * - If that falls short (days in the past, or fully booked), the deadline day
 *   itself is used for the shortfall, ending at least one buffer before the
 *   deadline.
 */
export function findStudySlots(req: SlotRequest): SlotResult {
  const { deadline, timeZone, prefs } = req;
  const daysBefore = req.daysBefore ?? STUDY_DAYS_BEFORE;
  const blocksPerDay = Math.max(1, Math.floor(prefs.blocksPerDay));
  const buffer = prefs.bufferMinutes * MINUTE;
  const deadlineDay = dateKeyOf(deadline, timeZone);

  const busy: Interval[] = [...req.busy];
  const slots: Interval[] = [];
  const skippedDays: DateKey[] = [];

  for (let offset = daysBefore; offset >= 1; offset--) {
    const day = addDays(deadlineDay, -offset);
    const picked = pickOnDay(day, deadline - buffer, busy, req, blocksPerDay);
    if (picked.length === 0) skippedDays.push(day);
    slots.push(...picked);
    busy.push(...picked);
  }

  const target = daysBefore * blocksPerDay;
  if (slots.length < target) {
    const picked = pickOnDay(deadlineDay, deadline - buffer, busy, req, target - slots.length);
    slots.push(...picked);
  }

  slots.sort((a, b) => a.start - b.start);
  return { slots, skippedDays };
}
