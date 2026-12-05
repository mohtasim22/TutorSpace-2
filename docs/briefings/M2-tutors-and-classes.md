# M2 · Tutors & classes — defence briefing

Plain-words notes on what M2 built, how it works and why, so each part can be
explained to the examiners. A technical word is explained the first time it
appears.

**In one line:** M2 lets a tutor apply, be approved by an admin, create courses
and schedule classes with a room limit and a price, and lets anyone find an
approved tutor and see their upcoming classes. Booking and paying for a seat
come in M3a.

---

## 1. Three new tables (stage 2a)

| Table | Holds | Notes |
|---|---|---|
| `TutorProfile` | name, headline, bio, qualification, up to 5 subjects, **status** (PENDING / APPROVED / REJECTED), the admin's review note | One per tutor account |
| `Course` | title, subject, description, status (ACTIVE / ARCHIVED) | Groups a tutor's classes; later its materials, homework and quizzes |
| `ClassSlot` | title, description, `startsAt`, `endsAt`, `capacity` (room limit), `priceBdt` | **One record per class.** Bookings, payments, the video room, the whiteboard and saved notes will all link to it. This is the thesis idea |

- **The database refuses bad data by itself.** Three CHECK rules (rules written
  into the table, which the database enforces on every write) say: room limit at
  least 1, price at least ৳10, and the end after the start. Even a bug in our
  code cannot store a class that breaks them.
- **Nothing is deleted by accident.** Deleting a tutor or a course is
  *restricted* while classes point at it, so classes (and, later, their
  payments) can never vanish as a side effect.
- **Dropped from v1:** `session_type` (a one-to-one class is just a room of 1),
  `meeting_link` (the video room comes from the class itself in M4),
  `hourly_rate` (the price is on each class) and a separate `date` column
  (`startsAt` holds it).
- **Subjects** are a fixed list in the code, so the search filter is reliable:
  no "Physics" vs "physics" vs "Phy".

## 2. Times: typed in Dhaka, stored in UTC

- The tutor types "13 Dec, 6:00 pm" in Bangladesh time. The server reads it as
  Dhaka time and stores the moment in **UTC** (12:00). Every page shows it back
  as "Sun 13 Dec · 6:00 pm".
- Bangladesh is a fixed +6:00 with no daylight saving, so the conversion never
  changes. The browser's own time zone is ignored, so a tutor abroad still
  types Dhaka time.
