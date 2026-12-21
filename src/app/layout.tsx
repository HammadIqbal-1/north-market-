import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Bricolage_Grotesque } from "next/font/google";
import { Providers } from "./providers";
import { THEME_INIT } from "@/features/settings/theme";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "The North Stock", template: "%s · The North Stock" },
  description: "Offline-first stock control for your warehouses.",
  appleWebApp: { capable: true, title: "The North Stock", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/brand/north-mark.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#0B1B2E", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined; // set by src/proxy.ts; makes pages render per request
  return (
    <html lang="en" suppressHydrationWarning className={`${bricolage.variable} h-full antialiased`}>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT }} /></head>
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
