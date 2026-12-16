import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt from node:crypto: memory-hard like argon2id, no native dependency to build on Vercel.
const N = 2 ** 15, R = 8, P = 1, KEYLEN = 64;
const derive = (pw: string, salt: Buffer, o: ScryptOptions) =>
  new Promise<Buffer>((res, rej) => scrypt(pw, salt, KEYLEN, o, (e, k) => (e ? rej(e) : res(k))));
const opts = (n: number, r: number, p: number): ScryptOptions => ({ N: n, r, p, maxmem: 128 * n * r * 2 });

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await derive(pw, salt, opts(N, R, P));
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [alg, n, r, p, salt, key] = stored.split("$");
  if (alg !== "scrypt" || !key) return false;
  const want = Buffer.from(key, "base64");
  const got = await derive(pw, Buffer.from(salt, "base64"), opts(+n, +r, +p));
  return want.length === got.length && timingSafeEqual(want, got);
}
