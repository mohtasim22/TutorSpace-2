import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// Every login request (sign up, sign in, sign out, Google, reset) goes through here.
export const { GET, POST } = toNextJsHandler(auth);