import { resolve as resolveAlias } from "./tdktv-auth-code-ts-loader.mjs";

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/headers") return nextResolve("next/headers.js", context);
  try {
    return await resolveAlias(specifier, context, nextResolve);
  } catch (error) {
    if (error?.code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".") || /\.[cm]?[jt]sx?$/.test(specifier)) throw error;
    return nextResolve(`${specifier}.ts`, context);
  }
}
