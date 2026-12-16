"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SettingsResponse } from "@/lib/api-types";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { DEADLINE_KINDS, DEFAULT_PREFS, KIND_LABELS, type StudyPrefs, TUTORING_WEIGHTS } from "@/lib/types";

const WEIGHT_LABELS: Record<(typeof TUTORING_WEIGHTS)[number], string> = {
  0: "Nothing (show it, don't count it)",
  0.5: "Half a deadline",
  1: "One deadline",
  2: "Two deadlines",
};
import { useSession } from "../SessionProvider";

export function SettingsForm() {
  const { refresh } = useSession();
  const [prefs, setPrefs] = useState<StudyPrefs | null>(null);
  const [timeZone, setTimeZone] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api<SettingsResponse>("/api/settings")
      .then((s) => {
        setPrefs(s.prefs);
        setTimeZone(s.timeZone);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.needsReauth) void refresh();
        else setMessage({ ok: false, text: errorMessage(e) });
      });
  }, [refresh]);

  // The form renders after its data loads, so follow a #section link (like the radar's "Customize") once it's there.
  const loaded = prefs !== null;
  useEffect(() => {
    if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [loaded]);

  async function save(body: { prefs?: StudyPrefs; refreshTimeZone?: boolean }, success: string) {
    setSaving(true);
    setMessage(null);
    try {
      const s = await api<SettingsResponse>("/api/settings", { method: "PUT", json: body });
      setPrefs(s.prefs);
      setTimeZone(s.timeZone);
      setMessage({ ok: true, text: success });
    } catch (e) {
      setMessage({ ok: false, text: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  if (!prefs) {
    return message ? (
      <p role="alert" className="text-sm text-critical-text">
        {message.text}
      </p>
    ) : (
      <div className="card h-96 animate-pulse" aria-busy="true" />
    );
  }

  const set = <K extends keyof StudyPrefs>(key: K, value: StudyPrefs[K]) => setPrefs({ ...prefs, [key]: value });

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save({ prefs }, "Settings saved.");
      }}
    >
      <section className="card p-5 sm:p-6">
        <h2 className="font-semibold">Study blocks</h2>
        <p className="mt-1 text-sm text-ink-2">
          Before each exam or project, the app books 1-hour blocks in your free time on the 3 days before it. If a day is full, it tries the morning of
          the deadline instead.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="s-start">
              Earliest start
            </label>
            <input id="s-start" type="time" className="input" value={prefs.dayStart} onChange={(e) => set("dayStart", e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="s-end">
              Latest end
            </label>
            <input id="s-end" type="time" className="input" value={prefs.dayEnd} onChange={(e) => set("dayEnd", e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="s-pref">
              Preferred start
            </label>
            <input id="s-pref" type="time" className="input" value={prefs.preferredStart} onChange={(e) => set("preferredStart", e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="s-per-day">
              Blocks per day
            </label>
            <select id="s-per-day" className="input" value={prefs.blocksPerDay} onChange={(e) => set("blocksPerDay", Number(e.target.value))}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n} ({n * 3} hours total)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-buffer">
              Breathing room around events
            </label>
            <select id="s-buffer" className="input" value={prefs.bufferMinutes} onChange={(e) => set("bufferMinutes", Number(e.target.value))}>
              {[0, 10, 15, 30, 45, 60].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "None" : `${n} minutes`}
                </option>
              ))}
            </select>
          </div>
        </div>
        <fieldset className="mt-5">
          <legend className="label">Book study blocks automatically for</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {DEADLINE_KINDS.map((k) => {
              const on = prefs.triggerKinds.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  className="chip"
                  aria-pressed={on}
                  onClick={() => set("triggerKinds", on ? prefs.triggerKinds.filter((x) => x !== k) : [...prefs.triggerKinds, k])}
                >
                  {KIND_LABELS[k]}
                </button>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section id="workload" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="font-semibold">Workload radar</h2>
        <p className="mt-1 text-sm text-ink-2">
          The dashboard adds up what&apos;s due in the next 7 days, plus your tutoring sessions at the weight you pick below, and calls the week Calm, Busy
          or Panic mode. Any exam or project makes it at least Busy.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="s-busy">
              Busy from
            </label>
            <select
              id="s-busy"
              className="input"
              value={prefs.busyAt}
              onChange={(e) => {
                const busyAt = Number(e.target.value);
                setPrefs({ ...prefs, busyAt, panicAt: Math.max(prefs.panicAt, busyAt + 1) });
              }}
            >
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} or more
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-panic">
              Panic mode from
            </label>
            <select id="s-panic" className="input" value={prefs.panicAt} onChange={(e) => set("panicAt", Number(e.target.value))}>
              {Array.from({ length: 15 }, (_, i) => i + 2)
                .filter((n) => n > prefs.busyAt)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} or more
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-heavy">
              Flag a week as heavy at
            </label>
            <select id="s-heavy" className="input" value={prefs.heavyThreshold} onChange={(e) => set("heavyThreshold", Number(e.target.value))}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} or more exams/projects
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset className="mt-5 border-t border-line pt-4">
          <legend className="sr-only">Tutoring on the radar</legend>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={prefs.tutoringOnRadar} onChange={(e) => set("tutoringOnRadar", e.target.checked)} />
            Show tutoring sessions on the radar
          </label>
          <div className="mt-3 max-w-xs">
            <label className="label" htmlFor="s-tutoring-weight">
              Each tutoring session counts as
            </label>
            <select
              id="s-tutoring-weight"
              className="input"
              disabled={!prefs.tutoringOnRadar}
              value={prefs.tutoringWeight}
              onChange={(e) => set("tutoringWeight", Number(e.target.value))}
            >
              {TUTORING_WEIGHTS.map((w) => (
                <option key={w} value={w}>
                  {WEIGHT_LABELS[w]}
                </option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-xs text-ink-2">Tutoring sessions always count as busy time when study blocks are booked, whatever you pick here.</p>
        </fieldset>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-semibold">Tutoring</h2>
        <p className="mt-1 text-sm text-ink-2">Your email sign-off, business name, team email and SAT checks are kept with your tutoring roster.</p>
        <Link href="/tutoring?settings=1" className="btn btn-secondary btn-sm mt-3">
          Open tutoring settings
        </Link>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-semibold">Time zone</h2>
        <p className="mt-1 text-sm text-ink-2">
          Using <strong className="text-ink">{timeZone}</strong> from your Google Calendar settings.
        </p>
        <button type="button" className="btn btn-secondary btn-sm mt-3" disabled={saving} onClick={() => void save({ refreshTimeZone: true }, "Time zone refreshed from Google Calendar.")}>
          Refresh from Google Calendar
        </button>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save settings"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setPrefs(DEFAULT_PREFS)}>
          Reset to defaults
        </button>
        {message && (
          <span role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-good-text" : "text-critical-text"}`}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
}
