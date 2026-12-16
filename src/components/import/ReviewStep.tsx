"use client";

import { useMemo, useState } from "react";
import type { ImportResponse } from "@/lib/api-types";
import { api, errorMessage } from "@/lib/client/api";
import { formatDay, plural } from "@/lib/client/format";
import { SyllabusImportSchema } from "@/lib/syllabus/schema";
import { DEADLINE_KINDS, type DeadlineKind, KIND_LABELS, MEETING_KINDS, type MeetingKind, type StudyPrefs, WEEKDAYS, type Weekday } from "@/lib/types";
import { type DeadlineRow, describePath, type Draft, type MeetingRow, newDeadline, newMeeting, toImportPayload, uid } from "./draft";

const DAY_LETTERS: Record<Weekday, [string, string]> = {
  MO: ["M", "Monday"],
  TU: ["T", "Tuesday"],
  WE: ["W", "Wednesday"],
  TH: ["T", "Thursday"],
  FR: ["F", "Friday"],
  SA: ["S", "Saturday"],
  SU: ["S", "Sunday"],
};

interface Props {
  draft: Draft;
  setDraft: (update: (d: Draft) => Draft) => void;
  prefs: StudyPrefs | null;
  onBack: () => void;
  onImported: (result: ImportResponse) => void;
  onAuthError: (error: unknown) => boolean;
}

function ReviewNote({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-xs text-ink-2">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="mt-0.5 flex-none">
        <circle cx="6" cy="6" r="6" fill="var(--warning)" />
        <path d="M6 3.2v3.2" stroke="#0b0b0b" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="6" cy="8.6" r="0.75" fill="#0b0b0b" />
      </svg>
      <span>{note}</span>
    </p>
  );
}

function rowStyle(needsReview: boolean, include: boolean): React.CSSProperties {
  return {
    background: needsReview && include ? "var(--review)" : undefined,
    borderColor: needsReview && include ? "var(--review-line)" : "var(--line)",
    opacity: include ? 1 : 0.5,
  };
}

function MeetingEditor({ row, update, remove }: { row: MeetingRow; update: (patch: Partial<MeetingRow>) => void; remove: () => void }) {
  const id = row.uid;
  return (
    <li className="rounded-xl border p-3" style={rowStyle(row.needsReview, row.include)}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 self-center text-sm">
          <input type="checkbox" className="h-4 w-4" checked={row.include} onChange={(e) => update({ include: e.target.checked })} aria-label="Include this class" />
        </label>
        <div className="w-32">
          <label className="label" htmlFor={`${id}-kind`}>
            Type
          </label>
          <select id={`${id}-kind`} className="input" value={row.kind} onChange={(e) => update({ kind: e.target.value as MeetingKind })}>
            {MEETING_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="label">Days</span>
          <div className="flex gap-1" role="group" aria-label="Days">
            {WEEKDAYS.map((d) => {
              const on = row.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={DAY_LETTERS[d][1]}
                  className="h-9 w-8 rounded-lg border text-sm font-medium"
                  style={{
                    background: on ? "var(--accent)" : "var(--surface)",
                    color: on ? "#fff" : "var(--ink-2)",
                    borderColor: on ? "var(--accent)" : "var(--line)",
                  }}
                  onClick={() => update({ days: on ? row.days.filter((x) => x !== d) : [...row.days, d] })}
                >
                  {DAY_LETTERS[d][0]}
                </button>
              );
            })}
          </div>
        </div>
        <div className="w-32">
          <label className="label" htmlFor={`${id}-start`}>
            Starts
          </label>
          <input id={`${id}-start`} type="time" className="input" value={row.startTime} onChange={(e) => update({ startTime: e.target.value })} />
        </div>
        <div className="w-32">
          <label className="label" htmlFor={`${id}-end`}>
            Ends
          </label>
          <input id={`${id}-end`} type="time" className="input" value={row.endTime} onChange={(e) => update({ endTime: e.target.value })} />
        </div>
        <div className="min-w-40 flex-1">
          <label className="label" htmlFor={`${id}-loc`}>
            Location
          </label>
          <input id={`${id}-loc`} className="input" value={row.location} onChange={(e) => update({ location: e.target.value })} />
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={remove} aria-label="Delete this class">
          Delete
        </button>
      </div>
      {row.include && row.needsReview && <ReviewNote note={row.note ?? "Double-check this class."} />}
    </li>
  );
}

