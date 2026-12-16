import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { getTableConfig } from "drizzle-orm/mysql-core";
import { eq } from "drizzle-orm";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only TDK_POS_TEST is permitted");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
let pool, staffId, categoryId, menuId, entryIds = [];
const tag = `L4_${randomBytes(8).toString("hex")}`;
const tables = ["ai_knowledge_entries", "ai_knowledge_localization_sources", "ai_knowledge_localization_entries", "menus", "menu_categories", "modifier_groups", "modifier_options", "menu_translations", "qr_menu_descriptions", "qr_menu_origin_items", "qr_menu_origin_translations", "menu_localization_sources", "menu_localization_entries", "languages", "ai_models", "ai_model_prices", "system_settings", "staff", "audit_logs"];
async function snapshot() {
  const out = {};
  for (const table of tables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    out[table] = { count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") };
  }
  return out;
}
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  const [[server]] = await direct.query("SELECT VERSION() AS version");
  assert.match(server.version, /mariadb/i);
  console.log(JSON.stringify({ database: "TDK_POS_TEST", version: server.version }));
  const [installed] = await direct.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('ai_knowledge_localization_sources','ai_knowledge_localization_entries')");
  assert.equal(installed.length, 2, "Apply TEST migration before this test");
  before = await snapshot();
  const { db, pool: servicePool } = await import("../src/db/index.ts"); pool = servicePool;
  assert.equal((await pool.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  const schema = await import("../src/db/schema.ts");
  for (const table of [schema.aiKnowledgeLocalizationSources, schema.aiKnowledgeLocalizationEntries]) {
    const expected = getTableConfig(table);
    const [metadata] = await direct.execute("SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [expected.name]);
    assert.equal(metadata[0].ENGINE, "InnoDB"); assert.equal(metadata[0].TABLE_COLLATION, "utf8mb4_unicode_ci");
    const [columns] = await direct.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [expected.name]);
    assert.deepEqual(columns.map(row => row.COLUMN_NAME), expected.columns.map(column => column.name));
    for (const [index, column] of expected.columns.entries()) {
      const normalize = value => value.toLowerCase().replace(/\b(bigint|tinyint)\(\d+\)/g, "$1");
      assert.equal(normalize(columns[index].COLUMN_TYPE), normalize(column.getSQLType()), column.name);
      assert.equal(columns[index].IS_NULLABLE === "NO", column.notNull, column.name);
      if (typeof column.default === "number") assert.equal(Number(columns[index].COLUMN_DEFAULT), column.default, column.name);
      if (column.notNull && column.hasDefault && column.getSQLType() === "datetime") assert.match(columns[index].COLUMN_DEFAULT, /^current_timestamp/i);
      if (/^(?:text|char|varchar)/.test(column.getSQLType())) {
        assert.equal(columns[index].CHARACTER_SET_NAME, "utf8mb4", column.name);
        assert.equal(columns[index].COLLATION_NAME, "utf8mb4_unicode_ci", column.name);
      }
    }
    const [primary] = await direct.execute("SELECT COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='PRIMARY' ORDER BY SEQ_IN_INDEX", [expected.name]);
    assert.deepEqual(primary.map(row => row.COLUMN_NAME), expected.primaryKeys[0].columns.map(column => column.name));
    const [checks] = await direct.execute("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'", [expected.name]);
    assert.deepEqual(checks.map(row => row.CONSTRAINT_NAME).sort(), expected.checks.map(check => check.name).sort());
    const [foreign] = await direct.execute("SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,r.DELETE_RULE FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.REFERENCED_TABLE_NAME IS NOT NULL", [expected.name]);
    assert.ok(foreign.some(row => row.COLUMN_NAME === "entry_id" && row.REFERENCED_TABLE_NAME === "ai_knowledge_entries" && row.DELETE_RULE === "CASCADE"));
    assert.ok(foreign.some(row => row.COLUMN_NAME === "updated_by_staff_id" && row.REFERENCED_TABLE_NAME === "staff" && row.DELETE_RULE === "SET NULL"));
  }
  const knowledge = await import("../src/lib/ai-knowledge.ts");
  const localization = await import("../src/lib/ai-knowledge-localization.ts");
  const [createdStaff] = await db.insert(schema.staff).values({ staffCode: tag, name: tag, role: "MANAGER", isActive: 0, adminEnabled: 0 }).$returningId(); staffId = createdStaff.staffId;
  const [createdCategory] = await db.insert(schema.menuCategories).values({ posName: tag, isActive: 0 }).$returningId(); categoryId = createdCategory.categoryId;
  const [createdMenu] = await db.insert(schema.menus).values({ menuCode: tag, posName: tag, categoryId, price: "1000", isActive: 0, isQrVisible: 0 }).$returningId(); menuId = createdMenu.menuId;
  const locales = ["en", "ja", "zh-CN", "zh-TW"];
  for (const kind of ["STORE", "FOOD", "GUIDE", "FAQ"]) {
    const entry = { kind, category: kind === "STORE" ? "INTRO" : "synthetic", menuId: kind === "FOOD" ? menuId : null,
      title: `${tag} question`, content: "Korean answer", foodDetails: kind === "FOOD" ? { allergyStatus: "UNKNOWN", taste: "매운맛" } : null, enabled: false, sortOrder: 0 };
    const patch = { content: { text: "foreign Korean\nsecond line", revision: 0 }, ...(kind === "FAQ" ? { title: { text: "foreign question", revision: 0 } } : {}), ...(kind === "FOOD" ? { food_taste: { text: "외국인용 매운맛", revision: 0 } } : {}) };
    const { entryId } = await knowledge.saveKnowledge(entry, null, null, staffId, patch); entryIds.push(entryId);
    const translated = { en: "English\nline", ja: "日本語\n二行目", "zh-CN": "简体中文\n第二行", "zh-TW": "繁體中文\n第二行" };
    for (const locale of locales) {
      const current = await localization.readKnowledgeTranslation(entryId, "content", locale);
      assert.equal(current.source, "foreign Korean\nsecond line");
      const saved = await localization.saveKnowledgeTranslation({ entryId, field: "content", locale, text: translated[locale], expectedSourceHash: current.sourceHash, expectedRevision: 0, actorId: staffId, manuallyEdited: true });
      assert.equal(saved.state, "CURRENT");
      assert.equal(saved.translatedText, translated[locale]);
      assert.equal(await localization.readEnabledKnowledgeForLanguage(entryId, "content", locale), null);
      const extraField = kind === "FAQ" ? "title" : kind === "FOOD" ? "food_taste" : null;
      if (extraField) {
        const extra = await localization.readKnowledgeTranslation(entryId, extraField, locale);
        await localization.saveKnowledgeTranslation({ entryId, field: extraField, locale, text: translated[locale], expectedSourceHash: extra.sourceHash, expectedRevision: 0, actorId: staffId, manuallyEdited: true });
        assert.equal((await localization.readKnowledgeTranslation(entryId, extraField, locale)).translatedText, translated[locale]);
      }
    }
    if (kind === "FOOD") {
      const [[food]] = await direct.execute("SELECT food_details FROM ai_knowledge_entries WHERE entry_id=?", [entryId]);
      assert.equal(JSON.parse(food.food_details).allergyStatus, "UNKNOWN");
      assert.equal(JSON.parse(food.food_details).taste, "매운맛");
      assert.equal((await localization.readKnowledgeTranslation(entryId, "food_other", "en")).state, "NO_SOURCE");
    }
    const original = await localization.readKnowledgeTranslation(entryId, "content", "en");
    await assert.rejects(localization.saveKnowledgeTranslation({ entryId, field: "content", locale: "en", text: "auto", expectedSourceHash: original.sourceHash, expectedRevision: original.revision, actorId: staffId, manuallyEdited: false }), /MANUAL_TRANSLATION_PROTECTED/);
    await knowledge.saveKnowledge({ ...entry, enabled: true }, entryId, 0, staffId);
    assert.equal((await localization.readKnowledgeTranslation(entryId, "content", "en")).state, "CURRENT");
    assert.equal(await localization.readEnabledKnowledgeForLanguage(entryId, "content", "en"), translated.en);
    await assert.rejects(knowledge.saveKnowledge({ ...entry, content: "partial update" }, entryId, 1, staffId, { content: { text: "stale", revision: 0 } }), /변경/);
    assert.equal((await direct.execute("SELECT content FROM ai_knowledge_entries WHERE entry_id=?", [entryId]))[0][0].content, "Korean answer");
    await knowledge.saveKnowledge({ ...entry, enabled: true }, entryId, 1, staffId, { content: { text: "", revision: 1 } });
    const cleared = await localization.readKnowledgeTranslation(entryId, "content", "en");
    assert.equal(cleared.source, "Korean answer"); assert.equal(cleared.state, "STALE");
    await assert.rejects(localization.saveKnowledgeTranslation({ entryId, field: "content", locale: "en", text: "stale", expectedSourceHash: original.sourceHash, expectedRevision: original.revision, actorId: staffId, manuallyEdited: true }), /SOURCE_CHANGED/);
    if (kind === "FAQ") assert.equal((await localization.readKnowledgeTranslation(entryId, "title", "en")).source, "foreign question");
    const outcomes = await Promise.allSettled(["first", "second"].map(content => knowledge.saveKnowledge({ ...entry, content }, entryId, 2, staffId)));
    assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
    assert.equal(outcomes.filter(result => result.status === "rejected" && result.reason instanceof knowledge.KnowledgeConflict).length, 1);
  }
  const independentEntry={kind:"STORE",category:"INTRO",menuId:null,title:`${tag} source`,content:"original",foodDetails:null,enabled:false,sortOrder:0};
  const {entryId:independentId}=await knowledge.saveKnowledge(independentEntry,null,null,staffId);entryIds.push(independentId);
  await localization.saveKnowledgeForeignSource(independentId,"content","alternate",0,staffId);
  assert.equal((await localization.readKnowledgeTranslation(independentId,"content","en")).source,"alternate");
  await assert.rejects(localization.saveKnowledgeForeignSource(independentId,"content","stale",0,staffId),/REVISION_CONFLICT/);
  const beforeKoreanEdit=await localization.readKnowledgeTranslation(independentId,"content","en");
  await localization.saveKnowledgeTranslation({entryId:independentId,field:"content",locale:"en",text:"preserved translation",expectedSourceHash:beforeKoreanEdit.sourceHash,expectedRevision:0,actorId:staffId,manuallyEdited:true});
  await knowledge.saveKnowledge({...independentEntry,content:"updated Korean",enabled:true},independentId,0,staffId);
  const afterKoreanEdit=await localization.readKnowledgeTranslation(independentId,"content","en");
  assert.equal(afterKoreanEdit.source,"alternate");assert.equal(afterKoreanEdit.translatedText,"preserved translation");assert.equal(afterKoreanEdit.state,"CURRENT");assert.equal(afterKoreanEdit.sourceRevision,1);
  const raceEntry = { kind: "FAQ", category: "synthetic", menuId: null, title: `${tag} race`, content: "base answer", foodDetails: null, enabled: true, sortOrder: 0 };
  await assert.rejects(knowledge.saveKnowledge({ ...raceEntry, title: `${tag} rollback` }, null, null, staffId, { content: { text: "should roll back", revision: 5 } }), /변경/);
  assert.equal((await direct.execute("SELECT COUNT(*) AS n FROM ai_knowledge_entries WHERE title=? AND created_by_staff_id=?", [`${tag} rollback`, staffId]))[0][0].n, 0);
  const { entryId: raceId } = await knowledge.saveKnowledge(raceEntry, null, null, staffId, { title: { text: "foreign question", revision: 0 }, content: { text: "foreign answer", revision: 0 } });
  entryIds.push(raceId);
  await assert.rejects(db.transaction(async tx => {
    await tx.update(schema.aiKnowledgeEntries).set({ content: "rolled back" }).where(eq(schema.aiKnowledgeEntries.entryId, raceId));
    await localization.saveKnowledgeSourcesInTransaction(tx, raceId, { content: { text: "rolled back source", revision: 1 } }, staffId);
    throw new Error("SYNTHETIC_ROLLBACK_AFTER_SOURCE");
  }), /SYNTHETIC_ROLLBACK_AFTER_SOURCE/);
  assert.equal((await direct.execute("SELECT content FROM ai_knowledge_entries WHERE entry_id=?", [raceId]))[0][0].content, "base answer");
  assert.equal((await localization.readKnowledgeTranslation(raceId, "content", "en")).source, "foreign answer");
  await assert.rejects(localization.readKnowledgeTranslation(raceId, "content", "fr"), /INVALID_TARGET/);
  await assert.rejects(direct.execute("INSERT INTO ai_knowledge_localization_entries (entry_id,field_code,locale_code,translated_text,translation_method) VALUES (?, 'content', 'fr', 'x', 'MANUAL')", [raceId]), error => error?.errno === 4025 && error?.sqlState === "23000");
  const qBefore = await localization.readKnowledgeTranslation(raceId, "title", "en");
  const aBefore = await localization.readKnowledgeTranslation(raceId, "content", "en");
  const qSaved = await localization.saveKnowledgeTranslation({ entryId: raceId, field: "title", locale: "en", text: "Question translation", expectedSourceHash: qBefore.sourceHash, expectedRevision: 0, actorId: staffId, manuallyEdited: true });
  const aSaved = await localization.saveKnowledgeTranslation({ entryId: raceId, field: "content", locale: "en", text: "Answer translation", expectedSourceHash: aBefore.sourceHash, expectedRevision: 0, actorId: staffId, manuallyEdited: true });
  await knowledge.saveKnowledge(raceEntry, raceId, 0, staffId, { title: { text: "changed question", revision: 1 } });
  assert.equal((await localization.readKnowledgeTranslation(raceId, "title", "en")).state, "STALE");
  assert.equal((await localization.readKnowledgeTranslation(raceId, "content", "en")).state, "STALE");
  await assert.rejects(localization.saveKnowledgeTranslation({ entryId: raceId, field: "content", locale: "en", text: "old context", expectedSourceHash: aBefore.sourceHash, expectedRevision: aSaved.revision, actorId: staffId, manuallyEdited: true }), /SOURCE_CHANGED/);
  assert.equal((await localization.readKnowledgeTranslation(raceId, "title", "en")).translatedText, qSaved.translatedText);
  await knowledge.saveKnowledge(raceEntry, raceId, 1, staffId, { title: { text: "", revision: 2 } });
  assert.equal((await localization.readKnowledgeTranslation(raceId, "title", "en")).source, raceEntry.title);
  assert.equal((await localization.readKnowledgeTranslation(raceId, "content", "en")).translatedText, aSaved.translatedText);
  const waitOnParent = async actions => {
    await direct.beginTransaction();
    await direct.execute("SELECT entry_id FROM ai_knowledge_entries WHERE entry_id=? FOR UPDATE", [raceId]);
    let settled = 0;
    const pending = actions.map(action => action().finally(() => { settled++; }));
    const result = Promise.allSettled(pending);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(settled, 0, "both operations must wait for the independent parent lock");
    await direct.commit();
    return result;
  };
  const sourceOutcomes = await waitOnParent(["first source", "second source"].map(text => () => knowledge.saveKnowledge(raceEntry, raceId, 2, staffId, { content: { text, revision: 1 } })));
  assert.equal(sourceOutcomes.filter(row => row.status === "fulfilled").length, 1);
  assert.equal(sourceOutcomes.filter(row => row.status === "rejected" && row.reason instanceof knowledge.KnowledgeConflict).length, 1);
  const translatedBase = await localization.readKnowledgeTranslation(raceId, "content", "ja");
  const translatedOutcomes = await waitOnParent(["first translation", "second translation"].map(text => () => localization.saveKnowledgeTranslation({ entryId: raceId, field: "content", locale: "ja", text, expectedSourceHash: translatedBase.sourceHash, expectedRevision: 0, actorId: staffId, manuallyEdited: true })));
  assert.equal(translatedOutcomes.filter(row => row.status === "fulfilled").length, 1);
  assert.equal(translatedOutcomes.filter(row => row.status === "rejected" && row.reason instanceof localization.KnowledgeLocalizationConflict).length, 1);
  const raceSource = await localization.readKnowledgeTranslation(raceId, "content", "zh-CN");
  const mixed = await waitOnParent([
    () => knowledge.saveKnowledge(raceEntry, raceId, 3, staffId, { content: { text: "new source", revision: 2 } }),
    () => localization.saveKnowledgeTranslation({ entryId: raceId, field: "content", locale: "zh-CN", text: "old translation", expectedSourceHash: raceSource.sourceHash, expectedRevision: 0, actorId: staffId, manuallyEdited: true }),
  ]);
  assert.equal(mixed[0].status, "fulfilled");
  const afterRace = await localization.readKnowledgeTranslation(raceId, "content", "zh-CN");
  assert.equal(afterRace.source, "new source");
  assert.notEqual(afterRace.state, "CURRENT");
  if (mixed[1].status === "rejected") assert.match(String(mixed[1].reason), /SOURCE_CHANGED/);
  else assert.equal(afterRace.state, "STALE");
  assert.equal((await localization.readKnowledgeTranslation(raceId, "content", "ja")).state, "STALE");
  console.log(JSON.stringify({ sourceRace: "PASS", translationRace: "PASS", mixedRace: "PASS", faqIndependence: "PASS", createRollback: "PASS" }));
  console.log(JSON.stringify({ database: "TDK_POS_TEST", service: "PASS", kinds: 4, locales: 4, concurrency: "PASS" }));
} finally {
  await direct.rollback();
  if (staffId) {
    if (entryIds.length) await direct.query(`DELETE FROM ai_knowledge_entries WHERE entry_id IN (${entryIds.map(() => "?").join(",")}) AND created_by_staff_id=?`, [...entryIds, staffId]);
    await direct.execute("DELETE FROM audit_logs WHERE staff_id=?", [staffId]);
    if (menuId) await direct.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [menuId, tag]);
    if (categoryId) await direct.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?", [categoryId, tag]);
    await direct.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    const [[remaining]] = await direct.execute("SELECT (SELECT COUNT(*) FROM ai_knowledge_entries WHERE created_by_staff_id=?) entries, (SELECT COUNT(*) FROM ai_knowledge_localization_sources WHERE updated_by_staff_id=?) sources, (SELECT COUNT(*) FROM ai_knowledge_localization_entries WHERE updated_by_staff_id=?) translations, (SELECT COUNT(*) FROM audit_logs WHERE staff_id=?) audits, (SELECT COUNT(*) FROM staff WHERE staff_code=?) staff", [staffId, staffId, staffId, staffId, tag]);
    assert.ok(Object.values(remaining).every(value => Number(value) === 0));
    assert.deepEqual(await snapshot(), before);
    console.log(JSON.stringify({ syntheticRemaining: 0, protectedHashes: "MATCH" }));
  }
  if (pool) await pool.end();
  await direct.end();
}
