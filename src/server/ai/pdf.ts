import "server-only";
import { cloudinaryConfig, isOurCloudinaryFile, MAX_FILE_BYTES } from "@/lib/cloudinary";
import { AiError, type PdfFile } from "@/server/ai/client";

// The server downloads the PDF itself, from the address saved on the material (checked when it
// was added), and checks it again: on our Cloudinary account, really a PDF, at most 10 MB.
// Only then is it handed to the AI (whichever model is set up), as base64 text.
export async function readPdf(fileUrl: string, title: string): Promise<PdfFile> {
  const cloudinary = cloudinaryConfig();
  if (!cloudinary || !isOurCloudinaryFile(fileUrl, cloudinary.cloudName, { types: ["image", "raw"], extensions: ["pdf"] })) {
    throw new AiError("Only a PDF in the course notes can be used.");
  }
  let res: Response;
  try {
    res = await fetch(fileUrl, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new AiError("The PDF couldn't be downloaded. Try again.");
  }
  if (!res.ok) throw new AiError("The PDF couldn't be downloaded. Try again.");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/pdf") throw new AiError("Only a PDF in the course notes can be used.");
  if (Number(res.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) throw new AiError("The PDF is larger than 10 MB.");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_FILE_BYTES) throw new AiError("The PDF is larger than 10 MB.");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new AiError("This file isn't a readable PDF.");

  return { base64: bytes.toString("base64"), title };
}
