import { getBusinessHoursStatus, getStoreLocalTime, storeLocalDateTime, timeToMinutes } from "@/lib/qr-business-hours";
import type { QrOrderSettings, QrOrderTimeMode } from "@/lib/qr-order-settings-model";

type BusinessSchedule = {
  weekly: Parameters<typeof getBusinessHoursStatus>[0];
  specialHours: Parameters<typeof getBusinessHoursStatus>[1];
  closedDates: Parameters<typeof getBusinessHoursStatus>[3];
  holidayRules: Parameters<typeof getBusinessHoursStatus>[4];
  todayOverride: Parameters<typeof getBusinessHoursStatus>[5];
};

export type QrOrderingAvailability = {
  allowed: boolean;
  mode: QrOrderTimeMode | null;
  reason: "MANUAL_DISABLED" | "OUTSIDE_SCHEDULE" | "BUSINESS_CLOSED" | "BUSINESS_BREAK" |
    "BUSINESS_HOLIDAY" | "BUSINESS_HOURS_MISSING" | "SETTINGS_INVALID" | "SETTINGS_UNAVAILABLE" | null;
  message: string | null;
  timeRange: { startTime: string; endTime: string } | null;
  nextChangeAt: string | null;
};

export type QrOrderingStatus = {
  availability: QrOrderingAvailability;
  authEnabled: boolean;
  authUnavailable: boolean;
};

export const QR_ORDERING_UNAVAILABLE: QrOrderingAvailability = {
  allowed: false,
  mode: null,
  reason: "SETTINGS_UNAVAILABLE",
  message: "QR 주문 가능 상태를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.",
  timeRange: null,
  nextChangeAt: null,
};

const BUSINESS_REASON = {
  OPEN: null,
  BREAK: "BUSINESS_BREAK",
  BEFORE: "BUSINESS_CLOSED",
  CLOSED: "BUSINESS_CLOSED",
  HOLIDAY: "BUSINESS_HOLIDAY",
  NO_HOURS: "BUSINESS_HOURS_MISSING",
} as const;

export function evaluateQrOrderingAvailability(settings: QrOrderSettings, now: Date, schedule?: BusinessSchedule): QrOrderingAvailability {
  const mode = settings.timeMode;
  if (mode === "MANUAL") {
    return {
      allowed: settings.manualEnabled, mode,
      reason: settings.manualEnabled ? null : "MANUAL_DISABLED",
      message: settings.manualEnabled ? null : "현재 QR 주문을 이용할 수 없습니다.",
      timeRange: null, nextChangeAt: null,
    };
  }
  if (mode === "BUSINESS_HOURS") {
    if (!schedule) return { ...QR_ORDERING_UNAVAILABLE, mode };
    const status = getBusinessHoursStatus(schedule.weekly, schedule.specialHours, now, schedule.closedDates,
      schedule.holidayRules, schedule.todayOverride);
    return {
      allowed: status.state === "OPEN", mode, reason: BUSINESS_REASON[status.state],
      message: status.state === "OPEN" ? null : "현재 QR 주문 가능 시간이 아닙니다.",
      timeRange: status.timeRange ?? null, nextChangeAt: status.nextChangeAt ?? null,
    };
  }
  const { startTime, endTime } = settings;
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start === end) return { ...QR_ORDERING_UNAVAILABLE, mode, reason: "SETTINGS_INVALID" };

  const { date, minute } = getStoreLocalTime(now);
  const overnight = start > end;
  const allowed = overnight ? minute >= start || minute < end : minute >= start && minute < end;
  const boundary = allowed
    ? end + (overnight && minute >= start ? 1440 : 0)
    : start + (minute >= start ? 1440 : 0);
  return {
    allowed, mode, reason: allowed ? null : "OUTSIDE_SCHEDULE",
    message: allowed ? null : "현재 QR 주문 가능 시간이 아닙니다.",
    timeRange: { startTime, endTime }, nextChangeAt: storeLocalDateTime(date, boundary),
  };
}
