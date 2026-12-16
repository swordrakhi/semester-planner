import type { Metadata } from "next";
import { Gate } from "@/components/Gate";
import { ImportFlow } from "@/components/import/ImportFlow";

export const metadata: Metadata = { title: "Import syllabus · Semester Planner" };

export default function ImportPage() {
  return (
    <Gate>
      <ImportFlow />
    </Gate>
  );
}
