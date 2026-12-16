"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { colorHex } from "@/lib/colors";
import { formatClock, formatDay, plural, relativeDay } from "@/lib/client/format";
import { addDays, type DateKey } from "@/lib/time";
import { KIND_LABELS } from "@/lib/types";
import { isMajor, type PanicLevel, type Radar, type RadarItem, type RadarOptions, type RadarWeek } from "@/lib/workload";

interface Props {
  radar: Radar;
  timeZone: string;
  today: DateKey;
  prefs: RadarOptions;
  /** Exam/project ids that already have study blocks. */
  planned: Set<string>;
  onPlan: (item: RadarItem) => void;
  planning: string | null;
}

const LEVELS: Record<PanicLevel, { label: string; color: string; icon: "check" | "alert" | "siren" }> = {
  calm: { label: "Calm", color: "var(--good)", icon: "check" },
  busy: { label: "Busy week", color: "var(--warning)", icon: "alert" },
  panic: { label: "Panic mode", color: "var(--critical)", icon: "siren" },
};

function StatusIcon({ icon, color }: { icon: "check" | "alert" | "siren"; color: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill={color} />
      {icon === "check" && <path d="M4.6 8.2l2.2 2.2 4.6-4.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {icon === "alert" && (
        <>
          <path d="M8 4.2v4.6" stroke="#0b0b0b" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="8" cy="11.4" r="1.1" fill="#0b0b0b" />
        </>
      )}
      {icon === "siren" && (
        <>
          <path d="M8 4.2v4.6" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="8" cy="11.4" r="1.1" fill="#fff" />
        </>
      )}
    </svg>
  );
}

export function LevelBadge({ level }: { level: PanicLevel }) {
  const l = LEVELS[level];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-sm font-medium">
      <StatusIcon icon={l.icon} color={l.color} />
      {l.label}
    </span>
  );
}

function HeavyIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 1l5 9.5H1z" fill="var(--critical)" />
      <path d="M6 4.6v2.6" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="6" cy="8.9" r="0.75" fill="#fff" />
    </svg>
  );
}

/** "½", "1", "2": how much one tutoring session counts. */
function weightLabel(weight: number): string {
  return weight === 0.5 ? "½" : String(weight);
}

function dueLabel(item: RadarItem, timeZone: string, today: DateKey): string {
  const day = relativeDay(item.day, today);
  return item.allDay ? day : `${day}, ${formatClock(item.due, timeZone)}`;
}

/* ---------- 7-day stacked columns ---------- */

