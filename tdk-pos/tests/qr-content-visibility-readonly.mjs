import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
const database = process.argv[2];
assert.ok(["TDK_POS_TEST", "TDK_POS"].includes(database));
const connection = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306),
  user: env.DB_USER, password: env.DB_PASSWORD, database, connectTimeout: 5000 });
try {
  await connection.query("START TRANSACTION READ ONLY");
  const rows = async (sql, args = []) => (await connection.execute(sql, args))[0];
  assert.equal((await rows("SELECT DATABASE() AS db"))[0].db, database);
  const links = await rows(`SELECT i.content_item_id AS id, i.screen_code, i.position_code, i.sort_order,
    i.content_type, i.is_active, i.notice_id, i.webtoon_id, w.qr_enabled, n.is_active AS legacy_notice_active,
    COALESCE(w.title_ko,JSON_UNQUOTE(JSON_EXTRACT(n.translations_json,'$.ko.title'))) AS title
    FROM qr_content_items i LEFT JOIN qr_notices n ON n.notice_id=i.notice_id
    LEFT JOIN webtoons w ON w.webtoon_id=i.webtoon_id ORDER BY i.screen_code,i.position_code,i.sort_order,i.content_item_id`);
  const settings = await rows(`SELECT setting_key,setting_value FROM system_settings
    WHERE setting_key IN ('qr_order_menu_ai_display','qr_order_history_ai_display','ai_assistant_v1_orderEnabled',
    'ai_assistant_v1_tableEnabled','ai_assistant_v1_orderModel','ai_assistant_v1_tableLimit','ai_assistant_v1_customerOrderLimit',
    'ai_assistant_v1_orderDailyWon','ai_assistant_v1_orderMonthlyWon')`);
  const keyState = await rows(`SELECT JSON_EXTRACT(setting_value,'$.enabled') AS enabled,
    JSON_EXTRACT(setting_value,'$.parts') > 0 AS configured FROM system_settings WHERE setting_key='api_openai_v1_meta'`);
  const models = await rows(`SELECT m.model_id,m.enabled,m.order_enabled,m.price_review_required,p.approval_status
    FROM ai_models m LEFT JOIN ai_model_prices p ON m.model_id=p.model_id AND m.current_price_version=p.price_version`);
  const budgets = await rows(`SELECT area,budget_nano_usd,request_cap_nano_usd FROM ai_budget_periods
    WHERE period_key=DATE_FORMAT(CURRENT_DATE,'%Y-%m') AND area IN ('GLOBAL','CUSTOMER')`);
  const columns = await rows(`SELECT column_name,column_type FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND column_name IN ('notice_id','content_type')`);
  const indexes = await rows(`SELECT DISTINCT index_name FROM information_schema.statistics
    WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND column_name='notice_id'`);
  const foreignKeys = await rows(`SELECT constraint_name,referenced_table_name,referenced_column_name FROM information_schema.key_column_usage
    WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND column_name='notice_id' AND referenced_table_name IS NOT NULL`);
  console.log(JSON.stringify({ database, links, settings, keyState, models, budgets, columns, indexes, foreignKeys }));
  await connection.rollback();
} finally { await connection.end(); }

if (process.argv.includes("--service")) {
  Object.assign(process.env, env, { DB_NAME: database });
  const { pool } = await import("../src/db/index.ts");
  try {
    assert.equal((await pool.query("SELECT DATABASE() AS db"))[0][0].db, database);
    const { listQrContentItems, listCustomerQrContent } = await import("../src/lib/qr-content.ts");
    const { getQrHistoryAiDisplay, getQrOrderAiDisplay } = await import("../src/lib/qr-title-settings.ts");
    const { getAiRuntimeSettings } = await import("../src/lib/ai-settings.ts");
    const runtime = await getAiRuntimeSettings();
    const areas = [];
    for (const [screen, position] of [["order_history", "top"], ["order_history", "bottom"], ["order", "top"]]) {
      const admin = await listQrContentItems(screen, position);
      const customers = {};
      for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW"]) {
        const items = await listCustomerQrContent(screen, position, locale);
        customers[locale] = items.map(({ id, type, title, blocks }) => ({ id, type, title, blocks: blocks?.length }));
      }
      areas.push({ screen, position, admin: admin.map(({ id, type, isActive }) => ({ id, type, isActive })), customers });
    }
    console.log(JSON.stringify({ database, areas, display: { history: await getQrHistoryAiDisplay(), order: await getQrOrderAiDisplay() }, runtime }));
  } finally { await pool.end(); }
}
