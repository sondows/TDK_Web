import { sql } from "drizzle-orm";
import type { AnyMySqlColumn, MySqlTableExtraConfigValue } from "drizzle-orm/mysql-core";

import {
  mysqlTable,
  char,
  bigint,
  varchar,
  int,
  tinyint,
  datetime,
  date,
  decimal,
  text,
  longtext,
  index,
  primaryKey,
  uniqueIndex,
  mysqlEnum,
  check,
  foreignKey,
  customType,
} from "drizzle-orm/mysql-core";

// AI-2A-2 schema preparation. These tables require an explicit migration.
const aiModelId = customType<{ data: string; driverData: string }>({
  dataType: () => "varchar(160) CHARACTER SET ascii COLLATE ascii_bin",
});
const aiRequestId = customType<{ data: string; driverData: string }>({
  dataType: () => "varchar(80) CHARACTER SET ascii COLLATE ascii_bin",
});

// AI-2B-1: customer-facing guidance only; no menu price or store details are duplicated.
export const aiKnowledgeCategories = mysqlTable("ai_knowledge_categories", {
  categoryId: bigint("category_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  name: varchar("name", { length: 60 }).notNull(),
  sortOrder: int("sort_order").notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
}, table => [uniqueIndex("ai_knowledge_category_name").on(table.name)]);

export const aiKnowledgeEntries = mysqlTable("ai_knowledge_entries", {
  entryId: bigint("entry_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  kind: mysqlEnum("kind", ["STORE", "FOOD", "GUIDE", "FAQ"]).notNull(),
  purpose: mysqlEnum("purpose", ["STORE_INFO", "CUSTOMER_ROLE", "STAFF_ROLE"]).notNull().default("STORE_INFO"),
  category: varchar("category", { length: 60 }).notNull(),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).references(() => menus.menuId),
  title: varchar("title", { length: 200 }).notNull(),
  content: text("content").notNull(),
  foodDetails: text("food_details"),
  enabled: tinyint("enabled").notNull().default(0),
  sortOrder: int("sort_order").notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table): MySqlTableExtraConfigValue[] => [
  index("ai_knowledge_kind_enabled_sort").on(table.kind, table.enabled, table.sortOrder),
  index("ai_knowledge_menu").on(table.menuId),
  check("ai_knowledge_enabled_flag", sql`${table.enabled} IN (0,1)`),
  check("ai_knowledge_food_menu", sql`${table.kind} <> 'FOOD' OR ${table.menuId} IS NOT NULL`),
]);
export const aiKnowledgeLocalizationSources = mysqlTable("ai_knowledge_localization_sources", {
  entryId: bigint("entry_id", { mode: "number", unsigned: true }).notNull().references(() => aiKnowledgeEntries.entryId, { onDelete: "cascade" }),
  fieldCode: varchar("field_code", { length: 40 }).notNull(),
  foreignKoreanText: text("foreign_korean_text"),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [primaryKey({ columns: [table.entryId, table.fieldCode] })]);

export const aiKnowledgeLocalizationEntries = mysqlTable("ai_knowledge_localization_entries", {
  entryId: bigint("entry_id", { mode: "number", unsigned: true }).notNull().references(() => aiKnowledgeEntries.entryId, { onDelete: "cascade" }),
  fieldCode: varchar("field_code", { length: 40 }).notNull(),
  localeCode: varchar("locale_code", { length: 5 }).notNull(),
  translatedText: text("translated_text").notNull(),
  sourceHash: char("source_hash", { length: 64 }),
  sourceKind: varchar("source_kind", { length: 16 }),
  translationMethod: varchar("translation_method", { length: 16 }).notNull(),
  manuallyEdited: tinyint("manually_edited").notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [primaryKey({ columns: [table.entryId, table.fieldCode, table.localeCode] }),
  check("ck_akle_locale", sql`${table.localeCode} IN ('en', 'ja', 'zh-CN', 'zh-TW')`),
  check("ck_akle_manual", sql`${table.manuallyEdited} IN (0, 1)`)]);
// An absent row always denies paid administrative AI. This table does not enable AI.
export const aiAdminPaidPermissions = mysqlTable("ai_admin_paid_permissions", {
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).primaryKey().references(() => staff.staffId),
  enabled: tinyint("enabled").notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  grantedByStaffId: bigint("granted_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  check("ck_aapp_enabled", sql`${table.enabled} IN (0,1)`),
  check("ck_aapp_grant", sql`${table.enabled} = 0 OR ${table.grantedByStaffId} IS NOT NULL`),
]);

export const aiModels = mysqlTable("ai_models", {
  modelId: aiModelId("model_id").primaryKey(),
  displayName: varchar("display_name", { length: 160 }).notNull(),
  notes: text("notes"),
  textVerified: tinyint("text_verified").notNull().default(0),
  textSource: varchar("text_source", { length: 500 }),
  textVerifiedAt: datetime("text_verified_at"),
  shutdownAt: datetime("shutdown_at"),
  enabled: tinyint("enabled").notNull().default(0),
  orderEnabled: tinyint("order_enabled").notNull().default(0),
  translationEnabled: tinyint("translation_enabled").notNull().default(0),
  currentPriceVersion: bigint("current_price_version", { mode: "number", unsigned: true }),
  priceReviewRequired: tinyint("price_review_required").notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).notNull(),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table): MySqlTableExtraConfigValue[] => [
  index("ai_models_enabled_purpose").on(table.enabled, table.orderEnabled, table.translationEnabled),
  check("ai_models_flags", sql`${table.enabled} IN (0,1) AND ${table.orderEnabled} IN (0,1) AND ${table.translationEnabled} IN (0,1) AND ${table.textVerified} IN (0,1) AND ${table.priceReviewRequired} IN (0,1)`),
  foreignKey({ name: "ai_models_current_price_fk", columns: [table.modelId, table.currentPriceVersion], foreignColumns: [aiModelPrices.modelId, aiModelPrices.priceVersion] }),
]);

export const aiModelPrices = mysqlTable("ai_model_prices", {
  priceVersion: bigint("price_version", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  modelId: aiModelId("model_id").notNull(),
  inputUsd: decimal("input_usd", { precision: 20, scale: 9 }),
  cachedInputUsd: decimal("cached_input_usd", { precision: 20, scale: 9 }),
  cacheWrite30mUsd: decimal("cache_write_30m_usd", { precision: 22, scale: 11 }),
  cacheWriteCondition: varchar("cache_write_condition", { length: 32 }),
  cacheStatus: mysqlEnum("cache_status", ["PRICED", "UNSUPPORTED", "UNKNOWN"]).notNull(),
  outputUsd: decimal("output_usd", { precision: 20, scale: 9 }),
  currency: char("currency", { length: 3 }).notNull().default("USD"),
  unitTokens: int("unit_tokens", { unsigned: true }).notNull().default(1000000),
  serviceTier: varchar("service_tier", { length: 32 }).notNull(),
  conditionsText: text("conditions_text").notNull(),
  boundedRatesVerified: tinyint("bounded_rates_verified").notNull().default(0),
  sourceUrl: varchar("source_url", { length: 500 }).notNull(),
  verifiedAt: datetime("verified_at"),
  effectiveFrom: datetime("effective_from").notNull(),
  effectiveUntil: datetime("effective_until"),
  approvalStatus: mysqlEnum("approval_status", ["DRAFT", "APPROVED", "RETIRED"]).notNull().default("DRAFT"),
  approvedByStaffId: bigint("approved_by_staff_id", { mode: "number", unsigned: true }),
  approvedAt: datetime("approved_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table): MySqlTableExtraConfigValue[] => [
  index("ai_model_prices_model").on(table.modelId, table.effectiveFrom),
  uniqueIndex("ai_model_prices_model_version").on(table.modelId, table.priceVersion),
  foreignKey({ name: "ai_model_prices_model_fk", columns: [table.modelId], foreignColumns: [aiModels.modelId] }),
  check("ai_price_nonnegative", sql`(${table.inputUsd} IS NULL OR ${table.inputUsd} >= 0) AND (${table.cachedInputUsd} IS NULL OR ${table.cachedInputUsd} >= 0) AND (${table.outputUsd} IS NULL OR ${table.outputUsd} >= 0)`),
  check("ai_price_unit", sql`${table.currency} = 'USD' AND ${table.unitTokens} = 1000000`),
  check("ai_price_cache", sql`(${table.cacheStatus} = 'PRICED' AND ${table.cachedInputUsd} IS NOT NULL) OR (${table.cacheStatus} IN ('UNKNOWN', 'UNSUPPORTED') AND ${table.cachedInputUsd} IS NULL)`),
  check("ai_price_period", sql`${table.effectiveUntil} IS NULL OR ${table.effectiveUntil} > ${table.effectiveFrom}`),
  check("ai_price_approval", sql`${table.approvalStatus} = 'DRAFT' OR (${table.approvedByStaffId} IS NOT NULL AND ${table.approvedAt} IS NOT NULL AND ${table.verifiedAt} IS NOT NULL AND ${table.inputUsd} IS NOT NULL AND ${table.outputUsd} IS NOT NULL AND ${table.cacheStatus} <> 'UNKNOWN')`),
]);

// Batch prices are separate from legacy Standard price versions and never enable execution.
export const aiBatchPrices = mysqlTable("ai_batch_prices", {
  priceVersion: bigint("price_version", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  modelId: aiModelId("model_id").notNull(),
  inputUsd: decimal("input_usd", { precision: 20, scale: 9 }).notNull(),
  cachedInputUsd: decimal("cached_input_usd", { precision: 20, scale: 9 }).notNull(),
  outputUsd: decimal("output_usd", { precision: 20, scale: 9 }).notNull(),
  conditions: varchar("conditions", { length: 500 }).notNull(),
  sourceUrl: varchar("source_url", { length: 500 }).notNull(),
  supportSourceUrl: varchar("support_source_url", { length: 500 }).notNull(),
  verifiedAt: datetime("verified_at").notNull(),
  effectiveFrom: datetime("effective_from").notNull(),
  approvalStatus: mysqlEnum("approval_status", ["DRAFT", "APPROVED"]).notNull().default("DRAFT"),
  approvedByStaffId: bigint("approved_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  approvedAt: datetime("approved_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("uq_abpr_model_version").on(table.modelId, table.priceVersion),
  foreignKey({ name: "fk_abpr_model", columns: [table.modelId], foreignColumns: [aiModels.modelId] }),
  check("ck_abpr_prices", sql`${table.inputUsd} >= 0 AND ${table.cachedInputUsd} >= 0 AND ${table.outputUsd} >= 0`),
  check("ck_abpr_approval", sql`(${table.approvalStatus} = 'DRAFT' AND ${table.approvedByStaffId} IS NULL AND ${table.approvedAt} IS NULL) OR (${table.approvalStatus} = 'APPROVED' AND ${table.approvedByStaffId} IS NOT NULL AND ${table.approvedAt} IS NOT NULL)`),
]);

export const aiBatchCurrentPrices = mysqlTable("ai_batch_current_prices", {
  modelId: aiModelId("model_id").primaryKey(),
  priceVersion: bigint("price_version", { mode: "number", unsigned: true }).notNull(),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [foreignKey({ name: "fk_abcp_price", columns: [table.modelId, table.priceVersion], foreignColumns: [aiBatchPrices.modelId, aiBatchPrices.priceVersion] })]);

// LANG-5A-1B: USD nanodollars; no budgets or provider permission are created by migration.
export const aiBudgetPeriods = mysqlTable("ai_budget_periods", {
  periodKey: char("period_key", { length: 7 }).notNull(),
  area: varchar("area", { length: 8 }).notNull(),
  budgetNanoUsd: decimal("budget_nano_usd", { precision: 30, scale: 0 }),
  requestCapNanoUsd: decimal("request_cap_nano_usd", { precision: 30, scale: 0 }),
  spentNanoUsd: decimal("spent_nano_usd", { precision: 30, scale: 0 }).notNull().default("0"),
  reservedNanoUsd: decimal("reserved_nano_usd", { precision: 30, scale: 0 }).notNull().default("0"),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [primaryKey({ columns: [table.periodKey, table.area] }),
  check("ck_abp_nonnegative", sql`(${table.budgetNanoUsd} IS NULL OR ${table.budgetNanoUsd} >= 0) AND (${table.requestCapNanoUsd} IS NULL OR ${table.requestCapNanoUsd} >= 0) AND ${table.spentNanoUsd} >= 0 AND ${table.reservedNanoUsd} >= 0`),
  check("ck_abp_area", sql`${table.area} IN ('GLOBAL','ADMIN','CUSTOMER')`),
  check("ck_abp_period", sql`${table.periodKey} REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$'`)]);

export const aiCostReservations = mysqlTable("ai_cost_reservations", {
  requestId: aiRequestId("request_id").primaryKey(),
  purpose: mysqlEnum("purpose", ["ORDER", "TRANSLATION", "ADMIN_DESCRIPTION_GENERATION", "ADMIN_TRANSLATION"]).notNull(),
  area: varchar("area", { length: 8 }).notNull(),
  periodKey: char("period_key", { length: 7 }).notNull(),
  globalArea: varchar("global_area", { length: 8 }).notNull().default("GLOBAL"),
  modelId: aiModelId("model_id").notNull(),
  priceVersion: bigint("price_version", { mode: "number", unsigned: true }).notNull(),
  modelRevision: bigint("model_revision", { mode: "number", unsigned: true }).notNull(),
  keyGeneration: bigint("key_generation", { mode: "number", unsigned: true }).notNull(),
  inputUsd: decimal("input_usd", { precision: 20, scale: 9 }).notNull(),
  outputUsd: decimal("output_usd", { precision: 20, scale: 9 }).notNull(),
  inputTokenBound: int("input_token_bound", { unsigned: true }).notNull(),
  outputTokenBound: int("output_token_bound", { unsigned: true }).notNull(),
  maxNanoUsd: decimal("max_nano_usd", { precision: 30, scale: 0 }).notNull(),
  status: mysqlEnum("status", ["RESERVED", "RELEASED", "SETTLED"]).notNull().default("RESERVED"),
  transportState: mysqlEnum("transport_state", ["NOT_SENT", "UNKNOWN", "SENT"]).notNull().default("NOT_SENT"),
  actorStaffId: bigint("actor_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  cacheWrite30mUsd: decimal("cache_write_30m_usd", { precision: 22, scale: 11 }),
  cacheWriteCondition: varchar("cache_write_condition", { length: 32 }),
}, table => [
  foreignKey({ name: "fk_acr_global", columns: [table.periodKey, table.globalArea], foreignColumns: [aiBudgetPeriods.periodKey, aiBudgetPeriods.area] }),
  foreignKey({ name: "fk_acr_area", columns: [table.periodKey, table.area], foreignColumns: [aiBudgetPeriods.periodKey, aiBudgetPeriods.area] }),
  foreignKey({ name: "fk_acr_price", columns: [table.modelId, table.priceVersion], foreignColumns: [aiModelPrices.modelId, aiModelPrices.priceVersion] }),
  index("idx_acr_period_area").on(table.periodKey, table.area, table.status),
  check("ck_acr_positive", sql`${table.maxNanoUsd} >= 0 AND ${table.inputUsd} >= 0 AND ${table.outputUsd} >= 0 AND ${table.inputTokenBound} > 0 AND ${table.outputTokenBound} > 0`),
  check("ck_acr_purpose_area", sql`(${table.area} = 'CUSTOMER' AND ${table.purpose} IN ('ORDER','TRANSLATION')) OR (${table.area} = 'ADMIN' AND ${table.purpose} IN ('ADMIN_DESCRIPTION_GENERATION','ADMIN_TRANSLATION'))`),
  check("ck_acr_global", sql`${table.globalArea} = 'GLOBAL'`),
]);

// Isolated request state: legacy reservations have no row and cannot acquire a claim.
export const aiDispatchRequests = mysqlTable("ai_dispatch_requests", {
  requestId: aiRequestId("request_id").primaryKey().references(() => aiCostReservations.requestId),
  idempotencyHash: char("idempotency_hash", { length: 64 }).notNull(),
  fingerprint: char("fingerprint", { length: 64 }).notNull(),
  subjectHash: char("subject_hash", { length: 64 }).notNull(),
  state: mysqlEnum("state", ["RESERVED", "DISPATCHING", "RESPONSE_RECEIVED", "SETTLED", "UNKNOWN", "RELEASED"]).notNull().default("RESERVED"),
  cachedInputUsd: decimal("cached_input_usd", { precision: 20, scale: 9 }),
  cacheStatus: mysqlEnum("cache_status", ["PRICED", "UNSUPPORTED", "UNKNOWN"]),
  chargesVerified: tinyint("charges_verified"),
  inputTokens: int("input_tokens", { unsigned: true }),
  cachedInputTokens: int("cached_input_tokens", { unsigned: true }),
  outputTokens: int("output_tokens", { unsigned: true }),
  reasoningTokens: int("reasoning_tokens", { unsigned: true }),
  totalTokens: bigint("total_tokens", { mode: "number", unsigned: true }),
  responseId: aiRequestId("response_id"),
  responseModel: aiModelId("response_model"),
  receivedAt: datetime("received_at"),
  actualNanoUsd: decimal("actual_nano_usd", { precision: 30, scale: 0 }),
  settlementFingerprint: char("settlement_fingerprint", { length: 64 }),
  reservationOverrun: tinyint("reservation_overrun"),
  settledAt: datetime("settled_at"),
  uncertaintyCode: varchar("uncertainty_code", { length: 64 }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  cacheWrite30mTokens: int("cache_write_30m_tokens", { unsigned: true }),
  cacheWrite12hTokens: int("cache_write_12h_tokens", { unsigned: true }),
}, table => [
  uniqueIndex("uq_adr_idempotency").on(table.idempotencyHash),
  uniqueIndex("uq_adr_response").on(table.responseId),
  check("ck_adr_nonnegative", sql`(${table.cachedInputUsd} IS NULL OR ${table.cachedInputUsd} >= 0) AND (${table.actualNanoUsd} IS NULL OR ${table.actualNanoUsd} >= 0)`),
]);

export const aiModelPriceReviews = mysqlTable("ai_model_price_reviews", {
  reviewId: bigint("review_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  modelId: aiModelId("model_id").notNull(),
  basePriceVersion: bigint("base_price_version", { mode: "number", unsigned: true }),
  status: mysqlEnum("status", ["PENDING", "APPROVED", "SUPERSEDED"]).notNull().default("PENDING"),
  reasonCode: mysqlEnum("reason_code", ["PRICE_CHANGED", "CURRENCY_UNCONFIRMED", "UNIT_UNCONFIRMED", "UNIT_CHANGED", "CONDITIONS_CHANGED", "CHARGES_UNCONFIRMED", "FORMAT_UNSUPPORTED"]).notNull(),
  reasonDetail: text("reason_detail").notNull(), sourceUrl: varchar("source_url", { length: 500 }).notNull(),
  documentFingerprint: char("document_fingerprint", { length: 64 }), documentScope: text("document_scope"),
  checkedAt: datetime("checked_at").notNull(), automaticConditions: text("automatic_conditions"),
  manualConditionsRequired: text("manual_conditions_required").notNull(), administratorEvidence: text("administrator_evidence"),
  confirmedByStaffId: bigint("confirmed_by_staff_id", { mode: "number", unsigned: true }), confirmedAt: datetime("confirmed_at"),
  approvedPriceVersion: bigint("approved_price_version", { mode: "number", unsigned: true }),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`), updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const aiModelDiscoverySnapshots = mysqlTable("ai_model_discovery_snapshots", {
  keyGeneration: bigint("key_generation", { mode: "number", unsigned: true }).primaryKey(),
  checkedAt: datetime("checked_at").notNull(),
  status: mysqlEnum("status", ["OK", "FAILED"]).notNull(),
});

export const aiModelDiscoveries = mysqlTable("ai_model_discoveries", {
  keyGeneration: bigint("key_generation", { mode: "number", unsigned: true }).notNull(),
  modelId: aiModelId("model_id").notNull(),
  createdEpoch: bigint("created_epoch", { mode: "number", unsigned: true }),
  ownedBy: varchar("owned_by", { length: 160 }),
  checkedAt: datetime("checked_at").notNull(),
}, table => [primaryKey({ columns: [table.keyGeneration, table.modelId] }),
  foreignKey({ name: "ai_model_discoveries_snapshot_fk", columns: [table.keyGeneration], foreignColumns: [aiModelDiscoverySnapshots.keyGeneration] })]);

export const aiModelSafetyPolicy = mysqlTable("ai_model_safety_policy", {
  policyId: tinyint("policy_id", { unsigned: true }).primaryKey(),
  maxInputUsd: decimal("max_input_usd", { precision: 20, scale: 9 }),
  maxOutputUsd: decimal("max_output_usd", { precision: 20, scale: 9 }),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [check("ai_policy_caps", sql`(${table.maxInputUsd} IS NULL OR ${table.maxInputUsd} >= 0) AND (${table.maxOutputUsd} IS NULL OR ${table.maxOutputUsd} >= 0)`)]);

export const tvScreens = mysqlTable("tv_screens", {
  screenId: bigint("screen_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  code: varchar("code", { length: 32 }).notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  purpose: mysqlEnum("purpose", ["MENU", "ADVERTISEMENT"]).notNull(),
  width: int("width").notNull().default(1920),
  height: int("height").notNull().default(1080),
  isActive: tinyint("is_active").notNull().default(1),
  playbackEnabled: tinyint("playback_enabled").notNull().default(1),
  defaultDurationSeconds: int("default_duration_seconds").notNull().default(10),
  loopEnabled: tinyint("loop_enabled").notNull().default(1),
  syncGroup: varchar("sync_group", { length: 40 }),
  fitMode: mysqlEnum("fit_mode", ["CONTAIN", "COVER"]).notNull().default("CONTAIN"),
  transitionEffect: mysqlEnum("transition_effect", ["NONE", "FADE", "SLIDE", "ZOOM"]).notNull().default("FADE"),
  physicalOrder: int("physical_order").notNull().default(1),
  layoutX: int("layout_x").notNull().default(0),
  layoutY: int("layout_y").notNull().default(0),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_tv_screens_code").on(table.code)]);

export const tvSyncGroups = mysqlTable("tv_sync_groups", {
  groupName: varchar("group_name", { length: 40 }).primaryKey(),
  intervalSeconds: int("interval_seconds").notNull().default(10),
  transitionEffect: mysqlEnum("transition_effect", ["NONE", "FADE", "SLIDE", "ZOOM"]).notNull().default("FADE"),
  epochStartedAt: datetime("epoch_started_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const tvBusinessNotice = mysqlTable("tv_business_notice", {
  noticeId: tinyint("notice_id").primaryKey(),
  isActive: tinyint("is_active").notNull().default(0),
  targetCode: varchar("target_code", { length: 3 }),
  message: varchar("message", { length: 1000 }),
  startedAt: datetime("started_at"),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const tvQrAuthCodeState = mysqlTable("tv_qr_auth_code_state", {
  stateId: tinyint("state_id", { unsigned: true }).primaryKey(),
  issuanceId: char("issuance_id", { length: 36 }),
  code: char("code", { length: 2 }),
  issuedAt: datetime("issued_at", { fsp: 3 }),
  lastRequestedAt: datetime("last_requested_at", { fsp: 3 }),
  expiresAt: datetime("expires_at", { fsp: 3 }),
  stateVersion: bigint("state_version", { mode: "number", unsigned: true }).notNull().default(0),
  createdAt: datetime("created_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  updatedAt: datetime("updated_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
});

export const tvImages = mysqlTable("tv_images", {
  imageId: bigint("image_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  screenId: bigint("screen_id", { mode: "number", unsigned: true }).notNull().references(() => tvScreens.screenId),
  originalName: varchar("original_name", { length: 255 }).notNull(),
  storedName: varchar("stored_name", { length: 64 }).notNull(),
  mimeType: varchar("mime_type", { length: 32 }).notNull(),
  fileSize: bigint("file_size", { mode: "number", unsigned: true }).notNull(),
  width: int("width").notNull(),
  height: int("height").notNull(),
  sortOrder: int("sort_order").notNull(),
  durationSeconds: int("duration_seconds").notNull().default(10),
  isActive: tinyint("is_active").notNull().default(1),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_tv_images_stored_name").on(table.storedName), index("idx_tv_images_screen_order").on(table.screenId, table.sortOrder)]);

export const tvImageEvents = mysqlTable("tv_image_events", {
  eventId: bigint("event_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  imageId: bigint("image_id", { mode: "number", unsigned: true }).notNull().references(() => tvImages.imageId, { onDelete: "cascade" }),
  eventName: varchar("event_name", { length: 100 }).notNull(),
  message: varchar("message", { length: 500 }).notNull(),
  positionX: int("position_x").notNull().default(5000),
  positionY: int("position_y").notNull().default(5000),
  widthPercent: int("width_percent").notNull().default(3500),
  fontSize: int("font_size").notNull().default(48),
  fontWeight: int("font_weight").notNull().default(700),
  textColor: varchar("text_color", { length: 7 }).notNull().default("#FFFFFF"),
  textAlign: mysqlEnum("text_align", ["LEFT", "CENTER", "RIGHT"]).notNull().default("CENTER"),
  lineHeight: int("line_height").notNull().default(120),
  backgroundMode: mysqlEnum("background_mode", ["NONE", "SOLID", "TRANSLUCENT"]).notNull().default("TRANSLUCENT"),
  backgroundColor: varchar("background_color", { length: 7 }).notNull().default("#145B46"),
  backgroundOpacity: int("background_opacity").notNull().default(85),
  borderEnabled: tinyint("border_enabled").notNull().default(0),
  borderColor: varchar("border_color", { length: 7 }).notNull().default("#FFFFFF"),
  borderWidth: int("border_width").notNull().default(2),
  borderRadius: int("border_radius").notNull().default(16),
  animation: mysqlEnum("animation", ["NONE", "FADE", "PULSE", "SLIDE", "GLOW"]).notNull().default("PULSE"),
  isActive: tinyint("is_active").notNull().default(1),
  sortOrder: int("sort_order").notNull().default(1),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("idx_tv_image_events_image_active").on(table.imageId, table.isActive, table.sortOrder)]);

export const diningTables = mysqlTable(
  "dining_tables",
  {
    tableId: bigint("table_id", {
      mode: "number",
      unsigned: true,
    })
      .autoincrement()
      .primaryKey(),

    tableNo: varchar("table_no", { length: 20 }).notNull(),

    tableName: varchar("table_name", { length: 100 }),

    capacity: int("capacity").notNull().default(0),

    positionX: decimal("position_x", { precision: 5, scale: 2 }),
    positionY: decimal("position_y", { precision: 5, scale: 2 }),
    layoutWidth: decimal("layout_width", { precision: 5, scale: 2 }),
    layoutHeight: decimal("layout_height", { precision: 5, scale: 2 }),
    rotation: int("rotation").notNull().default(0),

    sortOrder: int("sort_order").notNull().default(0),

    isActive: tinyint("is_active").notNull().default(1),

    createdAt: datetime("created_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("uq_dining_table_no").on(table.tableNo),
  ]
);

export const staff = mysqlTable(
  "staff",
  {
    staffId: bigint("staff_id", {
      mode: "number",
      unsigned: true,
    })
      .autoincrement()
      .primaryKey(),
    staffCode: varchar("staff_code", { length: 30 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    posEnabled: tinyint("pos_enabled").notNull().default(0),
    hosEnabled: tinyint("hos_enabled").notNull().default(0),
    employeePinHash: varchar("employee_pin_hash", { length: 255 }),
    securityPasswordHash: varchar("security_password_hash", { length: 255 }),
    securityPasswordChangeRequired: tinyint("security_password_change_required").notNull().default(0),
    terminatedAt: datetime("terminated_at"),
    kdsEnabled: tinyint("kds_enabled").notNull().default(0),
    kdsPasswordHash: varchar("kds_password_hash", { length: 255 }),
    kdsTotpSecretEnc: varchar("kds_totp_secret_enc", { length: 512 }),
    kdsTotpPendingSecretEnc: varchar("kds_totp_pending_secret_enc", { length: 512 }),
    kdsTotpPendingExpiresAt: datetime("kds_totp_pending_expires_at"),
    kdsPinChangeRequired: tinyint("kds_pin_change_required").notNull().default(1),
    adminLoginId: varchar("admin_login_id", { length: 32 }),
    adminEnabled: tinyint("admin_enabled").notNull().default(0),
    role: mysqlEnum("role", ["OWNER", "MANAGER", "STAFF"])
      .notNull()
      .default("STAFF"),
    isActive: tinyint("is_active").notNull().default(1),
    cancelRequiresPin: tinyint("cancel_requires_pin").notNull().default(1),
    createdAt: datetime("created_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime("updated_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("uq_staff_code").on(table.staffCode),
    uniqueIndex("uq_staff_admin_login_id").on(table.adminLoginId),
  ]
);

export const customers = mysqlTable(
  "customers",
  {
    customerId: bigint("customer_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    contactName: varchar("contact_name", { length: 100 }),
    phone: varchar("phone", { length: 30 }),
    email: varchar("email", { length: 255 }),
    memo: text("memo"),
    isPaymentManaged: tinyint("is_payment_managed").notNull().default(0),
    autoCompletePayment: tinyint("auto_complete_payment").notNull().default(1),
    autoPrintSignReceipt: tinyint("auto_print_sign_receipt").notNull().default(1),
    usesFixedCoupon: tinyint("uses_fixed_coupon").notNull().default(0),
    fixedCouponAmount: decimal("fixed_coupon_amount", { precision: 14, scale: 2 }),
    fixedCouponBalancePolicy: mysqlEnum("fixed_coupon_balance_policy", ["CASH_CHANGE", "FORFEIT"]).notNull().default("FORFEIT"),
    fixedCouponCashChangeEnabled: tinyint("fixed_coupon_cash_change_enabled").notNull().default(0),
    fixedCouponCashChangeMinPercent: tinyint("fixed_coupon_cash_change_min_percent", { unsigned: true }),
    sortOrder: int("sort_order").notNull().default(0),
    isActive: tinyint("is_active").notNull().default(1),
    createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_customers_name").on(table.name),
    index("idx_customers_phone").on(table.phone),
  ]
);

/** Read-only archive of daily totals from the former POS; no operational foreign keys. */
export const legacyDailySales = mysqlTable("legacy_daily_sales", {
  id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  businessDate: date("business_date").notNull(),
  saleCount: int("sale_count", { unsigned: true }).notNull(),
  grossSales: decimal("gross_sales", { precision: 14, scale: 2 }).notNull(),
  discountAmount: decimal("discount_amount", { precision: 14, scale: 2 }).notNull(),
  netSales: decimal("net_sales", { precision: 14, scale: 2 }).notNull(),
  cardAmount: decimal("card_amount", { precision: 14, scale: 2 }).notNull(),
  cashAmount: decimal("cash_amount", { precision: 14, scale: 2 }).notNull(),
  bankTransferAmount: decimal("bank_transfer_amount", { precision: 14, scale: 2 }).notNull(),
  otherAmount: decimal("other_amount", { precision: 14, scale: 2 }).notNull(),
  cancelledCount: int("cancelled_count", { unsigned: true }).notNull(),
  cancelledAmount: decimal("cancelled_amount", { precision: 14, scale: 2 }).notNull(),
  source: varchar("source", { length: 30 }).notNull(),
  importedAt: datetime("imported_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex("uq_legacy_daily_sales_business_date").on(table.businessDate),
  index("idx_legacy_daily_sales_source_date").on(table.source, table.businessDate),
]);

export const staffSessions = mysqlTable("staff_sessions", {
  staffSessionId: bigint("staff_session_id", {
    mode: "number",
    unsigned: true,
  })
    .autoincrement()
    .primaryKey(),
  staffId: bigint("staff_id", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  deviceId: bigint("device_id", {
    mode: "number",
    unsigned: true,
  }),
  // KDS managed-device registry has a different key space from legacy POS devices.
  managedDeviceId: bigint("managed_device_id", { mode: "number", unsigned: true }),
  trustTokenId: bigint("trust_token_id", { mode: "number", unsigned: true }),
  sessionTokenHash: varchar("session_token_hash", { length: 255 }),
  loggedInAt: datetime("logged_in_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  lastActiveAt: datetime("last_active_at"),
  loggedOutAt: datetime("logged_out_at"),
  sessionType: mysqlEnum("session_type", ["POS", "ADMIN", "KDS", "HOS"]).notNull().default("POS"),
  status: mysqlEnum("status", ["ACTIVE", "LOGGED_OUT", "EXPIRED"])
    .notNull()
    .default("ACTIVE"),
  ownerReauthenticatedAt: datetime("owner_reauthenticated_at"),
});

export const adminSecuritySettings = mysqlTable("admin_security_settings", {
  settingsId: tinyint("settings_id").primaryKey(),
  ownerStaffId: bigint("owner_staff_id", { mode: "number", unsigned: true }),
  ownerSecurityPasswordHash: varchar("owner_security_password_hash", { length: 255 }),
  deviceRegistrationPasswordEnabled: tinyint("device_registration_password_enabled").notNull().default(0),
  deviceRegistrationPasswordHash: varchar("device_registration_password_hash", { length: 255 }),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }),
});

// Per-person second-factor credentials. A NULL hash means the member must enroll personally.
export const adminSecurityOwners = mysqlTable("admin_security_owners", {
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).primaryKey(),
  passwordHash: varchar("password_hash", { length: 255 }),
  credentialState: mysqlEnum("credential_state", ["SETUP_PENDING", "RESET_REQUIRED", "ACTIVE"]).notNull().default("SETUP_PENDING"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  assignedByStaffId: bigint("assigned_by_staff_id", { mode: "number", unsigned: true }),
});

/** A one-way latch: completing setup never becomes available again when owners leave. */
export const securityBootstrapState = mysqlTable("security_bootstrap_state", {
  stateId: tinyint("state_id").primaryKey(),
  completedAt: datetime("completed_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const staffSecurityInvites = mysqlTable("staff_security_invites", {
  inviteId: bigint("invite_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).notNull(),
  inviteHash: varchar("invite_hash", { length: 64 }).notNull(),
  expiresAt: datetime("expires_at").notNull(),
  usedAt: datetime("used_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }),
}, table => [
  uniqueIndex("uq_staff_security_invites_hash").on(table.inviteHash),
  index("idx_staff_security_invites_staff").on(table.staffId, table.expiresAt),
]);

/** NAS-admin-issued, short-lived proof for recovering an existing owner's master password. */
export const masterPasswordRecoveryGrants = mysqlTable("master_password_recovery_grants", {
  grantId: bigint("grant_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  expiresAt: datetime("expires_at").notNull(),
  usedAt: datetime("used_at"),
  revokedAt: datetime("revoked_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("uq_master_password_recovery_token").on(table.tokenHash),
  index("idx_master_password_recovery_staff").on(table.staffId, table.expiresAt),
]);

export const adminAuthAttempts = mysqlTable("admin_auth_attempts", {
  attemptKey: varchar("attempt_key", { length: 64 }).primaryKey(),
  windowStartedAt: datetime("window_started_at").notNull(),
  attemptCount: int("attempt_count", { unsigned: true }).notNull().default(0),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("idx_admin_auth_attempts_updated_at").on(table.updatedAt)]);

export const kdsLoginAttempts = mysqlTable("kds_login_attempts", {
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).primaryKey(),
  windowStartedAt: datetime("window_started_at").notNull(),
  attemptCount: int("attempt_count", { unsigned: true }).notNull().default(0),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const kdsAuthIpAttempts = mysqlTable("kds_auth_ip_attempts", {
  ipHash: varchar("ip_hash", { length: 64 }).primaryKey(),
  windowStartedAt: datetime("window_started_at").notNull(),
  attemptCount: int("attempt_count", { unsigned: true }).notNull().default(0),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("idx_kds_auth_ip_updated_at").on(table.updatedAt)]);

export const kdsTrustedDevices = mysqlTable("kds_trusted_devices", {
  deviceId: bigint("device_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  deviceLabel: varchar("device_label", { length: 120 }).notNull().default("KDS device"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastUsedAt: datetime("last_used_at"),
  expiresAt: datetime("expires_at").notNull(),
  revokedAt: datetime("revoked_at"),
}, table => [uniqueIndex("uq_kds_trusted_devices_token_hash").on(table.tokenHash), index("idx_kds_trusted_devices_staff").on(table.staffId, table.revokedAt)]);

export const managedDevices = mysqlTable("managed_devices", {
  deviceId: bigint("device_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  deviceCode: varchar("device_code", { length: 24 }),
  deviceName: varchar("device_name", { length: 120 }).notNull(),
  deviceType: mysqlEnum("device_type", ["POS", "KDS", "ADM", "HOS"]).notNull(),
  status: mysqlEnum("status", ["PENDING", "APPROVED", "DENIED", "REVOKED", "EXPIRED"]).notNull().default("PENDING"),
  posEnabled: tinyint("pos_enabled").notNull().default(0),
  kdsEnabled: tinyint("kds_enabled").notNull().default(0),
  admEnabled: tinyint("adm_enabled").notNull().default(0),
  hosEnabled: tinyint("hos_enabled").notNull().default(0),
  tokenHash: varchar("token_hash", { length: 64 }),
  requestTokenHash: varchar("request_token_hash", { length: 64 }),
  confirmationCode: varchar("confirmation_code", { length: 6 }),
  registeredByStaffId: bigint("registered_by_staff_id", { mode: "number", unsigned: true }),
  requestedAt: datetime("requested_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  requestExpiresAt: datetime("request_expires_at"),
  approvedAt: datetime("approved_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastUsedAt: datetime("last_used_at"),
  expiresAt: datetime("expires_at"),
  revokedAt: datetime("revoked_at"),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("uq_managed_devices_code").on(table.deviceCode),
  uniqueIndex("uq_managed_devices_token_hash").on(table.tokenHash),
  uniqueIndex("uq_managed_devices_request_token_hash").on(table.requestTokenHash),
  index("idx_managed_devices_status_requested").on(table.status, table.requestedAt),
  index("idx_managed_devices_staff").on(table.registeredByStaffId, table.deviceType),
]);

/** Browser trust is independent of the employee PIN session and legacy device approval. */
export const programTrustTokens = mysqlTable("program_trust_tokens", {
  tokenId: bigint("token_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  program: mysqlEnum("program", ["POS", "ADM", "KDS", "HOS"]).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  enrolledByStaffId: bigint("enrolled_by_staff_id", { mode: "number", unsigned: true }).notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastUsedAt: datetime("last_used_at"),
  revokedAt: datetime("revoked_at"),
  clientLabel: varchar("client_label", { length: 120 }),
  revokeReason: varchar("revoke_reason", { length: 100 }),
}, table => [
  uniqueIndex("uq_program_trust_tokens_hash").on(table.tokenHash),
  index("idx_program_trust_tokens_program").on(table.program, table.revokedAt),
  index("idx_program_trust_tokens_staff").on(table.enrolledByStaffId),
]);

export const systemSettings = mysqlTable("system_settings", {
  settingKey: varchar("setting_key", { length: 100 }).primaryKey(),
  settingValue: varchar("setting_value", { length: 255 }).notNull(),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }),
});

/** Master definitions for reusable discounts. POS quick presets use slots 1 through 4. */
export const discountRules = mysqlTable(
  "discount_rules",
  {
    discountRuleId: bigint("discount_rule_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    posPresetSlot: tinyint("pos_preset_slot", { unsigned: true }),
    discountCode: varchar("discount_code", { length: 40 }).notNull(),
    discountName: varchar("discount_name", { length: 150 }).notNull(),
    discountType: mysqlEnum("discount_type", ["RATE", "AMOUNT", "FREE_ITEM"]).notNull(),
    discountValue: decimal("discount_value", { precision: 14, scale: 2 }).notNull().default("0.00"),
    maxDiscountAmount: decimal("max_discount_amount", { precision: 14, scale: 2 }),
    minOrderAmount: decimal("min_order_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
    requiresManager: tinyint("requires_manager").notNull().default(0),
    startAt: datetime("start_at"),
    endAt: datetime("end_at"),
    isActive: tinyint("is_active").notNull().default(1),
    createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("uq_discount_rule_code").on(table.discountCode),
    uniqueIndex("uq_discount_rules_pos_preset_slot").on(table.posPresetSlot),
    index("idx_discount_rules_pos_preset_active").on(table.posPresetSlot, table.isActive),
  ]
);

export const promotions = mysqlTable("promotions", {
  promotionId: bigint("promotion_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  name: varchar("name", { length: 150 }).notNull(),
  nameTranslationsJson: longtext("name_translations_json"),
  nameTranslationsRevision: int("name_translations_revision", { unsigned: true }).notNull().default(0),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId),
  kind: mysqlEnum("kind", ["N_PLUS_M", "AMOUNT", "PERCENT", "FIXED_PRICE"]).notNull(),
  revision: int("revision", { unsigned: true }).notNull().default(1),
  enabled: tinyint("enabled").notNull().default(0),
  startsAt: datetime("starts_at"),
  endsAt: datetime("ends_at"),
  buyQuantity: int("buy_quantity", { unsigned: true }),
  rewardQuantity: int("reward_quantity", { unsigned: true }),
  value: int("value", { unsigned: true }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("idx_promotion_menu").on(table.menuId, table.enabled),
  check("name_translations_json", sql`JSON_VALID(${table.nameTranslationsJson})`)]);

export const promotionEvents = mysqlTable("promotion_events", {
  eventId: bigint("event_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  requestKey: varchar("request_key", { length: 100 }).notNull(),
  promotionId: bigint("promotion_id", { mode: "number", unsigned: true }).notNull().references(() => promotions.promotionId),
  sessionId: bigint("session_id", { mode: "number", unsigned: true }).notNull().references(() => tableSessions.sessionId),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId),
  orderItemId: bigint("order_item_id", { mode: "number", unsigned: true }).references(() => orderItems.orderItemId),
  ruleSnapshot: longtext("rule_snapshot").notNull(),
  priceSnapshot: longtext("price_snapshot").notNull(),
  discountedQuantity: int("discounted_quantity", { unsigned: true }).notNull(),
  discountDelta: bigint("discount_delta", { mode: "number" }).notNull(),
  eventType: mysqlEnum("event_type", ["APPLY", "ADJUST", "CANCEL"]).notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_promotion_event_request").on(table.requestKey),
  index("idx_promotion_event_session").on(table.sessionId, table.menuId, table.promotionId)]);

export const promotionVersions = mysqlTable("promotion_versions", {
  promotionId: bigint("promotion_id", { mode: "number", unsigned: true }).notNull().references(() => promotions.promotionId),
  revision: int("revision", { unsigned: true }).notNull(),
  ruleSnapshot: longtext("rule_snapshot").notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [primaryKey({ columns: [table.promotionId, table.revision] })]);

export const partyGroups = mysqlTable("party_groups", {
  groupId: bigint("group_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  status: mysqlEnum("status", ["ACTIVE", "RELEASED"]).notNull().default("ACTIVE"),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  releasedAt: datetime("released_at"),
  partyCustomerId: bigint("party_customer_id", { mode: "number", unsigned: true }).references(() => customers.customerId, { onDelete: "set null" }),
}, table => [index("idx_party_groups_customer").on(table.partyCustomerId)]);

export const tableSessions = mysqlTable("table_sessions", {
  sessionId: bigint("session_id", {
    mode: "number",
    unsigned: true,
  })
    .autoincrement()
    .primaryKey(),
  businessSessionId: bigint("business_session_id", { mode: "number", unsigned: true }).references(() => businessSessions.businessSessionId),

  tableId: bigint("table_id", {
    mode: "number",
    unsigned: true,
  }),

  groupId: bigint("group_id", {
    mode: "number",
    unsigned: true,
  }),

  personCount: int("person_count").notNull().default(0),

  babyCount: int("baby_count").notNull().default(0),

  // NULL means the provenance of a legacy visit is unknown.
  peopleCountSource: mysqlEnum("people_count_source", ["UNSET", "STAFF", "QR"]),

  status: mysqlEnum("status", [
    "OPEN",
    "CLOSED",
    "CANCELLED",
  ])
    .notNull()
    .default("OPEN"),

  openedByStaffId: bigint("opened_by_staff_id", {
    mode: "number",
    unsigned: true,
  }),

  closedByStaffId: bigint("closed_by_staff_id", {
    mode: "number",
    unsigned: true,
  }),

  openedAt: datetime("opened_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),

  closedAt: datetime("closed_at"),

  note: varchar("note", { length: 500 }),
  sessionKind: mysqlEnum("session_kind", ["DINE_IN", "TAKEOUT_WALK_IN", "TAKEOUT_PHONE"]).notNull().default("DINE_IN"),
  displayName: varchar("display_name", { length: 100 }),
  takeoutLabelKey: varchar("takeout_label_key", { length: 40 }),
  createRequestKey: varchar("create_request_key", { length: 36 }),
  pickupName: varchar("pickup_name", { length: 100 }),
  pickupPhone: varchar("pickup_phone", { length: 30 }),
  pickupCustomerId: bigint("pickup_customer_id", { mode: "number", unsigned: true }).references(() => customers.customerId),
  pickupAt: datetime("pickup_at"),
}, (table) => [uniqueIndex("uq_table_sessions_takeout_label_key").on(table.takeoutLabelKey), uniqueIndex("uq_table_sessions_create_request_key").on(table.createRequestKey), index("idx_table_sessions_kind_status").on(table.sessionKind, table.status), index("idx_table_sessions_pickup_customer").on(table.pickupCustomerId)]);

export const menuCategories = mysqlTable("menu_categories", {
  categoryId: bigint("category_id", {
    mode: "number",
    unsigned: true,
  })
    .autoincrement()
    .primaryKey(),
  posName: varchar("pos_name", { length: 100 }).notNull(),
  sortOrder: int("sort_order").notNull().default(0),
  isActive: tinyint("is_active").notNull().default(1),
  tabColor: varchar("tab_color", { length: 7 }),
});

/** A dated business can contain several independently closed intervals. */
export const businessSessions = mysqlTable("business_sessions", {
  businessSessionId: bigint("business_session_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  businessDate: date("business_date", { mode: "string" }).notNull(),
  status: mysqlEnum("status", ["OPEN", "CLOSED"]).notNull().default("OPEN"),
  openGuard: tinyint("open_guard").unique(),
  cutoffTime: varchar("cutoff_time", { length: 5 }).notNull(),
  openingCashEnabled: tinyint("opening_cash_enabled").notNull().default(0),
  openingCash: decimal("opening_cash", { precision: 14, scale: 2 }),
  openedAt: datetime("opened_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  closedAt: datetime("closed_at"),
  closedByStaffId: bigint("closed_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  expectedCash: decimal("expected_cash", { precision: 14, scale: 2 }),
  actualCash: decimal("actual_cash", { precision: 14, scale: 2 }),
  cashDifference: decimal("cash_difference", { precision: 14, scale: 2 }),
  closingSnapshot: text("closing_snapshot"),
}, table => [index("idx_business_sessions_date").on(table.businessDate, table.businessSessionId)]);

/** Calendar-date settlement revisions. Historical business_sessions remain untouched. */
export const dailyClosingSnapshots = mysqlTable("daily_closing_snapshots", {
  dailyClosingId: bigint("daily_closing_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  salesDate: date("sales_date", { mode: "string" }).notNull(),
  revision: int("revision", { unsigned: true }).notNull(),
  requestKey: varchar("request_key", { length: 36 }).notNull(),
  snapshot: text("snapshot").notNull(),
  closedAt: datetime("closed_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  closedByStaffId: bigint("closed_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
}, table => [
  uniqueIndex("uq_daily_closing_date_revision").on(table.salesDate, table.revision),
  uniqueIndex("uq_daily_closing_request").on(table.requestKey),
]);

export const businessSessionMutex = mysqlTable("business_session_mutex", {
  mutexId: tinyint("mutex_id").primaryKey(),
});

export const menus = mysqlTable("menus", {
  menuId: bigint("menu_id", {
    mode: "number",
    unsigned: true,
  })
    .autoincrement()
    .primaryKey(),
  menuCode: varchar("menu_code", { length: 40 }).notNull(),
  posName: varchar("pos_name", { length: 150 }).notNull(),
  categoryId: bigint("category_id", {
    mode: "number",
    unsigned: true,
  }),
  price: decimal("price", { precision: 14, scale: 2 }).notNull().default("0"),
  prepStationId: bigint("prep_station_id", {
    mode: "number",
    unsigned: true,
  }),
  isActive: tinyint("is_active").notNull().default(1),
  isQrVisible: tinyint("is_qr_visible").notNull().default(1),
  qrTitleLabelEnabled: tinyint("qr_title_label_enabled").notNull().default(0),
  qrTitleLabel: varchar("qr_title_label", { length: 30 }).notNull().default(""),
  qrTitleLabelColor: varchar("qr_title_label_color", { length: 7 }).notNull().default("#D32F2F"),
  sortOrder: int("sort_order").notNull().default(0),
  kdsKind: mysqlEnum("kds_kind", ["NONE", "POT", "ADDON", "SOLO"]).notNull().default("NONE"),
  kdsGroupKey: varchar("kds_group_key", { length: 60 }),
  kdsCompletionTimer: tinyint("kds_completion_timer").notNull().default(0),
  kdsPostCookTimer: tinyint("kds_post_cook_timer").notNull().default(0),
  kdsSimpleCook: tinyint("kds_simple_cook").notNull().default(0),
  kdsVisible: tinyint("kds_visible").notNull().default(1),
  createdAt: datetime("created_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("uq_menu_code").on(table.menuCode)]);

/** Existing stock item catalog from the store inventory schema. */
export const inventoryItems = mysqlTable("inventory_items", {
  inventoryItemId: bigint("inventory_item_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  itemCode: varchar("item_code", { length: 40 }),
  itemName: varchar("item_name", { length: 150 }).notNull(),
  itemType: mysqlEnum("item_type", ["INGREDIENT", "PREPARED", "BEVERAGE", "LIQUOR", "SUPPLY", "OTHER"]).notNull().default("OTHER"),
  baseUnit: varchar("base_unit", { length: 20 }).notNull(),
  trackingType: mysqlEnum("tracking_type", ["REALTIME", "THEORETICAL", "NONE"]).notNull().default("REALTIME"),
  currentQty: bigint("current_qty", { mode: "number" }).notNull().default(0),
  lowStockQty: bigint("low_stock_qty", { mode: "number" }),
  isActive: tinyint("is_active").notNull().default(1),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("uq_inventory_item_code").on(table.itemCode), index("idx_inventory_item_name").on(table.itemName)]);

/** Existing stock movement ledger; each row records the resulting balance. */
export const inventoryTransactions = mysqlTable("inventory_transactions", {
  inventoryTransactionId: bigint("inventory_transaction_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  inventoryItemId: bigint("inventory_item_id", { mode: "number", unsigned: true }).notNull().references(() => inventoryItems.inventoryItemId),
  transactionType: mysqlEnum("transaction_type", ["OPENING", "PURCHASE", "SALE", "PRODUCTION", "WASTE", "SERVICE", "ADJUSTMENT", "RETURN_IN", "RETURN_OUT", "OTHER"]).notNull(),
  qtyChange: bigint("qty_change", { mode: "number" }).notNull(),
  balanceAfter: bigint("balance_after", { mode: "number" }),
  orderItemId: bigint("order_item_id", { mode: "number", unsigned: true }).references(() => orderItems.orderItemId),
  purchaseItemId: bigint("purchase_item_id", { mode: "number", unsigned: true }),
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  transactionAt: datetime("transaction_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  remark: varchar("remark", { length: 500 }),
}, (table) => [index("idx_inventory_tx_item_time").on(table.inventoryItemId, table.transactionAt), index("idx_inventory_tx_type_time").on(table.transactionType, table.transactionAt)]);

/** Existing recipe link from a sellable menu to a reusable inventory item. */
export const menuInventory = mysqlTable("menu_inventory", {
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId, { onDelete: "cascade" }),
  inventoryItemId: bigint("inventory_item_id", { mode: "number", unsigned: true }).notNull().references(() => inventoryItems.inventoryItemId),
  qtyUsed: bigint("qty_used", { mode: "number" }).notNull().default(1),
}, (table) => [primaryKey({ columns: [table.menuId, table.inventoryItemId] })]);

export const menuImages = mysqlTable("menu_images", {
  menuImageId: bigint("menu_image_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId, { onDelete: "cascade" }),
  imageType: mysqlEnum("image_type", ["POS", "QR_THUMBNAIL", "QR_LARGE", "OTHER"]).notNull(),
  imageUrl: varchar("image_url", { length: 500 }).notNull(),
  sortOrder: int("sort_order").notNull().default(0),
  isActive: tinyint("is_active").notNull().default(1),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("idx_menu_images_menu_type").on(table.menuId, table.imageType, table.isActive)]);

/** Anonymous QR visit capability; only a one-way token hash is persisted. */
export const qrVisitSessions = mysqlTable("qr_visit_sessions", {
  visitorId: bigint("visitor_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastSeenAt: datetime("last_seen_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  expiresAt: datetime("expires_at").notNull(),
  revokedAt: datetime("revoked_at"),
}, (table) => [
  uniqueIndex("uq_qr_visit_token_hash").on(table.tokenHash),
  index("idx_qr_visit_expires").on(table.expiresAt),
]);

/** Customer credentials bound to one active table-use session. Sticker IDs are not credentials. */
export const qrSessions = mysqlTable("qr_sessions", {
  qrSessionId: bigint("qr_session_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  sessionId: bigint("session_id", { mode: "number", unsigned: true }).references(() => tableSessions.sessionId),
  tableId: bigint("table_id", { mode: "number", unsigned: true }).references(() => diningTables.tableId),
  tokenHash: varchar("token_hash", { length: 255 }).notNull(),
  languageCode: varchar("language_code", { length: 10 }).notNull().default("ko"),
  status: mysqlEnum("status", ["ACTIVE", "CLOSED", "EXPIRED"]).notNull().default("ACTIVE"),
  accessGrantSource: mysqlEnum("access_grant_source", ["ORDER_APPROVED", "INVITED", "LEGACY"]),
  accessGrantQrOrderId: bigint("access_grant_qr_order_id", { mode: "number", unsigned: true }),
  accessGrantInviteId: bigint("access_grant_invite_id", { mode: "number", unsigned: true }),
  accessGrantedAt: datetime("access_granted_at"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastActiveAt: datetime("last_active_at"),
  closedAt: datetime("closed_at"),
}, table => [uniqueIndex("uq_qr_session_token").on(table.tokenHash), index("idx_qr_sessions_session_status").on(table.sessionId, table.status), index("idx_qr_sessions_table_status").on(table.tableId, table.status)]);

/** Printable sticker identifiers are public routing values and never authorize customer access. */
export const qrCodes = mysqlTable("qr_codes", {
  qrCodeId: bigint("qr_code_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  identifier: varchar("identifier", { length: 16 }).notNull(),
  managementNumber: varchar("management_number", { length: 32 }).notNull(),
  targetType: mysqlEnum("target_type", ["UNASSIGNED", "TABLE_ORDER", "GUEST_MENU", "WAITING"]).notNull().default("UNASSIGNED"),
  status: mysqlEnum("status", ["UNUSED", "IN_USE", "LOCKED", "RETIRED"]).notNull().default("UNUSED"),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_qr_codes_identifier").on(table.identifier), uniqueIndex("uq_qr_codes_management_number").on(table.managementNumber), index("idx_qr_codes_status_target").on(table.status, table.targetType, table.createdAt)]);

/** Atomically allocates immutable daily management numbers for printed QR stickers. */
export const qrCodeDailyCounters = mysqlTable("qr_code_daily_counters", {
  issueDate: date("issue_date", { mode: "string" }).primaryKey(),
  lastSerial: int("last_serial", { unsigned: true }).notNull().default(0),
});

/** Current table mapping only; unique table_id guarantees one assigned sticker per table. */
export const qrTableLinks = mysqlTable("qr_table_links", {
  qrCodeId: bigint("qr_code_id", { mode: "number", unsigned: true }).primaryKey().references(() => qrCodes.qrCodeId),
  tableId: bigint("table_id", { mode: "number", unsigned: true }).notNull().references(() => diningTables.tableId),
  assignedByStaffId: bigint("assigned_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  assignedAt: datetime("assigned_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_qr_table_links_table").on(table.tableId)]);

/** A single not-yet-active replacement QR may be prepared for each table. */
export const qrCodePreparations = mysqlTable("qr_code_preparations", {
  qrCodeId: bigint("qr_code_id", { mode: "number", unsigned: true }).primaryKey().references(() => qrCodes.qrCodeId),
  tableId: bigint("table_id", { mode: "number", unsigned: true }).notNull().references(() => diningTables.tableId),
  preparedByStaffId: bigint("prepared_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  preparedAt: datetime("prepared_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_qr_code_preparations_table").on(table.tableId)]);

/** Invitation bearer values may be reused until expiry/revocation and are stored only as a hash. */
export const qrSessionInvites = mysqlTable("qr_session_invites", {
  inviteId: bigint("invite_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  sessionId: bigint("session_id", { mode: "number", unsigned: true }).notNull().references(() => tableSessions.sessionId),
  createdByQrSessionId: bigint("created_by_qr_session_id", { mode: "number", unsigned: true }).notNull().references(() => qrSessions.qrSessionId),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  expiresAt: datetime("expires_at").notNull(),
  redeemedAt: datetime("redeemed_at"),
  revokedAt: datetime("revoked_at"),
}, table => [uniqueIndex("uq_qr_session_invites_token_hash").on(table.tokenHash), index("idx_qr_session_invites_session_expiry").on(table.sessionId, table.expiresAt, table.redeemedAt)]);

export const qrOrders = mysqlTable("qr_orders", {
  qrOrderId: bigint("qr_order_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  qrSessionId: bigint("qr_session_id", { mode: "number", unsigned: true }).notNull().references(() => qrSessions.qrSessionId),
  clientRequestId: varchar("client_request_id", { length: 36 }),
  status: mysqlEnum("status", ["PENDING", "ACCEPTED", "REJECTED", "CANCELLED"]).notNull().default("PENDING"),
  visitorAdultCount: int("visitor_adult_count", { unsigned: true }),
  visitorChildCount: int("visitor_child_count", { unsigned: true }),
  subtotalAmount: decimal("subtotal_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  discountAmount: decimal("discount_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  acceptedOrderId: bigint("accepted_order_id", { mode: "number", unsigned: true }).references(() => orders.orderId),
  orderedAt: datetime("ordered_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  acceptedAt: datetime("accepted_at"),
  acceptedByStaffId: bigint("accepted_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  rejectedAt: datetime("rejected_at"),
  note: varchar("note", { length: 500 }),
}, table => [uniqueIndex("uq_qr_orders_accepted_order").on(table.acceptedOrderId), uniqueIndex("uq_qr_orders_client_request_id").on(table.clientRequestId), index("idx_qr_orders_status_time").on(table.status, table.orderedAt)]);

/** Active representative only. A released claim is removed without deleting its QR order. */
export const qrTableOrderClaims = mysqlTable("qr_table_order_claims", {
  tableId: bigint("table_id", { mode: "number", unsigned: true }).primaryKey().references(() => diningTables.tableId),
  representativeQrSessionId: bigint("representative_qr_session_id", { mode: "number", unsigned: true }).notNull().references(() => qrSessions.qrSessionId),
  firstQrOrderId: bigint("first_qr_order_id", { mode: "number", unsigned: true }).notNull().references(() => qrOrders.qrOrderId),
  tableSessionId: bigint("table_session_id", { mode: "number", unsigned: true }).references(() => tableSessions.sessionId),
  state: mysqlEnum("state", ["PENDING", "CONFIRMED"]).notNull().default("PENDING"),
  claimedAt: datetime("claimed_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  confirmedAt: datetime("confirmed_at"),
}, table => [index("idx_qr_table_order_claims_session").on(table.tableSessionId)]);

/** Short-lived, per-customer proof attempts for the shared TV QR verification code. */
export const qrOrderAuthAttempts = mysqlTable("qr_order_auth_attempts", {
  attemptId: char("attempt_id", { length: 36 }).primaryKey(),
  qrSessionId: bigint("qr_session_id", { mode: "number", unsigned: true }).notNull().references(() => qrSessions.qrSessionId),
  tableId: bigint("table_id", { mode: "number", unsigned: true }).notNull().references(() => diningTables.tableId),
  tableSessionIdAtAuth: bigint("table_session_id_at_auth", { mode: "number", unsigned: true }),
  sessionSnapshotRecorded: tinyint("session_snapshot_recorded", { unsigned: true }).notNull().default(0),
  clientRequestId: char("client_request_id", { length: 36 }).notNull(),
  issuanceId: char("issuance_id", { length: 36 }).notNull(),
  /** Private server-side snapshot only; never returned by customer APIs. */
  code: char("code", { length: 2 }).notNull(),
  cartFingerprint: char("cart_fingerprint", { length: 64 }).notNull(),
  state: mysqlEnum("state", ["PENDING", "VERIFIED", "CONSUMED", "BLOCKED", "EXPIRED"]).notNull().default("PENDING"),
  failedAttempts: tinyint("failed_attempts", { unsigned: true }).notNull().default(0),
  createdAt: datetime("created_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
  verifiedAt: datetime("verified_at", { fsp: 3 }),
  consumedAt: datetime("consumed_at", { fsp: 3 }),
  qrOrderId: bigint("qr_order_id", { mode: "number", unsigned: true }).references(() => qrOrders.qrOrderId),
}, table => [
  uniqueIndex("uq_qr_order_auth_session_request").on(table.qrSessionId, table.clientRequestId),
  index("idx_qr_order_auth_table_created").on(table.tableId, table.createdAt),
  index("idx_qr_order_auth_expiry_state").on(table.state, table.expiresAt),
]);

export const qrOrderItems = mysqlTable("qr_order_items", {
  qrOrderItemId: bigint("qr_order_item_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  qrOrderId: bigint("qr_order_id", { mode: "number", unsigned: true }).notNull().references(() => qrOrders.qrOrderId),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId),
  itemName: varchar("item_name", { length: 200 }).notNull(),
  optionSnapshotVersion: tinyint("option_snapshot_version"),
  qty: int("qty").notNull(),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 }).notNull().default("0.00"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  note: varchar("note", { length: 500 }),
}, table => [index("idx_qr_order_items_order").on(table.qrOrderId)]);

export const qrOrderItemOptions = mysqlTable("qr_order_item_options", {
  qrOrderItemOptionId: bigint("qr_order_item_option_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  qrOrderItemId: bigint("qr_order_item_id", { mode: "number", unsigned: true }).notNull().references(() => qrOrderItems.qrOrderItemId),
  modifierOptionId: bigint("modifier_option_id", { mode: "number", unsigned: true }).references(() => modifierOptions.modifierOptionId),
  optionName: varchar("option_name", { length: 200 }).notNull(),
  optionSnapshotJson: text("option_snapshot_json"),
  qty: int("qty").notNull().default(1),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 }).notNull().default("0.00"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
}, table => [index("idx_qr_order_item_options_item").on(table.qrOrderItemId)]);

/** A pending QR order is never an order row and cannot reach KDS until staff confirms it. */
export const qrWaitOrders = mysqlTable("qr_wait_orders", {
  waitOrderId: bigint("wait_order_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  visitorId: bigint("visitor_id", { mode: "number", unsigned: true }).notNull()
    .references(() => qrVisitSessions.visitorId),
  clientRequestId: varchar("client_request_id", { length: 36 }).notNull(),
  publicReference: varchar("public_reference", { length: 16 }).notNull(),
  accessTokenHash: varchar("access_token_hash", { length: 64 }).notNull(),
  status: mysqlEnum("status", ["PENDING", "ASSIGNED", "CONFIRMED", "CANCELLED", "EXPIRED"]).notNull().default("PENDING"),
  version: int("version", { unsigned: true }).notNull().default(1),
  estimatedTotal: decimal("estimated_total", { precision: 14, scale: 2 }).notNull().default("0.00"),
  assignedSessionId: bigint("assigned_session_id", { mode: "number", unsigned: true }).references(() => tableSessions.sessionId),
  assignedByStaffId: bigint("assigned_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  acceptedOrderId: bigint("accepted_order_id", { mode: "number", unsigned: true }).references(() => orders.orderId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  expiresAt: datetime("expires_at").notNull(),
  confirmedAt: datetime("confirmed_at"),
  cancelledAt: datetime("cancelled_at"),
}, (table) => [
  uniqueIndex("uq_qr_wait_visitor_request").on(table.visitorId, table.clientRequestId),
  uniqueIndex("uq_qr_wait_client_request").on(table.clientRequestId),
  uniqueIndex("uq_qr_wait_public_reference").on(table.publicReference),
  uniqueIndex("uq_qr_wait_access_token_hash").on(table.accessTokenHash),
  uniqueIndex("uq_qr_wait_accepted_order").on(table.acceptedOrderId),
  index("idx_qr_wait_status_created").on(table.status, table.createdAt),
  index("idx_qr_wait_visitor_created").on(table.visitorId, table.createdAt),
  index("idx_qr_wait_expires").on(table.expiresAt),
]);

export const qrWaitOrderItems = mysqlTable("qr_wait_order_items", {
  waitOrderItemId: bigint("wait_order_item_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  waitOrderId: bigint("wait_order_id", { mode: "number", unsigned: true }).notNull()
    .references(() => qrWaitOrders.waitOrderId, { onDelete: "cascade" }),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull(),
  itemName: varchar("item_name", { length: 200 }).notNull(),
  quantity: int("quantity", { unsigned: true }).notNull(),
  optionIdsJson: text("option_ids_json").notNull(),
  optionSnapshotVersion: tinyint("option_snapshot_version"),
  estimatedUnitPrice: decimal("estimated_unit_price", { precision: 14, scale: 2 }).notNull(),
  estimatedLineTotal: decimal("estimated_line_total", { precision: 14, scale: 2 }).notNull(),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("idx_qr_wait_order_item_order").on(table.waitOrderId, table.sortOrder, table.waitOrderItemId),
  index("idx_qr_wait_order_item_menu").on(table.menuId),
]);

/** Anonymous menu-interest events are separate from accepted orders and sales. */
export const qrVisitEvents = mysqlTable("qr_visit_events", {
  visitEventId: bigint("visit_event_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  visitorId: bigint("visitor_id", { mode: "number", unsigned: true }).notNull()
    .references(() => qrVisitSessions.visitorId, { onDelete: "cascade" }),
  waitOrderId: bigint("wait_order_id", { mode: "number", unsigned: true }).references(() => qrWaitOrders.waitOrderId, { onDelete: "set null" }),
  orderId: bigint("order_id", { mode: "number", unsigned: true }).references(() => orders.orderId, { onDelete: "set null" }),
  clientEventId: varchar("client_event_id", { length: 36 }).notNull(),
  source: mysqlEnum("source", ["FRONT", "WAITING", "TABLE"]).notNull(),
  eventType: mysqlEnum("event_type", ["VISIT", "MENU_VIEW", "ADD", "INCREASE", "DECREASE", "REMOVE", "CONVERT_WAIT", "CONVERT_TABLE", "ORDER_CONFIRMED", "WAIT_CANCELLED"]).notNull(),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }),
  optionIdsJson: text("option_ids_json").notNull(),
  quantityBefore: int("quantity_before", { unsigned: true }).notNull(),
  quantityDelta: int("quantity_delta").notNull(),
  quantityAfter: int("quantity_after", { unsigned: true }).notNull(),
  estimatedUnitPrice: decimal("estimated_unit_price", { precision: 14, scale: 2 }),
  estimatedLineTotal: decimal("estimated_line_total", { precision: 14, scale: 2 }),
  occurredAt: datetime("occurred_at").notNull(),
  receivedAt: datetime("received_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex("uq_qr_visit_event_visitor_client_id").on(table.visitorId, table.clientEventId),
  index("idx_qr_visit_event_visitor_time").on(table.visitorId, table.occurredAt),
  index("idx_qr_visit_event_menu_time").on(table.menuId, table.occurredAt),
  index("idx_qr_visit_event_source_time").on(table.source, table.occurredAt),
  index("idx_qr_visit_event_type_time").on(table.eventType, table.occurredAt),
  index("idx_qr_visit_event_wait_order").on(table.waitOrderId),
  index("idx_qr_visit_event_order").on(table.orderId),
]);

export const modifierGroups = mysqlTable("modifier_groups", {
  modifierGroupId: bigint("modifier_group_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  posName: varchar("pos_name", { length: 150 }).notNull(),
  managementName: varchar("management_name", { length: 150 }),
  defaultOptionId: bigint("default_option_id", { mode: "number", unsigned: true }),
  deletedAt: datetime("deleted_at"),
  minSelect: int("min_select").notNull().default(0),
  maxSelect: int("max_select").notNull().default(1),
  isRequired: tinyint("is_required").notNull().default(0),
  isActive: tinyint("is_active").notNull().default(1),
  sortOrder: int("sort_order").notNull().default(0),
});

export const modifierOptions = mysqlTable("modifier_options", {
  modifierOptionId: bigint("modifier_option_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  modifierGroupId: bigint("modifier_group_id", { mode: "number", unsigned: true }).notNull().references(() => modifierGroups.modifierGroupId, { onDelete: "cascade" }),
  posName: varchar("pos_name", { length: 150 }).notNull(),
  qrDescription: varchar("qr_description", { length: 300 }).notNull().default(""),
  kitchenDescription: varchar("kitchen_description", { length: 300 }),
  priceDelta: decimal("price_delta", { precision: 14, scale: 2 }).notNull().default("0.00"),
  linkedMenuId: bigint("linked_menu_id", { mode: "number", unsigned: true }).references(() => menus.menuId),
  sortOrder: int("sort_order").notNull().default(0),
  isActive: tinyint("is_active").notNull().default(1),
}, (table) => [index("idx_modifier_options_group").on(table.modifierGroupId, table.isActive)]);

export const menuModifierGroups = mysqlTable("menu_modifier_groups", {
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId, { onDelete: "cascade" }),
  modifierGroupId: bigint("modifier_group_id", { mode: "number", unsigned: true }).notNull().references(() => modifierGroups.modifierGroupId, { onDelete: "cascade" }),
  sortOrder: int("sort_order").notNull().default(0),
  posChoiceDefaultOptionId: bigint("pos_choice_default_option_id", { mode: "number", unsigned: true }),
}, (table) => [primaryKey({ columns: [table.menuId, table.modifierGroupId] }), index("fk_menu_modifier_groups_group").on(table.modifierGroupId)]);

export const menuComponents = mysqlTable("menu_components", {
  menuComponentId: bigint("menu_component_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  parentMenuId: bigint("parent_menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId),
  componentMenuId: bigint("component_menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId),
  qtyPerUnit: int("qty_per_unit").notNull().default(1),
  printOnKitchen: tinyint("print_on_kitchen").notNull().default(1),
  printOnReceipt: tinyint("print_on_receipt").notNull().default(0),
  sortOrder: int("sort_order").notNull().default(0),
}, (table) => [uniqueIndex("uq_menu_component").on(table.parentMenuId, table.componentMenuId)]);

export const orders = mysqlTable("orders", {
  orderId: bigint("order_id", {
    mode: "number",
    unsigned: true,
  })
    .autoincrement()
    .primaryKey(),
  sessionId: bigint("session_id", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  orderType: mysqlEnum("order_type", ["POS", "QR", "OTHER"])
    .notNull()
    .default("POS"),
  status: mysqlEnum("status", ["OPEN", "ACCEPTED", "CANCELLED", "COMPLETED"])
    .notNull()
    .default("ACCEPTED"),
  subtotalAmount: decimal("subtotal_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  discountAmount: decimal("discount_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  createdByStaffId: bigint("created_by_staff_id", {
    mode: "number",
    unsigned: true,
  }),
  acceptedByStaffId: bigint("accepted_by_staff_id", {
    mode: "number",
    unsigned: true,
  }),
  orderedAt: datetime("ordered_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  acceptedAt: datetime("accepted_at"),
  note: varchar("note", { length: 500 }),
});

// A merge keeps both table sessions and their orders intact.  The source
// session is only hidden from the physical-table view while this row is ACTIVE.
export const tableSessionMerges = mysqlTable(
  "table_session_merges",
  {
    mergeId: bigint("merge_id", { mode: "number", unsigned: true })
      .autoincrement()
      .primaryKey(),
    sourceSessionId: bigint("source_session_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => tableSessions.sessionId),
    sourceTableId: bigint("source_table_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => diningTables.tableId),
    destinationSessionId: bigint("destination_session_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => tableSessions.sessionId),
    destinationTableId: bigint("destination_table_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => diningTables.tableId),
    status: mysqlEnum("status", ["ACTIVE", "SEPARATED"]).notNull().default("ACTIVE"),
    mergedByStaffId: bigint("merged_by_staff_id", { mode: "number", unsigned: true })
      .references(() => staff.staffId),
    mergedAt: datetime("merged_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    separatedAt: datetime("separated_at"),
  },
  (table) => [
    index("idx_table_session_merges_source_active").on(table.sourceSessionId, table.status),
    index("idx_table_session_merges_destination_active").on(table.destinationSessionId, table.status),
    index("idx_table_session_merges_source_table_active").on(table.sourceTableId, table.status),
  ]
);

/** Discounts are attached to a table session without changing original order prices. */
export const tableSessionDiscounts = mysqlTable(
  "table_session_discounts",
  {
    tableSessionDiscountId: bigint("table_session_discount_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    sessionId: bigint("session_id", { mode: "number", unsigned: true }).notNull().references(() => tableSessions.sessionId),
    discountType: mysqlEnum("discount_type", ["SNS_REVIEW", "AMOUNT", "PERCENT"]).notNull(),
    label: varchar("label", { length: 100 }).notNull(),
    discountAmount: decimal("discount_amount", { precision: 14, scale: 2 }).notNull(),
    discountRate: int("discount_rate"),
    appliedByStaffId: bigint("applied_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
    createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("idx_table_session_discounts_session").on(table.sessionId, table.createdAt)]
);

export const orderItems = mysqlTable("order_items", {
  orderItemId: bigint("order_item_id", {
    mode: "number",
    unsigned: true,
  })
    .autoincrement()
    .primaryKey(),
  orderId: bigint("order_id", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  parentOrderItemId: bigint("parent_order_item_id", {
    mode: "number",
    unsigned: true,
  }),
  menuId: bigint("menu_id", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  itemName: varchar("item_name", { length: 200 }).notNull(),
  qty: int("qty").notNull(),
  actualComponentQty: int("actual_component_qty"),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  discountAmount: decimal("discount_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  prepStationId: bigint("prep_station_id", {
    mode: "number",
    unsigned: true,
  }),
  itemType: mysqlEnum("item_type", ["NORMAL", "COMPONENT", "SERVICE"])
    .notNull()
    .default("NORMAL"),
  status: mysqlEnum("status", [
    "ORDERED",
    "PREPARING",
    "READY",
    "SERVED",
    "CANCELLED",
  ])
    .notNull()
    .default("ORDERED"),
  printOnReceipt: tinyint("print_on_receipt").notNull().default(1),
  orderedAt: datetime("ordered_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  cancelledAt: datetime("cancelled_at"),
  cancelledByStaffId: bigint("cancelled_by_staff_id", {
    mode: "number",
    unsigned: true,
  }),
  note: varchar("note", { length: 500 }),
});

/** Kitchen work is attached to immutable order batches; sales and payment state stay separate. */
export const kdsCookingGroups = mysqlTable("kds_cooking_groups", {
  groupId: bigint("group_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  compatibilityKey: varchar("compatibility_key", { length: 80 }).notNull(),
  startedAtMs: bigint("started_at_ms", { mode: "number", unsigned: true }).notNull(),
}, table => [index("idx_kds_groups_compatibility_time").on(table.compatibilityKey, table.startedAtMs)]);

/** One short database row lock serializes grouping across several kitchen tablets. */
export const kdsGroupMutex = mysqlTable("kds_group_mutex", {
  mutexId: tinyint("mutex_id").primaryKey(),
});

export const kdsSyncCursor = mysqlTable("kds_sync_cursor", {
  cursorId: tinyint("cursor_id").primaryKey(),
  initialOrderId: bigint("initial_order_id", { mode: "number", unsigned: true }).notNull(),
  lastOrderId: bigint("last_order_id", { mode: "number", unsigned: true }).notNull(),
});

export const kdsTasks = mysqlTable("kds_tasks", {
  taskId: bigint("task_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  orderId: bigint("order_id", { mode: "number", unsigned: true }).notNull().references(() => orders.orderId),
  taskKey: varchar("task_key", { length: 80 }).notNull(),
  memberItems: text("member_items").notNull(),
  kind: mysqlEnum("kind", ["POT", "SOLO"]).notNull(),
  compatibilityKey: varchar("compatibility_key", { length: 80 }).notNull(),
  completionTimer: tinyint("completion_timer").notNull().default(0),
  postCookTimerMinutes: tinyint("post_cook_timer_minutes", { unsigned: true }),
  postCookTimerStartedAtMs: bigint("post_cook_timer_started_at_ms", { mode: "number", unsigned: true }),
  status: mysqlEnum("status", ["WAITING", "COOKING", "DONE"]).notNull().default("WAITING"),
  cookingGroupId: bigint("cooking_group_id", { mode: "number", unsigned: true }).references(() => kdsCookingGroups.groupId),
  cookingStartedAtMs: bigint("cooking_started_at_ms", { mode: "number", unsigned: true }),
  cookingCompletedAtMs: bigint("cooking_completed_at_ms", { mode: "number", unsigned: true }),
  previousState: text("previous_state"),
  changedAtMs: bigint("changed_at_ms", { mode: "number", unsigned: true }),
  cancelAcknowledgedAtMs: bigint("cancel_acknowledged_at_ms", { mode: "number", unsigned: true }),
}, table => [
  uniqueIndex("uq_kds_tasks_key").on(table.taskKey),
  index("idx_kds_tasks_order").on(table.orderId),
  index("idx_kds_tasks_status").on(table.status, table.taskId),
]);

/** User-controlled kitchen display order, independent of POS party groups. */
export const kdsTableOrder = mysqlTable("kds_table_order", {
  sessionId: bigint("session_id", { mode: "number", unsigned: true }).primaryKey(),
  sortOrder: int("sort_order").notNull(),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** User-controlled ordering of tables inside one POS party, separate from global KDS order. */
export const kdsPartyTableOrder = mysqlTable("kds_party_table_order", {
  partyGroupId: bigint("party_group_id", { mode: "number", unsigned: true }).notNull(),
  sessionId: bigint("session_id", { mode: "number", unsigned: true }).notNull(),
  sortOrder: int("sort_order").notNull(),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("uq_kds_party_table_order_member").on(table.partyGroupId, table.sessionId),
  index("idx_kds_party_table_order_sort").on(table.partyGroupId, table.sortOrder, table.sessionId),
]);

/** Existing checkout tables. A checkout is linked to its bill scope through checkout_items. */
export const paymentMethods = mysqlTable("payment_methods", {
  paymentMethodId: bigint("payment_method_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  methodCode: varchar("method_code", { length: 30 }).notNull(),
  methodName: varchar("method_name", { length: 100 }).notNull(),
  methodType: mysqlEnum("method_type", ["CASH", "CARD", "VOUCHER", "CREDIT", "TRANSFER", "OTHER"]).notNull(),
  isActive: tinyint("is_active").notNull().default(1),
  sortOrder: int("sort_order").notNull().default(0),
}, (table) => [uniqueIndex("uq_payment_method_code").on(table.methodCode)]);

export const paymentMethodSettings = mysqlTable("payment_method_settings", {
  paymentMethodId: bigint("payment_method_id", { mode: "number", unsigned: true }).primaryKey().references(() => paymentMethods.paymentMethodId),
  inputType: mysqlEnum("input_type", ["AMOUNT", "QUANTITY"]).notNull(),
  unitAmount: decimal("unit_amount", { precision: 14, scale: 2 }),
  balancePolicy: mysqlEnum("balance_policy", ["CASH_CHANGE", "FORFEIT"]),
  cashChangeEnabled: tinyint("cash_change_enabled"),
  cashChangeMinPercent: tinyint("cash_change_min_percent", { unsigned: true }),
  validityEnabled: tinyint("validity_enabled").notNull().default(0),
  validFrom: date("valid_from", { mode: "string" }),
  validUntil: date("valid_until", { mode: "string" }),
  accountInfoEnabled: tinyint("account_info_enabled").notNull().default(0),
  accountInfoPrintEnabled: tinyint("account_info_print_enabled").notNull().default(0),
  autoCompleteEnabled: tinyint("auto_complete_enabled").notNull().default(1),
  bankName: varchar("bank_name", { length: 100 }),
  accountNumber: varchar("account_number", { length: 100 }),
  accountHolder: varchar("account_holder", { length: 100 }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
});

export const checkouts = mysqlTable("checkouts", {
  checkoutId: bigint("checkout_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  receiptLookupCode: varchar("receipt_lookup_code", { length: 16 }),
  subtotalAmount: decimal("subtotal_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  discountAmount: decimal("discount_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  paidAmount: decimal("paid_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  status: mysqlEnum("status", ["OPEN", "PARTIALLY_PAID", "PAID", "CANCELLED", "REFUNDED"]).notNull().default("OPEN"),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  completedAt: datetime("completed_at"),
  note: varchar("note", { length: 500 }),
}, (table) => [index("idx_checkouts_status_time").on(table.status, table.createdAt), uniqueIndex("uq_checkouts_receipt_lookup_code").on(table.receiptLookupCode)]);

export const checkoutItems = mysqlTable("checkout_items", {
  checkoutItemId: bigint("checkout_item_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  checkoutId: bigint("checkout_id", { mode: "number", unsigned: true }).notNull().references(() => checkouts.checkoutId),
  orderItemId: bigint("order_item_id", { mode: "number", unsigned: true }).notNull().references(() => orderItems.orderItemId),
  qty: int("qty").notNull(),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 }).notNull().default("0.00"),
  discountAmount: decimal("discount_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
}, (table) => [index("idx_checkout_items_order_item").on(table.orderItemId), index("fk_checkout_items_checkout").on(table.checkoutId)]);

export const payments = mysqlTable("payments", {
  paymentId: bigint("payment_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  checkoutId: bigint("checkout_id", { mode: "number", unsigned: true }).notNull().references(() => checkouts.checkoutId),
  paymentMethodId: bigint("payment_method_id", { mode: "number", unsigned: true }).notNull().references(() => paymentMethods.paymentMethodId),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  appliedAmount: decimal("applied_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  customerId: bigint("customer_id", { mode: "number", unsigned: true }).references(() => customers.customerId),
  customerCouponCustomerNameSnapshot: varchar("customer_coupon_customer_name_snapshot", { length: 100 }),
  customerCouponQuantity: int("customer_coupon_quantity", { unsigned: true }),
  customerCouponUnitAmountSnapshot: decimal("customer_coupon_unit_amount_snapshot", { precision: 14, scale: 2 }),
  status: mysqlEnum("status", ["PENDING", "APPROVED", "CANCELLED", "REFUNDED", "FAILED"]).notNull().default("APPROVED"),
  approvalNo: varchar("approval_no", { length: 100 }),
  externalTransactionId: varchar("external_transaction_id", { length: 150 }),
  processedByStaffId: bigint("processed_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  paidAt: datetime("paid_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  cancelledAt: datetime("cancelled_at"),
  note: varchar("note", { length: 500 }),
}, (table) => [index("idx_payments_checkout_status").on(table.checkoutId, table.status), index("idx_payments_paid_at").on(table.paidAt), index("idx_payments_customer").on(table.customerId)]);

/** Records which physical table session received each portion of a group checkout payment. */
export const paymentSessionAllocations = mysqlTable("payment_session_allocations", {
  paymentId: bigint("payment_id", { mode: "number", unsigned: true }).notNull().references(() => payments.paymentId),
  sessionId: bigint("session_id", { mode: "number", unsigned: true }).notNull().references(() => tableSessions.sessionId),
  appliedAmount: decimal("applied_amount", { precision: 14, scale: 2 }).notNull(),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  primaryKey({ columns: [table.paymentId, table.sessionId] }),
  index("idx_payment_session_allocations_session").on(table.sessionId),
]);

/** Signed customer trade balance history. Payment entries retain their source payment link. */
export const customerPrepaidLedger = mysqlTable("customer_prepaid_ledger", {
  ledgerId: bigint("ledger_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  customerId: bigint("customer_id", { mode: "number", unsigned: true }).notNull().references(() => customers.customerId),
  paymentId: bigint("payment_id", { mode: "number", unsigned: true }).references(() => payments.paymentId),
  entryType: mysqlEnum("entry_type", ["CARD_OVERPAYMENT", "CARD_OVERPAYMENT_REVERSAL", "PAYMENT_OVERPAYMENT", "PAYMENT_OVERPAYMENT_REVERSAL", "DEPOSIT", "REFUND", "ADJUSTMENT", "CUSTOMER_PAYMENT", "CUSTOMER_PAYMENT_REVERSAL"]).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  transactionAt: datetime("transaction_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  methodCode: varchar("method_code", { length: 20 }),
  adjustmentReason: varchar("adjustment_reason", { length: 100 }),
  memo: varchar("memo", { length: 500 }),
  requestKey: varchar("request_key", { length: 36 }),
  reversesLedgerId: bigint("reverses_ledger_id", { mode: "number", unsigned: true }).references((): AnyMySqlColumn => customerPrepaidLedger.ledgerId),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("idx_customer_prepaid_ledger_customer_time").on(table.customerId, table.createdAt),
  index("idx_customer_prepaid_ledger_customer_transaction").on(table.customerId, table.transactionAt, table.ledgerId),
  uniqueIndex("uq_customer_prepaid_ledger_payment_type").on(table.paymentId, table.entryType),
  uniqueIndex("uq_customer_prepaid_ledger_reversal").on(table.reversesLedgerId),
  uniqueIndex("uq_customer_prepaid_ledger_request").on(table.requestKey),
]);

export const paymentOtherDetails = mysqlTable("payment_other_details", {
  paymentId: bigint("payment_id", { mode: "number", unsigned: true }).primaryKey().references(() => payments.paymentId),
  methodNameSnapshot: varchar("method_name_snapshot", { length: 100 }).notNull(),
  inputTypeSnapshot: mysqlEnum("input_type_snapshot", ["AMOUNT", "QUANTITY"]).notNull(),
  quantity: int("quantity", { unsigned: true }),
  unitAmountSnapshot: decimal("unit_amount_snapshot", { precision: 14, scale: 2 }),
  submittedAmount: decimal("submitted_amount", { precision: 14, scale: 2 }).notNull(),
  appliedAmount: decimal("applied_amount", { precision: 14, scale: 2 }).notNull(),
  balancePolicySnapshot: mysqlEnum("balance_policy_snapshot", ["CASH_CHANGE", "FORFEIT"]),
  cashChangeEnabledSnapshot: tinyint("cash_change_enabled_snapshot"),
  cashChangeMinPercentSnapshot: tinyint("cash_change_min_percent_snapshot", { unsigned: true }),
  cashChangeAmount: decimal("cash_change_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  forfeitedAmount: decimal("forfeited_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const auditLogs = mysqlTable("audit_logs", {
  auditLogId: bigint("audit_log_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  staffId: bigint("staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId),
  deviceId: bigint("device_id", { mode: "number", unsigned: true }),
  actionType: varchar("action_type", { length: 50 }).notNull(),
  entityType: varchar("entity_type", { length: 50 }).notNull(),
  entityId: bigint("entity_id", { mode: "number", unsigned: true }),
  description: varchar("description", { length: 1000 }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const cashOpeningFunds = mysqlTable("cash_opening_funds", {
  cashOpeningFundId: bigint("cash_opening_fund_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  businessDate: date("business_date", { mode: "string" }).notNull(),
  otherAmount: bigint("other_amount", { mode: "number", unsigned: true }).notNull().default(0),
  count50000: int("count_50000", { unsigned: true }).notNull().default(0),
  count10000: int("count_10000", { unsigned: true }).notNull().default(0),
  count5000: int("count_5000", { unsigned: true }).notNull().default(0),
  count1000: int("count_1000", { unsigned: true }).notNull().default(0),
  count500: int("count_500", { unsigned: true }).notNull().default(0),
  count100: int("count_100", { unsigned: true }).notNull().default(0),
  totalAmount: bigint("total_amount", { mode: "number", unsigned: true }).notNull().default(0),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [uniqueIndex("uq_cash_opening_funds_business_date").on(table.businessDate)]);

export const orderItemCancellations = mysqlTable("order_item_cancellations", {
  cancellationId: bigint("cancellation_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  orderItemId: bigint("order_item_id", { mode: "number", unsigned: true }).notNull().references(() => orderItems.orderItemId),
  cancelledQty: int("cancelled_qty").notNull(),
  cancelledAmount: decimal("cancelled_amount", { precision: 14, scale: 2 }).notNull(),
  cancellationReason: varchar("cancellation_reason", { length: 500 }).notNull(),
  cancelledByStaffId: bigint("cancelled_by_staff_id", { mode: "number", unsigned: true }).notNull().references(() => staff.staffId),
  cancelledAt: datetime("cancelled_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("idx_order_item_cancellations_item").on(table.orderItemId, table.cancelledAt), index("idx_order_item_cancellations_staff").on(table.cancelledByStaffId)]);

export const orderItemOptions = mysqlTable("order_item_options", {
  orderItemOptionId: bigint("order_item_option_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  orderItemId: bigint("order_item_id", { mode: "number", unsigned: true }).notNull().references(() => orderItems.orderItemId),
  modifierOptionId: bigint("modifier_option_id", { mode: "number", unsigned: true }).references(() => modifierOptions.modifierOptionId),
  optionName: varchar("option_name", { length: 200 }).notNull(),
  optionSnapshotJson: text("option_snapshot_json"),
  qty: int("qty").notNull().default(1),
  unitPrice: decimal("unit_price", { precision: 14, scale: 2 }).notNull().default("0.00"),
  totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull().default("0.00"),
}, (table) => [index("fk_order_item_options_item").on(table.orderItemId), index("fk_order_item_options_option").on(table.modifierOptionId)]);

export const qrNotices = mysqlTable("qr_notices", {
  noticeId: bigint("notice_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  translationsJson: longtext("translations_json").notNull(),
  isActive: tinyint("is_active").notNull().default(1),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }),
}, (table) => [index("idx_qr_notices_active_order").on(table.isActive, table.sortOrder, table.noticeId)]);

/** Ordered, screen-scoped QR text and webtoon links. Legacy qr_notices remain independent. */
export const qrContentItems = mysqlTable("qr_content_items", {
  contentItemId: bigint("content_item_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  screenCode: mysqlEnum("screen_code", ["order_history", "order"]).notNull(),
  positionCode: mysqlEnum("position_code", ["top", "bottom"]).notNull(),
  contentType: mysqlEnum("content_type", ["text", "webtoon", "notice"]).notNull(),
  translationsJson: longtext("translations_json"),
  webtoonId: bigint("webtoon_id", { mode: "number", unsigned: true }).references(() => webtoons.webtoonId, { onDelete: "cascade" }),
  noticeId: bigint("notice_id", { mode: "number", unsigned: true }).references(() => qrNotices.noticeId, { onDelete: "restrict" }),
  isActive: tinyint("is_active").notNull().default(0),
  sortOrder: int("sort_order", { unsigned: true }).notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(1),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("idx_qr_content_items_area_order").on(table.screenCode, table.positionCode, table.sortOrder, table.contentItemId),
  index("idx_qr_content_items_webtoon").on(table.webtoonId),
  index("idx_qr_content_items_notice").on(table.noticeId),
  check("ck_qr_content_items_active", sql`${table.isActive} IN (0, 1)`),
  check("ck_qr_content_items_translations_json", sql`${table.translationsJson} IS NULL OR JSON_VALID(${table.translationsJson})`),
  check("ck_qr_content_items_target", sql`(${table.contentType} = 'text' AND ${table.translationsJson} IS NOT NULL AND ${table.webtoonId} IS NULL AND ${table.noticeId} IS NULL) OR (${table.contentType} = 'webtoon' AND ${table.translationsJson} IS NULL AND ${table.webtoonId} IS NOT NULL AND ${table.noticeId} IS NULL) OR (${table.contentType} = 'notice' AND ${table.translationsJson} IS NULL AND ${table.webtoonId} IS NULL AND ${table.noticeId} IS NOT NULL AND NOT (${table.screenCode} = 'order' AND ${table.positionCode} = 'bottom'))`),
]);

/** Per-menu QR copy is stored independently by language. */
export const qrMenuDescriptions = mysqlTable("qr_menu_descriptions", {
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId, { onDelete: "cascade" }),
  localeCode: varchar("locale_code", { length: 5 }).notNull().default("ko"),
  shortDescription: varchar("short_description", { length: 1000 }).notNull().default(""),
  detailDescription: text("detail_description").notNull(),
  originDescription: text("origin_description"),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [primaryKey({ columns: [table.menuId, table.localeCode] })]);

/** Stable origin item rows can hold independent translations per supported locale. */
export const qrMenuOriginItems = mysqlTable("qr_menu_origin_items", {
  originId: bigint("origin_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().references(() => menus.menuId, { onDelete: "cascade" }),
  sortOrder: int("sort_order").notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("idx_qr_menu_origin_items_menu_order").on(table.menuId, table.sortOrder, table.originId)]);

export const qrMenuOriginTranslations = mysqlTable("qr_menu_origin_translations", {
  originId: bigint("origin_id", { mode: "number", unsigned: true }).notNull().references(() => qrMenuOriginItems.originId, { onDelete: "cascade" }),
  localeCode: varchar("locale_code", { length: 5 }).notNull().default("ko"),
  ingredientName: varchar("ingredient_name", { length: 120 }).notNull(),
  originText: varchar("origin_text", { length: 200 }).notNull(),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [primaryKey({ columns: [table.originId, table.localeCode] })]);

/** Internal Korean source for future localization; never included in the public QR catalog. */
export const menuLocalizationSources = mysqlTable("menu_localization_sources", {
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).notNull().primaryKey().references(() => menus.menuId, { onDelete: "cascade" }),
  foreignKoreanDescription: text("foreign_korean_description"),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** New localized fields and source snapshots. Existing translation tables remain untouched. */
export const menuLocalizationEntries = mysqlTable("menu_localization_entries", {
  entryId: bigint("entry_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  menuId: bigint("menu_id", { mode: "number", unsigned: true }).references(() => menus.menuId, { onDelete: "cascade" }),
  categoryId: bigint("category_id", { mode: "number", unsigned: true }).references(() => menuCategories.categoryId, { onDelete: "cascade" }),
  modifierGroupId: bigint("modifier_group_id", { mode: "number", unsigned: true }).references(() => modifierGroups.modifierGroupId, { onDelete: "cascade" }),
  modifierOptionId: bigint("modifier_option_id", { mode: "number", unsigned: true }).references(() => modifierOptions.modifierOptionId, { onDelete: "cascade" }),
  originId: bigint("origin_id", { mode: "number", unsigned: true }).references(() => qrMenuOriginItems.originId, { onDelete: "cascade" }),
  fieldCode: varchar("field_code", { length: 32 }).notNull(),
  localeCode: varchar("locale_code", { length: 5 }).notNull(),
  translatedText: text("translated_text").notNull(),
  sourceHash: char("source_hash", { length: 64 }),
  sourceKind: varchar("source_kind", { length: 16 }),
  manuallyEdited: tinyint("manually_edited").notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("uq_mle_menu").on(table.menuId, table.fieldCode, table.localeCode),
  uniqueIndex("uq_mle_category").on(table.categoryId, table.fieldCode, table.localeCode),
  uniqueIndex("uq_mle_group").on(table.modifierGroupId, table.fieldCode, table.localeCode),
  uniqueIndex("uq_mle_option").on(table.modifierOptionId, table.fieldCode, table.localeCode),
  uniqueIndex("uq_mle_origin").on(table.originId, table.fieldCode, table.localeCode),
  check("ck_mle_owner", sql`(${table.menuId} IS NOT NULL) + (${table.categoryId} IS NOT NULL) + (${table.modifierGroupId} IS NOT NULL) + (${table.modifierOptionId} IS NOT NULL) + (${table.originId} IS NOT NULL) = 1`),
  check("ck_mle_locale", sql`${table.localeCode} IN ('en', 'ja', 'zh-CN', 'zh-TW')`),
  check("ck_mle_manual", sql`${table.manuallyEdited} IN (0, 1)`),
]);

export const webtoonDisplaySettings = mysqlTable("webtoon_display_settings", {
  settingId: tinyint("setting_id", { unsigned: true }).notNull().primaryKey(),
  listTitleKo: varchar("list_title_ko", { length: 120 }).notNull(),
  translationsJson: longtext("translations_json").notNull().default("{}"),
  columns: tinyint("columns", { unsigned: true }).notNull().default(1),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  check("ck_webtoon_display_setting_id", sql`${table.settingId} = 1`),
  check("ck_webtoon_display_columns", sql`${table.columns} IN (1, 2)`),
  check("ck_webtoon_display_translations_json", sql`JSON_VALID(${table.translationsJson})`),
]);

export const webtoons = mysqlTable("webtoons", {
  webtoonId: bigint("webtoon_id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  slug: varchar("slug", { length: 80 }).notNull(),
  titleKo: varchar("title_ko", { length: 160 }).notNull(),
  thumbnailAssetId: char("thumbnail_asset_id", { length: 36 }),
  contentJson: longtext("content_json").notNull().default("[]"),
  sceneGapPx: int("scene_gap_px", { unsigned: true }).notNull().default(0),
  translationsJson: longtext("translations_json").notNull().default("{}"),
  qrEnabled: tinyint("qr_enabled").notNull().default(0),
  publicEnabled: tinyint("public_enabled").notNull().default(0),
  sortOrder: int("sort_order", { unsigned: true }).notNull().default(0),
  revision: bigint("revision", { mode: "number", unsigned: true }).notNull().default(0),
  updatedByStaffId: bigint("updated_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("uq_webtoons_slug").on(table.slug),
  index("idx_webtoons_qr_order").on(table.qrEnabled, table.sortOrder, table.webtoonId),
  index("idx_webtoons_public_order").on(table.publicEnabled, table.sortOrder, table.webtoonId),
  check("ck_webtoons_visibility", sql`${table.qrEnabled} IN (0, 1) AND ${table.publicEnabled} IN (0, 1)`),
  check("ck_webtoons_content_json", sql`JSON_VALID(${table.contentJson})`),
  check("ck_webtoons_translations_json", sql`JSON_VALID(${table.translationsJson})`),
]);

export const webtoonAssets = mysqlTable("webtoon_assets", {
  assetId: char("asset_id", { length: 36 }).notNull().primaryKey(),
  webtoonId: bigint("webtoon_id", { mode: "number", unsigned: true }).notNull().references(() => webtoons.webtoonId, { onDelete: "cascade" }),
  width: int("width", { unsigned: true }).notNull(),
  height: int("height", { unsigned: true }).notNull(),
  byteSize: int("byte_size", { unsigned: true }).notNull(),
  createdByStaffId: bigint("created_by_staff_id", { mode: "number", unsigned: true }).references(() => staff.staffId, { onDelete: "set null" }),
  createdAt: datetime("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("idx_webtoon_assets_webtoon").on(table.webtoonId, table.createdAt),
  check("ck_webtoon_assets_dimensions", sql`${table.width} > 0 AND ${table.height} > 0 AND ${table.byteSize} > 0`),
]);
