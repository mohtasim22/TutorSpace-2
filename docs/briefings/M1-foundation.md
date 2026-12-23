# M1 · Foundation — defence briefing

Plain-words notes on what M1 built, how it works and why, so each part can be
explained to the examiners. A technical word is explained the first time it
appears.

**In one line:** M1 built the empty but secure house. There is one web app with
a database, a design, login for three roles, a guard on every private page,
automatic checks on every change, and a working test payment account. Classes,
bookings and payments come in M2 and later.

---

## 1. One app, not two

A common way to build a site like this is two programs: an API and a separate
website that talk over HTTP and are deployed separately. TutorSpace is **one
Next.js 16 app**.

- Pages and the server code they call live in the same project. A page calls a
  server function directly instead of sending a web request to another program.
- Every business rule lives in `src/server/`, one folder per feature. Each file
  there starts with `import "server-only"`, which makes the build fail if
  browser code ever tries to import it. So rules cannot leak to the browser by
  mistake.
- TypeScript runs in strict mode, so many mistakes are caught before the code
  runs.

**Why:** one place for each rule, one deploy, and no API layer that could
disagree with the website. This also supports the thesis idea of one record per
class with one access check.

## 2. Database: PostgreSQL on Neon, through Prisma

- **Neon** hosts PostgreSQL in Singapore, the region closest to Bangladesh.
  Vercel runs our server code in Singapore too (`sin1`), so the two are close.
- **Prisma** describes the tables in one file (`prisma/schema.prisma`) and turns
  each change into a *migration*: a numbered SQL file that is kept in git and
  applied in order.
- **Two connection addresses.** A *pooled* address, which shares a few
  connections between many short requests, is used by the app. A *direct*
  address is used for migrations.
- **Database branches** are copies of the database:

  | Branch | Used by |
  |---|---|
  | `main` | the live site |
  | `dev` | the laptop and Vercel previews |
  | `test` | the automatic checks (CI) |

  Tests and experiments never touch real data.
- **Explicit `select` everywhere:** every read names the fields it returns, so a
  password hash or a private email can never leak by accident.

## 3. The Chalkboard design

A dark green "board" with chalk-white text and one chalk-yellow main action per
screen.

- The colours are design tokens (`bg-band`, `text-primary` and so on), defined
  once in `globals.css`, so every screen stays consistent.
- Fonts: Bricolage Grotesque for headings, Hanken Grotesk for everything else.
- Every button is at least 44 px tall, the usual minimum touch size for phones.
- The full rules are in [`DESIGN.md`](../DESIGN.md).

## 4. Hosting and deploys

- The code is on GitHub. Vercel builds and publishes it on every push to `main`.
- Each deploy first runs `prisma migrate deploy`, which applies any new
  migrations to the live database. Then it builds the site. If a migration
  fails, the old version stays live.
- **Secrets** (database passwords, login secret, Google and SMTP keys, the
  SSLCommerz store password) live only in environment variables: `.env` on the
  laptop and Vercel's encrypted settings online. `.env` is never committed. No
  secret is ever put in a `NEXT_PUBLIC_` variable, because those are copied into
  the browser.

## 5. Login (Better Auth)

### Email and password (Stage 4a)
- Passwords are stored only as *hashes*: a one-way scramble that can be checked
  but not reversed. The minimum length is 8.
- A person picks **student** or **tutor** on the sign-up page. **The server
  checks the choice:** a database hook runs for every new account and refuses
  any other role. A hand-made request asking for ADMIN gets
  `role_not_allowed`. This was tested on the live site.
- Nobody can change their own role or account status through the login system.
  A second hook removes those fields from every self-service update.
- **A cookie with its own name:** if the cookie used during Google sign-in had the
  same name as the session cookie, signing in with Google could log the person
  out. So it has its own name.

### Continue with Google (Stage 4b)
- Google never creates an account by itself. Only the sign-up page can, because
  that is where the role is chosen. The choice travels through Google and back
  inside the sign-in *state*, a small piece of data Google returns unchanged.
- Google always shows its account picker, which is useful on shared laptops.
- **Account takeover is prevented.** A Google login is joined to an existing
  email account only if that email has been proven. Otherwise someone could make
  a Google account with another person's address and walk into their TutorSpace
  account.

### Password reset and rate limits (Stage 4c)
- "Forgot password" emails a one-time link that works for 1 hour. Mail is sent
  with Nodemailer through Gmail SMTP.
- The reply is the same whether or not the email has an account, and it takes
  the same time because the email is sent in the background. So nobody can use
  the form to find out who has an account.
- A new password signs the account out on every device, in case someone else
  knew the old one. Opening the emailed link also proves the address, so the
  email is marked verified.
- **Rate limits:** sign-in, sign-up and reset requests are limited per IP
  address, for example 3 tries in 10 seconds for sign-in. This slows down
  password guessing. The counts are kept in the database, because each
  serverless function has its own memory and would forget them. Tested live: the
  4th reset request in a minute gets "Too many requests" (HTTP 429).
