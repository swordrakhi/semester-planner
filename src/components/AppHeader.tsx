"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "./SessionProvider";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/calendar", label: "Calendar" },
  { href: "/tutoring", label: "Tutoring" },
  { href: "/import", label: "Import syllabus" },
  { href: "/settings", label: "Settings" },
];

export function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2.5" y="4" width="19" height="17" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M2.5 9h19" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7.5 2.5v3M16.5 2.5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="6.5" y="12.5" width="4" height="4" rx="1" fill="var(--series-1)" />
      <rect x="13" y="12.5" width="4" height="4" rx="1" fill="var(--series-2)" />
    </svg>
  );
}

export function AppHeader() {
  const { me, signOut } = useSession();
  const pathname = usePathname();
  const signedIn = me?.signedIn ?? false;

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Logo />
          <span>Semester Planner</span>
        </Link>
        {signedIn && (
          <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
            {NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
                    active ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-3">
          {signedIn && me?.user && (
            <>
              <span className="hidden text-sm text-ink-2 md:inline">{me.user.email}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void signOut()}>
                Sign out
              </button>
            </>
          )}
        </div>
      </div>
      {signedIn && (
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2 sm:hidden">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-lg px-3 py-1.5 text-sm text-ink-2 hover:bg-surface-2">
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
