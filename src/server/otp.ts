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

/**
 * Replaces any pending code for this purpose and email. Returns the plain code to email.
 * Wrong guesses already used carry over to the new code while the old one is still live, so asking for a fresh code is not a way
 * to get five more tries. A row that has used them all keeps its old expiry too, so re-issuing cannot extend the lock.
 */
export async function issueOtp(email: string, purpose: Purpose, payload?: unknown) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  await OtpModel.findByIdAndUpdate(
    `${purpose}:${email}`,
    [
      { $set: { attempts: { $cond: [{ $gt: ["$expiresAt", now] }, { $ifNull: ["$attempts", 0] }, 0] } } },
      { $set: {
        codeHash: hmac(`${email}:${code}`),
        payload: { $literal: payload ?? null }, // $literal: a stored value that starts with "$" must not be read as a field name
        expiresAt: { $cond: [{ $gte: ["$attempts", MAX_TRIES] }, "$expiresAt", new Date(now.getTime() + TTL_MS)] },
      } },
    ],
    { upsert: true, updatePipeline: true },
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
  // Single use: of two parallel requests with the right code, only the one that actually deletes the row gets through.
  if (!(await OtpModel.findOneAndDelete({ _id, codeHash: row.codeHash }))) return null;
  return { payload: row.payload as unknown };
}
