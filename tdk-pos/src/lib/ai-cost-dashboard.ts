import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiBudgetPeriods, aiCostReservations, aiDispatchRequests, auditLogs } from "@/db/schema";
import { currentAiBudgetPeriod } from "@/lib/ai-budget-clock";
import { validateBudgetChange } from "@/lib/ai-budget-edit-model";

/** A period is the reservation's Seoul month; totals already include both areas. */
export async function getAiCostDashboard() {
  const period = currentAiBudgetPeriod();
  return db.transaction(async tx => {
    const budgets = await tx.select({ area: aiBudgetPeriods.area, budget: aiBudgetPeriods.budgetNanoUsd,
      spent: aiBudgetPeriods.spentNanoUsd, reserved: aiBudgetPeriods.reservedNanoUsd, revision: aiBudgetPeriods.revision }).from(aiBudgetPeriods).where(eq(aiBudgetPeriods.periodKey, period));
    const calls = await tx.select({ area: aiCostReservations.area, count: sql<number>`count(*)` }).from(aiCostReservations)
      .innerJoin(aiDispatchRequests, eq(aiDispatchRequests.requestId, aiCostReservations.requestId))
      .where(and(eq(aiCostReservations.periodKey, period), sql`${aiDispatchRequests.state} IN ('DISPATCHING','RESPONSE_RECEIVED','SETTLED','UNKNOWN')`))
      .groupBy(aiCostReservations.area);
    return { period, areas: ["GLOBAL", "ADMIN", "CUSTOMER"].map(area => {
      const row = budgets.find(item => item.area === area);
      return { area, budget: row?.budget ?? null, spent: row?.spent ?? null, reserved: row?.reserved ?? null, revision: row?.revision ?? null,
        calls: area === "GLOBAL" ? null : Number(calls.find(item => item.area === area)?.count ?? 0) };
    }), openAi: { status: "NOT_QUERIED" as const, amount: null, checkedAt: null }, exchangeRate: null };
  });
}

export async function saveAiMonthlyBudgets(period: string, changes: Array<{ area: "GLOBAL" | "ADMIN" | "CUSTOMER"; budget: string | null; revision: number | null }>, actor: number) {
  if (period !== currentAiBudgetPeriod() || changes.length !== 3 || new Set(changes.map(x => x.area)).size !== 3 || changes.some(x => !["GLOBAL", "ADMIN", "CUSTOMER"].includes(x.area) || !(x.budget === null || typeof x.budget === "string" && /^(0|[1-9]\d{0,29})$/.test(x.budget)) || !(x.revision === null || Number.isSafeInteger(x.revision) && x.revision >= 0))) throw new Error("INVALID_BUDGET");
  return db.transaction(async tx => {
    for (const area of ["GLOBAL", "ADMIN", "CUSTOMER"] as const) {
      const change = changes.find(x => x.area === area)!;
      const [row] = await tx.select().from(aiBudgetPeriods).where(and(eq(aiBudgetPeriods.periodKey, period), eq(aiBudgetPeriods.area, area))).for("update");
      if ((row?.revision ?? null) !== change.revision) throw new Error("BUDGET_CONFLICT");
      validateBudgetChange(change.budget, row?.spentNanoUsd ?? "0", row?.reservedNanoUsd ?? "0");
      if (row && !Number.isSafeInteger(row.revision + 1)) throw new Error("BUDGET_CONFLICT");
      if (!row) {
        if (change.budget !== null) await tx.insert(aiBudgetPeriods).values({ periodKey: period, area, budgetNanoUsd: change.budget, updatedByStaffId: actor });
      } else if (row.budgetNanoUsd !== change.budget) {
        await tx.update(aiBudgetPeriods).set({ budgetNanoUsd: change.budget, revision: row.revision + 1, updatedByStaffId: actor, updatedAt: new Date() }).where(and(eq(aiBudgetPeriods.periodKey, period), eq(aiBudgetPeriods.area, area)));
      }
    }
    await tx.insert(auditLogs).values({ staffId: actor, actionType: "AI_BUDGET_UPDATE", entityType: "AI_SETTINGS", description: `period=${period}` });
  });
}
