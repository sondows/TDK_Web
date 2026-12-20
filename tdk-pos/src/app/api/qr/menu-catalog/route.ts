import { loadQrMenuCatalog } from "@/lib/qr-menu-catalog";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { HOS_PERSON_SETTING_KEYS, qrAgeGuidance } from "@/lib/hos-person-settings";
import { loadQrMenuTranslations } from "@/lib/qr-menu-translations-server";
import { publicPromotionRules } from "@/lib/promotion-store";
import { loadQrPromotionNames, withQrPromotionNames } from "@/lib/qr-promotion-names";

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
    const promotions = await db.transaction(async tx => {
      const rules = await publicPromotionRules(tx, catalog.menus.map(menu => menu.menuId));
      const names = await loadQrPromotionNames(tx, rules.map(rule => rule.promotionId));
      return rules.map(rule => withQrPromotionNames(rule, names));
    }, { isolationLevel: "repeatable read", accessMode: "read only" }).catch(error => {
      console.warn("QR promotion labels unavailable", { code: (error as { code?: string }).code });
      return [];
    });
    return Response.json({ success: true, ...catalog, translations, promotions, ageGuidance: qrAgeGuidance(ageRows) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("QR menu catalog unavailable", { code: (error as { code?: string }).code });
    return Response.json({ success: false, message: "메뉴 정보를 불러오지 못했습니다." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
