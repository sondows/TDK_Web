# 6-B-S3 Responses provider 및 ADM 테스트 연결

- 공통 인증, 질문 제한, 독립 사용량·대화 기록을 실제 Responses 전송기와 연결했다. 최종 요청 1회 전송, 완료·불완전·오류 처리, 미확인 토큰 NULL 기록을 구현했다.
- 기존 ADM AI 설정 모델 테스트 API 및 화면에서 질문, 답변, 모델, 추론, 시간, 토큰, 호출 결과를 처리한다. 기존 OWNER 인증 정책과 테스트 간격 제한을 유지한다.
- 실제 TEST DB의 인증·질문 카운터·독립 요청·대화 테이블에 합성 자료를 커밋하고 별도 연결로 확인했다. 공유 설정 및 모델 자격 자료는 연결별로 격리했다. 합성 행 정리 후 27개 보호 대상 테이블 해시 일치.
- 신규 실제 DB 통합, 기존 DB 회귀, 모의 테스트 24개, TypeScript, ESLint, git diff --check PASS. 실제 유료 API 및 브라우저 화면 검증 미실행.
- 유료 테스트 승인 플래그는 미설정 상태이며 고객 서비스 차단·NOT_ENFORCED 유지. 영구 DB 구조, 운영 환경, 기존 개발 서버 변경 없음.
- 변경 파일은 `src/lib/ai-assistant-call-mock.ts`, `src/lib/ai-access-counted-mock.ts`, `src/lib/openai-provider.ts`, `src/lib/openai-connection-test.ts`, `src/app/api/admin/ai/settings/route.ts`, `src/app/api/admin/ai/settings/test/route.ts`, `src/app/admin/(protected)/ai/settings/AiSettingsClient.tsx`, `src/lib/openai-provider.test.mjs`, `tests/ai-paid-probe-budget-guard.test.mjs`, `tests/ai-order-model-permission-route.test.mjs`, `tests/ai-assistant-call-real-db.integration.mjs`, `PLANS.md`이다.
