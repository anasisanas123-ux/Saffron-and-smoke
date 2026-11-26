import { ImageResponse } from "next/og";
import { RESTAURANT_NAME } from "@/lib/format";

// PNG icons for the installable staff / owner apps: /app-icon/staff-192, /app-icon/owner-512, …
const SIZES = [192, 512];

export async function GET(_req: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  const [who, s] = variant.split("-");
  const size = SIZES.includes(Number(s)) ? Number(s) : 192;
  const owner = who === "owner";
  const initials = RESTAURANT_NAME.split(/[^A-Za-z]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "R";
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: owner ? "linear-gradient(135deg, #1c1917, #44403c)" : "linear-gradient(135deg, #f59e0b, #ea580c)",
          color: owner ? "#fbbf24" : "#1c1917",
        }}
      >
        <div style={{ fontSize: size * 0.42, fontWeight: 800, lineHeight: 1 }}>{initials}</div>
        <div style={{ fontSize: size * 0.11, fontWeight: 700, marginTop: size * 0.04, letterSpacing: size * 0.01 }}>{owner ? "OWNER" : "STAFF"}</div>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
