# M3b · Cancel, refunds and late payments: defence briefing

What was built, how it works, and why, in plain words. Technical words are
explained the first time they appear.

## 1. What M3b adds

- A student can **cancel** a booking, and sees **before confirming** whether they
  get their money back.
- A tutor can cancel a student's paid seat; the student always gets a full refund
  and an email.
- Money goes back through **SSLCommerz's refund service**, never by just changing
  a line in our database.
- A payment that arrives **too late** (the seat was given away, or the booking was
  cancelled meanwhile) is refunded **automatically**, and the student is emailed.
- A **cron** (a timer service, cron-job.org, that calls our site every few
  minutes) follows each refund until SSLCommerz says the money is back.
- An admin page, **Payments to check**, for the few cases a person must decide.

## 2. The refund rule

| Who cancels | When | Refund |
|---|---|---|
| Student | 24 hours or more before the start | Full |
| Student | Less than 24 hours before | None |
| Student, after the tutor changed the time or length | Any time before the start | Full (section 14) |
| Tutor or admin | Any time | Full (it wasn't the student's choice) |

- The rule is one small function, `refundOnCancel` in
  `src/server/booking/refund-rule.ts`. The same function decides what the
  student is **shown** and what the server **does**.
- **Shown first:** pressing "Cancel booking" opens the terms ("You get ৳500 back
  in full…" or "No refund: the class starts in less than 24 hours…"). Only
  "Yes, cancel" sends it.
- **Checked again:** the form sends back which terms the student saw. If the
  24-hour line was crossed while the page was open, the server refuses and asks
  the student to look again. Nobody loses money they were told they would get.
- Exactly 24 hours before counts as "24 hours or more" (tested to the
  millisecond).

## 3. Money first, then the database

Every refund, wherever it starts, runs through **one function**
(`src/server/payments/refund.ts`) in three steps:

1. **Claim.** The payment row is locked (so nobody else can work on it at the
   same moment), its **fixed refund id** (`refund_trans_id`, made once, like
   `RF3f9a…`) is saved, and it is marked "being asked" (`REQUESTING`).
2. **Send.** SSLCommerz's refund service is asked to return the money. This is
   done outside the database transaction, because it can take seconds.
3. **Record.** What SSLCommerz answered is written down.

For a cancel, the booking is only marked cancelled **after** SSLCommerz has
answered. If SSLCommerz clearly says no, the booking stays as it was: the student
keeps their seat and can try again. This order comes from v1, where it was the
same (with Stripe).

## 4. A finding from the sandbox that shaped the design (worth telling)

Before building, I tested SSLCommerz's refund service in its sandbox with a real
test payment:

- Sending the **same refund id twice** was **accepted twice**: SSLCommerz gave a
  new refund reference each time. So the refund id alone does **not** stop a
  double refund.
- A third refund, with a new id, was refused: "Refund amount must not be more than
  customer's transaction amount!"
- Asking for a refund's status works; in the sandbox it stays "processing".

Because of the first point, our server **never sends a refund again by itself
when it doesn't know what happened** (no answer, an unreadable answer, a server
that stopped half-way). Such a refund is marked **"needs review"**, and an admin
checks it in the SSLCommerz panel. A retry is only automatic when SSLCommerz said
a clear "no" (then nothing was refunded, so asking again is safe), and a retry
that finds a saved refund reference only **asks for the status**.

## 5. Where a refund stands

| State | Meaning | What the student sees |
|---|---|---|
| `REQUESTING` | Id saved; SSLCommerz is being asked right now | Refund processing |
| `PROCESSING` | SSLCommerz accepted it; the money is on its way | Refund processing |
| `REFUNDED` | SSLCommerz says the money is back | Refunded |
| `FAILED` | SSLCommerz clearly said no; nothing was refunded | (booking unchanged) |
| `NEEDS_REVIEW` | Unclear; an admin checks | Refund being checked |

**Why the refund is stored on the payment, not the booking:** a student can pay
twice for one booking (for example from two tabs). Each paid payment must be
refundable on its own, so each has its own fixed refund id.

## 6. Cancelling, case by case

| Case | What happens |
|---|---|
| Unpaid held seat | Cancelled at once; the seat is free; nothing to refund. If a payment for it arrives later, it is refunded automatically (section 7) |
| Paid, 24 h or more before | Refund at SSLCommerz, then the booking is cancelled. Student taken to My classes: "Booking cancelled. SSLCommerz is returning the money in full." |
| Paid, less than 24 h before | Cancelled, no refund (the terms said so first) |
| Tutor cancels a paid seat | Always a full refund; the student gets an email |
| SSLCommerz says no | Booking unchanged; "SSLCommerz couldn't start the refund, so the booking hasn't changed. Please try again in a few minutes." |
| SSLCommerz's answer unclear | Booking cancelled (the person asked to leave); the refund goes to an admin |
| Two clicks at once | Only one refund is ever sent (proved by a test on a real database, section 11) |
| Class already started | Refused: "This class has started, so the booking can't be cancelled." |

- **Who may cancel:** the student (their own booking), the class's tutor, or an
  admin. The role comes from the login session on the server, never from the
  form.
