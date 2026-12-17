import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "@/db";
import { parseQrAuthCodeValiditySeconds, QR_AUTH_CODE_VALIDITY_DEFAULT_SECONDS, QR_AUTH_CODE_VALIDITY_KEY } from "@/lib/qr-auth-guide-model";
import { formatTvQrAuthCode } from "@/lib/tdktv-qr-auth-code-policy";

export type TvQrAuthCodeStatus = {
  code: string | null;
  issuanceId: string | null;
  issuedAtMs: number | null;
  lastRequestedAtMs: number | null;
  expiresAtMs: number | null;
  stateVersion: string;
  serverNowMs: number;
};

// The TEST admin button must remain visible without customer attempts. The reserved UUID
// distinguishes that TEST-only issuance without adding a column or weakening customer visibility.
const TEST_ISSUANCE_ID = "00000000-0000-4000-8000-000000000001";

type StatusRow = RowDataPacket & {
  code: string | null;
  issuanceId: string | null;
  issuedAtMs: number | string | null;
  lastRequestedAtMs: number | string | null;
  expiresAtMs: number | string | null;
  stateVersion: string | number;
  serverNowMs: number | string;
  isActive: number | string;
  hasDisplayRequest?: number | string;
};

const statusSelect = `SELECT issuance_id AS issuanceId, code,
  CAST(UNIX_TIMESTAMP(issued_at) * 1000 AS UNSIGNED) AS issuedAtMs,
  CAST(UNIX_TIMESTAMP(last_requested_at) * 1000 AS UNSIGNED) AS lastRequestedAtMs,
  CAST(UNIX_TIMESTAMP(expires_at) * 1000 AS UNSIGNED) AS expiresAtMs,
  CAST(state_version AS CHAR) AS stateVersion,
  CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000 AS UNSIGNED) AS serverNowMs,
  (expires_at > CURRENT_TIMESTAMP(3)) AS isActive,
  (issuance_id = '${TEST_ISSUANCE_ID}' OR EXISTS (
    SELECT 1 FROM qr_order_auth_attempts attempt
    WHERE attempt.issuance_id = tv_qr_auth_code_state.issuance_id
      AND attempt.state = 'PENDING' AND attempt.expires_at > CURRENT_TIMESTAMP(3)
  )) AS hasDisplayRequest
  FROM tv_qr_auth_code_state WHERE state_id = 1`;

function statusFromRow(row: StatusRow, requireDisplayRequest = true): TvQrAuthCodeStatus {
  const active = Number(row.isActive) === 1 && (!requireDisplayRequest || Number(row.hasDisplayRequest ?? 1) === 1);
  return {
    code: active ? row.code : null,
    issuanceId: active ? row.issuanceId : null,
    issuedAtMs: row.issuedAtMs == null ? null : Number(row.issuedAtMs),
    lastRequestedAtMs: row.lastRequestedAtMs == null ? null : Number(row.lastRequestedAtMs),
    expiresAtMs: row.expiresAtMs == null ? null : Number(row.expiresAtMs),
    stateVersion: String(row.stateVersion),
    serverNowMs: Number(row.serverNowMs),
  };
}

/** Caller owns the transaction. This singleton lock serializes customer issue and terminal transitions. */
export async function lockTvQrAuthCodeStateInTransaction(connection: PoolConnection): Promise<StatusRow> {
  await connection.query("INSERT INTO tv_qr_auth_code_state (state_id) VALUES (1) ON DUPLICATE KEY UPDATE state_id = VALUES(state_id)");
  const [rows] = await connection.query<StatusRow[]>(`${statusSelect} FOR UPDATE`);
  if (!rows[0]) throw new Error("TV QR authentication code state is not initialized");
  return rows[0];
}

async function createCode(connection: PoolConnection, issuanceId = randomUUID()) {
  const [settings] = await connection.query<RowDataPacket[]>("SELECT setting_value FROM system_settings WHERE setting_key = ?", [QR_AUTH_CODE_VALIDITY_KEY]);
  const validitySeconds = parseQrAuthCodeValiditySeconds(settings[0]?.setting_value) ?? QR_AUTH_CODE_VALIDITY_DEFAULT_SECONDS;
  const code = formatTvQrAuthCode(randomInt(0, 100));
  await connection.query(`UPDATE tv_qr_auth_code_state
    SET issuance_id = ?, code = ?, issued_at = CURRENT_TIMESTAMP(3),
      last_requested_at = CURRENT_TIMESTAMP(3), expires_at = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND),
      state_version = state_version + 1, updated_at = CURRENT_TIMESTAMP(3)
    WHERE state_id = 1`, [issuanceId, code, validitySeconds]);
}

