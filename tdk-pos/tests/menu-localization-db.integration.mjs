import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { getTableConfig } from "drizzle-orm/mysql-core";

dotenv.config({ path: ".env.local", quiet: true });
if (process.env.DB_NAME !== "TDK_POS_TEST") throw new Error("Only TDK_POS_TEST is permitted");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const token = `LT_${randomBytes(8).toString("hex")}`;
let connection, independent, pool, staffId, menuId, groupId, optionId, categoryId, originId, baseline;
const protectedTables = ["menus", "menu_categories", "modifier_groups", "modifier_options", "menu_modifier_groups", "menu_images", "menu_translations", "languages", "qr_menu_descriptions", "qr_menu_origin_items", "qr_menu_origin_translations", "menu_localization_sources", "menu_localization_entries", "ai_knowledge_entries", "ai_models", "ai_model_prices", "system_settings"];
async function snapshot(client) {
  const result = {};
  for (const table of protectedTables) {
    const [exists] = await client.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [table]);
    if (!exists.length) { result[table] = null; continue; }
    const [rows] = await client.query(`SELECT * FROM \`${table}\``);
    result[table] = { count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") };
  }
  const [hours] = await client.execute("SELECT setting_key,setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE LEFT(setting_key,?)=?", [12, "qr_business_"]);
  result.business_settings = { count: hours.length, hash: createHash("sha256").update(JSON.stringify(hours.map(row => JSON.stringify(row)).sort())).digest("hex") };
  return result;
}
async function verifySchema(client, tables) {
  for (const table of tables) {
    const expected = getTableConfig(table);
    const [meta] = await client.execute("SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [expected.name]);
    assert.equal(meta.length, 1, expected.name);
    assert.equal(meta[0].ENGINE, "InnoDB");
    assert.equal(meta[0].TABLE_COLLATION, "utf8mb4_unicode_ci");
    const [allColumns] = await client.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLUMN_KEY,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [expected.name]);
    const optionalShort = expected.name === "menu_localization_sources" ? allColumns.find(row => row.COLUMN_NAME === "foreign_korean_short_description") : null;
    if (optionalShort) { assert.equal(optionalShort.COLUMN_TYPE.toLowerCase(), "text"); assert.equal(optionalShort.IS_NULLABLE, "YES"); }
    const columns = allColumns.filter(row => row !== optionalShort);
    assert.deepEqual(columns.map(row => row.COLUMN_NAME), expected.columns.map(column => column.name));
    for (let index = 0; index < columns.length; index++) {
      const [actual, column] = [columns[index], expected.columns[index]];
      const normalizeType = value => value.toLowerCase().replace(/\b(bigint|tinyint)\(\d+\)/g, "$1");
      assert.equal(normalizeType(actual.COLUMN_TYPE), normalizeType(column.getSQLType()), column.name);
      assert.equal(actual.IS_NULLABLE === "NO", column.notNull, column.name);
      assert.equal(actual.COLUMN_KEY === "PRI", column.primary, column.name);
      assert.equal(actual.EXTRA.includes("auto_increment"), Boolean(column.autoIncrement), column.name);
      if (/^(?:text|char|varchar)/.test(column.getSQLType())) {
        assert.equal(actual.CHARACTER_SET_NAME, "utf8mb4", column.name);
        assert.equal(actual.COLLATION_NAME, "utf8mb4_unicode_ci", column.name);
      }
      if (typeof column.default === "number") assert.equal(Number(actual.COLUMN_DEFAULT), column.default, column.name);
      if (column.notNull && column.hasDefault && !column.autoIncrement && column.getSQLType() === "datetime") assert.match(actual.COLUMN_DEFAULT, /^current_timestamp/i);
      if (column.notNull && !column.hasDefault) assert.equal(actual.COLUMN_DEFAULT, null, column.name);
      if (!column.notNull && !column.hasDefault) assert.ok(actual.COLUMN_DEFAULT === null || actual.COLUMN_DEFAULT === "NULL", column.name);
    }
    const [indexes] = await client.execute("SELECT INDEX_NAME,NON_UNIQUE,COLUMN_NAME,SEQ_IN_INDEX FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX", [expected.name]);
    for (const index of expected.indexes) {
      const actual = indexes.filter(row => row.INDEX_NAME === index.config.name);
      assert.ok(actual.length > 0, index.config.name);
      assert.deepEqual(actual.map(row => row.COLUMN_NAME), index.config.columns.map(column => column.name));
      assert.ok(actual.every(row => row.NON_UNIQUE === (index.config.unique ? 0 : 1)), index.config.name);
    }
    const [foreign] = await client.execute("SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,r.DELETE_RULE FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.REFERENCED_TABLE_NAME IS NOT NULL", [expected.name]);
    assert.equal(foreign.length, expected.foreignKeys.length, expected.name);
    for (const key of expected.foreignKeys) {
      const ref = key.reference();
      assert.ok(foreign.some(row => row.COLUMN_NAME === ref.columns[0].name && row.REFERENCED_TABLE_NAME === getTableConfig(ref.foreignTable).name && row.REFERENCED_COLUMN_NAME === ref.foreignColumns[0].name && row.DELETE_RULE.toLowerCase() === key.onDelete), ref.columns[0].name);
    }
    const [checks] = await client.execute("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'", [expected.name]);
    assert.deepEqual(checks.map(row => row.CONSTRAINT_NAME).sort(), expected.checks.map(check => check.name).sort());
  }
}
try {
  connection = await mysql.createConnection(options);
  independent = await mysql.createConnection(options);
  for (const client of [connection, independent]) {
    const [rows] = await client.query("SELECT DATABASE() AS db");
    assert.equal(rows[0].db, "TDK_POS_TEST");
  }
  const [tables] = await connection.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?, ?)", ["menu_localization_sources", "menu_localization_entries"]);
  assert.equal(tables.length, 2, "TEST schema must be installed first");
  baseline = await snapshot(independent);

  const service = await import("../src/lib/menu-localization.ts");
  const schema = await import("../src/db/schema.ts");
  await verifySchema(independent, [schema.menuLocalizationSources, schema.menuLocalizationEntries]);
  const database = await import("../src/db/index.ts");
  ({ pool } = database);
  const [existingTranslations] = await independent.execute("SELECT t.menu_id,t.name FROM menu_translations t JOIN menus m ON m.menu_id=t.menu_id WHERE t.language_code='en' AND NOT EXISTS (SELECT 1 FROM menu_localization_entries n WHERE n.menu_id=t.menu_id AND n.field_code='name' AND n.locale_code='en') ORDER BY t.menu_id LIMIT 1");
  if (existingTranslations.length) {
    const legacy = await service.readLocalizedField({ kind:"MENU", id:Number(existingTranslations[0].menu_id), field:"name" }, "en");
    assert.equal(legacy.translatedText, existingTranslations[0].name);
    assert.equal(legacy.state, "LEGACY_UNVERIFIED");
  }
  let result;
  [result] = await connection.execute("INSERT INTO staff (staff_code,name,role,is_active) VALUES (?,?,'STAFF',0)", [token, token]);
  staffId = Number(result.insertId);
  [result] = await connection.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,0)", [token]);
  categoryId = Number(result.insertId);
  [result] = await connection.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)", [token, `${token} menu`, categoryId]);
  menuId = Number(result.insertId);
  [result] = await connection.execute("INSERT INTO modifier_groups (pos_name,is_active) VALUES (?,0)", [`${token} group`]);
  groupId = Number(result.insertId);
  [result] = await connection.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,qr_description,is_active) VALUES (?,?,?,0)", [groupId, `${token} option`, "option details"]);
  optionId = Number(result.insertId);
  [result] = await connection.execute("INSERT INTO qr_menu_origin_items (menu_id) VALUES (?)", [menuId]);
  originId = Number(result.insertId);
  await connection.execute("INSERT INTO qr_menu_origin_translations (origin_id,locale_code,ingredient_name,origin_text) VALUES (?,'ko',?,?)", [originId, "ingredient", "origin"]);
  await connection.execute("INSERT INTO qr_menu_origin_translations (origin_id,locale_code,ingredient_name,origin_text) VALUES (?,'ja',?,?)", [originId, "既存の材料", "既存の原産地"]);
  await connection.execute("INSERT INTO qr_menu_descriptions (menu_id,locale_code,short_description,detail_description,origin_description) VALUES (?,'ko',?,?,?)", [menuId, "short", "customer description", "origin"]);
  await connection.execute("INSERT INTO qr_menu_descriptions (menu_id,locale_code,short_description,detail_description,origin_description) VALUES (?,'ja',?,?,?)", [menuId, "既存短文", "既存説明", "既存原産地"]);
  await connection.execute("INSERT INTO menu_translations (menu_id,language_code,name,description) VALUES (?,'en',?,?)", [menuId, "legacy name", "legacy description"]);
  const menuTarget = { kind: "MENU", id: menuId, field: "detail" };
  let source = await service.getMenuLocalizationSource(menuId);
  assert.equal(source.selectedSource.text, "customer description");
  await connection.execute("UPDATE qr_menu_descriptions SET detail_description='' WHERE menu_id=? AND locale_code='ko'", [menuId]);
  assert.equal((await service.getMenuLocalizationSource(menuId)).selectedSource.kind, "NONE");
  assert.equal((await service.readLocalizedField(menuTarget, "zh-TW")).state, "NO_SOURCE");
  await connection.execute("UPDATE qr_menu_descriptions SET detail_description=? WHERE menu_id=? AND locale_code='ko'", ["customer description", menuId]);
  assert.equal((await service.readLocalizedField({ kind:"MENU", id:menuId, field:"name" }, "en")).state, "LEGACY_UNVERIFIED");
  assert.equal((await service.readLocalizedField(menuTarget, "en")).translatedText, "legacy description");
  assert.equal((await service.readLocalizedField(menuTarget, "ja")).state, "LEGACY_UNVERIFIED");
  const legacyOrigin = await service.readLocalizedField({ kind:"ORIGIN", id:originId, field:"origin" }, "ja");
  assert.equal(legacyOrigin.state, "LEGACY_UNVERIFIED");
  assert.equal(legacyOrigin.translatedText, "既存の原産地");
  assert.equal((await service.readLocalizedField(menuTarget, "zh-TW")).state, "UNTRANSLATED");
  // A menu write and its localization source are one transaction; a stale revision
  // must roll back even a preceding menu update.
  const { eq } = await import("drizzle-orm");
  await assert.rejects(database.db.transaction(async tx => {
    await tx.update(schema.menus).set({ posName: `${token} rollback` }).where(eq(schema.menus.menuId, menuId));
    await service.saveMenuLocalizationSourceInTransaction(tx, menuId, "stale", 9, staffId);
  }), /REVISION_CONFLICT/);
  const [rolledBack] = await independent.execute("SELECT pos_name FROM menus WHERE menu_id=?", [menuId]);
  assert.equal(rolledBack[0].pos_name, `${token} menu`);
  await assert.rejects(database.db.transaction(async tx => {
    await service.saveMenuLocalizationSourceInTransaction(tx, menuId, "rolled back source", 0, staffId);
    throw new Error("SYNTHETIC_ROLLBACK");
  }), /SYNTHETIC_ROLLBACK/);
  assert.equal((await service.getMenuLocalizationSource(menuId)).foreignKoreanDescription, null);
  source = await service.saveMenuLocalizationSource(menuId, "foreign Korean\nsecond line", 0, staffId);
  assert.equal(source.revision, 1);
  assert.equal(source.customerDescription, "customer description");
  assert.equal((await service.saveMenuLocalizationSource(menuId, undefined, 0, staffId)).revision, 1);
  await assert.rejects(service.saveMenuLocalizationSource(menuId, "conflict", 0, staffId), /REVISION_CONFLICT/);
  await assert.rejects(service.saveLocalizedField({ target:menuTarget, locale:"en", text:"new", expectedSourceHash:source.sourceHash, staffId, manuallyEdited:false }), /LEGACY_TRANSLATION_PROTECTED/);
  const translations = { en:"English, text.\nSecond line!", ja:"日本語の説明\n二行目", "zh-CN":"简体中文\n第二行", "zh-TW":"繁體中文\n第二行" };
  for (const [locale, text] of Object.entries(translations)) {
    await service.saveLocalizedField({ target:menuTarget, locale, text, expectedSourceHash:source.sourceHash, staffId, manuallyEdited:true });
    const saved = await service.readLocalizedField(menuTarget, locale);
    assert.equal(saved.state, "CURRENT");
    assert.equal(saved.translatedText, text);
  }
  await assert.rejects(service.saveLocalizedField({target:menuTarget,locale:"en",text:"conflict",expectedSourceHash:source.sourceHash,expectedText:"older",staffId,manuallyEdited:true}),/TRANSLATION_CHANGED/);
  assert.equal((await service.readLocalizedField(menuTarget,"en")).translatedText,translations.en);
  const { loadQrMenuTranslations } = await import("../src/lib/qr-menu-translations-server.ts");
  const catalog = { categories: [{ categoryId, name: token }], menus: [{ menuId, name: `${token} menu` }],
    modifierGroups: [{ modifierGroupId: groupId, modifierOptionId: optionId }] };
  for (const target of [{ kind:"MENU", id:menuId, field:"name" }, { kind:"MENU", id:menuId, field:"origin" },
    { kind:"CATEGORY", id:categoryId, field:"name" }, { kind:"GROUP", id:groupId, field:"name" },
    { kind:"OPTION", id:optionId, field:"name" }, { kind:"OPTION", id:optionId, field:"description" }]) {
    const current = await service.readLocalizedField(target, "ja");
    await service.saveLocalizedField({ target, locale:"ja", text:`verified ${target.kind} ${target.field}`, expectedSourceHash:current.sourceHash, staffId, manuallyEdited:true, allowManualOverwrite:true });
  }
  const publicTexts = await loadQrMenuTranslations(catalog);
  assert.equal(publicTexts[`M:${menuId}:detail`]["zh-CN"], translations["zh-CN"]);
  assert.equal(publicTexts[`M:${menuId}:detail`]["zh-TW"], translations["zh-TW"]);
  assert.equal(publicTexts[`M:${menuId}:origin`].ja, "verified MENU origin");
  assert.equal(publicTexts[`C:${categoryId}:name`].ja, "verified CATEGORY name");
  assert.equal(publicTexts[`G:${groupId}:name`].ja, "verified GROUP name");
  assert.equal(publicTexts[`O:${optionId}:description`].ja, "verified OPTION description");
  assert.doesNotMatch(JSON.stringify(publicTexts), /sourceHash|revision|staffId|foreign Korean/);
  const optionTargets = [{ kind:"GROUP", id:groupId, field:"name" }, { kind:"OPTION", id:optionId, field:"name" }, { kind:"OPTION", id:optionId, field:"description" }];
  const originalOptionTranslations = ["Add-ons", "Mild", "A gentle choice"];
  for (let index=0; index<optionTargets.length; index++) {
    const current = await service.readLocalizedField(optionTargets[index], "en");
    await service.saveLocalizedField({target:optionTargets[index],locale:"en",text:originalOptionTranslations[index],expectedSourceHash:current.sourceHash,staffId,manuallyEdited:true});
  }
  await connection.execute("UPDATE modifier_groups SET pos_name=? WHERE modifier_group_id=?", [`${token} group updated`, groupId]);
  await connection.execute("UPDATE modifier_options SET pos_name=?,qr_description=? WHERE modifier_option_id=?", [`${token} option updated`, "updated QR help", optionId]);
  const staleOptionTranslations = await Promise.all(optionTargets.map(target=>service.readLocalizedField(target,"en")));
  assert.ok(staleOptionTranslations.every(row=>row.state==="STALE"));
  assert.deepEqual(staleOptionTranslations.map(row=>row.translatedText),originalOptionTranslations);
  const batch = staleOptionTranslations.map((row,index)=>({target:optionTargets[index],locale:"en",text:row.translatedText,expectedSourceHash:row.sourceHash,expectedText:row.translatedText,staffId,manuallyEdited:true}));
  await assert.rejects(service.saveLocalizedFields(batch.map((edit,index)=>index===2?{...edit,expectedText:"concurrent edit"}:edit)),/TRANSLATION_CHANGED/);
  assert.ok((await Promise.all(optionTargets.map(target=>service.readLocalizedField(target,"en")))).every(row=>row.state==="STALE"),"failed batch must retain every stale marker");
  await service.saveLocalizedFields(batch);
  const currentOptionTranslations = await Promise.all(optionTargets.map(target=>service.readLocalizedField(target,"en")));
  assert.ok(currentOptionTranslations.every(row=>row.state==="CURRENT"));
  assert.deepEqual(currentOptionTranslations.map(row=>row.translatedText),originalOptionTranslations,"confirmation must preserve existing translations");
  const refreshedPublicTexts = await loadQrMenuTranslations(catalog);
  assert.equal(refreshedPublicTexts[`G:${groupId}:name`].en, originalOptionTranslations[0]);
  assert.equal(refreshedPublicTexts[`O:${optionId}:name`].en, originalOptionTranslations[1]);
  assert.equal(refreshedPublicTexts[`O:${optionId}:description`].en, originalOptionTranslations[2]);
  await connection.execute("UPDATE qr_menu_descriptions SET origin_description=NULL WHERE menu_id=? AND locale_code='ko'", [menuId]);
  for (const field of ["ingredient", "origin"]) {
    const target = { kind:"ORIGIN", id:originId, field };
    const current = await service.readLocalizedField(target, "ja");
    await service.saveLocalizedField({ target, locale:"ja", text:`verified ${field}`, expectedSourceHash:current.sourceHash, staffId, manuallyEdited:true });
  }
  assert.equal((await loadQrMenuTranslations(catalog))[`M:${menuId}:origin`].ja, "verified ingredient: verified origin");
  await connection.execute("UPDATE qr_menu_origin_translations SET origin_text=? WHERE origin_id=? AND locale_code='ko'", ["changed origin", originId]);
  assert.equal((await loadQrMenuTranslations(catalog))[`M:${menuId}:origin`], undefined);
  await connection.execute("UPDATE qr_menu_origin_translations SET origin_text=? WHERE origin_id=? AND locale_code='ko'", ["origin", originId]);
  await connection.execute("UPDATE qr_menu_descriptions SET origin_description=? WHERE menu_id=? AND locale_code='ko'", ["origin", menuId]);
  // mysql2 maps MariaDB's CHECK error 4025 to an unrelated symbolic MySQL name.
  const constraintError = error => error?.errno === 4025 && error?.sqlState === "23000";
  await assert.rejects(connection.execute("INSERT INTO menu_localization_entries (field_code,locale_code,translated_text) VALUES ('name','en','invalid')"), constraintError);
  await assert.rejects(connection.execute("INSERT INTO menu_localization_entries (menu_id,category_id,field_code,locale_code,translated_text) VALUES (?,?,'name','en','invalid')", [menuId, categoryId]), constraintError);
  await assert.rejects(connection.execute("INSERT INTO menu_localization_entries (menu_id,field_code,locale_code,translated_text) VALUES (?,'name','fr','invalid')", [menuId]), constraintError);
  await assert.rejects(connection.execute("INSERT INTO menu_localization_entries (menu_id,field_code,locale_code,translated_text) VALUES (0,'name','en','invalid')"), error => error?.code === "ER_NO_REFERENCED_ROW_2");
  await assert.rejects(connection.execute("INSERT INTO menu_localization_entries (menu_id,field_code,locale_code,translated_text) VALUES (?,'name','en',NULL)", [menuId]), error => error?.code === "ER_BAD_NULL_ERROR");
  await assert.rejects(service.readLocalizedField({ kind:"MENU", id:menuId, field:"unsupported" }, "en"), /INVALID_LOCALIZATION_INPUT/);
  await assert.rejects(service.readLocalizedField({ kind:"MENU", id:menuId, field:"name" }, "zh-tw"), /INVALID_LOCALIZATION_INPUT/);
  const nonexistentId = Number.MAX_SAFE_INTEGER;
  const [noMenu] = await connection.execute("SELECT COUNT(*) AS n FROM menus WHERE menu_id=?", [nonexistentId]);
  assert.equal(Number(noMenu[0].n), 0);
  await assert.rejects(service.readLocalizedField({ kind:"MENU", id:nonexistentId, field:"name" }, "en"), /LOCALIZATION_TARGET_NOT_FOUND/);
  await assert.rejects(service.saveLocalizedField({ target:menuTarget, locale:"en", text:"x".repeat(10001), expectedSourceHash:source.sourceHash, staffId, manuallyEdited:true }), /INVALID_LOCALIZATION_INPUT/);
  await assert.rejects(connection.execute("INSERT INTO menu_localization_entries (menu_id,field_code,locale_code,translated_text) VALUES (?,'detail','ja','duplicate')", [menuId]), error => error?.code === "ER_DUP_ENTRY");
  await assert.rejects(service.saveLocalizedField({ target:menuTarget, locale:"ja", text:"overwrite", expectedSourceHash:source.sourceHash, staffId, manuallyEdited:false }), /MANUAL_TRANSLATION_PROTECTED/);
  // The synthetic category remains inactive and the menu remains hidden from QR.
  await connection.execute("UPDATE menus SET price=2000,is_active=1,sort_order=77 WHERE menu_id=?", [menuId]);
  await connection.execute("INSERT INTO menu_images (menu_id,image_type,image_url,is_active) VALUES (?,'OTHER',?,0)", [menuId, `/synthetic/${token}.png`]);
  await connection.execute("UPDATE qr_menu_descriptions SET detail_description=? WHERE menu_id=? AND locale_code='ko'", ["changed customer description", menuId]);
  assert.equal((await service.readLocalizedField(menuTarget, "ja")).state, "CURRENT");
  await connection.execute("UPDATE menus SET is_active=0 WHERE menu_id=?", [menuId]);
  await service.saveMenuLocalizationSource(menuId, null, 1, staffId);
  assert.equal((await service.readLocalizedField(menuTarget, "ja")).state, "STALE");
  assert.equal((await loadQrMenuTranslations(catalog))[`M:${menuId}:detail`], undefined);
  for (const [locale, text] of Object.entries(translations)) assert.equal((await service.readLocalizedField(menuTarget, locale)).translatedText, text);
  await assert.rejects(service.saveLocalizedField({ target:menuTarget, locale:"ja", text:"stale", expectedSourceHash:source.sourceHash, staffId, manuallyEdited:true }), /SOURCE_CHANGED/);
  const targets = [
    { target:{ kind:"MENU", id:menuId, field:"name" }, query:"UPDATE menus SET pos_name=? WHERE menu_id=?", values:[`${token} renamed`, menuId] },
    { target:{ kind:"CATEGORY", id:categoryId, field:"name" }, query:"UPDATE menu_categories SET pos_name=? WHERE category_id=?", values:[`${token} renamed`, categoryId] },
    { target:{ kind:"GROUP", id:groupId, field:"name" }, query:"UPDATE modifier_groups SET pos_name=? WHERE modifier_group_id=?", values:[`${token} group renamed`, groupId] },
    { target:{ kind:"OPTION", id:optionId, field:"name" }, query:"UPDATE modifier_options SET pos_name=? WHERE modifier_option_id=?", values:[`${token} option renamed`, optionId] },
    { target:{ kind:"OPTION", id:optionId, field:"description" }, query:"UPDATE modifier_options SET qr_description=? WHERE modifier_option_id=?", values:["updated option details", optionId] },
    { target:{ kind:"ORIGIN", id:originId, field:"origin" }, query:"UPDATE qr_menu_origin_translations SET origin_text=? WHERE origin_id=? AND locale_code='ko'", values:["updated origin", originId] },
  ];
  for (const { target, query, values } of targets) {
    const before = await service.readLocalizedField(target, "zh-TW");
    for (const [locale, text] of Object.entries(translations)) {
      await service.saveLocalizedField({ target, locale, text, expectedSourceHash:before.sourceHash, staffId, manuallyEdited:true, allowManualOverwrite:true });
      const actual = await service.readLocalizedField(target, locale);
      assert.equal(actual.state, "CURRENT");
      assert.equal(actual.translatedText, text);
    }
    await service.saveLocalizedField({ target, locale:"ja", text:"日本語修正", expectedSourceHash:before.sourceHash, staffId, manuallyEdited:true });
    assert.equal((await service.readLocalizedField(target, "zh-CN")).translatedText, translations["zh-CN"]);
    assert.equal((await service.readLocalizedField(target, "zh-TW")).translatedText, translations["zh-TW"]);
    if (target.kind === "OPTION") {
      await connection.execute("UPDATE modifier_options SET price_delta=333,sort_order=77 WHERE modifier_option_id=?", [optionId]);
      assert.equal((await service.readLocalizedField(target, "ja")).state, "CURRENT");
    }
    await connection.execute(query, values);
    for (const locale of Object.keys(translations)) assert.equal((await service.readLocalizedField(target, locale)).state, "STALE");
  }
  const [legacyDescription] = await connection.execute("SELECT detail_description FROM qr_menu_descriptions WHERE menu_id=? AND locale_code='ja'", [menuId]);
  const [legacyOriginRow] = await connection.execute("SELECT origin_text FROM qr_menu_origin_translations WHERE origin_id=? AND locale_code='ja'", [originId]);
  assert.equal(legacyDescription[0].detail_description, "既存説明");
  assert.equal(legacyOriginRow[0].origin_text, "既存の原産地");
  await connection.beginTransaction();
  await connection.execute("SELECT menu_id FROM menus WHERE menu_id=? FOR UPDATE", [menuId]);
  let finished = 0;
  const attempts = ["parallel first", "parallel second"].map(value => service.saveMenuLocalizationSource(menuId, value, 2, staffId).finally(() => { finished += 1; }));
  const settledPromise = Promise.allSettled(attempts);
  await new Promise(resolve => setTimeout(resolve, 300));
  const waitedForLock = finished === 0;
  await connection.commit();
  const outcomes = await settledPromise;
  assert.equal(waitedForLock, true);
  assert.equal(outcomes.filter(outcome => outcome.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter(outcome => outcome.status === "rejected" && /REVISION_CONFLICT/.test(String(outcome.reason))).length, 1);
  const winner = outcomes.find(outcome => outcome.status === "fulfilled").value;
  const storedWinner = await service.getMenuLocalizationSource(menuId);
  assert.equal(storedWinner.revision, 3);
  assert.equal(storedWinner.foreignKoreanDescription, winner.foreignKoreanDescription);
  const maxSource = "가".repeat(10000);
  assert.equal((await service.saveMenuLocalizationSource(menuId, maxSource, 3, staffId)).foreignKoreanDescription, maxSource);
  await assert.rejects(service.saveMenuLocalizationSource(menuId, "가".repeat(10001), 4, staffId), /INVALID_TRANSLATION_SOURCE/);
  assert.equal((await service.saveMenuLocalizationSource(menuId, "   \n", 4, staffId)).foreignKoreanDescription, null);
  assert.equal((await service.saveMenuLocalizationSource(menuId, "", 5, staffId)).revision, 5);
  console.log(JSON.stringify({ database:"TDK_POS_TEST", schema:"PASS", serviceTests:"PASS", languages:4, legacyExistingChecked: existingTranslations.length > 0 }));
} finally {
  if (connection) {
    if (menuId) await connection.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [menuId, token]);
    if (optionId) await connection.execute("DELETE FROM modifier_options WHERE modifier_option_id=? AND pos_name IN (?,?)", [optionId, `${token} option`, `${token} option renamed`]);
    if (groupId) await connection.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND pos_name IN (?,?)", [groupId, `${token} group`, `${token} group renamed`]);
    if (categoryId) await connection.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name IN (?,?)", [categoryId, token, `${token} renamed`]);
    if (staffId) await connection.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, token]);
  }
  if (independent) {
    for (const [table, column, id] of [["menus","menu_id",menuId], ["menu_images","menu_id",menuId], ["menu_translations","menu_id",menuId], ["qr_menu_descriptions","menu_id",menuId], ["staff","staff_id",staffId], ["audit_logs","staff_id",staffId], ["modifier_groups","modifier_group_id",groupId], ["modifier_options","modifier_option_id",optionId], ["menu_categories","category_id",categoryId], ["qr_menu_origin_items","origin_id",originId], ["qr_menu_origin_translations","origin_id",originId], ["menu_localization_sources","menu_id",menuId], ["menu_localization_entries","menu_id",menuId], ["menu_localization_entries","category_id",categoryId], ["menu_localization_entries","modifier_group_id",groupId], ["menu_localization_entries","modifier_option_id",optionId], ["menu_localization_entries","origin_id",originId]]) {
      if (!id) continue;
      const [rows] = await independent.execute(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column}=?`, [id]);
      assert.equal(Number(rows[0].n), 0, `${table}.${column} synthetic rows remain`);
    }
    console.log(JSON.stringify({ syntheticRemaining:0 }));
    if (baseline) {
      const after = await snapshot(independent);
      const changed = Object.keys(baseline).filter(key => JSON.stringify(baseline[key]) !== JSON.stringify(after[key]));
      console.log(JSON.stringify({ baseline, changed }));
      assert.deepEqual(changed, [], "Protected data changed during the test; do not restore automatically");
    }
  }
  if (pool) await pool.end();
  if (connection) await connection.end();
  if (independent) await independent.end();
}
