import "server-only";
import { cloudinaryConfig, IMAGE_EXTENSIONS, isOurCloudinaryFile, MAX_FILE_BYTES } from "@/lib/cloudinary";

export type FileKind = "pdf" | "pdf-or-image";
export type CheckedFile = { ok: true; sizeBytes: number; isPdf: boolean } | { ok: false; message: string };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

// The browser has uploaded a file to Cloudinary and sent us its address. Before anything is
// saved, the server checks it for itself:
// 1. the address is on OUR Cloudinary account and names a PDF (or a picture, for homework);
// 2. Cloudinary really has the file: a HEAD request (only the headers, not the file) shows
//    its type and size, so a file larger than 10 MB or of another type is refused.
// Nothing the browser says about the file (its size or type) is trusted.
export async function checkUploadedFile(fileUrl: string, kind: FileKind): Promise<CheckedFile> {
  const cloudinary = cloudinaryConfig();
  if (!cloudinary) return { ok: false, message: "File uploads aren't set up on this server yet." };
  const extensions = kind === "pdf" ? ["pdf"] : ["pdf", ...IMAGE_EXTENSIONS];
  const wrongFile =
    kind === "pdf" ? "Only a PDF file can be added here." : "Only a PDF or a picture (PNG, JPG or WebP) can be handed in.";
  if (!isOurCloudinaryFile(fileUrl, cloudinary.cloudName, { types: ["image", "raw"], extensions })) {
    return { ok: false, message: wrongFile };
  }

  let res: Response;
  try {
    res = await fetch(fileUrl, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000) });
  } catch {
    return { ok: false, message: "The uploaded file couldn't be checked. Try again." };
  }
  // A free Cloudinary account refuses to hand out PDFs until "Allow delivery of PDF and ZIP
  // files" is switched on in its security settings.
  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      message: "Cloudinary isn't letting this file be opened, so it can't be shared. PDF delivery must be allowed in the Cloudinary settings.",
    };
  }
  if (!res.ok) return { ok: false, message: "The uploaded file couldn't be found. Upload it again." };

  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const isPdf = type === "application/pdf";
  if (!isPdf && !(kind === "pdf-or-image" && IMAGE_TYPES.includes(type))) return { ok: false, message: wrongFile };

  const sizeBytes = Number(res.headers.get("content-length"));
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, message: "The uploaded file couldn't be checked. Try again." };
  }
  if (sizeBytes > MAX_FILE_BYTES) return { ok: false, message: "The file is larger than 10 MB." };
  return { ok: true, sizeBytes, isPdf };
}
