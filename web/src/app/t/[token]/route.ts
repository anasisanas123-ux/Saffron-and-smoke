import { NextResponse } from "next/server";

// QR codes point here (short URL): /t/<qr_token>  ->  /menu?t=<qr_token>
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(`/menu?t=${encodeURIComponent(token)}`, req.url);
  return NextResponse.redirect(url, 307);
}
