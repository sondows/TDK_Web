import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { decryptOpenAiKey, encryptOpenAiKey, readApiEncryptionKey } from "./openai-key-crypto.ts";

test("API secrets use fresh authenticated AES-256-GCM envelopes", () => {
  const master = randomBytes(32), secret = `sk-test-${"x".repeat(180)}`;
  const a = encryptOpenAiKey(secret, master), b = encryptOpenAiKey(secret, master);
  assert.notEqual(a, b);
  assert.equal(a.includes(secret), false);
  assert.ok(decryptOpenAiKey(a, master) === secret);
  const pieces = a.split(".");
  pieces[3] = `${pieces[3][0] === "A" ? "B" : "A"}${pieces[3].slice(1)}`;
  assert.throws(() => decryptOpenAiKey(pieces.join("."), master));
  assert.throws(() => decryptOpenAiKey(a, randomBytes(32)));
});

test("master key format and version fail closed", () => {
  assert.throws(() => readApiEncryptionKey(""));
  assert.throws(() => readApiEncryptionKey("z".repeat(64)));
  assert.throws(() => readApiEncryptionKey("a".repeat(63)));
  assert.equal(readApiEncryptionKey("a".repeat(64)).length, 32);
  assert.throws(() => decryptOpenAiKey("v2.invalid.invalid.invalid", randomBytes(32)));
});
