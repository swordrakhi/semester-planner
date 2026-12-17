"use client";

import { useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { useSession } from "../SessionProvider";

/** Mark a tutoring session done without writing a tracker row, or (`undo`) put it back on the to-log list. */
export async function setSessionComplete(eventId: string, done: boolean): Promise<void> {
  await api("/api/tutoring/sessions", { method: "PATCH", json: { action: "complete", eventId, done } });
}

/** "Mark complete" (or, with `undo`, "Undo"). Calls `onDone` once the calendar has it. */
export function CompleteButton({
  eventId,
  studentName,
  undo = false,
  className = "btn btn-secondary btn-sm",
  onDone,
}: {
  eventId: string;
  studentName: string;
  undo?: boolean;
  className?: string;
  onDone: () => void;
}) {
  const { refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await setSessionComplete(eventId, !undo);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.needsReauth) void refresh();
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={() => void run()}
        aria-label={undo ? `Undo: ${studentName}'s session isn't complete` : `Mark ${studentName}'s session complete without a tracker entry`}
        title={undo ? undefined : "Done, without writing a row to the tracker"}
      >
        {busy ? (undo ? "Undoing…" : "Marking…") : undo ? "Undo" : "Mark complete"}
      </button>
      {error && (
        <span role="alert" className="basis-full text-xs text-critical-text">
          {error}
        </span>
      )}
    </>
  );
}
