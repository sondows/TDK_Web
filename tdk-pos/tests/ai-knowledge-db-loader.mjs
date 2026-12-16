import { resolve as baseResolve, load } from "./ai-model-management-test-loader.mjs";
export { load };
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@/db") return { url: "data:text/javascript,export const db=globalThis.__aiKnowledgeDb;export const pool=globalThis.__aiKnowledgePool", shortCircuit: true };
  if (specifier === "./ai-knowledge-model" && context.parentURL?.endsWith("/ai-knowledge-ui.ts")) return nextResolve("./ai-knowledge-model.ts", context);
  return baseResolve(specifier, context, nextResolve);
}
