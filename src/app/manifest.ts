import type { MetadataRoute } from "next";
import { messages } from "@/messages/en";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: messages.appName,
    short_name: messages.appName,
    description: messages.appDescription,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f5fa",
    theme_color: "#1e2e62",
    icons: [
      {
        src: "/vault-icon/192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/vault-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/vault-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
