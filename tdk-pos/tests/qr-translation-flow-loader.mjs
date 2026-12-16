import {resolve as baseResolve,load} from "./ai-model-management-test-loader.mjs";
export {load};
export async function resolve(specifier,context,nextResolve){
  if(specifier==="./qr-customer-language" && context.parentURL?.endsWith("/qr-menu-cart.ts"))return nextResolve("./qr-customer-language.ts",context);
  if(specifier==="@/lib/admin-auth")return {url:"data:text/javascript,export%20async%20function%20getCurrentAdminStaff()%7Breturn%20globalThis.__qrTestStaff%7D",shortCircuit:true};
  if(specifier==="@/lib/host-access")return {url:"data:text/javascript,export%20function%20hasVerifiedExternalHttpsIngress()%7Breturn%20true%7D%20export%20function%20hasVerifiedLocalDevelopmentIngress()%7Breturn%20false%7D",shortCircuit:true};
  if(specifier==="@/lib/kds-device")return {url:"data:text/javascript,export%20function%20isSameOriginRequest()%7Breturn%20true%7D",shortCircuit:true};
  if(specifier==="@/lib/qr-menu-catalog")return {url:"data:text/javascript,export%20async%20function%20loadQrMenuCatalog()%7Breturn%20globalThis.__qrTestCatalog%7D",shortCircuit:true};
  return baseResolve(specifier,context,nextResolve);
}
