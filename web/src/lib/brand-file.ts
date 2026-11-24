import { readFile } from "fs/promises";
import path from "path";
import type { BrandFileKind } from "./brand-public";
import { getBrandLogoPath } from "./brand-settings";
import { mimeFromStoragePath, resolveUploadPath } from "./uploads";

export type BrandAsset = {
  data: Buffer;
  contentType: string;
};

export function brandAssetDataUrl(asset: BrandAsset): string {
  const type = asset.contentType || "image/png";
  return `data:${type};base64,${asset.data.toString("base64")}`;
}

/** Uploaded mark, or the CRM logo when the tab icon was never set. */
export async function readBrandAsset(
  kind: BrandFileKind,
): Promise<BrandAsset | null> {
  let storagePath = await getBrandLogoPath(kind);
  if (!storagePath && kind === "icon") {
    storagePath = await getBrandLogoPath("crm");
  }
  if (!storagePath) return null;
  try {
    const data = await readFile(resolveUploadPath(storagePath));
    return { data, contentType: mimeFromStoragePath(storagePath) };
  } catch {
    return null;
  }
}

export async function readDefaultLogo(): Promise<BrandAsset> {
  const file = path.join(process.cwd(), "public", "brand", "bsg-logo.png");
  const data = await readFile(file);
  return { data, contentType: "image/png" };
}
