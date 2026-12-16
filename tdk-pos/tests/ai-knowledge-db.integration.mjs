import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { eq } from "drizzle-orm";
import { knowledgeDraft } from "../src/lib/ai-knowledge-ui.ts";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const { db, pool } = await import("../src/db/index.ts");
const schema = await import("../src/db/schema.ts");
const tag = `AI2B1-${randomUUID().slice(0, 8)}`;
let staffId, faqId, foodId, storeId, guideId;
try {
  assert.equal((await direct.query("SELECT DATABASE() db"))[0][0].db, "TDK_POS_TEST");
  assert.equal((await pool.query("SELECT DATABASE() db"))[0][0].db, "TDK_POS_TEST");
  const [[menu]] = await direct.query("SELECT m.menu_id FROM menus m WHERE NOT EXISTS (SELECT 1 FROM ai_knowledge_entries k WHERE k.kind='FOOD' AND k.menu_id=m.menu_id) ORDER BY m.menu_id LIMIT 1");
  assert.ok(menu, "An existing menu without food guidance is required for the FK reference");
  await assert.rejects(db.transaction(async tx => {
    globalThis.__aiKnowledgePool = pool;
    globalThis.__aiKnowledgeDb = new Proxy(tx, { get(target, key) {
      if (key === "transaction") return fn => fn(tx);
      const value = Reflect.get(target, key, target); return typeof value === "function" ? value.bind(target) : value;
    } });
    const service = await import("../src/lib/ai-knowledge.ts");
    const [staff] = await tx.insert(schema.staff).values({ staffCode: tag, name: tag, role: "MANAGER", isActive: 1, adminEnabled: 1 }).$returningId();
    staffId = staff.staffId;
    const faq = { ...knowledgeDraft("FAQ"), category: "synthetic", menuId: Number(menu.menu_id), title: tag, content: "synthetic", sortOrder: 17 };
    faqId = (await service.saveKnowledge(faq, null, null, staffId)).entryId;
    await service.saveKnowledge({ ...faq, enabled: true }, faqId, 0, staffId);
    await assert.rejects(service.saveKnowledge(faq, faqId, 0, staffId), service.KnowledgeConflict);
    const food = { ...knowledgeDraft("FOOD", undefined, { menuId:Number(menu.menu_id), name:tag }), content:"합성 음식 안내" };
    foodId = (await service.saveKnowledge(food, null, null, staffId)).entryId;
    await assert.rejects(service.saveKnowledge(food, null, null, staffId), service.KnowledgeConflict);
    await service.saveKnowledge({ ...food, enabled: true, foodDetails: { ...food.foodDetails, allergyStatus:"CONFIRMED", allergyNotes:"합성 알레르기 확인", taste:"기존 맛" } }, foodId, 0, staffId);
    const store = { ...knowledgeDraft("STORE"), content:"합성 매장 안내\n두 번째 문단" };
    storeId = (await service.saveKnowledge(store, null, null, staffId)).entryId;
    await service.saveKnowledge({ ...store, enabled:true }, storeId, 0, staffId);
    const guide = { ...knowledgeDraft("GUIDE"), content:"합성 이용 안내\n두 번째 문단" };
    guideId = (await service.saveKnowledge(guide, null, null, staffId)).entryId;
    await service.saveKnowledge({ ...guide, content:"updated synthetic", sortOrder:2 }, guideId, 0, staffId);
    const listed = await service.listKnowledgeForAdmin();
    assert.ok(listed.entries.some(entry => entry.entryId === faqId && entry.enabled === 1));
    assert.ok(listed.menuOptions.some(option => option.menuId === Number(menu.menu_id) && "categoryName" in option));
    assert.equal(listed.entries.find(item => item.entryId === guideId).enabled, 0);
    for (const id of [faqId, foodId, storeId, guideId]) {
      const entry = listed.entries.find(item => item.entryId === id);
      const draft = knowledgeDraft(entry.kind, entry);
      await service.saveKnowledge({ ...draft, content: `${draft.content}\n간소화 수정` }, id, entry.revision, staffId);
      await assert.rejects(service.saveKnowledge(draft, id, entry.revision, staffId), service.KnowledgeConflict);
    }
    const after = await service.listKnowledgeForAdmin();
    const changedFaq = after.entries.find(item => item.entryId === faqId);
    const changedFood = after.entries.find(item => item.entryId === foodId);
    assert.deepEqual([changedFaq.category, changedFaq.menuId, changedFaq.sortOrder, changedFaq.enabled, changedFaq.revision], ["synthetic", Number(menu.menu_id), 17, 1, 2]);
    assert.equal(changedFood.foodDetails.allergyStatus, "CONFIRMED");
    assert.equal(changedFood.foodDetails.allergyNotes, "합성 알레르기 확인");
    assert.equal(changedFood.foodDetails.taste, "기존 맛");
    assert.equal(changedFood.menuId, Number(menu.menu_id));
    for (const id of [faqId, foodId, storeId, guideId]) {
      const entry = after.entries.find(item => item.entryId === id);
      assert.ok(entry.content.endsWith("\n간소화 수정"));
      assert.equal(entry.createdByStaffId, staffId); assert.equal(entry.updatedByStaffId, staffId);
    }
    const audit = await tx.select().from(schema.auditLogs).where(eq(schema.auditLogs.staffId, staffId));
    for (const id of [faqId, foodId, storeId, guideId]) {
      assert.ok(audit.some(row => row.entityId === id && row.actionType === "AI_KNOWLEDGE_CREATE"));
      assert.ok(audit.some(row => row.entityId === id && row.actionType === "AI_KNOWLEDGE_UPDATE"));
    }
    throw new Error("AI_KNOWLEDGE_ROLLBACK");
  }), /AI_KNOWLEDGE_ROLLBACK/);
  const [[remaining]] = await direct.execute("SELECT (SELECT COUNT(*) FROM ai_knowledge_entries WHERE entry_id IN (?,?,?,?)) entries, (SELECT COUNT(*) FROM staff WHERE staff_code=?) staff, (SELECT COUNT(*) FROM audit_logs WHERE staff_id=?) audit", [faqId, foodId, storeId, guideId, tag, staffId]);
  assert.deepEqual([remaining.entries, remaining.staff, remaining.audit], [0, 0, 0]);
  console.log("PASS TEST DB synthetic knowledge transaction; independent entries/staff/audit cleanup 0");
} finally {
  delete globalThis.__aiKnowledgeDb;
  delete globalThis.__aiKnowledgePool;
  await pool.end(); await direct.end();
}
