export const QR_AUTH_GUIDE_TITLE_MAX = 80;
export const QR_AUTH_GUIDE_MESSAGE_MAX = 200;
export const QR_AUTH_CODE_VALIDITY_KEY = "qr.order-auth-guide.validity-seconds";
export const QR_AUTH_CODE_VALIDITY_DEFAULT_SECONDS = 30;
export const QR_AUTH_CODE_VALIDITY_MAX_SECONDS = 120;
export const QR_TV_AUTH_CODE_TEXT_COLOR_KEY = "qr.tv-auth-code.text-color";
export const QR_TV_AUTH_CODE_OUTLINE_COLOR_KEY = "qr.tv-auth-code.outline-color";
export const QR_TV_AUTH_CODE_OUTLINE_WIDTH_KEY = "qr.tv-auth-code.outline-width";
export const QR_TV_AUTH_CODE_TEXT_COLOR_DEFAULT = "#FFFFFF";
export const QR_TV_AUTH_CODE_OUTLINE_COLOR_DEFAULT = "#000000";
// The existing DP1 stroke was 0.55vh, which is approximately 6px on a 1080p display.
export const QR_TV_AUTH_CODE_OUTLINE_WIDTH_DEFAULT = 6;
export const QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX = 16;

export const DEFAULT_QR_AUTH_GUIDE = {
  title: "QR 인증하기",
  message: "매장 TV에 표시된 숫자 2자리를 입력해 주세요.",
  imageUrl: null,
} satisfies QrAuthGuide;

export type QrAuthGuide = { title: string; message: string; imageUrl: string | null };
export type TvQrAuthCodeDisplaySettings = { textColor: string; outlineColor: string; outlineWidth: number };
export type QrAuthGuideSettings = QrAuthGuide & { validitySeconds: number };

export const DEFAULT_TV_QR_AUTH_CODE_DISPLAY: TvQrAuthCodeDisplaySettings = {
  textColor: QR_TV_AUTH_CODE_TEXT_COLOR_DEFAULT,
  outlineColor: QR_TV_AUTH_CODE_OUTLINE_COLOR_DEFAULT,
  outlineWidth: QR_TV_AUTH_CODE_OUTLINE_WIDTH_DEFAULT,
};

export function parseQrTvAuthCodeColor(value: unknown) {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) return null;
  return value.toUpperCase();
}

export function parseQrTvAuthCodeOutlineWidth(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const width = Number(value);
  return width <= QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX ? width : null;
}

export function resolveTvQrAuthCodeDisplaySettings(textColor: unknown, outlineColor: unknown, outlineWidth: unknown): TvQrAuthCodeDisplaySettings {
  return {
    textColor: parseQrTvAuthCodeColor(textColor) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.textColor,
    outlineColor: parseQrTvAuthCodeColor(outlineColor) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineColor,
    outlineWidth: (typeof outlineWidth === "number" && Number.isInteger(outlineWidth) && outlineWidth >= 0 && outlineWidth <= QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX
      ? outlineWidth : typeof outlineWidth === "string" ? parseQrTvAuthCodeOutlineWidth(outlineWidth) : null)
      ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineWidth,
  };
}

export function parseQrAuthCodeValiditySeconds(value: unknown) {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return null;
  const seconds = Number(value);
  return seconds >= 1 && seconds <= QR_AUTH_CODE_VALIDITY_MAX_SECONDS ? seconds : null;
}

export function normalizeQrAuthGuideText(title: unknown, message: unknown) {
  if (typeof title !== "string" || typeof message !== "string") return null;
  const trimmedTitle = title.trim();
  const trimmedMessage = message.trim();
  if (!trimmedTitle || !trimmedMessage || trimmedTitle.length > QR_AUTH_GUIDE_TITLE_MAX ||
    trimmedMessage.length > QR_AUTH_GUIDE_MESSAGE_MAX) return null;
  return { title: trimmedTitle, message: trimmedMessage };
}

export const qrAuthGuideAssetId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const qrAuthGuideImageUrl = (assetId: string) => `/api/qr/order-auth/guide-image/${assetId}`;
