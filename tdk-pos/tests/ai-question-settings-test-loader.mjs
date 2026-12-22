import { readFile } from "node:fs/promises";
import ts from "typescript";
export { resolve } from "./ai-model-management-test-loader.mjs";
import { load as baseLoad } from "./ai-model-management-test-loader.mjs";

export async function load(url, context, nextLoad) {
  if (!new URL(url).pathname.endsWith("/ai-question-limits.ts")) return baseLoad(url, context, nextLoad);
  let source = await readFile(new URL(url), "utf8");
  if (!source.includes('const key = "ai_question_limits_v1";') || !source.includes('actionType: "AI_QUESTION_LIMIT_UPDATE"')) throw new Error("TEST_SOURCE_CHANGED");
  source = source.replace('const key = "ai_question_limits_v1";', 'const key = globalThis.__questionTestKey;')
    .replace('actionType: "AI_QUESTION_LIMIT_UPDATE"', `actionType: ${url.includes("?bad=1") ? "null" : "globalThis.__questionTestAction"}`);
  return { format: "module", source: ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText, shortCircuit: true };
}
