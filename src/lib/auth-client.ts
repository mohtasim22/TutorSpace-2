import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "@/lib/auth";

// Used by forms in the browser. Same site as the server, so no baseURL is needed.
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});