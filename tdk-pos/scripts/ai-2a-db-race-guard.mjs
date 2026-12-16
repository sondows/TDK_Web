import { createHash } from "node:crypto";

export const TEST_DATABASE = "TDK_POS_TEST";

export function assertTestConnection(configuredName, actualName) {
  if (configuredName !== TEST_DATABASE || actualName !== TEST_DATABASE) {
    throw new Error("DB 이름 불일치: TDK_POS_TEST만 허용됩니다.");
  }
}

export function snapshotDigest(rows) {
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

export function assertUnchanged(before, after) {
  if (snapshotDigest(before) !== snapshotDigest(after)) {
    throw new Error("외부 변경 또는 예상하지 못한 변경이 감지되었습니다. 자동 복구를 중단합니다.");
  }
}

export function assertWriteReady({ transportBlocked, runtimeDisabled, snapshotsAvailable, recoveryVerified }) {
  if (!transportBlocked || !runtimeDisabled || !snapshotsAvailable || !recoveryVerified) {
    throw new Error("안전 조건 미충족: 실제 경합 실행은 아직 지원되지 않습니다.");
  }
}
