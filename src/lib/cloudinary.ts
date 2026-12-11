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

// An image on our Cloudinary account, for example
// https://res.cloudinary.com/<our cloud>/image/upload/v1733/tutorspace/boards/abc.png
export function isOurCloudinaryImage(value: string, cloudName: string): boolean {
  if (value.length > 500) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname === "res.cloudinary.com" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "" &&
    url.pathname.startsWith(`/${cloudName}/image/upload/`) &&
    !url.pathname.includes("..") &&
    /\.(png|jpg|jpeg|webp)$/i.test(url.pathname)
  );
}

// A smaller copy for a preview, made by Cloudinary on the fly: width at most `width` pixels.
export function cloudinaryThumbnail(fileUrl: string, width: number): string {
  return fileUrl.replace("/image/upload/", `/image/upload/c_limit,w_${width}/`);
}
