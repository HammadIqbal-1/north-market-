import { ArrowLeft } from "lucide-react";
import Link from "next/link";

/** Goes in a PageHero's `back` slot on any screen reached from a list. */
export function BackLink({ href, children }: { href: string; children: string }) {
  return <Link href={href} className="mb-2 inline-flex min-h-8 items-center gap-1 text-sm opacity-80 hover:underline"><ArrowLeft aria-hidden className="size-4" />{children}</Link>;
}
