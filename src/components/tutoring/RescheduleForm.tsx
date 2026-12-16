"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { formatDateTime } from "@/lib/client/format";
import { localParts } from "@/lib/time";
import type { SessionView } from "@/lib/tutoring/api-types";
import { formatWhen } from "@/lib/tutoring/command";
import type { Conflict } from "@/lib/tutoring/conflicts";

const LENGTHS = [30, 45, 60, 75, 90, 120];

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function timeRange(start: string, end: string, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone, hour: "numeric", minute: "2-digit" }).formatRange(new Date(start), new Date(end));
}

type Check = { key: string; conflicts: Conflict[] } | { key: string; error: true };

/** Pick a new day, time and length for one session, with a heads-up if it clashes with anything else on the calendar. */
export function RescheduleForm({
  session,
  timeZone,
  onDone,
  onCancel,
  onEditWeekly,
}: {
  session: SessionView;
  timeZone: string;
  onDone: (message: string) => void;
  onCancel: () => void;
  /** Opens the student's weekly time, for a change that should stick. */
  onEditWeekly?: () => void;
}) {
  const was = localParts(Date.parse(session.start), timeZone);
  const wasMinutes = Math.round((Date.parse(session.end) - Date.parse(session.start)) / 60_000);
  const [form, setForm] = useState({ date: was.date, start: hhmm(was.minutes), minutes: wasMinutes });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);

  const unchanged = form.date === was.date && form.start === hhmm(was.minutes) && form.minutes === wasMinutes;
  const key = `${form.date}|${form.start}|${form.minutes}`;
  const complete = Boolean(form.date && form.start);

  useEffect(() => {
    if (unchanged || !complete) return;
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ date: form.date, start: form.start, minutes: String(form.minutes), eventId: session.id });
      api<{ conflicts: Conflict[] }>(`/api/tutoring/sessions?${query}`)
        .then((r) => setCheck({ key, conflicts: r.conflicts }))
        .catch(() => setCheck({ key, error: true }));
    }, 350);
    return () => clearTimeout(timer);
  }, [key, unchanged, complete, form.date, form.start, form.minutes, session.id]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/tutoring/sessions", { method: "PATCH", json: { action: "move", eventId: session.id, ...form } });
      onDone(`Rescheduled ${session.studentName} from ${formatDateTime(session.start, timeZone)} to ${formatWhen(form.date, form.start)}.`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const current = check?.key === key ? check : null;
  const lengths = LENGTHS.includes(wasMinutes) ? LENGTHS : [...LENGTHS, wasMinutes].sort((a, b) => a - b);

  return (
    <form
      className="mt-2 space-y-2.5 rounded-lg border border-line p-3"
      aria-label={`Reschedule ${session.studentName}'s session`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!unchanged) void submit();
      }}
    >
      <p className="text-xs text-ink-2">Now: {formatDateTime(session.start, timeZone)}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="label">New date</span>
          <input className="input mt-1" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">Time</span>
          <input className="input mt-1" type="time" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">Length</span>
          <select className="input mt-1" value={form.minutes} onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })}>
            {lengths.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
      </div>

      <div aria-live="polite" className="min-h-[1.25rem] text-xs">
        {unchanged ? (
          <span className="text-ink-2">Pick a new day or time.</span>
        ) : !complete ? null : !current ? (
          <span className="text-ink-2">Checking your calendar…</span>
        ) : "error" in current ? (
          <span className="text-ink-2">Couldn&apos;t check your calendar for clashes. You can still reschedule.</span>
        ) : current.conflicts.length === 0 ? (
          <span className="text-good-text">✓ Nothing else on your calendar then.</span>
        ) : (
          <div className="flex gap-1.5">
            <span aria-hidden className="mt-1 h-2 w-2 flex-none rounded-full bg-warning" />
            <div>
              <span className="font-medium">Clashes with </span>
              {current.conflicts.map((c, i) => (
                <span key={`${c.title}${c.start}`}>
                  {i > 0 && ", "}
                  {c.title} ({timeRange(c.start, c.end, timeZone)})
                </span>
              ))}
              <span className="text-ink-2">. You can still reschedule.</span>
            </div>
          </div>
        )}
      </div>

      {session.recurring && (
        <p className="text-xs text-ink-2">
          Only this session moves; other weeks stay the same.
          {onEditWeekly && (
            <>
              {" "}
              <button type="button" className="font-medium text-accent hover:underline" onClick={onEditWeekly}>
                Change the weekly time instead
              </button>
            </>
          )}
        </p>
      )}

      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || unchanged}>
          {busy ? "Rescheduling…" : "Reschedule"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-critical-text">
          {error}
        </p>
      )}
    </form>
  );
}
