import { authorizePromotion, headers, promotionFailure } from "@/lib/promotion-admin-api";
import { readPromotionMenu } from "@/lib/promotion-admin";
import { parsePromotionInput, promotionAvailability, PromotionError } from "@/lib/promotion-admin-model";
import { calculatePromotion } from "@/lib/promotion-engine";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const denied = await authorizePromotion(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null) as { promotion?: { menuId?: unknown }; quantity?: unknown } | null;
    const quantity = body?.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      throw new PromotionError("INVALID_QUANTITY", "미리보기 수량은 1~10000 사이여야 합니다.");
    }
    const menu = await readPromotionMenu(body?.promotion?.menuId);
    if (!menu?.active) throw new PromotionError("INVALID_MENU", "사용 중인 메뉴를 선택해 주세요.");
    const rule = { ...parsePromotionInput(body?.promotion, menu.price), id: 1, revision: 1 };
    if (!Number.isSafeInteger(menu.price * quantity)) {
      throw new PromotionError("INVALID_QUANTITY", "미리보기 수량을 줄여 주세요.");
    }
    const now = new Date();
    const status = promotionAvailability(rule, menu, now);
    const result = calculatePromotion({ ...rule, enabled: true, startsAt: null, endsAt: null }, [{
      itemId: 1, orderId: 1, sessionId: 1, menuId: rule.menuId, orderStatus: "ACCEPTED",
      itemType: "NORMAL", quantity, cancelledQuantity: 0, unitPrice: menu.price,
    }], 1, now, 0);
    return Response.json({ success: true, result, active: status === "ACTIVE", status }, { headers });
  } catch (error) {
    return promotionFailure(error);
  }
}
