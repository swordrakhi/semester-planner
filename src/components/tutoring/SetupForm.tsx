"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import type { TutoringSettings } from "@/lib/tutoring/schema";

/** Settings used in summary emails; saved to the roster sheet's Settings tab. */
export function SetupForm({ initial, firstTime, onSaved, onCancel }: { initial: TutoringSettings | null; firstTime: boolean; onSaved: () => void; onCancel?: () => void }) {
  const [form, setForm] = useState<TutoringSettings>(initial ?? { signOffName: "", businessName: "", teamEmail: "", satChecks: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof TutoringSettings>(key: K, value: TutoringSettings[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/api/tutoring/setup", { method: "POST", json: form });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="card space-y-4 p-6">
      <div>
        <h2 className="text-lg font-semibold">{firstTime ? "Set up tutoring" : "Tutoring settings"}</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-2">
          {firstTime
            ? "This creates a “Tutoring” calendar for your sessions and a “Semester Planner – Tutoring” sheet in your Google Drive that holds your student list. These details go at the bottom of session summary emails."
            : "Used at the bottom of session summary emails. Stored in your roster sheet."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="label">Your name (email sign-off)</span>
          <input className="input mt-1" required value={form.signOffName} onChange={(e) => set("signOffName", e.target.value)} autoComplete="name" />
        </label>
        <label className="block">
          <span className="label">Business name (optional)</span>
          <input className="input mt-1" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} autoComplete="organization" />
        </label>
        <label className="block">
          <span className="label">Team email to CC (optional)</span>
          <input className="input mt-1" type="email" value={form.teamEmail} onChange={(e) => set("teamEmail", e.target.value)} />
        </label>
      </div>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5" checked={form.satChecks} onChange={(e) => set("satChecks", e.target.checked)} />
        <span>
          SAT program reminders
          <span className="block text-xs text-ink-2">
            When logging, flag homework under about 1 hour a day, and a first four sessions that don&apos;t follow Math eval → English eval → Math review → English review.
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-critical-text">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : firstTime ? "Set up tutoring" : "Save settings"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
