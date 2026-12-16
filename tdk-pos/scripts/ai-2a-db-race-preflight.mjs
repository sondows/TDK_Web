import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { assertTestConnection, snapshotDigest } from "./ai-2a-db-race-guard.mjs";

const args = process.argv.slice(2);
if (args.length !== 1 || !["--preflight", "--run"].includes(args[0])) {
  console.error("사용법: node scripts/ai-2a-db-race-preflight.mjs --preflight | --run");
  process.exitCode = 2;
} else if (args[0] === "--run") {
  // No DB connection or write is allowed while recovery and race phases are incomplete.
  console.error("실행 차단: 세 DB 경합과 충돌 안전 복구가 아직 구현·검증되지 않았습니다. DB에 연결하지 않았습니다.");
  console.error("API 키 A/B: SKIPPED | 상한 경합 A: SKIPPED | 상한 경합 B: SKIPPED | 관리자 경합: SKIPPED | 전체: 미완료");
  process.exitCode = 2;
} else {
  let connection;
  try {
    dotenv.config({ path: ".env.local", quiet: true });
    if (process.env.DB_NAME !== "TDK_POS_TEST") throw new Error("환경 설정의 DB_NAME이 TDK_POS_TEST가 아닙니다.");
    const port = Number(process.env.DB_PORT ?? 3306);
    if (!process.env.DB_HOST || !process.env.DB_USER || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("DB 호스트, 포트 또는 계정 설정을 확인해 주세요.");
    }
    connection = await mysql.createConnection({ host: process.env.DB_HOST, port, user: process.env.DB_USER,
      password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", dateStrings: true, connectTimeout: 10000 });
    await connection.query("SET TRANSACTION READ ONLY");
    await connection.beginTransaction();
    const [[server]] = await connection.query("SELECT DATABASE() AS db, @@hostname AS host, @@port AS port");
    assertTestConnection(process.env.DB_NAME, server.db);
    const [settings] = await connection.query("SELECT setting_key, setting_value, updated_at, updated_by_staff_id FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%' OR setting_key LIKE 'api_openai_v1_%' OR setting_key='ai_model_cached_input_cap_v1' ORDER BY setting_key");
    const [models] = await connection.query("SELECT * FROM ai_models ORDER BY model_id");
    const [prices] = await connection.query("SELECT * FROM ai_model_prices ORDER BY model_id, price_version");
    const [caps] = await connection.query("SELECT * FROM ai_model_safety_policy ORDER BY policy_id");
    const [discovery] = await connection.query("SELECT * FROM ai_model_discovery_snapshots ORDER BY key_generation");
    const [discoveries] = await connection.query("SELECT * FROM ai_model_discoveries ORDER BY key_generation,model_id");
    const [audits] = await connection.query("SELECT audit_log_id FROM audit_logs WHERE entity_type IN ('AI_MODEL','AI_SETTINGS','EXTERNAL_API') ORDER BY audit_log_id");
    const [[lock]] = await connection.query("SELECT IS_FREE_LOCK('tdk-ai-2a-user-db-race') AS available");
    const runtimeSource = await readFile("src/lib/ai-settings.ts", "utf8");
    const runtimeSourceCheck = /orderAvailable:\s*false/.test(runtimeSource) && /translationAvailable:\s*false/.test(runtimeSource);
    await connection.rollback();
    console.log(JSON.stringify({ mode: "READ_ONLY_PREFLIGHT", database: server.db, server: server.host, serverPort: server.port,
      configuredHost: process.env.DB_HOST, configuredPort: port, lockAvailableAtCheck: lock.available === 1,
      snapshot: { settingsCount: settings.length, settingsHash: snapshotDigest(settings), modelsCount: models.length,
        modelsHash: snapshotDigest(models), pricesCount: prices.length, pricesHash: snapshotDigest(prices),
        capsHash: snapshotDigest(caps), discoveryHash: snapshotDigest(discovery), discoveriesHash: snapshotDigest(discoveries), auditIdsHash: snapshotDigest(audits) },
      runtime: runtimeSourceCheck ? "SOURCE_FALSE_ONLY" : "UNCONFIRMED", writePrivileges: "NOT_VERIFIED",
      externalTransport: "NOT_LOADED", externalOpenAiRequests: 0,
      races: { keyAB: "SKIPPED", capFirst: "SKIPPED", providerFirst: "SKIPPED", managers: "SKIPPED" },
      restore: "NOT_NEEDED_READ_ONLY", overall: "INCOMPLETE", note: "Snapshot hashes are not a recovery backup; preflight does not authorize writes." }, null, 2));
    if (!runtimeSourceCheck || lock.available !== 1) process.exitCode = 2;
  } catch (error) {
    console.error(`사전 검사 중단: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exitCode = 2;
  } finally {
    if (connection) await connection.end();
  }
}
