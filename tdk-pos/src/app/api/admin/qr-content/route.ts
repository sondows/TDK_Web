import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { qrContentItems, qrNotices } from "@/db/schema";
import { requireQrNoticeManager } from "@/lib/qr-notice-admin-auth";
import { getQrContentItem, listQrContentItems, qrWebtoonExists } from "@/lib/qr-content";
import { logQrContentError } from "@/lib/qr-content-errors";
import {
  isQrContentId, isQrContentType, normalizeQrContentTranslations,
  parseQrContentArea, QR_CONTENT_LOCALES,
} from "@/lib/qr-content-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function validId(value: unknown): number | null {
  if (!isQrContentId(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const area = parseQrContentArea(url.searchParams.get("screen"), url.searchParams.get("position"));
  if (!area) return Response.json({ success: false, message: "화면 및 표시 위치를 확인해 주세요." }, { status: 400, headers });
  try {
    const items = await listQrContentItems(area.screen, area.position);
    return Response.json({ success: true, area, items, locales: QR_CONTENT_LOCALES }, { headers });
  } catch (error) {
    logQrContentError("list", error);
    return Response.json({ success: false, message: "안내 콘텐츠를 불러오지 못했습니다." }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  try {
    const body = await request.json() as Record<string, unknown>;
    const area = parseQrContentArea(body.screen, body.position);
    const contentType = body.type;
    if (!area || !isQrContentType(contentType)) return Response.json({ success: false, message: "화면, 위치 또는 안내 유형이 올바르지 않습니다." }, { status: 400, headers });

    let translations = null;
    let webtoonId: number | null = null;
    let noticeId: number | null = null;
    if (contentType === "text") {
      translations = normalizeQrContentTranslations(body.translations);
      if (!translations) return Response.json({ success: false, message: "한국어 안내문과 언어별 문구를 확인해 주세요." }, { status: 400, headers });
      if (body.webtoonId !== undefined && body.webtoonId !== null) return Response.json({ success: false, message: "직접 작성 안내에는 웹툰을 연결할 수 없습니다." }, { status: 400, headers });
    } else if (contentType === "webtoon") {
      webtoonId = validId(body.webtoonId);
      if (webtoonId === null || !await qrWebtoonExists(webtoonId)) return Response.json({ success: false, message: "연결할 웹툰을 찾을 수 없습니다." }, { status: 400, headers });
      if (body.translations !== undefined && body.translations !== null) return Response.json({ success: false, message: "웹툰 연결에는 안내문 번역을 저장할 수 없습니다." }, { status: 400, headers });
    } else {
      noticeId = validId(body.noticeId);
      if (!noticeId || area.screen === "order" && area.position === "bottom" || body.translations != null || body.webtoonId != null) return Response.json({ success: false, message: "안내문 연결 정보를 확인해 주세요." }, { status: 400, headers });
      const [notice] = await db.select({ id: qrNotices.noticeId }).from(qrNotices).where(eq(qrNotices.noticeId, noticeId)).limit(1);
      if (!notice) return Response.json({ success: false, message: "연결할 안내문을 찾을 수 없습니다." }, { status: 400, headers });
    }
    if (contentType !== "notice" && body.noticeId != null) return Response.json({ success: false, message: "안내문 연결 정보를 확인해 주세요." }, { status: 400, headers });

    const insertedId = await db.transaction(async tx => {
      const existing = await tx.select({ sortOrder: qrContentItems.sortOrder }).from(qrContentItems)
        .where(and(eq(qrContentItems.screenCode, area.screen), eq(qrContentItems.positionCode, area.position)))
        .orderBy(asc(qrContentItems.sortOrder), asc(qrContentItems.contentItemId)).for("update");
      const sortOrder = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
      const [result] = await tx.insert(qrContentItems).values({
        screenCode: area.screen, positionCode: area.position, contentType,
        translationsJson: translations ? JSON.stringify(translations) : null,
        webtoonId, noticeId, isActive: 0, sortOrder, revision: 1,
        createdByStaffId: auth.staff.staffId, updatedByStaffId: auth.staff.staffId,
      });
      return Number(result.insertId);
    });
    const item = await getQrContentItem(insertedId);
    return Response.json({ success: true, item }, { status: 201, headers });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : null;
    if ([error, cause].some(value => value && typeof value === "object" && "code" in value && value.code === "ER_NO_REFERENCED_ROW_2")) return Response.json({ success: false, message: "연결할 안내문을 찾을 수 없습니다." }, { status: 400, headers });
    logQrContentError("create", error);
    return Response.json({ success: false, message: "안내 콘텐츠를 저장하지 못했습니다." }, { status: 500, headers });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  try {
    const body = await request.json() as { screen?: unknown; position?: unknown; items?: unknown };
    const area = parseQrContentArea(body.screen, body.position);
    if (!area || !Array.isArray(body.items) || body.items.some(value => !value || typeof value !== "object")) {
      return Response.json({ success: false, message: "안내 콘텐츠 순서 정보가 올바르지 않습니다." }, { status: 400, headers });
    }
    const submitted = body.items as Array<{ id?: unknown; revision?: unknown }>;
    const ids = submitted.map(item => validId(item.id));
    if (ids.some(id => id === null) || new Set(ids).size !== ids.length
      || submitted.some(item => !Number.isSafeInteger(item.revision) || Number(item.revision) < 1)) {
      return Response.json({ success: false, message: "안내 콘텐츠 순서 정보가 올바르지 않습니다." }, { status: 400, headers });
    }
    await db.transaction(async tx => {
      const rows = await tx.select().from(qrContentItems)
        .where(and(eq(qrContentItems.screenCode, area.screen), eq(qrContentItems.positionCode, area.position)))
        .orderBy(asc(qrContentItems.sortOrder), asc(qrContentItems.contentItemId)).for("update");
      if (rows.length !== submitted.length || rows.some(row => {
        const index = ids.indexOf(row.contentItemId);
        return index < 0 || Number(submitted[index].revision) !== Number(row.revision);
      })) throw new Error("STALE_QR_CONTENT_ORDER");
      for (const [sortOrder, rawId] of ids.entries()) {
        const id = rawId!;
        const row = rows.find(candidate => candidate.contentItemId === id)!;
        await tx.update(qrContentItems).set({ sortOrder, revision: Number(row.revision) + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date() })
          .where(eq(qrContentItems.contentItemId, id));
      }
    });
    return Response.json({ success: true, items: await listQrContentItems(area.screen, area.position) }, { headers });
  } catch (error) {
    const conflict = error instanceof Error && error.message === "STALE_QR_CONTENT_ORDER";
    if (!conflict) logQrContentError("reorder", error);
    return Response.json({ success: false, message: conflict ? "안내 콘텐츠가 변경되었습니다. 목록을 새로고침해 주세요." : "안내 콘텐츠 순서를 저장하지 못했습니다." }, { status: conflict ? 409 : 500, headers });
  }
}
