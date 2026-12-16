"use client";

import { useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import type { SessionView, StudentView } from "@/lib/tutoring/api-types";
import { COMMAND_EXAMPLES, parseScheduleCommand, type ScheduleAction } from "@/lib/tutoring/command";

/** Type a schedule change in plain English; it's read by rules in the browser (no AI, no cost), previewed, then applied. */
export function ScheduleBox({
  students,
  sessions,
  today,
  now,
  timeZone,
  onChanged,
}: {
  students: StudentView[];
  sessions: SessionView[];
  today: string;
  now: number;
  timeZone: string;
  onChanged: (message: string) => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ScheduleAction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useMemo(() => students.filter((s) => s.active), [students]);

  const examples = useMemo(() => {
    const a = active[0]?.name.split(" ")[0] ?? "Sam";
    const b = active[1]?.name.split(" ")[0] ?? a;
    return COMMAND_EXAMPLES.map((e) => e.replaceAll("{a}", a).replaceAll("{b}", b));
  }, [active]);

  function read(event?: React.FormEvent) {
    event?.preventDefault();
    const result = parseScheduleCommand(text, { students: active, sessions, today, now, timeZone });
    if (result.ok) {
      setPreview(result.actions);
      setError(null);
    } else {
      setPreview(null);
      setError(result.error);
    }
  }

  async function apply(actions: ScheduleAction[]) {
    setBusy(true);
    setError(null);
    let done = 0;
    try {
      for (const a of actions) {
        if (a.kind === "skip") await api("/api/tutoring/sessions", { method: "PATCH", json: { eventId: a.sessionId, action: "skip" } });
        else if (a.kind === "move")
          await api("/api/tutoring/sessions", { method: "PATCH", json: { eventId: a.sessionId, action: "move", date: a.date, start: a.start, minutes: a.minutes } });
        else if (a.kind === "add") await api("/api/tutoring/sessions", { method: "POST", json: { studentId: a.studentId, date: a.date, start: a.start, minutes: a.minutes } });
        else {
          const s = active.find((x) => x.id === a.studentId)!;
          const weekly = a.kind === "weekly" ? { days: a.days, start: a.start, from: a.from, until: "" } : null;
          await api("/api/tutoring/students", {
            method: "PATCH",
            json: {
              id: s.id,
              name: s.name,
              parentName: s.parentName,
              parentEmail: s.parentEmail,
              studentEmail: s.studentEmail,
              trackerUrl: s.trackerUrl,
              trackerTab: s.trackerTab,
              colorId: s.colorId,
              sessionMinutes: s.sessionMinutes,
              location: s.location,
              notes: s.notes,
              weekly,
            },
          });
        }
        done++;
      }
      setText("");
      setPreview(null);
      onChanged(actions.length === 1 ? `Done: ${actions[0].label}` : `Done: ${actions.length} changes.`);
    } catch (e) {
      setError(`${done ? `${done} of ${actions.length} changes went through. ` : ""}${errorMessage(e)}`);
      if (done) onChanged(`${done} of ${actions.length} changes went through.`);
    } finally {
      setBusy(false);
    }
  }

  if (active.length === 0) return null;

  return (
    <section className="card p-5" aria-labelledby="schedule-box">
      <h2 id="schedule-box" className="font-semibold">
        Change the schedule
      </h2>
      <p className="text-xs text-ink-2">Type it the way you&apos;d say it. You&apos;ll see what changes before anything happens.</p>
      <form onSubmit={read} className="mt-3 flex gap-2">
        <input
          className="input min-w-0 flex-1"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
            setError(null);
          }}
          placeholder={examples[0]}
          aria-label="Schedule change"
          list="schedule-examples"
        />
        <datalist id="schedule-examples">
          {examples.map((e) => (
            <option key={e} value={e} />
          ))}
        </datalist>
        <button type="submit" className="btn btn-secondary" disabled={!text.trim() || busy}>
          Preview
        </button>
      </form>

      {preview && (
        <div className="mt-3 space-y-2 rounded-lg border border-line p-3 text-sm" role="status">
          <ul className="list-disc space-y-1 pl-5">
            {preview.map((a, i) => (
              <li key={i}>{a.label}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void apply(preview)}>
              {busy ? "Applying…" : preview.length === 1 ? "Apply" : `Apply ${preview.length} changes`}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-critical-text">
          {error}
        </p>
      )}
      {!preview && !error && (
        <details className="mt-2 text-xs text-ink-2">
          <summary className="cursor-pointer">Things you can type</summary>
          <ul className="mt-1 space-y-0.5 pl-4">
            {examples.map((e) => (
              <li key={e}>
                <button type="button" className="text-left hover:underline" onClick={() => setText(e)}>
                  {e}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
