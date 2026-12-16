import { resolve as baseResolve, load } from "./ai-model-management-test-loader.mjs";
export { load };
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/ai-budget-clock") {
    const source = "export function currentAiBudgetPeriod(){if(!globalThis.__adminTestPeriod)throw Error('TEST_PERIOD_REQUIRED');return globalThis.__adminTestPeriod}";
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
  }
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier === "next/headers") return nextResolve("next/headers.js", context);
  // Avoid changing shared rate-limit buckets or deleting unrelated expired counters.
  if (specifier === "@/lib/admin-auth-limit") {
    const source = "export const isAdminAuthAttemptAllowed=async()=>true;export const recordAdminAuthFailure=async()=>true;export const clearAdminAuthFailures=async()=>{};";
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
  }
  if (specifier === "@/lib/admin-ai-settings-model" && context.parentURL?.endsWith("/admin-ai-boundary.ts")) {
    const source = "export const ADMIN_AI_SETTING_KEYS=['ai_admin_v1_enabled','ai_admin_v1_description_model','ai_admin_v1_translation_model'];export function decodeAdminAiSettings(){if(globalThis.__adminAiFixture.invalid)throw Error('INVALID_SETTINGS');const s=globalThis.__adminAiFixture.settings;return {...s,descriptionEnabled:s.descriptionEnabled??s.enabled,translationEnabled:s.translationEnabled??s.enabled}}";
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
  }
  return baseResolve(specifier, context, nextResolve);
}
