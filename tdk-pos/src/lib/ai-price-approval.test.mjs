import test from "node:test";
import assert from "node:assert/strict";
import { priceApprovalStatus } from "./ai-price-approval.ts";

const policy = { inputUsd:"0.1", cachedInputUsd:"0.01", outputUsd:"0.5", cacheStatus:"PRICED", serviceTier:"default",
  conditions:"Standard text request", sourceUrl:"https://developers.openai.com/api/docs/pricing", verifiedAt:"2026-01-01" };
const now = Date.parse("2026-12-21T00:00:00Z");
const base = { modelId:"example", currentPriceVersion:71, reviewRequired:false, pendingReview:false, now,
  price:{ modelId:"example", priceVersion:71, approvalStatus:"APPROVED", effectiveFrom:new Date("2026-01-01Z"), effectiveUntil:null,
    approvedByStaffId:1, approvedAt:new Date("2026-01-01Z"), policy },
  confirmation:{ modelId:"example", priceVersion:71, staffId:1, verifiedAt:"2026-01-01", sourceUrl:policy.sourceUrl, conditions:policy.conditions } };
test("one version-linked confirmation and approval yields approved status", () => {
  assert.equal(priceApprovalStatus(base),"APPROVED");
  assert.equal(priceApprovalStatus({ ...base, currentPriceVersion:null, price:null, confirmation:null }),"APPROVAL_REQUIRED");
});
test("missing, mismatched, expired or invalid evidence requires reapproval", () => {
  for (const patch of [
    { confirmation:null }, { confirmation:{...base.confirmation, modelId:"other"} },
    { confirmation:{...base.confirmation, priceVersion:72} }, { confirmation:{...base.confirmation, sourceUrl:"https://example.test"} },
    { confirmation:{...base.confirmation, verifiedAt:"2099-01-01"} }, { confirmation:{...base.confirmation, conditions:""} },
    { price:{...base.price, approvalStatus:"DRAFT"} }, { price:{...base.price, approvedByStaffId:null} },
    { price:{...base.price, effectiveUntil:new Date("2026-02-01Z")} }, { price:{...base.price, priceVersion:72} },
    { reviewRequired:true }, { pendingReview:true },
  ]) assert.equal(priceApprovalStatus({ ...base, ...patch }),"REAPPROVAL_REQUIRED");
});
