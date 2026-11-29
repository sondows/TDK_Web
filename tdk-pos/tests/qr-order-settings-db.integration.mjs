import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import {
  QR_ORDER_AUTH_ENABLED_KEY, QR_ORDER_END_TIME_KEY, QR_ORDER_MANUAL_ENABLED_KEY, QR_ORDER_START_TIME_KEY,
  QR_ORDER_TIME_MODE_KEY,
} from "../src/lib/qr-order-settings-model.ts";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Refusing to run unless the application DB is TDK_POS_TEST");

const connection = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: "TDK_POS_TEST",
  multipleStatements: false,
});
const [{ getQrOrderSettings, saveQrOrderSettings }, { pool }] = await Promise.all([
  import("../src/lib/qr-order-settings.ts"),
  import("../src/db/index.ts"),
]);

const settingKeys = [QR_ORDER_TIME_MODE_KEY, QR_ORDER_MANUAL_ENABLED_KEY, QR_ORDER_START_TIME_KEY,
  QR_ORDER_END_TIME_KEY, QR_ORDER_AUTH_ENABLED_KEY];
const expectedValues = new Map([
  [QR_ORDER_TIME_MODE_KEY, "SCHEDULED"],
  [QR_ORDER_MANUAL_ENABLED_KEY, "false"],
  [QR_ORDER_START_TIME_KEY, "18:07"],
  [QR_ORDER_END_TIME_KEY, "02:13"],
  [QR_ORDER_AUTH_ENABLED_KEY, "false"],
]);
let testStaffId = null;
let originalRows = [];
let saveAttempted = false;
let initialSettings = null;

try {
  const [[database]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(database.name, "TDK_POS_TEST");
  const [[appDatabase]] = await pool.query("SELECT DATABASE() AS name");
  assert.equal(appDatabase.name, "TDK_POS_TEST", "Refusing to write unless the application pool is connected to TDK_POS_TEST");
  const [[manager]] = await connection.query("SELECT staff_id AS staffId FROM staff WHERE is_active=1 AND role IN ('OWNER','MANAGER') ORDER BY staff_id LIMIT 1");
  assert.ok(manager?.staffId, "A TDK_POS_TEST manager account is required to record the test writer");
  testStaffId = Number(manager.staffId);
  const [rows] = await connection.execute(
    "SELECT setting_key AS settingKey, setting_value AS settingValue, updated_at AS updatedAt, updated_by_staff_id AS updatedByStaffId FROM system_settings WHERE setting_key IN (?,?,?,?,?)",
    settingKeys,
  );
  originalRows = rows;
  assert.ok(settingKeys.some(key => !originalRows.some(row => row.settingKey === key)) ||
    originalRows.some(row => row.settingValue !== expectedValues.get(row.settingKey)), "Refusing to replace the same existing test fixture");

  initialSettings = await getQrOrderSettings();
  assert.ok(initialSettings && typeof initialSettings.timeMode === "string");
  saveAttempted = true;
  const saved = await saveQrOrderSettings({
    timeMode: "SCHEDULED", manualEnabled: false, startTime: "18:07", endTime: "02:13", authEnabled: false,
  }, testStaffId);
  assert.deepEqual(saved, { timeMode: "SCHEDULED", manualEnabled: false, startTime: "18:07", endTime: "02:13", authEnabled: false });
  assert.deepEqual(await getQrOrderSettings(), saved, "All admin setting values must be visible after a fresh read");
  const [storedRows] = await connection.execute(
    "SELECT setting_key AS settingKey, setting_value AS settingValue, updated_by_staff_id AS updatedByStaffId FROM system_settings WHERE setting_key IN (?,?,?,?,?)",
    settingKeys,
  );
  assert.equal(storedRows.length, settingKeys.length);
  for (const row of storedRows) {
    assert.equal(row.settingValue, expectedValues.get(row.settingKey));
    assert.equal(Number(row.updatedByStaffId), testStaffId);
  }
  console.log("TDK_POS_TEST QR order settings DB integration: guarded write, atomic save, manager attribution, readback PASS");
} finally {
  try {
    if (saveAttempted) {
      await connection.beginTransaction();
      let skippedRestore = false;
      for (const key of settingKeys) {
        const original = originalRows.find(row => row.settingKey === key);
        const [currentRows] = await connection.execute(
          "SELECT setting_value AS settingValue, updated_by_staff_id AS updatedByStaffId FROM system_settings WHERE setting_key=? FOR UPDATE",
          [key],
        );
        const current = currentRows[0];
        if (current?.settingValue !== expectedValues.get(key) || Number(current.updatedByStaffId) !== testStaffId) {
          skippedRestore = true;
          continue;
        }
        if (original) {
          await connection.execute(
            "UPDATE system_settings SET setting_value=?, updated_at=?, updated_by_staff_id=? WHERE setting_key=?",
            [original.settingValue, original.updatedAt, original.updatedByStaffId, key],
          );
        } else {
          await connection.execute("DELETE FROM system_settings WHERE setting_key=?", [key]);
        }
      }
      await connection.commit();
      if (skippedRestore) console.error("Some QR test settings changed concurrently and were left untouched during restoration.");
      else {
        assert.deepEqual(await getQrOrderSettings(), initialSettings, "The original settings must be restored after the DB test");
        console.log("TDK_POS_TEST QR order settings test values restored");
      }
    }
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    await connection.end();
    await pool.end();
  }
}
