"use client";

import { useState } from "react";
import type { CourseSummary } from "@/lib/api-types";
import { COLOR_ORDER, colorHex, EVENT_COLORS } from "@/lib/colors";
import { plural } from "@/lib/client/format";

interface Props {
  courses: CourseSummary[];
  busy: string | null;
  onRecolor: (course: string, colorId: string) => void;
  onRemove: (course: string) => void;
}

export function CourseList({ courses, busy, onRecolor, onRemove }: Props) {
  const [picking, setPicking] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <section className="card p-5" aria-labelledby="courses-title">
      <h2 id="courses-title" className="font-semibold">
        Courses
      </h2>
      {courses.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">No courses yet. Import a syllabus to add one.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {courses.map((c) => {
            const color = c.colorId ? EVENT_COLORS[c.colorId] : null;
            const total = c.classes + c.deadlines + c.studyBlocks;
            return (
              <li key={c.course}>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    className="flex h-7 w-7 flex-none items-center justify-center rounded-lg hover:bg-surface-2"
                    aria-label={`Change color for ${c.course} (now ${color?.name ?? "default"})`}
                    aria-expanded={picking === c.course}
                    onClick={() => setPicking((p) => (p === c.course ? null : c.course))}
                  >
                    <span className="block h-4 w-4 rounded-full" style={{ background: colorHex(c.colorId) }} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.course}</div>
                    <div className="text-xs text-ink-2">
                      {[c.classes ? plural(c.classes, "weekly class", "weekly classes") : null, plural(c.deadlines, "deadline"), c.studyBlocks ? plural(c.studyBlocks, "study block") : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  {busy === c.course ? (
                    <span className="text-xs text-ink-2">Updating…</span>
                  ) : (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(c.course)} disabled={busy !== null}>
                      Remove
                    </button>
                  )}
                </div>

                {picking === c.course && (
                  <div className="mt-2 grid grid-cols-6 gap-1.5 rounded-xl bg-surface-2 p-2.5" role="radiogroup" aria-label={`Color for ${c.course}`}>
                    {COLOR_ORDER.map((id) => {
                      const option = EVENT_COLORS[id];
                      const selected = c.colorId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={option.name}
                          title={option.name}
                          disabled={busy !== null}
                          className="flex h-8 items-center justify-center rounded-lg hover:bg-surface"
                          onClick={() => {
                            setPicking(null);
                            if (!selected) onRecolor(c.course, id);
                          }}
                        >
                          <span
                            className="block h-5 w-5 rounded-full"
                            style={{ background: option.hex, boxShadow: selected ? "0 0 0 2px var(--surface-2), 0 0 0 4px var(--ink)" : undefined }}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {confirming === c.course && (
                  <div role="alertdialog" aria-label={`Remove ${c.course}`} className="mt-2 rounded-xl border border-line p-3 text-sm">
                    <p>
                      Delete {c.course} from your Classes calendar? This removes its classes, deadlines and study blocks ({plural(total, "event")} in view).
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => {
                          setConfirming(null);
                          onRemove(c.course);
                        }}
                      >
                        Delete course
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