- **Why UTC:** times compare correctly whatever the server's clock zone is
  (Vercel's servers run in UTC).
- **"Now" on a page:** Next.js tries to build pages ahead of time for speed. A
  page that shows a greeting or "upcoming" classes depends on the moment of the
  visit, so one helper, `pageNow()`, tells Next.js to make the page fresh for
  each visit before reading the clock.

## 3. Tutor profile and approval (stages 2b, 2c)

- A tutor writes a profile and it goes to the admin as **Waiting**. The tutor
  sees a status card: waiting, approved, or "not approved" with the admin's
  reason.
- **Only approved tutors** can create courses and classes, and only approved
  tutors appear in search. This one status is checked on the server by one
  shared function (`approvedTutorId()`).
- **What the tutor can't set:** the form's rules (a Zod schema: a list of the
  allowed fields and their limits, checked on the server) name only name,
  headline, bio, qualification and subjects. Status, the review note and the
  account id can never come from the form.
- **A rejected tutor** who saves again goes back to Waiting. **An approved
  tutor** who fixes a typo stays approved (see Known limits).
- **The admin** has three tabs (Waiting / Approved / Not approved) with counts,
  opens a profile, and approves, or rejects with a reason of 10–500 characters.
  The tutor gets an email either way. The email is sent in the background
  (`after()`), so the admin's page doesn't wait for the mail server.
- **Two admins, or a tutor editing mid-review:** the decision is saved only if
  the profile is unchanged since the admin opened it. This check is inside the
  database update itself ("update where the last-changed time is still the one
  the admin saw"). If anything changed, nothing is written and the admin is
  told to look again. So an admin can never approve text they didn't read.

## 4. Courses (stage 2d)

- An approved tutor creates, edits and **archives** their own courses.
- **Never deleted:** an archived course disappears from the public page and
  gets no new classes, but stays as the record of what was taught (and, later,
  what was paid for).
- **Ownership:** the tutor's id comes from the session (the login), never from
  the form. Every update says "update this course **where** it belongs to this
  tutor". Someone else's course id simply matches nothing.

## 5. Classes and the lock (stage 2e)

- On an active course, a tutor schedules a class: title, optional
  description, start (Dhaka time), length, room limit and price per seat.

  | Limit | Why |
  |---|---|
  | Length 15 min to 4 h | A class, not a whole day |
  | Room limit 1–50 | 1 *is* a one-to-one class |
  | Price ৳10–৳50,000, whole taka | ৳10 is SSLCommerz's minimum |

- **The end is worked out by the server** (start + length), so the form can't
  send an end before the start. The database refuses one anyway (§1).
- **The lock:** a class can't be created in the past or moved into it, and
  from the moment it starts it **can't be edited or deleted**. Students plan
  around a class, and from M3a they will have paid for it.
- **How the lock is enforced:** first a friendly check ("This class has
  started, so it can't be changed or deleted."), then the lock inside the
  database command itself: "update this class **where** it is yours **and** its
  start is still later than now". If the class starts between the check and
  the write, nothing matches and nothing changes. The page also hides the edit
  link, but that's only for convenience; the server is what refuses.

## 6. Find a tutor and the public tutor page (stage 2f)

- **`/tutors`** is open to anyone. A visitor searches by words (name, headline
  or course title) and a subject. A subject matches the tutor's profile **or**
  one of their active courses. The filters live in the address, so a search can
  be shared. At most 50 results per search.
- **`/tutors/<id>`** shows the profile, then each active course with its
  classes that haven't started.
- **What the public never sees:** unapproved tutors, archived courses, started
  classes, and private fields (account, email, review note). Each of these is
  written into the database query itself (only listed fields are returned, an
  *explicit select*). Tests check the exact query.
- **A guessed id** of a rejected tutor gives "not found", the same as a
  made-up id, so the page doesn't even reveal that the tutor exists.

## 7. The pattern behind every rule

Every rule that matters in M2 is checked **on the server**, and the ones that
could race (two people at once, or the clock passing mid-request) are written
**into the database command**:

| Rule | Written into the `where` of the write |
|---|---|
| Admin decides on what they saw | `updatedAt` = the time the admin opened it |
| Only your own course | `tutorId` = you |
| No edit after the start | `startsAt` > now |

If the condition fails, the database changes nothing and the server reports
"refused". The same idea, with a row lock, will protect the last seat in M3a.

## 8. Tests and checks

- **61 rule tests** (52 new in M2) run on every push in GitHub Actions, with
  typecheck, lint and a full build.

  | File | Tests | What it covers |
  |---|---|---|
  | `time.test.ts` | 9 | Dhaka ↔ UTC, how times are shown |
  | `tutor-profile.test.ts`, `profile-action.test.ts` | 6 | allowed fields, status after a save |
  | `tutor-review.test.ts` | 9 | reason required, the "unchanged since opened" guard, emails (with the reason escaped) |
  | `courses.test.ts` | 7 | approved only, owner from the login, ownership inside the write, archive and restore |
  | `classes.test.ts` | 16 | limits, the lock at the exact start, end worked out, own active course, the lock message for a stale form |
  | `public-tutors.test.ts` | 6 | approved only, public fields only, upcoming classes only |

- **Mutation checks:** for the three guards above, I removed each one from the
  code on purpose and the tests failed. So the tests really do watch them.
- **On the live site at the gate (5 Dec 2026),** a scripted browser (Playwright)
  used two throwaway accounts, which were deleted afterwards:
  - a tutor created a 5-seat class for tomorrow at 6:00 pm;
  - signed out, and then as a student, Find a tutor found it (by subject, and by
    the word "Newton"), and the tutor page showed "5 seats · ৳500 per seat";
  - the tutor opened a class's edit page before its start and pressed Save after
    it: the server refused, and the database kept the old title.
- **A bug the gate found:** in that last check the server refused correctly, but
  the tutor saw "Pick a time in the future." instead of "This class has started".
  An edit form opened before the start still sends the old start time, and the
  code checked "is the new start in the past?" before "has the class started?".
  The fix checks the lock first; a new test sends the old start time, as the real
  form does. Worth telling the examiners: the rule held, but only the real
  sequence (open, wait, save) showed the wrong message, which is why each gate is
  checked on the live site.

## 9. Known limits (honest list)

| Limit | Why it is acceptable now |
|---|---|
| Room limit can go below seats taken; a class with bookings can be deleted | There are no bookings yet. Both rules come with the Booking table in M3a |
| An approved tutor's edits go live without a new review | A typo fix shouldn't hide a tutor. An admin can still reject later. A "re-review on big changes" rule could be added |
| No profile photo (initials only) | Maybe M7 |
| Search is simple word matching, max 50 results | Enough for the thesis scale; a search index would be the next step |

## 10. Likely questions

**"What if a tutor edits a class at 5:59:59 and it starts at 6:00?"**
The lock is part of the database update itself, so the save only works if the
class still hasn't started when the database runs it.

**"Can a tutor change someone else's class by changing the id in the request?"**
No. The tutor id comes from the login, and every write says "where it's yours".
Another tutor's id matches nothing, so nothing changes.

**"Why can't classes or courses be deleted after they start / ever?"**
They are the record of what happened. From M3a they hold bookings and payments,
and a payment record must never disappear.

**"Why is there no one-to-one / group setting like v1?"**
A one-to-one class is a room of 1. One number covers both, and the booking rule
("full when seats taken = room limit") is the same for every class.

**"Can someone find a rejected tutor by guessing their id?"**
No. The page asks for that id **and** APPROVED together, and says "not found"
otherwise.

**"Why does an admin approve tutors at all?"**
Students pay real money for classes. A person checks who is teaching before
they appear in search.
