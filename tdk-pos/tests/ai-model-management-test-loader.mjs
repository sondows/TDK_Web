import { readFile } from "node:fs/promises";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

export async function resolveSpecifier(specifier, context, nextResolve) {
  if (specifier === "server-only") return { url:"data:text/javascript,export%20{}",shortCircuit:true };
  if (specifier === "next/headers") return { url:"data:text/javascript,export%20const%20cookies%3Dasync()%3D%3E(%7Bget()%7Breturn%20undefined%7D%7D)%3Bexport%20const%20headers%3Dasync()%3D%3Enew%20Headers()",shortCircuit:true };
  if (!specifier.startsWith("@/")) return nextResolve(specifier,context);
  let target = resolve(process.cwd(),"src",specifier.slice(2));
  try { if ((await stat(target)).isDirectory()) target = resolve(target,"index.ts"); }
  catch { if (!/\.[cm]?tsx?$/.test(target)) target += ".ts"; }
  return { url:pathToFileURL(target).href,shortCircuit:true };
}
export { resolveSpecifier as resolve };

export async function load(url,context,nextLoad) {
  const pathname = new URL(url).pathname;
  if (!/\.[cm]?tsx?$/.test(pathname)) return nextLoad(url,context);
  const source = await readFile(new URL(url),"utf8");
  const result = ts.transpileModule(source,{ compilerOptions:{ target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX } });
  return { format:"module",source:result.outputText,shortCircuit:true };
}
