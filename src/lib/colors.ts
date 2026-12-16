// Google Calendar event colors (colorId 1-11) with the hex values the Calendar
// UI shows today. (The colors.get API still reports the older pastel palette,
// so the UI values are kept here instead.)

export interface EventColor {
  id: string;
  name: string;
  hex: string;
}

export const EVENT_COLORS: Record<string, EventColor> = {
  "1": { id: "1", name: "Lavender", hex: "#7986cb" },
  "2": { id: "2", name: "Sage", hex: "#33b679" },
  "3": { id: "3", name: "Grape", hex: "#8e24aa" },
  "4": { id: "4", name: "Flamingo", hex: "#e67c73" },
  "5": { id: "5", name: "Banana", hex: "#f6bf26" },
  "6": { id: "6", name: "Tangerine", hex: "#f4511e" },
  "7": { id: "7", name: "Peacock", hex: "#039be5" },
  "8": { id: "8", name: "Graphite", hex: "#616161" },
  "9": { id: "9", name: "Blueberry", hex: "#3f51b5" },
  "10": { id: "10", name: "Basil", hex: "#0b8043" },
  "11": { id: "11", name: "Tomato", hex: "#d50000" },
};

/** Order in which new courses receive colors: neighbours differ in hue as much as possible. */
export const COLOR_ORDER = ["9", "11", "10", "6", "3", "7", "5", "4", "2", "1", "8"] as const;

export const FALLBACK_COLOR_HEX = "#8a8f98";

export function colorHex(colorId: string | null | undefined): string {
  return (colorId && EVENT_COLORS[colorId]?.hex) || FALLBACK_COLOR_HEX;
}

export function isColorId(value: string): boolean {
  return value in EVENT_COLORS;
}

/**
 * Pick a color for `course`. Courses that already have a color keep it; a new
 * course gets the first unused color in COLOR_ORDER, wrapping around once all
 * eleven are taken.
 */
export function assignCourseColor(existing: ReadonlyMap<string, string>, course: string): string {
  const current = existing.get(course);
  if (current) return current;
  const used = new Set(existing.values());
  const free = COLOR_ORDER.find((id) => !used.has(id));
  return free ?? COLOR_ORDER[existing.size % COLOR_ORDER.length];
}
