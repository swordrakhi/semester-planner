"use client";

import { colorHex } from "@/lib/colors";
import { formatClock, plural, relativeDay } from "@/lib/client/format";
import type { DateKey } from "@/lib/time";
import { KIND_LABELS } from "@/lib/types";
import type { RadarItem } from "@/lib/workload";

interface Props {
  items: RadarItem[];
  plannedCount: number;
  timeZone: string;
  today: DateKey;
  planning: string | null;
  onPlan: (item: RadarItem) => void;
}

export function NeedsPlan({ items, plannedCount, timeZone, today, planning, onPlan }: Props) {
  return (
    <section className="card p-5" aria-labelledby="needs-plan-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="needs-plan-title" className="font-semibold">
          Needs a study plan
        </h2>
        {plannedCount > 0 && <span className="text-xs text-ink-2">{plannedCount} planned</span>}
      </div>
      {items.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="8" fill="var(--good)" />
            <path d="M4.6 8.2l2.2 2.2 4.6-4.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Every upcoming exam and project has study blocks.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-2">{plural(items.length, "item")} without prep time booked.</p>
          <ul className="mt-3 space-y-2.5">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-2.5">
                <span className="swatch" style={{ background: colorHex(item.colorId) }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{item.title}</div>
                  <div className="text-xs text-ink-2">
                    {KIND_LABELS[item.kind]} · {relativeDay(item.day, today)}
                    {!item.allDay && `, ${formatClock(item.due, timeZone)}`}
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={planning !== null} onClick={() => onPlan(item)}>
                  {planning === item.id ? "Planning…" : "Plan it"}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
