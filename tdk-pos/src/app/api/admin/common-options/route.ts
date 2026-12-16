import { db } from "@/db";
import { getMenuManager } from "@/lib/management-auth";
import { canManageMenu } from "@/lib/permissions";
import { requireAdminAccessForAdminSession } from "@/lib/admin-auth";
import { isSameOriginRequest } from "@/lib/kds-device";
import { deleteCommonOption, listCommonOptions, parseCommonOptionInput, saveCommonOption } from "@/lib/common-option-management";

export const dynamic = "force-dynamic";

async function permitted() {
  const actor = await getMenuManager();
  return actor && canManageMenu(actor.role);
}
export async function GET() {
  if (!await permitted()) return Response.json({ success: false }, { status: 403 });
  try { return Response.json({ success: true, options: await listCommonOptions() }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ success: false, message: "옵션 목록을 불러오지 못했습니다." }, { status: 500 }); }
}
export async function POST(request: Request) {
  const denied = await requireAdminAccessForAdminSession(); if (denied) return denied;
  if (!await permitted() || !isSameOriginRequest(request)) return Response.json({ success: false }, { status: 403 });
  const input = parseCommonOptionInput(await request.json().catch(() => null));
  if (!input) return Response.json({ success: false, message: "옵션 설정을 확인해 주세요." }, { status: 400 });
  try {
    const id = await db.transaction(tx => saveCommonOption(tx, input));
    return Response.json({ success: true, id });
  } catch (error) {
    return Response.json({ success: false, message: error instanceof Error ? error.message : "옵션을 저장하지 못했습니다." }, { status: 409 });
  }
}

export async function DELETE(request: Request) {
  const denied = await requireAdminAccessForAdminSession(); if (denied) return denied;
  if (!await permitted() || !isSameOriginRequest(request)) return Response.json({ success: false }, { status: 403 });
  const input = await request.json().catch(() => null) as { id?: unknown } | null;
  if (!Number.isSafeInteger(input?.id) || Number(input?.id) <= 0) return Response.json({ success: false, message: "옵션을 확인해 주세요." }, { status: 400 });
  try { await db.transaction(tx => deleteCommonOption(tx, Number(input!.id))); return Response.json({ success: true }); }
  catch (error) { return Response.json({ success: false, message: error instanceof Error ? error.message : "옵션을 삭제하지 못했습니다." }, { status: 409 }); }
}
