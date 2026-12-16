"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ImportResponse, SettingsResponse } from "@/lib/api-types";
import { colorHex, EVENT_COLORS } from "@/lib/colors";
import { api, ApiError } from "@/lib/client/api";
import { plural } from "@/lib/client/format";
import { describeStudy } from "@/lib/client/study";
import type { StudyPrefs } from "@/lib/types";
import { useSession } from "../SessionProvider";
import type { Draft } from "./draft";
import { InputStep } from "./InputStep";
import { ReviewStep } from "./ReviewStep";

type Step = "input" | "review" | "done";
const STEPS: { id: Step; label: string }[] = [
  { id: "input", label: "Add syllabus" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];

function DoneStep({ result, timeZone, onAgain }: { result: ImportResponse; timeZone: string; onAgain: () => void }) {
  const color = EVENT_COLORS[result.colorId];
  const nothing = result.created.meetings + result.created.deadlines === 0;
  return (
    <section className="card space-y-5 p-6">
      <div className="flex items-center gap-3">
        <span className="block h-5 w-5 rounded-full" style={{ background: colorHex(result.colorId) }} />
        <div>
          <h2 className="text-lg font-semibold">{nothing ? `Nothing new for ${result.course}` : `${result.course} is on your calendar`}</h2>
          <p className="text-sm text-ink-2">
            Color: {color?.name ?? "default"} · {plural(result.created.meetings, "weekly class", "weekly classes")}, {plural(result.created.deadlines, "deadline")} added
            {result.skippedDuplicates > 0 && ` · ${plural(result.skippedDuplicates, "duplicate")} skipped`}
          </p>
        </div>
      </div>

      {result.failed > 0 && (
        <p role="alert" className="text-sm text-critical-text">
          {plural(result.failed, "item")} could not be added{result.failureMessage ? `: ${result.failureMessage}` : "."} Importing again retries only what&apos;s missing.
        </p>
      )}

      {result.study.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Study blocks</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {result.study.map((s) => (
              <li key={s.eventId} className="text-ink-2">
                {describeStudy(s, timeZone)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href="/" className="btn btn-primary">
          Go to dashboard
        </Link>
        <a href={result.calendarUrl} target="_blank" rel="noreferrer" className="btn btn-secondary">
          Open Google Calendar
        </a>
        <button type="button" className="btn btn-ghost" onClick={onAgain}>
          Import another syllabus
        </button>
      </div>
    </section>
  );
}

export function ImportFlow() {
  const { me, refresh } = useSession();
  const [step, setStep] = useState<Step>("input");
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [prefs, setPrefs] = useState<StudyPrefs | null>(null);

  useEffect(() => {
    api<SettingsResponse>("/api/settings")
      .then((s) => setPrefs(s.prefs))
      .catch(() => setPrefs(null));
  }, []);

  const onAuthError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.needsReauth) {
        void refresh();
        return true;
      }
      return false;
    },
    [refresh],
  );

  const setDraft = useCallback((update: (d: Draft) => Draft) => setDraftState((d) => (d ? update(d) : d)), []);
  const current = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import a syllabus</h1>
        <ol className="mt-3 flex flex-wrap items-center gap-2 text-sm" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2" aria-current={i === current ? "step" : undefined}>
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold"
                style={{
                  background: i <= current ? "var(--accent)" : "var(--surface-2)",
                  color: i <= current ? "#fff" : "var(--ink-2)",
                }}
              >
                {i + 1}
              </span>
              <span className={i === current ? "font-medium" : "text-ink-2"}>{s.label}</span>
              {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-line" aria-hidden="true" />}
            </li>
          ))}
        </ol>
      </div>

      {step === "input" && (
        <InputStep
          onAuthError={onAuthError}
          onDraft={(d) => {
            setDraftState(d);
            setStep("review");
          }}
        />
      )}
      {step === "review" && draft && (
        <ReviewStep
          draft={draft}
          setDraft={setDraft}
          prefs={prefs}
          onAuthError={onAuthError}
          onBack={() => setStep("input")}
          onImported={(r) => {
            setResult(r);
            setStep("done");
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {step === "done" && result && (
        <DoneStep
          result={result}
          timeZone={me?.timeZone ?? "UTC"}
          onAgain={() => {
            setDraftState(null);
            setResult(null);
            setStep("input");
          }}
        />
      )}
    </div>
  );
}
