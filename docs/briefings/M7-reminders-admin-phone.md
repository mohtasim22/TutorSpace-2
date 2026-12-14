# M7 · Reminders, admin and phones: defence briefing

What was built, how it works, and why, in plain words. Technical words are
explained the first time they appear.

**In one line:** the platform now reminds people before a class and before
homework is due, an admin can look after users, courses, bookings and reviews
from the site, every page fits a phone, and one automatic browser test walks
through the whole path (sign up → approve → book → pay → cancel → refund) on
every push.

## 1. Reminders (`src/server/reminders/reminders.ts`)

A **cron job** is a timer outside the app: cron-job.org calls our address
`/api/cron/reminders` every few minutes. Since M3b that call moves refunds along;
M7 adds four jobs to the same call:

| Job | Who is told | When |
|---|---|---|
| Class reminder | each paid student and the tutor (bell + email, with a link to the live class) | the class starts within 30 minutes |
| Homework reminder | each paid student in the course who **hasn't handed it in** | it is due within 24 hours |
| Booking finished | — (a paid booking becomes `COMPLETED`) | 15 minutes after the class ends, when the live room closes |
| Old holds tidied | — (an unpaid hold becomes `EXPIRED`) | its 15 minutes are over |

**The address is protected** by a secret: the call must carry
`Authorization: Bearer <CRON_SECRET>`. The secret is compared in constant time,
so the time the answer takes gives no hint. Without it the answer is 401.

**Each reminder goes out once, even if two runs overlap.** cron-job.org can call
again before the last call has finished (a slow run, a retry). So each class and
each homework has a `reminderSentAt` column, and a run must **claim** it first
with one conditional update: "set `reminderSentAt` = now, *only if it is still
empty and the time still fits*". The database lets exactly one run succeed; the
others see "0 rows changed" and skip it. Only the run that claimed it writes the
notifications, in the same transaction (a **transaction** is a group of database
changes that happen all together or not at all).

**Details that matter:**

- A suspended student or tutor isn't reminded. A class nobody paid for sends no
  reminder, not even to the tutor.
- If a tutor **moves** a class (or the deadline of homework), its `reminderSentAt`
  is cleared, so the reminder comes again at the new time.
- Emails are sent **after** the answer to cron-job.org (which waits at most 30
  seconds), five at a time; at most 50 per run, the rest wait for the next run
  (they are not claimed yet, so nothing is lost). A failed email is logged, never
  sent again: the bell notification is already saved, and a second email would be
  a duplicate.
- Tidying an old hold changes no seat count: seats were always counted by the
  hold's end time. A late payment can still confirm an `EXPIRED` booking if a seat
  is free (the M3b rule).

## 2. The admin pages (`src/server/admin/`, `src/app/(admin)/admin/`)

Every admin function checks **on the server** that the caller is an admin, as its
first step, so no page can show this data to anyone else by mistake.

| Page | What the admin can do |
|---|---|
| Home | A to-do list (tutors waiting for approval, payments to check), the number of accounts of each kind, and a **Services** panel |
| Users | Search by name or email, filter by role; open an account; **suspend** or reactivate it |
| Courses | Search, filter active / archived; open a course and see its classes and seats; **archive** or restore it |
| A class | Every booking with its payment and refund state; **cancel a booking** before the class starts (always a full refund, through the same `cancelBooking` as M3b) |
| Reviews | All reviews, hidden ones too; **hide** or show one |
| Tutors, Payments | As before (M2, M3a) |

**Suspending** an account (`setUserStatus`):

- Not your own account (an admin can't lock themselves out), and not another
  admin's (admins are made by the seed script, outside the app).
- In one transaction: the status changes and **every session is deleted**, so the
  person is signed out everywhere at once. Each page's guard then sends them to
  "Your account is suspended".
- A suspended tutor **drops out of Find a tutor and their classes can't be
  booked**. That is one shared rule, `LISTED_TUTOR` (approved profile *and*
  active account), used by search, the tutor page, the class page and the seat
  hold, so they can't disagree.
- Paid bookings are **not** cancelled automatically: the user's page lists the
  tutor's upcoming paid classes, with links, so the admin cancels them (with
  refunds) on purpose.

**Hiding a review** works out the tutor's average again in the same transaction,
after locking the tutor's row: the same lock as a student saving a review (M5), so
a hide and a new review at the same moment can't overwrite each other.

**The Services panel** shows, for each outside service (email, SSLCommerz, Daily,
whiteboard, Cloudinary, Claude, cron), only **yes or no**: whether its settings
are there. Never a value, never part of a secret. For example, it shows that the
AI tools wait only for `ANTHROPIC_API_KEY`.

## 3. Phones (390 px wide)

- The header has room for the logo and the bell only, so the links, the name and
  "Sign out" sit behind a **Menu** button (`src/components/shell/mobile-menu.tsx`).
  It tells screen readers whether it is open (`aria-expanded`) and closes itself
  when a link is followed. On a wide screen the header is unchanged.
- The pages were built mobile-first from M1 (one column that becomes two or three
  on wider screens). Long names and emails wrap instead of pushing the page wide.
- The browser test (below) opens **every page** at 390 × 844 as a visitor, a
  student, a tutor and an admin, and fails if any page is wider than the screen.
  It names the element that sticks out, so a failure is easy to fix.

## 4. The automatic browser test (`tests/e2e/`)

**Playwright** drives a real browser (Chromium) through the built app, like a
person would. The test runs on every push in GitHub Actions, after the build.

**The fake SSLCommerz** (`tests/e2e/fake-sslcommerz.mjs`): a small server that
answers the same four addresses our code calls (payment session, payment page,
Validation API, refund API) with answers shaped like the real ones. It shows a
one-button payment page; "Pay now" sends the IPN (server to server) **and** the
browser's return, exactly like SSLCommerz, so the test proves the second one
changes nothing. No money, no real gateway, and the test doesn't depend on the
sandbox being up (it has been down since 2026-12-11).

