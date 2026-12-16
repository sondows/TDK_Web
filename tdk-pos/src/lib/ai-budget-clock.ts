import "server-only";
import { seoulBudgetPeriod } from "@/lib/ai-cost-reservation-model";
export function currentAiBudgetPeriod() { return seoulBudgetPeriod(new Date()).periodKey; }
