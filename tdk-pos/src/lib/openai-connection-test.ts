import "server-only";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { getOwnerProbeCredential, OpenAiSettingsError, reserveOpenAiProbeAttempt, saveOpenAiProbeResult } from "@/lib/openai-api-settings";
import { OpenAiFailure, requestModelsForOwnerProbe } from "@/lib/openai-provider";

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
