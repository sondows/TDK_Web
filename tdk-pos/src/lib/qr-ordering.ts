import "server-only";

import { getQrOrderAuthAvailability, QR_ORDER_AUTH_UNAVAILABLE_MESSAGE } from "@/lib/qr-order-auth";
import { getStoredQrOrderSettings } from "@/lib/qr-order-settings";
import { evaluateQrOrderingAvailability, QR_ORDERING_UNAVAILABLE, type QrOrderingAvailability, type QrOrderingStatus } from "@/lib/qr-ordering-policy";
import { getQrBusinessHoursSchedule } from "@/lib/qr-title-settings";

export async function resolveQrOrderingAvailability(now = new Date()) {
  try {
    const { settings, invalid } = await getStoredQrOrderSettings();
    if (invalid) return {
      availability: { ...QR_ORDERING_UNAVAILABLE, mode: settings.timeMode, reason: "SETTINGS_INVALID" } satisfies QrOrderingAvailability,
      authEnabled: true,
    };
    const schedule = settings.timeMode === "BUSINESS_HOURS" ? await getQrBusinessHoursSchedule(now) : undefined;
    return { availability: evaluateQrOrderingAvailability(settings, now, schedule ? { ...schedule, holidayRules: schedule.effectiveHolidayRules } : undefined), authEnabled: settings.authEnabled };
  } catch (error) {
    console.error("QR ordering settings read failed", error);
    return { availability: QR_ORDERING_UNAVAILABLE, authEnabled: true };
  }
}

export async function getQrOrderingStatus(): Promise<QrOrderingStatus> {
  const policy = await resolveQrOrderingAvailability();
  const authUnavailable = policy.availability.allowed && await getQrOrderAuthAvailability(policy.authEnabled) === "UNAVAILABLE";
  return { ...policy, authUnavailable };
}

export function qrOrderingError(status: QrOrderingStatus, requireAuth = false) {
  const headers = { "Cache-Control": "no-store" };
  const { availability, authUnavailable, authEnabled } = status;
  if (!availability.allowed) {
    const settingsError = availability.reason === "SETTINGS_INVALID" || availability.reason === "SETTINGS_UNAVAILABLE";
    return Response.json({ success: false, code: settingsError ? "QR_ORDERING_UNAVAILABLE" : "QR_ORDERING_CLOSED",
      message: availability.message }, { status: settingsError ? 503 : 403, headers });
  }
  if (authUnavailable) return Response.json({ success: false, code: "QR_AUTH_UNAVAILABLE",
    message: QR_ORDER_AUTH_UNAVAILABLE_MESSAGE }, { status: 503, headers });
  if (requireAuth && !authEnabled) return qrOrderAuthChangedResponse("QR_AUTH_DISABLED");
  return null;
}

export function qrOrderAuthChangedResponse(code = "QR_AUTH_CHANGED") {
  return Response.json({ success: false, code, message: "주문인증 설정이 변경되었습니다. 주문을 다시 전송해 주세요." },
    { status: 409, headers: { "Cache-Control": "no-store" } });
}
