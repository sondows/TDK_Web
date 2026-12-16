import { resolve as baseResolve } from "./qr-promotion-test-loader.mjs";

// Test process only: no production transport, URL, or model-policy injection exists.
export async function resolve(specifier, context, nextResolve) {
  const stubs = {
    "@/lib/ai-settings": "export async function getAiRuntimeSettings(){const s=globalThis.__aiProviderTest;return {orderAvailable:s?.orderAvailable??(s?.runtimeAvailable===true),translationAvailable:s?.translationAvailable??(s?.runtimeAvailable===true),budgetEnforcementReady:s?.budgetEnforcementReady??(s?.runtimeAvailable===true)}}; export async function getAiSettingsForCallInTransaction(){const s=globalThis.__aiProviderTest;return {settings:{orderEnabled:s?.orderEnabled??true,translationEnabled:s?.translationEnabled??true,orderModel:s?.orderModel??'mock-text',translationModel:s?.translationModel??null,orderTimeout:30,translationTimeout:30,orderTokens:123,translationTokens:500}}}",
    "@/lib/openai-api-settings": "export class OpenAiSettingsError extends Error{}; export async function getEnabledOpenAiApiKey(){return 'sk-test-synthetic-only'}; export async function getEnabledOpenAiModelContext(){return {key:'sk-test-synthetic-only',keyGeneration:7,modelIds:['mock-text']}}; export async function getOpenAiAdminState(){return {configured:true}}",
    "@/lib/ai-model-management": "export async function getManagedCallPolicyInTransaction(_tx,input){const s=globalThis.__aiProviderTest; s.policyCalls=(s.policyCalls??0)+1;s.lastPolicyInput=input;if(s.failPolicy)throw new Error('synthetic policy query failure');return {allowed:s?.policyAllowed===true,reasons:s?.policyAllowed?[]:['SAFETY_CAPS_UNSET'],modelId:input.modelId,purpose:input.purpose,modelRevision:4,priceVersion:71,inputUsd:'0.1',cachedInputUsd:'0.01',cacheStatus:'PRICED',outputUsd:'0.5',serviceTier:'default',priceConditions:'verified conditions',policyCheckedAt:'2026-12-11T00:00:00.000Z',keyGeneration:input.keyGeneration}}",
    "@/db": "export const db={async transaction(fn){const result=await fn({synthetic:true});if(globalThis.__aiProviderTest?.failCommit)throw new Error('synthetic commit failure');if(globalThis.__aiProviderTest)globalThis.__aiProviderTest.transactionFinished=true;if(globalThis.__aiProviderTest?.afterCommit)await globalThis.__aiProviderTest.afterCommit();return result}}",
  };
  if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
  return baseResolve(specifier, context, nextResolve);
}
