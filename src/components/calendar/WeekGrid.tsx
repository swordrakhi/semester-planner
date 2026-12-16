"use client";

import type { CSSProperties } from "react";
import { compactClock, hourBounds, packColumns, type Placed, shortTitle } from "@/lib/calendarGrid";
import { colorHex } from "@/lib/colors";
import { formatDay } from "@/lib/client/format";
import type { DateKey } from "@/lib/time";
import type { StudyPrefs } from "@/lib/types";
import { EventChip, eventLabel, isMajorEvent, tint } from "./parts";

const HOUR_PX = 48;
const MIN_BLOCK_PX = 20;
const COLUMNS = "grid-cols-[3.25rem_repeat(7,minmax(0,1fr))]";
/** Every row reserves the scrollbar's width so day columns line up with the scrolling grid. */
const GUTTER = { overflowY: "hidden", scrollbarGutter: "stable" } as const;

function hourLabel(hour: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 || hour === 24 ? "AM" : "PM"}`;
}

interface Props {
  days: DateKey[];
  today: DateKey;
  /** Minutes after local midnight right now. */
  nowMinutes: number;
  placed: Map<DateKey, Placed[]>;
  prefs: StudyPrefs;
  selectedDay: DateKey;
  selectedEventId: string | null;
  timeZone: string;
  /** Show course codes; pointless when only one course is showing. */
  showCourse: boolean;
  onSelectDay: (day: DateKey) => void;
  onSelectEvent: (placed: Placed) => void;
}

export function WeekGrid({ days, today, nowMinutes, placed, prefs, selectedDay, selectedEventId, timeZone, showCourse, onSelectDay, onSelectEvent }: Props) {
  const perDay = days.map((day) => placed.get(day) ?? []);
  const { startHour, endHour } = hourBounds(perDay.flat(), prefs.dayStart, prefs.dayEnd);
  const pxPerMinute = HOUR_PX / 60;
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[42rem]">
          <div className={`grid ${COLUMNS} border-b border-line`} style={GUTTER}>
            <div />
            {days.map((day) => {
              const selected = day === selectedDay;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => onSelectDay(day)}
                  aria-pressed={selected}
                  aria-label={`${formatDay(day, { weekday: "long", month: "long", day: "numeric" })}${day === today ? " (today)" : ""}`}
                  className="flex flex-col items-center gap-0.5 border-l border-line py-2"
                  style={{ background: selected ? "var(--accent-soft)" : undefined }}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">{formatDay(day, { weekday: "short" })}</span>
                  <span
                    className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm tabular-nums ${
                      day === today ? "bg-accent font-semibold text-white" : "font-medium"
                    }`}
                  >
                    {Number(day.slice(8))}
                  </span>
                </button>
              );
            })}
          </div>

          {/* All-day items and assignments, which are a due time rather than a block of time. */}
          <div className={`grid ${COLUMNS} border-b border-line`} style={GUTTER}>
            <div className="px-1.5 py-1.5 text-right text-[10px] font-semibold uppercase leading-5 tracking-wide text-ink-2">Due</div>
            {perDay.map((items, i) => (
              <div key={days[i]} className="min-h-9 space-y-px border-l border-line p-1" onClick={() => onSelectDay(days[i])}>
                {items
                  .filter((p) => p.banner)
                  .map((p) => (
                    <EventChip
                      key={p.event.id}
                      placed={p}
                      selected={p.event.id === selectedEventId}
                      timeZone={timeZone}
                      showCourse={false}
                      onSelect={onSelectEvent}
                    />
                  ))}
              </div>
            ))}
          </div>

          <div className="max-h-[68vh] overflow-y-auto" style={{ scrollbarGutter: "stable" }}>
            <div className={`relative grid ${COLUMNS}`} style={{ height: hours.length * HOUR_PX }}>
              <div className="relative" aria-hidden>
                {hours.map((h, i) => (
                  <span
                    key={h}
                    className="absolute right-1.5 text-[10px] tabular-nums text-ink-2"
                    style={{ top: i * HOUR_PX, transform: i === 0 ? "translateY(2px)" : "translateY(-50%)" }}
                  >
                    {hourLabel(h)}
                  </span>
                ))}
              </div>

              {perDay.map((items, i) => {
                const day = days[i];
                const timed = packColumns(items.filter((p) => !p.banner));
                const showNow = day === today && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
                return (
                  <div
                    key={day}
                    className="relative border-l border-line"
                    style={{ backgroundImage: "linear-gradient(to bottom, var(--line) 1px, transparent 1px)", backgroundSize: `100% ${HOUR_PX}px` }}
                    onClick={() => onSelectDay(day)}
                  >
                    {timed.map(({ item: p, column, columns }) => {
                      const e = p.event;
                      const hex = colorHex(e.colorId);
                      const study = e.kind === "study";
                      const major = isMajorEvent(e);
                      const height = Math.max((p.end - p.start) * pxPerMinute, MIN_BLOCK_PX);
                      const selected = e.id === selectedEventId;
                      const style: CSSProperties = {
                        top: (p.start - startHour * 60) * pxPerMinute,
                        height,
                        left: `calc(${(column / columns) * 100}% + 2px)`,
                        width: `calc(${100 / columns}% - 4px)`,
                        background: study ? "var(--surface)" : tint(hex, major ? 32 : 16),
                        borderStyle: study ? "dashed" : "solid",
                        borderWidth: study ? "1.5px" : "0 0 0 3px",
                        borderColor: hex,
                        outline: selected ? "2px solid var(--accent)" : undefined,
                        outlineOffset: 1,
                        zIndex: selected ? 10 : undefined,
                      };
                      return (
                        <button
                          key={e.id}
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onSelectEvent(p);
                          }}
                          aria-label={eventLabel(e, timeZone)}
                          title={eventLabel(e, timeZone)}
                          className="absolute overflow-hidden rounded-md px-1.5 py-0.5 text-left text-[11.5px] leading-tight"
                          style={style}
                        >
                          {height < 34 ? (
                            <div className="truncate">
                              <span className={major ? "font-semibold" : "font-medium"}>{shortTitle(e)}</span>
                              {showCourse && <span className="text-ink-2"> {e.course}</span>}
                            </div>
                          ) : (
                            <>
                              <div className={`truncate ${major ? "font-semibold" : "font-medium"}`}>{shortTitle(e)}</div>
                              <div className="truncate text-ink-2">
                                {showCourse && `${e.course} · `}
                                {compactClock(p.start)}–{compactClock(p.end)}
                              </div>
                              {height >= 62 && e.location && <div className="truncate text-ink-2">{e.location}</div>}
                            </>
                          )}
                        </button>
                      );
                    })}
                    {showNow && (
                      <div aria-hidden className="pointer-events-none absolute inset-x-0 z-20" style={{ top: (nowMinutes - startHour * 60) * pxPerMinute }}>
                        <div className="relative h-0.5 bg-accent">
                          <span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-accent" />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
