import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";

// Roles a person may pick for themselves. ADMIN is only ever set by the seed script.
const SELF_SERVICE_ROLES = ["STUDENT", "TUTOR"];

export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },

  user: {
    additionalFields: {
      role: {
        type: ["STUDENT", "TUTOR", "ADMIN"],
        required: false,
        defaultValue: "STUDENT",
        input: true, // chosen on the sign-up form; checked in the hook below
      },
      status: {
        type: ["ACTIVE", "SUSPENDED"],
        required: false,
        defaultValue: "ACTIVE",
        input: false,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        // Runs on the server for every new account, whatever the browser sent.
        before: async (user) => {
          const role = typeof user.role === "string" ? user.role : "STUDENT";
          if (!SELF_SERVICE_ROLES.includes(role)) {
            throw new APIError("BAD_REQUEST", { message: "You can sign up as a student or a tutor." });
          }
          return { data: { ...user, role, status: "ACTIVE" } };
        },
      },
      update: {
        // Nobody changes their own role or status through the auth API;
        // those changes go through our own server code only.
        before: async (user) => {
          const safe: Record<string, unknown> = { ...user };
          delete safe.role;
          delete safe.status;
          return { data: safe };
        },
      },
    },
  },

  advanced: {
    cookiePrefix: "tutorspace",
    cookies: {
      // Own name for the OAuth state cookie (v1 bug: sharing the session cookie's name logged people out).
      oauth_state: { name: "tutorspace.oauth_state" },
    },
  },

  // No oAuthProxy plugin (see CLAUDE.md). nextCookies() must stay last.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;