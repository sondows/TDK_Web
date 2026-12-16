import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { webtoons } from "@/db/schema";
import { requireWebtoonManager } from "@/lib/webtoon-admin-auth";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function PATCH(request: Request, context: { params: Promise<{ webtoonId: string }> }) {
  const auth = await requireWebtoonManager(); if ("error" in auth) return auth.error;
  const idText = (await context.params).webtoonId; const id = /^[1-9]\d{0,14}$/.test(idText) ? Number(idText) : 0;
  const body = await request.json().catch(() => null) as { field?: unknown; enabled?: unknown; revision?: unknown } | null;
  if (!id || !body || !["qrEnabled", "publicEnabled"].includes(String(body.field)) || typeof body.enabled !== "boolean" || !Number.isSafeInteger(body.revision)) return Response.json({ success: false }, { status: 400, headers });
  const fieldName = body.field === "qrEnabled" ? "qrEnabled" : "publicEnabled";
  const [result] = await db.update(webtoons).set({ [fieldName]: body.enabled ? 1 : 0, revision: Number(body.revision) + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date() })
    .where(and(eq(webtoons.webtoonId, id), eq(webtoons.revision, Number(body.revision))));
  if (!result.affectedRows) return Response.json({ success: false, message: "This webtoon changed. Reload and try again." }, { status: 409, headers });
  return Response.json({ success: true, revision: Number(body.revision) + 1 }, { headers });
}
