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


// The Chalkboard frame shared by the emails below. Everything put in it must already be escaped.
function emailFrame(body: string) {
    return `
<div style="background:#0f1714;padding:32px 16px;font-family:Arial,sans-serif;color:#f3f1e7">
  <div style="max-width:480px;margin:0 auto;background:#1a2721;border-radius:10px;padding:28px">
    <p style="margin:0 0 20px;font-size:20px;font-weight:bold">tutor<span style="color:#f4d35e">space</span></p>
    ${body}
  </div>
</div>`;
}

function emailButton(label: string, url: string) {
    return `<a href="${escapeHtml(url)}" style="display:inline-block;background:#f4d35e;color:#0f1714;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:6px">${label}</a>`;
}

export function tutorApprovedEmail(name: string, url: string) {
    return {
        subject: "Your TutorSpace tutor profile is approved",
        text: [
            `Hi ${name},`,
            "",
            "An admin has approved your tutor profile.",
            "Students can now find you, and you can create courses and classes:",
            url,
        ].join("\n"),
        html: emailFrame(`
    <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 20px;color:#b9c7be">An admin has approved your tutor profile. Students can now find you, and you can create courses and classes.</p>
    ${emailButton("Open TutorSpace", url)}`),
    };
}

// Used both for a new profile that is not approved and for an approval that is withdrawn.
export function tutorRejectedEmail(name: string, reason: string, url: string) {
    return {
        subject: "Your TutorSpace tutor profile needs changes",
        text: [
            `Hi ${name},`,
            "",
            "An admin has reviewed your tutor profile, and it is not approved at the moment. Their reason:",
            "",
            reason,
            "",
            "Fix your profile and save it, and it goes back for review:",
            url,
        ].join("\n"),
        html: emailFrame(`
    <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 12px;color:#b9c7be">An admin has reviewed your tutor profile, and it is not approved at the moment. Their reason:</p>
    <p style="margin:0 0 20px;padding:12px 16px;background:#2a3a32;border-radius:6px;white-space:pre-line">${escapeHtml(reason)}</p>
    <p style="margin:0 0 20px;color:#b9c7be">Fix your profile and save it, and it goes back for review.</p>
    ${emailButton("Edit your profile", url)}`),
    };
}
// Sent when money goes back to a student without them asking: their payment came after the
// last seat was taken, or the tutor or an admin cancelled their booking.
export function refundStartedEmail(name: string, why: string, amount: string, url: string) {
    return {
        subject: "Your TutorSpace payment is being refunded",
        text: [
            `Hi ${name},`,
            "",
            why,
            `We have asked SSLCommerz to return ${amount} to you in full. You can follow it under My classes:`,
            url,
        ].join("\n"),
        html: emailFrame(`
    <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 12px;color:#b9c7be">${escapeHtml(why)}</p>
    <p style="margin:0 0 20px;color:#b9c7be">We have asked SSLCommerz to return ${escapeHtml(amount)} to you in full. You can follow it under My classes.</p>
    ${emailButton("Open My classes", url)}`),
    };
}

// The tutor changed the class's time or length; `news` is what that means for this student.
export function classMovedEmail(name: string, title: string, oldWhen: string, newWhen: string, news: string, url: string) {
    return {
        subject: `New time for your class: ${title}`,
        text: [
            `Hi ${name},`,
            "",
            `The tutor changed the time of "${title}".`,
            `It was: ${oldWhen}`,
            `It is now: ${newWhen} (Bangladesh time)`,
            "",
            news,
            url,
        ].join("\n"),
        html: emailFrame(`
    <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 12px;color:#b9c7be">The tutor changed the time of <b style="color:#f3f1e7">${escapeHtml(title)}</b>.</p>
    <p style="margin:0 0 12px;color:#b9c7be">It was: ${escapeHtml(oldWhen)}<br>It is now: <b style="color:#f3f1e7">${escapeHtml(newWhen)}</b> (Bangladesh time)</p>
    <p style="margin:0 0 20px;color:#b9c7be">${escapeHtml(news)}</p>
    ${emailButton("Open My classes", url)}`),
    };
}
export function classReminderEmail(name: string, title: string, when: string, url: string) {
    return {
        subject: `Starts at ${when}: ${title}`,
        text: [`Hi ${name},`, "", `Your class "${title}" starts at ${when} (Bangladesh time).`, "Join it from here:", url].join("\n"),
        html: emailFrame(`
    <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 20px;color:#b9c7be">Your class <b style="color:#f3f1e7">${escapeHtml(title)}</b> starts at ${escapeHtml(when)} (Bangladesh time). You can join from 15 minutes before.</p>
    ${emailButton("Open the class", url)}`),
    };
}

export function homeworkReminderEmail(name: string, title: string, course: string, due: string, url: string) {
    return {
        subject: `Due ${due}: ${title}`,
        text: [
            `Hi ${name},`,
            "",
            `The homework "${title}" in ${course} is due ${due} (Bangladesh time), and you haven't handed it in yet.`,
            url,
        ].join("\n"),
        html: emailFrame(`
    <p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 20px;color:#b9c7be">The homework <b style="color:#f3f1e7">${escapeHtml(title)}</b> in ${escapeHtml(course)} is due ${escapeHtml(due)} (Bangladesh time), and you haven't handed it in yet.</p>
    ${emailButton("Open the homework", url)}`),
    };
}
