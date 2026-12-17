import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { QR_COPY, qrAgeGuidanceText, qrAuthErrorKey, qrText } from "./qr-copy.ts";
const locales = ["ko", "en", "ja", "zh-CN", "zh-TW"];
test("each QR copy key has nonempty translations and matching variables in five languages", () => {
  for (const [key, values] of Object.entries(QR_COPY)) {
    assert.equal(values.length, locales.length, key);
    const vars = value => [...value.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map(match => match[1]).sort();
    for (const value of values) { assert.ok(value.trim(), key); assert.deepEqual(vars(value), vars(values[0]), key); }
    for (const locale of locales) assert.ok(qrText(locale, key));
  }
});

test("webtoon brand name is consistent in all five QR languages", () => {
  assert.deepEqual(QR_COPY.webtoons, ["TDK 웹툰", "TDK Comics", "TDK マンガ", "TDK 漫画", "TDK 漫畫"]);
});

test("dynamic values are inserted without changing the selected language", () => {
  assert.equal(qrText("en", "codeProgress", { count:1 }), "1 of 2 verification digits entered");
  assert.match(qrText("zh-TW", "nextChange", { time:"12:30" }), /12:30/);
});

test("authentication error codes remain distinct and unknown errors have a safe fallback", () => {
  assert.equal(qrAuthErrorKey("CODE_MISMATCH", false), "codeMismatch");
  assert.equal(qrAuthErrorKey("ATTEMPTS_BLOCKED", false), "codeBlocked");
  assert.equal(qrAuthErrorKey("CODE_EXPIRED", false), "codeExpired");
  assert.equal(qrAuthErrorKey("ATTEMPT_EXPIRED", false), "attemptExpired");
  assert.equal(qrAuthErrorKey("ATTEMPT_NOT_REUSABLE", false), "attemptNotReusable");
  assert.equal(qrAuthErrorKey("SESSION_INVALID", false), "sessionInvalid");
  assert.equal(qrAuthErrorKey(null, true), "attemptExpired");
  assert.equal(qrAuthErrorKey("INTERNAL_ERROR", false), "genericError");
});

test("configured age bounds retain their values and arbitrary guidance stays unchanged", () => {
  assert.equal(qrAgeGuidanceText("en", "(13세 이상)"), "(Age 13 and over)");
  assert.equal(qrAgeGuidanceText("zh-TW", "(12세 이하)"), "（12 歲以下）");
  assert.equal(qrAgeGuidanceText("en", "(별도 확인)"), "(별도 확인)");
});

test("QR customer JSX has no directly rendered Korean literals and static copy keys exist", () => {
  const files = [];
  function collect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const name = path.join(directory, entry.name);
      if (entry.isDirectory()) collect(name);
      else if (entry.name.endsWith(".tsx") && entry.name !== "QrDevTestBadge.tsx") files.push(name);
    }
  }
  collect("src/app/qr");
  collect("src/app/qrorder");
  const errors = [];
  for (const file of files) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function inspect(node) {
      const literal = ts.isJsxText(node) ? node.text : ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) ? node.initializer.text : ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression) ? node.expression.text : "";
      // The store's proper name is not a program string.
      if (/[가-힣]/.test(literal) && literal.trim() !== "탑동김치찌개") errors.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${literal.trim()}`);
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "qrText" && node.arguments[1] && ts.isStringLiteral(node.arguments[1]) && !Object.hasOwn(QR_COPY, node.arguments[1].text)) errors.push(`${file}: unknown key ${node.arguments[1].text}`);
      ts.forEachChild(node, inspect);
    }
    inspect(source);
  }
  assert.deepEqual(errors, []);
});
