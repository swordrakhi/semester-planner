"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { DAY } from "@/lib/time";
import type { SessionView, StudentView, TutoringOverview } from "@/lib/tutoring/api-types";
import { useSession } from "../SessionProvider";
import { CompleteButton } from "./CompleteButton";
import { ScheduleBox } from "./ScheduleBox";
import { SessionItem } from "./SessionItem";
import { SetupForm } from "./SetupForm";
import { StudentCard } from "./StudentCard";
import { StudentForm } from "./StudentForm";

type Editing = { kind: "new" } | { kind: "edit"; student: StudentView } | { kind: "settings" } | null;
/** A message after a change; `undoComplete` is a session just marked complete, offered back with Undo. */
type Notice = { text: string; undoComplete?: SessionView };

export function TutoringView() {
  const { refresh: refreshSession } = useSession();
  const [data, setData] = useState<TutoringOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const params = useSearchParams();
  /** ?reschedule=<event id> (from the Calendar or Dashboard) opens that session's reschedule form. */
  const focusId = params.get("reschedule");
  /** ?settings=1 (from the Settings page) opens tutoring settings. */
  const [editing, setEditing] = useState<Editing>(params.get("settings") ? { kind: "settings" } : null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [showAll, setShowAll] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    try {
      setData(await api<TutoringOverview>("/api/tutoring"));
      setLoadError(null);
    } catch (error) {
      if (error instanceof ApiError && error.needsReauth) void refreshSession();
      else setLoadError(errorMessage(error));
    }
  }, [refreshSession]);

  useEffect(() => {
    // Initial load; state updates land after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const changed = useCallback(
    (message: string, undoComplete?: SessionView) => {
      setNotice({ text: message, undoComplete });
      setEditing(null);
      if (params.size > 0) router.replace("/tutoring", { scroll: false });
      void load();
    },
    [load, params, router],
  );

  if (loadError && !data) {
    return (
      <div role="alert" className="card space-y-3 p-6">
        <p className="text-sm">{loadError}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }
  if (!data) return <div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading tutoring" />;

  if (data.status === "needs_sheets") {
    return (
      <section className="card max-w-2xl space-y-3 p-6">
        <h1 className="text-xl font-semibold">Tutoring</h1>
        <p className="text-sm text-ink-2">
          Keep your students, their weekly sessions and their progress trackers in one place. Logging a session writes a row straight into the student&apos;s
          Google Sheet tracker, so the app needs permission to edit your Google Sheets. It only opens the sheets you link to it, plus a roster sheet it creates.
        </p>
        <a href="/api/auth/login?scope=sheets&return=/tutoring" className="btn btn-primary">
          Allow Google Sheets
        </a>
      </section>
    );
  }

  if (data.status === "needs_setup") {
    return <SetupForm initial={null} firstTime onSaved={() => changed("Tutoring is set up. Add your first student.")} />;
  }

  const { now, today, timeZone } = data;
  const unlogged = data.sessions.filter((s) => Date.parse(s.end) <= now && !s.completed).reverse();
  const later = data.sessions.filter((s) => Date.parse(s.end) > now);
  const upcoming = showAll ? later : later.filter((s) => Date.parse(s.start) < now + 7 * DAY);
  const hiddenCount = later.length - later.filter((s) => Date.parse(s.start) < now + 7 * DAY).length;
  const active = data.students.filter((s) => s.active);
  const focus = focusId ? (data.sessions.find((s) => s.id === focusId) ?? null) : null;
  const editWeekly = (studentId: string) => {
    const student = data.students.find((s) => s.id === studentId);
    if (student) {
      setEditing({ kind: "edit", student });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const closeFocus = () => router.replace("/tutoring", { scroll: false });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">Tutoring</h1>
        {data.rosterUrl && (
          <a href={data.rosterUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
            Roster sheet
          </a>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ kind: "settings" })}>
          Settings
        </button>
        <Link href="/tutoring/log" className="btn btn-secondary">
          Log a session
        </Link>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ kind: "new" })}>
          Add student
        </button>
      </div>

      {notice && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <span className="flex flex-wrap items-baseline gap-x-2">
            {notice.text}
            {notice.undoComplete && (
              <CompleteButton
                key={notice.undoComplete.id}
                eventId={notice.undoComplete.id}
                studentName={notice.undoComplete.studentName}
                undo
                className="font-medium text-accent hover:underline"
                onDone={() => changed(`${notice.undoComplete!.studentName}'s session is back on your list to log.`)}
              />
            )}
          </span>
          <button type="button" className="btn btn-ghost btn-sm -my-1" onClick={() => setNotice(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {editing?.kind === "settings" && (
        <SetupForm
          initial={data.settings}
          firstTime={false}
          onSaved={() => changed("Settings saved.")}
          onCancel={() => {
            setEditing(null);
            if (params.has("settings")) router.replace("/tutoring", { scroll: false });
          }}
        />
      )}
      {(editing?.kind === "new" || editing?.kind === "edit") && (
        <StudentForm
          key={editing.kind === "edit" ? editing.student.id : "new"}
          student={editing.kind === "edit" ? editing.student : null}
          today={today}
          onSaved={changed}
          onCancel={() => setEditing(null)}
        />
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="students-heading">
          <h2 id="students-heading" className="sr-only">
            Students
          </h2>
          {active.length === 0 ? (
            <div className="card p-6 text-sm text-ink-2">
              No students yet. Add one with their weekly time and tracker link, and their sessions go straight onto your Tutoring calendar.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {active.map((s) => (
                <StudentCard
                  key={s.id}
                  student={s}
                  next={later.find((x) => x.studentId === s.id) ?? null}
                  today={today}
                  timeZone={timeZone}
                  onEdit={() => editWeekly(s.id)}
                  onChanged={changed}
                />
              ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          {focusId && (
            <section className="card p-5" style={{ boxShadow: "0 0 0 2px var(--accent)" }} aria-labelledby="focus-heading">
              <div className="flex items-baseline justify-between gap-2">
                <h2 id="focus-heading" className="font-semibold">
                  Reschedule
                </h2>
                <button type="button" className="btn btn-ghost btn-sm -my-1" onClick={closeFocus}>
                  Close
                </button>
              </div>
              {focus ? (
                <ul>
                  <SessionItem
                    key={focus.id}
                    session={focus}
                    now={now}
                    today={today}
                    timeZone={timeZone}
                    onChanged={changed}
                    onEditWeekly={() => editWeekly(focus.studentId)}
                    startRescheduling
                  />
                </ul>
              ) : (
                <p className="mt-2 text-sm text-ink-2">That session isn&apos;t on your Tutoring calendar in the next 5 weeks. It may have been moved or removed already.</p>
              )}
            </section>
          )}
          <ScheduleBox students={data.students} sessions={data.sessions} today={today} now={now} timeZone={timeZone} onChanged={changed} />
          {unlogged.length > 0 && (
            <section className="card p-5" aria-labelledby="needs-log">
              <h2 id="needs-log" className="font-semibold">
                Needs a tracker entry
              </h2>
              <p className="text-xs text-ink-2">
                Sessions from the last 3 weeks that haven&apos;t been logged. Already filled in the tracker yourself? Mark it complete.
              </p>
              <ul className="mt-2 divide-y divide-line">
                {unlogged.map((s) => (
                  <SessionItem key={s.id} session={s} now={now} today={today} timeZone={timeZone} onChanged={changed} onEditWeekly={() => editWeekly(s.studentId)} />
                ))}
              </ul>
            </section>
          )}
          <section className="card p-5" aria-labelledby="this-week">
            <h2 id="this-week" className="font-semibold">
              {showAll ? "Next 5 weeks" : "Next 7 days"}
            </h2>
            {upcoming.length === 0 ? (
              <p className="mt-2 text-sm text-ink-2">No sessions scheduled.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {upcoming.map((s) => (
                  <SessionItem key={s.id} session={s} now={now} today={today} timeZone={timeZone} onChanged={changed} onEditWeekly={() => editWeekly(s.studentId)} />
                ))}
              </ul>
            )}
            {(showAll || hiddenCount > 0) && (
              <button type="button" className="mt-2 text-xs font-medium text-accent hover:underline" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show just the next 7 days" : `Show the next 5 weeks (${hiddenCount} more)`}
              </button>
            )}
          </section>
          <p className="px-1 text-xs text-ink-2">Times are in {timeZone}. Sessions live on your “Tutoring” Google calendar.</p>
        </div>
      </div>
    </div>
  );
}
