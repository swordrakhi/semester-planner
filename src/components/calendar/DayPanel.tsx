"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { Placed } from "@/lib/calendarGrid";
import { eventTimeLabel, formatDay, plural, safeLink } from "@/lib/client/format";
import { addDays, type DateKey } from "@/lib/time";
import { type AppEvent, type DeadlineKind, eventGroup, isDeadlineKind, KIND_LABELS } from "@/lib/types";
import { dueInstant } from "@/lib/workload";
import { CompleteButton } from "../tutoring/CompleteButton";
import { EventDot } from "./parts";

interface Props {
  day: DateKey;
  today: DateKey;
  now: number;
  items: Placed[];
  timeZone: string;
  selectedEventId: string | null;
  /** Event id -> title, to name what a study block is for. */
  titles: Map<string, string>;
  triggerKinds: DeadlineKind[];
  planned: Set<string>;
  planning: string | null;
  onPlan: (event: AppEvent) => void;
  onSelectEvent: (placed: Placed) => void;
  /** A tutoring session was marked complete (or un-marked). */
  onSessionChanged: () => void;
}

export function DayPanel({ day, today, now, items, timeZone, selectedEventId, titles, triggerKinds, planned, planning, onPlan, onSelectEvent, onSessionChanged }: Props) {
  const selectedRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedEventId, day]);

  const relative = day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : day === addDays(today, -1) ? "Yesterday" : null;
  const full = formatDay(day, { weekday: "long", month: "long", day: "numeric" });
  const due = items.filter((p) => isDeadlineKind(p.event.kind)).length;
  const classes = items.filter((p) => eventGroup(p.event.kind) === "classes").length;
  const tutoring = items.filter((p) => p.event.kind === "tutoring").length;
  const study = items.length - due - classes - tutoring;
  const summary = [
    due && `${due} due`,
    classes && plural(classes, "class", "classes"),
    study && plural(study, "study block"),
    tutoring && plural(tutoring, "tutoring session"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="card p-5" aria-labelledby="day-panel-title">
      <h2 id="day-panel-title" className="font-semibold">
        {relative ?? full}
      </h2>
      <p className="mt-0.5 text-xs text-ink-2">{relative ? `${full}${summary ? ` · ${summary}` : ""}` : summary || "Nothing scheduled"}</p>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink-2">{relative ? "Nothing scheduled." : "A free day."}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {items.map((p) => {
            const e = p.event;
            const selected = e.id === selectedEventId;
            const link = safeLink(e.htmlLink);
            const canPlan = isDeadlineKind(e.kind) && triggerKinds.includes(e.kind) && dueInstant(e, timeZone) > now;
            const session = e.kind === "tutoring" && e.student ? e : null;
            const open = session && !session.completed;
            const logHref = open && Date.parse(e.start) <= now ? `/tutoring/log?student=${e.student}&event=${encodeURIComponent(e.id)}` : null;
            const rescheduleHref = open ? `/tutoring?reschedule=${encodeURIComponent(e.id)}` : null;
            const completedNote = session?.completed ? (session.logged ? `Logged as session ${session.logged}` : "Completed") : null;
            const detail =
              e.kind === "study" && e.studyFor
                ? `Prep for ${titles.get(e.studyFor) ?? "an upcoming deadline"}`
                : [KIND_LABELS[e.kind], e.location].filter(Boolean).join(" · ");
            return (
              <li
                key={e.id}
                ref={selected ? selectedRef : undefined}
                className="-mx-2 rounded-lg px-2 py-2.5"
                style={{ background: selected ? "var(--accent-soft)" : undefined }}
              >
                <button type="button" onClick={() => onSelectEvent(p)} className="flex w-full items-start gap-2.5 text-left">
                  <span className="mt-1.5">
                    <EventDot event={e} size={9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${isDeadlineKind(e.kind) ? "font-medium" : ""}`}>{e.title}</span>
                    <span className="block text-xs tabular-nums text-ink-2">{eventTimeLabel(e, timeZone)}</span>
                    <span className="block truncate text-xs text-ink-2">{detail}</span>
                  </span>
                </button>
                {completedNote && (
                  <p className="mt-1 flex items-baseline gap-1.5 pl-[1.15rem] text-xs text-ink-2">
                    ✓ {completedNote}
                    {!session!.logged && (
                      <CompleteButton eventId={e.id} studentName={e.course} undo className="font-medium text-accent hover:underline" onDone={onSessionChanged} />
                    )}
                  </p>
                )}
                {(canPlan || link || logHref || rescheduleHref) && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 pl-[1.15rem]">
                    {canPlan && (
                      <button type="button" className="btn btn-secondary btn-sm" disabled={planning !== null} onClick={() => onPlan(e)}>
                        {planning === e.id ? "Planning…" : planned.has(e.id) ? "Re-plan study" : "Plan study"}
                      </button>
                    )}
                    {logHref && (
                      <>
                        <Link href={logHref} className="btn btn-secondary btn-sm">
                          Log session
                        </Link>
                        <CompleteButton eventId={e.id} studentName={e.course} onDone={onSessionChanged} />
                      </>
                    )}
                    {rescheduleHref && (
                      <Link href={rescheduleHref} className="btn btn-secondary btn-sm">
                        Reschedule
                      </Link>
                    )}
                    {link && (
                      <a href={link} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                        Open in Google Calendar
                      </a>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
