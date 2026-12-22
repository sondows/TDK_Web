import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const hash = text => createHash("sha256").update(text).digest("hex");
const snapshot = async table => {
  const [rows] = await connection.query(`SELECT * FROM \`${table}\``);
  return hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort()));
};
try {
  assert.equal((await connection.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  const before = await Promise.all([snapshot("ai_usage_requests"), snapshot("ai_conversation_turns")]);
  const suffix = randomBytes(20).toString("hex");
  const owner = { type: "TABLE", subjectId: 2000000000 + randomBytes(4).readUInt32BE() % 1000000000 };
  const requestId = `s3test_${suffix}`, conversationId = `conversation_${suffix}`;
  await connection.beginTransaction();
  try {
    await connection.execute(`INSERT INTO ai_usage_requests (request_id,idempotency_hash,subject_hash,fingerprint,model_id,purpose,price_version,state,created_at,access_type)
      VALUES (?,?,?,?,?, 'ORDER',1,'SUCCEEDED',UTC_TIMESTAMP(6),'TABLE')`,
    [requestId, hash(`idem:${suffix}`), hash(`ai-assistant:TABLE:${owner.subjectId}`), hash(`fingerprint:${suffix}`), "synthetic-model"]);
    globalThis.__tdkonMysqlPool = {
      execute: connection.execute.bind(connection),
      getConnection: async () => ({
        execute: connection.execute.bind(connection),
        beginTransaction: () => connection.query("SAVEPOINT ai_conversation_test"),
        commit: () => connection.query("RELEASE SAVEPOINT ai_conversation_test"),
        rollback: () => connection.query("ROLLBACK TO SAVEPOINT ai_conversation_test"),
        release: () => {},
      }),
    };
    register("./ai-model-management-test-loader.mjs", import.meta.url);
    const { saveAiTurn, loadRecentAiTurns } = await import("../src/lib/ai-conversation-store.ts");
    const answer = "가".repeat(20001);
    await saveAiTurn(owner, { requestId, conversationId, question: "synthetic question", answer });
    assert.deepEqual(await loadRecentAiTurns(owner, conversationId, 5), [{ question: "synthetic question", answer }]);
    assert.deepEqual(await loadRecentAiTurns({ type: "EXTERNAL", subjectId: owner.subjectId }, conversationId, 5), []);
    await assert.rejects(saveAiTurn(owner, { requestId, conversationId, question: "again", answer: "again" }), /Duplicate entry/i);
  } finally { await connection.rollback(); }
  assert.deepEqual(await Promise.all([snapshot("ai_usage_requests"), snapshot("ai_conversation_turns")]), before);
  console.log("PASS actual TEST DB table: owner-scoped store, duplicate rejection, rollback and data hashes");
} finally { await connection.end(); }
