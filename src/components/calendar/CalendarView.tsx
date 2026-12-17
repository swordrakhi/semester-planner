"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CalendarResponse, StudyOutcomeDTO } from "@/lib/api-types";
import { type CalendarView as View, daysBetween, monthStart, placeEvents, type Placed, stepAnchor, visibleRange } from "@/lib/calendarGrid";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { describeStudy } from "@/lib/client/study";
import { type DateKey, dateKeyOf, localParts } from "@/lib/time";
import { type AppEvent, type EventGroup, eventGroup, GROUP_LABELS } from "@/lib/types";
import { CourseFilter } from "../CourseFilter";
import { useSession } from "../SessionProvider";
import { DayPanel } from "./DayPanel";
import { MonthGrid } from "./MonthGrid";
import { WeekGrid } from "./WeekGrid";

type Notice = { tone: "good" | "info" | "error"; text: string };

const VIEW_KEY = "semester-planner.calendar-view";

/** Today in the browser's zone; replaced by the calendar's own "today" once loaded. */
function browserToday(): DateKey {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function keyDate(key: DateKey): Date {
  return new Date(`${key}T12:00:00Z`);
}

function rangeTitle(view: View, selected: DateKey, from: DateKey, to: DateKey): string {
  if (view === "month") {
    return new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "long", year: "numeric" }).format(keyDate(monthStart(selected)));
  }
  return new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).formatRange(keyDate(from), keyDate(to));
}

