import { describe, expect, it } from "vitest";
import { type CommandContext, parseScheduleCommand, type ScheduleAction } from "./command";

// Wednesday, Dec 16 2026, 3 PM in New York. A: Sun & Wed 8 PM. B: Thu & Fri 9 PM.
const tz = "America/New_York";
const at = (date: string, time: string) => new Date(`${date}T${time}:00-05:00`).toISOString();
const session = (id: string, studentId: string, date: string, time: string) => ({ id, studentId, start: at(date, time), end: new Date(Date.parse(at(date, time)) + 3600_000).toISOString() });

const ctx: CommandContext = {
  today: "2026-12-16",
  now: Date.parse(at("2026-12-16", "15:00")),
  timeZone: tz,
  students: [
    { id: "a", name: "Alice Moore", sessionMinutes: 60, slot: { days: ["SU", "WE"], start: "20:00" } },
    { id: "b", name: "Ben Porter", sessionMinutes: 60, slot: { days: ["TH", "FR"], start: "21:00" } },
  ],
  sessions: [
    session("a1", "a", "2026-12-16", "20:00"),
    session("a2", "a", "2026-12-20", "20:00"),
    session("a3", "a", "2026-12-23", "20:00"),
    session("b1", "b", "2026-12-17", "21:00"),
    session("b2", "b", "2026-12-18", "21:00"),
    session("b3", "b", "2026-12-24", "21:00"),
    session("b4", "b", "2026-12-25", "21:00"),
  ],
};

function parse(text: string): ScheduleAction[] {
  const result = parseScheduleCommand(text, ctx);
  if (!result.ok) throw new Error(result.error);
  return result.actions;
}

describe("schedule commands", () => {
  it("moves a session to another day and time", () => {
    expect(parse("Move Alice's Wednesday session to Thursday 7pm")).toMatchObject([{ kind: "move", sessionId: "a1", date: "2026-12-17", start: "19:00", minutes: 60 }]);
    expect(parse("reschedule ben friday to saturday at 6:30")).toMatchObject([{ kind: "move", sessionId: "b2", date: "2026-12-19", start: "18:30" }]);
    expect(parse("Reschedule Alice's Sunday session to Saturday at 3pm for 90 min")).toMatchObject([
      { kind: "move", sessionId: "a2", date: "2026-12-19", start: "15:00", minutes: 90 },
    ]);
  });

  it("moves to a new time on the same day, and shifts by an amount", () => {
    expect(parse("move alice tonight to 9pm")).toMatchObject([{ kind: "move", sessionId: "a1", date: "2026-12-16", start: "21:00" }]);
    expect(parse("push Ben tomorrow an hour later")).toMatchObject([{ kind: "move", sessionId: "b1", date: "2026-12-17", start: "22:00" }]);
    expect(parse("ben's next session 30 min earlier")).toMatchObject([{ kind: "move", sessionId: "b1", start: "20:30" }]);
  });

  it("skips one session or a whole week", () => {
    expect(parse("Skip Ben on Friday")).toMatchObject([{ kind: "skip", sessionId: "b2" }]);
    expect(parse("cancel alice next wednesday")).toMatchObject([{ kind: "skip", sessionId: "a3" }]);
    expect(parse("Cancel Ben next week").map((a) => (a as { sessionId: string }).sessionId)).toEqual(["b3", "b4"]);
    expect(parse("no session 12/20")).toMatchObject([{ kind: "skip", studentId: "a", sessionId: "a2" }]);
  });

  it("adds a one-off session", () => {
    expect(parse("Add a session with Alice Saturday at 3pm for 90 min")).toMatchObject([{ kind: "add", studentId: "a", date: "2026-12-19", start: "15:00", minutes: 90 }]);
    expect(parse("extra session for ben dec 28")).toMatchObject([{ kind: "add", date: "2026-12-28", start: "21:00", minutes: 60 }]);
  });

  it("changes the weekly time", () => {
    expect(parse("Alice is now Mondays and Thursdays at 7:30pm EST")).toMatchObject([{ kind: "weekly", days: ["MO", "TH"], start: "19:30", from: "2026-12-16" }]);
    expect(parse("ben every tuesday starting 1/5")).toMatchObject([{ kind: "weekly", days: ["TU"], start: "21:00", from: "2027-01-05" }]);
    expect(parse("stop Ben's weekly sessions")).toMatchObject([{ kind: "stop", studentId: "b" }]);
  });

  it("explains what's missing", () => {
    const err = (text: string) => {
      const r = parseScheduleCommand(text, ctx);
      return r.ok ? "" : r.error;
    };
    expect(err("skip monday")).toMatch(/Which student/);
    expect(parse("skip friday")).toMatchObject([{ kind: "skip", studentId: "b", sessionId: "b2" }]);
    expect(err("skip alice on monday")).toMatch(/no session/);
    expect(err("alice")).toMatch(/skip, move/);
  });
});
