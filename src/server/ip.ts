/** Only on Vercel are x-vercel-forwarded-for and x-real-ip set by the platform; anywhere else a client can write them, so they are
 * ignored. Then the LAST x-forwarded-for entry (the one our own proxy appended; the first is whatever the client wrote), then
 * "unknown", which callers rate-limit more tightly. */
export const clientIp = (req: Request) =>
  (process.env.VERCEL
    ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim()
    : undefined) ||
  req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
  "unknown";
