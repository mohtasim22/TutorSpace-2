# M4 · Live class: defence briefing

What was built, how it works, and why, in plain words. Technical words are
explained the first time they appear.

**In one line:** a paid student and the tutor meet on one screen with video and a
shared whiteboard, anyone else is turned away by the same server check for both,
and the tutor can save the board into the course's notes.

## 1. The main idea, in M4

The thesis idea is **one record per class, one access check**. M4 is where that
pays off: a class (`ClassSlot`) now has a video room, a whiteboard and saved
notes, and **one server function decides who may enter**. The video and the
whiteboard both ask it, so they can never disagree (in v1 they did: the video had
its own check and the whiteboard had none).

## 2. Who may enter, and when

| Who | Allowed when | Time window |
|---|---|---|
| The class's tutor | It is their class | 15 minutes before the start to 15 minutes after the end |
| A student | They have a **paid** (CONFIRMED) booking for this class | Same |
| An admin | Always | No limit |

The account must be active. Every "no" is a sentence the page shows as it is:

- "You haven't booked this class."
- "Your seat is held but not paid yet. Pay for it to join the class."
- "Your seat hold ran out before it was paid…"
- "Your booking for this class was cancelled."
- "This is not your class." (another tutor)
- "This class opens at 5:45 pm, 15 minutes before it starts." (too early; the day
  is added if it isn't today)
- "This class has ended."

**How it is built** (`src/server/access/`):

1. `decideLiveAccess` is a **pure function**: it gets the facts (who you are, the
   class, your booking) and returns yes or no. Nothing else happens inside it, so
   every role, booking state and moment can be tested without a database.
2. `liveClassAccess` collects the facts **on the server**: the person from their
   login session (never from the browser), the class and the student's own
   bookings from the database.
3. `enterLiveClass` asks for the video pass and makes the whiteboard's room id
   **only after a yes**. A test proves that after a "no", Daily is never called and
   no room id is made.

**Order of the checks:** who you are, then your right to this class, then the
time. So an outsider is told "You haven't booked this class", not "come back at
5:45".

**The time window** is defined once (`src/lib/live-window.ts`) and used by both
the server (to decide) and the pages (to show the Join button). The button is
only a convenience; the page always runs the check again.

## 3. Video (Daily.co)

Daily.co is a video-call service; we use its ready-made call screen.

- Each class has **one private room** (`ts-class-<classId>`). Private means knowing
  the room's address gets you nothing: you also need a **meeting token**, a
  personal pass that Daily checks.
- After the access check, the server asks Daily for a token **for this person,
  for this room**, ending 15 minutes after the class (`exp`). Daily then removes
  them (`eject_at_token_exp`). The tutor's token has `is_owner`, so they can mute
  or remove people; a student's doesn't.
- The room itself also closes at that time and removes everyone
  (`eject_at_room_exp`). If the room already exists, it is updated, never trusted
  as it is; its end time is only ever moved later (so an admin who joined late
  isn't thrown out when a student joins).
- The token is handed to Daily's call screen directly, **not put in the
  address**, so it doesn't end up in the browser's history.
- The API key is a server secret; every answer from Daily is checked with Zod.

## 4. The whiteboard (tldraw)

tldraw is a drawing board that several people can use at once. Its sync service
(which keeps everyone's board the same) knows nothing about our users: **anyone
who knows a room id is in that room.** So the room id must be a secret only
handed out after the check.

- The room id is `ts-wb-` + the first 32 characters of
  **HMAC-SHA256**(`WHITEBOARD_SECRET`, "whiteboard:" + class id). HMAC is a
  "keyed fingerprint": the same class always gives the same room, but without the
  secret nobody can work it out from the class id they see in the address.
- It has **its own secret**, not the login secret, so changing the login secret
  never moves every board to a new, empty room.
- The id only reaches the browser on the page of someone the check let in. A test
  checks that a refused page holds no room id, no video address and no token.
- tldraw needs a **licence key** on any real domain, otherwise it hides the board
  after 5 seconds; it is passed to the board explicitly. It is public by design
  (it only works on the domains it lists).
- Limit: tldraw's demo sync service keeps boards for a while, not forever. That
  is why the tutor saves the board (next section). M8 may replace it with our own
  sync server with a real login.

## 5. Saving the board to the course notes

1. The tutor presses **Save board to notes**. tldraw draws the board as a PNG
   picture in the browser.
2. The browser uploads it to **Cloudinary** (a file-hosting service) with an
   "unsigned upload preset", which lets a browser upload without a secret.
3. The server action `saveBoard` runs **the same access check** again, allows only
   the tutor (or an admin), and keeps the picture **only if its address is on our
   own Cloudinary account** (anyone can upload to an unsigned preset, so a link
   from somewhere else is refused).
4. A **Material** row is saved, linked to the class **and** its course, for
   example "Whiteboard · Newton's laws · Sun 13 Dec".

**Course notes page** (`/courses/[id]/materials`): the course's tutor, an admin,
and students with a paid booking in any class of that course. Others are told
"A course's notes are for its tutor and the students who have paid for a class in
it." The same rule will protect the AI study tools in M6.

**The new table, `Material`:** course, class (optional), kind (`BOARD` now, `PDF`
in M5), title, file address, time. Rules the database keeps by itself:

- a course with notes can't be deleted (courses are archived anyway);
- if a class is deleted before it starts, its saved board stays in the course
  notes (the class link is just cleared);
- and a CHECK constraint: the file address must start with `https://`.

## 6. The screen

- Video on the left, whiteboard on the right, on one screen (stacked on a phone).
- The header shows the class, the time in Bangladesh time, the course and the
  tutor. **One yellow button:** "Save board to notes" for the tutor; "Leave class"
  is a plain button.
- **Join class** appears on My classes, the student home and the class page;
  **Start class** on the tutor's course page; only while the room is open. Before
  that, a booked class says "The class opens at 5:45 pm".
- Daily's call screen is shown in the Chalkboard colours; the board is in dark
  mode.

## 7. Tests and checks

- **230 tests** (38 new), plus typecheck, lint and build.
- New rule tests:
  - both edges of the window to the millisecond (5:45:00.000 pm is open,
    5:44:59.999 is not; the same at the end);
  - every booking state for a student, the class's tutor versus another tutor,
    admins at any time with a pass of at least 2 hours, suspended accounts,
    signed-out visitors, a missing class;
  - which booking counts when a student has several for one class;
  - Daily: a private room with an end time; the token's settings; an existing
    room updated, its end only moved later; failures give a plain message; no key,
    no calls;
  - the room id: stable, the right shape, different per class, secret-dependent;
  - saving the board: only the tutor, only our Cloudinary (other clouds, look-alike
    hosts, tricks in the address and non-images refused), linked to class and
    course;
  - course notes: paid students, the tutor and admins only.
- **Mutation checks:** I broke each rule on purpose, one at a time (an unpaid seat
  let in, no opening or closing time, any tutor let in, a suspended account let
  in, video before the check, a student saving the board, any cloud accepted, an
  outsider seeing notes, a public room, a token that never ends, the same room for
  every class); each time a test failed.
- **Local check in a real browser** (dev database, throwaway accounts, fake camera
  and microphone, 16 checks, all passed):
  - an outsider and a student with an unpaid hold were refused, and their pages
    held no room id, video address or token; the outsider couldn't open the notes;
  - the tutor pressed Start class, the paid student pressed Join class on My
    classes; **Daily reported both in the room**, and the room was private with an
    end time;
  - a line the tutor drew appeared on the student's board;
  - the tutor saved the board; it was stored on our Cloudinary, linked to the class
    and course, and the student saw the picture in the course notes.

### The live gate (passed 2026-12-23)

Run on the live site with throwaway accounts, a real sandbox payment and a real
20-minute class (fake camera and microphone):

| Who | Result |
|---|---|
| Student with a held, unpaid seat | Refused: "Your seat is held but not paid yet. Pay for it to join the class." |
| Outsider with no booking | Refused: "You haven't booked this class." |
| Both refused pages | Held no board room id, video address or token |
| The same student after paying, and the tutor | Both in the video room (Daily reported 2 people); the room was private and set to close 15 minutes after the class |
| Whiteboard | The tutor's line appeared on the student's board; the saved board opened from the course notes; the student had no Save button |
| 15 minutes after the end | "This class has ended." (checked as the class's own tutor; the rule tests cover students) |

Two lines in the first run failed because of the test script, not the app: it made
a 60-minute class but expected 20 (the class was shortened with the tutor's edit form
before it started), and it looked for the class's public page after the start, when
that page is hidden on purpose. The checks it missed were then run separately and passed.

## 8. Known limits

| Limit | Why it is acceptable |
|---|---|
| The whiteboard sync service is tldraw's demo service | Access to a room still needs the secret room id, handed out only after the check; boards that matter are saved to the notes. M8 (optional) replaces it with our own server and a real login |
| Someone who was let in could share the room id | True for any shared link; the id is per class and the video still needs a personal token. M8 closes this for the board |
| Anyone can upload to the unsigned Cloudinary preset | Uploading does nothing on our site: the server only saves addresses on our account, and only for the class's tutor |
| A Join button needs a page refresh to appear when the room opens | The page is made fresh on each visit; the home pages say when the class opens |

## 9. Likely questions

**Why is the check on the server, not just a hidden button?** Anyone can type
the live page's address. The server decides before any video pass or room id
exists, and a test proves nothing is handed out after a "no".

**Why can't a student who only holds a seat join?** A held seat isn't paid. Only
CONFIRMED counts, and CONFIRMED is only set after SSLCommerz's Validation API said
the payment is real (M3a).

**What stops someone from guessing the whiteboard room?** It is a keyed
fingerprint of the class id; without the server's secret it can't be worked out,
and the class id alone gives nothing.

**What if the tutor stays after the class?** Up to 15 minutes after the end;
then Daily removes everyone, because the token and the room both end then.

**Why can admins enter any class at any time?** They are staff, for checking
complaints or problems; they still need an active account, and their pass lasts
a limited time.