async function hasValidPendingAttempt(connection: PoolConnection, issuanceId: string) {
  const [rows] = await connection.query<RowDataPacket[]>(`SELECT attempt_id FROM qr_order_auth_attempts
    WHERE issuance_id = ? AND state = 'PENDING' AND expires_at > CURRENT_TIMESTAMP(3) LIMIT 1 FOR UPDATE`, [issuanceId]);
  return rows.length > 0;
}

export async function readTvQrAuthCodeStatus(): Promise<TvQrAuthCodeStatus> {
  const [rows] = await pool.query<StatusRow[]>(statusSelect);
  if (!rows[0]) throw new Error("TV QR authentication code state is not initialized");
  return statusFromRow(rows[0]);
}

/** Caller owns the transaction. Locking the singleton state row serializes all issuers. */
export async function issueTvQrAuthCodeInTransaction(connection: PoolConnection): Promise<TvQrAuthCodeStatus> {
  const current = await lockTvQrAuthCodeStateInTransaction(connection);
  const hasPending = Number(current.isActive) === 1 && current.issuanceId
    ? await hasValidPendingAttempt(connection, current.issuanceId) : false;
  if (hasPending) {
    const [settings] = await connection.query<RowDataPacket[]>("SELECT setting_value FROM system_settings WHERE setting_key = ?", [QR_AUTH_CODE_VALIDITY_KEY]);
    const validitySeconds = parseQrAuthCodeValiditySeconds(settings[0]?.setting_value) ?? QR_AUTH_CODE_VALIDITY_DEFAULT_SECONDS;
    await connection.query(`UPDATE tv_qr_auth_code_state
      SET last_requested_at = CURRENT_TIMESTAMP(3),
        expires_at = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND),
        state_version = state_version + 1,
        updated_at = CURRENT_TIMESTAMP(3)
      WHERE state_id = 1`, [validitySeconds]);
  } else {
    await createCode(connection);
  }

  const [updatedRows] = await connection.query<StatusRow[]>(statusSelect);
  if (!updatedRows[0]) throw new Error("TV QR authentication code state update failed");
  return statusFromRow(updatedRows[0], false);
}

/** Test-only public wrapper. Production issuance uses the same transactional primitive behind a stricter API gate. */
export async function issueTestTvQrAuthCode(): Promise<TvQrAuthCodeStatus> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const current = await lockTvQrAuthCodeStateInTransaction(connection);
    const hasPending = current.issuanceId ? await hasValidPendingAttempt(connection, current.issuanceId) : false;
    if (Number(current.isActive) === 1 && (hasPending || current.issuanceId === TEST_ISSUANCE_ID)) {
      await connection.query(`UPDATE tv_qr_auth_code_state SET last_requested_at = CURRENT_TIMESTAMP(3),
        state_version = state_version + 1, updated_at = CURRENT_TIMESTAMP(3) WHERE state_id = 1`);
    } else {
      await createCode(connection, TEST_ISSUANCE_ID);
    }
    const [rows] = await connection.query<StatusRow[]>(statusSelect);
    const status = rows[0] ? statusFromRow(rows[0]) : null;
    if (!status) throw new Error("TV test QR authentication code issue failed");
    await connection.commit();
    return status;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** Clear the shared display after a terminal transition only when no live PENDING attempt remains. */
export async function clearTvQrAuthCodeIfNoPendingInTransaction(connection: PoolConnection, issuanceId: string) {
  if (await hasValidPendingAttempt(connection, issuanceId)) return false;
  const [result] = await connection.query<ResultSetHeader>(`UPDATE tv_qr_auth_code_state
    SET code = NULL, issuance_id = NULL, expires_at = CURRENT_TIMESTAMP(3),
      state_version = state_version + 1, updated_at = CURRENT_TIMESTAMP(3)
    WHERE state_id = 1 AND issuance_id = ?`, [issuanceId]);
  return result.affectedRows > 0;
}