**What the test does** (`tests/e2e/booking.spec.ts`), on the Neon **test** branch:

1. A tutor signs up and sends a profile; an admin approves it; the tutor makes a
   course and a 2-seat class three days ahead.
2. A student books a seat, pays on the fake payment page, comes back to "Payment
   received. Your seat is booked."; the database has one confirmed booking and
   one paid payment; the student opens the course space; the tutor sees the
   student's name.
3. Every page fits a phone (above), and the Menu button works.
4. The admin cancels the booking ("gets ৳500 back in full"); the refund is
   "processing"; the cron address refuses a call without the secret and, with it,
   sees the refund finish; the student sees "Refunded" and the seat is free again.

It makes its own `e2e-…@example.com` accounts and removes them, and only them,
before and after.

**One small rule change for it.** Our server refuses to send a student to any
payment page that isn't SSLCommerz over https. The fake runs on this computer
(`http://localhost:4010`), so the rule became: *SSLCommerz over https, or — only
when the configured gateway itself is on localhost — that same local address*. A
live server is never configured with a localhost gateway, so in production the
rule is exactly as strict as before. Tests check both halves, including tricks
like `localhost.evil.example`.

## 5. The database change

Migration `20261213150000_reminders`: two empty columns (`classSlot.reminderSentAt`,
`homework.reminderSentAt`) and an index on `homework.dueAt`, so the cron's "due
in the next 24 hours" search doesn't read the whole table. Nothing existing
changes; a class or homework with no reminder time simply hasn't been reminded.

## 6. Tests and checks

- **372 unit tests** (about 20 new): the reminder windows, the claim before
  anyone is told, who is and isn't reminded, the 50-email cap, completing and
  tidying bookings, the cron sending emails after the answer, moved classes and
  homework reset their reminder, every admin tool refusing a non-admin before
  touching the database, suspend signing out everywhere (and refusing yourself or
  another admin), the review lock-change-recount order, the Services panel never
  showing a value, `LISTED_TUTOR` in search, class page and seat hold, and the
  gateway rule.
- **A new real-database race test** (`tests/db/reminders-race.test.ts`): three
  cron runs at the same moment; each student and the tutor gets **one** class
  reminder and each student **one** homework reminder.
- **Mutation checks:** 28 rules were broken on purpose, one at a time (for example
  "claim without the not-sent-yet condition", "remind a suspended tutor", "remind
  students who handed in", "keep sessions on suspend", "let an admin suspend
  themselves", "hide a review without the lock", "show a secret on the Services
  panel", "list a suspended tutor", "accept any local page as the gateway"). A test
  failed every time: 28 of 28.
- **The migration** ran in a throwaway PostgreSQL (PGlite): both columns empty
  and optional, the index there, and a second claim of the same class changes
  0 rows.
- **The browser test** passed on this computer (3 of 3) and in GitHub Actions on
  the push: the whole booking, payment, cancel and refund path, and all 30 pages
  at 390 px for a visitor, a student, a tutor and an admin.
- `typecheck`, `lint` and `build` are clean; all 381 tests pass (372 unit + 9 on
  a real database).

## 7. The M7 gate (passed 2026-12-13)

- **CI:** the push ran every check plus the browser test with the fake
  SSLCommerz: green.
- **Live site, phone screen:** the admin signed in on a 390 px browser window
  and a script opened every admin page *without changing anything*: home, the
  Menu (all six links, closes after a tap), users and one user, tutors, courses,
  one course and one of its classes, reviews, payments. Every page opened and
  fitted the screen: **23 of 23 checks**. The Services panel showed every service
  set up except Claude, which waits only for `ANTHROPIC_API_KEY`, as expected.
- **One small change after it:** on a phone the three account counts on the admin
  home were stacked as tall boxes; they now sit side by side, so the Services
  panel is higher up. The browser test checked the page still fits 390 px.
- **Live cron:** `/api/cron/reminders` refuses a call without the secret (401).

## 8. Known limits

- **Reminders are as punctual as the cron:** with a call every 5 minutes, a "30
  minutes before" reminder arrives 25 to 30 minutes before.
- **One reminder each:** a class reminder 30 minutes before and a homework
  reminder 24 hours before; there is no "1 day before" class reminder and no way
  to switch reminders off (a later step could add both).
- **Suspending a tutor** doesn't cancel their paid bookings by itself; the admin
  sees them and cancels them with refunds.
- **The browser test** uses a fake gateway, so it proves *our* side of the
  payment; the real SSLCommerz is checked by the live gates (M3a passed; M3b–M6
  wait for the sandbox).

## 9. Likely questions

**What if cron-job.org calls twice at once?**
Each reminder is claimed by one conditional update; the database lets only one run
change the row, and only that run tells anyone. The race test runs three at once.

**Why not send the reminder emails straight away, inside the run?**
cron-job.org waits at most 30 seconds. Emails go out after the answer (Next.js
`after()`), five at a time, at most 50 per run.

**Can an admin see passwords or secrets?**
No. Pages read only chosen fields (never the password hash), and the Services panel
says only yes or no.

**Why a fake SSLCommerz instead of the sandbox in the test?**
A test on every push must not depend on an outside service (the sandbox has been
down for days) and must not create real transactions. The fake answers in the same
shape, and the live gates check the real gateway.

**Doesn't the localhost exception weaken the payment-page rule?**
Only a server whose own configured gateway is on localhost accepts a localhost page,
and only that exact address. The live site's gateway is SSLCommerz, so there the
rule is "SSLCommerz over https", as before.
