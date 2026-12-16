import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { webtoonAssets, webtoons } from "@/db/schema";
import { requireWebtoonManager } from "@/lib/webtoon-admin-auth";
import { saveWebtoonImage, removeWebtoonImage, WEBTOON_IMAGE_MAX_BYTES } from "@/lib/webtoon-image-storage";
import { getAdminWebtoon } from "@/lib/webtoons";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ webtoonId: string }> };
const idFrom = (value: string) => /^[1-9]\d{0,14}$/.test(value) ? Number(value) : 0;

export async function POST(request: Request, context: Context) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  const id = idFrom((await context.params).webtoonId);
  if (!id) return Response.json({ success: false }, { status: 404, headers });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size < 1 || file.size > WEBTOON_IMAGE_MAX_BYTES) {
    return Response.json({ success: false, message: "Choose a JPG, PNG, or WebP image up to 10 MB." }, { status: 400, headers });
  }
  const assetId = randomUUID();
  let saved = false;
  try {
    const image = await saveWebtoonImage(assetId, Buffer.from(await file.arrayBuffer()));
    saved = true;
    await db.insert(webtoonAssets).values({ assetId, webtoonId: id, width: image.width, height: image.height,
      byteSize: image.byteSize, createdByStaffId: auth.staff.staffId });
    const webtoon = await getAdminWebtoon(id);
    return Response.json({ success: true, asset: { assetId, width: image.width, height: image.height, url: `/api/webtoons/images/${assetId}` }, webtoon }, { headers });
  } catch (error) {
    if (saved) await removeWebtoonImage(assetId).catch(() => undefined);
    const code = (error as { code?: string }).code;
    console.error("Admin webtoon image upload failed", { code: code ?? "UNKNOWN" });
    const schemaMissing = code === "ER_NO_SUCH_TABLE" || code === "ER_BAD_FIELD_ERROR";
    const permissionDenied = code === "ER_TABLEACCESS_DENIED_ERROR" || code === "ER_DBACCESS_DENIED_ERROR" || code === "ER_COLUMNACCESS_DENIED_ERROR";
    const storageUnavailable = code === "EACCES" || code === "EPERM" || code === "EROFS" || code === "ENOSPC";
    const message = code === "ER_NO_REFERENCED_ROW_2" ? "웹툰을 찾을 수 없습니다."
      : schemaMissing ? "웹툰 이미지용 데이터베이스 구조가 준비되지 않았습니다. 관리자에게 문의해 주세요."
        : permissionDenied ? "웹툰 이미지 저장 권한이 부족합니다. 관리자에게 문의해 주세요."
          : storageUnavailable ? "웹툰 이미지 저장 공간을 사용할 수 없습니다. 관리자에게 문의해 주세요."
            : "이미지 업로드에 실패했습니다. 파일을 확인한 뒤 다시 시도해 주세요.";
    const status = code === "ER_NO_REFERENCED_ROW_2" ? 404 : schemaMissing || permissionDenied || storageUnavailable ? 503 : 400;
    return Response.json({ success: false, message }, { status, headers });
  }
}

export async function DELETE(request: Request, context: Context) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  const id = idFrom((await context.params).webtoonId);
  const body = await request.json().catch(() => null) as { assetId?: unknown; revision?: unknown } | null;
  if (!id || typeof body?.assetId !== "string" || !Number.isSafeInteger(body.revision)) return Response.json({ success: false }, { status: 400, headers });
  const assetId = body.assetId;
  try {
    const removed = await db.transaction(async tx => {
      const [toon] = await tx.select().from(webtoons).where(eq(webtoons.webtoonId, id)).limit(1).for("update");
      if (!toon) throw new Error("NOT_FOUND");
      if (Number(toon.revision) !== body.revision) throw new Error("CONFLICT");
      const panels = JSON.parse(toon.contentJson) as Array<{ assetId?: string }>;
      if (toon.thumbnailAssetId === assetId || panels.some(panel => panel.assetId === assetId)) throw new Error("IN_USE");
      const [asset] = await tx.select({ assetId: webtoonAssets.assetId }).from(webtoonAssets).where(and(eq(webtoonAssets.assetId, assetId), eq(webtoonAssets.webtoonId, id))).limit(1).for("update");
      if (!asset) throw new Error("NOT_FOUND");
      await tx.delete(webtoonAssets).where(eq(webtoonAssets.assetId, assetId));
      await tx.update(webtoons).set({ revision: Number(toon.revision) + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date() }).where(eq(webtoons.webtoonId, id));
      return asset.assetId;
    });
    await removeWebtoonImage(removed);
    return Response.json({ success: true, webtoon: await getAdminWebtoon(id) }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return Response.json({ success: false, message }, { status: message === "NOT_FOUND" ? 404 : message === "CONFLICT" ? 409 : message === "IN_USE" ? 409 : 500, headers });
  }
}