- **The class lock** from M3a is taken first, the same lock booking and paying
  use, so a cancel can't cross a payment half-way.
- A class with paid seats still can't be deleted; the message now says: "Cancel
  their bookings first (each gets a full refund)."

## 7. Late payments

SSLCommerz's payment page has no time limit we can set, so money can arrive after
the 15-minute hold, or after the student cancelled.

- **A seat is still free:** the booking is confirmed (M3a).
- **No seat** (room full, booking cancelled, or the class started): the payment is
  recorded as "paid, no seat", the booking is **not touched**, and the money is
  **refunded at once**, with an email to the student. If that refund can't start
  right then, the cron starts it later.
- This was tested for real: a student held a seat, opened the SSLCommerz page,
  cancelled the hold in another tab, then paid. The site said "Your payment
  arrived after the last seat was taken, so it will be refunded in full"; the
  booking stayed cancelled and SSLCommerz accepted the refund.

## 8. The cron

`GET /api/cron/reminders`, called every few minutes by cron-job.org.

- It only works with the secret: `Authorization: Bearer <CRON_SECRET>`. The
  secret is at least 32 characters and is compared in a way that takes the same
  time whatever was guessed (so timing gives no hint). Without it: 401.
- Each run:
  1. a refund stuck in "being asked" for more than 10 minutes (the server stopped
     half-way) goes to an admin, never resent;
  2. "paid, no seat" payments without a refund get one;
  3. accepted refunds are checked with SSLCommerz until they are "refunded".
- Each part is safe to run twice. Batches are small so a run fits in a serverless
  function's time.
- The route is called "reminders" because M7 adds the reminder emails to it.

## 9. Payments to check (admin)

Everything about money runs by itself except these:

| Shown as | Why | Admin's choices |
|---|---|---|
| Marked risky | SSLCommerz's fraud check flagged the payment (this really happened at the M3a live gate) | **Accept payment** (the seat is booked if one is free, otherwise refunded) or **Refund** |
| Refund unclear | We don't know whether the money went back | **It was refunded** (after seeing it in the SSLCommerz panel) or **Send the refund again** (only after the panel shows no refund) |
| Refund refused | SSLCommerz said no to an automatic refund | **Send the refund again** |

"Send again" uses the same refund id and is never allowed for a booking that
still has its seat. Every button asks for confirmation first. The admin home page
shows "N payments need checking" when there are any.

## 10. Database changes

- One migration (`20261208150000_refunds`): the refund fields on Payment,
  `cancelledAt` and `cancelledBy` on Booking, and an index to find refunds by
  state quickly.
- Two rules the database keeps by itself (CHECK constraints): a cancelled booking
  must say when and by whom (the refund depends on it), and a refund state can't
  exist without its refund id.

## 11. Tests and checks

- **192 tests in 30 files** (56 more than M3a), plus typecheck, lint and build.
- New rule tests:
  - the 24-hour boundary to the millisecond, and tutor/admin always refunding;
  - the refund id saved **before** SSLCommerz is called, and kept the same on a
    retry;
  - a retry with a refund reference only asks for the status; "being asked",
    "needs review" and "refunded" are never sent again;
  - each kind of refund can only touch its own kind of payment;
  - cancel: only your own booking (or your class, or admin); not after the start;
    terms re-checked; refund before the booking changes; a clear no leaves the
    booking; an unclear answer cancels and flags;
  - an IPN for a cancelled booking: the booking untouched, the money refunded,
    the student emailed;
  - the cron: refused without the right secret; flags stuck refunds; refunds
    late payments; follows accepted refunds;
  - admin decisions, and that "send again" never touches a booked seat.
- **A race test on a real database** (Neon `test` branch): four cancels of the
  same paid booking at the same moment. SSLCommerz is asked **exactly once**.
  With the locks removed on purpose, it asked more than once in 2 of 3 runs. (A
  race depends on timing, so it doesn't fail every time without the locks; with
  them it has never failed.)
- **Mutation checks:** I broke each safety rule on purpose, one at a time (the
  24-hour line, the terms re-check, "a clear no keeps the booking", "never resend
  while being asked", "never resend when unclear", the payment-kind check, the
  fixed refund id, the automatic refund, the cron secret, the send-again guard);
  each time a test failed.
- **Against the real SSLCommerz sandbox** (scripted browser, throwaway accounts,
  24 checks, all passed): pay → cancel → refund accepted with a reference, My
  classes shows "Refund processing"; the late payment on a cancelled hold
  refunded automatically; a tutor cancel that SSLCommerz refused left the booking
  as it was; the "no refund" terms within 24 hours; the cron refused without the
  secret and checked two refunds with it; an admin closed an unclear refund and
  the student saw "Refunded".

### The live gate (passed 2026-12-23)

Run on the live site with throwaway accounts and real sandbox payments, after the
SSLCommerz sandbox came back from maintenance:

