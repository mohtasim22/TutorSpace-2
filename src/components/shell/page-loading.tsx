// Shown while a private page waits for the server (who is signed in, and the page's data).
// The header and nav stay on screen because they live in the layout above it.
export function PageLoading() {
  return <p className="text-muted-foreground">Loading…</p>;
}
