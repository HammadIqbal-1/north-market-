import nodemailer from "nodemailer";

const SUBJECT = { signup: "Confirm your email", "new-device": "Sign-in code", reset: "Password reset code" } as const;
const INTRO = {
  signup: "Welcome. Enter this code to confirm your email and finish creating your admin account.",
  "new-device": "Someone signed in with your password on a new device. Enter this code to let them in.",
  reset: "Enter this code to choose a new password.",
} as const;

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The one email design, used by every mail: navy header, a big code box, an optional extra block, a small note. `extra` and `intro` are
 * trusted HTML (escape anything a person typed before passing it in). Brand colours are repeated here as hex because email clients
 * ignore CSS variables. Keep in step with globals.css.
 */
function layout({ heading, intro, code, extra = "", note }: { heading: string; intro: string; code: string; extra?: string; note: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f2f5f9;font-family:Helvetica,Arial,sans-serif;color:#0b1b2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f5f9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#ffffff;border:1px solid #dbe3ed;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b1b2e;padding:22px 28px;font-size:20px;font-weight:800;color:#ffffff;letter-spacing:.2px">The North <span style="color:#2dd4a7">Stock</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;color:#0b1b2e">${heading}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.5;color:#566a80">${intro}</p>
<div style="background:#e4ebf4;border-radius:12px;padding:18px;text-align:center;font-size:34px;font-weight:800;letter-spacing:10px;color:#0b1b2e;font-family:'Courier New',monospace">${code}</div>
${extra}<p style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#566a80">${note}</p>
</td></tr>
<tr><td style="background:#e4ebf4;padding:14px 28px;font-size:12px;color:#566a80">Know what is on every shelf. &middot; The North Stock</td></tr>
</table></td></tr></table></body></html>`;
}

/** What to do next, per kind of code. The reset email has no link on purpose: the code step lives in the page the person already has open, and a link built from a request header would be an attack surface. */
const STEPS: Partial<Record<keyof typeof SUBJECT, string>> = {
  reset: "1. Go back to the page where you asked for the code (keep it open in the same browser)<br>2. Enter the code<br>3. Choose your new password",
};

export const otpHtml = (code: string, purpose: keyof typeof SUBJECT) =>
  layout({
    heading: SUBJECT[purpose], intro: INTRO[purpose], code,
    extra: STEPS[purpose] ? `<p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#0b1b2e">${STEPS[purpose]}</p>\n` : "",
    note: purpose === "reset"
      ? "This code expires in 10 minutes. If you did not ask for it, ignore this email: your password stays the same and no one gets in without the code."
      : "This code expires in 10 minutes. If you did not ask for it, ignore this email: nothing changes and no one gets in without it.",
  });

/** The invite email's body. The name is typed by the admin, so it is escaped; the link is built by us. */
export const inviteHtml = (to: string, name: string, code: string, link: string) =>
  layout({
    heading: `Welcome, ${esc(name)}`,
    intro: "You have been added to The North Stock. Enter this code to join and choose your own password.",
    code,
    extra: `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px auto 0"><tr><td style="background:#2dd4a7;border-radius:12px"><a href="${esc(link)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:800;color:#052019;text-decoration:none">Join The North Stock</a></td></tr></table>
<p style="margin:18px 0 0;font-size:14px;line-height:1.6;color:#0b1b2e">1. Open the button above, or go to <span style="color:#566a80">${esc(link)}</span><br>2. Enter your email <strong>${esc(to)}</strong> and the code<br>3. Choose your password</p>\n`,
    note: "This code works for 7 days and gives 5 tries. If you were not expecting this email, ignore it: nothing changes until the code is entered.",
  });

export async function sendOtpMail(to: string, code: string, purpose: keyof typeof SUBJECT) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP is not configured");
    console.log(`[dev mail] ${purpose} code for ${to}: ${code}`); // dev only, never in production
    return;
  }
  await nodemailer
    .createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT ?? 587), secure: SMTP_SECURE === "true", auth: { user: SMTP_USER, pass: SMTP_PASS } })
    .sendMail({
      from: `The North Stock <${MAIL_FROM ?? SMTP_USER}>`,
      to,
      subject: `${SUBJECT[purpose]}: ${code}`,
      text: `${INTRO[purpose]}\n\nYour code: ${code}\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.`,
      html: otpHtml(code, purpose),
    });
}

/** Tells a newly added person their invite code and where to use it. The code is the proof they own this inbox and were invited. */
export async function sendInviteMail(to: string, name: string, code: string, origin: string) {
  const link = `${origin}/join`;
  const text = `Hi ${name},\n\nYou have been added to The North Stock.\n\nYour invite code: ${code}\n\nOpen ${link}, enter this email address (${to}) and the code, then choose your password. The code works for 7 days and gives 5 tries.\n\nIf you were not expecting this, ignore this email.`;
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP is not configured");
    console.log(`[dev mail] invite for ${to}: ${text}`); // dev only, never in production
    return;
  }
  await nodemailer
    .createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT ?? 587), secure: SMTP_SECURE === "true", auth: { user: SMTP_USER, pass: SMTP_PASS } })
    .sendMail({ from: `The North Stock <${MAIL_FROM ?? SMTP_USER}>`, to, subject: "You have been added to The North Stock", text, html: inviteHtml(to, name, code, link) });
}
