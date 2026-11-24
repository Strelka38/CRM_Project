import { NextRequest, NextResponse } from "next/server";
import { readBrandAsset } from "@/lib/brand-file";
import { isBrandFileKind } from "@/lib/brand-public";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind } = await params;
  if (!isBrandFileKind(kind)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const asset = await readBrandAsset(kind);
  if (!asset) {
    return NextResponse.redirect(new URL("/brand/bsg-logo.png", req.url));
  }
  return new NextResponse(new Uint8Array(asset.data), {
    headers: {
      "Content-Type": asset.contentType,
      "Content-Length": String(asset.data.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
