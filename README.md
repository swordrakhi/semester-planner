# Semester Planner

Turn a stack of syllabi into an organized Google Calendar in a few minutes: every class, exam and deadline in place, color-coded by course, with study time booked before the big ones.

**Live app:** https://semester-planner-orcin.vercel.app

## Highlights

- **Syllabus to calendar in one step.** Upload a syllabus PDF or paste the schedule. Claude reads it, you review it, and every lecture, exam and due date lands on a dedicated **Classes** calendar.
- **Midterms where they actually happen.** An exam with a date but no time is placed in that day's class slot, and the class it replaces is removed.
- **Study blocks that fit your week.** For each exam or project, the app finds free hours in the 3 days before it and books 1-hour prep sessions around your existing events.
- **One color per course.** Each course gets its own Google Calendar color, and every view can be filtered by course.
- **Workload radar.** See what's due in the next 7 days at a glance, and spot heavy weeks (3+ exams or projects) before they arrive.
- **Month and week calendar.** Classes, deadlines and study blocks in one view, with a day panel for details and one-click study planning.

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
2. **APIs & Services → Library**: enable the **Google Calendar API**.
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
- Homework deadlines don't block your free time. Classes, exams and study blocks do.

| Path | Role |
| --- | --- |
| `src/lib/syllabus/extract.ts` | Claude call (PDF or text to structured syllabus) |
| `src/lib/syllabus/classTime.ts` | Puts date-only midterms in the class slot |
| `src/lib/syllabus/toEvents.ts` | Reviewed syllabus to Google Calendar events |
| `src/lib/study/slots.ts` | Free-slot finder for study blocks |
| `src/lib/study/generate.ts` | Free/busy query, slot finding and booking study blocks |
| `src/lib/workload.ts` | Workload radar |
| `src/lib/calendarGrid.ts` | Month and week calendar layout |
| `src/lib/google/*` | Google sign-in and Calendar API helpers |
| `src/app/api/*` | API routes used by the app |
