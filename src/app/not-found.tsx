import { ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-extrabold">Page not found</h1>
        <p className="mt-2 text-muted">That page doesn&apos;t exist, or it isn&apos;t built yet.</p>
        <ButtonLink href="/dashboard" className="mt-5">Back to dashboard</ButtonLink>
      </div>
    </main>
  );
}
