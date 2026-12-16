import { resolve as baseResolve } from "./tdktv-auth-code-ts-loader.mjs";

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "./menu-choice-selection" && context.parentURL?.endsWith("/pos-pot-spiciness.ts")) {
    return nextResolve("./menu-choice-selection.ts", context);
  }
  return baseResolve(specifier, context, nextResolve);
}
