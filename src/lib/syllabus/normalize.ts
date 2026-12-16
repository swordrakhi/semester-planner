// Tolerant clean-up of Claude's strings before they reach form inputs, which
// only accept HH:MM and YYYY-MM-DD.
import { isDateKey, isTime } from "@/lib/time";

/** "2:00 PM", "2pm", "14:00", "9:5" -> "HH:MM"; unknown formats -> null. */
export function normalizeTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const s = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (s === "noon") return "12:00";
  if (s === "midnight") return "00:00";
  let m = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (m) {
    const t = `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}`;
    return isTime(t) ? t : null;
  }
  m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/);
  if (m) {
    let hour = Number(m[1]);
    const minute = Number(m[2] ?? "0");
    if (hour < 1 || hour > 12 || minute > 59) return null;
    if (m[3] === "a" && hour === 12) hour = 0;
    if (m[3] === "p" && hour !== 12) hour += 12;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  return null;
}

export function normalizeDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const s = value.trim().slice(0, 10);
  return isDateKey(s) ? s : null;
}
