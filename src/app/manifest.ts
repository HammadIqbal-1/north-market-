import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "North Smart Houses — Inventory",
    short_name: "North Inventory",
    description: "Offline-first inventory for North Smart Houses warehouses.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#EFE6D3",
    theme_color: "#1F2A33",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
