import "server-only";
import { createHmac } from "node:crypto";

// The whiteboard's room id. tldraw's sync service has no idea who our users are: anyone who
// knows a room id is in that room. So the id must be impossible to work out from anything a
// visitor can see (such as the class id in the address), and it is handed out only after the
// access check. A keyed hash does both: the same class always gives the same room, but
// without WHITEBOARD_SECRET nobody can compute it.
//
// The secret is the whiteboard's own (not the login secret), so changing the login secret
// never moves every board to a new, empty room.
export function whiteboardRoomId(classId: string): string | null {
  const secret = process.env.WHITEBOARD_SECRET;
  if (!secret || secret.length < 32) return null;
  const digest = createHmac("sha256", secret).update(`whiteboard:${classId}`).digest("hex");
  return `ts-wb-${digest.slice(0, 32)}`;
}
