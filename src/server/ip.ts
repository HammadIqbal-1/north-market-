/** Prefers headers Vercel sets itself (a client cannot send them), then the LAST x-forwarded-for entry (the one our proxy appended;
 * the first is whatever the client wrote), then "unknown", which callers rate-limit more tightly. */
export const clientIp = (req: Request) =>
  req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
  req.headers.get("x-real-ip")?.trim() ||
  req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
  "unknown";
