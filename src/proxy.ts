import { NextResponse, type NextRequest } from "next/server";

/**
 * Content Security Policy with a per-request nonce. Report-Only for now: browsers log what would be blocked but block nothing.
 * Switch HEADER to "Content-Security-Policy" once the app loads cleanly with no violations (scanner WASM, service worker, print).
 * style-src keeps 'unsafe-inline' because React and Tailwind set style attributes; scripts are the part that matters for XSS.
 */
const HEADER = "Content-Security-Policy-Report-Only";

// Pages anyone may open. Everything else needs the session cookie to exist, so a signed-out visitor never gets app HTML at all.
// This only checks the cookie is present; the server still validates it on every API call and AppShell checks /api/auth/me.
const OPEN = ["/login", "/signup", "/forgot", "/offline", "/manifest.webmanifest", "/icon.png"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!OPEN.includes(pathname) && !req.cookies.has("ns_session")) return NextResponse.redirect(new URL("/login", req.url));
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development"; // React dev tooling needs eval
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set(HEADER, csp); // Next reads the nonce from here and stamps its own scripts
  const res = NextResponse.next({ request: { headers } });
  res.headers.set(HEADER, csp);
  return res;
}

export const config = {
  matcher: [{ source: "/((?!api|_next/static|_next/image|serwist|favicon.ico|icons|brand|vendor).*)", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] }],
};
