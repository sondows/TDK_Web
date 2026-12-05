import { test } from "node:test";

// 아래 TODO는 API 부재를 뜻하지 않는다. DB·복수 KDS·Chrome이 필요한 통합 계약을 추적한다.
for (const description of [
  "통합 필요 [2-C]: 서버와 화면의 시작·취소·완료·시간 변경 대상 일치",
  "통합 필요 [2-C]: 완료 대기 중 신규 주문은 기존 expectedTaskIds에 추가되지 않음",
  "통합 필요 [2-C]: 완료 후 신규 주문은 완료 이력 보존 및 독립 처리",
  "통합 필요 [2-C]: 늦게 반영된 주문이 완료 이력을 변경하지 않음",
  "통합 필요 [2-C]: 두 KDS의 동시 시작·완료에도 중복 완료와 상태 역행 없음",
  "통합 필요 [2-C]: 기존 복합 task 및 혼합 상태의 이력 보존 또는 명시적 충돌",
]) test.todo(description);
