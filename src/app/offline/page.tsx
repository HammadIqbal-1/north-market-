export const metadata = { title: "Offline" };

export default function Offline() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-extrabold">You&apos;re offline</h1>
        <p className="mt-2 text-muted">This page isn&apos;t saved on this device yet. Reconnect and open it once.</p>
      </div>
    </main>
  );
}
