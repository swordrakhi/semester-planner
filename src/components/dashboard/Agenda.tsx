"use client";

import { useMemo, useState } from "react";
import { colorHex } from "@/lib/colors";
import { eventDay, eventTimeLabel, relativeDay, safeLink } from "@/lib/client/format";
import { addDays, type DateKey } from "@/lib/time";
import { type AppEvent, type DeadlineKind, type EventGroup as Group, eventGroup, GROUP_LABELS, isDeadlineKind, KIND_LABELS } from "@/lib/types";
import { dueInstant } from "@/lib/workload";

const DAYS_AHEAD = 14;
const PAGE = 40;

interface Props {
  events: AppEvent[];
  timeZone: string;
  now: number;
  today: DateKey;
  triggerKinds: DeadlineKind[];
  planned: Set<string>;
  planning: string | null;
  onPlan: (event: AppEvent) => void;
}

export function Agenda({ events, timeZone, now, today, triggerKinds, planned, planning, onPlan }: Props) {
  const [shown, setShown] = useState<Record<Group, boolean>>({ classes: true, deadlines: true, study: true, tutoring: true });
  const [limit, setLimit] = useState(PAGE);
  const lastDay = addDays(today, DAYS_AHEAD - 1);

  const titles = useMemo(() => new Map(events.map((e) => [e.id, e.title])), [events]);

  const upcoming = useMemo(
    () =>
      events
        .filter((e) => shown[eventGroup(e.kind)])
        .filter((e) => {
          const day = eventDay(e, timeZone);
          if (day < today || day > lastDay) return false;
          // Hide what's already over today, but keep things due later today.
          const end = isDeadlineKind(e.kind) ? dueInstant(e, timeZone) : e.allDay ? Infinity : Date.parse(e.end);
          return end >= now;
        })
        .sort((a, b) => {
          const da = eventDay(a, timeZone);
          const db = eventDay(b, timeZone);
          if (da !== db) return da < db ? -1 : 1;
          if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
          return Date.parse(a.start) - Date.parse(b.start);
        }),
    [events, shown, timeZone, today, lastDay, now],
  );

  const visible = upcoming.slice(0, limit);
  const byDay = new Map<DateKey, AppEvent[]>();
  for (const e of visible) {
    const day = eventDay(e, timeZone);
    byDay.set(day, [...(byDay.get(day) ?? []), e]);
  }

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="agenda-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="agenda-title" className="font-semibold">
          Next two weeks
        </h2>
        <div className="flex gap-1.5" role="group" aria-label="Show">
          {(Object.keys(GROUP_LABELS) as Group[]).map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={shown[g]} onClick={() => setShown((s) => ({ ...s, [g]: !s[g] }))}>
              {GROUP_LABELS[g]}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="mt-4 text-sm text-ink-2">Nothing scheduled in the next two weeks.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {[...byDay.entries()].map(([day, list]) => (
            <div key={day}>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2">{relativeDay(day, today)}</h3>
              <ul className="divide-y divide-line">
                {list.map((e) => {
                  const link = safeLink(e.htmlLink);
                  const group = eventGroup(e.kind);
                  const canPlan = isDeadlineKind(e.kind) && triggerKinds.includes(e.kind) && dueInstant(e, timeZone) > now;
                  return (
                    <li key={e.id} className="flex items-center gap-3 py-2">
                      <span className="w-28 flex-none text-xs tabular-nums text-ink-2">{eventTimeLabel(e, timeZone)}</span>
                      <span
                        className="swatch"
                        style={{
                          background: group === "study" ? "transparent" : colorHex(e.colorId),
                          boxShadow: group === "study" ? `inset 0 0 0 2px ${colorHex(e.colorId)}` : undefined,
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-sm ${group === "deadlines" ? "font-medium" : ""}`}>
                          {link ? (
                            <a href={link} target="_blank" rel="noreferrer" className="hover:underline">
                              {e.title}
                            </a>
                          ) : (
                            e.title
                          )}
                        </div>
                        <div className="truncate text-xs text-ink-2">
                          {group === "study" && e.studyFor
                            ? `Prep for ${titles.get(e.studyFor) ?? "an upcoming deadline"}`
                            : [KIND_LABELS[e.kind], e.location].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      {canPlan && (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={planning !== null} onClick={() => onPlan(e)}>
                          {planning === e.id ? "Planning…" : planned.has(e.id) ? "Re-plan study" : "Plan study"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {upcoming.length > limit && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLimit((l) => l + PAGE)}>
              Show more ({upcoming.length - limit})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
