// Makes the TutorSpace admin account. Admins can never be chosen on a sign-up form,
// so this script (run by someone who holds the database password) is the only way.
//
//   npm run seed:admin -- admin@example.com "Your Name"
//
// - New address: creates an ADMIN account with no password. The admin then uses
//   "Forgot password?" to set one, which also proves they own the address.
// - Existing address: promotes that account to ADMIN.
//
// It uses DATABASE_URL: from .env (the dev branch) unless it is already set in the shell.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../src/generated/prisma/client";

const [rawEmail, name = "TutorSpace Admin"] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: npm run seed:admin -- admin@example.com "Your Name"');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

// Show which database is being changed (its host name only, never the password).
const host = new URL(process.env.DATABASE_URL).host;
const db = new PrismaClient({
  adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const existing = await db.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  if (existing) {
    await db.user.update({
      where: { id: existing.id },
      data: { role: "ADMIN", status: "ACTIVE" },
      select: { id: true },
    });
    console.log(`${email} was ${existing.role} and is now ADMIN. Database: ${host}`);
    return;
  }

  await db.user.create({
    data: { id: randomUUID(), name, email, role: "ADMIN", status: "ACTIVE" },
    select: { id: true },
  });
  console.log(`Created ADMIN ${email}. Database: ${host}`);
  console.log('Next: open /forgot-password, enter this address, and set a password from the email.');
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());