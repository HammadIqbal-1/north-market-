// Reachability probe for the sync indicator — navigator.onLine alone isn't proof.
export const dynamic = "force-dynamic";

export const GET = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
export const HEAD = GET;
