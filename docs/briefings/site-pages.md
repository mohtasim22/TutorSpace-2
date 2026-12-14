# Site pages and dashboards: defence briefing

What was built, how it works, and why, in plain words. Technical words are
explained the first time they appear.

**In one line:** the public site now looks like the Chalkboard mockup (a real home
page, a list of every class, an About page, a footer, and friendly "not found" and
"something went wrong" pages), and each kind of user has the pages version 1 had
and version 2 was missing: home dashboards, a weekly schedule, "My courses",
earnings, reviews, and an admin list of all bookings. No database change was
needed: every page reads what is already stored.

## 1. Why these pages

Version 1 had a landing page, an About page, a calendar, earnings and review pages
for tutors, a materials page for students and an admin bookings list. Version 2
rebuilt the rules first (booking, payments, the live class, coursework, AI), so the
screens around them were thin. This work brings them back, in the Chalkboard design:

| v1 page | v2 page |
|---|---|
| Landing | `/` home page (hero, "Coming up on the board", three steps, features, best-rated tutors, subjects, "Teach on TutorSpace") |
| Browse sessions | `/classes`: every class still to come, search by topic or tutor, filter by subject and "today / this week" |
| About | `/about`: what the platform promises, and that it is an MEng thesis project at Brac University |
| Calendar | `/student/schedule` and `/tutor/schedule`: the week, Saturday to Friday |
| Student materials, practice | `/student/courses`: every course the student has paid for, with how many notes, class quizzes and homework it holds |
| Tutor earnings | `/tutor/earnings` |
| Tutor reviews | `/tutor/reviews` |
| Admin bookings | `/admin/bookings` |
| (none) | Chalkboard 404 and error pages; a footer on public pages |

Pages that v1 had but v2 keeps inside the course space (announcements, homework,
the tutor's list of who booked) were not copied out again: one place for each thing.

## 2. The home dashboards (student and tutor)

Both follow the D1 mockup:

- **A yellow banner for the next class.** It says when ("Starts in 12 minutes",
  "Tomorrow at 6:00 pm", "On now") and has one button. Inside the class window
  (15 minutes before the start until 15 minutes after the end) the button is
  **Join class** and opens the live room; before that it is **Class details**.
  The window is the same `liveWindow` function the server's access check uses, and the live
  page still runs the full access check: the button is only a shortcut.
- **A seat being paid for** (student): "Seat held: … pay before 6:15 pm", with a
  link to finish paying. The time is the hold's end, stored on the booking.
- **This week:** the other classes in the next 7 days. For the tutor each one shows
  how full the room is ("1 of 2 taken", or **Full**).
- **To do:** for the student, homework still to hand in and PDF notes added in the
  last 7 days; for the tutor, homework with answers waiting for a grade and
  "Report a problem" notes on class quizzes from the last 14 days.

**One yellow action per screen** (a design rule): when the banner is shown it is the
yellow action, so every other button on the page is grey. A tutor whose profile is
not yet approved sees the approval status instead, as before.

## 3. The schedule

A **week view**: seven days side by side on a computer, one under another on a
phone, today shaded lighter. The week runs **Saturday to Friday**, the way the week
runs in Bangladesh, and every day is a Bangladesh day: a class at 12:30 am on Monday
in Dhaka is still Sunday in UTC, and it goes under Monday. Previous / This week /
Next links carry the week in the address (`?week=2026-12-12`), so a week can be
bookmarked; anything strange in the address (or more than two years away) just shows
this week.

- Student: the classes they have paid for, and seats held right now (marked).
- Tutor: their own classes, with how many have paid, how many seats are held, and
  the paid students' names.

The week maths is in `src/lib/week.ts`: plain functions with no database, so the
tests can check the tricky edges (just after midnight, the Friday night before).

## 4. Earnings (`src/server/tutors/earnings.ts`)

Worked out from the payment records, not from a separate counter, so it can never
disagree with them:

- Only **PAID** payments count. A payment that came too late for a seat (refunded
  automatically) or one an admin still has to check never does.
- A paid payment with **no refund** is "earned", split into "from classes held" and
  "from classes to come" (a student may still cancel those).
- Any refund state (starting, processing, done, or waiting for an admin) counts as
  "refunded, or on its way back".
- A month table groups payments by the **Bangladesh month** they were paid in.

The page says plainly that paying tutors out is future work: in the thesis the money
stays in the SSLCommerz sandbox.

## 5. Reviews and admin bookings

- **Tutor reviews:** the average, a bar for each star from 5 to 1, and the comments.
  Like the public tutor page it shows only visible reviews and the student's first
  name.
- **Admin bookings:** every booking, newest first, 50 at a time, searchable by the
  student's name or the class title, with tabs for each status and a badge for any
  refund in progress. Opening one goes to the class's admin page, where cancelling
  (always with a full refund) already lives: one place for it.

## 6. The public site

- **Home page:** "Coming up on the board" lists the next four classes anyone can
  book, with seats left or **Full**. Best-rated tutors and the subjects list are left
  out until there is something to show.
- **Classes page:** the same search rules as the home list (only classes still to
  come, in active courses, of approved and active tutors), and seats left counted
  the same way as the booking check (paid seats plus holds still running). The
  counting rule is one shared function, `seatTaking`, so the list and the booking
  can never disagree.
- **"Apply to teach"** opens sign-up with "I want to teach" already chosen. It is
  read in the browser, so the sign-up page stays a fixed page that loads at once.
- **Header and footer:** Find a tutor, Classes, About; a Menu button on phones. The
  header buttons are grey so each page keeps its own single yellow action.
- **404 and error pages** in the Chalkboard style, with a way home.

## 7. Security, unchanged

Every new server function starts with the role check (`requireRole`) and reads only
the signed-in person's own rows: a student's bookings, a tutor's own classes and
payments, and only an admin sees all bookings. Every query names the fields it
returns, so no email, phone or payment id reaches a page that doesn't need it. The
tests check that the wrong role is refused **before** the database is touched.

## 8. How it was checked

- Unit tests (Vitest): the week maths, earnings (including a payment late at night
  that falls in the next Bangladesh month), each page's query (own rows only, role
  check first), admin booking filters, and the class list rules. 410 tests in all.
