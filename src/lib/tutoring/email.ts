// The same-day session summary email, assembled from editable parts.
import type { EmailDraft, TutoringSettings } from "./schema";

export const CLOSING_LINE = "I'm confident we'll keep making progress with consistent sessions and practice.";

export function emailSubject(studentName: string, dateKey: string): string {
  const [, m, d] = dateKey.split("-").map(Number);
  return `${studentName} — Session Summary ${m}/${d}`;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

export function emailBody(draft: EmailDraft, opts: { parentName: string; settings: Pick<TutoringSettings, "signOffName" | "businessName"> }): string {
  const greeting = opts.parentName.trim() ? `Hi ${firstName(opts.parentName)},` : "Hi,";
  const areas = draft.areasToImprove.map((a) => a.trim()).filter(Boolean);
  const lines = [
    greeting,
    "",
    `What We Worked On: ${draft.workedOn.trim()}`,
    "",
    `Progress: ${draft.progress.trim()}`,
    "",
    "Areas to Improve:",
    ...(areas.length ? areas.map((a) => `- ${a}`) : ["- "]),
    "",
    `Homework: ${draft.homework.trim()}`,
    "",
    `Next Steps: ${draft.nextSteps.trim()}`,
    "",
    [draft.closing.trim(), CLOSING_LINE].filter(Boolean).join(" "),
    "",
    opts.settings.signOffName.trim(),
    ...(opts.settings.businessName.trim() ? [opts.settings.businessName.trim()] : []),
  ];
  return lines.join("\n");
}

export function recipients(opts: { parentEmail: string; studentEmail: string; teamEmail: string }): { to: string[]; cc: string[] } {
  const to = [opts.parentEmail, opts.studentEmail].map((e) => e.trim()).filter(Boolean);
  const cc = [opts.teamEmail.trim()].filter((e) => e && !to.includes(e));
  return { to, cc };
}

/** A mailto: link that opens the draft in the user's email app. */
export function mailtoLink(to: string[], cc: string[], subject: string, body: string): string {
  const params = [`subject=${encodeURIComponent(subject)}`, `body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`];
  if (cc.length) params.unshift(`cc=${cc.map(encodeURIComponent).join(",")}`);
  return `mailto:${to.map(encodeURIComponent).join(",")}?${params.join("&")}`;
}
