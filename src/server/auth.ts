import { randomBytes, randomUUID } from "node:crypto";
import { sendOtpMail } from "./mail";
import { MetaModel, RateLimitModel, SessionModel, UserModel } from "./models";
import { consumeOtp, hmac, issueOtp } from "./otp";
import { OtpModel } from "./models";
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

/**
 * Ceilings that count only failures. `limit` counts every request, so a stranger who knows an email could fill it and lock that
 * person out. Here asking costs nothing; only a recorded failure (wrong password, wrong code) counts toward the ceiling.
 */
export async function assertUnder(key: string, max: number) {
  const row = await RateLimitModel.findOne({ _id: key, expiresAt: { $gt: new Date() } }).lean();
  if (row && row.n >= max) throw new AuthError(429, "Too many attempts. Wait a few minutes and try again.");
}
export async function recordFailure(key: string, seconds: number) {
  await RateLimitModel.updateOne({ _id: key }, { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + seconds * 1000) } }, { upsert: true });
}
/** A browser that already passed an emailed code for this account. It skips the email-wide failure ceiling, so a stranger filling it cannot block the real person. */
export async function isTrustedDevice(email: string, deviceToken: string) {
  const user = await UserModel.findOne({ email, active: true }).select("trustedDevices").lean();
  return !!user?.trustedDevices.includes(hmac(deviceToken));
}

export const BAD_CODE = new AuthError(400, "That code is wrong or has expired.");
/** Same answer to the caller as BAD_CODE, but a distinct object: only this one is counted toward the email-wide failure ceiling.
 * A request without the cookie of the browser that asked is BAD_CODE, so a stranger cannot fill the real person's ceiling. */
export const WRONG_CODE = new AuthError(400, "That code is wrong or has expired.");

const dummyHash = hashPassword("not-a-real-password"); // burned on unknown emails so timing does not reveal who has an account

/** First owner only: refuses once any account exists. Emails a code; nothing is saved as a user yet. */
export async function startSignup(name: string, email: string, password: string) {
  // Only the named person may claim the first owner account, so a stranger cannot grab it before the real owner does.
  // Production fails closed: no FIRST_OWNER_EMAIL, no sign-up.
  const allowed = process.env.FIRST_OWNER_EMAIL?.trim().toLowerCase();
  if (allowed ? allowed !== email : process.env.NODE_ENV === "production") throw new AuthError(403, "This email cannot create the first account.");
  if (await UserModel.exists({})) throw new AuthError(403, "Setup is already done. Ask an owner to invite you.");
  const code = await issueOtp(email, "signup", { name, passwordHash: await hashPassword(password) });
  await sendOtpMail(email, code, "signup");
}

/** The password is sent again here. If someone else re-registered this email with their own password, the code in the owner's
 * inbox belongs to that attempt and the owner's password will not match, so the takeover fails instead of succeeding. */
export async function finishSignup(email: string, code: string, password: string) {
  const otp = await consumeOtp(email, "signup", code);
  if (!otp) throw WRONG_CODE;
  const { name, passwordHash } = otp.payload as { name: string; passwordHash: string };
  if (!(await verifyPassword(password, passwordHash))) throw WRONG_CODE;
  // A lock left behind with no owner (a sign-up that failed half way, or an owner deleted by hand) must not block sign-up forever,
  // so a lock older than 5 minutes is cleared while no user exists. A fresh one means another sign-up is finishing right now.
  if (!(await UserModel.exists({}))) {
    await MetaModel.deleteOne({ _id: "first-owner", $or: [{ at: { $lt: new Date(Date.now() - 5 * 60_000) } }, { at: { $exists: false } }] });
  }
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
  // The code is tied to this browser through a cookie set after the correct password, so knowing the email (or even a code) elsewhere is not enough.
  const bind = randomBytes(24).toString("base64url");
  await sendOtpMail(email, await issueOtp(email, "new-device", { bind: hmac(bind) }), "new-device");
  return { otp: true as const, bind };
}

export async function finishLogin(email: string, code: string, bind?: string) {
  // Checked before the code is counted, so a stranger without the cookie cannot use up the real user's tries.
  const row = await OtpModel.findById(`new-device:${email}`);
  const want = (row?.payload as { bind?: string } | undefined)?.bind;
  if (!bind || !want || hmac(bind) !== want) throw BAD_CODE;
  if (!(await consumeOtp(email, "new-device", code))) throw WRONG_CODE;
  const user = await UserModel.findOne({ email, active: true });
  if (!user) throw BAD_CODE;
  return user;
}

/**
 * Remembers this browser after a successful OTP and returns the cookie value. A browser keeps ONE tag: when it already has a real
 * one (from anyone who signed in on it before) that tag is reused and added to this person too, so a salesman signing in on the
 * admin's browser does not make the admin's next sign-in ask for a code again. A made-up value is never kept.
 */
export async function trustDevice(userId: string, existing?: string) {
  const token = existing && /^[A-Za-z0-9_-]{32,}$/.test(existing) ? existing : randomBytes(32).toString("base64url");
  const h = hmac(token);
  await UserModel.updateOne({ _id: userId, trustedDevices: { $ne: h } }, { $push: { trustedDevices: { $each: [h], $slice: -5 } } });
  return token;
}

/**
 * Prepares a reset code if the account exists. Always returns a browser-binding token so the reply is identical for unknown emails.
 * The mail itself is returned as `send` for the caller to run after the answer has gone out: waiting for the mail server only when
 * the account exists would make the response slower for real accounts and show which emails have one.
 * A reset that is already waiting is never replaced by a stranger's request: only the browser that asked (it carries the matching
 * `pendingBind`) may ask again, which keeps its binding and sends a fresh code. Anyone else gets a useless token and no mail.
 */
export async function startReset(email: string, pendingBind?: string) {
  const live = await OtpModel.findOne({ _id: `reset:${email}`, expiresAt: { $gt: new Date() } }).lean();
  const mine = !!pendingBind && (live?.payload as { bind?: string } | undefined)?.bind === hmac(pendingBind);
  if (live && !mine) return { bind: randomBytes(24).toString("base64url"), send: undefined };
  const bind = mine ? pendingBind! : randomBytes(24).toString("base64url");
  let send: (() => Promise<void>) | undefined;
  if (await UserModel.exists({ email, active: true })) {
    const code = await issueOtp(email, "reset", { bind: hmac(bind) });
    send = () => sendOtpMail(email, code, "reset");
  }
  return { bind, send };
}

/** Needs the code and the cookie from the browser that asked. A new password signs out every device and forgets trusted devices. */
export async function finishReset(email: string, code: string, password: string, bind?: string) {
  const row = await OtpModel.findById(`reset:${email}`); // checked before the code is counted, as in finishLogin
  const want = (row?.payload as { bind?: string } | undefined)?.bind;
  if (!bind || !want || hmac(bind) !== want) throw BAD_CODE;
  if (!(await consumeOtp(email, "reset", code))) throw WRONG_CODE;
  const user = await UserModel.findOneAndUpdate({ email, active: true }, { passwordHash: await hashPassword(password), trustedDevices: [] });
  if (!user) throw BAD_CODE;
  await SessionModel.deleteMany({ userId: user._id });
  await OtpModel.deleteMany({ _id: { $in: [`new-device:${email}`, `signup:${email}`] } }); // no old code outlives the password it was issued for
  return user; // the emailed code proved the mailbox, so the caller signs this browser in and trusts it
}
