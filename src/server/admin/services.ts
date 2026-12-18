import "server-only";
import { aiConfigured, aiKeyName, aiProvider } from "@/server/ai/client";
import { requireRole } from "@/server/auth/session";

export type Service = { name: string; ready: boolean; what: string; missing: string };

// Which outside services this server is set up for. Only yes or no: never a value, never part
// of a secret. A feature whose service is missing says so on its own page; this is the one
// place an admin sees them all (for example, the AI tools wait only for the chosen provider's key).
export async function listServices(): Promise<Service[]> {
  await requireRole("ADMIN");
  const set = (...names: string[]) => names.every((name) => !!process.env[name]);
  return [
    { name: "Email", ready: set("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM"), what: "Password resets, refunds, reminders", missing: "SMTP_HOST, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM" },
    { name: "SSLCommerz", ready: set("SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD", "SSLCOMMERZ_BASE_URL"), what: "Payments and refunds", missing: "SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD, SSLCOMMERZ_BASE_URL" },
    { name: "Daily", ready: set("DAILY_API_KEY"), what: "Video in the live class", missing: "DAILY_API_KEY" },
    { name: "Whiteboard", ready: set("WHITEBOARD_SECRET", "NEXT_PUBLIC_TLDRAW_LICENSE_KEY"), what: "The shared board (tldraw)", missing: "WHITEBOARD_SECRET, NEXT_PUBLIC_TLDRAW_LICENSE_KEY" },
    { name: "Cloudinary", ready: set("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET"), what: "PDFs, homework and saved boards", missing: "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET" },
    { name: aiProvider() === "gemini" ? "Gemini (AI)" : "Claude (AI)", ready: aiConfigured(), what: "Summaries and practice quizzes", missing: aiKeyName() },
    { name: "Cron", ready: (process.env.CRON_SECRET ?? "").length >= 32, what: "Reminders and refund checks", missing: "CRON_SECRET (32 characters or more)" },
  ];
}
