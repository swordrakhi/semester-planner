"use client";

import { monthCellOrder, type Placed } from "@/lib/calendarGrid";
import { formatDay, plural } from "@/lib/client/format";
import type { DateKey } from "@/lib/time";
import { EventChip, EventDot } from "./parts";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Rows of events a cell shows before "+N more". */
const ROWS = 3;

interface Props {
  days: DateKey[];
  /** "YYYY-MM" of the month being shown; other days are dimmed. */
  month: string;
  today: DateKey;
  selectedDay: DateKey;
  selectedEventId: string | null;
  placed: Map<DateKey, Placed[]>;
  timeZone: string;
  /** Prefix chips with the course code; pointless when only one course is showing. */
  showCourse: boolean;
  onSelectDay: (day: DateKey) => void;
  onSelectEvent: (placed: Placed) => void;
}

export function MonthGrid({ days, month, today, selectedDay, selectedEventId, placed, timeZone, showCourse, onSelectDay, onSelectEvent }: Props) {
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-line">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, i) => {
          const items = [...(placed.get(day) ?? [])].sort(monthCellOrder);
          // A full cell keeps one row for "+N more" so every cell has the same height.
          const shown = items.length > ROWS ? items.slice(0, ROWS - 1) : items;
          const more = items.length - shown.length;
          const inMonth = day.startsWith(month);
          const isToday = day === today;
          const selected = day === selectedDay;
          const dateLabel = formatDay(day, { weekday: "long", month: "long", day: "numeric" });
          return (
            <div
              key={day}
              onClick={() => onSelectDay(day)}
              className={`relative min-h-[4.75rem] cursor-pointer p-1 sm:min-h-[7rem] sm:p-1.5 ${i % 7 !== 6 ? "border-r" : ""} ${i < days.length - 7 ? "border-b" : ""} border-line`}
              style={{ background: inMonth ? undefined : "var(--plane)" }}
            >
              {selected && <span aria-hidden className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-accent" />}
              <button
                type="button"
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelectDay(day);
                }}
                aria-label={`${dateLabel}${isToday ? " (today)" : ""}: ${items.length ? plural(items.length, "item") : "nothing scheduled"}`}
                aria-pressed={selected}
                className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums ${
                  isToday ? "bg-accent font-semibold text-white" : inMonth ? "font-medium text-ink" : "text-ink-2"
                }`}
              >
                {day.endsWith("-01") ? formatDay(day, { month: "short", day: "numeric" }) : Number(day.slice(8))}
              </button>

              <ul className="mt-1 hidden space-y-px sm:block">
                {shown.map((p) => (
                  <li key={`${p.event.id}-${day}`}>
                    <EventChip placed={p} selected={p.event.id === selectedEventId} timeZone={timeZone} showCourse={showCourse} onSelect={onSelectEvent} />
                  </li>
                ))}
              </ul>
              {more > 0 && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSelectDay(day);
                  }}
                  className="mt-px hidden rounded-[5px] px-1 text-[11.5px] font-medium leading-[1.2rem] text-ink-2 hover:bg-surface-2 hover:text-ink sm:block"
                >
                  +{more} more
                </button>
              )}

              {/* Phones: colored dots only; the day panel below lists everything. */}
              {items.length > 0 && (
                <div aria-hidden className="mt-1 flex flex-wrap gap-0.5 px-0.5 sm:hidden">
                  {items.slice(0, 6).map((p) => (
                    <EventDot key={`${p.event.id}-${day}`} event={p.event} size={6} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
