import { requireAdminAccessForAdminSession } from "@/lib/admin-auth";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { menuCategories, menuComponents, menuImages, menus } from "@/db/schema";
import { canManageMenu } from "@/lib/permissions";
import { getMenuManager } from "@/lib/management-auth";
import { generateMenuImages, removeStoredMenuImages } from "@/lib/menu-image-storage";
import { parseMenuComponentInputs, type MenuComponentInput } from "@/lib/menu-components";
import { parseMenuChoiceConfig, saveMenuChoiceConfig, type MenuChoiceConfig } from "@/lib/menu-choice-options";
import { parseKdsMenuConfig, type KdsMenuConfig } from "@/lib/kds-menu-config";
import { parseQrMenuTitleLabelPatch, QR_MENU_TITLE_COLORS, QR_MENU_TITLE_DEFAULT_COLOR, type QrMenuTitleLabel } from "@/lib/qr-menu-title-label";
import { getMenuLocalizationSource, MenuLocalizationConflict, saveMenuLocalizationSourceInTransaction } from "@/lib/menu-localization";
import { parseForeignKoreanPatch } from "@/lib/menu-localization-model";

export const runtime = "nodejs";

type UpdateValues = { foreignKoreanDescription?: string | null; localizationRevision?: number; qrTitleLabel?: Partial<QrMenuTitleLabel>; name: string; price: number; categoryId: number; isActive: boolean; isQrVisible?: boolean; image: File | null; removeImage: boolean; components: MenuComponentInput[]; optionConfig?: MenuChoiceConfig; kdsConfig?: KdsMenuConfig; kdsGroupKeyProvided: boolean };

async function requireOwner() {
  const actor = await getMenuManager();
  if (!actor) return { error: Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 }) };
  if (!canManageMenu(actor.role)) return { error: Response.json({ success: false, message: "메뉴 관리 권한이 없습니다." }, { status: 403 }) };
  const staff = actor.staff;
  return { staff };
}

export async function GET(request: Request, { params }: { params: Promise<{ menuId: string }> }) {
  const auth = await requireOwner(); if (auth.error) return auth.error;
  const menuId = Number((await params).menuId);
  if (!Number.isSafeInteger(menuId) || menuId <= 0) return Response.json({ success: false }, { status: 400 });
  const [row] = await db.select({ enabled: menus.qrTitleLabelEnabled, text: menus.qrTitleLabel, color: menus.qrTitleLabelColor }).from(menus).where(eq(menus.menuId, menuId)).limit(1);
  if (!row) return Response.json({ success: false }, { status: 404 });
  let localization;
  if (new URL(request.url).searchParams.get("localization") === "1") {
    try { localization = await getMenuLocalizationSource(menuId); }
    catch { return Response.json({ success: false, message: "번역용 설명을 불러오지 못했습니다. DB 마이그레이션 상태를 확인해 주세요." }, { status: 503 }); }
  }
  return Response.json({ success: true, ...(localization ? { localization } : {}), qrTitleLabel: { enabled: Boolean(row.enabled), text: row.text,
    color: QR_MENU_TITLE_COLORS.some(color => color.value === row.color) ? row.color : QR_MENU_TITLE_DEFAULT_COLOR } }, { headers: { "Cache-Control": "no-store" } });
}

