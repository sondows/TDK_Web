import "server-only";

import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import {
  DEFAULT_KDS_COOKING_SETTINGS,
  isKdsCookingSettings,
  type KdsCookingSettings,
} from "@/lib/kds-model";

export const KDS_COOKING_SETTING_KEYS = {
  first: "kds_boil_time_1",
  second: "kds_boil_time_2",
  third: "kds_boil_time_3",
  default: "kds_boil_time_default",
} as const;

const columns = { key: systemSettings.settingKey, value: systemSettings.settingValue };
const cookingKeys = inArray(systemSettings.settingKey, Object.values(KDS_COOKING_SETTING_KEYS));

function readCookingSettings(rows: { key: string; value: string }[]): KdsCookingSettings {
  const values = new Map(rows.map(row => [row.key, Number(row.value)]));
  return {
    boilTimeOptions: [
      values.get(KDS_COOKING_SETTING_KEYS.first) ?? DEFAULT_KDS_COOKING_SETTINGS.boilTimeOptions[0],
      values.get(KDS_COOKING_SETTING_KEYS.second) ?? DEFAULT_KDS_COOKING_SETTINGS.boilTimeOptions[1],
      values.get(KDS_COOKING_SETTING_KEYS.third) ?? DEFAULT_KDS_COOKING_SETTINGS.boilTimeOptions[2],
    ],
    defaultBoilTimeMinutes: values.get(KDS_COOKING_SETTING_KEYS.default) ?? DEFAULT_KDS_COOKING_SETTINGS.defaultBoilTimeMinutes,
  };
}

export async function getKdsCookingSettings(): Promise<KdsCookingSettings> {
  const rows = await db.select(columns).from(systemSettings).where(cookingKeys);
  const settings = readCookingSettings(rows);
  return isKdsCookingSettings(settings) ? settings : DEFAULT_KDS_COOKING_SETTINGS;
}

export async function setKdsDefaultBoilTime(minutes: number, staffId: number): Promise<KdsCookingSettings | null> {
  return db.transaction(async tx => {
    // Keep the current ADM options stable through validation and the default write.
    const rows = await tx.select(columns).from(systemSettings).where(cookingKeys).for("update");
    const current = readCookingSettings(rows);
    const settings = { ...current, defaultBoilTimeMinutes: minutes };
    if (!isKdsCookingSettings(settings)) return null;
    if (minutes !== current.defaultBoilTimeMinutes) {
      const settingValue = String(minutes);
      await tx.insert(systemSettings).values({ settingKey: KDS_COOKING_SETTING_KEYS.default, settingValue, updatedByStaffId: staffId })
        .onDuplicateKeyUpdate({ set: { settingValue, updatedByStaffId: staffId, updatedAt: new Date() } });
    }
    return settings;
  }, { isolationLevel: "repeatable read" });
}
