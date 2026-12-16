# Semester Planner

Turn a stack of syllabi into an organized Google Calendar in a few minutes: every class, exam and deadline in place, color-coded by course, with study time booked before the big ones.

**Live app:** https://semester-planner-orcin.vercel.app

## Highlights

- **Syllabus to calendar in one step.** Upload a syllabus PDF or paste the schedule. Claude reads it, you review it, and every lecture, exam and due date lands on a dedicated **Classes** calendar.
- **Midterms where they actually happen.** An exam with a date but no time is placed in that day's class slot, and the class it replaces is removed.
- **Study blocks that fit your week.** For each exam or project, the app finds free hours in the 3 days before it and books 1-hour prep sessions around your existing events.
- **One color per course.** Each course gets its own Google Calendar color, and every view can be filtered by course.
- **Workload radar.** See what's due in the next 7 days at a glance, tutoring sessions included, and spot heavy weeks before they arrive. You choose when a week counts as busy or panic mode, and how much a tutoring session weighs.
- **Month and week calendar.** Classes, deadlines, study blocks and tutoring in one view, with a day panel for details and one-click study planning.
- **Tutoring.** Keep a roster of students with weekly sessions on their own **Tutoring** calendar. Reschedule, skip or add sessions with a click or by typing ("Skip Sam on Friday"), log each session straight into the student's Google Sheet tracker, and get the summary email drafted for you to send.

## Overview

Every semester starts the same way: five syllabi, each with a different format, and an afternoon spent copying dates into a calendar. Semester Planner does that copying for you.

### How it works

1. **Connect Google Calendar.** The app asks for calendar access and creates a separate **Classes** calendar, so your personal events stay untouched.
2. **Import a syllabus.** Claude extracts the course code, weekly meeting times, exams, assignments and no-class days. Anything ambiguous is flagged.
3. **Review and confirm.** Edit or untick anything in a table, then import. Weekly classes become recurring events that skip holidays and breaks.
4. **Plan and stay ahead.** Study blocks are scheduled automatically, and the dashboard shows what's coming up.

There is no database. Google Calendar is the only place your data lives, and the app's events are tagged so it can find and update them later. Importing the same syllabus twice doesn't create duplicates.

### Compared to other tools

Google Calendar can import a calendar file, but syllabi are PDFs and prose, not calendar files. Planner apps keep your schedule inside their own app. Semester Planner writes straight into the calendar you already use, so everything shows up on your phone, watch and laptop with no new app to check.

### Author

