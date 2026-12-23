# M5 · Coursework: defence briefing

What was built, how it works, and why, in plain words. Technical words are
explained the first time they appear.

**In one line:** each course now has its own space with the tutor's PDF notes,
homework that students hand in and the tutor grades, and announcements; people
are told about anything new by a bell in the header; and students rate the
classes they took.

## 1. The main idea, in M5

M4 had **one access check for a live class**. M5 adds the same idea one level up:
**one access check for a course**. `courseAccess` (`src/server/courses/access.ts`)
decides who may open a course's space, and every page and every button of the
space asks it first, on the server:

| Who | May open the course space | May add to it |
|---|---|---|
| The course's tutor | Yes | Yes, if their profile is approved and the course is active |
| An admin | Yes (to look) | No |
| A student | Only with a **paid** booking (CONFIRMED, or COMPLETED after the class) in any class of the course | No (they hand in homework and nothing else) |
| Anyone else | No: "A course space is for its tutor and the students who have paid for a class in it." | No |

A held, cancelled or expired booking does not count: only money that was
actually paid opens the course. The AI study tools in M6 will use this same rule,
so the notes and the AI on those notes can never disagree about who may see them.

## 2. The course space

One page, `/courses/[id]`, with three sections:

1. **Announcements:** short messages from the tutor (up to 2000 characters).
2. **Notes and files:** PDFs the tutor adds, and the whiteboards saved in class
   (M4). The tutor can rename or remove them.
3. **Homework:** each homework with its due time; a student sees where their own
   stands (To do, Overdue, Handed in, Graded with the mark), the tutor sees how
   many have handed in and how many are graded.

The tutor's one yellow button here is **New homework**; posting and uploading are
quieter buttons. Students also get a **Homework** page that lists everything from
all their courses: to do, handed in, graded.

The space is in a `(shared)` route group: a folder of pages every role uses. It
shows each person the header of their own area (student, tutor or admin).

## 3. Files: uploaded by the browser, checked by the server

Files go **straight from the browser to Cloudinary** (a file-hosting service),
using an "unsigned upload preset": a public setting that allows uploads without
a secret. That is safe only because the server never trusts what the browser
sends afterwards. Before saving, `checkUploadedFile` (`src/server/files/check.ts`):

1. checks the address is on **our own** Cloudinary account and ends in `.pdf` (or,
   for homework, also `.png`, `.jpg`, `.webp`);
2. asks Cloudinary for the file's headers with a **HEAD request** (only the
   headers, not the file itself) and reads the **real** type and size there:
   it must be a PDF (or a picture for homework) of at most **10 MB**.

