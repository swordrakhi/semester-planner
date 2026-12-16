"use client";

import { useEffect, useState } from "react";

const ERRORS: Record<string, string> = {
  access_denied: "Google sign-in was cancelled.",
  state_mismatch: "That sign-in link expired. Please try again.",
  login_failed: "Google sign-in failed. Check the server log, then try again.",
  calendar_scope_missing: "Calendar access wasn't granted. Tick the Google Calendar permission when you connect.",
  not_configured: "Google sign-in isn't set up yet. Follow the setup steps below.",
};

const FEATURES = [
  {
    title: "Syllabus to calendar",
    body: "Upload a syllabus PDF or paste the schedule. Lectures, labs, exams and due dates land on a dedicated “Classes” calendar after you review them.",
  },
  {
    title: "Study blocks that fit",
    body: "Each exam or big project gets 1-hour prep blocks in your free time during the three days before it, found with your calendar's free/busy data.",
  },
  {
    title: "A color per course",
    body: "Every course gets its own Google Calendar color, so lectures and deadlines group at a glance. Filter the dashboard by course.",
  },
  {
    title: "Workload radar",
    body: "See what's due in the next seven days and spot heavy weeks, with three or more exams or projects, before they arrive.",
  },
];

function SetupSteps() {
  return (
    <section className="card p-6" aria-labelledby="setup-title">
      <h2 id="setup-title" className="text-lg font-semibold">
        One-time setup
      </h2>
      <p className="mt-1 text-sm text-ink-2">The app needs its own Google OAuth client. This takes about ten minutes.</p>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6">
        <li>
          In the Google Cloud Console, create a project and enable the <strong>Google Calendar API</strong>.
        </li>
        <li>
          Configure the OAuth consent screen (External, Testing) and add your Google account as a <strong>test user</strong>.
        </li>
        <li>
          Create an OAuth client of type <em>Web application</em> with the redirect URI{" "}
          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em]">http://localhost:3000/api/auth/callback</code>.
        </li>
        <li>
          Copy <code className="font-mono text-[0.85em]">.env.example</code> to <code className="font-mono text-[0.85em]">.env.local</code>, fill in
          the client ID, secret and a random <code className="font-mono text-[0.85em]">SESSION_SECRET</code>, then restart{" "}
          <code className="font-mono text-[0.85em]">npm run dev</code>.
        </li>
      </ol>
      <p className="mt-4 text-sm text-ink-2">The README has the details, including how to give syllabus parsing access to Claude.</p>
    </section>
  );
}

export function Landing({ configured }: { configured: boolean }) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) {
      // Read the OAuth error once, then clean the URL.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(ERRORS[code] ?? "Sign-in failed. Please try again.");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-8 py-4 sm:py-10">
      {error && (
        <div role="alert" className="rounded-xl border border-review-line bg-review px-4 py-3 text-sm">
          {error}
        </div>
      )}
      <section className="space-y-5">
        <p className="text-sm font-medium text-accent-ink">For your Google Calendar</p>
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Your whole semester, on the calendar you already use.</h1>
        <p className="max-w-2xl text-lg leading-8 text-ink-2">
          Semester Planner reads your syllabi, puts every class and deadline on a color-coded calendar, books study time before exams, and warns
          you about heavy weeks.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {configured ? (
            // A plain link: the OAuth route answers with a redirect to Google.
            <a href="/api/auth/login" className="btn btn-primary h-11 px-5 text-base">
              Connect Google Calendar
            </a>
          ) : (
            <span className="btn btn-primary h-11 px-5 text-base" aria-disabled="true" style={{ opacity: 0.55 }}>
              Connect Google Calendar
            </span>
          )}
          <span className="text-sm text-ink-2">Events go on a separate “Classes” calendar you can hide or delete anytime.</span>
        </div>
      </section>

      {!configured && <SetupSteps />}

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Features">
        {FEATURES.map((f) => (
          <div key={f.title} className="card p-5">
            <h2 className="font-semibold">{f.title}</h2>
            <p className="mt-1.5 text-sm leading-6 text-ink-2">{f.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