Built by [@swordrakhi](https://github.com/swordrakhi) to stop spending the first week of every semester copying dates by hand.

## Usage

1. Open the app and click **Connect Google Calendar**.
2. Go to **Import syllabus**, then upload a PDF or paste the schedule text. To try it without a real syllabus, paste [`fixtures/sample-syllabus.txt`](fixtures/sample-syllabus.txt).
3. Check the extracted classes and deadlines, fix anything flagged, and click **Import**.
4. Use the **Dashboard** for what's due this week, and the **Calendar** for the month or week view.

Keyboard shortcuts on the Calendar page: left and right arrows move back and forward, `T` jumps to today, and `M` and `W` switch between month and week.

To change how the workload radar judges your week, open **Settings → Workload radar**.

### Tutoring

1. Open **Tutoring** and click **Allow Google Sheets**. The app only opens the tracker sheets you link to it, plus a roster sheet it creates in your Drive.
2. Fill in the one-time settings: the name you sign emails with, and optionally a business name and a team email to CC.
3. **Add student** with their parent's details, a link to their tracker sheet, and their weekly days and time. The app reads the tracker's header row, shows which columns it will fill, and puts the weekly sessions on a new **Tutoring** calendar.
4. To change the schedule:
   - **Reschedule** or **Skip** any session from the Tutoring page, the Calendar day panel or the Dashboard. Rescheduling warns you if the new time clashes with anything else on your calendar.
   - Or type the change in **Change the schedule**, for example "Reschedule Sam's Wednesday session to Thursday 7pm", "Cancel Sam next week" or "Sam is now Mondays and Thursdays at 7:30pm". You see what it understood before anything changes. This box runs in your browser and doesn't use Claude.
5. After a session, click **Log session**. Paste rough notes and click **Sort with Claude** to fill in the tracker fields, or type them in yourself. **Save to tracker** writes the next row of the student's sheet, using the sheet's own dropdown options. Then copy the drafted summary email or open it in your email app, and click **Mark as sent**.

Missed sessions can be rescheduled from **Needs a tracker entry**, or cleared with **Didn't happen**.

## Installation

You need:

- **Node.js 20 or newer** (tested on Node 24). Works on Windows, macOS and Linux.
- **A Google account** and a free Google Cloud project for sign-in (about 10 minutes, one time).
- **Claude credentials** for reading syllabi. Reading one costs a few cents. Without them, you can still enter courses by hand.

```bash
git clone https://github.com/swordrakhi/semester-planner.git
cd semester-planner
npm install
cp .env.example .env.local   # then fill it in (below)
npm run dev                  # open http://localhost:3000
```

### 1. Google sign-in

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. **APIs & Services → Library**: enable the **Google Calendar API**, and the **Google Sheets API** if you'll use tutoring.
3. **APIs & Services → OAuth consent screen**: choose *External*, fill in the app name and your email, and under **Test users** add the Google account you will sign in with.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**: choose *Web application* and add the authorized redirect URI `http://localhost:3000/api/auth/callback`.
5. Put the client ID and secret in `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and set `SESSION_SECRET` to a random string of 32 or more characters:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

When you connect, Google warns that the app is unverified. That is expected for your own app in Testing mode: choose *Continue*, and keep the calendar permission ticked.

Google expires sign-ins for apps in Testing mode after 7 days, so you'll reconnect about once a week. Publishing the OAuth app removes that limit.

### 2. Claude

Sign in with the Anthropic CLI (`ant auth login`, a browser sign-in to the Claude Console), or set `ANTHROPIC_API_KEY` in `.env.local`. Restart `npm run dev` afterwards.

### 3. Deploy to Vercel (optional)

1. Import this repository in Vercel.
2. Set these environment variables on the Vercel project:
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: the same values as `.env.local`.
   - `SESSION_SECRET`: a new random value of 32 or more characters.
   - `ANTHROPIC_API_KEY`: a key from the Claude Console. The CLI sign-in only works on your own machine.
   - `APP_URL` is optional. On Vercel it defaults to the project's production domain.
3. In Google Cloud, add `https://<your-domain>/api/auth/callback` as an authorized redirect URI on the OAuth client.

Tutoring asks for Google Sheets permission separately, the first time you open the Tutoring page, so the rest of the app works with calendar access alone.

Deployed builds accept syllabus PDFs up to 4 MB, because Vercel rejects larger requests. For a bigger file, paste the schedule text instead.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run build` | Production build |

Built with Next.js, React, TypeScript and Tailwind CSS. Syllabi are read by Claude (`claude-opus-5-5`) with structured outputs, so responses always match the app's schema.

### How the data is stored

- Every event the app creates carries private tags: `acad=1`, `course`, `kind` (lecture, recitation, lab, exam, project, homework, quiz, other or study), a `key` for skipping duplicates, and `studyFor` on study blocks.
- Your session (Google tokens, the Classes calendar ID, time zone and study preferences) is kept in an encrypted, HTTP-only cookie.
- Times follow your Google Calendar time zone. Recurring classes use local times with `RRULE` and `EXDATE`, so they stay correct across daylight-saving changes.
- Homework deadlines don't block your free time. Classes, exams, study blocks and tutoring sessions do.
- Tutoring sessions live on a separate **Tutoring** calendar, tagged with `kind=tutoring`, the student's ID, and `logged` (the tracker's session number) once logged. Weekly sessions are one recurring event per student, so skipping or moving one week leaves the others alone.
- The roster is a Google Sheet the app creates, "Semester Planner – Tutoring", with a Students tab and a Settings tab. You can open and edit it from the Tutoring page. Its ID is stored in the Tutoring calendar's description, so the app finds it again without Drive access.
- Session notes go to Claude only when you click **Sort with Claude**.

| Path | Role |
| --- | --- |
| `src/lib/syllabus/extract.ts` | Claude call (PDF or text to structured syllabus) |
| `src/lib/syllabus/classTime.ts` | Puts date-only midterms in the class slot |
| `src/lib/syllabus/toEvents.ts` | Reviewed syllabus to Google Calendar events |
| `src/lib/study/slots.ts` | Free-slot finder for study blocks |
| `src/lib/study/generate.ts` | Free/busy query, slot finding and booking study blocks |
| `src/lib/workload.ts` | Workload radar |
| `src/lib/tutoring/tracker.ts` | Matches a tracker sheet's columns and finds the next row |
| `src/lib/tutoring/command.ts` | Plain-English schedule changes, parsed without AI |
| `src/lib/tutoring/notes.ts` | Claude call (rough session notes to tracker fields and email) |
| `src/lib/tutoring/*` | Roster, weekly series, email drafts and clash checks |
| `src/lib/calendarGrid.ts` | Month and week calendar layout |
| `src/lib/google/*` | Google sign-in, Calendar and Sheets API helpers |
| `src/app/api/*` | API routes used by the app |
