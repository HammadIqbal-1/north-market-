import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { OtpModel } from "./models";

export type Purpose = "signup" | "new-device" | "reset";
const TTL_MS = 10 * 60_000;
const MAX_TRIES = 5;

/** Keyed hash: a leaked database alone cannot be used to recover a 6-digit code or a device token. */
export function hmac(value: string) {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is missing or shorter than 32 characters");
  return createHmac("sha256", s).update(value).digest("hex");
}

/** Replaces any pending code for this purpose and email. Returns the plain code to email. */
export async function issueOtp(email: string, purpose: Purpose, payload?: unknown) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await OtpModel.findByIdAndUpdate(
    `${purpose}:${email}`,
    { codeHash: hmac(`${email}:${code}`), attempts: 0, expiresAt: new Date(Date.now() + TTL_MS), payload },
    { upsert: true },
  );
  return code;
}

/** Counts the try before comparing, so parallel guesses cannot beat the limit. Returns the payload, or null. */
export async function consumeOtp(email: string, purpose: Purpose, code: string) {
  const _id = `${purpose}:${email}`;
  const row = await OtpModel.findOneAndUpdate(
    { _id, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_TRIES } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!row) return null;
  const want = Buffer.from(row.codeHash), got = Buffer.from(hmac(`${email}:${code}`));
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  await OtpModel.deleteOne({ _id });
  return { payload: row.payload as unknown };
}
