import type { Metadata } from "next";
import { Gate } from "@/components/Gate";
import { SettingsForm } from "@/components/settings/SettingsForm";

export const metadata: Metadata = { title: "Settings · Semester Planner" };

export default function SettingsPage() {
  return (
    <Gate>
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <SettingsForm />
      </div>
    </Gate>
  );
}
