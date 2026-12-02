import "server-only";
import { betterAuth } from "better-auth";
import { APIError, getOAuthState } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { db } from "@/lib/db";
import { resetPasswordEmail, sendEmail } from "@/lib/email";

// Roles a person may pick for themselves. ADMIN is only ever set by the seed script.
const SELF_SERVICE_ROLES = ["STUDENT", "TUTOR"];

// The role picked on the sign-up page. Email sign-up sends it with the form;
// Google sign-up carries it through Google and back in the OAuth state.
async function pickedRole(user: Record<string, unknown>) {
    let fromGoogle: unknown;
    try {
        fromGoogle = (await getOAuthState())?.role;
    } catch {
        fromGoogle = undefined; // not inside a login request (for example the seed script)
    }
    const role = fromGoogle ?? user.role;
    return typeof role === "string" ? role : "STUDENT";
}

export const auth = betterAuth({
    database: prismaAdapter(db, { provider: "postgresql" }),

    emailAndPassword: {
        enabled: true,
        minPasswordLength: 8,
        // "Forgot password": email a one-time link that works for 1 hour.
        resetPasswordTokenExpiresIn: 60 * 60,
        sendResetPassword: async ({ user, url }) => {
            await sendEmail({ to: user.email, ...resetPasswordEmail(user.name, url) });
        },
        // A new password signs the account out everywhere, including anyone who knew the old one.
        revokeSessionsOnPasswordReset: true,
        onPasswordReset: async ({ user }) => {
            // Opening the emailed link proves this person owns the address.
            await db.user.update({
                where: { id: user.id },
                data: { emailVerified: true },
                select: { id: true },
            });
        },
    },

    // Sign-in, sign-up and reset requests are limited per IP address. The counts live
    // in the database because each serverless function has its own memory.
    // (Better Auth switches the limits on in production only.)
    rateLimit: {
        storage: "database",
    },

    socialProviders: {
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID as string,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
            // Google never creates an account by itself: only the sign-up page may,
            // because that is where the role is chosen (it sends requestSignUp).
            disableImplicitSignUp: true,
            // Always show Google's account picker, so a shared laptop can switch accounts.
            prompt: "select_account",
        },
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
                    const role = await pickedRole(user);
                    if (!SELF_SERVICE_ROLES.includes(role)) {
                        // The code lets a refused Google sign-up return to the page with ?error=role_not_allowed.
                        throw new APIError("BAD_REQUEST", {
                            code: "role_not_allowed",
                            message: "You can sign up as a student or a tutor.",
                        });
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
        // Slow work such as sending an email runs after the response is sent, so a reply
        // takes the same time whether or not the email address has an account.
        backgroundTasks: { handler: (task) => after(task) },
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