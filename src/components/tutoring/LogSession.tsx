"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { safeLink } from "@/lib/client/format";
import { dateKeyOf } from "@/lib/time";
import type { LogResponse, NotesResponse, TrackerPreview, TutoringOverview } from "@/lib/tutoring/api-types";
import { sessionFlags } from "@/lib/tutoring/checks";
import { emailBody, emailSubject, mailtoLink, recipients } from "@/lib/tutoring/email";
import { type EmailDraft, emptyNotes, NOTE_FIELDS, type NoteField, type SessionNotes } from "@/lib/tutoring/schema";
import { TRACKER_LABEL } from "@/lib/tutoring/tracker";
import { useSession } from "../SessionProvider";
import { CompleteButton } from "./CompleteButton";

const HINTS: Partial<Record<NoteField, string>> = {
  punctuality: "On time / 10 min late",
  hwAssigned: "1 hr portal daily + …",
  motivation: "None",
};

/** A draft email from the tracker fields, for when the notes weren't sorted by Claude. */
function draftFromFields(f: SessionNotes): EmailDraft {
  return {
    workedOn: f.concepts,
    progress: "",
    areasToImprove: f.weakPoints.split(/[;\n]|,(?=\s*[A-Z])/).map((s) => s.trim()).filter(Boolean).slice(0, 3),
    homework: f.hwAssigned,
    nextSteps: f.nextFocus,
    closing: "",
  };
}

