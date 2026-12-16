import { resolve as baseResolve, load } from "./ai-model-management-test-loader.mjs";
export { load };
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@/db" && context.parentURL?.endsWith("/ai-batch-price-management.ts")) {
    const source = `export const db={select:(...a)=>globalThis.__batchActualDb.select(...a),transaction:fn=>globalThis.__batchActualDb.transaction(async tx=>{const wrapped=new Proxy(tx,{get(target,key){if(key==='insert')return table=>({values:value=>{if(globalThis.__batchFailAudit&&table===globalThis.__batchAuditTable)throw new Error('TEST_AUDIT_FAILURE');return target.insert(table).values(value)}});const v=Reflect.get(target,key,target);return typeof v==='function'?v.bind(target):v}});return fn(wrapped)})}`;
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
  }
  return baseResolve(specifier, context, nextResolve);
}
