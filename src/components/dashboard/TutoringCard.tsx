"use client";

import Link from "next/link";
import { colorHex } from "@/lib/colors";
import { formatClock, plural } from "@/lib/client/format";
import { dateKeyOf } from "@/lib/time";
import type { AppEvent } from "@/lib/types";
import { CompleteButton } from "../tutoring/CompleteButton";

/** Today's tutoring sessions and the ones still waiting for a tracker entry. */
export function TutoringCard({ events, now, timeZone, onChanged }: { events: AppEvent[]; now: number; timeZone: string; onChanged: () => void }) {
  const sessions = events.filter((e) => e.kind === "tutoring");
  if (sessions.length === 0) return null;
  const today = dateKeyOf(now, timeZone);
  const todays = sessions.filter((e) => dateKeyOf(Date.parse(e.start), timeZone) === today);
  const unlogged = sessions.filter((e) => Date.parse(e.end) <= now && !e.completed);

  return (
    <section className="card p-5" aria-labelledby="tutoring-card">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="tutoring-card" className="font-semibold">
          Tutoring today
        </h2>
        <Link href="/tutoring" className="text-xs font-medium text-accent hover:underline">
          Open tutoring
        </Link>
      </div>
      {todays.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">No sessions today.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {todays.map((e) => {
            const started = Date.parse(e.start) <= now;
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                <span aria-hidden className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: colorHex(e.colorId) }} />
                <span className="w-16 flex-none tabular-nums text-ink-2">{formatClock(e.start, timeZone)}</span>
                <span className="min-w-[5rem] flex-1 truncate">{e.course}</span>
                {e.student && !e.completed && (
                  <span className="ml-auto flex gap-1.5">
                    {started ? (
                      <>
                        <Link href={`/tutoring/log?student=${e.student}&event=${encodeURIComponent(e.id)}`} className="btn btn-secondary btn-sm">
                          Log
                        </Link>
                        <CompleteButton eventId={e.id} studentName={e.course} onDone={onChanged} />
                      </>
                    ) : (
                      <Link href={`/tutoring?reschedule=${encodeURIComponent(e.id)}`} className="btn btn-ghost btn-sm">
                        Reschedule
                      </Link>
                    )}
                  </span>
                )}
                {e.logged ? (
                  <span className="text-xs text-ink-2">Logged #{e.logged}</span>
                ) : (
                  e.completed && (
                    <span className="flex items-baseline gap-1.5 text-xs text-ink-2">
                      Completed
                      {e.student && <CompleteButton eventId={e.id} studentName={e.course} undo className="font-medium text-accent hover:underline" onDone={onChanged} />}
                    </span>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {unlogged.length > 0 && (
        <p className="mt-3 border-t border-line pt-3 text-sm">
          <Link href="/tutoring" className="font-medium text-accent hover:underline">
            {plural(unlogged.length, "session")} from the last two weeks {unlogged.length === 1 ? "needs" : "need"} a tracker entry
          </Link>
        </p>
      )}
    </section>
  );
}
