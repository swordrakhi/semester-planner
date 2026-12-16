"use client";

import { useEffect, useRef, useState } from "react";
import type { ParseResponse } from "@/lib/api-types";
import { api, errorMessage } from "@/lib/client/api";
import { draftFromExtracted, type Draft, emptyDraft } from "./draft";
import { MAX_PDF_BYTES, pdfTooLargeMessage } from "@/lib/limits";

interface Props {
  onDraft: (draft: Draft) => void;
  onAuthError: (error: unknown) => boolean;
}

export function InputStep({ onDraft, onAuthError }: Props) {
  const [mode, setMode] = useState<"pdf" | "text">("pdf");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [courseHint, setCourseHint] = useState("");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!reading) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [reading]);

  function pickFile(f: File | undefined | null) {
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a PDF file, or paste the schedule as text.");
      return;
    }
    if (f.size > MAX_PDF_BYTES) {
      setError(pdfTooLargeMessage());
      return;
    }
    setError(null);
    setFile(f);
  }

  async function read(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const form = new FormData();
    if (mode === "pdf") {
      if (!file) return setError("Choose a syllabus PDF first.");
      form.set("file", file);
    } else {
      if (!text.trim()) return setError("Paste the course schedule first.");
      form.set("text", text);
    }
    if (courseHint.trim()) form.set("courseHint", courseHint.trim());
    if (termStart) form.set("termStart", termStart);
    if (termEnd) form.set("termEnd", termEnd);

    setElapsed(0);
    setReading(true);
    try {
      const { syllabus } = await api<ParseResponse>("/api/syllabus/parse", { method: "POST", body: form });
      const draft = draftFromExtracted(syllabus, { termStart: termStart || undefined, termEnd: termEnd || undefined });
      if (courseHint.trim() && !draft.course.code) draft.course.code = courseHint.trim();
      onDraft(draft);
    } catch (e) {
      if (!onAuthError(e)) setError(errorMessage(e));
    } finally {
      setReading(false);
    }
  }

  return (
    <form onSubmit={read} className="space-y-5">
      <section className="card p-5 sm:p-6">
        <div className="flex gap-1.5" role="group" aria-label="Syllabus source">
          {(["pdf", "text"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className="chip"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "pdf" ? "Upload PDF" : "Paste text"}
            </button>
          ))}
        </div>

        {mode === "pdf" ? (
          <div
            className="mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors"
            style={{ borderColor: dragging ? "var(--accent)" : "var(--line)", background: dragging ? "var(--accent-soft)" : "var(--surface-2)" }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pickFile(e.dataTransfer.files[0]);
            }}
          >
            <svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true" className="text-ink-2">
              <path d="M7 3h7l5 5v13H7z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M14 3v5h5M10 13h6M10 17h6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            {file ? (
              <p className="mt-3 text-sm">
                <span className="font-medium">{file.name}</span> <span className="text-ink-2">({Math.ceil(file.size / 1024)} KB)</span>
              </p>
            ) : (
              <p className="mt-3 text-sm text-ink-2">Drop a syllabus PDF here, or</p>
            )}
            <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => fileInput.current?.click()}>
              {file ? "Choose a different file" : "Choose a PDF"}
            </button>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
          </div>
        ) : (
          <div className="mt-4">
            <label className="label" htmlFor="syllabus-text">
              Course schedule
            </label>
            <textarea
              id="syllabus-text"
              className="input font-mono text-[13px]"
              rows={12}
              placeholder={"CS 101 – Intro to Computer Science\nLectures: Mon/Wed 10:00–11:15, Hall 101\nWeek 1 (Jan 19): Intro…\nPS1 due Fri Jan 29, 11:59pm\nMidterm 1: Wed Feb 24 (in class)"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="course-hint">
              Course code <span className="font-normal">(optional)</span>
            </label>
            <input id="course-hint" className="input" placeholder="e.g. CS 101" value={courseHint} onChange={(e) => setCourseHint(e.target.value)} maxLength={40} />
          </div>
          <div>
            <label className="label" htmlFor="term-start">
              First day of classes <span className="font-normal">(optional)</span>
            </label>
            <input id="term-start" type="date" className="input" value={termStart} onChange={(e) => setTermStart(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="term-end">
              Last day of classes <span className="font-normal">(optional)</span>
            </label>
            <input id="term-end" type="date" className="input" value={termEnd} onChange={(e) => setTermEnd(e.target.value)} />
          </div>
        </div>
        <p className="mt-2 text-xs text-ink-2">Term dates help when the syllabus only says “Week 5” or leaves out the year.</p>
      </section>

      {error && (
        <p role="alert" className="text-sm text-critical-text">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary h-10 px-5" disabled={reading}>
          {reading ? "Reading syllabus…" : "Read syllabus"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={reading}
          onClick={() => onDraft(emptyDraft({ code: courseHint.trim(), termStart, termEnd }))}
        >
          Enter it by hand instead
        </button>
        {reading && (
          <span role="status" className="text-sm text-ink-2">
            Claude is reading the syllabus ({elapsed}s). Long PDFs can take a minute or two.
          </span>
        )}
      </div>
    </form>
  );
}
