import { loadQrMenuCatalog } from "@/lib/qr-menu-catalog";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { HOS_PERSON_SETTING_KEYS, qrAgeGuidance } from "@/lib/hos-person-settings";
import { loadQrMenuTranslations } from "@/lib/qr-menu-translations-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [catalog, ageRows] = await Promise.all([
      loadQrMenuCatalog({ includeShortDescriptions: true }),
      db.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue }).from(systemSettings)
        .where(inArray(systemSettings.settingKey, [HOS_PERSON_SETTING_KEYS.adultAgeGuidance, HOS_PERSON_SETTING_KEYS.childAgeGuidance])),
    ]);
    let translations = {};
    try { translations = await loadQrMenuTranslations(catalog); }
    catch (error) { console.warn("QR menu translations unavailable", { code: (error as { code?: string }).code }); }
    return Response.json({ success: true, ...catalog, translations, ageGuidance: qrAgeGuidance(ageRows) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("QR menu catalog unavailable", { code: (error as { code?: string }).code });
    return Response.json({ success: false, message: "메뉴 정보를 불러오지 못했습니다." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
