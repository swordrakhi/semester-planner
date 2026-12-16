"use client";

import { useState } from "react";
import type { QuickAddResponse } from "@/lib/api-types";
import { api, errorMessage } from "@/lib/client/api";
import { DEADLINE_KINDS, type DeadlineKind, KIND_LABELS, type StudyPrefs } from "@/lib/types";

const NEW_COURSE = "__new__";
const PLACEHOLDERS: Record<DeadlineKind, string> = {
  exam: "Midterm 2",
  project: "Final project",
  homework: "Problem set 5",
  quiz: "Quiz 3",
  other: "Lab report",
};

interface Props {
  courses: string[];
  prefs: StudyPrefs;
  onAdded: (result: QuickAddResponse) => void;
}

export function QuickAdd({ courses, prefs, onAdded }: Props) {
  const [course, setCourse] = useState(courses[0] ?? NEW_COURSE);
  const [newCourse, setNewCourse] = useState("");
  const [kind, setKind] = useState<DeadlineKind>("exam");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [planStudy, setPlanStudy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const courseValue = course === NEW_COURSE || !courses.includes(course) ? newCourse.trim() : course;
  const triggers = prefs.triggerKinds.includes(kind);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!courseValue) return setError("Enter a course code.");
    setSaving(true);
    try {
      const result = await api<QuickAddResponse>("/api/events", {
        method: "POST",
        json: {
          course: courseValue,
          kind,
          title: title.trim(),
          date,
          time: time || null,
          endTime: kind === "exam" && endTime ? endTime : null,
          planStudy: triggers && planStudy,
        },
      });
      setTitle("");
      setTime("");
      setEndTime("");
      onAdded(result);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card p-5" aria-labelledby="quick-add-title">
      <h2 id="quick-add-title" className="font-semibold">
        Quick add
      </h2>
      <form className="mt-3 space-y-3" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="label" htmlFor="qa-course">
              Course
            </label>
            <select id="qa-course" className="input" value={courses.includes(course) ? course : NEW_COURSE} onChange={(e) => setCourse(e.target.value)}>
              {courses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value={NEW_COURSE}>New course…</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="qa-kind">
              Type
            </label>
            <select id="qa-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as DeadlineKind)}>
              {DEADLINE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {(course === NEW_COURSE || !courses.includes(course)) && (
          <div>
            <label className="label" htmlFor="qa-new-course">
              Course code
            </label>
            <input id="qa-new-course" className="input" placeholder="e.g. CHEM 101" value={newCourse} onChange={(e) => setNewCourse(e.target.value)} required maxLength={40} />
          </div>
        )}
        <div>
          <label className="label" htmlFor="qa-title">
            Title
          </label>
          <input id="qa-title" className="input" placeholder={PLACEHOLDERS[kind]} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className={kind === "exam" ? "col-span-2" : undefined}>
            <label className="label" htmlFor="qa-date">
              Date
            </label>
            <input id="qa-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="qa-time">
              {kind === "exam" ? "Starts" : "Due at"}
            </label>
            <input id="qa-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          {kind === "exam" && (
            <div>
              <label className="label" htmlFor="qa-end">
                Ends
              </label>
              <input id="qa-end" type="time" className="input" value={endTime} onChange={(e) => setEndTime(e.target.value)} disabled={!time} />
            </div>
          )}
        </div>
        <p className="text-xs leading-5 text-ink-2">
          {kind === "exam"
            ? "No time? An exam on a class day goes in that class's slot, and that day's class is taken off the calendar."
            : "No time makes it an all-day item."}
        </p>
        {triggers && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={planStudy} onChange={(e) => setPlanStudy(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            Book 1-hour study blocks before it
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-critical-text">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={saving}>
          {saving ? "Adding…" : "Add to calendar"}
        </button>
      </form>
    </section>
  );
}
