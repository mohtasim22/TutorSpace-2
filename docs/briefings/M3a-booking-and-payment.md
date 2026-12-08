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

## 5. The class page and booking a seat (stage 3b)

- **`/classes/<id>`** is open to anyone. It shows the course, the time in
  Bangladesh time, the tutor, the price and **"2 of 5 left"**, or **Full**.
  The same public rule as M2 applies: only an approved tutor's class, in an
  active course, that hasn't started. Anything else is "not found". Each class
  on a tutor's public page now links here.
- **One yellow button, chosen by the server** for the person looking:

  | Who | Sees |
  |---|---|
  | Not signed in | **Sign in to book**, which brings them back to this class after signing in |
  | Tutor, admin, or suspended account | "Only student accounts can book a seat." |
  | Student with a paid seat | **Booked** |
  | Student with a running hold | **Seat held** until 6:15 pm |
  | Anyone else, room full | "Every seat is taken." |
  | Student, seats left | **Book a seat** (with the phone field the first time) |

  This only decides what to *show*. Pressing the button runs every check
  again on the server.
- **Booking a seat** (`holdSeat`) happens in one transaction, in this order:
  1. lock the class row (§4);
  2. the class must be visible to the public and not started;
  3. one active seat each: a paid seat refuses a second booking; a running
     hold is returned as it is (a double click doesn't make two bookings or
     a longer hold); the student's own hold that ran out is marked EXPIRED;
  4. count the seats taken; if the room is full, refuse;
  5. create the booking: HELD, price copied, hold ending 15 minutes from now.
- **The phone number** (SSLCommerz requires one) is asked only the first
  time. People type it in many ways ("01712-345678", "+880 1712 345678"); it is
  checked as a Bangladeshi mobile number and saved one way (`01712345678`). It is
  saved **in the same transaction** as the hold, so a refused booking saves
  nothing.
- **"Sign in to book" without an open redirect.** The sign-in link carries
  `?next=/classes/<id>`. Anyone can write that address, so the server only
  follows a path on our own site. `https://evil.site`, `//evil.site` and
  `/\evil.site` are ignored and the person goes to their home page. (An *open
  redirect* is a site that can be made to forward visitors to any other site,
  a common trick in phishing.)

## 6. Paying with SSLCommerz (stage 3c)

- **SSLCommerz** is a Bangladeshi payment gateway (cards, bKash, Nagad, Rocket,
  bank). We use its *sandbox*, a test copy where no real money moves.
- **Our own small client** (`src/server/payments/sslcommerz.ts`), no SDK: two
  calls with plain `fetch`, and every answer is checked with Zod (a list of the
  fields we expect and their types) before any of it is used.
