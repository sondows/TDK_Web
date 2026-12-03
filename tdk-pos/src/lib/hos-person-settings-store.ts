import "server-only";

import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { HOS_PERSON_SETTING_KEYS, normalizeHosPersonSettings, resolveHosPersonSettings, type HosPersonSettings } from "@/lib/hos-person-settings";

export async function readHosPersonSettings() {
  const rows = await db.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
    .from(systemSettings).where(inArray(systemSettings.settingKey, Object.values(HOS_PERSON_SETTING_KEYS)));
  return resolveHosPersonSettings(rows);
}

export async function saveHosPersonSettings(input: unknown, updatedByStaffId: number): Promise<HosPersonSettings | null> {
  const settings = normalizeHosPersonSettings(input);
  if (!settings) return null;
  await db.transaction(async tx => {
    for (const key of Object.keys(HOS_PERSON_SETTING_KEYS) as Array<keyof HosPersonSettings>) {
      const settingKey = HOS_PERSON_SETTING_KEYS[key];
      const settingValue = settings[key];
      await tx.insert(systemSettings).values({ settingKey, settingValue, updatedByStaffId })
        .onDuplicateKeyUpdate({ set: { settingValue, updatedAt: new Date(), updatedByStaffId } });
    }
  });
  return settings;
}