| Check | Result |
|---|---|
| A student pays, then cancels 2 days before | Told "৳500 back in full" first; SSLCommerz accepted the refund asked by the live server; My classes shows "Refund processing" |
| The tutor cancels a student's paid seat | Full refund accepted, whatever the time |
| A student pays, then cancels 20 hours before | Told "No refund" before confirming; cancelled, no money returned |
| Seats | The class went back to "3 of 3 left" |
| The cron | 401 with no secret and with a wrong one |

One payment in the first run didn't go through because the test script typed the
card number before SSLCommerz's page was ready. That was the script, not the app:
the seat stayed unpaid, as it should. The script was fixed and that part repeated.

Not proven by this gate: the last step to "Refunded" (the sandbox leaves refunds at
"processing"; our tests cover the step) and the arrival of the refund email (the
test accounts use made-up addresses).

### A problem the race test found (worth telling)

The first time the four-cancels test ran on GitHub's test machine (in the USA,
far from the database in Singapore), it failed: "transaction expired after 5000
ms". The lock worked. But the fourth cancel waited in the queue behind the other
three, and Prisma's default limit for one transaction is 5 seconds, waiting
included. The same could happen on the live site at a busy moment (many students
booking the last seats at once). Transactions now get up to 15 seconds (and up to
10 seconds to start), set once in `src/lib/db.ts`. A transaction that isn't
waiting still finishes in milliseconds. Lesson: a race test also tests how long
the losers wait, not only who wins.

## 12. Known limits

| Limit | Why it is acceptable |
|---|---|
| Sandbox refunds stay "processing" | The sandbox doesn't complete refunds; the code reads "refunded" when SSLCommerz sends it, and the step is tested |
| Going live needs a fixed server address | SSLCommerz's refund service only accepts registered IP addresses; Vercel has none by default. Named in the report |
| No admin page to find any booking and cancel it | The server function allows admins; the page comes with the M7 admin pages |
| Emails can fail | They are sent after the reply and only logged if they fail; the refund itself is already recorded and shown on My classes |

## 13. Likely questions

**Why not just mark the booking cancelled and refund later?** Then the database
would say "refunded" before any money moved. Money first means the database
never claims something SSLCommerz hasn't done.

**What if the server crashes between asking SSLCommerz and writing the answer?**
The refund stays "being asked". After 10 minutes the cron hands it to an admin.
It is never resent automatically, because SSLCommerz would accept the same refund
id again (we tested that).

**Can a student get a refund twice?** No: the payment row is locked while its
refund is claimed, a refund that was accepted is only ever checked, and an
unclear one waits for a person. The real-database test fires four cancels at once
and SSLCommerz is asked once.

**Can a late IPN undo a cancellation (the v1 bug)?** No: the confirm function
only moves a held or expired booking to confirmed. For a cancelled one it records
"paid, no seat" and refunds the money.

**Can someone call the cron to cause trouble?** Without the secret they get 401
and nothing runs. Even with it, every job is safe to run twice.

**Why can the tutor cancel?** For example, if a student can't attend or the class
must change. It always refunds in full, and the student is emailed.

**What if the tutor changes the time after students have paid?** They are told by
bell and email, and can cancel for a full refund until the class starts, even in the
last 24 hours. See section 14.

## 14. When the tutor changes the time (added 2026-12-23)

**The gap.** While checking the live site I shortened a class that a student had
already paid for. The app saved it and told nobody, and a student who could no
longer come would have got no refund in the last 24 hours. That was unfair, because
the change wasn't their choice.

**How it works now**

- **The booking keeps the time the student agreed to** (`agreedStartsAt`,
  `agreedEndsAt`), copied when the seat is held, just as the price is. If the class
  has a different time now, the tutor changed it (`timeChanged` in
  `src/server/booking/refund-rule.ts`).
- **Refund:** `refundOnCancel` says yes whenever the time was changed. If the tutor
  changes it back, the normal 24-hour rule applies again.
- **Telling students:** everyone with a seat gets a bell notification, written in the
  same transaction as the new time, so both are saved or neither. An email follows.
  A student who holds a seat but hasn't paid is told to check the new time first.
- **Never too late to cancel:** a class with seats taken can't be moved earlier to a
  time less than 24 hours away. Otherwise a tutor could make it start in two minutes.
  Moving it later is always allowed.
- **The tutor is warned first** on the edit page.

**Why copy the time instead of marking the class as "moved"?** A mark on the class
can't tell who booked before the change and who booked after it. The copy answers
that for each student, and it also notices when the time is changed back.

**What about a student who books at the same moment?** Booking and changing the
class take the same lock, so one waits for the other: the student either agreed to
the new time or is told about it. A test on a real database checks this with six
students booking during a change.

**Checks:** new rule tests, 12 of 12 rules broken on purpose were caught, the
real-database test, and a browser test of the whole path. On the live site
(2026-12-23, real sandbox payment): a student paid for a class 20 hours away and was
told "No refund"; the tutor's move to one hour from now was refused, and a move two
hours later was saved; the student was told, then cancelled, and SSLCommerz accepted
the full refund.

**Known limit:** if a class is shortened in the 15 minutes before it starts, someone
already in the video room can stay until the old end time, because Daily's room end
is only ever moved later.

