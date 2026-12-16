import {resolve as baseResolve,load} from "./ai-model-management-test-loader.mjs";
import {pathToFileURL} from "node:url";
import {resolve as pathResolve} from "node:path";

export {load};
export async function resolve(specifier,context,nextResolve) {
  if(specifier==="@/db") return {url:"data:text/javascript,export const db=globalThis.__raceDb",shortCircuit:true};
  if(specifier==="@/lib/openai-api-settings") {
    const source="export class OpenAiSettingsError extends Error{}; export async function getEnabledOpenAiModelContext(){return {key:'synthetic-only',keyGeneration:globalThis.__raceGeneration,modelIds:[]}}; export async function getEnabledOpenAiApiKey(){return null}; export async function getOpenAiAdminState(){return {configured:false}}; export async function getOpenAiModelsForUpdate(){return [globalThis.__raceModelId]}";
    return {url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true};
  }
  if(specifier==="@/lib/ai-settings" && context.parentURL?.endsWith("/openai-provider.ts")) {
    const source="export async function getAiRuntimeSettings(){return {orderAvailable:true,translationAvailable:true,budgetEnforcementReady:true}}; export async function getAiSettingsForCallInTransaction(){return {settings:{orderEnabled:true,translationEnabled:true,orderModel:globalThis.__raceModelId,translationModel:globalThis.__raceModelId,orderTimeout:30,translationTimeout:30,orderTokens:128,translationTokens:128}}}";
    return {url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true};
  }
  if(specifier==="@/lib/ai-model-safety-policy" && context.parentURL?.endsWith("/ai-model-management.ts")) {
    const actual=pathToFileURL(pathResolve("src/lib/ai-model-safety-policy.ts")).href;
    const source=`export * from '${actual}'; export async function getManagedPriceCapsInTransaction(){return globalThis.__raceCaps};`;
    return {url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true};
  }
  return baseResolve(specifier,context,nextResolve);
}
