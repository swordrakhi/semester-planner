import type { Metadata } from "next";
import { Suspense } from "react";
import { Gate } from "@/components/Gate";
import { LogSession } from "@/components/tutoring/LogSession";

export const metadata: Metadata = { title: "Log a session · Semester Planner" };

export default function LogSessionPage() {
  return (
    <Gate>
      {/* useSearchParams needs a Suspense boundary for static rendering. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" aria-busy="true" />}>
        <LogSession />
      </Suspense>
    </Gate>
  );
}
