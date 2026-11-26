import { RESTAURANT_NAME } from "@/lib/format";

// Web app manifest for the installable staff app ("Add to Home screen").
export function GET() {
  return Response.json(
    {
      name: `${RESTAURANT_NAME} · Staff`,
      short_name: "Staff",
      id: "/staff",
      start_url: "/staff/kitchen",
      scope: "/staff",
      display: "standalone",
      background_color: "#f5f5f4",
      theme_color: "#f59e0b",
      icons: [
        { src: "/app-icon/staff-192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/app-icon/staff-512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/app-icon/staff-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
