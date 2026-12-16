"use client";

import { colorHex } from "@/lib/colors";

interface Props {
  courses: { course: string; colorId: string | null }[];
  /** Courses currently hidden; empty means "All". */
  hidden: Set<string>;
  onChange: (hidden: Set<string>) => void;
}

/** Course chips: from "All", a click focuses one course; after that, clicks toggle. */
export function CourseFilter({ courses, hidden, onChange }: Props) {
  if (courses.length === 0) return null;
  const names = courses.map((c) => c.course);

  function toggle(course: string) {
    if (hidden.size === 0) return onChange(new Set(names.filter((n) => n !== course)));
    const next = new Set(hidden);
    if (next.has(course)) next.delete(course);
    else next.add(course);
    onChange(next.size === names.length ? new Set() : next);
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by course">
      <span className="mr-1 text-xs font-semibold text-ink-2">Courses</span>
      <button type="button" className="chip" aria-pressed={hidden.size === 0} onClick={() => onChange(new Set())}>
        All
      </button>
      {courses.map((c) => {
        const on = !hidden.has(c.course);
        return (
          <button key={c.course} type="button" className="chip" aria-pressed={on && hidden.size > 0} onClick={() => toggle(c.course)}>
            <span className="swatch" style={{ background: colorHex(c.colorId), opacity: on ? 1 : 0.35 }} />
            {c.course}
          </button>
        );
      })}
    </div>
  );
}