function parseBoolean(value: unknown) {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

async function parseUpdateValues(request: Request): Promise<UpdateValues | null> {
  if (request.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await request.formData();
    let foreignKoreanDescription: string | null | undefined;
    let localizationRevision: number | undefined;
    if (form.has("foreignKoreanDescription")) {
      try { foreignKoreanDescription = parseForeignKoreanPatch(form.get("foreignKoreanDescription")); } catch { return null; }
      const rawRevision = form.get("localizationRevision");
      if (typeof rawRevision !== "string" || !/^\d+$/.test(rawRevision)) return null;
      localizationRevision = Number(rawRevision);
      if (!Number.isSafeInteger(localizationRevision)) return null;
    }
    let qrTitleLabel: Partial<QrMenuTitleLabel> | undefined;
    if (form.has("qrTitleLabel")) {
      try { const parsed = parseQrMenuTitleLabelPatch(JSON.parse(String(form.get("qrTitleLabel")))); if (!parsed) return null; qrTitleLabel = parsed; } catch { return null; }
    }
    const rawImage = form.get("image");
    const isActive = parseBoolean(form.get("isActive"));
    const isQrVisible = form.has("isQrVisible") ? parseBoolean(form.get("isQrVisible")) : undefined;
    const removeImage = parseBoolean(form.get("removeImage"));
    let components: MenuComponentInput[] | null = null;
    try { components = parseMenuComponentInputs(JSON.parse(String(form.get("components") ?? "[]"))); } catch { return null; }
    let optionConfig: MenuChoiceConfig | undefined;
    if (form.has("optionConfig")) {
      try { optionConfig = parseMenuChoiceConfig(JSON.parse(String(form.get("optionConfig")))) ?? undefined; } catch { return null; }
      if (!optionConfig) return null;
    }
    const kdsConfig = form.has("kdsKind") ? parseKdsMenuConfig(form.get("kdsKind"), form.get("kdsGroupKey"), form.get("kdsCompletionTimer"), form.get("kdsVisible") ?? true, form.get("kdsPostCookTimer") ?? false, form.get("kdsSimpleCook") ?? false) : undefined;
    if (form.has("kdsKind") && !kdsConfig) return null;
    const nameValue = form.get("name");
    const name = typeof nameValue === "string" ? nameValue.trim() : "";
    const price = Number(form.get("price"));
    const categoryId = Number(form.get("categoryId"));
    if (!name || name.length > 150 || !Number.isFinite(price) || Math.abs(price) > 999999999999.99 || !Number.isInteger(categoryId) || isActive === null || (form.has("isQrVisible") && isQrVisible === null) || removeImage === null || !components || (rawImage !== null && !(rawImage instanceof File))) return null;
    return { foreignKoreanDescription, localizationRevision, qrTitleLabel, name, price, categoryId, isActive, isQrVisible: isQrVisible ?? undefined, image: rawImage instanceof File && rawImage.size > 0 ? rawImage : null, removeImage, components, optionConfig, kdsConfig: kdsConfig ?? undefined, kdsGroupKeyProvided: form.has("kdsGroupKey") };
  }
  const body = await request.json() as { foreignKoreanDescription?: unknown; localizationRevision?: unknown; qrTitleLabel?: unknown; name?: unknown; price?: unknown; categoryId?: unknown; isActive?: unknown; isQrVisible?: unknown; components?: unknown; optionConfig?: unknown; kdsKind?: unknown; kdsGroupKey?: unknown; kdsCompletionTimer?: unknown; kdsPostCookTimer?: unknown; kdsSimpleCook?: unknown; kdsVisible?: unknown };
  let foreignKoreanDescription: string | null | undefined;
  try { foreignKoreanDescription = parseForeignKoreanPatch(body.foreignKoreanDescription); } catch { return null; }
  if (foreignKoreanDescription !== undefined && (typeof body.localizationRevision !== "number" || !Number.isSafeInteger(body.localizationRevision) || body.localizationRevision < 0)) return null;
  const qrTitleLabel = parseQrMenuTitleLabelPatch(body.qrTitleLabel);
  if (qrTitleLabel === null) return null;
  const optionConfig = body.optionConfig === undefined ? undefined : parseMenuChoiceConfig(body.optionConfig);
  if (body.optionConfig !== undefined && !optionConfig) return null;
  const kdsConfig = body.kdsKind === undefined ? undefined : parseKdsMenuConfig(body.kdsKind, body.kdsGroupKey, body.kdsCompletionTimer, body.kdsVisible ?? true, body.kdsPostCookTimer ?? false, body.kdsSimpleCook ?? false);
  if (body.kdsKind !== undefined && !kdsConfig) return null;
  const isActive = parseBoolean(body.isActive);
  const isQrVisible = body.isQrVisible === undefined ? undefined : parseBoolean(body.isQrVisible);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const price = Number(body.price);
  const categoryId = Number(body.categoryId);
  const components = parseMenuComponentInputs(body.components);
  if (!name || name.length > 150 || !Number.isFinite(price) || Math.abs(price) > 999999999999.99 || !Number.isInteger(categoryId) || isActive === null || (body.isQrVisible !== undefined && isQrVisible === null) || !components) return null;
  return { foreignKoreanDescription, localizationRevision: body.localizationRevision as number | undefined, qrTitleLabel, name, price, categoryId, isActive, isQrVisible: isQrVisible ?? undefined, image: null, removeImage: false, components, optionConfig: optionConfig ?? undefined, kdsConfig: kdsConfig ?? undefined, kdsGroupKeyProvided: Object.hasOwn(body, "kdsGroupKey") };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ menuId: string }> }) {
  const writeDenied = await requireAdminAccessForAdminSession(); if (writeDenied) return writeDenied;
  const auth = await requireOwner();
  if (auth.error) return auth.error;
  let generatedImages: Awaited<ReturnType<typeof generateMenuImages>> | null = null;
  let menuId = 0;
  try {
    const { menuId: menuIdParam } = await params;
    menuId = Number(menuIdParam);
    const values = await parseUpdateValues(request);
    if (!Number.isInteger(menuId) || menuId <= 0 || !values) return Response.json({ success: false, message: "메뉴 수정 정보를 확인하세요." }, { status: 400 });

    const [menuExistsRows, categoryRows] = await Promise.all([
      db.select({ menuId: menus.menuId }).from(menus).where(eq(menus.menuId, menuId)).limit(1),
      db.select({ categoryId: menuCategories.categoryId, isActive: menuCategories.isActive }).from(menuCategories).where(eq(menuCategories.categoryId, values.categoryId)).limit(1),
    ]);
    const menuExists = menuExistsRows[0];
    const category = categoryRows[0];
    if (!menuExists) return Response.json({ success: false, message: "메뉴를 찾을 수 없습니다." }, { status: 404 });
    if (!category || !category.isActive) return Response.json({ success: false, message: "사용 가능한 카테고리를 선택하세요." }, { status: 400 });

    if (values.image) {
      if (values.image.size > 10 * 1024 * 1024) return Response.json({ success: false, message: "이미지 파일은 10MB 이하여야 합니다." }, { status: 400 });
      generatedImages = await generateMenuImages(menuId, Buffer.from(await values.image.arrayBuffer()));
    }

    const result = await db.transaction(async tx => {
      const [existing] = await tx.select({ menuId: menus.menuId, menuCode: menus.menuCode, categoryId: menus.categoryId, isQrVisible: menus.isQrVisible, sortOrder: menus.sortOrder, kdsKind: menus.kdsKind, kdsGroupKey: menus.kdsGroupKey, kdsCompletionTimer: menus.kdsCompletionTimer, kdsPostCookTimer: menus.kdsPostCookTimer, kdsSimpleCook: menus.kdsSimpleCook, kdsVisible: menus.kdsVisible }).from(menus).where(eq(menus.menuId, menuId)).limit(1);
      if (!existing) return { status: "missing" as const };
      const [menuCategory] = await tx.select({ categoryId: menuCategories.categoryId, name: menuCategories.posName, sortOrder: menuCategories.sortOrder, isActive: menuCategories.isActive }).from(menuCategories).where(eq(menuCategories.categoryId, values.categoryId)).for("update");
      if (!menuCategory || !menuCategory.isActive) return { status: "invalidCategory" as const };
      let sortOrder = existing.sortOrder;
      if (existing.categoryId !== values.categoryId) {
        const [lastMenu] = await tx.select({ sortOrder: menus.sortOrder }).from(menus).where(eq(menus.categoryId, values.categoryId)).orderBy(desc(menus.sortOrder), desc(menus.menuId)).limit(1);
        sortOrder = (lastMenu?.sortOrder ?? 0) + 10;
      }
      const isActive = values.isActive ? 1 : 0;
      if (values.components.some(component => component.componentMenuId === menuId)) return { status: "invalidItem" as const };
      const componentIds = [...new Set(values.components.map(component => component.componentMenuId))];
      const validComponents = componentIds.length ? await tx.select({ menuId: menus.menuId }).from(menus).where(and(inArray(menus.menuId, componentIds), eq(menus.isActive, 1))) : [];
      if (validComponents.length !== componentIds.length) return { status: "invalidItem" as const };
      if (values.foreignKoreanDescription !== undefined) await saveMenuLocalizationSourceInTransaction(tx, menuId, values.foreignKoreanDescription, values.localizationRevision!, auth.staff.staffId);
      const savedKdsGroupKey = values.kdsConfig && values.kdsGroupKeyProvided && values.kdsConfig.kdsKind !== "NONE" ? values.kdsConfig.kdsGroupKey : existing.kdsGroupKey;
      await tx.update(menus).set({ posName: values.name, price: values.price.toFixed(2), categoryId: values.categoryId, isActive, ...(values.qrTitleLabel?.enabled !== undefined ? { qrTitleLabelEnabled: Number(values.qrTitleLabel.enabled) } : {}), ...(values.qrTitleLabel?.text !== undefined ? { qrTitleLabel: values.qrTitleLabel.text } : {}), ...(values.qrTitleLabel?.color !== undefined ? { qrTitleLabelColor: values.qrTitleLabel.color } : {}), ...(values.isQrVisible !== undefined ? { isQrVisible: values.isQrVisible ? 1 : 0 } : {}), sortOrder, updatedAt: new Date(), ...(values.kdsConfig ? { kdsKind: values.kdsConfig.kdsKind, kdsGroupKey: savedKdsGroupKey, kdsCompletionTimer: values.kdsConfig.kdsCompletionTimer ? 1 : 0, kdsPostCookTimer: values.kdsConfig.kdsPostCookTimer ? 1 : 0, kdsSimpleCook: values.kdsConfig.kdsSimpleCook ? 1 : 0, kdsVisible: values.kdsConfig.kdsVisible ? 1 : 0 } : {}) }).where(eq(menus.menuId, menuId));
      const existingComponents = await tx.select({ menuComponentId: menuComponents.menuComponentId, componentMenuId: menuComponents.componentMenuId })
        .from(menuComponents).where(eq(menuComponents.parentMenuId, menuId)).for("update");
      const requestedComponentIds = new Set(values.components.map(component => component.componentMenuId));
      const removedComponentRows = existingComponents.filter(component => !requestedComponentIds.has(component.componentMenuId));
      if (removedComponentRows.length) {
        await tx.delete(menuComponents).where(inArray(menuComponents.menuComponentId, removedComponentRows.map(component => component.menuComponentId)));
      }
      for (const [index, component] of values.components.entries()) {
        const existingComponent = existingComponents.find(row => row.componentMenuId === component.componentMenuId);
        const componentValues = { qtyPerUnit: component.qtyPerUnit, printOnKitchen: component.printOnKitchen ? 1 : 0, printOnReceipt: component.printOnReceipt ? 1 : 0, sortOrder: index * 10 };
        if (existingComponent) {
          await tx.update(menuComponents).set(componentValues).where(eq(menuComponents.menuComponentId, existingComponent.menuComponentId));
        } else {
          await tx.insert(menuComponents).values({ parentMenuId: menuId, componentMenuId: component.componentMenuId, ...componentValues });
        }
      }
      if (values.optionConfig) await saveMenuChoiceConfig(tx, menuId, values.optionConfig);

      const replaceImage = generatedImages !== null || values.removeImage;
      const oldImageRows = replaceImage ? await tx.select({ imageUrl: menuImages.imageUrl }).from(menuImages).where(and(eq(menuImages.menuId, menuId), eq(menuImages.isActive, 1), inArray(menuImages.imageType, ["POS", "QR_THUMBNAIL", "QR_LARGE"]))) : [];
      if (replaceImage) await tx.update(menuImages).set({ isActive: 0 }).where(and(eq(menuImages.menuId, menuId), inArray(menuImages.imageType, ["POS", "QR_THUMBNAIL", "QR_LARGE"])));
      if (generatedImages) await tx.insert(menuImages).values(generatedImages.map(image => ({ menuId, imageType: image.imageType, imageUrl: image.imageUrl, sortOrder: 0, isActive: 1 })));
      const posImageUrl = generatedImages?.find(image => image.imageType === "POS")?.imageUrl ?? (values.removeImage ? null : (await tx.select({ imageUrl: menuImages.imageUrl }).from(menuImages).where(and(eq(menuImages.menuId, menuId), eq(menuImages.imageType, "POS"), eq(menuImages.isActive, 1))).limit(1))[0]?.imageUrl ?? null);
      const linkedComponents = values.components.length ? await tx.select({ menuComponentId: menuComponents.menuComponentId, componentMenuId: menus.menuId, itemName: menus.posName, price: menus.price, qtyPerUnit: menuComponents.qtyPerUnit, printOnKitchen: menuComponents.printOnKitchen, printOnReceipt: menuComponents.printOnReceipt, sortOrder: menuComponents.sortOrder }).from(menuComponents).innerJoin(menus, eq(menus.menuId, menuComponents.componentMenuId)).where(eq(menuComponents.parentMenuId, menuId)) : [];
      return { status: "ok" as const, oldImageUrls: oldImageRows.map(row => row.imageUrl), menu: { menuId, menuCode: existing.menuCode, name: values.name, price: values.price.toFixed(2), categoryId: values.categoryId, categoryName: menuCategory.name, categorySortOrder: menuCategory.sortOrder, isActive, isQrVisible: values.isQrVisible === undefined ? existing.isQrVisible : Number(values.isQrVisible), sortOrder, imageUrl: posImageUrl, components: linkedComponents, optionConfig: values.optionConfig, kdsKind: values.kdsConfig?.kdsKind ?? existing.kdsKind, kdsGroupKey: savedKdsGroupKey, kdsCompletionTimer: values.kdsConfig ? Number(values.kdsConfig.kdsCompletionTimer) : existing.kdsCompletionTimer, kdsPostCookTimer: values.kdsConfig ? Number(values.kdsConfig.kdsPostCookTimer) : existing.kdsPostCookTimer, kdsSimpleCook: values.kdsConfig ? Number(values.kdsConfig.kdsSimpleCook) : existing.kdsSimpleCook, kdsVisible: values.kdsConfig ? Number(values.kdsConfig.kdsVisible) : existing.kdsVisible } };
    });

    if (result.status === "missing") return Response.json({ success: false, message: "메뉴를 찾을 수 없습니다." }, { status: 404 });
    if (result.status === "invalidCategory") return Response.json({ success: false, message: "사용 가능한 카테고리를 선택하세요." }, { status: 400 });
    if (result.status === "invalidItem") return Response.json({ success: false, message: "사용 가능한 품목을 선택하세요." }, { status: 400 });
    const persistedComponents = result.menu.components.map(component => ({ menuComponentId: component.menuComponentId, componentMenuId: component.componentMenuId, qtyPerUnit: component.qtyPerUnit, printOnKitchen: component.printOnKitchen, printOnReceipt: component.printOnReceipt, sortOrder: component.sortOrder }));
    const committedComponents = await db.select({ menuComponentId: menuComponents.menuComponentId, componentMenuId: menuComponents.componentMenuId, qtyPerUnit: menuComponents.qtyPerUnit, printOnKitchen: menuComponents.printOnKitchen, printOnReceipt: menuComponents.printOnReceipt, sortOrder: menuComponents.sortOrder })
      .from(menuComponents).where(eq(menuComponents.parentMenuId, menuId));
    const normalize = (rows: typeof persistedComponents) => rows.map(row => `${row.componentMenuId}:${row.qtyPerUnit}:${row.printOnKitchen}:${row.printOnReceipt}:${row.sortOrder}`).sort();
    if (JSON.stringify(normalize(persistedComponents)) !== JSON.stringify(normalize(committedComponents))) {
      throw new Error("구성 메뉴가 DB에 정상 저장되지 않았습니다. 다시 시도해 주세요.");
    }
    if (result.oldImageUrls.length) await removeStoredMenuImages(menuId, result.oldImageUrls);
    const [label] = await db.select({ enabled: menus.qrTitleLabelEnabled, text: menus.qrTitleLabel, color: menus.qrTitleLabelColor }).from(menus).where(eq(menus.menuId, menuId)).limit(1);
    return Response.json({ success: true, menu: { ...result.menu, qrTitleLabel: { enabled: Boolean(label.enabled), text: label.text,
      color: QR_MENU_TITLE_COLORS.some(color => color.value === label.color) ? label.color : QR_MENU_TITLE_DEFAULT_COLOR } } });
  } catch (error) {
    if (error instanceof MenuLocalizationConflict) {
      if (generatedImages && menuId) await removeStoredMenuImages(menuId, generatedImages.map(image => image.imageUrl));
      return Response.json({ success: false, message: "번역용 설명이 다른 관리자에 의해 변경되었습니다. 입력 내용을 복사한 뒤 다시 열어 최신 내용을 확인해 주세요." }, { status: 409 });
    }
    console.error("menu component update failed", error);
    if (generatedImages && menuId) await removeStoredMenuImages(menuId, generatedImages.map(image => image.imageUrl));
    return Response.json({ success: false, message: error instanceof Error && error.message ? error.message : "메뉴를 수정할 수 없습니다." }, { status: 400 });
  }
}
