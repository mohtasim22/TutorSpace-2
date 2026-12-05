import "server-only";
import { connection } from "next/server";

// "Now", for a page. A page that depends on the clock (a greeting, which classes are
// upcoming, the earliest start a form allows) must be made fresh for every visit.
// connection() tells Next.js so; without it Next.js may try to prerender the page
// ahead of time, and logs "encountered the unstable value new Date()".
export async function pageNow(): Promise<Date> {
  await connection();
  return new Date();
}