- **Decision:** no email check at sign-up, to keep sign-up quick. A password
  reset verifies the email instead.

### Admin accounts (Stage 4d)
- ADMIN can never be chosen on a form. It is set only by
  `npm run seed:admin`, which needs the database password.
- A new admin is created **without a password** and sets one through "Forgot
  password". So no password is typed into a terminal, and only the real owner of
  the address can use the account.
- The script prints which database it changed (the host name only), so the live
  database cannot be changed by mistake. Running it twice changes nothing new: it
  is *idempotent*.

## 6. One guard for every private page (Stage 5)

- Three areas, `/student`, `/tutor` and `/admin`, each with the Chalkboard
  header.
- **`requireRole()`** is one server function that every private page calls
  first:

  | Situation | Result |
  |---|---|
  | not signed in | sign-in page |
  | account suspended | "Your account is paused" page |
  | wrong role | that person's own area |
  | otherwise | the page shows |

- The role comes from the database, never from the browser. Hiding links in the
  browser protects nothing, because anyone can type `/admin` into the address
  bar.
- **The layout and each page both check.** Next.js reuses a layout when you move
  between pages without running it again, so a check only in the layout could be
  skipped. Functions that return private data, such as the admin numbers, check
  again inside themselves.
- **Speed:** the session is read once per request (React `cache()`), however
  many places check.
- **Times:** the greeting uses the hour in Asia/Dhaka. Times are stored in UTC
  and always shown in Bangladesh time.
- **Known behaviour:** a signed-out visitor first receives a plain "Loading…"
  frame and then a redirect to `/sign-in`, so the browser shows status 200
  rather than a redirect code. This comes from how Next.js streams pages. No
  private content is sent; this was checked on the live site.

## 7. Tests and automatic checks (Stage 6)

- **Nine rule tests** (Vitest):
  - where each role lands;
  - the Dhaka-time greeting, including 12:30 am in Dhaka while it is still the
    evening before in UTC;
  - the page guard: not signed in, right role, wrong role, suspended.
- **The guard tests use mocks:** stand-ins for the session lookup, request
  headers and redirect. The guard's own code is the real code.
- **The tests can fail.** Removing the suspended check from the guard made a
  test turn red. A test that never fails proves nothing.
- **CI (continuous integration):** GitHub Actions runs on every push, on a clean
  Linux machine:
  1. install;
  2. migrations, on the Neon `test` branch;
  3. typecheck;
  4. lint;
  5. tests;
  6. build.

  The commit then shows a green tick or a red cross. The test database
  addresses are GitHub secrets. The login secret is made fresh and random for
  each run, so no secret is written in the code.
- **Lessons from building it:**
  - CI caught a lockfile that only worked with the laptop's older npm. The
    laptop and CI now use the same npm (11.21.3).
  - Check the test count, not only the colour. CI was green while one test file
    was skipped because its name lacked `.test`.

## 8. Payments: step zero (SSLCommerz sandbox)

- SSLCommerz is the Bangladeshi gateway for cards, bKash, Nagad and Rocket. The
  *sandbox* is its practice copy: test cards and fake money.
- Our own sandbox store is registered. Its Store ID and Store Password are
  server secrets.
- `npm run check:sslcommerz` proves they work. It opens a ৳10 payment session
  (the gateway's minimum) with made-up customer details and never pays it. Wrong
  credentials get the gateway's own "Store Credential Error".
- The gateway address is a setting (`SSLCOMMERZ_BASE_URL`). Going live means
  changing settings, not code.

## 9. Known limits (honest list)

| Limit | Why it is acceptable now |
|---|---|
| Private pages answer 200, then redirect | How Next.js streams pages; no private content is sent |
| A high-severity npm advisory remains in a library (`effect`) used by Prisma's config loading | Prisma's own tools load it; it never handles user input. The only fix offered is going back to Prisma 6. Recheck when Prisma updates. |
| No email check at sign-up | A deliberate choice; reset verifies the email |
| SSLCommerz refunds need a fixed public IP when live | Vercel functions have no fixed IP by default; the thesis uses the sandbox |

## 10. Likely questions

**"What stops a student opening the admin page?"**
The server runs `requireRole("ADMIN")` before anything is drawn. It finds the
role STUDENT in the database and sends the student to `/student`. A test checks
this on every push.

**"Can someone sign up as an admin?"**
No. The server hook refuses any role except student or tutor. Admins are made
only by a script that needs the database password.

**"Where are the passwords and keys?"**
User passwords exist only as hashes. Service keys exist only in environment
variables, never in the code, in git or in the browser.

**"How do you know it works?"**
- 9 rule tests and a full build run on every push.
- Migrations are tried on a separate test database first.
- The live checks were done by hand at the M1 gate.

**"Why one app instead of a separate API and website?"**
One place for every rule and one deploy, with no API in between that could
disagree with the website. It is the base for the thesis idea: one record per
class and one access check.
