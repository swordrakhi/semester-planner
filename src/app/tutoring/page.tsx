import type { Metadata } from "next";
import { Suspense } from "react";
import { Gate } from "@/components/Gate";
import { TutoringView } from "@/components/tutoring/TutoringView";

export const metadata: Metadata = { title: "Tutoring · Semester Planner" };

export default function TutoringPage() {
  return (
    <Gate>
      {/* useSearchParams (?reschedule=) needs a Suspense boundary for static rendering. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading tutoring" />}>
        <TutoringView />
      </Suspense>
    </Gate>
  );
}
