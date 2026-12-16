import { resolve as baseResolve,load } from "./ai-model-management-test-loader.mjs";
export {load};
export async function resolve(specifier,context,nextResolve) {
  if(specifier==="@/lib/admin-auth")return {url:"data:text/javascript,export%20async%20function%20getCurrentAdminStaff()%7Breturn%20%7BstaffId%3A999%7D%7D",shortCircuit:true};
  if(specifier==="@/lib/qr-menu-description-admin-auth")return {url:"data:text/javascript,export%20async%20function%20requireQrMenuDescriptionManager()%7Breturn%20%7Bstaff%3A%7BstaffId%3A999%7D%7D%7D",shortCircuit:true};
  return baseResolve(specifier,context,nextResolve);
}
