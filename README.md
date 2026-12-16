# Semester Planner

A Next.js app that turns college coursework into a well-organized Google Calendar.

- **Syllabus to calendar.** Upload a syllabus PDF or paste the schedule. Claude extracts weekly lectures, recitations and labs, exams, homework and other deadlines, and no-class dates. You review and edit everything, then it is bulk-created on a dedicated **Classes** sub-calendar. Weekly classes become recurring events that skip holidays.
- **Midterms in class.** An exam that has a date but no time, on a day the course meets, is placed in that class's time slot and flagged for review. That day's class occurrence is dropped so the calendar shows the exam instead of both. Finals are left alone, since they follow the registrar's schedule.
- **Smart study blocks.** When an exam or project is added, the app checks your calendars with the free/busy API and books 1-hour prep blocks in free gaps on each of the 3 days before it. It falls back to the deadline day if a day is full. Blocks for several exams never collide.
- **Course colors and filters.** Each course gets a distinct Google Calendar event color (`colorId`) that you can change from the dashboard. The dashboard filters by course.
- **Workload radar / Panic Mode.** Shows how much is due in the next 7 days (calm, busy or panic), a per-day chart, and a semester strip that flags heavy weeks (3+ exams/projects; adjustable).

## Setup

You need Node 20+ (tested on Node 24).

```bash
npm install
cp .env.example .env.local   # then fill it in (below)
npm run dev                  # http://localhost:3000
```

### 1. Google OAuth client (one time, about 10 minutes)

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. **APIs & Services → Library**: enable the **Google Calendar API**.
3. **APIs & Services → OAuth consent screen**: choose *External*, fill in the app name and your email, and under **Test users** add the Google account you will sign in with.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**: choose *Web application* and add the authorized redirect URI `http://localhost:3000/api/auth/callback`.
5. Put the client ID and secret in `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and set `SESSION_SECRET` to a random string of 32+ characters:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

When you click **Connect Google Calendar**, Google warns that the app is unverified. That is expected for your own app in Testing mode: choose *Continue*. Keep the calendar permission ticked.

> Google expires refresh tokens for apps in **Testing** status after 7 days, so you will be asked to reconnect about once a week. Publishing the OAuth app removes that limit.

### 2. Claude (syllabus parsing)

Either sign in with the Anthropic CLI (`ant auth login`, a browser sign-in to the Claude Console with no key to copy), or set `ANTHROPIC_API_KEY` in `.env.local`. Restart `npm run dev` afterwards. Reading a syllabus costs a few cents. If no credentials are set, use **Enter it by hand instead** on the import page; everything else works without Claude.

Syllabi are read by `claude-opus-5-5` with structured outputs, so the response always matches the app's schema. Server-side refusal fallback is enabled (`fallbacks: "default"`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Unit tests (Vitest): study-slot finder, workload radar, event builder, class-time logic, colors |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | Production build |

## How it works

There is no database. Google Calendar is the store.

- Every event the app creates carries private extended properties: `acad=1`, `course`, `kind` (lecture/recitation/lab/exam/project/homework/quiz/other/study), a dedupe `key`, and `studyFor` on study blocks. Re-importing the same syllabus skips what's already there.
- The session (Google tokens, the Classes calendar id, your time zone and study preferences) lives in an encrypted, HTTP-only cookie (`iron-session`).
- Times use your Google Calendar time zone. Recurring classes are sent as local wall-clock times with `RRULE`/`EXDATE`, so they stay correct across daylight-saving changes.
- Homework deadlines are *transparent* (they don't block free/busy); classes, exams and study blocks are *busy*.

| Path | Role |
| --- | --- |
| `src/lib/syllabus/extract.ts` | Claude call (PDF or text → structured syllabus) |
| `src/lib/syllabus/classTime.ts` | Puts date-only midterms in the class slot, and finds the classes an exam replaces |
| `src/lib/syllabus/toEvents.ts` | Reviewed syllabus → Google Calendar events (RRULE, EXDATE, reminders, colors) |
| `src/lib/study/slots.ts` | Pure free-slot finder for study blocks |
| `src/lib/study/generate.ts` | Free/busy query, then slot finding, then inserting the study blocks |
| `src/lib/workload.ts` | Workload radar / Panic Mode computation (runs in the browser) |
| `src/lib/google/*` | OAuth and Calendar API helpers (retry with backoff on rate limits) |
| `src/app/api/*` | Route handlers used by the UI |

`fixtures/sample-syllabus.txt` is a realistic syllabus to try the import with (paste it on the Import page).

## Deploying to Vercel

1. Import this repository in Vercel, or run `vercel deploy --prod` from this folder.
2. Set these environment variables on the Vercel project:
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: the same values as `.env.local`.
   - `SESSION_SECRET`: a new random value of 32 or more characters.
   - `ANTHROPIC_API_KEY`: a key from the Claude Console. The `ant auth login` sign-in only works on your own machine.
   - `APP_URL` is optional. On Vercel it defaults to the project's production domain.
3. In Google Cloud, open the OAuth client and add `https://<your-domain>/api/auth/callback` as an authorized redirect URI.

Deployed builds accept syllabus PDFs up to 4 MB, because Vercel rejects larger requests. For a bigger file, paste the schedule text instead.