- The browser test (Playwright) now also checks, after the student pays: the class
  is in the yellow banner on both home pages, on both schedules, in "My courses",
  in earnings ("1 payment in all"), in the admin bookings list as Paid, and on the
  classes page with "1 seat left". The phone check (390 px) now covers the new pages
  and the 404 page too.
- typecheck, lint and the production build are clean.

## 9. The live check (passed 2026-12-14)

After the push (CI run 48 green), a script opened the live site in a visible
browser and only looked; nothing was booked, paid or changed. The admin signed in
by hand in that window, so the script never saw a password and kept no login.

- **Admin, phone size:** Bookings opens and fits, is in the menu, lists the
  bookings, and the Paid tab filters them.
- **Public pages, signed out, phone and computer:** the home page (hero, "Coming
  up on the board", footer), Classes and its "this week" filter, About, the 404
  page (answers "not found" with the Chalkboard page), and `/sign-up?role=TUTOR`
  starting with "I want to teach" chosen. The phone menu has Find a tutor,
  Classes and About.
- **Tutor** (a test account): home, Schedule (Next week works; a nonsense week in
  the address shows this week), Earnings and Reviews, all fitting a phone, with
  the new links in the menu.
- **Student** (one new test account): home with "No classes yet" and Browse
  classes as the one yellow action, Schedule with seven days, My courses with
  "No courses yet". Opening a tutor or admin page sends the student back to their
  own home.

Every page fitted a 390 px screen. The test accounts are removed by hand
afterwards, as after the earlier gates.

## 10. Likely questions

**Why no database change?**
Everything shown is already stored: bookings, payments with their refund state,
reviews, homework. Working it out on each visit keeps one source of truth.

**Why does the week start on Saturday?**
That is how the working week runs in Bangladesh, where the users are.

**Can the Join button let someone in early?**
No. It is only a link. The live page runs the one access check on the server, and
that decides.

**Is "earnings" the money the tutor has received?**
No: it is what students paid for the tutor's classes through SSLCommerz. Paying
tutors out is future work, and the page says so.
