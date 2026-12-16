import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.NODE_ENV, "test"); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
process.once("message", async message => {
  const pool = mysql.createPool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", waitForConnections: true, connectionLimit: 2, queueLimit: 0 });
  try {
    assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
    globalThis.__costActualDb = drizzle({ client: pool }); globalThis.__costFixture = message.fixture;
    const { executeStandardMock } = await import("../src/lib/ai-execution.ts"); let calls = 0;
    const result = await executeStandardMock(message.request, async () => { calls++; throw new Error("UNEXPECTED_PROVIDER_CALL"); }, async () => {});
    process.send?.({ status: result.status ?? result.state, actualNanoUsd: result.actualNanoUsd, providerCalls: calls });
  } catch (error) { process.send?.({ error: error instanceof Error ? error.message : "WORKER_FAILED" }); process.exitCode = 1; }
  finally { await pool.end(); process.disconnect?.(); }
});
