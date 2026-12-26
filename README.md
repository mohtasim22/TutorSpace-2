# TutorSpace

An online tutoring platform for Bangladesh. A tutor creates a class and sets how
many seats it has; a student books a seat, pays in taka through SSLCommerz (card,
bKash, Nagad, Rocket), and joins the live class, with video and a shared
whiteboard on one screen. Notes, homework and practice quizzes stay with the
course afterwards.

This is an MEng thesis project at Brac University, built as one Next.js app. The
main idea: **one record per class, one access check**. Every
class is one record that its bookings, payments, video room, whiteboard and notes
belong to, and one server function decides who may enter the live class.

- Live site: https://tutor-space-gules.vercel.app
- Plan, rules and milestones: [`docs/PLAN.md`](docs/PLAN.md)
- Plain-language briefings, one per milestone: [`docs/briefings/`](docs/briefings/)

## Stack

Next.js 16 (App Router, server actions), TypeScript, Tailwind CSS + shadcn/ui,
Prisma + PostgreSQL (Neon), Better Auth (email + Google), Zod, SSLCommerz
(sandbox), Daily.co (video), tldraw (whiteboard), Cloudinary (files), Anthropic
SDK or Google Gen AI SDK (AI study tools), Nodemailer, cron-job.org, Vitest, Playwright, GitHub
Actions, Vercel.

## Run it locally

```bash
npm install
cp .env.example .env      # then fill in the values (see below)
npm run db:migrate        # create the tables
npm run seed:admin        # make the first admin account
npm run seed:demo         # example tutors, courses and classes (add -- --remove to take them away)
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
| `ANTHROPIC_API_KEY` | AI study tools with Claude (the default) | the PDF page says the AI tools aren't set up; everything else works |
| `AI_PROVIDER=gemini`, `GEMINI_API_KEY` | AI study tools with Google's Gemini instead (free tier) | as above |

### The AI study tools: Claude, or Gemini for free

The summaries and quizzes go through one function, `askAi` in
`src/server/ai/client.ts`, which calls one of two models:

- **Claude** (the default, the one the design is built around): Claude Sonnet 5.5
  through Anthropic's API, billed by use. Create a key at platform.claude.com
  (API keys), buy a little credit, set a spending limit, and set
  `ANTHROPIC_API_KEY`. Estimated cost: about 5–30 US cents per summary or quiz,
  depending on the PDF's length.
- **Gemini** (free, for testing): set `AI_PROVIDER=gemini` and `GEMINI_API_KEY`
  (a free key from Google AI Studio, aistudio.google.com → Get API key). The
  app tries three of Google's fast models in turn, because the free service is
  often busy; `GEMINI_MODEL` may name one to try first. On the free tier Google
  may use what is sent to improve its products, so use test PDFs only, and the
  free daily limits are small.

Whichever model answers, the rules around it are the same: the access check, the
hourly limit (10 quizzes per person), the PDF checks (our Cloudinary, a real PDF,
at most 10 MB), and the answer is checked against a Zod schema before it is used.
A summary is made once per PDF and shared by the course.

With neither key set the PDF page says "The AI study tools aren't set up on this
server yet." and everything else works. The feature is tested with unit tests
(both models' answers stood in), a real-database test of the hourly limit, and a
browser check with quizzes written into the database. Change the key in `.env`
and in Vercel's environment variables, then redeploy.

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
- The AI study tools are off on the live site until an AI key is set (see
  above). Gemini's free tier is for testing only: small limits, and Google may
  use the PDFs sent to it.
