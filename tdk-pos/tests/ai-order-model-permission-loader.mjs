import { resolve as baseResolve, load } from "./ai-model-management-test-loader.mjs";
export { load };
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "./ai-reasoning-effort" && context.parentURL?.endsWith("/ai-settings-model.ts")) {
    return { url:new URL("../src/lib/ai-reasoning-effort.ts",import.meta.url).href, shortCircuit:true };
  }
  return baseResolve(specifier,context,nextResolve);
}
