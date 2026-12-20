import assert from "node:assert/strict";
import test from "node:test";
import { saveMenuTranslationImport, saveMenuTranslations } from "./localization-client.ts";

const row = (translatedText = null, sourceHash = "source", state = translatedText ? "CURRENT" : "UNTRANSLATED") =>
  ({ translatedText, sourceHash, state });
const edit = (index, locale, text, baseline = row()) => ({ index, locale, text, baseline });

test("saves changed languages in order and reports only those verified by a fresh read", async () => {
  const edits = [edit(0, "en", "English"), edit(1, "ja", "日本語"), edit(3, "zh-TW", "繁體")];
  const rows = [row(), row(), row("简体"), row()];
  const writes = [];
  const load = async () => ({ translations: [...rows] });
  const result = await saveMenuTranslations(edits, load, async change => {
    writes.push(change.locale);
    if (change.locale === "ja") throw new Error("일시 실패");
    rows[change.index] = row(change.text);
  });
  assert.deepEqual(writes, ["en", "ja", "zh-TW"]);
  assert.deepEqual(result, [{ index: 0, row: row("English") }, { index: 1, error: "일시 실패" }, { index: 3, row: row("繁體") }]);
  assert.deepEqual(rows[2], row("简体"));
});

test("retry recognizes a committed write after an unavailable read without sending it again", async () => {
  const change = edit(0, "en", "English");
  let reads = 0;
  let stored = row();
  const first = await saveMenuTranslations([change], async () => {
    if (++reads === 2) throw new Error("offline");
    return { translations: [stored] };
  }, async () => { stored = row(change.text); });
  assert.match(first[0].error, /재조회 실패/);
  const retry = await saveMenuTranslations([change], async () => ({ translations: [stored] }), async () => assert.fail("duplicate POST"));
  assert.deepEqual(retry, [{ index: 0, row: stored }]);
});

test("a changed source or a conflicting stored translation is protected on retry", async () => {
  const edits = [edit(0, "en", "English", row("Old")), edit(1, "ja", "日本語")];
  const results = await saveMenuTranslations(edits, async () => ({ translations: [row("Edited elsewhere"), row(null, "new-source")] }),
    async () => assert.fail("conflicting draft must not be sent"));
  assert.equal(results.length, 2);
  results.forEach(result => assert.match(result.error, /변경되었습니다/));
});

test("validates skipped blanks and does not count a successful POST with mismatched readback", async () => {
  const edits = [{ ...edit(0, "en", "", row("Keep English")), validationError: "빈 번역" }, edit(1, "ja", "日本語")];
  const writes = [];
  const result = await saveMenuTranslations(edits, async () => ({ translations: [row("Keep English"), row()] }),
    async edit => writes.push(edit.locale));
  assert.deepEqual(writes, ["ja"]);
  assert.deepEqual(result, [{ index: 0, error: "빈 번역" }, { index: 1, error: "재조회 결과가 입력값과 일치하지 않습니다." }]);
});

test("also verifies a POST with a lost response when the intended value is stored", async () => {
  const change = edit(0, "en", "English");
  let stored = row();
  const result = await saveMenuTranslations([change], async () => ({ translations: [stored] }), async () => {
    stored = row(change.text);
    throw new Error("response lost");
  });
  assert.deepEqual(result, [{ index: 0, row: stored }]);
});

const importEdits = [edit(0, "en", "English"), edit(1, "ja", "日本語"), edit(2, "zh-CN", "简体"), edit(3, "zh-TW", "繁體")];

test("bulk import verifies all four together and avoids a duplicate write on retry", async () => {
  let stored = importEdits.map(() => row());
  let writes = 0;
  const load = async () => ({ translations: stored });
  const write = async edits => { writes++; stored = edits.map(edit => row(edit.text)); throw new Error("response lost"); };
  assert.equal((await saveMenuTranslationImport(importEdits, load, write)).saved, true);
  assert.equal((await saveMenuTranslationImport(importEdits, load, write)).saved, false);
  assert.equal(writes, 1);
});

test("bulk import detects a conflict before writing and never reports a partial readback as success", async () => {
  const conflicting = { translations: [row(), row(), row(), row("Edited elsewhere")] };
  await assert.rejects(saveMenuTranslationImport(importEdits, async () => conflicting, async () => assert.fail("conflicting import must not be sent")), error => error.latest === conflicting);
  let stored = { translations: importEdits.map(() => row()) };
  await assert.rejects(saveMenuTranslationImport(importEdits, async () => stored, async () => {
    stored = { translations: [row("English"), row(), row(), row()] };
  }), /재조회 결과/);
});

test("same text with a stale source snapshot still requires a verified batch write", async () => {
  const edits = importEdits.map(change => ({ ...change, baseline: row(change.text, "source", "STALE") }));
  let stored = edits.map(change => change.baseline);
  let writes = 0;
  const result = await saveMenuTranslationImport(edits, async () => ({ translations: stored }), async () => {
    writes++; stored = edits.map(change => row(change.text));
  });
  assert.equal(result.saved, true);
  assert.equal(writes, 1);
});
