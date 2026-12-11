import { afterEach, describe, expect, it, vi } from "vitest";
import { whiteboardRoomId } from "@/server/whiteboard/room";

const SECRET = "a".repeat(64);
afterEach(() => vi.unstubAllEnvs());

describe("whiteboardRoomId", () => {
  it("is ts-wb- and 32 hex characters, the same every time for the same class", () => {
    vi.stubEnv("WHITEBOARD_SECRET", SECRET);
    const id = whiteboardRoomId("3f1c0b9e-7a43-4c5e-9d2b-1a2b3c4d5e6f");
    expect(id).toMatch(/^ts-wb-[0-9a-f]{32}$/);
    expect(whiteboardRoomId("3f1c0b9e-7a43-4c5e-9d2b-1a2b3c4d5e6f")).toBe(id);
  });

  it("differs for each class, and the class id can't be read from it", () => {
    vi.stubEnv("WHITEBOARD_SECRET", SECRET);
    const a = whiteboardRoomId("class-a")!;
    expect(whiteboardRoomId("class-b")).not.toBe(a);
    expect(a).not.toContain("class-a");
  });

  it("depends on the secret: without it (or with the wrong one) nobody can work it out", () => {
    vi.stubEnv("WHITEBOARD_SECRET", SECRET);
    const real = whiteboardRoomId("class-a");
    vi.stubEnv("WHITEBOARD_SECRET", "b".repeat(64));
    expect(whiteboardRoomId("class-a")).not.toBe(real);
  });

  it("no secret, or one shorter than 32 characters: no room at all", () => {
    vi.stubEnv("WHITEBOARD_SECRET", "");
    expect(whiteboardRoomId("class-a")).toBeNull();
    vi.stubEnv("WHITEBOARD_SECRET", "short");
    expect(whiteboardRoomId("class-a")).toBeNull();
  });
});
