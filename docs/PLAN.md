# TutorSpace 2.0 — working plan

Online tutoring platform for Bangladesh, rebuilt as **one Next.js app** for the
MEng thesis defence (Brac University). Version 1 (Express API + Next.js client)
is finished, approved and still live; this repo is version 2.

Work through the milestones in order. There are no fixed dates. Each milestone
must leave the app working and deployed. The design rules are in
[`DESIGN.md`](DESIGN.md); an index of all docs and links is in
[`README.md`](README.md).

**Contents:** 1 Status · 2 Goal and main idea · 3 Product rules · 4 How it is
built · 5 Data model compared with v1 · 6 Milestones · 7 How we work ·
8 Copying code from Claude chat

---

## 1. Status

- **Done:** M1 · Foundation (gate passed 2026-12-04): login with email and
  Google, password reset, rate limits, the admin seed script, the student,
  tutor and admin areas guarded on the server by `requireRole()`, 9 rule tests
  run by GitHub Actions CI on every push (Neon `test` branch), and the
  SSLCommerz sandbox store. Briefing: [M1-foundation](briefings/M1-foundation.md).
- **Done:** M2 · Tutors & classes (gate passed 2026-12-05): tutor profiles
  approved by an admin (with an email), courses (archived, never deleted),
  classes with a room limit and a price, typed in Dhaka time and locked from
  their start, and a public Find a tutor with tutor pages. 61 rule tests. The
  live gate found and fixed one bug (the lock message for a stale edit form).
  Briefing: [M2-tutors-and-classes](briefings/M2-tutors-and-classes.md).
- **Done:** M3a · Booking & payment (gate passed 2026-12-08): book a seat
  under the class lock with a 15-minute hold, pay on the SSLCommerz sandbox,
  confirmed only by the Validation API from either the IPN or the browser's
  return, My classes for students and "who booked" for tutors. 136 rule tests,
  including three real-database race tests. The live gate proved the IPN reaches
  the live site, and a payment SSLCommerz flagged as risky was held back, not
  confirmed. Briefing: [M3a-booking-and-payment](briefings/M3a-booking-and-payment.md).
- **Done:** M3b · Cancel, refunds & late payments (gate passed 2026-12-23):
  cancel with the refund shown first, refunds asked at SSLCommerz before the
  database changes, late payments, the cron (401 without the secret, 200 from
  cron-job.org) and the admin's Payments to check. The live gate waited for the
  SSLCommerz sandbox (down 2026-12-11 to 2026-12-23), then passed: full refunds
  for a student and a tutor cancel, no refund within 24 hours, seats freed. The gate
  also showed a gap, fixed the same day: a tutor could change the time of a paid class
  without the students being told or refunded (rules under Refunds below).
  Briefing: [M3b-refunds](briefings/M3b-refunds.md).
- **Done:** M4 · Live class (gate passed 2026-12-23): one access check for the
  private Daily video room and the tldraw board, both on one screen, and the board
  saved to the course notes. On the live site a paid student joined with the tutor;
  an unpaid seat and an outsider were refused; the class closed 15 minutes after its
  end. Briefing: [M4-live-class](briefings/M4-live-class.md).
- **Done:** M5 · Coursework (gate passed 2026-12-23): the course space (PDF notes,
  homework, announcements), notifications and reviews; 290 tests at the time,
  including a real-database race test for ratings. Checked on the live site with
  the same paid student, from the first PDF to the review after the class.
  Briefing: [M5-coursework](briefings/M5-coursework.md).
- **Built, switched off on the live site:** M6 · AI study tools (plan approved
  2026-12-12): a summary and practice quizzes from a PDF with Claude Sonnet 5.5,
  a tutor-checked class quiz, "Report a problem", and the hourly limit; 349 tests,
  30 of 30 planted mistakes caught, a local browser check (27/27), deployed. The
  AI needs a paid `ANTHROPIC_API_KEY`; decided 2026-12-18 not to buy one, so the
  key is not set and the PDF page says the AI tools aren't set up. Google's
  Gemini (free tier) added the same day as a second option (`AI_PROVIDER=gemini`,
  `GEMINI_API_KEY`). It made a real summary and quiz in the local app on 2026-12-23;
  the M6 live gate runs once the key is on Vercel.
  Briefing: [M6-ai-study-tools](briefings/M6-ai-study-tools.md).
- **Done:** M7 · Reminders, admin, phone (gate passed 2026-12-13): class and
  homework reminders from the cron (each claimed once), bookings completed and
  old holds tidied; admin pages for users (suspend), courses (archive), a class's
  bookings (cancel with refund), reviews (hide) and a Services panel; a Menu
  button for phones; a Playwright browser test with a fake SSLCommerz in CI.
  381 tests, 28 of 28 planted mistakes caught; the browser test passes in CI and
  every page fits 390 px; the live admin pages checked on a phone screen (23/23).
  Briefing: [M7-reminders-admin-phone](briefings/M7-reminders-admin-phone.md).
