// Cloudinary: files are uploaded straight from the browser with an unsigned upload preset
// (the cloud name and preset are public by design; there is no secret in the browser).
// Because anyone could upload there, the server only ever SAVES an address that is on our
// own account, never any link a browser sends.
// No "server-only" here: the browser uses the upload address, the server the check.

export function cloudinaryConfig(): { cloudName: string; uploadPreset: string } | null {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  return cloudName && uploadPreset ? { cloudName, uploadPreset } : null;
}

// The largest file a tutor or student may upload (a PDF of notes, or homework).
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const;

// A file on our Cloudinary account, for example
// https://res.cloudinary.com/<our cloud>/image/upload/v1733/tutorspace/notes/abc.pdf
// `types`: Cloudinary's kind of upload ("image" also holds PDFs; "raw" is any other file).
// `extensions`: what the address must end with.
export function isOurCloudinaryFile(
  value: string,
  cloudName: string,
  allowed: { types: readonly ("image" | "raw")[]; extensions: readonly string[] },
): boolean {
  if (value.length > 500) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const extension = url.pathname.split(".").pop()?.toLowerCase() ?? "";
  return (
    url.protocol === "https:" &&
    url.hostname === "res.cloudinary.com" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "" &&
    allowed.types.some((type) => url.pathname.startsWith(`/${cloudName}/${type}/upload/`)) &&
    !url.pathname.includes("..") &&
    allowed.extensions.includes(extension)
  );
}

// A picture (the saved whiteboard).
export function isOurCloudinaryImage(value: string, cloudName: string): boolean {
  return isOurCloudinaryFile(value, cloudName, { types: ["image"], extensions: IMAGE_EXTENSIONS });
}

// A smaller copy for a preview, made by Cloudinary on the fly: width at most `width` pixels.
export function cloudinaryThumbnail(fileUrl: string, width: number): string {
  return fileUrl.replace("/image/upload/", `/image/upload/c_limit,w_${width}/`);
}

export type UploadResult = { ok: true; url: string } | { ok: false; message: string };

// In the browser: send one file to our Cloudinary account and get its address back. The
// server checks that address again before saving anything (see src/server/files/check.ts).
// "auto" lets Cloudinary take a PDF or a picture. A PDF is stored as an "image" upload.
export async function uploadToCloudinary(file: Blob, fileName: string, folder: string): Promise<UploadResult> {
  const cloudinary = cloudinaryConfig();
  if (!cloudinary) return { ok: false, message: "File uploads aren't set up on this server yet." };
  if (file.size > MAX_FILE_BYTES) return { ok: false, message: "The file is larger than 10 MB." };
  const form = new FormData();
  form.append("file", file, fileName);
  form.append("upload_preset", cloudinary.uploadPreset);
  form.append("folder", folder);
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudinary.cloudName}/auto/upload`, {
      method: "POST",
      body: form,
    });
    const uploaded = (await res.json().catch(() => null)) as { secure_url?: unknown } | null;
    if (!res.ok || typeof uploaded?.secure_url !== "string") {
      return { ok: false, message: "The file couldn't be uploaded. Try again." };
    }
    return { ok: true, url: uploaded.secure_url };
  } catch {
    return { ok: false, message: "The file couldn't be uploaded. Check your connection and try again." };
  }
}
