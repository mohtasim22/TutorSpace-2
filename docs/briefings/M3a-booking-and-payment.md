# M3a · Booking & payment — defence briefing

Plain-words notes on what M3a builds, how it works and why, so each part can be
explained to the examiners. A technical word is explained the first time it
appears. This file grows stage by stage (3a–3e) and is finished at the M3a gate.

**In one line (when M3a is done):** a student books a seat in a class, the seat
is held for 15 minutes while they pay through SSLCommerz, and the booking is
confirmed only after our server has asked SSLCommerz itself whether the payment
is real.

---

## 1. The tables (stage 3a)

| Table | Holds | Notes |
|---|---|---|
| `Booking` | which class, which student, **status**, the price, when the hold ends (`holdExpiresAt`), when it was confirmed | One student's seat in one class |
| `Payment` | which booking, our transaction id (`tranId`), the amount, status, the gateway's ids (`valId`, `bankTranId`) | One row **per trip** to the payment page |
| `phone` on the user | the student's phone number | SSLCommerz requires one. Asked once, at the first booking; never shown to others |

- **Booking states:** `HELD` (seat kept for 15 minutes while paying) →
  `CONFIRMED` (paid) → `COMPLETED` (class over). Or `CANCELLED` / `EXPIRED`,
  which free the seat. There is no "waiting for the tutor" state: in v2 a paid
  seat is a confirmed seat.
- **The price is copied onto the booking** when the student books. If the
  tutor changes the class price later, a student who already booked still
  pays, and is refunded, what they agreed to.
- **Why a separate Payment table and not just fields on the booking?** A
  student whose card fails tries again. Each try needs a new transaction id
  (SSLCommerz refuses a reused one). If the answer about the *first* try
  arrives late, it still finds its booking through its own Payment row, so no
  real payment is ever lost. The Payment rows are also the "payment history"
  that stops a class from being deleted.
- **Payment states:** `STARTED` (payment page opened), `PAID` (valid and the
  booking is confirmed), `PAID_NO_SEAT` (valid, but the seat had gone: it will
  be refunded automatically in M3b), `RISKY` (valid, but SSLCommerz marked it
  risky: not confirmed, checked in M3b).

## 2. Rules the database enforces by itself

Even a bug in our code cannot break these, because the database refuses the
write:

| Rule | How |
|---|---|
| A student has at most **one active seat** per class | A *partial unique index*: "no two bookings with the same class and student **while** the status is HELD or CONFIRMED". Old cancelled or expired bookings don't count, so a student whose hold ran out can book again |
| Price and amount at least ৳10 | CHECK rules (SSLCommerz's minimum) |
| Transaction id: unique, at most 30 characters | Unique column of length 30 (SSLCommerz's limit) |
| Nothing with bookings or payments disappears | Deleting a class or a student that has bookings, or a booking that has payments, is *restricted* (refused) |

These were tested on a throwaway database: each bad row was refused and each
good one accepted.

## 3. Counting seats, and the hold that ends by itself

- **Seats taken = paid bookings + holds whose 15 minutes haven't run out.**
- A hold is never "timed out" by a background job to free its seat. The
  counting simply ignores a hold once its end time has passed. So a seat comes
  free at exactly the right moment, even if no job runs. (A cleanup job will
  later mark old holds as EXPIRED, but only for tidiness.)
- This one definition lives in one function (`seatsTaken`) and is used
  everywhere seats are counted.

## 4. The class lock: why two people can't take the last seat

- **The problem (a "race"):** two students press Book at the same moment for
  the last seat. Both count "1 seat left", both book, and the room is
  over-full. Version 1 had this bug.
- **The fix:** before counting, the server **locks the class row** inside a
  *transaction* (a group of database steps that happen all together or not at
  all). The lock is `SELECT … FOR UPDATE`: the second request has to wait until
  the first one has finished counting and booking, and then it counts again and
  sees "Full".
- **Checked on the real database:** two transactions locked the same class; the
  second waited about 2.3 seconds until the first one finished, and only then
  counted.
- **Stage 3a already uses the same lock for the tutor:**
  - **Room limit:** a tutor can't lower the room limit below the seats already
    taken ("3 seats are already taken, so the room limit can't be lower
    than 3."). The count and the save happen under the lock, so a booking
    can't slip in between.
  - **Delete:** a class with taken seats can't be deleted ("Students have
    booked this class…"), and a class with **any** payment, even a failed or
    refunded one, is never deleted ("…kept for the record"). Unpaid holds
    that ran out are removed with the class, since nothing about them needs
    keeping.
  - Both still respect the M2 lock: nothing changes after the class starts.

## 5. Tests and checks so far

- **67 rule tests** (6 new in 3a, 2 rewritten), plus typecheck, lint and build,
  on every push.
- New tests: the room limit below seats taken is refused **after** the lock is
  taken; the seat count includes only paid seats and unexpired holds; delete is
  refused for taken seats and for payment history; unpaid holds are removed
  before the class.
- **Mutation checks:** I removed the room-limit check, the seats check, the
  payments check and the lock one at a time; each time a test failed.
- **Hands-on (laptop):** a class was created, its room limit edited from 5 to 3
  and then deleted, through the real pages and database.

### A problem found while doing 3a (worth telling)

The "one active seat" rule was first written as `status IN ('HELD',
'CONFIRMED')`. PostgreSQL stores the same rule in another form
(`status = ANY (ARRAY[…])`). Prisma (the tool that turns our schema file into
database changes) compares the two as text, saw a difference, and would have
created a new "drop and rebuild the index" migration every time. The rule is now
written exactly the way PostgreSQL stores it, and Prisma confirms the schema
file and the database match. Lesson: a database change is checked against a
real database, not only on paper.

## 6. Known limits so far

| Limit | Why it is acceptable now |
|---|---|
| No booking pages yet | Stages 3b–3e |
| Cancel and refunds | M3b |
| `COMPLETED` is never set yet | Set after the class ends (M4/M7) |

## 7. Likely questions

**"Why not just check 'seats left' in the page before booking?"**
The page can be out of date, and two people can look at the same moment. The
only safe check is on the server, under a lock, in the same transaction as the
booking.

**"What if a student never pays?"**
Their hold stops counting after 15 minutes, so the seat is free again at once.

**"Why can't a tutor delete a class nobody has paid for, if some holds expired?"**
They can: expired, unpaid holds are deleted with the class. Only taken seats
(paid, or a hold still running) and payment records block a delete.
