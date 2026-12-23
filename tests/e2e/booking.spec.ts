import { neon } from "@neondatabase/serverless";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// The whole path of the platform in a real browser, against the test database and the fake
// SSLCommerz (see playwright.config.ts):
//   1. a tutor signs up, an admin approves them, the tutor makes a course and a class;
//      a student books a seat, pays on the payment page, and the seat is confirmed; the class
//      then shows on both home pages, the schedules, earnings and the lists;
//   2. the tutor changes the class's time; the student is told and offered a full refund;
//   3. every page fits a phone screen (390 px), for each kind of user;
//   4. an admin cancels the booking, the money goes back, and the refund finishes.
// It makes its own e2e-*@example.com accounts and removes them (and only them) before and after.

const sql = neon(process.env.TEST_DATABASE_URL!);
const stamp = Date.now().toString(36);
const PASSWORD = `E2e-${Math.random().toString(36).slice(2)}-x9`;
const TUTOR = `E2E Tutor ${stamp}`;
const COURSE = `E2E course ${stamp}`;
const CLASS = `E2E class ${stamp}`;
const PHONE = { width: 390, height: 844 };

type Person = { context: BrowserContext; page: Page; id: string };
const state: {
  tutor?: Person;
  student?: Person;
  admin?: Person;
  tutorProfileId?: string;
  courseId?: string;
  classId?: string;
} = {};

// Bangladesh time, as typed into a date-and-time box (Dhaka is UTC+6 all year).
const dhakaInput = (date: Date) => new Date(date.getTime() + 6 * 3600_000).toISOString().slice(0, 16);

async function removeTestData() {
  const users = `e2e-%@example.com`;
  await sql.transaction([
    sql`delete from payment where "bookingId" in (select b.id from booking b join "user" u on u.id = b."studentId" where u.email like ${users})`,
    sql`delete from booking where "studentId" in (select id from "user" where email like ${users})`,
    sql`delete from "classSlot" where "tutorId" in (select t.id from "tutorProfile" t join "user" u on u.id = t."userId" where u.email like ${users})`,
    sql`delete from course where "tutorId" in (select t.id from "tutorProfile" t join "user" u on u.id = t."userId" where u.email like ${users})`,
    // Sessions, notifications and the tutor profile go with the account (cascade).
    sql`delete from "user" where email like ${users}`,
  ]);
}

// The sign-up form is rate-limited (3 tries in 10 seconds from one address), so sign-ups wait
// their turn.
let lastSignUp = 0;
async function signUp(browser: Browser, name: string, role: "STUDENT" | "TUTOR"): Promise<Person> {
  const wait = lastSignUp + 11_000 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastSignUp = Date.now();
  const email = `e2e-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@example.com`;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-up");
  await page.locator(`input[name=role][value=${role}]`).check({ force: true });
  await page.fill("#name", name);
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-up"));
  const [{ id }] = await sql`select id from "user" where email = ${email}`;
  return { context, page, id: id as string };
}

// A page fits the phone if nothing makes it wider than the screen. Wide tables may scroll
// inside their own box; the page itself must not scroll sideways.
async function expectFitsPhone(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const result = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const tooWide: string[] = [];
    if (document.documentElement.scrollWidth > width) {
      for (const element of document.querySelectorAll("body *")) {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || box.right <= width + 1) continue;
        // Inside a box that scrolls sideways on purpose: fine.
        let parent = element.parentElement;
        let scrolls = false;
        while (parent && parent !== document.body) {
          if (["auto", "scroll"].includes(getComputedStyle(parent).overflowX)) scrolls = true;
          parent = parent.parentElement;
        }
        if (!scrolls) tooWide.push(`${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)} (${Math.round(box.right)}px)`);
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, width, tooWide: tooWide.slice(0, 5) };
  });
  expect(result.scrollWidth, `${path} is wider than the phone: ${result.tooWide.join("; ")}`).toBeLessThanOrEqual(result.width);
}

