import { isAiReasoningEffort } from "./ai-reasoning-effort";

export const AI_DEFAULTS = {
  prepaidBilling: true, dailyBudgetUsd: null as string | null, monthlyBudgetUsd: null as string | null,
  orderEnabled: false, translationEnabled: false, entranceEnabled: false, tableEnabled: false,
  orderModel: null as string | null, translationModel: null as string | null,
  orderReasoningEffort: "low" as "none" | "low" | "medium" | "high" | "xhigh" | "max",
  entranceLimit: 5, tableLimit: 10, customerChars: 500, staffChars: 500,
  customerOrderLimit: null as number | null, customerTranslationLimit: null as number | null,
  exchangeRateWon: null as number | null,
  orderDailyWon: null as number | null, orderMonthlyWon: null as number | null,
  translationDailyWon: null as number | null, translationMonthlyWon: null as number | null,
  totalDailyWon: null as number | null, totalMonthlyWon: null as number | null,
  orderTokens: 500, translationTokens: 500, orderTimeout: 30, translationTimeout: 30,
  retentionDays: 30, adminHistoryEnabled: false,
};
export type AiSettings = typeof AI_DEFAULTS;
export type AiSettingKey = keyof AiSettings;
export const AI_SETTING_KEYS = Object.keys(AI_DEFAULTS) as AiSettingKey[];
export const AI_NUMBER_RANGES = {
  entranceLimit: [0, 10000], tableLimit: [0, 10000], customerChars: [1, 10000], staffChars: [1, 10000],
  orderTokens: [1, 32768], translationTokens: [1, 32768], orderTimeout: [1, 300], translationTimeout: [1, 300], retentionDays: [1, 3650],
} as const;
export const AI_OPTIONAL_NUMBER_RANGES = { customerOrderLimit: [0, 10000], customerTranslationLimit: [0, 10000], exchangeRateWon: [1, 1000000] } as const;
export const AI_COST_KEYS = ["orderDailyWon", "orderMonthlyWon", "translationDailyWon", "translationMonthlyWon", "totalDailyWon", "totalMonthlyWon"] as const;
export const AI_BOOLEAN_KEYS = ["prepaidBilling", "orderEnabled", "translationEnabled", "entranceEnabled", "tableEnabled", "adminHistoryEnabled"] as const;
export const AI_MODEL_KEYS = ["orderModel", "translationModel"] as const;

/** availableTextModels must come from a verified provider capability catalog; empty means no selectable model. */
export function validAiSettings(value: unknown, availableTextModels: readonly string[] = []): value is AiSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).length !== AI_SETTING_KEYS.length || AI_SETTING_KEYS.some(key => !(key in input))) return false;
  if (AI_BOOLEAN_KEYS.some(key => typeof input[key] !== "boolean")) return false;
  if (!isAiReasoningEffort(input.orderReasoningEffort)) return false;
  if (AI_MODEL_KEYS.some(key => input[key] !== null && (typeof input[key] !== "string" || !/^[A-Za-z0-9_.:-]{1,160}$/.test(input[key] as string) || !availableTextModels.includes(input[key] as string)))) return false;
  if (Object.entries(AI_NUMBER_RANGES).some(([key, [min, max]]) => typeof input[key] !== "number" || !Number.isSafeInteger(input[key]) || Number(input[key]) < min || Number(input[key]) > max)) return false;
  if (Object.entries(AI_OPTIONAL_NUMBER_RANGES).some(([key, [min, max]]) => input[key] !== null && (typeof input[key] !== "number" || !Number.isSafeInteger(input[key]) || Number(input[key]) < min || Number(input[key]) > max))) return false;
  if (["dailyBudgetUsd", "monthlyBudgetUsd"].some(key => input[key] !== null && (typeof input[key] !== "string" || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,9})?$/.test(input[key] as string)))) return false;
  return !AI_COST_KEYS.some(key => input[key] !== null && (typeof input[key] !== "number" || !Number.isSafeInteger(input[key]) || Number(input[key]) < 0 || Number(input[key]) > 1000000000));
}

/** Stored models remain readable when later removed or disapproved. */
export function validStoredAiSettings(value: unknown): value is AiSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const input = value as Record<string, unknown>;
  // Older TEST settings do not have the optional reasoning preference yet.
  if (!Object.hasOwn(input, "orderReasoningEffort")) input.orderReasoningEffort = AI_DEFAULTS.orderReasoningEffort;
  const stored = AI_MODEL_KEYS.flatMap(key => typeof input[key] === "string" ? [input[key] as string] : []);
  return validAiSettings(value, stored);
}
