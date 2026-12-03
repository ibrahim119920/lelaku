import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lelaku",
    short_name: "Lelaku",
    description: "Temukan teman seperjalanan dan rencanakan perjalanan bersama.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#e7f5dc",
    theme_color: "#728156",
    icons: [
      { src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}