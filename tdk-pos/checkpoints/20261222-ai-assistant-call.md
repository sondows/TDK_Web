# 6-B-S2 AI 요청 처리 연결 체크포인트

공통 호출 준비 경로는 `src/lib/ai-assistant-call-mock.ts`다. 인증 읽기의 트랜잭션 옵션은 `qr-order-auth.ts`, `ai-customer-access.ts`, `auth.ts`, `hos-auth.ts`, `admin-auth.ts`, `program-trust.ts`, `ai-staff-identity.ts`에서 재사용한다. 목적·출력 정책은 `ai-settings.ts`, `ai-assistant-policy.ts`에서 읽고 `ai-public-request.ts`와 `ai-public-request-model.ts`에서 요청을 구성한다.

TDK_POS_TEST 전용 통합 검사는 프로젝트 디렉터리에서 `node --experimental-transform-types tests/ai-assistant-call-db.integration.mjs`로 실행한다. 연결별 임시 테이블에 인증·가격 자격과 요청 기록을 격리하며, 공유 테이블 해시를 전후 비교한다. 모델 형식과 최종 바이트 경계 회귀는 `tests/ai-public-request.test.mjs`에 있다.

6-B-S3에서 실제 provider 및 대화 저장·소유자 확인 조회를 연결한다. 이 체크포인트의 집행 상태는 `NOT_ENFORCED`다.
