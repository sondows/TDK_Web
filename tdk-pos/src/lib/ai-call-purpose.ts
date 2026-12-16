export const AI_CALL_PURPOSES = ["ORDER", "TRANSLATION", "ADMIN_DESCRIPTION_GENERATION", "ADMIN_TRANSLATION"] as const;
export type AiCallPurpose = typeof AI_CALL_PURPOSES[number];
export type AdminAiCallPurpose = Extract<AiCallPurpose, "ADMIN_DESCRIPTION_GENERATION" | "ADMIN_TRANSLATION">;
export type AiBudgetArea = "CUSTOMER" | "ADMIN";

/** Classification is not authorization, and never enables provider transport. */
export function classifyAiCallPurpose(value: unknown): { purpose: AiCallPurpose; area: AiBudgetArea; budgetDomains: readonly ["GLOBAL", AiBudgetArea] } | null {
  if (typeof value !== "string" || !(AI_CALL_PURPOSES as readonly string[]).includes(value)) return null;
  const purpose = value as AiCallPurpose;
  const area = purpose === "ORDER" || purpose === "TRANSLATION" ? "CUSTOMER" : "ADMIN";
  return { purpose, area, budgetDomains: ["GLOBAL", area] };
}
