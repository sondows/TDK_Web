# TDKKDS 코드 정리 3단계 A03 — 테이블 START 중복 조건 제거

작성일: 2026-12-05

기준 자료:
- checkpoints/20261204-kds-code-cleanup-analysis.md의 A03
- checkpoints/20261204-kds-code-cleanup-stage2-a01-a02.md

## 1. 결과 및 변경 범위

- PASS: KitchenClient.tsx의 handleTableButton START 분기 안에 있는 중복 비교식 3개만 제거했다.
- PASS: 전체 파일 바이트를 비교해 정확히 세 곳의 `decision.action === "START" && ` 문자열만 제거됐음을 확인했다. 조건 본문, 순서, 다른 분기, 줄바꿈은 변경하지 않았다.
- PASS: 전체 KDS 단위 테스트 23개 파일, 등록 208 / PASS 195 / FAIL 0 / SKIP 2 / TODO 11.
- PASS: TypeScript, 변경 파일 ESLint, git diff --check, 프로덕션 빌드.
- 미검증: 실제 TDK_POS_TEST 회차를 통한 Chrome UI·API·DB 통합 시나리오. 아래 사유를 별도 기록했다.

이번 작업의 기존 소스 수정 파일은 src/app/kitchen/KitchenClient.tsx 하나이며, 이 체크포인트만 새로 추가했다. A04 및 다른 A/B/C 후보는 수정하지 않았다.

## 2. 수정 전 실제 위치와 지배 관계

TypeScript Compiler API로 현재 TSX의 AST를 읽어 handleTableButton 내부를 조사했다.

| 역할 | 현재 위치 | 확인 내용 |
|---|---|---|
| decision 선언 | 1243행 | getKdsTableButtonAction의 반환을 지역 const에 보관 |
| 상위 START 분기 | 1282행 | `if (decision.action === "START")` |
| 응답 시작 상태 적용 조건 | 1292행 | START 비교 && batchStartId && taskIds 길이 && startedAtMs 숫자 검사 |
| 대기 중 요청된 빠른 시작 취소 조건 | 1316행 | START 비교 && undoRequested && batchStartId && taskIds 길이 |
| 대기 중 요청된 완료 처리 조건 | 1329행 | START 비교 && completeRequested && taskIds 길이 && startedAtMs 숫자 검사 |

세 조건 노드 모두 1282행 if의 thenStatement 블록 안에 포함된다. 따라서 각 조건에 도달하려면 상위 START 비교가 참이어야 한다.

decision의 식별자 사용을 전수 확인했다. 선언 이후 속성을 읽는 용도로만 쓰이며, 재할당·속성 변경·별칭 생성·외부 함수 인자 전달은 없다. getKdsTableButtonAction은 START 시 새 객체 리터럴을 반환하며 getter나 공유 상태를 반환하지 않는다. 따라서 await에 의한 실행 중단도 해당 지역 객체의 action을 바꾸지 않는다.

## 3. 실제 변경

각 조건의 맨 앞 `decision.action === "START" && `만 제거했다.

