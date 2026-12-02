import "server-only";
import nodemailer from "nodemailer";

// One SMTP connection setup for the whole app (Gmail in the thesis build).
const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 465),
    secure: Number(process.env.SMTP_PORT ?? 465) === 465, // 465 = encrypted from the first byte
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
    },
});

type Email = { to: string; subject: string; text: string; html: string };

export async function sendEmail({ to, subject, text, html }: Email) {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASSWORD || !process.env.EMAIL_FROM) {
        throw new Error("Email is not configured: set SMTP_HOST, SMTP_USER, SMTP_PASSWORD and EMAIL_FROM.");
    }
    await transport.sendMail({ from: process.env.EMAIL_FROM, to, subject, text, html });
}

// Names are typed by users, so they are escaped before going into HTML.
function escapeHtml(value: string) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

export function resetPasswordEmail(name: string, url: string) {
    const safeName = escapeHtml(name);
    const safeUrl = escapeHtml(url);
    return {
        subject: "Reset your TutorSpace password",
        text: [
            `Hi ${name},`,
            "",
            "Someone asked to reset the password for your TutorSpace account.",
            "Open this link to choose a new one. It works for 1 hour:",
            url,
            "",
            "If this wasn't you, ignore this email. Your password stays the same.",
        ].join("\n"),
        html: `
<div style="background:#0f1714;padding:32px 16px;font-family:Arial,sans-serif;color:#f3f1e7">
  <div style="max-width:480px;margin:0 auto;background:#1a2721;border-radius:10px;padding:28px">
    <p style="margin:0 0 20px;font-size:20px;font-weight:bold">tutor<span style="color:#f4d35e">space</span></p>
    <p style="margin:0 0 12px">Hi ${safeName},</p>
    <p style="margin:0 0 20px;color:#b9c7be">Someone asked to reset the password for your TutorSpace account. The link works for 1 hour.</p>
    <a href="${safeUrl}" style="display:inline-block;background:#f4d35e;color:#0f1714;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:6px">Choose a new password</a>
    <p style="margin:20px 0 0;font-size:14px;color:#8fa297">If this wasn't you, ignore this email. Your password stays the same.</p>
  </div>
</div>`,
    };
}