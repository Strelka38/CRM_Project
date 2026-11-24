import { NextResponse } from "next/server";
import { readBrandAsset, readDefaultLogo } from "@/lib/brand-file";

export const dynamic = "force-dynamic";

/** /favicon.ico is rewritten here so the tab icon follows the uploaded mini-icon. */
export async function GET() {
  const asset = (await readBrandAsset("icon")) ?? (await readDefaultLogo());
  return new NextResponse(new Uint8Array(asset.data), {
    headers: {
      "Content-Type": asset.contentType,
      "Content-Length": String(asset.data.byteLength),
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