function SevenDayChart({ radar, today, timeZone, showTutoring }: { radar: Radar; today: DateKey; timeZone: string; showTutoring: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(3, ...radar.days.map((d) => d.count + d.tutoring));
  const PLOT = 112;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--series-1)" }} />
          Exams & projects
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--series-2)" }} />
          Other deadlines
        </span>
        {showTutoring && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--series-3)" }} />
            Tutoring sessions
          </span>
        )}
      </div>
      <div className="relative" onPointerLeave={() => setActive(null)}>
        <div className="grid grid-cols-7 border-b" style={{ borderColor: "var(--axis)" }}>
          {radar.days.map((d, i) => {
            const items = radar.dueNext7.filter((item) => item.day === d.day);
            const sessions = radar.tutoringNext7.filter((x) => x.day === d.day);
            const other = d.count - d.majors;
            const total = d.count + d.tutoring;
            const segments = [
              { key: "majors", value: d.majors, color: "var(--series-1)" },
              { key: "other", value: other, color: "var(--series-2)" },
              { key: "tutoring", value: d.tutoring, color: "var(--series-3)" },
            ].filter((s) => s.value > 0);
            const label = `${relativeDay(d.day, today)}: ${plural(d.count, "item")} due${d.majors ? `, ${plural(d.majors, "exam or project", "exams or projects")}` : ""}${d.tutoring ? `, ${plural(d.tutoring, "tutoring session")}` : ""}`;
            return (
              <div
                key={d.day}
                tabIndex={0}
                role="group"
                aria-label={label}
                className="relative flex cursor-default flex-col items-center justify-end outline-none"
                style={{ height: PLOT + 22 }}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                {total > 0 && <span className="mb-1 text-xs font-semibold text-ink">{total}</span>}
                <div className="flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ opacity: active === null || active === i ? 1 : 0.55 }}>
                  {segments.map((s, idx) => (
                    <div
                      key={s.key}
                      style={{
                        height: Math.max(4, (s.value / max) * PLOT - 2),
                        background: s.color,
                        borderRadius: idx === segments.length - 1 ? "4px 4px 0 0" : 0,
                      }}
                    />
                  ))}
                </div>
                {active === i && (
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full z-10 mb-1 w-56 rounded-lg border border-line bg-surface p-2.5 text-left text-xs shadow-lg"
                    style={{ left: i < 4 ? 0 : undefined, right: i >= 4 ? 0 : undefined }}
                  >
                    <div className="text-sm font-semibold text-ink">
                      {plural(d.count, "item")} due{d.tutoring ? ` · ${plural(d.tutoring, "tutoring session")}` : ""}
                    </div>
                    <div className="text-ink-2">{formatDay(d.day, { weekday: "long", month: "short", day: "numeric" })}</div>
                    {(items.length > 0 || sessions.length > 0) && (
                      <ul className="mt-1.5 space-y-1">
                        {items.slice(0, 4).map((item) => (
                          <li key={item.id} className="flex items-center gap-1.5 text-ink">
                            <span className="inline-block h-[2px] w-3 flex-none" style={{ background: isMajor(item.kind) ? "var(--series-1)" : "var(--series-2)" }} />
                            <span className="truncate">{item.title}</span>
                          </li>
                        ))}
                        {items.length > 4 && <li className="text-ink-2">+{items.length - 4} more</li>}
                        {sessions.map((x) => (
                          <li key={x.id} className="flex items-center gap-1.5 text-ink">
                            <span className="inline-block h-[2px] w-3 flex-none" style={{ background: "var(--series-3)" }} />
                            <span className="truncate">
                              Tutoring: {x.title}, {formatClock(x.start, timeZone)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 grid grid-cols-7 text-center text-xs text-ink-2">
          {radar.days.map((d, i) => (
            <span key={d.day} className={i === 0 ? "font-semibold text-ink" : undefined}>
              {i === 0 ? "Today" : formatDay(d.day, { weekday: "short" })}
              <span className="block text-[11px] text-ink-2">{formatDay(d.day, { day: "numeric" })}</span>
            </span>
          ))}
        </div>
      </div>
      <p className="sr-only">
        Next 7 days, by day:{" "}
        {radar.days
          .map((d) => `${relativeDay(d.day, today)} ${d.count} due (${d.majors} exams or projects)${showTutoring ? `, ${plural(d.tutoring, "tutoring session")}` : ""}`)
          .join("; ")}
        . Times shown in {timeZone}.
      </p>
    </div>
  );
}

/* ---------- Semester heat strip ---------- */

function seqColor(majors: number): string {
  if (majors <= 0) return "var(--seq-0)";
  if (majors === 1) return "var(--seq-1)";
  if (majors === 2) return "var(--seq-2)";
  return "var(--seq-3)";
}

function weekLabel(week: RadarWeek): string {
  return `${formatDay(week.weekStart, { month: "short", day: "numeric" })} – ${formatDay(addDays(week.weekStart, 6), { month: "short", day: "numeric" })}`;
}

function TermStrip({
  radar,
  heavyThreshold,
  timeZone,
  today,
}: {
  radar: Radar;
  heavyThreshold: number;
  timeZone: string;
  today: DateKey;
}) {
  const defaultWeek = useMemo(() => {
    const heavyAhead = radar.weeks.find((w) => w.heavy && !w.isPast);
    return (heavyAhead ?? radar.weeks.find((w) => w.isCurrent) ?? radar.weeks[0])?.weekStart ?? null;
  }, [radar.weeks]);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  if (radar.weeks.length === 0) return null;
  const selectedWeek = radar.weeks.find((w) => w.weekStart === (selected ?? defaultWeek)) ?? null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Semester at a glance</h3>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
          <span className="inline-flex items-center gap-1">
            Exams & projects per week
            {[0, 1, 2, 3].map((n) => (
              <span key={n} className="inline-flex items-center gap-0.5">
                <span className="ml-1 inline-block h-2.5 w-3.5 rounded-[3px]" style={{ background: seqColor(n) }} />
                {n === 3 ? "3+" : n}
              </span>
            ))}
          </span>
          <span className="inline-flex items-center gap-1">
            <HeavyIcon /> Heavy ({heavyThreshold}+)
          </span>
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>
            {showTable ? "Hide table" : "View as table"}
          </button>
        </div>
      </div>

      <div className="relative" onPointerLeave={() => setHover(null)}>
        <div className="flex gap-[2px]">
          {radar.weeks.map((w, i) => {
            const isSelected = selectedWeek?.weekStart === w.weekStart;
            return (
              <button
                key={w.weekStart}
                type="button"
                aria-pressed={isSelected}
                aria-label={`Week of ${weekLabel(w)}: ${plural(w.majors, "exam or project", "exams or projects")}, ${plural(w.deadlines, "deadline")}${w.heavy ? ", heavy week" : ""}${w.isCurrent ? ", this week" : ""}`}
                className="group relative flex min-w-0 flex-1 flex-col items-center pt-4"
                onClick={() => setSelected(w.weekStart)}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              >
                {w.heavy && (
                  <span className="absolute top-0">
                    <HeavyIcon />
                  </span>
                )}
                <span
                  className="block h-7 w-full rounded-[4px] transition-transform group-hover:scale-y-110"
                  style={{ background: seqColor(w.majors), opacity: w.isPast ? 0.4 : 1 }}
                />
                <span className="mt-1 h-1 w-full rounded-full" style={{ background: isSelected ? "var(--ink)" : "transparent" }} />
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex gap-[2px] text-[11px] text-ink-2">
          {radar.weeks.map((w, i) => {
            const prev = radar.weeks[i - 1];
            const newMonth = !prev || prev.weekStart.slice(5, 7) !== w.weekStart.slice(5, 7);
            return (
              <span key={w.weekStart} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
                {w.isCurrent ? <strong className="text-ink">Now</strong> : newMonth ? formatDay(w.weekStart, { month: "short" }) : ""}
              </span>
            );
          })}
        </div>
        {hover !== null && radar.weeks[hover] && (
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full z-10 mb-1 w-52 rounded-lg border border-line bg-surface p-2.5 text-xs shadow-lg"
            style={{ left: `clamp(0px, calc(${((hover + 0.5) / radar.weeks.length) * 100}% - 104px), calc(100% - 208px))` }}
          >
            <div className="text-sm font-semibold text-ink">{plural(radar.weeks[hover].majors, "exam or project", "exams or projects")}</div>
            <div className="text-ink-2">
              {plural(radar.weeks[hover].deadlines, "deadline")} · week of {weekLabel(radar.weeks[hover])}
            </div>
            {radar.weeks[hover].heavy && (
              <div className="mt-1 inline-flex items-center gap-1 font-medium text-ink">
                <HeavyIcon /> Heavy week
              </div>
            )}
          </div>
        )}
      </div>

      {showTable && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Deadlines per week</caption>
            <thead className="text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="py-1.5 pr-3 font-medium">Week</th>
                <th className="py-1.5 pr-3 text-right font-medium">Exams & projects</th>
                <th className="py-1.5 pr-3 text-right font-medium">All deadlines</th>
                <th className="py-1.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {radar.weeks.map((w) => (
                <tr key={w.weekStart} className="border-b border-line last:border-0">
                  <td className="py-1.5 pr-3">
                    {weekLabel(w)}
                    {w.isCurrent && <span className="ml-1.5 text-xs text-ink-2">(this week)</span>}
                  </td>
                  <td className="py-1.5 pr-3 text-right">{w.majors}</td>
                  <td className="py-1.5 pr-3 text-right">{w.deadlines}</td>
                  <td className="py-1.5">
                    {w.heavy ? (
                      <span className="inline-flex items-center gap-1">
                        <HeavyIcon /> Heavy
                      </span>
                    ) : (
                      <span className="text-ink-2">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedWeek && (
        <div className="mt-4 rounded-xl bg-surface-2 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-sm font-semibold">
              Week of {weekLabel(selectedWeek)}
              {selectedWeek.isCurrent && <span className="font-normal text-ink-2"> · this week</span>}
            </h4>
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
              {selectedWeek.heavy && <HeavyIcon />}
              {plural(selectedWeek.majors, "exam or project", "exams or projects")} · {plural(selectedWeek.deadlines, "deadline")}
            </span>
          </div>
          {selectedWeek.items.length === 0 ? (
            <p className="mt-2 text-sm text-ink-2">Nothing due this week.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {selectedWeek.items.map((item) => (
                <li key={item.id} className="flex items-center gap-2 text-sm">
                  <span className="swatch" style={{ background: colorHex(item.colorId) }} />
                  <span className={`min-w-0 flex-1 truncate ${isMajor(item.kind) ? "font-medium" : ""}`}>{item.title}</span>
                  <span className="hidden text-xs text-ink-2 sm:inline">{KIND_LABELS[item.kind]}</span>
                  <span className="w-36 text-right text-xs text-ink-2">{dueLabel(item, timeZone, today)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Card ---------- */

export function WorkloadRadar({ radar, timeZone, today, prefs, planned, onPlan, planning }: Props) {
  const { heavyThreshold } = prefs;
  const count = radar.dueNext7.length;
  const sessions = radar.tutoringNext7.length;
  const busiest = radar.days.reduce((best, d) => (d.count + d.tutoring > best.count + best.tutoring ? d : best), radar.days[0]);
  const busiestTotal = busiest ? busiest.count + busiest.tutoring : 0;
  const summary = [
    count === 0 ? "Nothing due this week" : plural(radar.majorsNext7, "exam or project", "exams or projects"),
    prefs.tutoringOnRadar && sessions > 0 ? plural(sessions, "tutoring session") : null,
    busiestTotal > 1 ? `busiest day ${relativeDay(busiest.day, today)} (${busiestTotal})` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const rule = `Busy at ${prefs.busyAt}, panic at ${prefs.panicAt}${
    prefs.tutoringOnRadar ? (prefs.tutoringWeight === 0 ? " · tutoring shown, not counted" : ` · each tutoring session counts ${weightLabel(prefs.tutoringWeight)}`) : ""
  }`;
  const urgentMajors = radar.dueNext7.filter((i) => isMajor(i.kind)).slice(0, 3);

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="radar-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="radar-title" className="text-sm font-medium text-ink-2">
            Workload radar · due in the next 7 days
          </h2>
          <div className="mt-1 flex items-center gap-3">
            <span className="text-6xl font-semibold leading-none tracking-tight">{count}</span>
            <LevelBadge level={radar.level} />
          </div>
          <p className="mt-2 text-sm text-ink-2">{summary}.</p>
          <p className="mt-1 text-xs text-ink-2">
            {rule} ·{" "}
            <Link href="/settings#workload" className="font-medium text-accent hover:underline">
              Customize
            </Link>
          </p>
        </div>
        {(radar.byCourse.length > 0 || sessions > 0) && (
          <ul className="grid gap-1 text-sm" aria-label="Next 7 days by course">
            {radar.byCourse.map((c) => (
              <li key={c.course} className="flex items-center gap-2">
                <span className="swatch" style={{ background: colorHex(c.colorId) }} />
                <span className="min-w-20">{c.course}</span>
                <span className="font-semibold tabular-nums">{c.count}</span>
              </li>
            ))}
            {sessions > 0 && (
              <li className="flex items-center gap-2">
                <span className="swatch" style={{ background: "var(--series-3)" }} />
                <span className="min-w-20">Tutoring</span>
                <span className="font-semibold tabular-nums">{sessions}</span>
              </li>
            )}
          </ul>
        )}
      </div>

      {radar.level === "panic" && urgentMajors.length > 0 && (
        <div role="status" className="mt-5 rounded-xl border p-4" style={{ borderColor: "var(--critical)" }}>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <StatusIcon icon="siren" color="var(--critical)" />
            Panic mode: {plural(radar.majorsNext7, "exam or project", "exams or projects")} and {plural(count, "deadline")} this week
          </div>
          <p className="mt-1 text-sm text-ink-2">Start with the soonest. Each one should have study blocks before it.</p>
          <ul className="mt-3 space-y-2">
            {urgentMajors.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="swatch" style={{ background: colorHex(item.colorId) }} />
                <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                <span className="text-xs text-ink-2">{dueLabel(item, timeZone, today)}</span>
                {planned.has(item.id) ? (
                  <span className="text-xs text-good-text">Study blocks booked</span>
                ) : (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={planning !== null} onClick={() => onPlan(item)}>
                    {planning === item.id ? "Planning…" : "Plan study"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6">
        <SevenDayChart radar={radar} today={today} timeZone={timeZone} showTutoring={prefs.tutoringOnRadar} />
      </div>

      {radar.weeks.length > 0 && (
        <div className="mt-8 border-t border-line pt-5">
          <TermStrip radar={radar} heavyThreshold={heavyThreshold} timeZone={timeZone} today={today} />
          {radar.heavyWeeksAhead > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm">
              <HeavyIcon size={14} />
              {plural(radar.heavyWeeksAhead, "heavy week")} ahead with {heavyThreshold}+ exams or projects.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
