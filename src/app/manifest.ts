import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "The North Stock",
    short_name: "The North Stock",
    description: "Offline-first stock control for your warehouses.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#F2F5F9",
    theme_color: "#0B1B2E",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