function DeadlineEditor({ row, update, remove }: { row: DeadlineRow; update: (patch: Partial<DeadlineRow>) => void; remove: () => void }) {
  const id = row.uid;
  return (
    <li className="rounded-xl border p-3" style={rowStyle(row.needsReview, row.include)}>
      <div className="grid grid-cols-[auto_1fr] items-end gap-3 md:grid-cols-[auto_8rem_1fr_9.5rem_8rem_8rem_auto]">
        <input
          type="checkbox"
          className="mb-2.5 h-4 w-4"
          checked={row.include}
          onChange={(e) => update({ include: e.target.checked })}
          aria-label={`Include ${row.title || "this deadline"}`}
        />
        <div>
          <label className="label" htmlFor={`${id}-kind`}>
            Type
          </label>
          <select id={`${id}-kind`} className="input" value={row.kind} onChange={(e) => update({ kind: e.target.value as DeadlineKind })}>
            {DEADLINE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 md:col-span-1">
          <label className="label" htmlFor={`${id}-title`}>
            Title
          </label>
          <input id={`${id}-title`} className="input" value={row.title} onChange={(e) => update({ title: e.target.value })} />
        </div>
        <div className="col-span-2 md:col-span-1">
          <label className="label" htmlFor={`${id}-date`}>
            Date
          </label>
          <input id={`${id}-date`} type="date" className="input" value={row.date} onChange={(e) => update({ date: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-time`}>
            {row.kind === "exam" ? "Starts" : "Due at"}
          </label>
          <input id={`${id}-time`} type="time" className="input" value={row.time} onChange={(e) => update({ time: e.target.value })} />
        </div>
        <div>
          {row.kind === "exam" ? (
            <>
              <label className="label" htmlFor={`${id}-end`}>
                Ends
              </label>
              <input id={`${id}-end`} type="time" className="input" value={row.endTime} disabled={!row.time} onChange={(e) => update({ endTime: e.target.value })} />
            </>
          ) : (
            <span className="block pb-2.5 text-xs text-ink-2">{row.time ? "" : "All day"}</span>
          )}
        </div>
        <button type="button" className="btn btn-ghost btn-sm col-span-2 justify-self-start md:col-span-1" onClick={remove} aria-label={`Delete ${row.title || "this deadline"}`}>
          Delete
        </button>
      </div>
      {row.include && row.needsReview && <ReviewNote note={row.note ?? "Double-check this date."} />}
    </li>
  );
}

export function ReviewStep({ draft, setDraft, prefs, onBack, onImported, onAuthError }: Props) {
  const [planStudy, setPlanStudy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newNoClass, setNewNoClass] = useState("");

  const included = draft.deadlines.filter((d) => d.include);
  const meetingsIncluded = draft.meetings.filter((m) => m.include);
  const reviewCount = [...meetingsIncluded, ...included].filter((r) => r.needsReview).length;
  const studyCount = prefs ? included.filter((d) => prefs.triggerKinds.includes(d.kind)).length : 0;

  const validation = useMemo(() => SyllabusImportSchema.safeParse(toImportPayload(draft)), [draft]);
  const issues = validation.success
    ? []
    : [...new Set(validation.error.issues.map((i) => `${describePath(i.path, draft)}: ${i.message}`))].slice(0, 6);

  const updateMeeting = (u: string, patch: Partial<MeetingRow>) =>
    setDraft((d) => ({ ...d, meetings: d.meetings.map((m) => (m.uid === u ? { ...m, ...patch, needsReview: patch.include === undefined ? false : m.needsReview } : m)) }));
  const updateDeadline = (u: string, patch: Partial<DeadlineRow>) =>
    setDraft((d) => ({ ...d, deadlines: d.deadlines.map((x) => (x.uid === u ? { ...x, ...patch, needsReview: patch.include === undefined ? false : x.needsReview } : x)) }));

  async function submit() {
    if (!validation.success) return;
    setSaving(true);
    setError(null);
    try {
      onImported(await api<ImportResponse>("/api/events/import", { method: "POST", json: { syllabus: validation.data, planStudy } }));
    } catch (e) {
      if (!onAuthError(e)) setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 pb-28">
      <section className="card p-5 sm:p-6" aria-labelledby="course-title">
        <h2 id="course-title" className="font-semibold">
          Course
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr_10rem_10rem]">
          <div>
            <label className="label" htmlFor="c-code">
              Code
            </label>
            <input
              id="c-code"
              className="input"
              value={draft.course.code}
              maxLength={40}
              placeholder="CS 101"
              onChange={(e) => setDraft((d) => ({ ...d, course: { ...d.course, code: e.target.value } }))}
            />
          </div>
          <div>
            <label className="label" htmlFor="c-title">
              Title
            </label>
            <input id="c-title" className="input" value={draft.course.title} onChange={(e) => setDraft((d) => ({ ...d, course: { ...d.course, title: e.target.value } }))} />
          </div>
          <div>
            <label className="label" htmlFor="c-start">
              First day of classes
            </label>
            <input
              id="c-start"
              type="date"
              className="input"
              value={draft.course.termStart}
              onChange={(e) => setDraft((d) => ({ ...d, course: { ...d.course, termStart: e.target.value } }))}
            />
          </div>
          <div>
            <label className="label" htmlFor="c-end">
              Last day of classes
            </label>
            <input id="c-end" type="date" className="input" value={draft.course.termEnd} onChange={(e) => setDraft((d) => ({ ...d, course: { ...d.course, termEnd: e.target.value } }))} />
          </div>
        </div>
        <p className="mt-2 text-xs text-ink-2">
          The code groups and colors this course&apos;s events. Use the same code if you import more for this course later; duplicates are skipped.
        </p>
        {draft.warnings.length > 0 && (
          <div className="mt-4 rounded-xl border border-review-line bg-review p-3 text-sm">
            <p className="font-medium">Worth double-checking</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">
              {draft.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card p-5 sm:p-6" aria-labelledby="meetings-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="meetings-title" className="font-semibold">
            Weekly classes <span className="font-normal text-ink-2">({meetingsIncluded.length})</span>
          </h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraft((d) => ({ ...d, meetings: [...d.meetings, newMeeting()] }))}>
            Add class
          </button>
        </div>
        <p className="mt-1 text-xs text-ink-2">These repeat every week from the first to the last day of classes, skipping no-class dates.</p>
        {draft.meetings.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2">No weekly classes found.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {draft.meetings.map((m) => (
              <MeetingEditor
                key={m.uid}
                row={m}
                update={(patch) => updateMeeting(m.uid, patch)}
                remove={() => setDraft((d) => ({ ...d, meetings: d.meetings.filter((x) => x.uid !== m.uid) }))}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5 sm:p-6" aria-labelledby="deadlines-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="deadlines-title" className="font-semibold">
            Exams & deadlines{" "}
            <span className="font-normal text-ink-2">
              ({included.length} of {draft.deadlines.length} selected)
            </span>
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setDraft((d) => ({ ...d, deadlines: d.deadlines.map((x) => ({ ...x, include: included.length !== d.deadlines.length })) }))}
            >
              {included.length === draft.deadlines.length ? "Select none" : "Select all"}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraft((d) => ({ ...d, deadlines: [...d.deadlines, newDeadline()] }))}>
              Add deadline
            </button>
          </div>
        </div>
        <p className="mt-1 text-xs text-ink-2">Exams with only a date that fall on a class day were placed in the class slot; that day&apos;s class is dropped.</p>
        {draft.deadlines.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2">No deadlines found.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {draft.deadlines.map((x) => (
              <DeadlineEditor
                key={x.uid}
                row={x}
                update={(patch) => updateDeadline(x.uid, patch)}
                remove={() => setDraft((d) => ({ ...d, deadlines: d.deadlines.filter((y) => y.uid !== x.uid) }))}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5 sm:p-6" aria-labelledby="noclass-title">
        <h2 id="noclass-title" className="font-semibold">
          No-class dates <span className="font-normal text-ink-2">({draft.noClassDates.length})</span>
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {draft.noClassDates.map((n) => (
            <span key={n.uid} className="chip cursor-default" title={n.reason || undefined}>
              {n.date ? formatDay(n.date) : "?"}
              {n.reason && <span className="text-ink-2">· {n.reason}</span>}
              <button
                type="button"
                className="-mr-1 rounded-full px-1 text-ink-2 hover:text-ink"
                aria-label={`Remove ${n.date}`}
                onClick={() => setDraft((d) => ({ ...d, noClassDates: d.noClassDates.filter((x) => x.uid !== n.uid) }))}
              >
                ✕
              </button>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <input type="date" className="input h-8 w-40" aria-label="Add a no-class date" value={newNoClass} onChange={(e) => setNewNoClass(e.target.value)} />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!newNoClass}
              onClick={() => {
                setDraft((d) => ({ ...d, noClassDates: [...d.noClassDates, { uid: uid(), date: newNoClass, reason: "" }].sort((a, b) => a.date.localeCompare(b.date)) }));
                setNewNoClass("");
              }}
            >
              Add
            </button>
          </span>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1 text-sm">
            {issues.length > 0 ? (
              <div role="alert" className="text-critical-text">
                <span className="font-medium">Fix before adding:</span> {issues.join(" · ")}
              </div>
            ) : (
              <span>
                Adds {plural(meetingsIncluded.length, "weekly class", "weekly classes")} and {plural(included.length, "deadline")} to your Classes calendar
                {reviewCount > 0 && <span className="text-ink-2"> · {plural(reviewCount, "item")} flagged for review</span>}.
              </span>
            )}
            {error && (
              <div role="alert" className="mt-1 text-critical-text">
                {error}
              </div>
            )}
          </div>
          {studyCount > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={planStudy} onChange={(e) => setPlanStudy(e.target.checked)} />
              Book study blocks for {plural(studyCount, "exam or project", "exams and projects")}
            </label>
          )}
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={onBack} disabled={saving}>
              Back
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={saving || !validation.success}>
              {saving ? "Adding to calendar…" : "Add to Google Calendar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
