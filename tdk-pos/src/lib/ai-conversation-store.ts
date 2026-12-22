import "server-only";
import { createHash } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "@/db";
import { MAX_ASSISTANT_RESPONSE_CHARS } from "@/lib/ai-public-request-model";

type Owner = { type: "TABLE" | "EXTERNAL" | "STAFF"; subjectId: number };
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{16,80}$/.test(value);
const validOwner = (owner: Owner) => owner && ["TABLE", "EXTERNAL", "STAFF"].includes(owner.type) && Number.isSafeInteger(owner.subjectId) && owner.subjectId > 0;
const subjectHash = (owner: Owner) => createHash("sha256").update(`ai-assistant:${owner.type}:${owner.subjectId}`).digest("hex");

/** Internal caller must derive the owner from the existing server authentication. */
export async function loadRecentAiTurns(owner: Owner, conversationId: string, limit: number) {
  if (!validOwner(owner) || !id(conversationId) || !Number.isInteger(limit) || limit < 0 || limit > 50) throw new Error("INVALID_CONVERSATION");
  if (limit === 0) return [];
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT question,answer FROM ai_conversation_turns
    WHERE owner_type=? AND owner_id=? AND conversation_id=? ORDER BY created_at DESC,request_id DESC LIMIT ?`,
    [owner.type, owner.subjectId, conversationId, limit]);
  return rows.reverse().map(row => ({ question: String(row.question), answer: String(row.answer) }));
}

/** Only a successfully recorded request owned by the same authenticated subject can be stored. */
type Turn = { requestId: string; conversationId: string; question: string; answer: string };

export async function saveAiTurnInTransaction(connection: PoolConnection, owner: Owner, input: Turn) {
  if (!validOwner(owner) || !id(input?.conversationId) || typeof input?.requestId !== "string" || !/^[A-Za-z0-9_.:-]{1,80}$/.test(input.requestId) ||
      typeof input.question !== "string" || !input.question.trim() || input.question.length > 20000 || Buffer.byteLength(input.question, "utf8") > 40000 ||
      typeof input.answer !== "string" || !input.answer.trim() || input.answer.length > MAX_ASSISTANT_RESPONSE_CHARS) throw new Error("INVALID_CONVERSATION");
  const [rows] = await connection.execute<RowDataPacket[]>("SELECT state,subject_hash,access_type FROM ai_usage_requests WHERE request_id=? FOR UPDATE", [input.requestId]);
  if (rows.length !== 1 || rows[0].state !== "SUCCEEDED" || rows[0].subject_hash !== subjectHash(owner) || rows[0].access_type !== owner.type) throw new Error("CONVERSATION_REQUEST_DENIED");
  await connection.execute(`INSERT INTO ai_conversation_turns (request_id,conversation_id,owner_type,owner_id,question,answer,created_at)
    VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(6))`, [input.requestId, input.conversationId, owner.type, owner.subjectId, input.question, input.answer]);
}

export async function loadAiTurnAnswer(owner: Owner, requestId: string, conversationId: string) {
  if (!validOwner(owner) || !id(conversationId) || !/^[A-Za-z0-9_.:-]{1,80}$/.test(requestId)) throw new Error("INVALID_CONVERSATION");
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT answer FROM ai_conversation_turns WHERE request_id=? AND conversation_id=? AND owner_type=? AND owner_id=?", [requestId, conversationId, owner.type, owner.subjectId]);
  return rows.length ? String(rows[0].answer) : null;
}

export async function saveAiTurn(owner: Owner, input: Turn) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await saveAiTurnInTransaction(connection, owner, input);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
