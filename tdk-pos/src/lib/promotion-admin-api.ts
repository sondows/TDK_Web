import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import { isSameOriginQrRequest } from "@/lib/qr-visit-session";
import { PromotionError } from "@/lib/promotion-admin-model";

export const headers = { "Cache-Control": "no-store" };
export async function authorizePromotion(request?: Request) {
  if (request && !isSameOriginQrRequest(request)) {
    return promotionFailure(new PromotionError("ORIGIN_DENIED", "동일 출처 요청이 필요합니다.", 403));
  }
  const staff = await getCurrentAdminStaff();
  if (!staff) return promotionFailure(new PromotionError("UNAUTHENTICATED", "관리센터 로그인이 필요합니다.", 401));
  if (!canManageMenu(staff.role)) {
    return promotionFailure(new PromotionError("FORBIDDEN", "메뉴 관리 권한이 필요합니다.", 403));
  }
  return null;
}
export function promotionFailure(error: unknown) {
  if (error instanceof PromotionError) return Response.json({ success:false,code:error.code,message:error.message },{status:error.status,headers});
  console.error("Promotion management failed", error);
  return Response.json({success:false,code:"STORAGE_UNAVAILABLE",message:"행사 정보를 처리하지 못했습니다."},{status:503,headers});
}
