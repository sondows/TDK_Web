import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only the test database is permitted");
const connection = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: "TDK_POS_TEST", connectTimeout: 5000,
});
try {
  const [[database]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(database.name, "TDK_POS_TEST");
  const [states] = await connection.query(`SELECT r.status, r.transport_state, d.state AS dispatch_state, COUNT(*) AS count
    FROM ai_cost_reservations r LEFT JOIN ai_dispatch_requests d ON d.request_id = r.request_id
    GROUP BY r.status, r.transport_state, d.state ORDER BY r.status, r.transport_state, d.state`);
  console.log(JSON.stringify({ database: database.name, readOnly: true, states }));
} finally {
  await connection.end();
}
