import assert from "node:assert/strict";
import dotenv from "dotenv";

const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
assert.equal(env.DB_HOST, "192.168.0.83");
process.env.DB_HOST = env.DB_HOST;
process.env.DB_PORT = env.DB_PORT ?? "3306";
process.env.DB_USER = env.DB_USER;
process.env.DB_PASSWORD = env.DB_PASSWORD;
process.env.DB_NAME = "TDK_POS";
const { pool } = await import("../src/db/index.ts");
try {
  const [[identity]] = await pool.query("SELECT DATABASE() AS name");
  assert.equal(identity.name, "TDK_POS");
  const { listQrContentItems, listQrContentWebtoonChoices } = await import("../src/lib/qr-content.ts");
  const { listQrNotices, listPublicQrNotices } = await import("../src/lib/qr-notices.ts");
  const areas = [];
  for (const [screen, position] of [["order_history", "top"], ["order_history", "bottom"], ["order", "top"]]) {
    const items = await listQrContentItems(screen, position);
    areas.push({ screen, position, count: items.length });
  }
  const webtoons = await listQrContentWebtoonChoices();
  const adminNotices = await listQrNotices();
  const notices = await listPublicQrNotices();
  console.log(JSON.stringify({ database: identity.name, areas, webtoonChoices: webtoons.length, adminNotices: adminNotices.length, publicNotices: notices.length }));
} finally { await pool.end(); }
