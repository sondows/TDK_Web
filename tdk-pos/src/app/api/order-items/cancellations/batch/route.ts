import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { staff } from "@/db/schema";
import { getCurrentStaff, verifyEmployeePin } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { resolveCancellationActor, shouldRequireCancellationPin } from "@/lib/cancellation-auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";

const reasons = new Set(["고객 요청", "주문 실수", "조리 불량", "이물질", "클레임", "기타"]);
import { executeBatchOrderCancellation } from "@/lib/order-cancellation-service";

type CancellationRequest = { orderItemId: number; qty: number };
type ComponentQuantityRequest = { orderItemId: number; quantity: number };

export async function POST(request: Request) {
  const hosRequest = request.headers.get("x-tdk-program") === "HOS";
  const posStaff = hosRequest ? null : await getCurrentStaff();
  const hosStaff = hosRequest || !posStaff ? await getCurrentHosStaff() : null;
  const current = posStaff ?? hosStaff;
  const sharedMode = await getPosLoginMode() === "SHARED";
  if (hosRequest && !hosStaff) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });
  if (!current && !sharedMode) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });

  try {
    const body = await request.json() as { cancellations?: unknown; componentQuantities?: unknown; currentSessionId?: unknown; reason?: unknown; detail?: unknown; loginId?: unknown; pin?: unknown };
    const cancellations = Array.isArray(body.cancellations) ? body.cancellations.map(value => value as Partial<CancellationRequest>) : [];
    const componentQuantities = Array.isArray(body.componentQuantities) ? body.componentQuantities.map(value => value as Partial<ComponentQuantityRequest>) : [];
    const reason = typeof body.reason === "string" ? body.reason : "";
    const detail = typeof body.detail === "string" ? body.detail.trim() : "";
    const normalized = cancellations.map(value => ({ orderItemId: Number(value.orderItemId), qty: Number(value.qty) }));
    const componentUpdates = componentQuantities.map(value => ({ orderItemId: Number(value.orderItemId), quantity: Number(value.quantity) }));
    const uniqueIds = new Set(normalized.map(value => value.orderItemId));
    const allIds = [...normalized.map(value => value.orderItemId), ...componentUpdates.map(value => value.orderItemId)];
    const currentSessionId = Number(body.currentSessionId);
    if (!allIds.length || new Set(allIds).size !== allIds.length || uniqueIds.size !== normalized.length ||
      normalized.some(value => !Number.isSafeInteger(value.orderItemId) || value.orderItemId <= 0 || !Number.isSafeInteger(value.qty) || value.qty <= 0) ||
      componentUpdates.some(value => !Number.isSafeInteger(value.orderItemId) || value.orderItemId <= 0 || !Number.isSafeInteger(value.quantity) || value.quantity < 0 || value.quantity > 1_000_000) ||
      !Number.isSafeInteger(currentSessionId) || currentSessionId <= 0 || !reasons.has(reason) || (reason === "기타" && !detail)) {
      return Response.json({ success: false, message: "취소 정보를 확인하세요." }, { status: 400 });
    }

    const result = await db.transaction(async tx => executeBatchOrderCancellation(tx, {
      normalized, componentUpdates, allIds, currentSessionId, reason, detail,
      authorize: async (tx, isFullOrderCancellation) => {
        const requiresReauth = shouldRequireCancellationPin(isFullOrderCancellation, hosRequest ? "HOS" : "POS");
        const [sharedStaff] = sharedMode ? await tx.select({ staffId: staff.staffId }).from(staff).where(and(eq(staff.staffCode, "000"), eq(staff.isActive, 1))).limit(1) : [];
        let cancelledByStaffId = resolveCancellationActor({ hosRequest, hosStaffId: hosStaff?.staffId,
          currentStaffId: current?.staffId, sharedMode, sharedStaffId: sharedStaff?.staffId });
        if (requiresReauth) {
          if (typeof body.loginId !== "string" || typeof body.pin !== "string") return null;
          const loginId = body.loginId.trim().toLowerCase();
          const [checker] = await tx.select({ staffId: staff.staffId, employeePinHash: staff.employeePinHash })
            .from(staff).where(and(sql`LOWER(${staff.adminLoginId}) = ${loginId}`, eq(staff.isActive, 1),
              ne(staff.staffCode, "000"), ...(hosStaff ? [eq(staff.hosEnabled, 1), isNull(staff.terminatedAt), eq(staff.staffId, hosStaff.staffId)] : []))).limit(1);
          if (!checker?.employeePinHash || !(await verifyEmployeePin(body.pin, checker.employeePinHash))) throw new Error("직원 ID 또는 PIN이 올바르지 않습니다.");
          cancelledByStaffId = checker.staffId;
        }
        if (!cancelledByStaffId) throw new Error(sharedMode ? "매장 공용 취소 계정을 찾을 수 없습니다." : "취소 처리 직원이 필요합니다.");

        return cancelledByStaffId;
      },
    }), { isolationLevel: "read committed" });

    if (result.reauth) return Response.json({ success: false, reauth: true, fullOrderCancellation: result.isFullOrderCancellation, message: "취소자 확인이 필요합니다." }, { status: 401 });
    return Response.json({ success: true, fullOrderCancellation: result.isFullOrderCancellation });
  } catch (error) {
    return Response.json({ success: false, message: error instanceof Error ? error.message : "주문 취소에 실패했습니다." }, { status: 409 });
  }
}
