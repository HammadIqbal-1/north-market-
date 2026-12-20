import nodemailer from "nodemailer";

const SUBJECT = { signup: "Confirm your email", "new-device": "Sign-in code", reset: "Password reset code" } as const;
const INTRO = {
  signup: "Welcome. Enter this code to confirm your email and finish creating your admin account.",
  "new-device": "Someone signed in with your password on a new device. Enter this code to let them in.",
  reset: "Enter this code to choose a new password.",
} as const;

/** Brand colours are repeated here as hex because email clients ignore CSS variables. Keep in step with globals.css. */
function html(code: string, purpose: keyof typeof SUBJECT) {
  return `<!doctype html><html><body style="margin:0;background:#f2f5f9;font-family:Helvetica,Arial,sans-serif;color:#0b1b2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f5f9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#ffffff;border:1px solid #dbe3ed;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b1b2e;padding:22px 28px;font-size:20px;font-weight:800;color:#ffffff;letter-spacing:.2px">The North <span style="color:#2dd4a7">Stock</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;color:#0b1b2e">${SUBJECT[purpose]}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.5;color:#566a80">${INTRO[purpose]}</p>
<div style="background:#e4ebf4;border-radius:12px;padding:18px;text-align:center;font-size:34px;font-weight:800;letter-spacing:10px;color:#0b1b2e;font-family:'Courier New',monospace">${code}</div>
<p style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#566a80">This code expires in 10 minutes. If you did not ask for it, ignore this email: nothing changes and no one gets in without it.</p>
</td></tr>
<tr><td style="background:#e4ebf4;padding:14px 28px;font-size:12px;color:#566a80">Know what is on every shelf. &middot; The North Stock</td></tr>
</table></td></tr></table></body></html>`;
}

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
      html: html(code, purpose),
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
    .sendMail({ from: `The North Stock <${MAIL_FROM ?? SMTP_USER}>`, to, subject: "You have been added to The North Stock", text });
}