~~~diff
- if (decision.action === "START" && result.batchStartId && result.taskIds?.length && typeof result.startedAtMs === "number") {
+ if (result.batchStartId && result.taskIds?.length && typeof result.startedAtMs === "number") {
- if (decision.action === "START" && startOperation?.undoRequested && result.batchStartId && result.taskIds?.length) {
+ if (startOperation?.undoRequested && result.batchStartId && result.taskIds?.length) {
- if (decision.action === "START" && startOperation?.completeRequested && result.taskIds?.length && typeof result.startedAtMs === "number") {
+ if (startOperation?.completeRequested && result.taskIds?.length && typeof result.startedAtMs === "number") {
~~~

기존 미커밋 변경을 포함하는 Git HEAD diff 전체를 이번 변경으로 계산하지 않았다. 작업 직전 내용을 기준으로 위 세 비교식만 제거했다.

## 4. 변경 전후 코드 동등성

- 수정 전에 AST로 확인한 정확한 세 위치에서 비교식만 제거한 예상 전체 파일의 SHA-256을 계산했다.
- 수정 후 실제 파일 해시는 예상값과 같았다: 7997b456ba41e448adadba6cb20d5b19c8a1c628e87723f14c6fc2265760f5cb.
- 상위 START 분기, 남은 응답 검증 조건, 취소·완료 요청 조건의 평가 순서를 유지했다. 이미 참인 일반 데이터 속성 비교만 생략했으므로 남은 조건의 단락 평가와 실행 본문은 동일하다.
- START 요청의 sessionId, selectedPotTasks, startingIds, startSource 인자를 유지했다.
- 시작 대상 task 집합, 서버 startedAtMs, changedAtMs, batchStartId/bulkStartId, 취소 가능 시간의 계산과 적용을 유지했다.
- projectTasks → tasksRef 갱신 → setTasks → refresh 순서를 유지했다.
- queued undo의 batchStartId, taskIds, queuedUndoDelayMs와 후속 refresh/return을 유지했다.
- queued completion의 startedTasks 생성과 advanceCookingTableTasks 인자·순서를 유지했다.
- START 블록 내 await 7개, return 4개, throw 2개 및 바깥 try/catch/finally 범위도 그대로다.
- START 외 UNDO_START·완료 취소·완료 진행 분기와 초기 optimistic 처리, 실패 재조회·복구를 변경하지 않았다.

이 확인은 코드 동등성에 대한 정적 근거이며 실제 브라우저 통합 결과를 대신해 PASS로 집계하지 않는다.

## 5. 단위 테스트

실행 전 import 및 VM mock 구조를 확인했다. 아래 테스트들은 실제 DB·HTTP 연결 없이 순수 함수 또는 mock을 사용한다. 인증 테스트에 등장하는 DB 환경 문자열도 mock이다.

실행 방식: 각 파일에 `node --experimental-strip-types --test <file>`.

| 파일 | 등록 | PASS | FAIL | SKIP | TODO |
|---|---:|---:|---:|---:|---:|
| src/app/api/kitchen/auth/login/route.test.mjs | 4 | 4 | 0 | 0 | 0 |
| src/lib/kds-addon-completion.test.mjs | 2 | 2 | 0 | 0 | 0 |
| src/lib/kds-arrival-sound.test.mjs | 3 | 3 | 0 | 0 | 0 |
| src/lib/kds-auth-errors.test.mjs | 3 | 3 | 0 | 0 | 0 |
| src/lib/kds-box-palette.test.mjs | 3 | 3 | 0 | 0 | 0 |
| src/lib/kds-device-ip-limit.test.mjs | 5 | 5 | 0 | 0 | 0 |
| src/lib/kds-ingress.test.mjs | 10 | 10 | 0 | 0 | 0 |
| src/lib/kds-login-limit.test.mjs | 3 | 3 | 0 | 0 | 0 |
| src/lib/kds-model.test.mjs | 59 | 59 | 0 | 0 | 0 |
| src/lib/kds-network.test.mjs | 7 | 7 | 0 | 0 | 0 |
| src/lib/kds-order-note.test.mjs | 3 | 3 | 0 | 0 | 0 |
| src/lib/kds-party-grouping.test.mjs | 47 | 47 | 0 | 0 | 0 |
| src/lib/kds-pot-controls.test.mjs | 2 | 2 | 0 | 0 | 0 |
| src/lib/kds-spicy-alert.test.mjs | 1 | 1 | 0 | 0 | 0 |
| src/lib/kds-table-advance.test.mjs | 2 | 2 | 0 | 0 | 0 |
| src/lib/kds-table-completion-cancel.test.mjs | 15 | 15 | 0 | 0 | 0 |
| src/lib/kds-table-double-click.test.mjs | 5 | 5 | 0 | 0 | 0 |
| src/lib/kds-task-completion-owner.test.mjs | 1 | 1 | 0 | 0 | 0 |
| src/lib/kds-task-completion-window.test.mjs | 2 | 2 | 0 | 0 | 0 |
| src/lib/kds-totp.test.mjs | 2 | 2 | 0 | 0 | 0 |
| tests/kds-current-protection.test.mjs | 5 | 5 | 0 | 0 | 0 |
| tests/kds-one-pot-policy.contract.test.mjs | 13 | 0 | 0 | 2 | 11 |
| tests/kds-representative-policy.test.mjs | 11 | 11 | 0 | 0 | 0 |

합계는 1단계 및 A01·A02 이후와 동일하다. PASS 감소 및 새 FAIL이 없다. SKIP 2와 TODO 11은 PASS에 합산하지 않았으며 테스트를 수정·삭제하지 않았다.

요청된 table-advance 2건, model 59건, pot-controls 2건, table-completion-cancel 15건을 포함했다. table-double-click 5건, task completion window/owner, 보호·대표/첨가 정책 테스트도 위 전체 범위에 포함된다. 이 테스트 중 서버·API 검증은 실제 DB 대신 mock을 사용한다.

## 6. 품질 검사

| 검사 | 실행 명령 | 결과 |
|---|---|---|
| TypeScript | npx.cmd tsc --noEmit --incremental false | 종료 0, 통과 |
| 변경 파일 ESLint | npx.cmd eslint src/app/kitchen/KitchenClient.tsx | 종료 0, 오류·경고 없음 |
| diff 공백 검사 | git diff --check | 종료 0, 통과 |
| 프로덕션 빌드 | npm.cmd run build | 종료 0, 통과 |
| 코드 비교 | 작업 전 예상 변경 해시와 수정 후 전체 파일 해시 비교 | 일치 |

빌드는 컴파일 8.7초, 내부 TypeScript 7.5초, 정적 페이지 142개 생성까지 완료했다.

기존 경고: menu-image-storage.ts 18·34행의 동적 filesystem 추적 경고 2건으로 앞 단계와 동일하다. 새 빌드 경고는 없었다. Git의 다른 기존 변경 파일에 대한 LF→CRLF 알림은 설정 안내이며, 이번 대상 파일에는 예상한 비교식 삭제 외 줄바꿈 변경이 없다.

빌드 전 .env.local 및 상속 DB_NAME이 TDK_POS_TEST인지 설정 읽기로 확인했다. 비밀값은 출력하지 않았다. 실제 DB 연결·조회·변경은 하지 않았다.

## 7. Chrome 검증 및 미검증 범위

실제 TDK_POS_TEST 회차를 통한 다음 시나리오는 미실행이다.

1. 테이블 전체 조리 시작
2. 기존 취소 시간 안의 빠른 시작 취소와 정확한 배치 대상 확인
3. 시작 후 완료 대기·스냅샷·시각 확인
4. 대표 찌개와 연결 첨가의 실제 표시·시작 대상 확인

환경 확인 시 로컬 3000/3001 테스트 서버와 9222/9223 Chrome 디버깅 세션이 실행 중이지 않았다. 사용할 격리 회차·인증 세션을 별도로 준비하지 않았다. Chrome 실행 파일은 존재한다.

기존 kds-addon-completion.integration.mjs 및 table-controls 실행기는 광범위한 메뉴·주문·인증 fixture와 공용 주문 묶음 설정 변경을 포함한다. 이번 A03의 좁은 조건 제거 범위에서는 해당 전체 실행기를 시작하지 않았다. 따라서 Chrome 자체가 설치되지 않았다거나 기술적으로 실행 불가능하다고 판단한 것은 아니며, 실동작 통합 검증을 통과했다고 보고하지 않는다.

운영 DB 접근, 테스트 DB 데이터 변경, 스키마 변경은 없었다.

## 8. 기존 미커밋·미추적 변경 보존

- 시작 전 Git 상태에서 기존 KitchenClient·서버·모델·POS·ADM 변경과 A01 삭제, 미추적 테스트·체크포인트 등을 확인했다.
- 허용된 KitchenClient.tsx와 새 체크포인트를 제외한 기존 프로젝트 Git 관리/미추적 비제외 파일 1415개의 경로+내용 해시가 수정 후와 빌드 후 동일했다.
- 보존 SHA-256: 4b7e1a0c16b8c3b12f073e9e0a790443fc35db157549ed68631c3a444bd5af32.
- KitchenClient.tsx는 비교식 세 개만 제거한 예상 전체 파일과 바이트 기준으로 일치했다.
- 체크포인트 추가 전 Git 상태 목록도 시작 전과 같았다. 기존 수정 파일의 상태를 되돌리거나 덮어쓰지 않았다.
- PLANS.md, 기존 체크포인트, 테스트, 서버·API·인증 파일은 수정하지 않았다.
- git reset, 전체 git restore, 커밋·푸시·NAS 배포는 실행하지 않았다.

## 9. 남은 사항

A03 소스 정리와 필수 단위·정적·빌드 검사는 완료했다. Chrome 실제 통합 검증만 미검증으로 남긴다. 다른 정리 후보는 이번 작업에서 진행하지 않았다.
