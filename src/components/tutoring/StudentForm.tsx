"use client";

import { useState } from "react";
import { COLOR_ORDER, colorHex, EVENT_COLORS } from "@/lib/colors";
import { api, errorMessage } from "@/lib/client/api";
import type { StudentView, TrackerPreview } from "@/lib/tutoring/api-types";
import type { StudentInput, WeeklySlot } from "@/lib/tutoring/schema";
import { type Weekday, WEEKDAYS } from "@/lib/types";

const DAY_SHORT: Record<Weekday, string> = { MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun" };

function blankStudent(): StudentInput {
  return { name: "", parentName: "", parentEmail: "", studentEmail: "", trackerUrl: "", trackerTab: "", colorId: "", sessionMinutes: 60, location: "", notes: "" };
}

/** Add or edit a student, including their weekly session time. */
export function StudentForm({ student, today, onSaved, onCancel }: { student: StudentView | null; today: string; onSaved: (message: string) => void; onCancel: () => void }) {
  const [form, setForm] = useState<StudentInput>(() =>
    student
      ? {
          name: student.name,
          parentName: student.parentName,
          parentEmail: student.parentEmail,
          studentEmail: student.studentEmail,
          trackerUrl: student.trackerUrl,
          trackerTab: student.trackerTab,
          colorId: student.colorId,
          sessionMinutes: student.sessionMinutes,
          location: student.location,
          notes: student.notes,
        }
      : blankStudent(),
  );
  const [weeklyOn, setWeeklyOn] = useState(Boolean(student?.slot) || !student);
  const [slot, setSlot] = useState<WeeklySlot>({ days: student?.slot?.days ?? [], start: student?.slot?.start ?? "16:00", from: today, until: student?.until ?? "" });
  const [slotDirty, setSlotDirty] = useState(!student);
  const [preview, setPreview] = useState<TrackerPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof StudentInput>(key: K, value: StudentInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const changeSlot = (next: Partial<WeeklySlot>) => {
    setSlot((s) => ({ ...s, ...next }));
    setSlotDirty(true);
  };

  async function checkTracker(tab = form.trackerTab) {
    if (!form.trackerUrl.trim()) return;
    setChecking(true);
    setError(null);
    try {
      const p = await api<TrackerPreview>(`/api/tutoring/tracker?url=${encodeURIComponent(form.trackerUrl.trim())}&tab=${encodeURIComponent(tab)}`);
      setPreview(p);
      set("trackerTab", p.tab);
    } catch (e) {
      setPreview(null);
      setError(errorMessage(e));
    } finally {
      setChecking(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (weeklyOn && slotDirty && slot.days.length === 0) {
      setError("Pick at least one day for the weekly session, or turn weekly sessions off.");
      return;
    }
    setSaving(true);
    setError(null);
    // Weekly: a changed slot is sent; turning it off sends null; untouched sends nothing.
    const weekly = !weeklyOn ? (student?.slot || !student ? null : undefined) : slotDirty ? slot : undefined;
    try {
      if (student) {
        await api("/api/tutoring/students", { method: "PATCH", json: { id: student.id, ...form, weekly } });
        onSaved(`Saved ${form.name}.`);
      } else {
        await api("/api/tutoring/students", { method: "POST", json: { ...form, weekly: weekly ?? null } });
        onSaved(`Added ${form.name}${weekly ? " and their weekly sessions" : ""}.`);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="card space-y-5 p-6" aria-labelledby="student-form-title">
      <h2 id="student-form-title" className="text-lg font-semibold">
        {student ? `Edit ${student.name}` : "Add a student"}
      </h2>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block">
          <span className="label">Student name</span>
          <input className="input mt-1" required value={form.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Parent name</span>
          <input className="input mt-1" value={form.parentName} onChange={(e) => set("parentName", e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Parent email</span>
          <input className="input mt-1" type="email" value={form.parentEmail} onChange={(e) => set("parentEmail", e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Student email</span>
          <input className="input mt-1" type="email" value={form.studentEmail} onChange={(e) => set("studentEmail", e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Location or meeting link</span>
          <input className="input mt-1" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Zoom, library…" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Session length</span>
            <select className="input mt-1" value={form.sessionMinutes} onChange={(e) => set("sessionMinutes", Number(e.target.value))}>
              {[30, 45, 60, 75, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Color</span>
            <select className="input mt-1" value={form.colorId} onChange={(e) => set("colorId", e.target.value)} style={{ borderLeft: `6px solid ${colorHex(form.colorId || null)}` }}>
              <option value="">Automatic</option>
              {COLOR_ORDER.map((id) => (
                <option key={id} value={id}>
                  {EVENT_COLORS[id].name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="label">Tracker sheet</legend>
        <div className="flex flex-wrap gap-2">
          <input
            className="input min-w-0 flex-1"
            type="url"
            placeholder="https://docs.google.com/spreadsheets/d/…"
            value={form.trackerUrl}
            onChange={(e) => {
              set("trackerUrl", e.target.value);
              setPreview(null);
            }}
            aria-label="Tracker sheet link"
          />
          <button type="button" className="btn btn-secondary" disabled={!form.trackerUrl.trim() || checking} onClick={() => void checkTracker()}>
            {checking ? "Checking…" : "Check"}
          </button>
        </div>
        {preview && (
          <div className="rounded-lg border border-line p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{preview.title}</span>
              {preview.tabs.length > 1 && (
                <select className="input w-auto py-1" value={preview.tab} onChange={(e) => void checkTracker(e.target.value)} aria-label="Tracker tab">
                  {preview.tabs.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
              <span className="text-ink-2">· next entry: session {preview.nextSession}, row {preview.nextRow}</span>
            </div>
            <p className="mt-1.5 text-xs text-ink-2">
              Fills {preview.mapped.length} columns: {preview.mapped.map((m) => m.header).join(", ")}.
            </p>
            {preview.missing.length > 0 && <p className="mt-1 text-xs text-ink-2">Not in this sheet (skipped): {preview.missing.join(", ")}.</p>}
          </div>
        )}
        {!preview && <p className="text-xs text-ink-2">Paste the student&apos;s tracker link and click Check to make sure the app can write to it.</p>}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="sr-only">Weekly sessions</legend>
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" checked={weeklyOn} onChange={(e) => setWeeklyOn(e.target.checked)} />
          Meets every week
        </label>
        {weeklyOn && (
          <div className="flex flex-wrap items-end gap-4 pl-6">
            <div>
              <span className="label">Days</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="chip"
                    aria-pressed={slot.days.includes(d)}
                    onClick={() => changeSlot({ days: slot.days.includes(d) ? slot.days.filter((x) => x !== d) : [...slot.days, d] })}
                  >
                    {DAY_SHORT[d]}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="label">Time</span>
              <input className="input mt-1" type="time" required value={slot.start} onChange={(e) => changeSlot({ start: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">{student?.slot ? "Change starting" : "Starting"}</span>
              <input className="input mt-1" type="date" required value={slot.from} min={today} onChange={(e) => changeSlot({ from: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Until (optional)</span>
              <input className="input mt-1" type="date" value={slot.until} min={slot.from} onChange={(e) => changeSlot({ until: e.target.value })} />
            </label>
          </div>
        )}
        {student?.slot && weeklyOn && slotDirty && (
          <p className="pl-6 text-xs text-ink-2">Past sessions stay as they were; the new time applies from the starting date.</p>
        )}
        {student?.slot && !weeklyOn && <p className="pl-6 text-xs text-ink-2">Weekly sessions from today on will be removed. Past sessions stay.</p>}
      </fieldset>

      <label className="block">
        <span className="label">Notes (optional)</span>
        <textarea className="input mt-1" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Goals, test date, anything to remember" />
      </label>

      {error && (
        <p role="alert" className="text-sm text-critical-text">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : student ? "Save" : "Add student"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
