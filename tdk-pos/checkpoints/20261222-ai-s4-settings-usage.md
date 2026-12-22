# 6-B-S4 ADM 기본 설정 및 실제 사용량 집계

- 기존 ADM 모델 설정과 정책 API를 연결한 여섯 카드, 영역별 정책 저장·역할 복원, 실제 비용 조회, 기존 차단된 모델 테스트 화면을 완성했다.
- `ai_usage_requests.provider_kind` nullable 열을 실제 TDK_POS_TEST에 추가했다. 실제/모의 호출 구분이 없는 이전 행은 보존하고 출처 미확인으로 표시한다. 기존 비용 예약 흐름의 실제 호출 출처는 확인할 수 없으며 TEST DB 기존 예약 행은 0건이었다.
- 기간·모델·호출 당시 승인 가격 버전별 SQL 그룹 집계, 미확인 요청, 요청 ID·멱등 해시 중복, 캐시 차감, 추론 포함 출력, 정확한 USD/KRW 표시를 검증했다. 기존 기간 인덱스 사용, 별도 집계 자료 없음.
- 실제 TEST DB 통합은 합성 사용량과 정책 SQL을 롤백해 11개 보호 테이블 해시 일치. 기존 모델 권한 및 공통 호출 격리 회귀 PASS. 기존 서버에 인증한 Chrome PC·모바일 검증 및 저장 실패 입력 보존·조회 실패 결과 유지 확인 후 13개 보호 테이블 해시 일치.
- 단위·회귀 29개, DB 통합·회귀 3종, 브라우저, TypeScript, ESLint, git diff --check PASS. 실제 유료 API 호출과 답변 품질은 미실행. TEST DB API 키 및 모델 미설정, 유료 호출 차단 및 NOT_ENFORCED 유지.

## 변경 파일

- `db-migrations/20261222_ai_usage_provider_kind.sql`
- `src/lib/ai-usage-summary.ts`, `src/lib/ai-usage-summary-model.ts`, `src/lib/ai-usage-cost-group.ts`
- `src/lib/ai-access-counted-mock.ts`, `src/lib/ai-assistant-call-mock.ts`, `src/lib/ai-question-counted-mock.ts`, `src/lib/ai-usage-mock.ts`
- `src/lib/ai-assistant-policy.ts`, `src/lib/ai-assistant-policy-model.ts`
- `src/app/api/admin/ai/costs/route.ts`, `src/app/api/admin/ai/assistant-policy/route.ts`, `src/app/api/admin/ai/settings/route.ts`
- `src/app/admin/(protected)/ai/settings/AiSettingsClient.tsx`, `AiAssistantPolicySettings.tsx`, `AiCostSummary.tsx`, `AiApprovedCostCalculator.tsx`
- `tests/ai-usage-summary-db.integration.mjs`, `tests/ai-settings-s4-browser.mjs`, `tests/ai-usage-cost-group.test.mjs`, `tests/ai-assistant-policy-route.test.mjs`, `tests/ai-daily-cost-route.test.mjs`, `tests/ai-assistant-call-db.integration.mjs`
- `PLANS.md`
