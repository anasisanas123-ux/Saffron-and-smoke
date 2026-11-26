export function pkr(amount: number): string {
  return "Rs " + amount.toLocaleString("en-PK");
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m ago`;
}

export function siteUrl(): string {
  const url =
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return url.replace(/\/$/, "");
}

export const RESTAURANT_NAME = process.env.NEXT_PUBLIC_RESTAURANT_NAME || "Saffron & Smoke";

/** 360° spins and 3D/AR models are hidden unless NEXT_PUBLIC_SHOW_3D=true (photos only). */
export const SHOW_3D = process.env.NEXT_PUBLIC_SHOW_3D === "true";
