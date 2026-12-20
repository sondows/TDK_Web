import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { qrContentItems, qrNotices } from "@/db/schema";
import { requireQrNoticeManager } from "@/lib/qr-notice-admin-auth";
import { getQrContentItem, qrWebtoonExists } from "@/lib/qr-content";
import { logQrContentError } from "@/lib/qr-content-errors";
import {
  isQrContentId, isQrContentType, mergeQrContentTranslations,
  normalizeQrContentTranslations,
} from "@/lib/qr-content-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ itemId: string }> };

function parsePositiveId(value: string): number | null {
  if (!isQrContentId(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export async function PATCH(request: Request, context: Context) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  const { itemId } = await context.params;
  const id = parsePositiveId(itemId);
  if (id === null) return Response.json({ success: false, message: "안내 콘텐츠를 찾을 수 없습니다." }, { status: 404, headers });
  try {
    const body = await request.json() as Record<string, unknown>;
    if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) return Response.json({ success: false, message: "수정 버전 정보가 올바르지 않습니다." }, { status: 400, headers });
    const saved = await db.transaction(async tx => {
      const [row] = await tx.select().from(qrContentItems).where(eq(qrContentItems.contentItemId, id)).limit(1).for("update");
      if (!row) throw new Error("QR_CONTENT_NOT_FOUND");
      if (Number(row.revision) !== Number(body.revision)) throw new Error("STALE_QR_CONTENT");

      const currentType = row.contentType;
      const nextType = body.type === undefined ? currentType : body.type;
      if (!isQrContentType(nextType)) throw new Error("INVALID_QR_CONTENT_TYPE");
      const nextTranslationsPatch = body.translations;
      const hasTranslations = Object.hasOwn(body, "translations");
      const nextWebtoonProvided = Object.hasOwn(body, "webtoonId");
      let translationsJson: string | null = row.translationsJson;
      let webtoonId = row.webtoonId;
      let noticeId = row.noticeId;

      if (nextType === "text") {
        if (body.noticeId != null) throw new Error("INVALID_QR_CONTENT_TARGET");
        noticeId = null;
        if (nextWebtoonProvided && body.webtoonId !== null) throw new Error("INVALID_QR_CONTENT_TARGET");
        webtoonId = null;
        const currentTranslations = row.contentType === "text" ? normalizeQrContentTranslations(row.translationsJson ? JSON.parse(row.translationsJson) as unknown : null) : null;
        const translations = hasTranslations
          ? currentTranslations ? mergeQrContentTranslations(currentTranslations, nextTranslationsPatch) : normalizeQrContentTranslations(nextTranslationsPatch)
          : currentTranslations;
        if (!translations) throw new Error("INVALID_QR_CONTENT_TRANSLATIONS");
        translationsJson = JSON.stringify(translations);
      } else if (nextType === "webtoon") {
        if (body.noticeId != null) throw new Error("INVALID_QR_CONTENT_TARGET");
        noticeId = null;
        if (hasTranslations && nextTranslationsPatch !== null) throw new Error("INVALID_QR_CONTENT_TARGET");
        const rawWebtoonId = nextWebtoonProvided ? body.webtoonId : row.webtoonId === null ? null : String(row.webtoonId);
        if (!isQrContentId(rawWebtoonId)) throw new Error("INVALID_QR_CONTENT_TARGET");
        webtoonId = Number(rawWebtoonId);
        if (!Number.isSafeInteger(webtoonId) || !await qrWebtoonExists(webtoonId)) throw new Error("INVALID_QR_CONTENT_TARGET");
        translationsJson = null;
      } else {
        if (row.screenCode === "order" && row.positionCode === "bottom" || body.translations != null || body.webtoonId != null) throw new Error("INVALID_QR_CONTENT_TARGET");
        const raw = Object.hasOwn(body, "noticeId") ? body.noticeId : row.noticeId === null ? null : String(row.noticeId);
        if (!isQrContentId(raw) || !Number.isSafeInteger(Number(raw))) throw new Error("INVALID_QR_CONTENT_TARGET");
        noticeId = Number(raw);
        const [notice] = await tx.select({ id: qrNotices.noticeId }).from(qrNotices).where(eq(qrNotices.noticeId, noticeId)).limit(1);
        if (!notice) throw new Error("INVALID_QR_CONTENT_TARGET");
        translationsJson = null; webtoonId = null;
      }

      if (body.isActive !== undefined && typeof body.isActive !== "boolean") throw new Error("INVALID_QR_CONTENT_ACTIVE");
      await tx.update(qrContentItems).set({
        contentType: nextType, translationsJson, webtoonId, noticeId,
        ...(body.isActive === undefined ? {} : { isActive: body.isActive ? 1 : 0 }),
        revision: Number(row.revision) + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date(),
      }).where(and(eq(qrContentItems.contentItemId, id), eq(qrContentItems.revision, row.revision)));
      return true;
    });
    const item = saved ? await getQrContentItem(id) : null;
    return item ? Response.json({ success: true, item }, { headers }) : Response.json({ success: false, message: "안내 콘텐츠를 찾을 수 없습니다." }, { status: 404, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const cause = error instanceof Error ? error.cause : null;
    const missingTarget = [error, cause].some(value => value && typeof value === "object" && "code" in value && value.code === "ER_NO_REFERENCED_ROW_2");
    const status = message === "QR_CONTENT_NOT_FOUND" ? 404
      : message === "STALE_QR_CONTENT" ? 409
      : message.startsWith("INVALID_QR_CONTENT") || missingTarget ? 400 : 500;
    const userMessage = status === 404 ? "안내 콘텐츠를 찾을 수 없습니다."
      : status === 409 ? "안내 콘텐츠가 다른 곳에서 수정되었습니다. 다시 불러와 주세요."
      : status === 400 ? "안내 콘텐츠 입력값을 확인해 주세요."
      : "안내 콘텐츠를 저장하지 못했습니다.";
    if (status === 500) logQrContentError("update", error);
    return Response.json({ success: false, message: userMessage }, { status, headers });
  }
}

export async function DELETE(request: Request, context: Context) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  const { itemId } = await context.params;
  const id = parsePositiveId(itemId);
  const revisionParam = new URL(request.url).searchParams.get("revision");
  const revision = revisionParam && /^[1-9]\d{0,14}$/.test(revisionParam) ? Number(revisionParam) : null;
  if (id === null) return Response.json({ success: false, message: "안내 콘텐츠를 찾을 수 없습니다." }, { status: 404, headers });
  if (revision === null || !Number.isSafeInteger(revision)) return Response.json({ success: false, message: "수정 버전 정보가 올바르지 않습니다." }, { status: 400, headers });
  try {
    await db.transaction(async tx => {
      const [row] = await tx.select().from(qrContentItems).where(eq(qrContentItems.contentItemId, id)).limit(1).for("update");
      if (!row) throw new Error("QR_CONTENT_NOT_FOUND");
      if (Number(row.revision) !== revision) throw new Error("STALE_QR_CONTENT");
      await tx.delete(qrContentItems).where(and(eq(qrContentItems.contentItemId, id), eq(qrContentItems.revision, row.revision)));
    });
    return Response.json({ success: true }, { headers });
  } catch (error) {
    const conflict = error instanceof Error && error.message === "STALE_QR_CONTENT";
    const notFound = error instanceof Error && error.message === "QR_CONTENT_NOT_FOUND";
    if (!conflict && !notFound) logQrContentError("delete", error);
    const message = conflict ? "안내 콘텐츠가 다른 곳에서 수정되었습니다. 다시 불러와 주세요."
      : notFound ? "안내 콘텐츠를 찾을 수 없습니다." : "안내 콘텐츠를 삭제하지 못했습니다.";
    return Response.json({ success: false, message }, { status: conflict ? 409 : notFound ? 404 : 500, headers });
  }
}
