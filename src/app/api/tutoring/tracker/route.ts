// GET ?url=&tab= (or ?student=): check a tracker sheet and show where the next session goes.
import type { NextRequest } from "next/server";
import { HttpError, route } from "@/lib/http";
import type { TrackerPreview } from "@/lib/tutoring/api-types";
import { findStudent, readyTutoring } from "@/lib/tutoring/context";
import { loadTracker, previewOf } from "@/lib/tutoring/tracker-io";

export const GET = route(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const ctx = await readyTutoring();
  let url = params.get("url") ?? "";
  let tab = params.get("tab") ?? "";
  const studentId = params.get("student");
  if (studentId) {
    const student = findStudent(ctx.roster, studentId);
    url = student.trackerUrl;
    tab = student.trackerTab;
    if (!url) throw new HttpError(422, "no_tracker", `${student.name} has no tracker link yet. Add it from the Tutoring page.`);
  }
  const tracker = await loadTracker(ctx.sheets, url, tab);
  return Response.json(previewOf(tracker, url) satisfies TrackerPreview);
});
