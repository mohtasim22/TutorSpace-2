import "server-only";
import { z } from "zod";

// Daily.co video rooms, through its REST API with plain fetch; every answer is checked with
// Zod. The API key is a server secret. Rooms are PRIVATE: knowing a room's address gets you
// nothing without a personal meeting token, and tokens are only made after the access check.

const DAILY_API = "https://api.daily.co/v1";

export function dailyKey(): string | null {
  return process.env.DAILY_API_KEY || null;
}

// One room per class. The class id is a random UUID, and the room is private anyway.
export function videoRoomName(classId: string): string {
  return `ts-class-${classId}`;
}

const roomAnswer = z.object({
  name: z.string(),
  url: z.url(),
  config: z.object({ exp: z.number().optional() }).loose().optional(),
});
const tokenAnswer = z.object({ token: z.string().min(1) });

export type VideoPass = { ok: true; roomUrl: string; token: string } | { ok: false; message: string };

const NOT_CONFIGURED: VideoPass = { ok: false, message: "Video isn't set up on this server yet." };
const FAILED: VideoPass = { ok: false, message: "The video room couldn't be opened. Reload the page to try again." };

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

async function daily(key: string, path: string, method: "GET" | "POST", body?: unknown) {
  return fetch(`${DAILY_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
}

function roomProperties(endsAt: Date) {
  return {
    exp: seconds(endsAt), // Daily closes the room at this moment…
    eject_at_room_exp: true, // …and removes everyone still in it
    enable_prejoin_ui: true, // check camera and microphone before walking in
    enable_screenshare: true,
    enable_chat: true,
  };
}

// The class's room, made private and open until `endsAt`. Created on the first join; on a
// later join (Daily answers 400: the name is taken) it is updated, never trusted as it is.
// An existing end time is only ever moved later, so an admin who extended the room isn't
// thrown out when a student joins.
async function ensureRoom(key: string, name: string, endsAt: Date): Promise<string | null> {
  const created = await daily(key, "/rooms", "POST", { name, privacy: "private", properties: roomProperties(endsAt) });
  if (created.ok) {
    const room = roomAnswer.safeParse(await created.json().catch(() => null));
    return room.success ? room.data.url : null;
  }
  if (created.status !== 400) {
    console.error("Daily: creating the room failed", created.status);
    return null;
  }
  const current = await daily(key, `/rooms/${name}`, "GET");
  if (!current.ok) {
    console.error("Daily: reading the room failed", current.status);
    return null;
  }
  const existing = roomAnswer.safeParse(await current.json().catch(() => null));
  if (!existing.success) return null;
  const end = new Date(Math.max(endsAt.getTime(), (existing.data.config?.exp ?? 0) * 1000));
  const updated = await daily(key, `/rooms/${name}`, "POST", { privacy: "private", properties: roomProperties(end) });
  if (!updated.ok) {
    console.error("Daily: updating the room failed", updated.status);
    return null;
  }
  const room = roomAnswer.safeParse(await updated.json().catch(() => null));
  return room.success ? room.data.url : null;
}

// A pass for ONE person in ONE room until `passEndsAt`, when Daily removes them.
// `isOwner` (the tutor or an admin) can mute and remove others; students can't.
async function meetingToken(
  key: string,
  room: string,
  person: { userId: string; name: string; isOwner: boolean; passEndsAt: Date },
): Promise<string | null> {
  const res = await daily(key, "/meeting-tokens", "POST", {
    properties: {
      room_name: room,
      user_name: person.name.slice(0, 100),
      user_id: person.userId,
      is_owner: person.isOwner,
      exp: seconds(person.passEndsAt),
      eject_at_token_exp: true,
    },
  });
  if (!res.ok) {
    console.error("Daily: making the meeting token failed", res.status);
    return null;
  }
  const answer = tokenAnswer.safeParse(await res.json().catch(() => null));
  return answer.success ? answer.data.token : null;
}

// Call ONLY with a "yes" from liveClassAccess. Returns the room address and the person's
// own token, which the page hands straight to Daily's call screen.
export async function openVideo(access: {
  classId: string;
  userId: string;
  name: string;
  isOwner: boolean;
  passEndsAt: Date;
}): Promise<VideoPass> {
  const key = dailyKey();
  if (!key) return NOT_CONFIGURED;
  try {
    const name = videoRoomName(access.classId);
    const roomUrl = await ensureRoom(key, name, access.passEndsAt);
    if (!roomUrl) return FAILED;
    const token = await meetingToken(key, name, access);
    if (!token) return FAILED;
    return { ok: true, roomUrl, token };
  } catch (error) {
    console.error("Daily: no answer", error instanceof Error ? error.message : error);
    return FAILED;
  }
}
