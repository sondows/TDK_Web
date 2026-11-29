export const QR_ORDER_TIME_MODE_KEY = "qr_order_time_mode";
export const QR_ORDER_MANUAL_ENABLED_KEY = "qr_order_manual_enabled";
export const QR_ORDER_START_TIME_KEY = "qr_order_start_time";
export const QR_ORDER_END_TIME_KEY = "qr_order_end_time";
export const QR_ORDER_AUTH_ENABLED_KEY = "qr_order_auth_enabled";

export const QR_ORDER_TIME_MODES = ["MANUAL", "BUSINESS_HOURS", "SCHEDULED"] as const;
export type QrOrderTimeMode = typeof QR_ORDER_TIME_MODES[number];
export type QrOrderSettings = {
  timeMode: QrOrderTimeMode;
  manualEnabled: boolean;
  startTime: string;
  endTime: string;
  authEnabled: boolean;
};

export const DEFAULT_QR_ORDER_SETTINGS: QrOrderSettings = {
  timeMode: "MANUAL",
  manualEnabled: true,
  startTime: "11:00",
  endTime: "21:00",
  authEnabled: true,
};

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function isQrOrderTimeMode(value: unknown): value is QrOrderTimeMode {
  return typeof value === "string" && QR_ORDER_TIME_MODES.includes(value as QrOrderTimeMode);
}

export function isQrOrderTime(value: unknown): value is string {
  return typeof value === "string" && TIME_PATTERN.test(value);
}

export function parseQrOrderBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function parseStoredQrOrderBoolean(value: unknown): boolean | null {
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

export type QrOrderSettingsParseResult = { success: true; settings: QrOrderSettings } | { success: false; message: string };

export function parseQrOrderSettings(value: unknown): QrOrderSettingsParseResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { success: false, message: "QR 주문 설정 내용을 확인해 주세요." };
  }
  const input = value as Record<string, unknown>;
  if (!isQrOrderTimeMode(input.timeMode)) {
    return { success: false, message: "QR 주문 시간 운영 방식을 선택해 주세요." };
  }
  const manualEnabled = parseQrOrderBoolean(input.manualEnabled);
  if (manualEnabled === null) return { success: false, message: "QR 주문 허용 여부를 확인해 주세요." };
  const authEnabled = parseQrOrderBoolean(input.authEnabled);
  if (authEnabled === null) return { success: false, message: "주문인증 사용 여부를 확인해 주세요." };
  if (!isQrOrderTime(input.startTime) || !isQrOrderTime(input.endTime)) {
    return { success: false, message: "지정 운영 시간은 HH:mm 형식의 올바른 시각으로 입력해 주세요." };
  }
  if (input.startTime === input.endTime) {
    return { success: false, message: "지정 운영 시작과 종료 시각은 서로 달라야 합니다." };
  }
  return {
    success: true,
    settings: {
      timeMode: input.timeMode,
      manualEnabled,
      startTime: input.startTime,
      endTime: input.endTime,
      authEnabled,
    },
  };
}

export function readStoredQrOrderSettings(values: ReadonlyMap<string, string>): QrOrderSettings {
  return inspectStoredQrOrderSettings(values).settings;
}

export function inspectStoredQrOrderSettings(values: ReadonlyMap<string, string>) {
  const mode = values.get(QR_ORDER_TIME_MODE_KEY);
  const manualEnabled = parseStoredQrOrderBoolean(values.get(QR_ORDER_MANUAL_ENABLED_KEY));
  const authEnabled = parseStoredQrOrderBoolean(values.get(QR_ORDER_AUTH_ENABLED_KEY));
  let startTime = values.get(QR_ORDER_START_TIME_KEY) ?? DEFAULT_QR_ORDER_SETTINGS.startTime;
  let endTime = values.get(QR_ORDER_END_TIME_KEY) ?? DEFAULT_QR_ORDER_SETTINGS.endTime;
  const invalidTimes = !isQrOrderTime(startTime) || !isQrOrderTime(endTime) || startTime === endTime;
  if (invalidTimes) {
    startTime = DEFAULT_QR_ORDER_SETTINGS.startTime;
    endTime = DEFAULT_QR_ORDER_SETTINGS.endTime;
  }
  const settings: QrOrderSettings = {
    timeMode: isQrOrderTimeMode(mode) ? mode : DEFAULT_QR_ORDER_SETTINGS.timeMode,
    manualEnabled: manualEnabled ?? DEFAULT_QR_ORDER_SETTINGS.manualEnabled,
    startTime,
    endTime,
    authEnabled: authEnabled ?? DEFAULT_QR_ORDER_SETTINGS.authEnabled,
  };
  const invalid = (mode !== undefined && !isQrOrderTimeMode(mode)) ||
    (values.has(QR_ORDER_MANUAL_ENABLED_KEY) && manualEnabled === null) ||
    (values.has(QR_ORDER_AUTH_ENABLED_KEY) && authEnabled === null) || invalidTimes;
  return { settings, invalid };
}