test.describe.serial("booking, phone layout and refund", () => {
  test.beforeAll(removeTestData);
  test.afterAll(async () => {
    for (const person of [state.tutor, state.student, state.admin]) await person?.context.close();
    await removeTestData();
  });

  test("a tutor is approved, makes a class, and a student books and pays", async ({ browser }) => {
    await test.step("the tutor signs up and sends a profile for approval", async () => {
      state.tutor = await signUp(browser, TUTOR, "TUTOR");
      const t = state.tutor.page;
      await t.goto("/tutor/profile/edit");
      await t.fill("#displayName", TUTOR);
      await t.fill("#headline", "Physics for HSC students");
      await t.fill("#bio", "An account made by the automatic browser test. It is removed when the test ends.");
      await t.fill("#qualification", "Test account");
      await t.locator("input[name=subjects][value=Physics]").check({ force: true });
      await t.getByRole("button", { name: "Send for approval" }).click();
      await expect(t.getByText("Profile saved.")).toBeVisible();
      const [profile] = await sql`select id, status from "tutorProfile" where "userId" = ${state.tutor.id}`;
      expect(profile.status).toBe("PENDING");
      state.tutorProfileId = profile.id as string;
    });

    await test.step("an admin approves the tutor", async () => {
      // Admin accounts can't be made from the site; the test promotes its own account.
      state.admin = await signUp(browser, `E2E Admin ${stamp}`, "STUDENT");
      await sql`update "user" set role = 'ADMIN' where id = ${state.admin.id}`;
      const a = state.admin.page;
      await a.goto("/admin/tutors");
      await a.getByRole("link", { name: new RegExp(TUTOR) }).click();
      await a.getByRole("button", { name: "Approve" }).click();
      await expect(a.getByText("Approved. The tutor has been emailed.")).toBeVisible();
    });

    await test.step("the tutor makes a course and a class three days from now", async () => {
      const t = state.tutor!.page;
      await t.goto("/tutor/courses/new");
      await t.fill("#title", COURSE);
      await t.locator("input[name=subject][value=Physics]").check({ force: true });
      await t.fill("#description", "Made by the automatic browser test.");
      await t.getByRole("button", { name: "Create course" }).click();
      await t.waitForURL(/\/tutor\/courses\/[0-9a-f-]{36}\?saved=1$/);
      state.courseId = new URL(t.url()).pathname.split("/").pop()!;

      await t.goto(`/tutor/courses/${state.courseId}/classes/new`);
      await t.fill("#title", CLASS);
      await t.fill("#description", "Forces and motion.");
      await t.fill("#startsAt", dhakaInput(new Date(Date.now() + 3 * 86_400_000)));
      await t.fill("#durationMinutes", "60");
      await t.fill("#capacity", "2");
      await t.fill("#priceBdt", "500");
      await t.getByRole("button", { name: "Create class" }).click();
      await expect(t.getByText(CLASS).first()).toBeVisible();
      const [row] = await sql`select id from "classSlot" where "courseId" = ${state.courseId}`;
      state.classId = row.id as string;
    });

    await test.step("a student books a seat and pays on the payment page", async () => {
      state.student = await signUp(browser, `E2E Student ${stamp}`, "STUDENT");
      const s = state.student.page;
      await s.goto(`/classes/${state.classId}`);
      await expect(s.getByText("2 of 2 left")).toBeVisible();
      await s.fill("#phone", "01712 345678");
      // Booking holds the seat and goes straight to the payment page.
      await s.getByRole("button", { name: "Book a seat" }).click();
      await s.waitForURL(/localhost:4010\/pay\//);
      await expect(s.getByText("Fake SSLCommerz (test only)")).toBeVisible();
      await s.getByRole("button", { name: "Pay now" }).click();
      await s.waitForURL(new RegExp(`/classes/${state.classId}\\?payment=paid$`));
      await expect(s.getByText("Payment received. Your seat is booked.")).toBeVisible();
    });

    await test.step("the database agrees: one confirmed booking, one paid payment", async () => {
      const rows = await sql`select b.status as booking, p.status as payment, p."amountBdt" as amount
        from booking b join payment p on p."bookingId" = b.id where b."classId" = ${state.classId}`;
      expect(rows).toEqual([{ booking: "CONFIRMED", payment: "PAID", amount: 500 }]);
    });

    await test.step("the student can open the course space; the tutor sees who booked", async () => {
      const s = state.student!.page;
      await s.goto(`/courses/${state.courseId}`);
      await expect(s.getByRole("heading", { name: COURSE })).toBeVisible();
      const t = state.tutor!.page;
      await t.goto(`/tutor/courses/${state.courseId}`);
      await expect(t.getByText(`E2E Student ${stamp}`)).toBeVisible();
    });

    await test.step("the class shows on the home pages, schedules, lists and earnings", async () => {
      const s = state.student!.page;
      await s.goto("/student");
      await expect(s.getByRole("region", { name: "Next class" })).toContainText(CLASS);
      const [{ week }] = await sql`select to_char("startsAt" at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as week
        from "classSlot" where id = ${state.classId}`;
      await s.goto(`/student/schedule?week=${week}`);
      await expect(s.getByRole("link", { name: new RegExp(CLASS) })).toBeVisible();
      await s.goto("/student/courses");
      await expect(s.getByRole("link", { name: new RegExp(COURSE) })).toBeVisible();

      const t = state.tutor!.page;
      await t.goto("/tutor");
      await expect(t.getByRole("region", { name: "Next class" })).toContainText(CLASS);
      await expect(t.getByRole("region", { name: "Next class" })).toContainText("1 of 2 seats taken");
      await t.goto(`/tutor/schedule?week=${week}`);
      await expect(t.getByText(`E2E Student ${stamp}`)).toBeVisible();
      await t.goto("/tutor/earnings");
      await expect(t.getByText("1 payment in all")).toBeVisible();

      const a = state.admin!.page;
      await a.goto(`/admin/bookings?q=${encodeURIComponent(CLASS)}`);
      await expect(a.getByRole("link", { name: new RegExp(`E2E Student ${stamp}`) })).toContainText("Paid");

      await s.goto(`/classes?q=${encodeURIComponent(CLASS)}`);
      await expect(s.getByRole("link", { name: new RegExp(CLASS) })).toContainText("1 seat left");
    });
  });

  test("the tutor changes the time: the student is told and may cancel for a full refund", async () => {
    const { tutor, student, classId } = state;
    test.skip(!tutor || !student || !classId, "needs the first test");
    const t = tutor!.page;
    const s = student!.page;

    await test.step("the edit page warns the tutor, and refuses an earlier time less than 24 hours away", async () => {
      await t.goto(`/tutor/classes/${classId}/edit`);
      await expect(t.getByText("1 student has booked. If you change the time or length, they are told")).toBeVisible();
      await t.fill("#startsAt", dhakaInput(new Date(Date.now() + 5 * 3600_000)));
      await t.getByRole("button", { name: "Save class" }).click();
      await expect(t.getByText("can't be moved earlier to a time less than 24 hours from now")).toBeVisible();
    });

    await test.step("the tutor puts the class off by a day", async () => {
      await t.fill("#startsAt", dhakaInput(new Date(Date.now() + 4 * 86_400_000)));
      await t.getByRole("button", { name: "Save class" }).click();
      await t.waitForURL(/saved=class/);
    });

    await test.step("the student sees it in the bell, on My classes and on the class page", async () => {
      await s.goto("/notifications");
      await expect(s.getByText(new RegExp(`The tutor changed the time of ${CLASS}`))).toBeVisible();
      await s.goto("/student/bookings");
      await expect(s.getByText("The tutor changed this class's time.")).toBeVisible();
      await s.goto(`/classes/${classId}`);
      await expect(s.getByText("The tutor changed this class's time.")).toBeVisible();
      await s.getByRole("button", { name: "Cancel booking" }).click();
      await expect(s.getByText("You get ৳500 back in full, because the tutor changed the class's time.")).toBeVisible();
      await s.getByRole("button", { name: "Keep my seat" }).click();
    });
  });

  test("every page fits a phone screen", async ({ browser }) => {
    const { tutor, student, admin, courseId, classId, tutorProfileId } = state;
    test.skip(!tutor || !student || !admin || !courseId || !classId, "needs the first test");

    const visitor = await browser.newContext({ viewport: PHONE });
    const anon = await visitor.newPage();
    for (const path of ["/", "/tutors", `/tutors/${tutorProfileId}`, "/classes", `/classes/${classId}`, "/about", "/sign-in", "/sign-up", "/no-such-page"]) {
      await expectFitsPhone(anon, path);
    }
    await visitor.close();

    await student!.page.setViewportSize(PHONE);
    for (const path of [
      "/student",
      "/student/bookings",
      "/student/schedule",
      "/student/courses",
      "/student/homework",
      "/notifications",
      "/account",
      `/classes/${classId}`,
      `/courses/${courseId}`,
    ]) {
      await expectFitsPhone(student!.page, path);
    }

    await tutor!.page.setViewportSize(PHONE);
    for (const path of [
      "/tutor",
      "/tutor/courses",
      `/tutor/courses/${courseId}`,
      `/tutor/courses/${courseId}/classes/new`,
      `/tutor/classes/${classId}/edit`,
      "/tutor/schedule",
      "/tutor/earnings",
      "/tutor/reviews",
      "/tutor/profile",
      "/tutor/profile/edit",
      `/courses/${courseId}`,
    ]) {
      await expectFitsPhone(tutor!.page, path);
    }

    await admin!.page.setViewportSize(PHONE);
    for (const path of [
      "/admin",
      "/admin/tutors",
      `/admin/tutors/${tutorProfileId}`,
      "/admin/users",
      `/admin/users/${student!.id}`,
      "/admin/courses",
      `/admin/courses/${courseId}`,
      `/admin/classes/${classId}`,
      "/admin/bookings",
      "/admin/reviews",
      "/admin/payments",
    ]) {
      await expectFitsPhone(admin!.page, path);
    }

    // On a phone the links sit behind "Menu".
    const s = student!.page;
    await s.goto("/student");
    await s.getByRole("button", { name: "Menu" }).click();
    await s.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My classes" }).click();
    await s.waitForURL(/\/student\/bookings$/);
    await expect(s.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  });

  test("an admin cancels the booking and the student is refunded", async ({ request }) => {
    const { student, admin, classId } = state;
    test.skip(!student || !admin || !classId, "needs the first test");
    const a = admin!.page;
    await a.setViewportSize({ width: 1280, height: 900 });

    await test.step("the admin cancels; SSLCommerz takes the refund", async () => {
      await a.goto(`/admin/classes/${classId}`);
      await a.getByRole("button", { name: "Cancel booking" }).click();
      await expect(a.getByText(`E2E Student ${stamp} gets ৳500 back in full and an email.`)).toBeVisible();
      await a.getByRole("button", { name: "Yes, cancel" }).click();
      await expect(a.getByText("Booking cancelled. SSLCommerz is returning the money in full.")).toBeVisible();
      await expect(a.getByText("Refund processing")).toBeVisible();
    });

    await test.step("the reminders job sees the refund finish", async () => {
      const refused = await request.get("/api/cron/reminders");
      expect(refused.status()).toBe(401);
      const run = await request.get("/api/cron/reminders", {
        headers: { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` },
      });
      expect(run.status()).toBe(200);
      const [row] = await sql`select b.status as booking, p."refundStatus" as refund
        from booking b join payment p on p."bookingId" = b.id where b."classId" = ${classId}`;
      expect(row).toEqual({ booking: "CANCELLED", refund: "REFUNDED" });
    });

    await test.step("the student sees the refund and the seat is free again", async () => {
      const s = student!.page;
      await s.setViewportSize({ width: 1280, height: 900 });
      await s.goto("/student/bookings");
      await expect(s.getByText("Refunded").first()).toBeVisible();
      await s.goto(`/classes/${classId}`);
      await expect(s.getByText("2 of 2 left")).toBeVisible();
    });
  });
});
