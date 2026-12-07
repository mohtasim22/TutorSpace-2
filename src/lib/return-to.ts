// After signing in, a person can be sent back to the page they came from
// ("/sign-in?next=/classes/abc"). Anyone can type that address, so only a path on this
// site is accepted: never "https://other.site" or "//other.site", which would send
// people away from TutorSpace (an "open redirect").
// No "server-only" here: the sign-in form and the server both use it.
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  // A backslash counts as "/" in browsers; control characters have no place in a path.
  if (value.includes("\\") || [...value].some((c) => c.charCodeAt(0) < 32)) return null;
  return value.length <= 200 ? value : null;
}

// Where sign-in goes next: /account, which sends each person on, carrying a safe ?next.
// `search` is the sign-in page's own query string, for example "?next=/classes/abc".
export function afterSignIn(search: string): string {
  const next = safeReturnPath(new URLSearchParams(search).get("next"));
  return next ? `/account?next=${encodeURIComponent(next)}` : "/account";
}
