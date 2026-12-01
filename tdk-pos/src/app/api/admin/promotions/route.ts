import { authorizePromotion, headers, promotionFailure } from "@/lib/promotion-admin-api";
import { listPromotions, listPromotionMenus, savePromotion } from "@/lib/promotion-admin";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const denied = await authorizePromotion();
    if (denied) return denied;
    const [promotions, menus] = await Promise.all([listPromotions(), listPromotionMenus()]);
    return Response.json({ success: true, promotions, menus }, { headers });
  } catch (error) {
    return promotionFailure(error);
  }
}
export async function POST(request: Request) {
  try {
    const denied = await authorizePromotion(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    const promotion = await savePromotion(body);
    return Response.json({ success: true, promotion }, { status: 201, headers });
  } catch (error) {
    return promotionFailure(error);
  }
}
