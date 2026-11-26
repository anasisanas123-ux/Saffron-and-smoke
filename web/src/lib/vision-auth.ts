import "server-only";
import crypto from "node:crypto";

/** True when the request carries "Authorization: Bearer <VISION_API_KEY>" (the camera PC). */
export function visionAuthorized(req: Request): boolean {
  const expected = process.env.VISION_API_KEY;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !got) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Hide the password inside an RTSP URL before showing it anywhere. */
export function maskSource(source: string): string {
  return source.replace(/^(\w+:\/\/[^:/@]+:)([^@]+)@/, "$1••••@");
}
