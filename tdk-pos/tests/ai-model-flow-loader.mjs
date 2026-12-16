import { resolve as baseResolve, load } from "./ai-model-management-test-loader.mjs";
import { pathToFileURL } from "node:url";
import { resolve as pathResolve } from "node:path";

export { load };
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@/db") return { url:"data:text/javascript,export const db=globalThis.__aiFlowDb", shortCircuit:true };
  if (specifier === "@/lib/openai-api-settings" && context.parentURL?.endsWith("/openai-provider.ts")) {
    const actual = pathToFileURL(pathResolve("src/lib/openai-api-settings.ts")).href;
    const source = `export * from '${actual}'; export async function getEnabledOpenAiModelContext(){return {key:'synthetic-only',keyGeneration:globalThis.__aiFlowGeneration,modelIds:[]}};`;
    return { url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true };
  }
  if (specifier === "@/lib/ai-settings" && context.parentURL?.endsWith("/openai-provider.ts")) {
    const actual = pathToFileURL(pathResolve("src/lib/ai-settings.ts")).href;
    const source = `export * from '${actual}'; export async function getAiRuntimeSettings(){return {orderAvailable:true,translationAvailable:true,budgetEnforcementReady:true}};`;
    return { url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true };
  }
  return baseResolve(specifier,context,nextResolve);
}
