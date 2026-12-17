"use client";

import Link from "next/link";
import { useState } from "react";
import { colorHex } from "@/lib/colors";
import { api, errorMessage } from "@/lib/client/api";
import { formatDateTime, safeLink } from "@/lib/client/format";
import type { SessionView, StudentView } from "@/lib/tutoring/api-types";
import { RescheduleForm } from "./RescheduleForm";

export function StudentCard({
  student,
  next,
  today,
  timeZone,
  onEdit,
  onChanged,
}: {
  student: StudentView;
  /** The student's next session that hasn't ended. */
  next: SessionView | null;
  today: string;
  timeZone: string;
  onEdit: () => void;
  onChanged: (message: string) => void;
}) {
  const [mode, setMode] = useState<"idle" | "add" | "remove" | "reschedule">("idle");
  const [extra, setExtra] = useState({ date: today, start: student.slot?.start ?? "16:00", minutes: student.sessionMinutes });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tracker = safeLink(student.trackerUrl || null);

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setMode("idle");
      onChanged(message);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card flex flex-col p-5" style={{ borderTop: `3px solid ${colorHex(student.colorId || null)}` }} aria-label={student.name}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{student.name}</h3>
          <p className="text-sm text-ink-2">{student.slotLabel ?? "No weekly time"}</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm -mr-2 -mt-1" onClick={onEdit}>
          Edit
        </button>
      </div>

      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="w-20 flex-none text-ink-2">Next</dt>
          <dd className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 tabular-nums">
            {next ? formatDateTime(next.start, timeZone) : student.nextSession ? formatDateTime(student.nextSession, timeZone) : "Nothing scheduled"}
            {next && (
              <button
                type="button"
                className="text-xs font-medium text-accent hover:underline"
                aria-expanded={mode === "reschedule"}
                onClick={() => setMode(mode === "reschedule" ? "idle" : "reschedule")}
              >
                Reschedule
              </button>
            )}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-20 flex-none text-ink-2">Completed</dt>
          <dd>{student.completedCount} in the last 3 weeks</dd>
        </div>
        {student.parentEmail && (
          <div className="flex gap-2">
            <dt className="w-20 flex-none text-ink-2">Parent</dt>
            <dd className="min-w-0 truncate">{student.parentName || student.parentEmail}</dd>
          </div>
        )}
      </dl>

      <div className="mt-4 flex flex-wrap gap-1.5">
        <Link href={`/tutoring/log?student=${student.id}`} className="btn btn-primary btn-sm">
          Log session
        </Link>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode(mode === "add" ? "idle" : "add")}>
          Add session
        </button>
        {tracker ? (
          <a href={tracker} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
            Tracker
          </a>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>
            Add tracker link
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm ml-auto text-ink-2" onClick={() => setMode(mode === "remove" ? "idle" : "remove")}>
          Remove
        </button>
      </div>

      {mode === "reschedule" && next && (
        <RescheduleForm session={next} timeZone={timeZone} onDone={onChanged} onCancel={() => setMode("idle")} onEditWeekly={onEdit} />
      )}
      {mode === "add" && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api("/api/tutoring/sessions", { method: "POST", json: { studentId: student.id, ...extra } }), `Added a session with ${student.name}.`);
          }}
        >
          <label className="block">
            <span className="label">Date</span>
            <input className="input mt-1" type="date" required min={today} value={extra.date} onChange={(e) => setExtra({ ...extra, date: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Time</span>
            <input className="input mt-1" type="time" required value={extra.start} onChange={(e) => setExtra({ ...extra, start: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Length</span>
            <select className="input mt-1" value={extra.minutes} onChange={(e) => setExtra({ ...extra, minutes: Number(e.target.value) })}>
              {[30, 45, 60, 75, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {busy ? "Adding…" : "Add"}
          </button>
        </form>
      )}
      {mode === "remove" && (
        <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
          <p>Remove {student.name} from your roster and delete their upcoming sessions? Past sessions and their tracker sheet stay.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={() => void run(() => api(`/api/tutoring/students?id=${student.id}`, { method: "DELETE" }), `Removed ${student.name}.`)}
            >
              {busy ? "Removing…" : "Remove student"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("idle")}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-critical-text">
          {error}
        </p>
      )}
    </article>
  );
}
