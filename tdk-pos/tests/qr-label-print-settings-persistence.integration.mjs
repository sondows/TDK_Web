import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { DEFAULT_QR_LABEL_PRINT_SETTINGS } from "../src/lib/qr-label-print-model.ts";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Refusing to run unless the application DB is TDK_POS_TEST");

const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", multipleStatements: false });
const [{ getQrLabelPrintSettings, saveQrLabelPrintSettings, QrLabelPrintSettingsConflict, QrLabelPrintSettingsInputError }, { pool }] = await Promise.all([
  import("../src/lib/qr-label-print-settings.ts"), import("../src/db/index.ts"),
]);
const settingKey = "qr_label_print_v1";

try {
  const [[connectionDb]] = await connection.query("SELECT DATABASE() AS name");
  const [[applicationDb]] = await pool.query("SELECT DATABASE() AS name");
  assert.equal(connectionDb.name, "TDK_POS_TEST");
  assert.equal(applicationDb.name, "TDK_POS_TEST", "Refusing to write unless the application pool is connected to TDK_POS_TEST");
  const [beforeRows] = await connection.execute("SELECT setting_value AS settingValue FROM system_settings WHERE setting_key=?", [settingKey]);
  const existedBefore = beforeRows.length > 0;
  const beforeValue = beforeRows[0]?.settingValue ?? null;

  if (!existedBefore) {
    const [[manager]] = await connection.query("SELECT staff_id AS staffId FROM staff WHERE is_active=1 AND role IN ('OWNER','MANAGER') ORDER BY staff_id LIMIT 1");
    assert.ok(manager?.staffId, "A TDK_POS_TEST administrator is required to initialize label settings");
    await saveQrLabelPrintSettings({ settings: DEFAULT_QR_LABEL_PRINT_SETTINGS, revision: 0 }, Number(manager.staffId));
  }

  const [afterCommitRows] = await connection.execute("SELECT setting_value AS settingValue, updated_at AS updatedAt, updated_by_staff_id AS updatedByStaffId FROM system_settings WHERE setting_key=?", [settingKey]);
  assert.equal(afterCommitRows.length, 1, "Exactly one persisted label settings row must exist");
  const persisted = JSON.parse(afterCommitRows[0].settingValue);
  assert.deepEqual(persisted, existedBefore ? JSON.parse(beforeValue) : DEFAULT_QR_LABEL_PRINT_SETTINGS);
  assert.deepEqual(await getQrLabelPrintSettings().then(({ revision, format, adjustments }) => ({ revision, format, adjustments })), persisted,
    "Application readback after commit must match the independent DB connection");

  await assert.rejects(saveQrLabelPrintSettings({ settings: { ...persisted, revision: persisted.revision + 1 }, revision: persisted.revision + 1 }, 1),
    error => error instanceof QrLabelPrintSettingsConflict);
  const invalid = { ...persisted, adjustments: { ...persisted.adjustments, QR_ONLY: { xTenthMm: 26, yTenthMm: 0 } } };
  await assert.rejects(saveQrLabelPrintSettings({ settings: invalid, revision: persisted.revision }, 1),
    error => error instanceof QrLabelPrintSettingsInputError);
  const [afterRejectedRows] = await connection.execute("SELECT setting_value AS settingValue FROM system_settings WHERE setting_key=?", [settingKey]);
  assert.equal(afterRejectedRows[0]?.settingValue, afterCommitRows[0].settingValue, "Rejected requests must leave persisted settings unchanged");

  console.log(JSON.stringify({ database: connectionDb.name, existedBefore, persisted: true, independentConnectionReadback: true,
    revisionMismatchConflict: true, invalidOffsetRejected: true, finalValueUnchanged: true,
    updatedAt: afterCommitRows[0].updatedAt, managerAttributed: afterCommitRows[0].updatedByStaffId !== null }));
} finally {
  await connection.end();
  await pool.end();
}
