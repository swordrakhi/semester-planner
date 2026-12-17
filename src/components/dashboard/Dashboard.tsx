"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DashboardResponse, QuickAddResponse, StudyOutcomeDTO } from "@/lib/api-types";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { formatClock, formatDay } from "@/lib/client/format";
import { describeStudy } from "@/lib/client/study";
import { DAY, dateKeyOf } from "@/lib/time";
import { type AppEvent, isDeadlineKind } from "@/lib/types";
import { computeRadar, dueInstant, type RadarItem, toRadarItems } from "@/lib/workload";
import { CourseFilter } from "../CourseFilter";
import { useSession } from "../SessionProvider";
import { Agenda } from "./Agenda";
import { CourseList } from "./CourseList";
import { NeedsPlan } from "./NeedsPlan";
import { QuickAdd } from "./QuickAdd";
import { TutoringCard } from "./TutoringCard";
import { WorkloadRadar } from "./WorkloadRadar";

type Notice = { tone: "good" | "info" | "error"; text: string };
const NEEDS_PLAN_HORIZON = 45 * DAY;

export function Dashboard() {
  const { refresh: refreshSession } = useSession();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [planning, setPlanning] = useState<string | null>(null);
  const [courseBusy, setCourseBusy] = useState<string | null>(null);

  const handleError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.needsReauth) {
        void refreshSession();
        return;
      }
      setNotice({ tone: "error", text: errorMessage(error) });
    },
    [refreshSession],
  );

  const load = useCallback(async () => {
    setReloading(true);
    try {
      setData(await api<DashboardResponse>("/api/dashboard"));
      setLoadError(null);
    } catch (error) {
      if (error instanceof ApiError && error.needsReauth) void refreshSession();
      else setLoadError(errorMessage(error));
    } finally {
      setReloading(false);
    }
  }, [refreshSession]);

  useEffect(() => {
    // Initial load; state updates land after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const timeZone = data?.timeZone ?? "UTC";
  const now = data?.now ?? 0;
  const today = data ? dateKeyOf(now, timeZone) : "";

  const visible = useMemo(() => (data ? data.events.filter((e) => !hidden.has(e.course)) : []), [data, hidden]);
  const radar = useMemo(() => (data ? computeRadar(visible, now, timeZone, data.prefs) : null), [data, visible, now, timeZone]);
  const planned = useMemo(() => new Set(visible.filter((e) => e.kind === "study" && e.studyFor).map((e) => e.studyFor!)), [visible]);
  const needsPlan = useMemo(() => {
    if (!data) return [];
    return toRadarItems(visible, timeZone).filter(
      (i) => data.prefs.triggerKinds.includes(i.kind) && i.due > now && i.due < now + NEEDS_PLAN_HORIZON && !planned.has(i.id),
    );
  }, [data, visible, timeZone, now, planned]);
  const plannedUpcoming = useMemo(
    () => visible.filter((e) => isDeadlineKind(e.kind) && planned.has(e.id) && dueInstant(e, timeZone) > now).length,
    [visible, planned, timeZone, now],
  );

  async function plan(target: Pick<AppEvent, "id"> | RadarItem) {
    setPlanning(target.id);
    setNotice(null);
    try {
      const outcome = await api<StudyOutcomeDTO>("/api/study-blocks", { method: "POST", json: { eventId: target.id } });
      setNotice({ tone: outcome.blocks.length ? "good" : "info", text: describeStudy(outcome, timeZone) });
      await load();
    } catch (error) {
      handleError(error);
    } finally {
      setPlanning(null);
    }
  }

  async function recolor(course: string, colorId: string) {
    setCourseBusy(course);
    try {
      await api("/api/courses", { method: "PATCH", json: { course, colorId } });
      await load();
    } catch (error) {
      handleError(error);
    } finally {
      setCourseBusy(null);
    }
  }

  async function removeCourse(course: string) {
    setCourseBusy(course);
    try {
      const { removed } = await api<{ removed: number }>(`/api/courses?course=${encodeURIComponent(course)}`, { method: "DELETE" });
      setNotice({ tone: "info", text: `Removed ${course} (${removed} calendar entries).` });
      setHidden((h) => {
        const next = new Set(h);
        next.delete(course);
        return next;
      });
      await load();
    } catch (error) {
      handleError(error);
    } finally {
      setCourseBusy(null);
    }
  }

  function added(result: QuickAddResponse) {
    const e = result.event;
    const when = e.allDay ? formatDay(e.start.slice(0, 10)) : `${formatDay(dateKeyOf(Date.parse(e.start), timeZone))}, ${formatClock(e.start, timeZone)}`;
    const parts = [`Added “${e.title}” (${when}${result.usedClassTime ? ", during class" : ""}).`];
    if (result.replacedClasses > 0) parts.push("That day's class was taken off the calendar.");
    if (result.study) parts.push(describeStudy(result.study, timeZone));
    setNotice({ tone: "good", text: parts.join(" ") });
    void load();
  }

  if (loadError && !data) {
    return (
      <div role="alert" className="card space-y-3 p-6">
        <p className="text-sm">{loadError}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }

  if (!data || !radar) {
    return (
      <div className="grid gap-5 lg:grid-cols-3" aria-busy="true" aria-label="Loading your calendar">
        <div className="card h-96 animate-pulse lg:col-span-2" />
        <div className="card h-96 animate-pulse" />
      </div>
    );
  }

  const courseNames = data.courses.map((c) => c.course);
  const empty = data.events.length === 0;

  return (
    <div className="space-y-5" style={{ opacity: reloading ? 0.7 : 1, transition: "opacity 150ms" }}>
      <div className="flex flex-wrap items-center gap-2">
        <CourseFilter courses={data.courses} hidden={hidden} onChange={setHidden} />
        <Link href="/import" className="btn btn-primary ml-auto">
          Import syllabus
        </Link>
      </div>

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className="flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            borderColor: notice.tone === "error" ? "var(--critical)" : notice.tone === "good" ? "var(--good)" : "var(--line)",
            background: "var(--surface)",
          }}
        >
          <span>{notice.text}</span>
          <button type="button" className="btn btn-ghost btn-sm -my-1" onClick={() => setNotice(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {empty && (
        <section className="card flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <h2 className="text-lg font-semibold">Start with a syllabus</h2>
            <p className="mt-1 max-w-xl text-sm text-ink-2">
              Upload a syllabus PDF or paste its schedule. You&apos;ll review what was found, then it goes onto a new “Classes” calendar with study blocks
              booked before each exam.
            </p>
          </div>
          <Link href="/import" className="btn btn-primary">
            Import your first syllabus
          </Link>
        </section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <WorkloadRadar
            radar={radar}
            timeZone={timeZone}
            today={today}
            prefs={data.prefs}
            planned={planned}
            planning={planning}
            onPlan={(item) => void plan(item)}
          />
          <Agenda
            events={visible}
            timeZone={timeZone}
            now={now}
            today={today}
            triggerKinds={data.prefs.triggerKinds}
            planned={planned}
            planning={planning}
            onPlan={(e) => void plan(e)}
          />
        </div>
        <div className="space-y-5">
          <TutoringCard events={data.events} now={now} timeZone={timeZone} onChanged={() => void load()} />
          <NeedsPlan items={needsPlan} plannedCount={plannedUpcoming} timeZone={timeZone} today={today} planning={planning} onPlan={(i) => void plan(i)} />
          <QuickAdd courses={courseNames} prefs={data.prefs} onAdded={added} />
          <CourseList courses={data.courses} busy={courseBusy} onRecolor={(c, id) => void recolor(c, id)} onRemove={(c) => void removeCourse(c)} />
          <p className="px-1 text-xs text-ink-2">Times are shown in {timeZone}, your Google Calendar time zone.</p>
        </div>
      </div>
    </div>
  );
}
