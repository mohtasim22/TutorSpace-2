import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ material: { create: vi.fn() } }));
const access = vi.hoisted(() => ({ liveClassAccess: vi.fn() }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/server/access/live", () => access);

import { isOurCloudinaryImage } from "@/lib/cloudinary";
import { saveBoard } from "@/server/whiteboard/save";

const cls = {
  id: "class1",
  title: "Newton's laws",
  startsAt: new Date("2026-12-13T12:00:00Z"),
  endsAt: new Date("2026-12-13T13:00:00Z"),
  courseId: "course1",
  courseTitle: "Physics",
  tutorName: "Rahim",
};
const yes = (isOwner: boolean) => ({ ok: true, isOwner, user: { id: "u1", name: "N", role: "TUTOR" }, passEndsAt: new Date(), cls });
const good = "https://res.cloudinary.com/ourcloud/image/upload/v1765/tutorspace/boards/abc.png";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "ourcloud");
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET", "preset");
  access.liveClassAccess.mockResolvedValue(yes(true));
  db.material.create.mockResolvedValue({ id: "m1" });
});
afterEach(() => vi.unstubAllEnvs());

describe("saveBoard", () => {
  it("the tutor saves the board: a BOARD material linked to the class AND its course", async () => {
    await expect(saveBoard("class1", good)).resolves.toEqual({ ok: true, courseId: "course1" });
    expect(db.material.create).toHaveBeenCalledWith({
      data: {
        courseId: "course1",
        classId: "class1",
        kind: "BOARD",
        title: "Whiteboard · Newton's laws · Sun 13 Dec",
        fileUrl: good,
      },
      select: { id: true },
    });
  });

  it("runs the same access check as entering the class, and passes on its refusal", async () => {
    access.liveClassAccess.mockResolvedValue({ ok: false, message: "This class has ended." });
    await expect(saveBoard("class1", good)).resolves.toEqual({ ok: false, message: "This class has ended." });
    expect(access.liveClassAccess).toHaveBeenCalledWith("class1", expect.any(Date));
    expect(db.material.create).not.toHaveBeenCalled();
  });

  it("a student in the class can't save it", async () => {
    access.liveClassAccess.mockResolvedValue(yes(false));
    await expect(saveBoard("class1", good)).resolves.toEqual({
      ok: false,
      message: "Only the tutor can save the board to the course notes.",
    });
    expect(db.material.create).not.toHaveBeenCalled();
  });

  it("only a picture on OUR Cloudinary account is saved", async () => {
    for (const bad of [
      "https://res.cloudinary.com/someoneelse/image/upload/v1/a.png",
      "https://evil.example/ourcloud/image/upload/a.png",
      "http://res.cloudinary.com/ourcloud/image/upload/a.png",
      "javascript:alert(1)",
    ]) {
      await expect(saveBoard("class1", bad)).resolves.toMatchObject({ ok: false });
    }
    expect(db.material.create).not.toHaveBeenCalled();
  });
});

describe("isOurCloudinaryImage", () => {
  it("accepts an image upload on our cloud", () => {
    expect(isOurCloudinaryImage(good, "ourcloud")).toBe(true);
    expect(isOurCloudinaryImage("https://res.cloudinary.com/ourcloud/image/upload/a.JPG", "ourcloud")).toBe(true);
  });
  it("refuses other clouds, other hosts, tricks in the address and non-images", () => {
    const bad = [
      "https://res.cloudinary.com/ourcloud2/image/upload/a.png", // a cloud whose name starts like ours
      "https://res.cloudinary.com.evil.example/ourcloud/image/upload/a.png",
      "https://user@res.cloudinary.com/ourcloud/image/upload/a.png",
      "https://res.cloudinary.com:8443/ourcloud/image/upload/a.png",
      "https://res.cloudinary.com/ourcloud/image/upload/a.png?x=1",
      "https://res.cloudinary.com/ourcloud/raw/upload/a.png",
      "https://res.cloudinary.com/ourcloud/image/upload/a.svg",
      "https://res.cloudinary.com/ourcloud/image/upload/a.html",
      "not a url",
      `https://res.cloudinary.com/ourcloud/image/upload/${"a".repeat(500)}.png`,
    ];
    for (const value of bad) expect(isOurCloudinaryImage(value, "ourcloud"), value).toBe(false);
  });
});
