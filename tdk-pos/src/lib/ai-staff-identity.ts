import "server-only";
import { getCurrentStaff } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import type { db } from "@/db";

/** Authentication only; callers must separately enforce purpose and AI permissions. */
export async function resolveAiStaffIdentity(program: "POS" | "HOS", tx?: Pick<typeof db, "select">) {
  const member = program === "POS" ? await getCurrentStaff(tx) : program === "HOS" ? await getCurrentHosStaff(tx) : null;
  if (!member || !Number.isSafeInteger(member.staffId) || member.staffId < 1) return null;
  return { type: "STAFF" as const, subjectId: member.staffId, program };
}