So a student can't hand in a link to another site, and a tutor can't add a 50 MB
file by renaming it. The size is saved with the file and shown ("2.4 MB").
If Cloudinary refuses to hand out PDFs (a free account does until "Allow delivery
of PDF and ZIP files" is switched on), the message says exactly that.

The same upload helper (`uploadToCloudinary` in `src/lib/cloudinary.ts`) is now
used for the whiteboard picture too.

## 4. Homework

**Setting it** (tutor): title, instructions, due time (typed in Bangladesh time,
stored in UTC), and a full mark from 1 to 100 (10 unless changed). The due time
must be in the future. When editing, a *changed* due time must be in the future
(an unchanged one may already have passed, so a typo can still be fixed), and the
full mark can't go below a mark already given. A homework can only be deleted
while nobody has handed in work; the database refuses too.

**Handing in** (student): one file (PDF or a photo) and an optional note. There
is **one submission per student per homework** (a unique rule in the database).
A student can replace it **until it is graded**; then it is locked. Work handed
in after the due time is still accepted and marked **Late**.

**Grading** (tutor): points from 0 to the full mark, and feedback. A grade can be
changed later; the student is told it was "regraded".

### Two races, and how they are closed

A *race* is two things happening at the same moment, where the result depends on
which one is first.

1. **The student replaces the file while the tutor grades.** The replace is saved
   with the condition "only if not graded yet", so if the grade lands first, the
   replace is refused ("Your work has been graded, so it can't be replaced").
2. **The tutor grades a file the student just replaced.** The grade form carries
   the hand-in time of the version on the tutor's screen. The grade is saved only
   "where the hand-in time is still that one". If the student replaced the file
   in between, the tutor sees "The student handed in a new version just now.
   Reload to see it before grading." So a tutor never grades work they haven't
   seen.

PostgreSQL makes these conditions safe: it checks the condition again after
waiting for the row, so exactly one of the two wins.

## 5. Notifications

A `Notification` row holds a message, a link and the time it was read. Who is
told what:

| News | Told |
|---|---|
| New PDF, new homework, new announcement | Every student who paid for a class in the course |
| A grade (or a changed grade) | The student |
| Work handed in (or replaced) | The tutor |
| A new review | The tutor |

Two rules make them reliable:

- **Same transaction:** a notification is written in the same database
  *transaction* (a group of changes that is saved all together or not at all) as
  the news itself. There is never a homework without its notifications, or a
  notification about a homework that failed to save.
- **Only links on this site:** the link must be a path such as
  `/courses/abc#notes`. The code refuses anything else, and so does the database
  (a CHECK rule), so a notification can never send someone to another website.

The **bell** in every header shows the number of unread notifications. Opening
one marks it read and goes to its page; "Mark all as read" clears them. A person
only ever sees and opens their own: the user id always comes from the session.

## 6. Reviews and the tutor's rating

A student can rate a class **they paid for, once it has ended**: 1 to 5 stars and
an optional comment, **one review per booking** (unique), which they can change
later. "Rate this class" appears on finished classes in My classes. The tutor's
page shows the average, the count, and the latest comments with the student's
**first name only**.

The average is **stored on the tutor's profile** (`ratingAvg`, `reviewCount`) so
the Find a tutor page does not add up every review on every visit. Each time a
review is saved, the server works the numbers out again from the reviews
themselves. Only **visible** reviews count: in M7 an admin can hide an abusive
one, and the rating is then worked out again without it.

**The race:** two students rate the same tutor at the same moment. Each saves
its review and counts the reviews. Without care, each counts only its own (the
other isn't saved yet) and the later one overwrites the earlier: one review is
lost from the count. The fix: the server first **locks the tutor's profile row**
(`SELECT ... FOR UPDATE`), so the two take turns, and the second one counts both.
This is the same technique as the seat lock in M3a.

## 7. The database change

One migration (`20261212120000_course_space`) adds the tables `homework`,
`submission`, `announcement`, `notification` and `review`, the rating fields on
the tutor's profile, and the size on a material. Rules the database itself keeps
(CHECKs), so nothing can break them even by mistake:

- a rating is 1 to 5; a full mark is 1 to 100; points are 0 or more;
- points and the graded time are both set, or both empty;
- file addresses start with `https://`; sizes are above zero;
- a notification link is a path on this site;
- a homework with work handed in, or a course with announcements, can't be
  deleted (Restrict).

## 8. Tests and checks

- **285 unit tests** (55 new): the course rule for every role and booking state;
  the file check (not ours, wrong type, too big, Cloudinary refusing, a picture
  for homework only); notes, announcements and notifications; homework from
  setting to grading, including both races above; reviews (stars, own booking,
  paid, ended, the lock taken before saving, only visible reviews counted).
- **A real-database race test** (`tests/db/review-race.test.ts`): six students rate
  the same tutor at the same moment; the count must be six and the average exact.
  With the row lock taken out on purpose, the count came out as **2 instead of 6**
  in three runs out of three: the lost reviews are real, and the lock prevents them.
- **Mutation checks:** 17 rules were broken on purpose one at a time (for example
  "let a graded work be replaced", "grade without checking the version", "count
  hidden reviews", "no 10 MB limit", "allow a link to another site", "remove the
  row lock"); a test failed every time, so the tests really guard each rule.
- **The migration** was run in a throwaway PostgreSQL (PGlite) with 23 checks of
  the database rules: all held.
- **A local browser check** (26 of 26 passed) on the built app with the dev
  database and the real Cloudinary account: an outsider is refused; the tutor
  posts an announcement, uploads a PDF (saved with its real size, and it opens)
  and sets homework; the student's bell shows 3 unread, opening one marks it read;
  the student hands in a photo, the tutor sees it and grades 8 of 10, and the
  student's work is then locked; the old notes address leads to the course space;
  the student rates the class 4 stars and the tutor's page and Find a tutor show
  "4.0 (1 review)" with the first name only. The test accounts were removed after.
- `typecheck`, `lint` and `build` are clean; with the test database migrated, all
  290 tests pass (285 unit + 5 real-database).

### The live gate (passed 2026-12-23)

Run on the live site in the same run as the M4 gate, with a student who had really
paid in the sandbox:

- an outsider was refused the course space and the homework page;
- the tutor posted an announcement, uploaded a PDF and set homework; the student
  was notified of all three, and the homework notification opened its page;
- the student handed in a picture with a note, the tutor graded it 8 of 10 with
  feedback, and the student saw both and could no longer replace the work;
- the student could not rate the class before it ended, and could after; the
  tutor's public page then showed 4.0 (1 review) with the student's first name only.

## 9. Known limits

- **Removing a file** removes it from the course, not from Cloudinary: uploads use
  no secret, so only the Cloudinary console can delete the stored copy.
- **The bell's number** is worked out when a page is loaded; it does not update by
  itself while a page stays open (no live push). Any click to another page or any
  action refreshes it.
- **No email** for these notifications (only booking and refund emails exist).
  M7 adds reminders.
- Hiding a review is built into the data (`HIDDEN`) but the admin button comes in M7.

## 10. Likely questions

**Why check the file on the server if the browser already checked it?**
The browser's checks only save a wasted upload. Anyone can skip them and send any
address, so the server checks again with Cloudinary's own answer.

**Why not let the tutor grade on any version?**
Because the student may replace the file a second before the tutor clicks. The
version check means the grade always belongs to the file the tutor read.

**Why store the average instead of working it out each time?**
Find a tutor shows many tutors at once; adding up all their reviews on every
search would get slower as reviews grow. Storing it is fast, and the lock keeps it
correct.

**Why is a notification in the same transaction?**
So the two can never disagree: if saving the homework fails, no one is told about
a homework that doesn't exist, and if it succeeds, everyone is told.

**Can a student see another student's work or grade?**
No. A student's queries are always filtered by their own id from the session;
only the course's tutor (and an admin) gets everyone's work, with names only.
