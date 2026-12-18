# TutorSpace 2.0

An online tutoring platform for Bangladesh. A tutor creates a class and sets how
many seats it has; a student books a seat, pays in taka through SSLCommerz (card,
bKash, Nagad, Rocket), and joins the live class, with video and a shared
whiteboard on one screen. Notes, homework and practice quizzes stay with the
course afterwards.

This is version 2 of an MEng thesis project at Brac University, rebuilt as one
Next.js app. The main idea: **one record per class, one access check**. Every
class is one record that its bookings, payments, video room, whiteboard and notes
belong to, and one server function decides who may enter the live class.

- Live site: https://tutor-space-gules.vercel.app
- Plan, rules and milestones: [`docs/PLAN.md`](docs/PLAN.md)
- Plain-language briefings, one per milestone: [`docs/briefings/`](docs/briefings/)

## Stack

Next.js 16 (App Router, server actions), TypeScript, Tailwind CSS + shadcn/ui,
Prisma + PostgreSQL (Neon), Better Auth (email + Google), Zod, SSLCommerz
(sandbox), Daily.co (video), tldraw (whiteboard), Cloudinary (files), Anthropic
SDK (AI study tools), Nodemailer, cron-job.org, Vitest, Playwright, GitHub
Actions, Vercel.

## Run it locally

```bash
npm install
cp .env.example .env      # then fill in the values (see below)
npm run db:migrate        # create the tables
npm run seed:admin        # make the first admin account
npm run dev               # http://localhost:3000
```

## Settings (`.env`)

Every setting is described in [`.env.example`](.env.example). Secrets stay in
server variables only; the only `NEXT_PUBLIC_` values are public by design.

| Setting | Needed for | Without it |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | everything | the app doesn't start |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | sign-in | the app doesn't start |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" | only email sign-in works |
| `SMTP_*`, `EMAIL_FROM` | emails (reset, reminders, refunds) | emails are skipped and logged; the bell notifications still work |
| `SSLCOMMERZ_*` | payments and refunds | the payment page can't be opened; no seat is confirmed |
| `CRON_SECRET` | reminders, refund follow-up | the timer address refuses every call |
| `DAILY_API_KEY` | live class video | the live page says video isn't set up |
| `WHITEBOARD_SECRET`, `NEXT_PUBLIC_TLDRAW_LICENSE_KEY` | live class whiteboard | no board |
| `NEXT_PUBLIC_CLOUDINARY_*` | PDF notes, homework files, saved boards | uploads are off |
| `ANTHROPIC_API_KEY` | AI study tools (PDF summaries and practice quizzes) | the PDF page says the AI tools aren't set up; everything else works |

### The AI study tools need a paid API key

The summaries and quizzes call Claude through Anthropic's API, which is billed by
use. **The key is not set on the live site** (a decision to avoid the cost), so
there the PDF page says "The AI study tools aren't set up on this server yet."
The feature is built and tested (unit tests with Claude's answers stood in, a
real-database test of the hourly limit, and a browser check with quizzes written
into the database).

To switch it on: create a key at platform.claude.com (API keys), buy a little
credit and set a spending limit, then put it in `.env` and in Vercel's
environment variables as `ANTHROPIC_API_KEY` and redeploy. Model: Claude Sonnet
5.5 (`AI_MODEL` in `src/server/ai/client.ts`). Estimated cost: about 5–30 US
cents per summary or quiz, depending on the PDF's length; a summary is made once
per PDF and quizzes are limited to 10 per person per hour.

## Checks

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # rule tests (Vitest), including race tests on a real test database
npm run build       # production build
npm run test:e2e    # browser test (Playwright) with a fake SSLCommerz; run `npm run build` first
```

GitHub Actions runs all of them on every push, against a separate Neon test
database. The browser test needs `TEST_DATABASE_URL`.

## Known limits

- Payments run in the SSLCommerz **sandbox**; no real money moves. Going live
  needs a live store, and SSLCommerz's refund API only accepts calls from a
  registered fixed IP address.
- The whiteboard room id is handed out only after the access check, but tldraw's
  sync service accepts anyone who has it. Our own sync server with a signed pass
  is future work.
- Tutors are not paid out; the Earnings page shows what students paid.
- The AI study tools are off on the live site until an Anthropic API key is set
  (see above).
