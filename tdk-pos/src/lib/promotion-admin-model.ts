import { promotionActive, validatePromotionRule, type PromotionRule } from "@/lib/promotion-engine";

export type PromotionInput = Omit<PromotionRule, "id" | "revision"> & { name: string };
export type PromotionToggle = { enabled: boolean; revision: number };
export type PromotionStatus = "DISABLED" | "MENU_INACTIVE" | "PRICE_CHANGED" | "ACTIVE" | "SCHEDULED" | "ENDED";

export class PromotionError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function isPromotionToggle(body: Record<string, unknown>): body is PromotionToggle {
  return Object.keys(body).length === 2 && typeof body.enabled === "boolean" && typeof body.revision === "number";
}

export function parsePromotionInput(value: unknown, menuPrice: number): PromotionInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new PromotionError("INVALID_INPUT", "행사 정보를 확인해 주세요.");
  const body = value as Record<string, unknown>;
  if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 150)
    throw new PromotionError("INVALID_NAME", "행사 이름을 확인해 주세요.");
  if (typeof body.menuId !== "number" || !Number.isSafeInteger(body.menuId) || body.menuId < 1)
    throw new PromotionError("INVALID_MENU", "메뉴를 선택해 주세요.");
  if (typeof body.enabled !== "boolean")
    throw new PromotionError("INVALID_ENABLED", "행사 사용 여부를 확인해 주세요.");
  const startsAt = body.startsAt, endsAt = body.endsAt;
  const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/;
  for (const date of [startsAt, endsAt]) {
    if (date !== null && (typeof date !== "string" || !datePattern.test(date) || date.slice(0, 4) < "1000" ||
      Number.isNaN(Date.parse(date)) ||
      new Date(Date.parse(date) + 9 * 3600000).toISOString().slice(0, 19) !== date.slice(0, 19)))
      throw new PromotionError("INVALID_PERIOD", "행사 시간은 올바른 한국 시간으로 입력해 주세요.");
  }
  const kinds = ["N_PLUS_M", "AMOUNT", "PERCENT", "FIXED_PRICE"] as const;
  if (!kinds.includes(body.kind as typeof kinds[number])) throw new PromotionError("INVALID_KIND", "행사 유형을 확인해 주세요.");
  const kind = body.kind as typeof kinds[number];
  if (!Number.isSafeInteger(menuPrice) || menuPrice < 0)
    throw new PromotionError("INVALID_MENU_PRICE", "메뉴 정상가격은 0원 이상의 정수여야 합니다.");
  const bounded = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
  if (kind === "N_PLUS_M" && (!bounded(body.buyQuantity, 1, 100000) || !bounded(body.rewardQuantity, 1, 100000)))
    throw new PromotionError("INVALID_QUANTITY", "구매 수량과 할인 수량은 양의 정수여야 합니다.");
  if (kind !== "N_PLUS_M" && !bounded(body.value, kind === "FIXED_PRICE" ? 0 : 1,
    kind === "PERCENT" ? 100 : Math.min(menuPrice, 4294967295)))
    throw new PromotionError("INVALID_VALUE", "할인값이 메뉴 가격 또는 허용 범위를 벗어났습니다.");
  const rule: PromotionInput = { name: body.name.trim(), menuId: body.menuId, enabled: body.enabled,
    kind, startsAt: startsAt as string | null, endsAt: endsAt as string | null,
    ...(kind === "N_PLUS_M" ? { buyQuantity: body.buyQuantity as number, rewardQuantity: body.rewardQuantity as number } : { value: body.value as number }) };
  try { validatePromotionRule({ ...rule, id: 1, revision: 1 }); }
  catch { throw new PromotionError("INVALID_PERIOD", "행사 시작과 종료 시각을 확인해 주세요."); }
  return rule;
}

export function promotionAvailability(rule: PromotionRule, menu: { active: boolean; price: number }, now: Date): PromotionStatus {
  if (!rule.enabled) return "DISABLED";
  if (!menu.active) return "MENU_INACTIVE";
  if (!Number.isSafeInteger(menu.price) || menu.price < 0) return "PRICE_CHANGED";
  if ((rule.kind === "AMOUNT" || rule.kind === "FIXED_PRICE") && rule.value! > menu.price) return "PRICE_CHANGED";
  if (promotionActive(rule, now)) return "ACTIVE";
  return rule.startsAt && now.getTime() < Date.parse(rule.startsAt) ? "SCHEDULED" : "ENDED";
}

export function promotionPeriodsOverlap(a: Pick<PromotionInput, "startsAt" | "endsAt">, b: Pick<PromotionInput, "startsAt" | "endsAt">) {
  return (a.endsAt === null || b.startsAt === null || Date.parse(a.endsAt) > Date.parse(b.startsAt)) &&
    (b.endsAt === null || a.startsAt === null || Date.parse(b.endsAt) > Date.parse(a.startsAt));
}
