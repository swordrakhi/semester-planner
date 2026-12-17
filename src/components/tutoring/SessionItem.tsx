"use client";

import Link from "next/link";
import { useState } from "react";
import { colorHex } from "@/lib/colors";
import { api, errorMessage } from "@/lib/client/api";
import { formatClock, formatDay, relativeDay } from "@/lib/client/format";
import { dateKeyOf } from "@/lib/time";
import type { SessionView } from "@/lib/tutoring/api-types";
import { CompleteButton } from "./CompleteButton";
import { RescheduleForm } from "./RescheduleForm";

/**
 * One session with its actions. Before it starts: reschedule or skip.
 * Once it starts, until it's done: log it, mark it complete without a tracker entry,
 * or reschedule it (missed) or drop it (didn't happen).
 */
export function SessionItem({
  session,
  now,
  today,
  timeZone,
  onChanged,
  onEditWeekly,
  startRescheduling = false,
}: {
  session: SessionView;
  now: number;
  today: string;
  timeZone: string;
  /** `undoComplete` names a session that was just marked complete, so the notice can offer Undo. */
  onChanged: (message: string, undoComplete?: SessionView) => void;
  onEditWeekly?: () => void;
  startRescheduling?: boolean;
}) {
  const [mode, setMode] = useState<"idle" | "skip" | "reschedule">(startRescheduling ? "reschedule" : "idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const minutes = Math.round((Date.parse(session.end) - Date.parse(session.start)) / 60_000);
  const started = Date.parse(session.start) <= now;
  const open = started && !session.completed;
  const day = dateKeyOf(Date.parse(session.start), timeZone);
  const when = `${relativeDay(day, today)}, ${formatClock(session.start, timeZone)}`;

  async function skip() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/tutoring/sessions", { method: "PATCH", json: { eventId: session.id, action: "skip" } });
      setMode("idle");
      onChanged(started ? `Removed ${session.studentName}'s session on ${formatDay(day)}.` : `Skipped ${session.studentName} on ${formatDay(day)}.`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (next: "skip" | "reschedule") => setMode(mode === next ? "idle" : next);

  return (
    <li className="py-2.5">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: colorHex(session.colorId) }} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{session.studentName}</div>
          <div className="text-xs tabular-nums text-ink-2">
            {when} · {minutes} min
            {session.logged ? ` · logged as session ${session.logged}` : session.completed ? " · completed " : ""}
            {session.completed && !session.logged && (
              <CompleteButton
                eventId={session.id}
                studentName={session.studentName}
                undo
                className="font-medium text-accent hover:underline"
                onDone={() => onChanged(`${session.studentName}'s session on ${formatDay(day)} is back on your list to log.`)}
              />
            )}
          </div>
        </div>
        {!started && (
          <div className="flex gap-1">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={mode === "reschedule"}
              onClick={() => toggle("reschedule")}
              aria-label={`Reschedule ${session.studentName}'s session ${when}`}
            >
              Reschedule
            </button>
            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={mode === "skip"} onClick={() => toggle("skip")} aria-label={`Skip ${session.studentName}'s session ${when}`}>
              Skip
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-5 text-xs">
          <span className="flex gap-1.5">
            <Link href={`/tutoring/log?student=${session.studentId}&event=${encodeURIComponent(session.id)}`} className="btn btn-primary btn-sm">
              Log session
            </Link>
            <CompleteButton
              eventId={session.id}
              studentName={session.studentName}
              onDone={() => onChanged(`Marked ${session.studentName}'s session on ${formatDay(day)} complete. Nothing was written to the tracker.`, session)}
            />
          </span>
          <span className="flex gap-3">
            <button type="button" className="font-medium text-accent hover:underline" aria-expanded={mode === "reschedule"} onClick={() => toggle("reschedule")}>
              Missed? Reschedule
            </button>
            <button type="button" className="font-medium text-ink-2 hover:underline" aria-expanded={mode === "skip"} onClick={() => toggle("skip")}>
              Didn&apos;t happen
            </button>
          </span>
        </div>
      )}

      {mode === "skip" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-5 text-sm">
          <span>
            {started ? "Remove this session so it stops asking for a log?" : "Remove this session from your calendar?"}
            {session.recurring ? " Other weeks stay." : ""}
          </span>
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void skip()}>
            {busy ? "Removing…" : started ? "Remove it" : "Skip it"}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("idle")}>
            Keep
          </button>
        </div>
      )}
      {mode === "reschedule" && (
        <div className="pl-5">
          <RescheduleForm session={session} timeZone={timeZone} onDone={onChanged} onCancel={() => setMode("idle")} onEditWeekly={onEditWeekly} />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 pl-5 text-xs text-critical-text">
          {error}
        </p>
      )}
    </li>
  );
}
