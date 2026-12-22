import "server-only";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { getOwnerProbeCredential, OpenAiSettingsError, reserveOpenAiProbeAttempt, saveOpenAiProbeResult } from "@/lib/openai-api-settings";
import { OpenAiFailure, requestModelsForOwnerProbe } from "@/lib/openai-provider";
import { executeSelectedModelTest, isOwnerModelTestEnabled } from "@/lib/ai-assistant-call-mock";

export class OpenAiProbeBusy extends Error {}
/** OWNER authorization is rechecked inside both credential access and result commit. */
export async function runOwnerOpenAiConnectionTest() {
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const [rows] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK('tdkon_openai_probe_v1', 0) AS acquired");
    if (Number(rows[0]?.acquired) !== 1) throw new OpenAiProbeBusy("다른 연결 테스트가 진행 중입니다.");
    locked = true;
    const credential = await getOwnerProbeCredential();
    if (!await reserveOpenAiProbeAttempt(credential.actorId)) throw new OpenAiProbeBusy("잠시 후 다시 시도해 주세요.");
    const started = Date.now();
    let status = "OK";
    let modelIds: string[] | undefined;
    try {
      modelIds = (await requestModelsForOwnerProbe(credential.key)).models.map(model => model.id);
      if (new Set(modelIds).size > 5000) { modelIds = undefined; throw new OpenAiFailure("INVALID_RESPONSE"); }
    }
    catch (error) { status = error instanceof OpenAiFailure ? error.code : "UNKNOWN"; }
    const stored = await saveOpenAiProbeResult({ generation: credential.generation, status,
      checkedAt: new Date().toISOString(), durationMs: Date.now() - started, staffId: credential.actorId, modelIds });
    if (!stored) throw new OpenAiProbeBusy("테스트 중 API 키가 변경되었습니다. 다시 확인해 주세요.");
    return { status };
  } catch (error) {
    if (error instanceof OpenAiProbeBusy || error instanceof OpenAiSettingsError) throw error;
    throw new OpenAiSettingsError("연결 테스트를 시작하지 못했습니다.");
  } finally {
    if (locked) await connection.query("SELECT RELEASE_LOCK('tdkon_openai_probe_v1')").catch(() => undefined);
    connection.release();
  }
}

/** A single short paid request is allowed only after an explicit owner action. */
export async function runOwnerOpenAiSelectedModelTest(request: Request, question: string, idempotencyKey: string) {
  if (!isOwnerModelTestEnabled()) throw new OpenAiSettingsError("관리자 유료 모델 테스트가 승인되지 않았습니다.");
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const [rows] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK('tdkon_openai_probe_v1', 0) AS acquired");
    if (Number(rows[0]?.acquired) !== 1) throw new OpenAiProbeBusy("다른 연결 테스트가 진행 중입니다.");
    locked = true;
    const credential = await getOwnerProbeCredential();
    if (!await reserveOpenAiProbeAttempt(credential.actorId)) throw new OpenAiProbeBusy("잠시 후 다시 시도해 주세요.");
    return await executeSelectedModelTest(request, question, idempotencyKey);
  } catch (error) {
    if (error instanceof OpenAiProbeBusy || error instanceof OpenAiSettingsError) throw error;
    const messages: Record<string, string> = {
      AI_MODEL_MISSING: "저장된 QR AI 모델을 선택해 주세요.",
      AI_MODEL_INELIGIBLE: "모델 사용 권한, API 접근 및 승인된 Standard 가격을 확인해 주세요.",
      API_ACCESS_UNCONFIRMED: "API 키 사용 허용 및 모델 목록 접근을 확인해 주세요.",
      REASONING_UNSUPPORTED: "저장된 모델의 추론 수준을 확인해 주세요.",
      OUTPUT_LIMIT_UNCONFIRMED: "모델의 출력 제한 지원을 확인해 주세요.",
      AI_AUTHORIZATION_CHANGED: "테스트 중 모델 또는 API 설정이 변경되었습니다.",
      QUESTION_TOO_LONG: "질문 글자 수 제한을 초과했습니다.",
      AI_CONTEXT_TOO_LARGE: "전체 요청 크기 제한을 초과했습니다.",
      INVALID_AI_INPUT: "질문을 입력해 주세요.",
      INVALID_IDEMPOTENCY_KEY: "요청 식별자가 올바르지 않습니다.",
      REQUEST_CONFLICT: "이미 사용된 요청 식별자입니다.",
      ADMIN_AUTH_REQUIRED: "OWNER 재인증이 필요합니다.",
      ORIGIN_UNTRUSTED: "안전한 동일 출처 연결이 필요합니다.",
    };
    if (error instanceof Error && messages[error.message]) throw new OpenAiSettingsError(messages[error.message]);
    throw new OpenAiSettingsError("실제 모델 호출을 처리하지 못했습니다.");
  } finally {
    if (locked) await connection.query("SELECT RELEASE_LOCK('tdkon_openai_probe_v1')").catch(() => undefined);
    connection.release();
  }
}
