import { brandAssetDataUrl, readBrandAsset, readDefaultLogo } from "@/lib/brand-file";
import { getBrandSettings } from "@/lib/brand-settings";
import type { PrintBrand } from "@/lib/export/quote-zones";

/**
 * Знак для клиентской ссылки читается с диска.
 * HTML КП собирается на сервере, а запрос на свой публичный origin
 * с продакшена часто не доходит — тогда в страницу попадал знак по умолчанию.
 */
export async function loadServerPrintBrand(): Promise<PrintBrand> {
  const settings = await getBrandSettings();
  const asset = settings.kpLogoCustom
    ? await readBrandAsset("kp")
    : await readDefaultLogo().catch(() => null);
  const logoRaw = asset ? brandAssetDataUrl(asset) : null;
  return {
    name: settings.kpName,
    site: settings.kpSite,
    logo: null,
    logoRaw,
    logoUrl: settings.kpLogoUrl,
    invert: settings.kpLogoInvert,
  };
}
