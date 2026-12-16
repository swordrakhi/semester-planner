"use client";

import type { ReactNode } from "react";
import { Landing } from "./Landing";
import { useSession } from "./SessionProvider";

/** Renders children only for a signed-in user; otherwise the landing/setup screen. */
export function Gate({ children }: { children: ReactNode }) {
  const { me, error } = useSession();
  if (error) {
    return (
      <div role="alert" className="card p-6 text-sm">
        {error}
      </div>
    );
  }
  if (!me) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading">
        <div className="card h-40 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }
  if (!me.signedIn) return <Landing configured={me.configured} />;
  return <>{children}</>;
}
