import { randomBytes, randomUUID } from "node:crypto";
import { sendOtpMail } from "./mail";
import { MetaModel, RateLimitModel, UserModel } from "./models";
import { consumeOtp, hmac, issueOtp } from "./otp";
import { hashPassword, verifyPassword } from "./password";

export class AuthError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Fixed-window limit. Throws 429 once `max` hits are counted inside `seconds`. */
export async function limit(key: string, max: number, seconds: number) {
  const row = await RateLimitModel.findOneAndUpdate(
    { _id: key },
    { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + seconds * 1000) } },
    { upsert: true, returnDocument: "after" },
  );
  if (row.n > max) throw new AuthError(429, "Too many attempts. Wait a few minutes and try again.");
}

const BAD_CODE = new AuthError(400, "That code is wrong or has expired.");
const dummyHash = hashPassword("not-a-real-password"); // burned on unknown emails so timing does not reveal who has an account

/** First owner only: refuses once any account exists. Emails a code; nothing is saved as a user yet. */
export async function startSignup(name: string, email: string, password: string) {
  if ((await UserModel.exists({})) || (await MetaModel.exists({ _id: "first-owner" }))) {
    throw new AuthError(403, "Setup is already done. Ask an owner to invite you.");
  }
  const code = await issueOtp(email, "signup", { name, passwordHash: await hashPassword(password) });
  await sendOtpMail(email, code, "signup");
}

export async function finishSignup(email: string, code: string) {
  const otp = await consumeOtp(email, "signup", code);
  if (!otp) throw BAD_CODE;
  const { name, passwordHash } = otp.payload as { name: string; passwordHash: string };
  try { await MetaModel.create({ _id: "first-owner" }); } // unique _id: only one sign-up can win
  catch { throw new AuthError(403, "Setup is already done. Ask an owner to invite you."); }
  try { return await UserModel.create({ _id: randomUUID(), name, email, passwordHash, role: "owner" }); }
  catch (e) { await MetaModel.deleteOne({ _id: "first-owner" }); throw e; }
}

/** Right password on a trusted device returns the user. Otherwise a code is emailed and the caller must finishLogin. */
export async function startLogin(email: string, password: string, deviceToken?: string) {
  const user = await UserModel.findOne({ email, active: true });
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok) throw new AuthError(401, "Wrong email or password.");
  if (deviceToken && user.trustedDevices.includes(hmac(deviceToken))) return { user };
  await sendOtpMail(email, await issueOtp(email, "new-device"), "new-device");
  return { otp: true as const };
}

export async function finishLogin(email: string, code: string) {
  if (!(await consumeOtp(email, "new-device", code))) throw BAD_CODE;
  const user = await UserModel.findOne({ email, active: true });
  if (!user) throw BAD_CODE;
  return user;
}

/** Remembers this browser after a successful OTP. Returns the cookie value. */
export async function trustDevice(userId: string) {
  const token = randomBytes(32).toString("base64url");
  await UserModel.updateOne({ _id: userId }, { $push: { trustedDevices: { $each: [hmac(token)], $slice: -5 } } });
  return token;
}
