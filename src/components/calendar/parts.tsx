"use client";

import { compactClock, type Placed, shortTitle } from "@/lib/calendarGrid";
import { colorHex } from "@/lib/colors";
import { eventTimeLabel } from "@/lib/client/format";
import { type AppEvent, isDeadlineKind, KIND_LABELS } from "@/lib/types";

/** The course color mixed into the surface, so text stays in ink colors on top. */
export function tint(hex: string, percent: number): string {
  return `color-mix(in srgb, ${hex} ${percent}%, var(--surface))`;
}

export function isMajorEvent(event: AppEvent): boolean {
  return event.kind === "exam" || event.kind === "project";
}

/** Spoken summary of an event, for buttons whose visible text is abbreviated. */
export function eventLabel(event: AppEvent, timeZone: string): string {
  return `${event.course} ${shortTitle(event)}, ${KIND_LABELS[event.kind]}, ${eventTimeLabel(event, timeZone)}`;
}

/** Course-colored dot; study blocks get a ring, matching the dashboard agenda. */
export function EventDot({ event, size = 8 }: { event: AppEvent; size?: number }) {
  const hex = colorHex(event.colorId);
  const study = event.kind === "study";
  return (
    <span
      aria-hidden
      className="inline-block flex-none rounded-full"
      style={{ width: size, height: size, background: study ? "transparent" : hex, boxShadow: study ? `inset 0 0 0 2px ${hex}` : undefined }}
    />
  );
}

/** One-line event entry used in month cells and the week view's due row. */
export function EventChip({
  placed,
  selected,
  timeZone,
  showCourse = true,
  onSelect,
}: {
  placed: Placed;
  selected: boolean;
  timeZone: string;
  showCourse?: boolean;
  onSelect: (placed: Placed) => void;
}) {
  const e = placed.event;
  const major = isMajorEvent(e);
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation();
        onSelect(placed);
      }}
      aria-label={eventLabel(e, timeZone)}
      title={eventLabel(e, timeZone)}
      className="flex w-full items-center gap-1 rounded-[5px] px-1 text-left text-[11.5px] leading-[1.2rem] hover:brightness-95"
      style={{
        background: major ? tint(colorHex(e.colorId), 24) : selected ? "var(--surface-2)" : undefined,
        outline: selected ? "2px solid var(--accent)" : undefined,
        outlineOffset: -1,
      }}
    >
      <EventDot event={e} />
      {placed.start >= 0 && <span className="flex-none tabular-nums text-ink-2">{compactClock(placed.start)}</span>}
      <span className={`min-w-0 truncate ${isDeadlineKind(e.kind) ? "font-medium" : ""}`}>
        {showCourse && <span className="text-ink-2">{e.course} </span>}
        {shortTitle(e)}
      </span>
    </button>
  );
}
