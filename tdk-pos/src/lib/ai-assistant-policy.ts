import "server-only";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { DEFAULT_ASSISTANT_POLICY, validAssistantPolicy, type AssistantPolicy } from "@/lib/ai-assistant-policy-model";

function decode(row: RowDataPacket | undefined): AssistantPolicy {
  if (!row) return { ...DEFAULT_ASSISTANT_POLICY };
  const result = { revision: Number(row.revision), tableLimit: Number(row.table_limit), tableUnlimited: Number(row.table_unlimited) === 1, externalLimit: Number(row.external_limit), externalUnlimited: Number(row.external_unlimited) === 1, staffUnlimited: Number(row.staff_unlimited) === 1,
    staffDailyLimit: row.staff_daily_limit === null ? DEFAULT_ASSISTANT_POLICY.staffDailyLimit : Number(row.staff_daily_limit), staffGeneralQuestions: Number(row.staff_general_questions) === 1, customerRole: row.customer_role, staffRole: row.staff_role,
    maxQuestionChars: Number(row.max_question_chars ?? DEFAULT_ASSISTANT_POLICY.maxQuestionChars), historyPairs: Number(row.history_pairs ?? DEFAULT_ASSISTANT_POLICY.historyPairs), maxInputBytes: Number(row.max_input_bytes ?? DEFAULT_ASSISTANT_POLICY.maxInputBytes), maxOutputTokens: Number(row.max_output_tokens ?? DEFAULT_ASSISTANT_POLICY.maxOutputTokens) };
  if (![row.table_unlimited, row.external_unlimited, row.staff_unlimited, row.staff_general_questions].every(v => [0, 1].includes(Number(v))) || !validAssistantPolicy(result)) throw new Error("AI_POLICY_CORRUPT");
  return result;
}
export async function getAssistantPolicy(legacyOutput?: number) {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM ai_assistant_policy WHERE policy_id=1");
  const policy = decode(rows[0]);
  if (rows[0]?.max_output_tokens == null && legacyOutput !== undefined) policy.maxOutputTokens = legacyOutput;
  if (!validAssistantPolicy(policy)) throw new Error("AI_POLICY_CORRUPT");
  return policy;
}
/** Show the same effective output limits as the assistant call, including older explicit settings. */
export async function getAssistantPolicyForSettings() {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM ai_assistant_policy WHERE policy_id=1");
  const policy = decode(rows[0]);
  const sharedOutput = rows[0]?.max_output_tokens != null;
  if (sharedOutput) return { policy, translationMaxOutputTokens: policy.maxOutputTokens, sharedOutput };
  const [settings] = await pool.query<RowDataPacket[]>("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN ('ai_assistant_v1_orderTokens','ai_assistant_v1_translationTokens')");
  const legacy = (key: string) => {
    const row = settings.find(item => item.setting_key === key);
    const value = row ? JSON.parse(String(row.setting_value)) : DEFAULT_ASSISTANT_POLICY.maxOutputTokens;
    if (!Number.isInteger(value) || value < 1 || value > 32768) throw new Error("AI_POLICY_CORRUPT");
    return Number(value);
  };
  return { policy: { ...policy, maxOutputTokens: legacy("ai_assistant_v1_orderTokens") },
    translationMaxOutputTokens: legacy("ai_assistant_v1_translationTokens"), sharedOutput };
}
export async function saveAssistantPolicy(input: AssistantPolicy, actor: number, preserveOutputLimit = false) {
  if (!validAssistantPolicy(input) || !Number.isSafeInteger(actor) || actor < 1) throw new Error("INVALID_AI_POLICY");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const d = DEFAULT_ASSISTANT_POLICY;
    await connection.execute(`INSERT INTO ai_assistant_policy (policy_id,revision,table_limit,table_unlimited,external_limit,external_unlimited,staff_unlimited,staff_daily_limit,staff_general_questions,customer_role,staff_role,max_question_chars,history_pairs,max_input_bytes,max_output_tokens)
      VALUES (1,0,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE policy_id=policy_id`, [d.tableLimit, 1, d.externalLimit, 1, 1, d.staffDailyLimit, 0, d.customerRole, d.staffRole, d.maxQuestionChars, d.historyPairs, d.maxInputBytes, preserveOutputLimit ? null : d.maxOutputTokens]);
    const [rows] = await connection.query<RowDataPacket[]>("SELECT * FROM ai_assistant_policy WHERE policy_id=1 FOR UPDATE");
    const current = decode(rows[0]);
    if (input.revision !== current.revision || !Number.isSafeInteger(current.revision + 1)) throw new Error("AI_POLICY_CONFLICT");
    if ((Object.keys(current) as Array<keyof AssistantPolicy>).some(key => (key !== "maxOutputTokens" || !preserveOutputLimit) && current[key] !== input[key]) ||
        (!preserveOutputLimit && rows[0]?.max_output_tokens == null)) {
      await connection.execute(`UPDATE ai_assistant_policy SET revision=?,table_limit=?,table_unlimited=?,external_limit=?,external_unlimited=?,staff_unlimited=?,staff_daily_limit=?,staff_general_questions=?,customer_role=?,staff_role=?,max_question_chars=?,history_pairs=?,max_input_bytes=?,max_output_tokens=?,updated_by_staff_id=?,updated_at=NOW() WHERE policy_id=1`,
        [current.revision + 1, input.tableLimit, Number(input.tableUnlimited), input.externalLimit, Number(input.externalUnlimited), Number(input.staffUnlimited), input.staffDailyLimit, Number(input.staffGeneralQuestions), input.customerRole, input.staffRole, input.maxQuestionChars, input.historyPairs, input.maxInputBytes, preserveOutputLimit ? rows[0]?.max_output_tokens ?? null : input.maxOutputTokens, actor]);
      await connection.execute("INSERT INTO audit_logs (staff_id,action_type,entity_type,description) VALUES (?,'AI_ASSISTANT_POLICY_UPDATE','AI_SETTINGS',?)", [actor, JSON.stringify({ revisionBefore: current.revision, revisionAfter: current.revision + 1 })]);
    }
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
