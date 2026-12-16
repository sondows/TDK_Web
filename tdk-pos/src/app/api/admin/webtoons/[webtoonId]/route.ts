import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { webtoonAssets, webtoons } from "@/db/schema";
import { requireWebtoonManager } from "@/lib/webtoon-admin-auth";
import { isWebtoonAssetId, isWebtoonSlug, parseWebtoonContent, parseWebtoonTranslations, webtoonSourceHash } from "@/lib/webtoon-model";
import { getAdminWebtoon } from "@/lib/webtoons";
import { removeWebtoonImage } from "@/lib/webtoon-image-storage";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ webtoonId: string }> };
const toId = (value: string) => /^[1-9]\d{0,14}$/.test(value) ? Number(value) : 0;

export async function GET(_request: Request, context: Context) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  const id = toId((await context.params).webtoonId);
  if (!id) return Response.json({ success: false }, { status: 404, headers: noStore });
  try {
    const webtoon = await getAdminWebtoon(id);
    return webtoon ? Response.json({ success: true, webtoon }, { headers: noStore })
      : Response.json({ success: false }, { status: 404, headers: noStore });
  } catch {
    return Response.json({ success: false, message: "웹툰 정보를 읽지 못했습니다." }, { status: 500, headers: noStore });
  }
}

export async function PUT(request: Request, context: Context) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  const id = toId((await context.params).webtoonId);
  if (!id) return Response.json({ success: false }, { status: 404, headers: noStore });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 5 * 1024 * 1024) return Response.json({ success: false, message: "웹툰 수정 요청 크기가 제한을 초과했습니다." }, { status: 413, headers: noStore });

  let body: { revision?: unknown; slug?: unknown; titleKo?: unknown; thumbnailAssetId?: unknown; panels?: unknown; translations?: unknown; sceneGapPx?: unknown };
  try { body = await request.json(); } catch { return Response.json({ success: false, message: "웹툰 수정 정보가 올바르지 않습니다." }, { status: 400, headers: noStore }); }
  const titleKo = typeof body.titleKo === "string" ? body.titleKo.trim() : "";
  const panels = parseWebtoonContent(body.panels);
  const translations = parseWebtoonTranslations(body.translations);
  const sceneGapPx = body.sceneGapPx === undefined ? 0 : body.sceneGapPx;
  const thumbnailAssetId = body.thumbnailAssetId === null ? null : body.thumbnailAssetId;
  if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 0 || !isWebtoonSlug(body.slug)
    || !titleKo || new TextEncoder().encode(titleKo).length > 480 || !panels || !translations
    || (thumbnailAssetId !== null && !isWebtoonAssetId(thumbnailAssetId))
    || !Number.isInteger(sceneGapPx) || Number(sceneGapPx) < 0 || Number(sceneGapPx) > 100 || Number(sceneGapPx) % 5 !== 0) {
    return Response.json({ success: false, message: "제목, 공개 주소, 이미지, 자막 또는 위치 값을 확인해 주세요." }, { status: 400, headers: noStore });
  }

  const revision = Number(body.revision);
  const assetIds = [...new Set([...(thumbnailAssetId ? [thumbnailAssetId] : []), ...panels.map(panel => panel.assetId)])];
  const overlaySources = new Map(panels.flatMap(panel => panel.overlays.map(overlay => [overlay.id, overlay.textKo] as const)));
  try {
    const deletedAssetIds = await db.transaction(async tx => {
      const [current] = await tx.select().from(webtoons).where(eq(webtoons.webtoonId, id)).limit(1).for("update");
      if (!current) throw new Error("WEBTOON_NOT_FOUND");
      if (Number(current.revision) !== revision) throw new Error("WEBTOON_REVISION_CONFLICT");
      const oldTranslations = parseWebtoonTranslations(current.translationsJson);
      if (!oldTranslations) throw new Error("WEBTOON_STORED_DATA_INVALID");
      if (assetIds.length) {
        const found = await tx.select({ assetId: webtoonAssets.assetId }).from(webtoonAssets)
          .where(and(eq(webtoonAssets.webtoonId, id), inArray(webtoonAssets.assetId, assetIds))).for("update");
        if (found.length !== assetIds.length) throw new Error("WEBTOON_ASSET_NOT_OWNED");
      }
      const nextTranslations = { title: {} as NonNullable<typeof translations.title>, overlays: {} as NonNullable<typeof translations.overlays>, captions: {} as NonNullable<typeof translations.captions> };
      const incomingTitle = translations.title ?? {};
      const oldTitle = oldTranslations.title ?? {};
      for (const locale of ["en", "ja", "zh-CN", "zh-TW"] as const) {
        const translation = incomingTitle[locale] ?? oldTitle[locale];
        if (!translation) continue;
        const old = oldTitle[locale];
        const hash = webtoonSourceHash(titleKo);
        nextTranslations.title[locale] = { text: translation.text,
          sourceHash: old?.text === translation.text && translation.sourceHash !== hash ? old.sourceHash : hash };
      }
      for (const [overlayId, source] of overlaySources) {
        const incomingLocales = translations.overlays?.[overlayId] ?? {};
        const previousLocales = oldTranslations.overlays?.[overlayId] ?? {};
        const localeValues: NonNullable<typeof nextTranslations.overlays[string]> = {};
        for (const locale of ["en", "ja", "zh-CN", "zh-TW"] as const) {
          const translation = incomingLocales[locale] ?? previousLocales[locale];
          if (!translation) continue;
          const old = previousLocales[locale];
          const hash = webtoonSourceHash(source);
          localeValues[locale] = { text: translation.text,
            sourceHash: old?.text === translation.text && translation.sourceHash !== hash ? old.sourceHash : hash };
        }
        if (Object.keys(localeValues).length) nextTranslations.overlays[overlayId] = localeValues;
      }
      for (const panel of panels) {
        const source = panel.captionKo ?? "";
        const incoming = translations.captions?.[panel.id] ?? {};
        const previous = oldTranslations.captions?.[panel.id] ?? {};
        const values: NonNullable<typeof nextTranslations.captions[string]> = {};
        for (const locale of ["en", "ja", "zh-CN", "zh-TW"] as const) {
          const value = incoming[locale] ?? previous[locale];
          if (!value) continue;
          const hash = webtoonSourceHash(source);
          values[locale] = { text: value.text, sourceHash: previous[locale]?.text === value.text && value.sourceHash !== hash ? previous[locale].sourceHash : hash };
        }
        if (Object.keys(values).length) nextTranslations.captions[panel.id] = values;
      }
      const allAssets = await tx.select({ assetId: webtoonAssets.assetId }).from(webtoonAssets).where(eq(webtoonAssets.webtoonId, id)).for("update");
      const retained = new Set(assetIds);
      const obsolete = allAssets.map(row => row.assetId).filter(assetId => !retained.has(assetId));
      if (obsolete.length) await tx.delete(webtoonAssets).where(and(eq(webtoonAssets.webtoonId, id), inArray(webtoonAssets.assetId, obsolete)));
      await tx.update(webtoons).set({ slug: body.slug as string, titleKo, thumbnailAssetId, sceneGapPx: Number(sceneGapPx),
        contentJson: JSON.stringify(panels), translationsJson: JSON.stringify(nextTranslations),
        revision: revision + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date() })
        .where(and(eq(webtoons.webtoonId, id), eq(webtoons.revision, revision)));
      return obsolete;
    });
    await Promise.allSettled(deletedAssetIds.map(removeWebtoonImage));
    return Response.json({ success: true, webtoon: await getAdminWebtoon(id) }, { headers: noStore });
  } catch (error) {
    const code = (error as { code?: string }).code;
    const message = error instanceof Error ? error.message : "";
    if (message === "WEBTOON_NOT_FOUND") return Response.json({ success: false }, { status: 404, headers: noStore });
    if (message === "WEBTOON_REVISION_CONFLICT" || code === "ER_DUP_ENTRY") return Response.json({ success: false, message: code === "ER_DUP_ENTRY" ? "이미 사용 중인 공개 주소입니다." : "웹툰 내용이 변경되었습니다. 새로고침 후 다시 저장해 주세요." }, { status: 409, headers: noStore });
    if (message === "WEBTOON_ASSET_NOT_OWNED") return Response.json({ success: false, message: "현재 웹툰에 등록된 이미지가 아닙니다." }, { status: 400, headers: noStore });
    return Response.json({ success: false, message: "웹툰을 저장하지 못했습니다." }, { status: 500, headers: noStore });
  }
}

