import { requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { OPENAI_STANDARD_PRICING_URL, parseOpenAiStandardPricing } from "@/lib/openai-standard-pricing";
import { OPENAI_TEXT_CATALOG_URL, parseOpenAiTextCatalog } from "@/lib/openai-text-catalog";
import { getOfficialLookupCache, saveOfficialLookupCache } from "@/lib/ai-official-lookup-cache";
import { pool } from "@/db";
import type { RowDataPacket } from "mysql2";
import { syncOfficialStandardPrices } from "@/lib/ai-model-management";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET() {
  const denied=await requireOwnerSecurityAccess();if(denied)return denied;
  if(!await getCurrentAdminStaff())return Response.json({success:false,message:"OWNER 인증이 필요합니다."},{status:401,headers});
  try{return Response.json({success:true,...await getOfficialLookupCache()},{headers});}
  catch{return Response.json({success:false,message:"저장된 공식 조회 결과를 불러오지 못했습니다."},{status:503,headers});}
}
export async function POST(request: Request) {
  const denied = await requireOwnerSecurityAccess();
  if (denied) return denied;
  const actor = await getCurrentAdminStaff();
  if (!actor) return Response.json({ success: false, message: "OWNER 인증이 필요합니다." }, { status: 401, headers });
  let secure = false;
  try {
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    secure = isSameOriginRequest(request) && ((hasVerifiedExternalHttpsIngress(request.headers) && protocol === "https:") ||
      (hasVerifiedLocalDevelopmentIngress(request.headers) && protocol === "http:"));
  } catch { /* deny */ }
  if (!secure) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });

  async function load<T>(url:string, parse:(body:string)=>T) {
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),8000);
    try {
      const response=await fetch(url,{headers:{Accept:"text/markdown"},redirect:"error",cache:"no-store",signal:controller.signal});
      if (!response.ok || !(response.headers.get("content-type") ?? "").toLowerCase().includes("text/markdown")) throw new Error();
      return { data:parse(await response.text()), checkedAt:new Date().toISOString(), source:url };
    } finally { clearTimeout(timer); }
  }
  let connection:Awaited<ReturnType<typeof pool.getConnection>>|null=null,locked=false;
  try {
    connection=await pool.getConnection();
    const [lockRows]=await connection.query<RowDataPacket[]>("SELECT GET_LOCK('tdkon_ai_official_lookup_v1', 0) AS acquired");
    if(Number(lockRows[0]?.acquired)!==1)return Response.json({success:false,message:"다른 관리자가 조회 중입니다. 잠시 후 다시 시도해 주세요."},{status:409,headers});
    locked=true;const attemptedAt=new Date().toISOString();
    const [prices,models]=await Promise.allSettled([load(OPENAI_STANDARD_PRICING_URL,parseOpenAiStandardPricing),load(OPENAI_TEXT_CATALOG_URL,parseOpenAiTextCatalog)]);
    const priceStatus=prices.status === "fulfilled" ? "OK" : "FAILED",modelStatus=models.status === "fulfilled" ? "OK" : "FAILED";
    const stored=await saveOfficialLookupCache({prices:prices.status === "fulfilled" ? prices.value : null,models:models.status === "fulfilled" ? models.value : null,
      attempt:{attemptedAt,priceStatus,modelStatus,reviewStatus:"NOT_CHECKED",flagged:0}},actor.staffId);
    const syncedPrices=prices.status==="fulfilled"?await syncOfficialStandardPrices(prices.value.data,actor.staffId):0;
    const reviews={status:"NOT_CHECKED",flagged:0};
    return Response.json({success:true,...stored,priceStatus,modelStatus,reviews,syncedPrices,context:"SHORT",currency:"USD",unitTokens:1000000},{headers});
  } catch {
    return Response.json({success:false,message:"조회 결과를 저장하지 못했습니다. 저장된 기존 결과를 유지합니다."},{status:503,headers});
  } finally {
    if(connection){if(locked)await connection.query("SELECT RELEASE_LOCK('tdkon_ai_official_lookup_v1')").catch(()=>undefined);connection.release();}
  }
}
