import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOurCloudinaryFile } from "@/lib/cloudinary";
import { checkUploadedFile } from "@/server/files/check";

const pdf = "https://res.cloudinary.com/ourcloud/image/upload/v1765/tutorspace/notes/ch3.pdf";
const fetchMock = vi.fn();

function head(status: number, type: string, length: string | null) {
  const headers = new Headers({ "content-type": type });
  if (length !== null) headers.set("content-length", length);
  return new Response(null, { status, headers });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "ourcloud");
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET", "preset");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(head(200, "application/pdf", "2400000"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("isOurCloudinaryFile", () => {
  const pdfOnly = { types: ["image", "raw"] as const, extensions: ["pdf"] };
  it("accepts a PDF on our cloud, stored as an image or a raw file", () => {
    expect(isOurCloudinaryFile(pdf, "ourcloud", pdfOnly)).toBe(true);
    expect(isOurCloudinaryFile("https://res.cloudinary.com/ourcloud/raw/upload/v1/a.PDF", "ourcloud", pdfOnly)).toBe(true);
  });
  it("refuses other clouds, other kinds of upload, other endings and tricks", () => {
    for (const value of [
      "https://res.cloudinary.com/othercloud/image/upload/a.pdf",
      "https://res.cloudinary.com/ourcloud/video/upload/a.pdf",
      "https://res.cloudinary.com/ourcloud/image/upload/a.pdf.html",
      "https://res.cloudinary.com/ourcloud/image/upload/a.pdf?x=1",
      "https://res.cloudinary.com/ourcloud/image/upload/../../othercloud/a.pdf",
      "http://res.cloudinary.com/ourcloud/image/upload/a.pdf",
    ]) {
      expect(isOurCloudinaryFile(value, "ourcloud", pdfOnly), value).toBe(false);
    }
  });
});

describe("checkUploadedFile", () => {
  it("a PDF on our account, at most 10 MB: its real size comes from Cloudinary", async () => {
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toEqual({ ok: true, sizeBytes: 2_400_000, isPdf: true });
    expect(fetchMock).toHaveBeenCalledWith(pdf, expect.objectContaining({ method: "HEAD" }));
  });

  it("an address that isn't ours is refused before anything is fetched", async () => {
    const result = await checkUploadedFile("https://evil.example/a.pdf", "pdf");
    expect(result).toEqual({ ok: false, message: "Only a PDF file can be added here." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a file over 10 MB, of another type, or whose size can't be read", async () => {
    fetchMock.mockResolvedValue(head(200, "application/pdf", String(10 * 1024 * 1024 + 1)));
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toEqual({ ok: false, message: "The file is larger than 10 MB." });
    fetchMock.mockResolvedValue(head(200, "text/html", "100"));
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toMatchObject({ ok: false });
    fetchMock.mockResolvedValue(head(200, "application/pdf", null));
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toMatchObject({ ok: false });
  });

  it("explains when Cloudinary blocks PDF delivery (401), and when the file is missing", async () => {
    fetchMock.mockResolvedValue(head(401, "text/plain", "0"));
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining("PDF delivery must be allowed"),
    });
    fetchMock.mockResolvedValue(head(404, "text/plain", "0"));
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toMatchObject({ ok: false, message: expect.stringContaining("couldn't be found") });
    fetchMock.mockRejectedValue(new Error("timeout"));
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toMatchObject({ ok: false });
  });

  it("homework may be a picture too, notes may not", async () => {
    const photo = "https://res.cloudinary.com/ourcloud/image/upload/v1/tutorspace/homework/p.jpg";
    fetchMock.mockResolvedValue(head(200, "image/jpeg", "500000"));
    await expect(checkUploadedFile(photo, "pdf-or-image")).resolves.toEqual({ ok: true, sizeBytes: 500_000, isPdf: false });
    await expect(checkUploadedFile(photo, "pdf")).resolves.toMatchObject({ ok: false });
  });

  it("without Cloudinary set up, nothing is accepted", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "");
    await expect(checkUploadedFile(pdf, "pdf")).resolves.toEqual({
      ok: false,
      message: "File uploads aren't set up on this server yet.",
    });
  });
});
