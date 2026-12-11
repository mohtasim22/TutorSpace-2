import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openVideo, videoRoomName } from "@/server/video/daily";

// Daily's API is faked: each call is recorded and answered from a list.
type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
let calls: Call[] = [];
let answers: { status: number; body: unknown }[] = [];
const fakeFetch = vi.fn(async (url: string, init: RequestInit) => {
  calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
  const next = answers.shift() ?? { status: 500, body: {} };
  return new Response(JSON.stringify(next.body), { status: next.status });
});

const passEndsAt = new Date("2026-12-13T13:15:00Z");
const exp = passEndsAt.getTime() / 1000;
const person = { classId: "class1", userId: "student1", name: "Tasnim", isOwner: false, passEndsAt };
const room = { name: "ts-class-class1", url: "https://tutorspace.daily.co/ts-class-class1" };

beforeEach(() => {
  calls = [];
  answers = [];
  vi.stubEnv("DAILY_API_KEY", "key123");
  vi.stubGlobal("fetch", fakeFetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("openVideo", () => {
  it("creates a PRIVATE room that closes at the end of the window and removes everyone", async () => {
    answers = [{ status: 200, body: room }, { status: 200, body: { token: "tok" } }];
    await expect(openVideo(person)).resolves.toEqual({ ok: true, roomUrl: room.url, token: "tok" });
    expect(calls[0]).toMatchObject({
      url: "https://api.daily.co/v1/rooms",
      method: "POST",
      body: { name: "ts-class-class1", privacy: "private", properties: { exp, eject_at_room_exp: true } },
    });
  });

  it("makes a personal token: this person, this room, owner only for the tutor, removed when it ends", async () => {
    answers = [{ status: 200, body: room }, { status: 200, body: { token: "tok" } }];
    await openVideo(person);
    expect(calls[1]).toMatchObject({
      url: "https://api.daily.co/v1/meeting-tokens",
      body: {
        properties: {
          room_name: "ts-class-class1",
          user_name: "Tasnim",
          user_id: "student1",
          is_owner: false,
          exp,
          eject_at_token_exp: true,
        },
      },
    });
    answers = [{ status: 200, body: room }, { status: 200, body: { token: "tok" } }];
    await openVideo({ ...person, isOwner: true });
    expect(calls[3].body).toMatchObject({ properties: { is_owner: true } });
  });

  it("room already there: it is read and updated (private again), its end only ever moved later", async () => {
    const later = exp + 3600;
    answers = [
      { status: 400, body: { error: "invalid-request-error", info: "a room named ts-class-class1 already exists" } },
      { status: 200, body: { ...room, config: { exp: later } } },
      { status: 200, body: room },
      { status: 200, body: { token: "tok" } },
    ];
    await expect(openVideo(person)).resolves.toMatchObject({ ok: true });
    expect(calls[1]).toMatchObject({ url: "https://api.daily.co/v1/rooms/ts-class-class1", method: "GET" });
    expect(calls[2]).toMatchObject({
      url: "https://api.daily.co/v1/rooms/ts-class-class1",
      method: "POST",
      body: { privacy: "private", properties: { exp: later } },
    });
  });

  it("Daily fails or answers nonsense: a plain message, no token", async () => {
    const failed = { ok: false, message: "The video room couldn't be opened. Reload the page to try again." };
    answers = [{ status: 500, body: {} }];
    await expect(openVideo(person)).resolves.toEqual(failed);
    answers = [{ status: 200, body: { nonsense: true } }];
    await expect(openVideo(person)).resolves.toEqual(failed);
    answers = [{ status: 200, body: room }, { status: 401, body: {} }];
    await expect(openVideo(person)).resolves.toEqual(failed);
  });

  it("no API key: says video isn't set up, and calls nothing", async () => {
    vi.stubEnv("DAILY_API_KEY", "");
    await expect(openVideo(person)).resolves.toEqual({ ok: false, message: "Video isn't set up on this server yet." });
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it("one room per class", () => {
    expect(videoRoomName("abc")).toBe("ts-class-abc");
  });
});