- **Book a seat goes straight to the payment page:**
  1. the seat is held (stage 3b);
  2. a **Payment** row is saved with a new transaction id (`tran_id`, "TS" + 26
     random characters, under the gateway's limit of 30) **before** SSLCommerz is
     called, so anything SSLCommerz later says about it finds its booking;
  3. SSLCommerz is asked for a payment page with the price in taka, our return
     addresses and the student's name, email and phone;
  4. the student is sent there, but only if the address really is
     `https://…sslcommerz.com`.
- If the page can't be opened, the seat stays held and the class page offers
  **Pay ৳500** again while the hold lasts. Each try gets a new `tran_id`.
- **Secrets:** the store id and password are server settings, never sent to the
  browser and never in a `NEXT_PUBLIC_` variable.
- **Found in the sandbox:** a double quote in a name (`"`) makes SSLCommerz fail
  with an error and an empty answer. Names are now sent without double quotes,
  and a test covers it. (The "couldn't open the page" path worked correctly the
  first time this happened.)

## 7. Confirming a payment: one function, and only SSLCommerz's word (stage 3d)

- **The problem:** after paying, two messages arrive, in any order: the
  student's **browser** comes back to our return address, and SSLCommerz's
  **server** calls our IPN address (*Instant Payment Notification*: a message
  sent server to server, so it arrives even if the student closes the browser).
  Both are just web requests. **Anyone could send one with made-up fields.**
- **The rule:** nothing in those requests is believed. Both call the same
  function, `confirmPayment(val_id)`, which takes only the `val_id` and asks
  SSLCommerz's **Validation API** what it means. A booking is confirmed only if
  the answer is `VALID` (or `VALIDATED`, meaning "already checked once"), the
  `tran_id` is one we created, the amount is exactly the booking's price and the
  currency is BDT.
- **Then, under the class lock** (the same lock as booking a seat):
  - this payment already handled? → change nothing (*idempotent*: doing it twice
    has the same effect as doing it once). The second of the two messages lands
    here;
  - SSLCommerz marked it risky? → recorded, **not** confirmed, for an admin;
  - the booking is cancelled, already paid, finished, or the class has started?
    → never changed; the payment is recorded as **"paid, no seat"** and refunded
    in M3b;
  - the hold is still running → **CONFIRMED**;
  - **late payment** (after the 15 minutes; SSLCommerz's page has no time limit
    we can set): confirmed if a seat is still free, otherwise "paid, no seat".
    If the student booked again meanwhile and hasn't paid that new hold, the
    paid booking takes its place.
- **A failed or cancelled payment** changes nothing; the student is shown "The
  payment wasn't completed" and can pay again while the hold lasts.
- **The IPN always answers a plain "OK"**, whatever happened, so a caller learns
  nothing about our records.

## 8. My classes and who booked (stage 3e)

- **Students:** a **My classes** page (and the next three on their home page):
  Booked, Seat held (with "Pay now"), Finished, Refund due, or Payment being
  checked. A hold that simply ran out unpaid is not listed.
- **Tutors:** each class on the course page shows "2 of 5 taken", how many seats
  are being paid for right now, and the **names** of the students who paid
  (never their email or phone).
- The home page now says booking and paying are open.

## 9. Tests and checks so far

- **136 tests in 23 files**, plus typecheck, lint and build, on every push.
- **3a:** the room limit below seats taken is refused **after** the lock is
  taken; the seat count includes only paid seats and unexpired holds; delete is
  refused for taken seats and for payment history; unpaid holds are removed
  before the class.
- **3b:** the hold locks the class first; refuses a started class (from the
  exact start), a full room, a second paid seat; gives away the last seat;
  returns the same hold on a double click; tidies the student's own expired hold;
  the phone is asked once, checked, and saved only with a successful hold; the
  class page shows only public classes; `?next` never leads off the site.
- **The seat-race test (the key one).** It runs on a real database, the Neon
  `test` branch (never live data), on every push. It makes a 3-seat class and
  10 students, and all 10 ask for a seat **at the same moment**. Exactly 3 get
  one and 7 are told "full". **With the lock removed on purpose, all 10 got a
  seat**: the overbooking bug of v1. So the test proves the lock is what
  prevents it. The test removes everything it made.
- **3c–3e:** the gateway client sends the right fields, refuses a page address
  that isn't SSLCommerz, removes double quotes, and treats every unclear answer as
  "not paid"; a payment starts only for the student's own unexpired hold, and its
  Payment row is saved before the gateway is called; the confirm function trusts
  only the Validation API, checks amount and currency, is idempotent, never
  touches a cancelled booking, never confirms a risky payment, and handles late
  payments; the return address and the IPN pass only the `val_id` on; the lists
  show only the signed-in student's bookings and only students' names to tutors.
- **Two more real-database race tests** (Neon `test` branch):
  - the IPN and the browser confirming **at the same moment**: confirmed once,
    the other sees "already done". **With the lock removed on purpose, both
    went ahead** and the test failed;
  - a late payment and a new booking racing for the **last seat**: exactly one
    of them gets it, the other is "full" or "paid, no seat" (to be refunded).
- **Mutation checks:** I removed the room-limit check, the seats check, the
  payments check, the lock (in booking and in confirming), the SSLCommerz address check, the VALID check and the hold-expiry check one at a time; each time a test failed.
- **Hands-on:** 3a on the laptop (a class created, its room limit edited from 5
  to 3, then deleted). 3b in a scripted browser with throwaway accounts: a
  visitor sees "1 of 1 left" and Sign in to book; a student is asked for a phone
  number, a bad one is refused, the seat is held and the room shows Full; a
  second student sees "Every seat is taken", signs in from the class and comes
  back to it; when the first hold runs out the second student gets the seat; a
  `?next` to another site is ignored; a tutor gets no Book button.
  3c–3e against the **real SSLCommerz sandbox**: booking opened its payment page
  ("PAY 500 BDT"); closing it came back with "not completed" and Pay again; paying
  with the sandbox test card came back **Booked**, with the booking CONFIRMED and
  the payment PAID in the database; posting the same `val_id` to the IPN
  afterwards changed nothing; a made-up IPN got the same "OK"; My classes, the
  student home and the tutor's list all showed the booking.

### The gate on the live site (2026-12-08)

A script drove a real browser on https://tutor-space-gules.vercel.app with
throwaway accounts; the admin (me) approved the test tutor by hand.

| Check | Result |
|---|---|
| Tutor makes a 2-seat class at ৳500; visitors see "2 of 2 left" | Passed |
| Student A books → the SSLCommerz sandbox page opens | Passed |
| A pays with the test card → back on the class page, "Payment received. Your seat is booked." and Booked in My classes | Passed |
| Student B pays, but the browser's way back to our site is **blocked**, so only SSLCommerz's own message (the IPN) can reach us | The IPN arrived and was checked with the Validation API: B's booking changed to "Payment being checked" |
| The class shows **Full** to visitors | Passed |
| The tutor sees "2 of 2 taken (1 being paid for) · Gate Student A" | Passed |
| A made-up IPN gets the same plain "OK" and changes nothing | Passed |

**What happened with B (worth telling):** SSLCommerz answered "valid, but
risky" (its own fraud flag, `risk_level` 1), most likely because the same test
card paid twice within a few minutes. Our rule is that a risky payment is never
confirmed by itself, so B was not given the seat; the hold simply ran out after
15 minutes. In M3b the admin reviews such payments and accepts or refunds them.
So the live gate proved two things at once: the IPN really reaches the live
site, and the server does not trust a payment just because money moved.

### A problem found while doing 3a (worth telling)

The "one active seat" rule was first written as `status IN ('HELD',
'CONFIRMED')`. PostgreSQL stores the same rule in another form
(`status = ANY (ARRAY[…])`). Prisma (the tool that turns our schema file into
database changes) compares the two as text, saw a difference, and would have
created a new "drop and rebuild the index" migration every time. The rule is now
written exactly the way PostgreSQL stores it, and Prisma confirms the schema
file and the database match. Lesson: a database change is checked against a
real database, not only on paper.

## 10. Known limits so far

| Limit | Why it is acceptable now |
|---|---|
| "Paid, no seat" and risky payments are recorded but not yet refunded or reviewed | M3b (refunds, admin check) |
| The IPN can't reach a laptop | It works on the live site (proved at the gate); locally the browser's return confirms. Both call the same function |
| No email when a booking is confirmed | Notifications come in M7 |
| Sign-up doesn't bring you back to the class (only sign-in does) | A new student lands on their home page and finds the class again; small, can be added later |
| Cancel and refunds | M3b |
| `COMPLETED` is never set yet | Set after the class ends (M4/M7) |

## 11. Likely questions

**"Why not just check 'seats left' in the page before booking?"**
The page can be out of date, and two people can look at the same moment. The
only safe check is on the server, under a lock, in the same transaction as the
booking.

**"What if a student never pays?"**
Their hold stops counting after 15 minutes, so the seat is free again at once.

**"Why can't a tutor delete a class nobody has paid for, if some holds expired?"**
They can: expired, unpaid holds are deleted with the class. Only taken seats
(paid, or a hold still running) and payment records block a delete.

**"Two students click Book for the last seat at the same moment. What happens?"**
The first one to reach the database locks the class row. The second waits,
then counts again, sees the room is full and is told "Sorry, this class is full."
The seat-race test does exactly this with 10 students, on a real database.

**"Why ask for a phone number?"**
SSLCommerz requires one for every payment. It is asked once, checked as a
Bangladeshi mobile number, and never shown to tutors or other students.

**"What stops someone faking a payment by posting to your return or IPN address?"**
Nothing they post is believed. Only the `val_id` is taken, and our server asks
SSLCommerz's Validation API (with our secret store password) what it means. A
made-up `val_id` comes back "not valid", and nothing changes.

**"The IPN and the browser both arrive. Does the student get confirmed twice?"**
No. Both call the same function under the same lock; the second one finds the
payment already handled and changes nothing. A real-database test sends both at
the same moment.

**"What if the payment arrives after the 15-minute hold?"**
If a seat is still free, the booking is confirmed anyway. If the room filled up
meanwhile, the payment is recorded as "paid, no seat" and refunded in full (M3b).