export async function DELETE(request: Request, context: Context) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  const id = toId((await context.params).webtoonId);
  if (!id) return Response.json({ success: false }, { status: 404, headers: noStore });
  const body = await request.json().catch(() => null) as { revision?: unknown } | null;
  if (!body || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) return Response.json({ success: false, message: "삭제 확인 정보가 올바르지 않습니다." }, { status: 400, headers: noStore });
  try {
    const assetIds = await db.transaction(async tx => {
      const [current] = await tx.select({ revision: webtoons.revision }).from(webtoons).where(eq(webtoons.webtoonId, id)).limit(1).for("update");
      if (!current) throw new Error("WEBTOON_NOT_FOUND");
      if (Number(current.revision) !== body.revision) throw new Error("WEBTOON_REVISION_CONFLICT");
      const assets = await tx.select({ assetId: webtoonAssets.assetId }).from(webtoonAssets).where(eq(webtoonAssets.webtoonId, id)).for("update");
      await tx.delete(webtoons).where(and(eq(webtoons.webtoonId, id), eq(webtoons.revision, Number(body.revision))));
      return assets.map(asset => asset.assetId);
    });
    await Promise.allSettled(assetIds.map(removeWebtoonImage));
    return Response.json({ success: true }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const conflict = message === "WEBTOON_REVISION_CONFLICT";
    return Response.json({ success: false, message: message === "WEBTOON_NOT_FOUND" ? "웹툰을 찾을 수 없습니다." : conflict ? "웹툰 내용이 변경되었습니다. 새로고침 후 다시 삭제해 주세요." : "웹툰을 삭제하지 못했습니다." },
      { status: message === "WEBTOON_NOT_FOUND" ? 404 : conflict ? 409 : 500, headers: noStore });
  }
}
