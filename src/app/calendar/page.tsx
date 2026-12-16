import type { Metadata } from "next";
import { CalendarView } from "@/components/calendar/CalendarView";
import { Gate } from "@/components/Gate";

export const metadata: Metadata = { title: "Calendar · Semester Planner" };

export default function CalendarPage() {
  return (
    <Gate>
      <CalendarView />
    </Gate>
  );
}
