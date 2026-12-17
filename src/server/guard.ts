import { AuthError } from "./auth";

const originHost = (o: string) => { try { return new URL(o).host; } catch { return ""; } };

/** Writes must come from this site and carry JSON. Browsers always send Sec-Fetch-Site (or at least Origin) on a POST,
 * so a request with neither is not a browser on our page and is refused. */
export function guardRequest(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const cross = new AuthError(403, "Cross-site requests are not allowed.");
  if (site) { if (site !== "same-origin" && site !== "none") throw cross; }
  else if (origin) { if (originHost(origin) !== req.headers.get("host")) throw cross; }
  else throw cross;
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new AuthError(415, "Send JSON.");
}
