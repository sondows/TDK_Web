import "server-only";

import { getCurrentHosStaff } from "@/lib/hos-auth";

/** Authentication only. The caller must separately validate the visit, payment and cancellation scope. */
export async function getHosFullCancellationActor(): Promise<{ staffId: number; source: "HOS" } | null> {
  const member = await getCurrentHosStaff();
  if (!member || !Number.isSafeInteger(member.staffId) || member.staffId <= 0) return null;
  return { staffId: member.staffId, source: "HOS" };
}
