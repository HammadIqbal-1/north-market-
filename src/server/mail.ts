import nodemailer from "nodemailer";

const SUBJECT = { signup: "Confirm your email", "new-device": "Sign-in code", reset: "Password reset code" } as const;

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
      text: `Your The North Stock code is ${code}.\nIt expires in 10 minutes. If you did not ask for it, ignore this email.`,
    });
}