export function LogSession() {
  const params = useSearchParams();
  const { refresh: refreshSession } = useSession();
  const eventId = params.get("event") ?? undefined;

  const [overview, setOverview] = useState<TutoringOverview | null>(null);
  const [studentId, setStudentId] = useState(params.get("student") ?? "");
  const [date, setDate] = useState("");
  const [sessionNo, setSessionNo] = useState(1);
  const [tracker, setTracker] = useState<TrackerPreview | null>(null);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [fields, setFields] = useState<SessionNotes>(emptyNotes);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sorting, setSorting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<LogResponse | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [copied, setCopied] = useState(false);
  /** Marked complete from here, without a tracker row. */
  const [markedDone, setMarkedDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.needsReauth) void refreshSession();
      else setError(errorMessage(e));
    },
    [refreshSession],
  );

  useEffect(() => {
    api<TutoringOverview>("/api/tutoring")
      .then((o) => {
        setOverview(o);
        const session = eventId ? o.sessions.find((s) => s.id === eventId) : undefined;
        setDate(session ? dateKeyOf(Date.parse(session.start), o.timeZone) : o.today);
        if (session) setStudentId(session.studentId);
        else setStudentId((id) => id || o.students.find((s) => s.active)?.id || "");
      })
      .catch(handle);
  }, [eventId, handle]);

  useEffect(() => {
    if (!studentId || overview?.status !== "ready") return;
    let cancelled = false;
    api<TrackerPreview>(`/api/tutoring/tracker?student=${studentId}`)
      .then((t) => {
        if (cancelled) return;
        setTracker(t);
        setTrackerError(null);
        setSessionNo(t.nextSession);
      })
      .catch((e) => {
        if (cancelled) return;
        setTracker(null);
        setTrackerError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, overview?.status]);

  const student = overview?.students.find((s) => s.id === studentId) ?? null;
  const session = eventId ? (overview?.sessions.find((s) => s.id === eventId) ?? null) : null;
  const settings = overview?.settings ?? null;
  const flags = useMemo(() => (settings?.satChecks ? sessionFlags({ sessionNo, hwAssigned: fields.hwAssigned, nextFocus: fields.nextFocus }) : []), [settings, sessionNo, fields]);
  const to = student && settings ? recipients({ parentEmail: student.parentEmail, studentEmail: student.studentEmail, teamEmail: settings.teamEmail }) : { to: [], cc: [] };

  function fillEmail(draft: EmailDraft) {
    if (!student || !settings) return;
    setSubject(emailSubject(student.name, date));
    setBody(emailBody(draft, { parentName: student.parentName, settings }));
  }

  async function sort() {
    if (!student) return;
    setSorting(true);
    setError(null);
    try {
      const res = await api<NotesResponse>("/api/tutoring/notes", { method: "POST", json: { studentId, date, sessionNo, notes, choices: tracker?.choices } });
      setFields(res.log);
      fillEmail(res.email);
    } catch (e) {
      handle(e);
    } finally {
      setSorting(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      setSaved(await api<LogResponse>("/api/tutoring/log", { method: "POST", json: { studentId, eventId, log: { ...fields, date, sessionNo } } }));
      if (!body) fillEmail(draftFromFields(fields));
    } catch (e) {
      handle(e);
    } finally {
      setSaving(false);
    }
  }

  async function markSent() {
    if (!saved) return;
    setError(null);
    try {
      if (saved.emailColumn) await api("/api/tutoring/log", { method: "PATCH", json: { studentId, row: saved.row } });
      setEmailSent(true);
    } catch (e) {
      handle(e);
    }
  }

  if (overview && overview.status !== "ready") {
    return (
      <div className="card space-y-3 p-6 text-sm">
        <p>Set up tutoring first.</p>
        <Link href="/tutoring" className="btn btn-primary btn-sm">
          Go to Tutoring
        </Link>
      </div>
    );
  }
  if (!overview) return <div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading" />;

  const trackerLink = safeLink(student?.trackerUrl || null);
  /** Which tracker column a field goes in, or "email only" when the sheet has none for it. */
  const columnFor = (f: NoteField): string | null => {
    if (!tracker) return null;
    const m = tracker.mapped.find((x) => x.field === f);
    if (!m) return "email only";
    const header = m.header.replace(/\s+/g, " ").trim();
    return header.length > 28 ? `${header.slice(0, 26)}…` : header;
  };
  const canSave = Boolean(student && tracker && date && !saved && !markedDone);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">Log a session</h1>
        <Link href="/tutoring" className="btn btn-ghost btn-sm">
          Back to Tutoring
        </Link>
      </div>

      <section className="card grid gap-4 p-5 sm:grid-cols-[1fr_10rem_7rem]" aria-label="Session">
        <label className="block">
          <span className="label">Student</span>
          <select
            className="input mt-1"
            value={studentId}
            disabled={Boolean(saved)}
            onChange={(e) => {
              setStudentId(e.target.value);
              setTracker(null);
            }}
          >
            {overview.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Date</span>
          <input className="input mt-1" type="date" value={date} disabled={Boolean(saved)} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Session #</span>
          <input className="input mt-1" type="number" min={1} value={sessionNo} disabled={Boolean(saved)} onChange={(e) => setSessionNo(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <p className="text-xs text-ink-2 sm:col-span-3">
          {tracker ? (
            <>
              Goes in row {tracker.nextRow} of “{tracker.title}” ({tracker.tab}).
              {tracker.missing.length > 0 && ` No column for ${tracker.missing.join(", ")}, so it only goes in the email.`}
            </>
          ) : trackerError ? (
            <span className="text-critical-text">
              {trackerError}{" "}
              <Link href="/tutoring" className="underline">
                Edit the student
              </Link>
            </span>
          ) : (
            "Checking the tracker…"
          )}
        </p>
      </section>

      <section className="card space-y-3 p-5" aria-labelledby="notes-heading">
        <div>
          <h2 id="notes-heading" className="font-semibold">
            Your notes
          </h2>
          <p className="text-xs text-ink-2">Paste or type rough notes. Claude sorts them into the tracker and drafts the summary email. Or fill in the fields yourself.</p>
        </div>
        <textarea
          className="input"
          rows={7}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="On time. Did 4/5 days of portal HW. Math eval slides, linear eqs + systems, used Desmos for 3. Rushes word problems, misses units. Engaged. Next: English eval. HW: 1 hr portal daily."
          aria-label="Session notes"
        />
        <button type="button" className="btn btn-secondary" disabled={sorting || notes.trim().length < 10 || !student || Boolean(saved)} onClick={() => void sort()}>
          {sorting ? "Sorting your notes…" : "Sort with Claude"}
        </button>
      </section>

      <section className="card space-y-4 p-5" aria-labelledby="row-heading">
        <h2 id="row-heading" className="font-semibold">
          Tracker row
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {NOTE_FIELDS.map((f) => {
            const options = tracker?.choices[f];
            const column = columnFor(f);
            return (
              <label key={f} className="block">
                <span className="label">
                  {TRACKER_LABEL[f]}
                  {column && <span className="font-normal text-ink-2"> → {column}</span>}
                </span>
                {options ? (
                  <select className="input mt-1" value={fields[f]} disabled={Boolean(saved)} onChange={(e) => setFields({ ...fields, [f]: e.target.value })}>
                    <option value="">—</option>
                    {fields[f] && !options.includes(fields[f]) && <option value={fields[f]}>{fields[f]}</option>}
                    {options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <textarea
                    className="input mt-1"
                    rows={2}
                    value={fields[f]}
                    placeholder={HINTS[f] ?? "—"}
                    disabled={Boolean(saved)}
                    onChange={(e) => setFields({ ...fields, [f]: e.target.value })}
                  />
                )}
              </label>
            );
          })}
        </div>
        {flags.length > 0 && (
          <ul className="space-y-1 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: "var(--warning, #b7791f)" }} aria-label="Reminders">
            {flags.map((f) => (
              <li key={f}>⚠ {f}</li>
            ))}
          </ul>
        )}
        {saved ? (
          <p role="status" className="text-sm">
            Saved as session {saved.sessionNo} in row {saved.row} of {saved.tab}.{" "}
            {trackerLink && (
              <a href={trackerLink} target="_blank" rel="noreferrer" className="font-medium text-accent underline">
                Open tracker
              </a>
            )}
          </p>
        ) : markedDone ? (
          <p role="status" className="text-sm">
            Marked complete. Nothing was written to the tracker.{" "}
            <Link href="/tutoring" className="font-medium text-accent underline">
              Back to Tutoring
            </Link>
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" disabled={!canSave || saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save to tracker"}
            </button>
            {session && !session.completed && (
              <>
                <span className="text-sm text-ink-2">or</span>
                <CompleteButton eventId={session.id} studentName={session.studentName} className="btn btn-ghost" onDone={() => setMarkedDone(true)} />
                <span className="basis-full text-xs text-ink-2">Already filled in the tracker yourself? Mark it complete and it stops asking for a log.</span>
              </>
            )}
          </div>
        )}
      </section>

      <section className="card space-y-3 p-5" aria-labelledby="email-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="email-heading" className="font-semibold">
            Summary email
          </h2>
          {!body && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={!student} onClick={() => fillEmail(draftFromFields(fields))}>
              Draft from the tracker fields
            </button>
          )}
        </div>
        <dl className="grid grid-cols-[3rem_1fr] gap-y-1 text-sm">
          <dt className="text-ink-2">To</dt>
          <dd>{to.to.join(", ") || <span className="text-ink-2">No parent or student email on file</span>}</dd>
          {to.cc.length > 0 && (
            <>
              <dt className="text-ink-2">CC</dt>
              <dd>{to.cc.join(", ")}</dd>
            </>
          )}
        </dl>
        <label className="block">
          <span className="label">Subject</span>
          <input className="input mt-1" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Message</span>
          <textarea className="input mt-1 font-[inherit]" rows={16} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={body ? mailtoLink(to.to, to.cc, subject, body) : undefined}
            aria-disabled={!body}
            className={`btn btn-primary ${body ? "" : "pointer-events-none opacity-50"}`}
          >
            Open in email app
          </a>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!body}
            onClick={() => {
              void navigator.clipboard.writeText(`${subject}\n\n${body}`).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" className="btn btn-ghost" disabled={!saved || emailSent} onClick={() => void markSent()} title={saved ? undefined : "Save to the tracker first"}>
            {emailSent ? "Marked as sent" : "Mark as sent"}
          </button>
        </div>
        <p className="text-xs text-ink-2">
          You send the email yourself. Mark it as sent afterwards and the tracker&apos;s “Summary Email Sent” changes from Pending to Yes.
        </p>
      </section>

      {error && (
        <p role="alert" className="text-sm text-critical-text">
          {error}
        </p>
      )}
    </div>
  );
}