- **Done:** Site pages (2026-12-14, between M7 and M8): the Chalkboard home page,
  a Classes list, About, a footer, 404 and error pages; home dashboards for
  students and tutors, weekly schedules, My courses, tutor earnings and reviews,
  and an admin bookings list. No database change; 410 tests; the browser test
  covers the new pages. Briefing: [site-pages](briefings/site-pages.md).
- **Progress:** tick steps in [§6](#6-milestones) here and on the
  [TutorSpace Walkthrough](https://claude.ai/artifact/BjkWpW1EjkBRHQiawbf2pj)
  page, which shows the progress bar. Both are updated after each review.

## 2. Goal and main idea

Rebuild TutorSpace as one Next.js app with the **Chalkboard** design, and keep
the thesis contribution:

**One record per class, one access check.** Each class (a `ClassSlot`) is one
record. Its video room, whiteboard, bookings, payments and saved notes are all
linked to it. **One server function decides who may enter a live class**, and
both the video call and the whiteboard use it, so they always agree. Rules are
checked **on the server**, never only in the UI.

## 3. Product rules

### Booking

- The tutor creates a class and sets a **room limit** (`capacity`, 1 or more
  seats). There is no session type, no one-to-one label and no meeting link. A
  one-to-one class is simply a room of one.
- The student **books a seat → pays → is confirmed**. There is no tutor approval.
- Booking **holds the seat for 15 minutes** (`hold_expires_at`) while the
  student pays. An unpaid hold expires and the seat goes back.
- States: `HELD → CONFIRMED (paid) → COMPLETED`, or `CANCELLED` / `EXPIRED`.
  Seats taken = held (not expired) + confirmed bookings.
- When seats taken = room limit, the class shows **Full** and cannot be booked.
- The seat check and the booking insert run in **one transaction that locks the
  class row** (`SELECT ... FOR UPDATE`), so two people can never take the last
  seat at the same moment.
- **A class locks when it starts:** it cannot be edited or deleted after its
  start time. A class can never be created in, or moved into, the past. A class with active bookings
  cannot be deleted (cancel them first). A class with any payment history is
  never deleted.

### Refunds

| Who cancels | When | Refund |
|---|---|---|
| Student | 24 hours or more before start | Full |
| Student | Less than 24 hours before start | None |
| Student, after the tutor changed the class's time or length | Any time before the start | Full |
| Tutor or admin | Any time | Full |

The student sees "refund" or "no refund" **before** confirming. The seat frees
itself.

**Changed time (2026-12-23):** each booking keeps the class time the student agreed
to, like the price. When a tutor changes the time or length, students with a seat are
told (bell and email). A class with seats taken can't be moved earlier to a time less
than 24 hours away, so there is always time to cancel.

### Payments (SSLCommerz, BDT, sandbox)

1. **Start:** the server creates a payment session with a unique `tran_id` (max
   30 characters, stored on the booking), the price in BDT (at least **৳10**) and
   our `success_url` / `fail_url` / `cancel_url` / `ipn_url`, then sends the
   student to the gateway page.
2. **Customer details:** name and email come from the account; the phone is
   asked once at the first booking and saved. Address fields get fixed values
   (country "Bangladesh"); `product_profile` is `non-physical-goods`.
3. **Confirm:** a booking is confirmed **only** after our server calls the
   **Validation API** with the `val_id` and gets `VALID` / `VALIDATED`, with
   `tran_id`, amount and currency (BDT) all matching. Nothing else in the posted
   body is trusted.
4. The **IPN** (server-to-server message) and the browser's return both call the
   **same confirm function**. It is idempotent, so whichever arrives second
   changes nothing. It only moves HELD → CONFIRMED and never touches a cancelled
   or refunded booking.
5. **Late payments:** if a payment arrives after the hold ran out, the booking is
   confirmed when a seat is still free; otherwise the student gets an automatic
   full refund and a notification.
6. **Refunds:** refund at SSLCommerz **first**, then update the database. Each
   paid payment gets one fixed `refund_trans_id`, saved before the call; a retry that
   finds a saved `refund_ref_id` checks the status instead of refunding again.
   SSLCommerz accepts a reused `refund_trans_id` (sandbox, 2026-12-08), so a
   refund with an unclear result goes to an admin and is never resent by itself.
   The booking shows "Refund processing" until the reminders cron sees
   `refunded`.
7. **Going live** (not needed for the thesis): the refund API only accepts a
   registered fixed IP, which Vercel functions do not have by default. The
   report names this as a limit.

### Entering a live class (the one access check)

| Who | Allowed when | Time window |
|---|---|---|
| Tutor | Owns this class | 15 min before start to 15 min after end |
| Student | Has a CONFIRMED (paid) booking for this class | 15 min before start to 15 min after end |
| Admin | Always | No limit |

The account must be active. Every refusal returns a clear message the UI shows
as-is.

- **Video (Daily.co):** private rooms. After the check, the server creates a
  personal token that expires 15 minutes after the class ends (`is_owner` for
  the tutor, `eject_at_room_exp`).
- **Whiteboard (tldraw):** the room id is `HMAC-SHA256(secret, "whiteboard:" +
  classId)`, first 32 hex characters, prefix `ts-wb-`, returned only after the
  check. The licence key is passed as the `licenseKey` prop.

### AI study tools (Claude)

- PDF materials only, max 10 MB. The server downloads the PDF itself.
- **Summary:** overview, key points, key terms. Made once per material and shared
  by the course. Only the course's tutor can regenerate (5-minute cooldown).
- **Practice quiz:** up to 8 questions, each with 4 options, the answer and an
  explanation. A student's quiz is private and labelled "AI-generated, not
  reviewed by your tutor". A tutor can publish a reviewed quiz. "Report a
  problem" notifies the tutor. Never graded.
- Access: the course's tutor, or a student with a CONFIRMED booking in that
  course. Check order: **access → AI configured → rate limit → work**, so an
  outsider learns nothing.
- Rate limit: 10 quizzes per user per hour, counted in the database.

## 4. How it is built

| Part | Choice |
|---|---|
| App | Next.js 16 (App Router, server components, server actions), TypeScript strict |
| Look | Tailwind CSS v4 + shadcn/ui, themed with the Chalkboard tokens |
| Database | PostgreSQL on Neon (Singapore) through Prisma 7 |
| Login | Better Auth 1.7 (email + Google), roles STUDENT / TUTOR / ADMIN |
| Input checks | Zod on every form, action and outside API answer |
| Payments | SSLCommerz sandbox, BDT, plain `fetch` + Zod (no SDK) |
| Live class | Daily.co (video), tldraw (whiteboard) |
| Files and AI | Cloudinary (uploads from the browser), Anthropic SDK (server only); Google Gen AI SDK for the free Gemini option (added 2026-12-18) |
| Email and timers | Nodemailer (SMTP), cron-job.org (reminders) |
| Tests | Vitest (rules), Playwright (browser), GitHub Actions on every push |
| Hosting | Vercel, functions in Singapore (`sin1`) |

**Folders**

```
src/
  app/          pages: public, (student), (tutor), (admin)
    api/        ONLY: auth/[...all], payments/ipn, payments/return, cron/reminders
  server/       all rules and database work, one folder per feature
  components/   UI built on the design tokens
  lib/          db client, auth, helpers
tests/          rule tests (Vitest) + browser tests (Playwright)
```

Pages and server actions call `src/server` directly. Files in `src/server` start
with `import "server-only"`.

**Private pages (student, tutor, admin)**

- A bracketed folder such as `(tutor)` only shares a layout; it adds nothing to
  the address. Each role's pages sit in a plain folder inside it, for example
  `(tutor)/tutor/courses/page.tsx` → `/tutor/courses`.
- Every private `page.tsx` gets a `loading.tsx` beside it (one line:
  `export { PageLoading as default } from "@/components/shell/page-loading";`).
  Moving between pages does not redraw the layout, so the layout's `<Suspense>`
  does not cover the page; without `loading.tsx` the old page freezes while the
  server checks the session, and Next.js warns ("uncached data during
  prerendering or a navigation").
- Every page still calls `requireRole()` itself; the layout's check is not
  enough on its own.

**Environments**

| Where | Database (Neon branch) |
|---|---|
| Live site (Vercel Production) | `main` |
| Laptop and Vercel previews | `dev` |
| CI (GitHub Actions) | `test` |

Every Vercel build runs the migrations first (`vercel-build`:
`prisma migrate deploy && next build`).

**Setup compared with v1**

| Item | v2 |
|---|---|
| Folder | `E:\LEVEL-2\tutorspace-2` (v1 stays at `E:\LEVEL-2\TutorSpace`, live and unchanged) |
| GitHub | `mohtasim22/TutorSpace-2` |
| Database | new Neon database (Singapore) |
| Hosting | one Vercel project: https://tutor-space-gules.vercel.app |
| Payments | SSLCommerz sandbox store (new; replaces v1's Stripe), BDT |
| Services | same accounts: Daily, tldraw (licence key), Cloudinary, Anthropic, cron-job.org (new job), Google login (new redirect URL) |

## 5. Data model compared with v1

- **ClassSlot:** keeps `capacity` (the room limit). Removed: `session_type`,
  `meeting_link`.
- **Booking:** adds `hold_expires_at`. States `HELD → CONFIRMED → COMPLETED`, or
  `CANCELLED` / `EXPIRED`. Keeps cancelled time and price. Payment fields are
  SSLCommerz ones: `tran_id`, `val_id`, `bank_tran_id`, `refund_trans_id`,
  `refund_ref_id` and a refund status (processing / refunded).
- **Carried over:** users, tutor profiles, courses, materials (with stored AI
  summary), homework and submissions, announcements, notifications, reviews (one
  per booking), practice quizzes (student's private or tutor's published).
- **New:** quiz problem reports (a student reports a wrong question → the tutor
  sees it).

**v1 weak points fixed in v2**

| v1 | v2 |
|---|---|
| Two students could take the last seat at the same moment | Seat check + booking in one locked transaction |
| A late payment message could undo a refund | Confirm only moves HELD → CONFIRMED, and only after the Validation API says the payment is valid |
| Backend deployed as a committed bundle | Gone: one Next.js app built by Vercel |
| No automated tests | A test for every rule, run on every push |
| Whiteboard protected only by a secret room name | Room id handed out only after the access check; own sync server with real login in M8 |
| Unchecked AI quiz questions | "Report a problem" notifies the tutor |

## 6. Milestones

A milestone is **done** only when: tests pass, `typecheck` and `build` are
clean, it is deployed, and the plain-words defence briefing is written.

### M1 — Foundation

Repo, database, Chalkboard theme, shared UI parts, login with email and Google,
role-based page shells, CI checks.

**Stages 1–3: setup**
- [x] Stage 1: Next.js 16, TypeScript, Tailwind, shadcn/ui
- [x] Stage 2: Prisma 7 + Neon database in Singapore (`main` and `dev` branches)
- [x] Stage 3: Chalkboard theme, fonts and shared UI parts
- [x] Push to GitHub and connect Vercel (region `sin1`)

**Stage 4: login**
- [x] 4a: email sign-up and sign-in with student or tutor role, first migration
- [x] 4a: reviewed, Vercel secrets set, live sign-up works
- [x] 4b: Continue with Google (role chosen on the sign-up page)
- [x] 4c: email sending (Nodemailer) and password reset, login rate limits (no email verification at sign-up)
- [x] 4d: admin account made by a seed script (`npm run seed:admin`)

**Stages 5–6: shells and checks**
- [x] Stage 5: student, tutor and admin page shells with a server-side `requireRole()`
- [x] Stage 6: Vitest + GitHub Actions CI on a Neon `test` branch
- [x] Register the SSLCommerz sandbox store (`npm run check:sslcommerz`)
- [x] M1 gate passed and defence briefing written ([briefing](briefings/M1-foundation.md))

**Done when:** you can sign in as each role on the live site and see an empty
dashboard.

### M2 — Tutors & classes

- [x] 2a: tables for tutor profiles, courses and classes; Dhaka time helpers + tests
- [x] 2b: tutor profile (subjects, headline, bio) with approval status
- [x] 2c: admin approves or rejects new tutors, with an email
- [x] 2d: courses (create, edit, archive)
- [x] 2e: classes with a room limit, the lock rules and rule tests
- [x] 2f: find a tutor (filters) and the public tutor page with upcoming classes
- [x] M2 gate passed and defence briefing written ([briefing](briefings/M2-tutors-and-classes.md))

**Decisions (approved 2026-12-04)**

| Topic | Decision |
|---|---|
| Tables | `TutorProfile` (status PENDING / APPROVED / REJECTED, review note), `Course` (ACTIVE / ARCHIVED), `ClassSlot` (`startsAt`, `endsAt` in UTC, `capacity`, `priceBdt`) |
| Dropped from v1 | `hourly_rate` (the price is on each class), `date` (`startsAt` holds it), `session_type`, `meeting_link` |
| Approval | Only APPROVED tutors create classes or appear in search |
| Subjects | A fixed list in code, so filters are reliable |
| Limits | Class length 15 min to 4 h; room limit 1 to 50; price ৳10 to ৳50,000, whole taka |
| Times | Typed in Dhaka time, stored in UTC (Dhaka is a fixed +6:00), shown as "Fri 13 · 6:00 pm" |
| Ownership | Tutor id from the session, never the form; a class only on the tutor's own course |
| Lock | No edit or delete after the start; never moved into the past |
| Waits for M3a | "Capacity not below seats taken" and "no delete with bookings or payment history" need the Booking table |
| Not now | Profile photo (initials are shown); maybe M7 |

**Done when:** a tutor creates a 5-seat class; a student finds it on the tutor's
profile; editing a started class is refused by the server.

### M3a — Booking & payment

- [x] Step 0: live site on Neon `main`, laptop and previews on `dev` (they had shared `dev`)
- [x] 3a: `Booking` and `Payment` tables, phone on the user; room limit not below seats taken, no delete with bookings
- [x] 3b: public class page with seats left / Full; book a seat (15-minute hold in one locked transaction); phone asked once; seat-race test
- [x] 3c: SSLCommerz client (`fetch` + Zod, `src/server/payments/sslcommerz.ts`) and start the payment
- [x] 3d: one confirm function for the IPN and return routes (Validation API)
- [x] 3e: booking lists for students and tutors; hold expiry shown
- [x] M3a gate passed and defence briefing written

**Decisions (approved 2026-12-06)**

| Topic | Decision |
|---|---|
| Tables | `Booking` (class, student, status HELD / CONFIRMED / COMPLETED / CANCELLED / EXPIRED, price copied at booking, `holdExpiresAt`, `confirmedAt`); `Payment`, one row per trip to the gateway (`tranId` unique, ≤ 30 characters, amount, status, `valId`, `bankTranId`); `phone` on the user (private) |
| Why a Payment table | A student whose payment fails tries again with a new `tran_id`; a late answer for the old one still finds its booking, so no paid booking is lost. It is also the "payment history" for the never-delete rule. The refund fields stay on the booking (M3b) |
| One seat each | The database refuses a second active booking (HELD or CONFIRMED) by the same student for the same class (partial unique index) |
| The hold | One transaction locks the class row (`SELECT … FOR UPDATE`), checks the class has not started, counts confirmed + unexpired holds, then creates a 15-minute hold. Students only, never in their own class |
| Hold expiry | Seat counting ignores a hold whose `holdExpiresAt` has passed, so no timer is needed. Rebooking tidies your own old holds to EXPIRED; the cron tidies the rest (M7) |
| Confirm | One `confirmPayment(valId)` for the IPN and the browser's return. Trusts only the Validation API: VALID / VALIDATED, known `tran_id`, amount = price, currency BDT. Moves HELD → CONFIRMED only, in a locked transaction; idempotent; never touches CANCELLED |
| Fail / cancel posts | Never change a booking; they only lead back to the booking page ("Payment not completed") |
| Late payment, room now full | Recorded as "paid, no seat"; refunded automatically (M3b) |
| `risk_level` 1 | Recorded, not confirmed; flagged for M3b |
| Callback address | `BETTER_AUTH_URL`. Locally the return route works without a tunnel (the browser comes back to localhost); the IPN is tested on the live site |
| Seat-race test | Runs against the Neon `test` branch (as CI does), never live; skipped when `TEST_DATABASE_URL` is not set |
| Secrets | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_BASE_URL` are server variables on Vercel, never `NEXT_PUBLIC_` |
| Not in M3a | Cancel and refunds, the automatic refund for "paid, no seat", the refund status cron (all M3b); `COMPLETED` (set after the class ends, M4/M7) |

**Done when:** on the live site a student books a seat, pays in the SSLCommerz
sandbox and the booking shows Confirmed (by the IPN and by the return); a full
room blocks booking; an unpaid hold expires and frees its seat; the rule tests
and the seat-race test pass.

### M3b — Cancel, refunds & late payments

Plan approved 2026-12-08. One stage, built and checked in the sandbox before it went in.

- [x] Cancel with refund preview (student: My classes and the class page; tutor: the class page)
- [x] Refund at SSLCommerz first, then the database (fixed `refund_trans_id`, saved before the call)
- [x] Refund status: processing, then refunded (checked by the cron)
- [x] Late payments: confirm if a seat is free, otherwise refund and notify
- [x] Sandbox check: is a reused `refund_trans_id` rejected? **No** (accepted again with a new `refund_ref_id`), so unclear refunds go to an admin
- [x] Rule tests: 24 h boundary, IPN on a cancelled booking, retries never refund twice
- [x] M3b gate passed and defence briefing written (2026-12-23)

**Decisions (approved 2026-12-08)**

| Topic | Decision |
|---|---|
| Where the refund lives | On the **Payment**, not the Booking: a student who pays twice (two tabs) has two paid payments on one booking, and each must be refundable. Fields: `refundTransId` (unique, ≤ 30), `refundRefId`, `refundStatus`, `refundNote`, `refundRequestedAt`, `refundedAt`. Booking gets `cancelledAt` and `cancelledBy` (the role) |
| Refund states | `REQUESTING` (id saved, SSLCommerz being asked) → `PROCESSING` (accepted, `refund_ref_id` saved) → `REFUNDED`; or `FAILED` (a clear no: nothing refunded, safe to ask again) or `NEEDS_REVIEW` (unclear: an admin checks, never resent by itself) |
| One refund function | `src/server/payments/refund.ts`: claim (lock the payment row, save the fixed id) → send → record. A retry with a `refund_ref_id` only asks for the status. Each caller names which payment statuses it may refund (a cancel: PAID; automatic: PAID_NO_SEAT; admin: RISKY) |
| Cancel | `cancelBooking` for student, tutor and admin; the role comes from the session. Under the class lock: checks, then claims the refund; SSLCommerz is asked; only then is the booking cancelled. A clear no leaves the booking as it was |
| Refund preview | Worked out on the server and shown before confirming; the form sends back what was shown and the server refuses if the 24-hour line was crossed since |
| Late payment | `confirmPayment` refunds a PAID_NO_SEAT payment straight away and emails the student; the cron retries if that failed |
| Cron | `GET /api/cron/reminders` with `Authorization: Bearer CRON_SECRET` (≥ 32 characters, compared in constant time). Flags refunds stuck in REQUESTING for 10 minutes, starts missing automatic refunds, checks PROCESSING refunds |
| Admin | "Payments to check": risky payments (accept or refund) and unclear or refused refunds ("It was refunded" after checking the SSLCommerz panel, or "Send the refund again") |
| Emails | To the student when money goes back without them asking (late payment, tutor or admin cancel) |
| Not in M3b | An admin page to find and cancel any booking (the server function allows it; the page comes with the M7 admin pages) |

**Done when:** cancelling 24 h or more before start refunds in full; the rule
tests pass.

### M4 — Live class

Plan approved 2026-12-11. One stage, built and checked locally before it went in.

- [x] The one access check (`src/server/access`)
- [x] Access-check tests for every role, booking state and time
- [x] Private Daily.co rooms with personal tokens
- [x] tldraw whiteboard with keyed room id and licence key
- [x] One-screen class page: video and whiteboard side by side
- [x] Save the board to the course notes
- [x] M4 gate passed and defence briefing written (2026-12-23)

**Decisions (approved 2026-12-11)**

| Topic | Decision |
|---|---|
| The check | `decideLiveAccess` (pure: facts in, decision out) in `src/server/access/rules.ts`; `liveClassAccess` reads the facts from the session and the database; `enterLiveClass` asks Daily and makes the board's room id only after a yes |
| Time window | One definition, `src/lib/live-window.ts`: open from 15 minutes before the start to 15 minutes after the end, both edges inside. The server uses it to decide, the pages to show Join |
| Admin | Any class, any time, as an owner; their video pass lasts at least 2 hours from now. A room's end time is only ever moved later |
| Video | One private room per class (`ts-class-<classId>`), created on the first join and updated after; a personal token with `exp`, `is_owner` and `eject_at_token_exp`; Daily's ready-made call screen through `@daily-co/daily-js`, the token passed directly (not in the address) |
| Whiteboard | `ts-wb-` + 32 hex of HMAC-SHA256(`WHITEBOARD_SECRET`, "whiteboard:" + classId): its own secret, not the login secret. tldraw 5.7 with `useSyncDemo` (M8 may replace it), dark theme, `licenseKey` passed explicitly |
| Saving the board | Tutor or admin only. The browser exports a PNG and uploads it to Cloudinary (unsigned preset); `saveBoard` runs the access check again and keeps only an image address on our own cloud |
| Materials | New `Material` table (`BOARD` now, `PDF` in M5), linked to the course (Restrict) and the class (SetNull, so a board outlives a class deleted before it started); a CHECK keeps file addresses https. `/courses/[id]/materials` for the course's tutor, admins and students with a paid booking in the course |
| Join buttons | "Join class" on My classes, the student home and the class page; "Start class" on the tutor's course page; shown only while the room is open |

**Done when:** a paid student joins; an outsider is refused for both video and
board; the saved board appears in materials.

### M5 — Coursework

Plan approved 2026-12-12. One stage, built and checked locally before it went in.

- [x] Course materials with Cloudinary upload
- [x] Homework: set, submit and grade
- [x] Announcements
- [x] In-app notifications
- [x] Reviews, one per booking, with rating recalculation
- [x] M5 gate passed and defence briefing written (2026-12-23)

**Decisions (approved 2026-12-12)**

| Topic | Decision |
|---|---|
| One course rule | `courseAccess` in `src/server/courses/access.ts` (it replaces M4's material check): the course's tutor, an admin, or a student with a CONFIRMED or COMPLETED booking in the course. Only the course's own approved tutor manages it (`manage`), and adds to it only while it is active (`courseManager`). M6's AI tools use the same rule |
| Course space | One page, `/courses/[id]`: announcements, notes and files, homework. It lives in a `(shared)` route group that shows each person their own area's header; `/courses/[id]/materials` (M4) now goes there |
| Files | The browser uploads to Cloudinary (`auto/upload`, unsigned preset). The server keeps an address only if it is on our cloud with the right ending, and a HEAD request to Cloudinary shows the real type and size (PDF, or a picture for homework; at most 10 MB). A blocked PDF (401) gets a message that names the Cloudinary setting |
| Homework | Title, instructions, a due time in the future (typed in Dhaka time), full mark 1 to 100 (default 10). Edit: a changed due time must be in the future, and the full mark can't drop below a grade given. Delete only with no work handed in (the database refuses too) |
| Handing in | One submission per student per homework (unique). A PDF or a picture, plus a note; replaceable until graded, then locked; after the due time it is still taken and shows "Late". The replace is an update "where not graded", so a grade that lands at the same moment wins |
| Grading | 0 to the full mark, with feedback; can be changed. The form carries the hand-in time it showed: if the student replaced the file since, the grade is refused, so a tutor never grades work they haven't seen. A CHECK keeps points and graded time together |
| Notifications | `Notification` table (message, a link that must be a path on this site, read time). Written in the same transaction as the news: students on new notes, homework, announcements and grades; the tutor on hand-ins and new reviews. A bell with the unread count in every header; `/notifications` |
| Reviews | One per booking (unique), 1 to 5 stars (CHECK), comment up to 1000; for the student's own paid booking once the class has ended; editable. `VISIBLE`/`HIDDEN` (an admin hides in M7). The tutor's `ratingAvg` and `reviewCount` are worked out again from the visible reviews in the same transaction, after locking the tutor's row (`FOR UPDATE`), so two reviews at once both count. Shown on Find a tutor and the tutor's page (first name only) |

**Done when:** a tutor uploads a PDF, sets and grades homework; the student sees
everything for courses they booked.

### M6 — AI study tools

Plan approved 2026-12-12. One stage, built and checked locally before it went in.

- [x] Server downloads and reads the PDF (max 10 MB)
- [x] Summary stored once per material (tutor regenerates, 5-minute cooldown)
- [x] Practice quiz with structured output (Zod)
- [x] Rate limit: 10 quizzes per user per hour, counted in the database
- [x] Interactive quiz player
- [x] Tutor publishes a reviewed quiz to the course
- [x] "Report a problem" notifies the tutor
- [x] Defence briefing written
- [x] Gemini (free tier) added as a second model behind `askAi` (2026-12-18)
- [x] First real summary and quiz with Gemini, in the local app (2026-12-23): fixed the model address (`v1beta`), and a busy model now falls through to the next
- [ ] M6 live gate with Gemini (no Anthropic key: cost, decided 2026-12-18; waits for the key on Vercel)

**Decisions (approved 2026-12-12)**

| Topic | Decision |
|---|---|
| Model | Claude Sonnet 5.5 (`claude-sonnet-5-5`): half the price of Opus 5.5, strong enough for summaries and quizzes. One constant, `AI_MODEL` in `src/server/ai/client.ts`. Effort `medium`; the refusal fallback (`fallbacks: "default"`) is on |
| Access | The M5 course rule (`courseAccess`): the course's tutor or a paid student may ask Claude; an admin may look but not spend the AI budget. A missing material or a whiteboard picture gets the same refusal as someone else's course |
| Order of checks | access → AI set up (`ANTHROPIC_API_KEY`) → limit (quizzes) or the "one at a time" claim (summary) → download the PDF → Claude |
| The PDF | Downloaded by the server from the saved address, checked again: on our Cloudinary account, no redirects, `application/pdf`, at most 10 MB by header and by bytes, starts with `%PDF-`. Sent as a base64 document with `cache_control`, so a second request on the same PDF costs less |
| Structured output | `messages.parse` with a Zod schema (`betaZodOutputFormat`). The schema Claude fills is simple; our own check then keeps only questions with exactly 4 different options, an answer 0–3 and an explanation, at most 8. A refusal or a cut-off answer becomes a clear message, never half an answer |
| Summary | Overview, 4–8 key points, up to 10 key terms, stored on the material (`summary`, `summaryAt`). Made the first time someone asks; a claim (`summaryStartedAt`, one conditional UPDATE) lets only one request make it; a failure frees it at once, a stuck one after 3 minutes. The tutor's "Make it again": 5 minutes after the last start. CHECKs: summary and its time together; PDFs only |
| Quiz | `PracticeQuiz`: `PRIVATE` (a student's own, "AI-generated, not reviewed by your tutor") or `COURSE` (the tutor's draft, edited, then shared: "Reviewed by your tutor"). Sharing notifies the paid students in the same transaction, once. CHECKs: 1–8 questions; only a `COURSE` quiz has a shared time. Played in the browser, never graded or saved |
| Limit | `AiUsage` rows (user, kind, time). Before a quiz, one transaction locks the user's row (`FOR UPDATE`), counts the last hour and writes the new row: 12 clicks at once give exactly 10 |
| Report a problem | `QuizReport` with a copy of the question, its options and the given answer (a student's quiz is private), one per student per question (unique), and a notification to the tutor in the same transaction. The tutor sees them on the PDF's page |
| Time limit | The PDF's page may run 300 seconds (`maxDuration`); the Claude client has one retry and a two-minute timeout |

**Done when:** a student generates a quiz and reads a summary from a PDF; an
outsider is refused before anything else is checked.

### M7 — Reminders, admin, phone

Plan approved 2026-12-13. One stage, built and checked locally before it went in.

- [x] Reminders route protected by a secret bearer token (called by cron-job.org)
- [x] Reminder emails: class in 30 minutes, homework due in 24 hours
- [x] Remaining admin pages: reviews, users, courses
- [x] Phone layouts for every page (390px)
- [x] Playwright end-to-end test in CI (SSLCommerz step stubbed)
- [x] M7 gate passed and defence briefing written (2026-12-13)

**Decisions (approved 2026-12-13)**

| Topic | Decision |
|---|---|
| Reminders | Class: paid, active students and the tutor, when it starts within 30 minutes (none if nobody paid). Homework: paid, active students in the course who haven't handed in, when due within 24 hours. Bell + email |
| Once only | `reminderSentAt` on `classSlot` and `homework`, claimed by one conditional update before anyone is told, notifications in the same transaction. Moving a class or a deadline clears it |
| Emails | Sent after the cron's answer (`after()`), five at a time, at most 50 per run (the rest stay unclaimed for the next run); a failure is logged, never resent |
| Bookings | `CONFIRMED → COMPLETED` 15 minutes after the class ends; `HELD → EXPIRED` once the hold is over (seat counting already ignored old holds) |
| Suspend | Admin only; not yourself, not another admin. Status and deleting every session in one transaction. `LISTED_TUTOR` (approved and active) hides a suspended tutor from search, tutor and class pages and the seat hold. Paid bookings are listed for the admin to cancel, not cancelled automatically |
| Admin cancel | From the class's page, before the start, through `cancelBooking` (always a full refund) |
| Reviews | Hide / show; the rating is worked out again under the tutor-row lock (as in M5) |
| Services | Yes / no for each outside service's settings, never a value |
| Phones | Header links behind a Menu button below `md`; the e2e test checks every page at 390 px |
| E2E test | Playwright on the built app and the Neon test branch, with a fake SSLCommerz on localhost:4010. The gateway rule allows a localhost page only when the configured gateway is that same localhost address |

**Done when:** every page works at 390px; the end-to-end test passes in CI.

### Site pages (between M7 and M8)

Plan approved 2026-12-14: bring back the pages version 1 had, in the Chalkboard design.

- [x] Public: home page from the D1 mockup, `/classes`, `/about`, footer, 404 and error pages
- [x] Student: home dashboard, `/student/schedule`, `/student/courses`
- [x] Tutor: home dashboard, `/tutor/schedule`, `/tutor/earnings`, `/tutor/reviews`
- [x] Admin: `/admin/bookings`
- [x] Tests, browser test, briefing ([site-pages](briefings/site-pages.md))

| Topic | Decision |
|---|---|
| Data | No schema change; every page reads stored rows with an explicit `select`, after the role check |
| Week | Saturday to Friday, Bangladesh days; `?week=YYYY-MM-DD`, anything else is this week |
| Earnings | Only PAID payments; no refund = earned (split held / to come); any refund state = refunded or on its way back; Bangladesh months |
| One yellow action | The next-class banner is the yellow action on a dashboard; header buttons are grey |
| Seats left | One shared rule (`seatTaking`): paid seats plus holds still running, as in the booking check |

### M8 — Own whiteboard server (optional) · skipped

**Skipped (decided 2026-12-14)** to keep the time for M9. The hosted sync with the
keyed room id stays; the report names the gap (the room id works for anyone who
has it) and the fix (our own sync server checking a signed pass) as future work.

- ~~Self-hosted tldraw sync server (for example on Cloudflare)~~
- ~~Signed pass from the app, checked before joining a room~~

### M9 — Report & defence

- [ ] Update report Chapters 3–6 (one app, room limit, seat hold, SSLCommerz, tests)
- [ ] Redraw the four diagrams
- [ ] v1-vs-v2 evidence: number of rule tests, seat-race result, page speed (collected from M1 onwards)
- [ ] State the limits: tutor payouts are future work; refunds need a fixed IP to go live
- [ ] Update the defence page
- [ ] Re-run Turnitin
- [ ] Hand report v2 to the supervisor

**Decisions (2026-12-18)**

| Topic | Decision |
|---|---|
| Report source | A local folder, kept out of this public repo until Turnitin is done |
| When | The rewrite waited for the SSLCommerz sandbox; it is back and the M3b, M4 and M5 gates passed on 2026-12-23, so it can start |
| User study | Yes, 5–10 people, anonymous, with the supervisor's OK on ethics |
| Turnitin and slides | Done by one week before the defence (24 January 2027) |
| AI tools | No Anthropic API key (cost). Gemini free tier added as a second model for the live check and the user study, test PDFs only |
| Submission date | December 2026 (to be confirmed) |

**Done when:** report v2 is ready for the supervisor.

## 7. How we work

- **Plan first:** start with a short plan and wait for **approve**.
- **Guide me:** the user does each step and says "done"; Claude reviews and says
  exactly what to fix.
- **End each piece of work** with tests passing, typecheck and build clean,
  deployed, and a plain-language defence briefing.
- **Design:** every screen follows Chalkboard ([`DESIGN.md`](DESIGN.md)).
  Where a mockup and a written rule disagree, **the rule wins**. Older mockups
  still show "group", "Waiting" and pay-after-booking; v2 has none of these.
- **Time:** store every time in UTC; show every time in Bangladesh time
  (Asia/Dhaka). The 24-hour refund rule, the class lock and the join window are
  all tested against this.
- **Git:** commit straight to `main`. `docs/` is committed; `CLAUDE.md` and
  `.env` never are.

**Security rules**

- Secrets only in server environment variables, never in a `NEXT_PUBLIC_` one.
  Public by design: Cloudinary cloud name and unsigned preset, tldraw licence
  key, app URL.
- Every database read uses an explicit `select`, so password hashes and private
  emails never leak.
- Sign-up allows only STUDENT or TUTOR; ADMIN is made by the seed script.
  Nobody changes their own role or status through the login API.
- Better Auth: the OAuth state cookie has its **own name**; no `oAuthProxy`
  plugin. (In v1 the shared name logged people out after Google sign-in.)
- The cron route checks a secret bearer token.
- The payment routes trust only the Validation API's answer, never the posted
  fields. The SSLCommerz store password is a server secret.

## 8. Copying code from Claude chat

Give the chat: the milestone section above, `CLAUDE.md`, and the files being
changed. Before committing, run `npm run typecheck`, `npm test` and
`npm run build`. If anything fails, paste the error back into the chat.
