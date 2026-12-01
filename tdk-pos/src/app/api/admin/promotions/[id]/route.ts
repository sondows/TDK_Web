import { authorizePromotion, headers, promotionFailure } from "@/lib/promotion-admin-api";
import { readPromotion, savePromotion } from "@/lib/promotion-admin";
import { PromotionError } from "@/lib/promotion-admin-model";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
async function idFrom(context: Context) {
  const { id: raw } = await context.params;
  const id = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(id)) {
    throw new PromotionError("INVALID_ID", "행사 번호를 확인해 주세요.");
  }
  return id;
}
export async function GET(_request: Request, context: Context) {
  try {
    const denied = await authorizePromotion();
    if (denied) return denied;
    const promotion = await readPromotion(await idFrom(context));
    if (!promotion) throw new PromotionError("NOT_FOUND", "행사를 찾을 수 없습니다.", 404);
    return Response.json({ success: true, promotion }, { headers });
  } catch (error) {
    return promotionFailure(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const denied = await authorizePromotion(request);
    if (denied) return denied;
    const id = await idFrom(context);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const revision = body?.revision;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
      throw new PromotionError("INVALID_REVISION", "행사 버전을 확인해 주세요.");
    }
    const promotion = await savePromotion(body, id, revision);
    return Response.json({ success: true, promotion }, { headers });
  } catch (error) {
    return promotionFailure(error);
  }
}
