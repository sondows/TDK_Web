export const HOS_PERSON_SETTINGS_DEFAULTS = {
  adultLabel: "성인",
  adultAgeGuidance: "13세 이상",
  childLabel: "아동",
  childAgeGuidance: "12세 이하",
} as const;

export type HosPersonSettings = {
  adultLabel: string;
  adultAgeGuidance: string;
  childLabel: string;
  childAgeGuidance: string;
};

export const HOS_PERSON_SETTING_KEYS: Record<keyof HosPersonSettings, string> = {
  adultLabel: "hos.person-settings.adult-label",
  adultAgeGuidance: "hos.person-settings.adult-age-guidance",
  childLabel: "hos.person-settings.child-label",
  childAgeGuidance: "hos.person-settings.child-age-guidance",
};

export const HOS_PERSON_SETTING_MAX_LENGTHS: Record<keyof HosPersonSettings, number> = {
  adultLabel: 40,
  adultAgeGuidance: 60,
  childLabel: 40,
  childAgeGuidance: 60,
};

export function qrAgeGuidance(rows: readonly { settingKey: string; settingValue: string | null }[]) {
  const values = new Map(rows.map(row => [row.settingKey, row.settingValue]));
  const format = (key: "adultAgeGuidance" | "childAgeGuidance") => {
    let value = values.get(HOS_PERSON_SETTING_KEYS[key])?.trim() ?? "";
    if (Array.from(value).length > HOS_PERSON_SETTING_MAX_LENGTHS[key] || /[\u0000-\u001f\u007f]/.test(value)) return "";
    while (value.startsWith("(") && value.endsWith(")")) value = value.slice(1, -1).trim();
    return value ? `(${value})` : "";
  };
  return { adult: format("adultAgeGuidance"), child: format("childAgeGuidance") };
}

export function resolveHosPersonSettings(rows: readonly { settingKey: string; settingValue: string }[]): HosPersonSettings {
  const values = new Map(rows.map(row => [row.settingKey, row.settingValue]));
  return Object.fromEntries((Object.keys(HOS_PERSON_SETTINGS_DEFAULTS) as Array<keyof HosPersonSettings>).map(key => {
    const value = values.get(HOS_PERSON_SETTING_KEYS[key])?.trim();
    const maxLength = HOS_PERSON_SETTING_MAX_LENGTHS[key];
    return [key, value && Array.from(value).length <= maxLength && !/[\u0000-\u001f\u007f]/.test(value)
      ? value : HOS_PERSON_SETTINGS_DEFAULTS[key]];
  })) as HosPersonSettings;
}

export function normalizeHosPersonSettings(input: unknown): HosPersonSettings | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const candidate = input as Record<string, unknown>;
  const result = {} as HosPersonSettings;
  for (const key of Object.keys(HOS_PERSON_SETTINGS_DEFAULTS) as Array<keyof HosPersonSettings>) {
    const value = candidate[key];
    if (typeof value !== "string") return null;
    const normalized = value.trim();
    if (!normalized || Array.from(normalized).length > HOS_PERSON_SETTING_MAX_LENGTHS[key] || /[\u0000-\u001f\u007f]/.test(normalized)) return null;
    result[key] = normalized;
  }
  return result;
}
