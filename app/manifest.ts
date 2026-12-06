import type { MetadataRoute } from "next";

/**
 * Installable app. On Android, "Share → HackVault" from Instagram, X,
 * LinkedIn or the gallery sends the post or screenshot straight to the Inbox.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HackVault",
    short_name: "HackVault",
    description: "Capture hackathons from anywhere; HackVault finds the dates and keeps your timetable.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#FFFDF7",
    theme_color: "#FFDE00",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [{ name: "images", accept: ["image/png", "image/jpeg", "image/webp"] }],
      },
    },
  } as MetadataRoute.Manifest;
}
