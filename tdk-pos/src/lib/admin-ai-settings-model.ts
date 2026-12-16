export const ADMIN_AI_SETTING_KEYS = ["ai_admin_v1_enabled", "ai_admin_v1_description_model", "ai_admin_v1_translation_model", "ai_admin_v1_description_enabled", "ai_admin_v1_translation_enabled"] as const;
export const ADMIN_AI_INPUT_TOKEN_LIMIT = 4096;
export const ADMIN_AI_OUTPUT_TOKEN_LIMIT = 2048;
export type AdminAiSettings = { enabled: boolean; descriptionModel: string | null; translationModel: string | null; descriptionEnabled: boolean; translationEnabled: boolean };

/** Missing settings are OFF and have no implicit customer-model fallback. */
export function decodeAdminAiSettings(rows: ReadonlyArray<{ settingKey: string; settingValue: string }>): AdminAiSettings {
  const values = new Map(rows.map(row => [row.settingKey, row.settingValue]));
  const read = (key: typeof ADMIN_AI_SETTING_KEYS[number], fallback: unknown) => values.has(key) ? JSON.parse(values.get(key)!) : fallback;
  const enabled = read(ADMIN_AI_SETTING_KEYS[0], false);
  const descriptionModel = read(ADMIN_AI_SETTING_KEYS[1], null);
  const translationModel = read(ADMIN_AI_SETTING_KEYS[2], null);
  const descriptionEnabled = read(ADMIN_AI_SETTING_KEYS[3], enabled), translationEnabled = read(ADMIN_AI_SETTING_KEYS[4], enabled);
  const validModel = (value: unknown) => value === null || typeof value === "string" && /^[A-Za-z0-9_.:-]{1,160}$/.test(value);
  if (typeof enabled !== "boolean" || typeof descriptionEnabled !== "boolean" || typeof translationEnabled !== "boolean" || !validModel(descriptionModel) || !validModel(translationModel)) throw new Error("INVALID_ADMIN_AI_SETTINGS");
  return { enabled, descriptionModel: descriptionModel as string | null, translationModel: translationModel as string | null, descriptionEnabled, translationEnabled };
}
