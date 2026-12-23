import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { aiKnowledgeEntries, aiKnowledgeLocalizationSources, menuCategories, menus, menuModifierGroups, modifierGroups, modifierOptions, qrMenuOriginItems, qrMenuOriginTranslations } from "@/db/schema";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { MENU_TRANSLATION_LOCALES, selectMenuDescriptionSource, type MenuTranslationLocale } from "@/lib/menu-localization-model";
import { getMenuLocalizationSource, readForeignShortSources, readLocalizedField, readMenuLocalizedFields, saveLocalizedField, saveLocalizedFields, saveMenuLocalizedFields, saveMenuForeignShortSource, saveMenuLocalizationSource, MenuLocalizationConflict, type TranslationTarget } from "@/lib/menu-localization";
import { readKnowledgeTranslation, saveKnowledgeTranslation, saveKnowledgeForeignSource, KnowledgeLocalizationConflict } from "@/lib/ai-knowledge-localization";
import type { KnowledgeLocalizationField } from "@/lib/ai-knowledge-localization-model";
import { selectKnowledgeSource } from "@/lib/ai-knowledge-localization-model";
import { isCustomerTranslationGroup, isCustomerTranslationOption } from "@/lib/menu-translation-targets";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
const fields:Record<string,readonly string[]>={ MENU:["name","detail","short","origin"], CATEGORY:["name"], GROUP:["name"], OPTION:["name","description"], ORIGIN:["ingredient","origin"], KNOWLEDGE:["title","content"] };
function target(value:unknown) {
  const t=value as {kind?:unknown;id?:unknown;field?:unknown}|null;
  if (!t || typeof t.kind!=="string" || !Object.hasOwn(fields,t.kind) || typeof t.field!=="string" || !fields[t.kind].includes(t.field) || typeof t.id!=="number" || !Number.isSafeInteger(t.id) || t.id<1) throw new Error("INVALID_TARGET");
  return {kind:t.kind,id:t.id,field:t.field};
}
async function list(section:string) {
  if (section!=="menu") {
    const kind=({store:"STORE",food:"FOOD",guide:"GUIDE",faq:"FAQ"} as const)[section as "store"|"food"|"guide"|"faq"];
    if (!kind) throw new Error("INVALID_SECTION");
    const entries=await db.select().from(aiKnowledgeEntries).where(and(eq(aiKnowledgeEntries.kind,kind),eq(aiKnowledgeEntries.purpose,"STORE_INFO"))).orderBy(aiKnowledgeEntries.sortOrder,aiKnowledgeEntries.entryId);
    return entries.flatMap(entry=>(kind==="FAQ" ? ["title","content"] : ["content"]).map(field=>({kind:"KNOWLEDGE",id:entry.entryId,field,label:kind==="FAQ" ? `${entry.title} · ${field==="title"?"질문":"답변"}` : entry.title, korean:field==="title"?entry.title:entry.content,enabled:Boolean(entry.enabled)})));
  }
  const [categories,menuRows,groups,options,origins,links]=await Promise.all([
    db.select({id:menuCategories.categoryId,name:menuCategories.posName}).from(menuCategories),
    db.select({id:menus.menuId,name:menus.posName,categoryId:menus.categoryId}).from(menus),
    db.select({id:modifierGroups.modifierGroupId,name:modifierGroups.posName}).from(modifierGroups).where(isNull(modifierGroups.deletedAt)),
    db.select({id:modifierOptions.modifierOptionId,name:modifierOptions.posName,description:modifierOptions.qrDescription,groupId:modifierOptions.modifierGroupId}).from(modifierOptions),
    db.select({id:qrMenuOriginItems.originId,menuId:qrMenuOriginItems.menuId,ingredient:qrMenuOriginTranslations.ingredientName,origin:qrMenuOriginTranslations.originText}).from(qrMenuOriginItems).innerJoin(qrMenuOriginTranslations,and(eq(qrMenuOriginItems.originId,qrMenuOriginTranslations.originId),eq(qrMenuOriginTranslations.localeCode,"ko"))),
    db.select({menuId:menuModifierGroups.menuId,groupId:menuModifierGroups.modifierGroupId}).from(menuModifierGroups),
  ]);
  return [ ...categories.map(x=>({kind:"CATEGORY",id:x.id,field:"name",label:`분류 · ${x.name}`,menuIds:menuRows.filter(menu=>menu.categoryId===x.id).map(menu=>menu.id)})),
    ...menuRows.flatMap(x=>[{kind:"MENU",id:x.id,field:"name",label:`메뉴 · ${x.name}`},{kind:"MENU",id:x.id,field:"detail",label:`음식 설명 · ${x.name}`},{kind:"MENU",id:x.id,field:"short",label:`짧은 설명 · ${x.name}`},{kind:"MENU",id:x.id,field:"origin",label:`원산지 설명 · ${x.name}`}]),
    ...groups.filter(x=>isCustomerTranslationGroup(x.name)).map(x=>({kind:"GROUP",id:x.id,field:"name",label:`옵션 그룹 · ${x.name}`,menuIds:links.filter(link=>link.groupId===x.id).map(link=>link.menuId)})), ...options.filter(x=>{const group=groups.find(g=>g.id===x.groupId);return group && isCustomerTranslationOption(group.name,x.name);}).flatMap(x=>[{kind:"OPTION",id:x.id,field:"name",label:`옵션 · ${x.name}`,menuIds:links.filter(link=>link.groupId===x.groupId).map(link=>link.menuId)}, ...(x.description?.trim() ? [{kind:"OPTION",id:x.id,field:"description",label:`옵션 설명 · ${x.name}`,menuIds:links.filter(link=>link.groupId===x.groupId).map(link=>link.menuId)}] : [])]),
    ...origins.flatMap(x=>[{kind:"ORIGIN",id:x.id,field:"ingredient",label:`원산지 재료 · ${x.ingredient}`,menuIds:[x.menuId]},{kind:"ORIGIN",id:x.id,field:"origin",label:`원산지 · ${x.ingredient} · ${x.origin}`,menuIds:[x.menuId]}]) ];
}
function responseError(error:unknown) { const conflict=error instanceof MenuLocalizationConflict || error instanceof KnowledgeLocalizationConflict; return Response.json({success:false,message:conflict?"원문 또는 번역이 변경되었습니다. 입력 내용을 보관하고 다시 불러오세요.":"번역 정보를 처리하지 못했습니다."},{status:conflict?409:400,headers}); }
export async function GET(request:Request) {
  try { if (!await getCurrentAdminStaff()) return Response.json({success:false},{status:401,headers});
    const url=new URL(request.url), section=url.searchParams.get("section") ?? "";
    if (!url.searchParams.has("id")) return Response.json({success:true,items:await list(section)},{headers});
    const t=target({kind:url.searchParams.get("kind"),id:Number(url.searchParams.get("id")),field:url.searchParams.get("field")});
    if (t.kind==="KNOWLEDGE") {
      const [entry]=await db.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId,t.id));
      const allowed=({store:"STORE",food:"FOOD",guide:"GUIDE",faq:"FAQ"} as Record<string,string>)[section];
      if (!entry || entry.purpose!=="STORE_INFO" || entry.kind!==allowed || (t.field==="title" && entry.kind!=="FAQ")) throw new Error("INVALID_TARGET");
      const [foreign]=await db.select().from(aiKnowledgeLocalizationSources).where(and(eq(aiKnowledgeLocalizationSources.entryId,t.id),eq(aiKnowledgeLocalizationSources.fieldCode,t.field)));
      const translations=await Promise.all(MENU_TRANSLATION_LOCALES.map(locale=>readKnowledgeTranslation(t.id,t.field as KnowledgeLocalizationField,locale)));
      const [latest]=await db.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId,t.id));
      const korean=t.field==="title"?entry.title:entry.content,selected=selectKnowledgeSource(foreign?.foreignKoreanText,korean).text;
      if (!latest || latest.revision!==entry.revision || translations.some(row=>row.source!==selected || row.sourceRevision!==(foreign?.revision??0) || row.sourceHash!==translations[0].sourceHash)) throw new KnowledgeLocalizationConflict("SOURCE_CHANGED");
      return Response.json({success:true,target:t,korean,foreign:foreign?.foreignKoreanText ?? null,sourceRevision:foreign?.revision ?? 0,translations},{headers});
    }
    if (section!=="menu") throw new Error("INVALID_TARGET");
    const translations=t.kind==="MENU" ? await readMenuLocalizedFields(t as Extract<TranslationTarget,{kind:"MENU"}>) : await Promise.all(MENU_TRANSLATION_LOCALES.map(locale=>readLocalizedField(t as TranslationTarget,locale)));
    const source=t.kind==="MENU" && (t.field==="detail" || t.field==="short") ? await getMenuLocalizationSource(t.id) : null;
    const shortSources=t.kind==="MENU" && t.field==="short" ? await readForeignShortSources() : null;
    const foreignShort=shortSources?.rows.find(row=>row.menu_id===t.id)?.foreign_korean_short_description ?? null;
    const selected=t.field==="short" && source ? selectMenuDescriptionSource(foreignShort,source.customerShortDescription).text : source?.selectedSource.text;
    if (translations.some(row=>row.sourceHash!==translations[0].sourceHash || row.sourceText!==translations[0].sourceText) || source && selected!==translations[0].sourceText) throw new MenuLocalizationConflict("SOURCE_CHANGED");
    return Response.json({success:true,target:t,korean:source ? (t.field==="short" ? source.customerShortDescription : source.customerDescription) : translations[0].sourceText,foreign:t.field==="short" ? foreignShort : source?.foreignKoreanDescription ?? null,shortSourceAvailable:shortSources?.available,sourceRevision:source?.revision ?? 0,translations},{headers});
  } catch (error) { return responseError(error); }
}
export async function POST(request:Request) {
  try { const staff=await getCurrentAdminStaff(); if (!staff) return Response.json({success:false},{status:401,headers});
    const protocol=new URL(request.headers.get("origin") ?? "").protocol;
    if (!isSameOriginRequest(request) || !((protocol==="https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol==="http:" && hasVerifiedLocalDevelopmentIngress(request.headers)))) return Response.json({success:false},{status:403,headers});
    const body=await request.json(), t=target(body.target);
    if (body.action==="source") {
      if (t.kind==="KNOWLEDGE") await saveKnowledgeForeignSource(t.id,t.field as KnowledgeLocalizationField,body.text,body.revision,staff.staffId);
      else if (t.kind==="MENU" && t.field==="detail") await saveMenuLocalizationSource(t.id,body.text,body.revision,staff.staffId);
      else if (t.kind==="MENU" && t.field==="short") await saveMenuForeignShortSource(t.id,body.text,body.revision,staff.staffId);
      else throw new Error("INVALID_TARGET");
    } else if (body.action==="menu-translation-import" && t.kind==="MENU") {
      await saveMenuLocalizedFields(t as Extract<TranslationTarget,{kind:"MENU"}>,body.translations,staff.staffId);
    } else if (body.action==="translation" && MENU_TRANSLATION_LOCALES.includes(body.locale)) {
      if (t.kind==="KNOWLEDGE") await saveKnowledgeTranslation({entryId:t.id,field:t.field as KnowledgeLocalizationField,locale:body.locale as MenuTranslationLocale,text:body.text,expectedSourceHash:body.sourceHash,expectedRevision:body.revision,actorId:staff.staffId,manuallyEdited:true});
      else { if (!(body.expectedText===null || typeof body.expectedText==="string")) throw new Error("INVALID_INPUT"); await saveLocalizedField({target:t as TranslationTarget,locale:body.locale as MenuTranslationLocale,text:body.text,expectedSourceHash:body.sourceHash,expectedText:body.expectedText,staffId:staff.staffId,manuallyEdited:true}); }
    } else if (body.action==="option-translation-batch" && MENU_TRANSLATION_LOCALES.includes(body.locale)) {
      if (!Array.isArray(body.translations) || body.translations.length < 1 || body.translations.length > 500) throw new Error("INVALID_INPUT");
      const inputs = body.translations.map((value: unknown) => {
        if (!value || typeof value!=="object") throw new Error("INVALID_INPUT");
        const edit = value as Record<string, unknown>;
        const itemTarget = target(edit?.target);
        if ((itemTarget.kind!=="GROUP" && itemTarget.kind!=="OPTION") || !(edit.expectedText===null || typeof edit.expectedText==="string")) throw new Error("INVALID_INPUT");
        return {target:itemTarget as Extract<TranslationTarget,{kind:"GROUP"|"OPTION"}>,locale:body.locale as MenuTranslationLocale,text:edit.text as string,expectedSourceHash:edit.sourceHash as string,expectedText:edit.expectedText as string|null,staffId:staff.staffId,manuallyEdited:true};
      });
      await saveLocalizedFields(inputs);
    } else throw new Error("INVALID_ACTION");
    return Response.json({success:true},{headers});
  } catch (error) { return responseError(error); }
}
