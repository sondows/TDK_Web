import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiKnowledgeCategories, aiKnowledgeEntries, auditLogs } from "@/db/schema";
import { parseBoardCategory, parseBoardEntry } from "@/lib/ai-knowledge-board-model";
import { KnowledgeConflict, KnowledgeNotFound, KnowledgeValidationError } from "@/lib/ai-knowledge";

const idOk=(v:unknown):v is number => Number.isSafeInteger(v) && Number(v)>0;
const revisionOk=(v:unknown):v is number => Number.isSafeInteger(v) && Number(v)>=0;

export async function listKnowledgeBoard() {
  const [entries,categories]=await Promise.all([
    db.select().from(aiKnowledgeEntries).orderBy(desc(aiKnowledgeEntries.updatedAt),desc(aiKnowledgeEntries.entryId)),
    db.select().from(aiKnowledgeCategories).orderBy(asc(aiKnowledgeCategories.sortOrder),asc(aiKnowledgeCategories.categoryId)),
  ]);
  // Older applications may create entries with categories absent from the registry.
  const known=new Set(categories.map(category=>category.name));
  const legacy=[...new Set(entries.map(entry=>entry.category).filter(name=>!known.has(name)))];
  return {entries,categories,legacyCategories:legacy};
}

export async function saveBoardEntry(value:unknown, id:unknown, revision:unknown, actorId:number) {
  const input=parseBoardEntry(value),create=id===null;
  if(!input || !idOk(actorId) || (create ? revision!==null : !idOk(id)||!revisionOk(revision))) throw new KnowledgeValidationError("입력값을 확인해 주세요.");
  return db.transaction(async tx=>{
    let [category]=await tx.select().from(aiKnowledgeCategories).where(eq(aiKnowledgeCategories.name,input.category)).for("update");
    if(!category && !create) {
      const [legacy]=await tx.select({category:aiKnowledgeEntries.category}).from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId,id as number));
      if(legacy?.category===input.category) {
        await tx.insert(aiKnowledgeCategories).values({name:input.category,sortOrder:0}).onDuplicateKeyUpdate({set:{name:sql`${aiKnowledgeCategories.name}`}});
        [category]=await tx.select().from(aiKnowledgeCategories).where(eq(aiKnowledgeCategories.name,input.category)).for("update");
      }
    }
    if(!category) throw new KnowledgeValidationError("등록된 분류를 선택해 주세요.");
    let entryId:number;
    if(create) {
      const [row]=await tx.insert(aiKnowledgeEntries).values({kind:"GUIDE",category:category.name,menuId:null,title:input.title,content:input.content,foodDetails:null,enabled:input.enabled?1:0,sortOrder:0,createdByStaffId:actorId,updatedByStaffId:actorId}).$returningId();
      entryId=row.entryId;
    } else {
      const [existing]=await tx.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId,id as number)).for("update");
      if(!existing) throw new KnowledgeNotFound("등록된 안내가 없습니다.");
      if(existing.revision!==revision) throw new KnowledgeConflict("다른 관리자가 변경했습니다. 다시 확인해 주세요.");
      entryId=existing.entryId;
      await tx.update(aiKnowledgeEntries).set({category:category.name,title:input.title,content:input.content,enabled:input.enabled?1:0,revision:existing.revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiKnowledgeEntries.entryId,entryId));
    }
    await tx.insert(auditLogs).values({staffId:actorId,actionType:create?"AI_KNOWLEDGE_CREATE":"AI_KNOWLEDGE_UPDATE",entityType:"AI_KNOWLEDGE",entityId:entryId,description:"BOARD"});
    return {entryId};
  });
}

export async function saveBoardCategory(value:unknown,id:unknown,revision:unknown,actorId:number) {
  const input=parseBoardCategory(value),create=id===null;
  if(!input || !idOk(actorId) || (create ? revision!==null : !idOk(id)||!revisionOk(revision))) throw new KnowledgeValidationError("분류명과 순서를 확인해 주세요.");
  try {return await db.transaction(async tx=>{
    if(create) {
      const [row]=await tx.insert(aiKnowledgeCategories).values(input).$returningId();
      await tx.insert(auditLogs).values({staffId:actorId,actionType:"AI_KNOWLEDGE_CATEGORY_CREATE",entityType:"AI_KNOWLEDGE",entityId:row.categoryId,description:"CATEGORY"});
      return {categoryId:row.categoryId};
    }
    const [current]=await tx.select().from(aiKnowledgeCategories).where(eq(aiKnowledgeCategories.categoryId,id as number)).for("update");
    if(!current) throw new KnowledgeNotFound("분류가 없습니다.");
    if(current.revision!==revision) throw new KnowledgeConflict("다른 관리자가 분류를 변경했습니다.");
    await tx.update(aiKnowledgeCategories).set({...input,revision:current.revision+1}).where(eq(aiKnowledgeCategories.categoryId,current.categoryId));
    if(current.name!==input.name) await tx.update(aiKnowledgeEntries).set({category:input.name,revision:sql`${aiKnowledgeEntries.revision} + 1`,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiKnowledgeEntries.category,current.name));
    await tx.insert(auditLogs).values({staffId:actorId,actionType:"AI_KNOWLEDGE_CATEGORY_UPDATE",entityType:"AI_KNOWLEDGE",entityId:current.categoryId,description:"CATEGORY"});
    return {categoryId:current.categoryId};
  });} catch(error) {
    const e=error as {code?:string;cause?:{code?:string}};
    if(e.code==="ER_DUP_ENTRY" || e.cause?.code==="ER_DUP_ENTRY") throw new KnowledgeConflict("같은 이름의 분류가 이미 있습니다.");
    throw error;
  }
}
