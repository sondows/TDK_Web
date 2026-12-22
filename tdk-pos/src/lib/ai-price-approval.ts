import { validModelPrice, type ModelPrice } from "@/lib/ai-model-policy";

export type PriceApprovalStatus = "APPROVED" | "APPROVAL_REQUIRED" | "REAPPROVAL_REQUIRED";

/** A confirmation applies only to the model and version used by the current price. */
export function priceApprovalStatus(input: {
  modelId: string; currentPriceVersion: number | null; reviewRequired: boolean; pendingReview: boolean;
  price: { modelId: string; priceVersion: number; approvalStatus: string; effectiveFrom: Date; effectiveUntil: Date | null;
    approvedByStaffId: number | null; approvedAt: Date | null; policy: ModelPrice | null } | null;
  confirmation: { modelId: string; priceVersion: number; staffId: number; verifiedAt: string; sourceUrl: string; conditions: string } | null;
  now: number;
}): PriceApprovalStatus {
  const { price, confirmation } = input;
  if (input.currentPriceVersion === null && !price && !input.reviewRequired && !input.pendingReview) return "APPROVAL_REQUIRED";
  if (input.reviewRequired || input.pendingReview || !price || input.currentPriceVersion !== price.priceVersion || price.modelId !== input.modelId ||
      price.approvalStatus !== "APPROVED" || !price.approvedByStaffId || !price.approvedAt || !Number.isFinite(price.approvedAt.getTime()) ||
      !Number.isFinite(price.effectiveFrom.getTime()) || price.effectiveFrom.getTime() > input.now || price.effectiveUntil ||
      !price.policy || !validModelPrice(price.policy) || price.policy.cacheStatus === "UNKNOWN" || !confirmation ||
      confirmation.modelId !== input.modelId || confirmation.priceVersion !== price.priceVersion || !confirmation.staffId ||
      !validModelPrice({ ...price.policy, verifiedAt:confirmation.verifiedAt, sourceUrl:confirmation.sourceUrl, conditions:confirmation.conditions }) ||
      confirmation.verifiedAt > new Date(input.now).toISOString().slice(0,10) || confirmation.conditions.trim().length < 10) return "REAPPROVAL_REQUIRED";
  return "APPROVED";
}