export function CalendarView() {
  const { refresh: refreshSession } = useSession();
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "week" ? "week" : "month"));
  const [selected, setSelected] = useState<DateKey>(browserToday);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState<Record<EventGroup, boolean>>({ classes: true, deadlines: true, study: true, tutoring: true });
  const [responses, setResponses] = useState<Record<string, CalendarResponse>>({});
  const [latest, setLatest] = useState<CalendarResponse | null>(null);
  const [settledKey, setSettledKey] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [planning, setPlanning] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  /** Until the user navigates, the first response moves the selection to the calendar's today. */
  const navigated = useRef(false);

  const range = visibleRange(view, selected);
  const rangeKey = `${range.from}_${range.to}`;
  const requestKey = `${rangeKey}#${reloadToken}`;

  useEffect(() => {
    const controller = new AbortController();
    const [from, to] = rangeKey.split("_");
    api<CalendarResponse>(`/api/events?from=${from}&to=${to}`, { signal: controller.signal })
      .then((res) => {
        setResponses((r) => ({ ...r, [rangeKey]: res }));
        setLatest(res);
        setLoadError(null);
        setSettledKey(requestKey);
        if (!navigated.current) setSelected(res.today);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.needsReauth) {
          void refreshSession();
          return;
        }
        setLoadError(errorMessage(error));
        setSettledKey(requestKey);
      });
    return () => controller.abort();
  }, [rangeKey, requestKey, refreshSession]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Show this range's last response while it refreshes; fall back to any response for settings.
  const data = responses[rangeKey] ?? null;
  const base = data ?? latest;
  const loading = settledKey !== requestKey;
  const timeZone = base?.timeZone ?? "UTC";
  const today = base ? dateKeyOf(clock, timeZone) : browserToday();

  const visibleEvents = useMemo(
    () => (data ? data.events.filter((e) => !hidden.has(e.course) && shown[eventGroup(e.kind)]) : []),
    [data, hidden, shown],
  );
  const placed = useMemo(() => placeEvents(visibleEvents, timeZone), [visibleEvents, timeZone]);
  const showCourse = (base?.courses ?? []).filter((c) => !hidden.has(c.course)).length > 1;
  const titles = useMemo(() => new Map((data?.events ?? []).map((e) => [e.id, e.title])), [data]);
  const planned = useMemo(() => new Set((data?.events ?? []).filter((e) => e.kind === "study" && e.studyFor).map((e) => e.studyFor!)), [data]);

  const go = useCallback((day: DateKey) => {
    navigated.current = true;
    setSelected(day);
  }, []);

  const step = useCallback((direction: -1 | 1) => go(stepAnchor(view, selected, direction, today)), [go, view, selected, today]);

  const changeView = useCallback((next: View) => {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  }, []);

  const selectEvent = useCallback(
    (p: Placed) => {
      go(p.day);
      setSelectedEventId(p.event.id);
    },
    [go],
  );

  const selectDay = useCallback(
    (day: DateKey) => {
      go(day);
      setSelectedEventId(null);
    },
    [go],
  );

  // ← → move a page, T jumps to today, M / W switch views.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const key = e.key.toLowerCase();
      if (key === "arrowleft") step(-1);
      else if (key === "arrowright") step(1);
      else if (key === "t") selectDay(today);
      else if (key === "m") changeView("month");
      else if (key === "w") changeView("week");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, selectDay, changeView, today]);

  async function plan(event: AppEvent) {
    setPlanning(event.id);
    setNotice(null);
    try {
      const outcome = await api<StudyOutcomeDTO>("/api/study-blocks", { method: "POST", json: { eventId: event.id } });
      setNotice({ tone: outcome.blocks.length ? "good" : "info", text: describeStudy(outcome, timeZone) });
      setResponses({});
      setReloadToken((t) => t + 1);
    } catch (error) {
      if (error instanceof ApiError && error.needsReauth) void refreshSession();
      else setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setPlanning(null);
    }
  }

  const days = daysBetween(range.from, range.to);
  const unit = view === "month" ? "month" : "week";

  if (!base && loadError) {
    return (
      <div role="alert" className="card space-y-3 p-6">
        <p className="text-sm">{loadError}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadToken((t) => t + 1)}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight" aria-live="polite">
          {rangeTitle(view, selected, range.from, range.to)}
        </h1>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => selectDay(today)} title="Today (T)">
          Today
        </button>
        <div className="flex">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => step(-1)} aria-label={`Previous ${unit}`} title={`Previous ${unit} (←)`}>
            <Chevron direction="left" />
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => step(1)} aria-label={`Next ${unit}`} title={`Next ${unit} (→)`}>
            <Chevron direction="right" />
          </button>
        </div>
        <div className="flex gap-1" role="group" aria-label="View">
          <button type="button" className="chip" aria-pressed={view === "month"} onClick={() => changeView("month")} title="Month (M)">
            Month
          </button>
          <button type="button" className="chip" aria-pressed={view === "week"} onClick={() => changeView("week")} title="Week (W)">
            Week
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CourseFilter courses={base?.courses ?? []} hidden={hidden} onChange={setHidden} />
        <div className="flex gap-1.5 sm:ml-auto" role="group" aria-label="Show">
          {(Object.keys(GROUP_LABELS) as EventGroup[]).map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={shown[g]} onClick={() => setShown((s) => ({ ...s, [g]: !s[g] }))}>
              {GROUP_LABELS[g]}
            </button>
          ))}
        </div>
      </div>

      {base && !base.hasCalendar && (
        <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <p className="text-sm text-ink-2">Your Classes calendar is empty. Import a syllabus to fill it in.</p>
          <Link href="/import" className="btn btn-primary btn-sm">
            Import syllabus
          </Link>
        </div>
      )}

      {(notice || (loadError && base)) && (
        <div
          role={notice?.tone === "error" || !notice ? "alert" : "status"}
          className="flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            borderColor: !notice || notice.tone === "error" ? "var(--critical)" : notice.tone === "good" ? "var(--good)" : "var(--line)",
            background: "var(--surface)",
          }}
        >
          <span>{notice?.text ?? loadError}</span>
          {notice && (
            <button type="button" className="btn btn-ghost btn-sm -my-1" onClick={() => setNotice(null)} aria-label="Dismiss">
              ✕
            </button>
          )}
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div aria-busy={loading} style={{ opacity: loading && data ? 0.75 : 1, transition: "opacity 150ms" }}>
          {!base ? (
            <div className="card h-[34rem] animate-pulse" aria-label="Loading your calendar" />
          ) : view === "month" ? (
            <MonthGrid
              days={days}
              month={monthStart(selected).slice(0, 7)}
              today={today}
              selectedDay={selected}
              selectedEventId={selectedEventId}
              placed={placed}
              timeZone={timeZone}
              showCourse={showCourse}
              onSelectDay={selectDay}
              onSelectEvent={selectEvent}
            />
          ) : (
            <WeekGrid
              days={days}
              today={today}
              nowMinutes={localParts(clock, timeZone).minutes}
              placed={placed}
              prefs={base.prefs}
              selectedDay={selected}
              selectedEventId={selectedEventId}
              timeZone={timeZone}
              showCourse={showCourse}
              onSelectDay={selectDay}
              onSelectEvent={selectEvent}
            />
          )}
          <p className="mt-2 px-1 text-xs text-ink-2">
            Times in {timeZone}. Keys: ← → to move, T for today, M / W to switch views.
          </p>
        </div>

        <div className="lg:sticky lg:top-20">
          {base && (
            <DayPanel
              day={selected}
              today={today}
              now={clock}
              items={placed.get(selected) ?? []}
              timeZone={timeZone}
              selectedEventId={selectedEventId}
              titles={titles}
              triggerKinds={base.prefs.triggerKinds}
              planned={planned}
              planning={planning}
              onPlan={(e) => void plan(e)}
              onSelectEvent={selectEvent}
              onSessionChanged={() => setReloadToken((t) => t + 1)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === "left" ? "M10 3.5 5.5 8l4.5 4.5" : "M6 3.5 10.5 8 6 12.5"} />
    </svg>
  );
}
