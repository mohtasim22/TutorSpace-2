import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pdfForClaude } from "@/server/ai/pdf";

const url = "https://res.cloudinary.com/ourcloud/image/upload/v1765/tutorspace/notes/ch3.pdf";
const fetchMock = vi.fn();
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");

function reply(body: Buffer | null, { status = 200, type = "application/pdf", length }: { status?: number; type?: string; length?: string } = {}) {
  const headers = new Headers({ "content-type": type });
  if (length) headers.set("content-length", length);
  return new Response(body ? new Uint8Array(body) : null, { status, headers });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "ourcloud");
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET", "preset");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(reply(PDF));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("pdfForClaude", () => {
  it("downloads the PDF itself and hands it to Claude as a cached document", async () => {
    const block = await pdfForClaude(url, "Chapter 3");
    expect(block).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: PDF.toString("base64") },
      title: "Chapter 3",
      cache_control: { type: "ephemeral" },
    });
    expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ redirect: "manual" }));
  });

  it("never fetches an address outside our Cloudinary account", async () => {
    await expect(pdfForClaude("https://evil.example/ch3.pdf", "x")).rejects.toThrow("Only a PDF in the course notes can be used.");
    await expect(pdfForClaude("https://res.cloudinary.com/othercloud/image/upload/v1/a.pdf", "x")).rejects.toThrow();
    await expect(pdfForClaude("https://res.cloudinary.com/ourcloud/image/upload/v1/a.png", "x")).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a download that failed, or a file that isn't a PDF", async () => {
    fetchMock.mockResolvedValue(reply(null, { status: 404 }));
    await expect(pdfForClaude(url, "x")).rejects.toThrow("The PDF couldn't be downloaded. Try again.");
    fetchMock.mockRejectedValue(new Error("network"));
    await expect(pdfForClaude(url, "x")).rejects.toThrow("The PDF couldn't be downloaded. Try again.");
    fetchMock.mockResolvedValue(reply(PDF, { type: "text/html" }));
    await expect(pdfForClaude(url, "x")).rejects.toThrow("Only a PDF in the course notes can be used.");
    fetchMock.mockResolvedValue(reply(Buffer.from("<html>not a pdf</html>")));
    await expect(pdfForClaude(url, "x")).rejects.toThrow("This file isn't a readable PDF.");
  });

  it("refuses more than 10 MB, by the header or by the bytes actually received", async () => {
    fetchMock.mockResolvedValue(reply(PDF, { length: String(10 * 1024 * 1024 + 1) }));
    await expect(pdfForClaude(url, "x")).rejects.toThrow("The PDF is larger than 10 MB.");
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    fetchMock.mockResolvedValue(reply(big));
    await expect(pdfForClaude(url, "x")).rejects.toThrow("The PDF is larger than 10 MB.");
  });
});
