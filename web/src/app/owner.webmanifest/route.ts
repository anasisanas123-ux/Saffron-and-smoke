import { RESTAURANT_NAME } from "@/lib/format";

// Web app manifest for the installable owner app ("Add to Home screen").
export function GET() {
  return Response.json(
    {
      name: `${RESTAURANT_NAME} · Owner`,
      short_name: "Owner",
      id: "/owner",
      start_url: "/owner",
      scope: "/owner",
      display: "standalone",
      background_color: "#f5f5f4",
      theme_color: "#1c1917",
      icons: [
        { src: "/app-icon/owner-192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/app-icon/owner-512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/app-icon/owner-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
