# TDKKDS B03 조리 시작 응답 상태 패치 중복 통합

작성일: 2026-12-05 (Asia/Seoul)

## 1. 조사와 공통화 범위

분석 보고서 및 B01·B02·A04 기록과 현재 KitchenClient.tsx를 확인했다. 기존 미커밋·미추적 작업을 보존하고 B03만 처리했다.

중복은 startTaskOptimistically와 handleTableButton의 START 응답 분기에서 각각 projection용 객체와 tasksRef/state용 객체를 만드는 네 곳이다. 동일한 7개 필드를 반복 구성하지만 응답 검증과 취소·재조회 흐름은 달랐다.

| 기존 경로 | 응답 및 대상 | 유지한 차이 |
|---|---|---|
| 일반 개별 MENU/STATUS 시작 | /tasks/:taskId, changedAtMs 필수 | 단일 ID, startedAtMs 누락 시 changedAtMs, bulkStartId=null, operation의 취소 시간 fallback |
| 대표 찌개/테이블 START | /tables/:sessionId/start | 서버 taskIds 집합, batchStartId, startedAtMs를 시작/변경 시각에 적용, operation 및 ADM 기반 취소 시간 fallback |
| startWaitingTableTasks | 테이블 시작 후 batch 정보만 보관 | 같은 projection/ref/state 반영 코드가 없으므로 그대로 유지 |
| startVisibleTableTasks | START_VISIBLE 및 스냅샷 전송 | success 확인 후 재조회하며 시작 패치 응답을 사용하지 않으므로 그대로 유지 |
| 독립 일반 SOLO | 개별 시작 핸들러 | 다른 task에 패치를 확대하지 않음 |
| 독립 ADDON | 기존 beginAddonCountdown/submitAddonCompletion | 원래 3초 완료 대기·취소 경로이며 일반 시작으로 바꾸지 않음 |

대표 task와 연결 ADDON은 기존 서버·그룹 판정대로 처리한다. COMPONENT가 있는 독립 ADDON 정책, 주문 묶음, 완료 예약·완료 취소 코드는 통합하지 않았다.

## 2. 실제 변경

KitchenClient.tsx 35행에 비export 순수 함수 buildStartedTaskPatch를 추가했다.

```ts
const buildStartedTaskPatch = (changedAtMs: number, startedAtMs: number, startSource: KdsIndividualButton | "TABLE",
  bulkStartId: string | null, startUndoWindowMs: number) => ({
  status: "COOKING" as const, previousStatus: "WAITING" as const, changedAtMs, startedAtMs,
  startSource, bulkStartId, startUndoWindowMs,
});
```

현재 호출 위치는 개별 응답의 302·307행, 테이블 START 응답의 1304·1308행이다. 기존 객체 구성 네 곳만 함수 호출/객체 spread로 바꿨다. 매번 새 객체를 반환하며 입력·외부 상태를 수정하지 않는다.

기존 호출부가 응답의 fallback을 계산해 전달한다. 공통 함수는 API 응답 해석·유효성 검증·시간 보정·대상 선정·상태 변경을 수행하지 않는다. 새 데이터 계약·상태 관리 구조·모듈·hook을 만들지 않았다.

유지한 실행 순서:

1. 기존 클릭 가드·operation 등록·초기 낙관적 projection.
2. 기존 URL·본문·순서로 API 요청 및 성공/401/실패 판정.
3. 기존 대상에 서버 응답 projection.
4. tasksRef.current.map → setTasks(current.map).
5. 경로별 기존 refresh, 빠른 취소/완료 예약 처리.
6. 기존 catch의 재조회·오류 안내와 finally의 projection/operation 해제.

완료 예약에서 따로 만드는 startedTasks 객체도 변경하지 않았다. JSX·CSS·버튼 핸들러 연결·ref/state 구조·의존성 배열과 서버 시각 보정은 그대로다.

## 3. 변경 파일

- src/app/kitchen/KitchenClient.tsx: 순수 패치 함수 추가 및 객체 생성 네 곳 교체.
- src/lib/kds-start-response.test.mjs: 패치 값과 실제 핸들러의 상태 반영/실패 복구 회귀 3건.
- tests/kds-start-response.mjs: 실제 Chrome/API/격리 DB 시나리오.
- tests/kds-addon-completion.integration.mjs: --start-response 선택 분기와 기존 묶음 설정 저장·복원 조건에 해당 옵션만 추가.
- PLANS.md 및 본 체크포인트.

기존 integration runner의 인증·fixture·정리 기능을 재사용했다. 제품 인증/서버/API/DB SQL과 다른 정리 후보는 수정하지 않았다.

## 4. 수정 전후 동등성

작업 전 실제 KitchenClient를 .codex-backups/kds-b03-gE95Fw/client.tsx에 보관했다. AST에서 수정 전후 실제 두 핸들러를 추출하고 VM의 동일한 fetch·projection·state/ref·refresh 환경에서 실행했다.

8개 경로(개별 MENU/STATUS, 테이블 MENU/STATUS/TABLE 각각 선택/전체) × 응답 경계 10종 × 상황 7종 = 560건에서 다음 기록이 동일했다.

- URL·요청 본문·횟수·순서.
- projection 대상과 값, tasksRef 및 React state 갱신 순서·최종 값.
- changedAtMs와 startedAtMs의 차이·누락·null·0 및 취소 시간 fallback.
- 정상, API 실패, success=false, 필수 응답 누락 및 401.
- 응답 전 취소 예약, refresh 중 취소 예약, DIRECT/STATUS 완료 예약.
- refresh 시점·횟수, 오류 안내, finally 해제 및 미대상 task 보존.

테이블 기본 정책을 새로 재현하는 테스트가 아니라, 기존 START 경로에서 응답 처리의 동등성을 비교했다. 대표/첨가 선정 정책 자체는 기존 관련 단위와 실제 Chrome 시나리오로 별도 확인했다.

상시 회귀 3건은 명시적 예상값도 검증한다: 패치의 7개 필드와 새 객체 반환, 개별 시간 fallback·ref→state→refresh 순서와 실패 복구, 테이블의 반환 ID만 적용·batch/입력 버튼·요청 본문 유지. 테스트 첫 실행의 누락된 finally setter mock은 보완한 뒤 통과했다. 제품 수정으로 해결한 실패는 없다.

## 5. Chrome 및 TDK_POS_TEST 통합

.env.local의 DB_NAME=TDK_POS_TEST와 상속 DB_NAME 미설정을 확인하고, 기존 로컬 서버의 /api/db-test에서도 실제 DB 이름을 확인한 후 fixture를 생성했다. 이미 실행 중인 개발 서버를 재사용했다. 운영 DB·운영 주문은 사용하지 않았다.

실행:

```text
node tests/kds-addon-completion.integration.mjs --start-response
```

실제 로컬 Google Chrome headless/CDP와 기존 테스트용 직원·신뢰 토큰·세션 fixture를 사용했다. 인증 코드를 우회하거나 변경하지 않았다. Chrome 클릭은 실제 DOM 버튼을 통해 수행하고 서버 API 응답 및 DB 행과 대조했다.

| 시나리오 | 최종 확인 결과 |
|---|---|
| 일반 MENU 시작 | 응답을 900ms 늦춘 동안 낙관적 COOKING 표시, 실제 응답 후 시작/변경 시각 일치, 요청 1건, 다른 메뉴 WAITING 유지 |
| STATUS 실패/복구 | 테스트 브라우저에서 503 응답 주입, 기존 오류 문구 및 WAITING 복구, DB 미변경, 재시도 후 COOKING |
| 빠른 같은 MENU 재클릭 | 시작 응답 대기 중 취소 예약, WAITING 시작 1건과 COOKING 취소 1건, 두 응답 완료 후 DB/UI WAITING |
| 묶음 ON 대표 찌개 | 같은 회차 두 POT를 대표 행으로 시작, 연결 ADDON 포함 서버 task ID 3개 및 시작 시각 일치 |
| 대표 빠른 MENU 재클릭 | 서버 응답 대기 중 두 번 클릭해도 테이블 START 요청은 1건, 기존 정책 유지 |
| 독립 일반 메뉴 | 대표 시작에서 WAITING 유지 후 자체 STATUS 클릭으로 COOKING |
| 독립 ADDON | 대표 시작의 대상에서 제외, 기존 완료중 카운트 진입 후 재클릭 취소, 완료 API 요청 없이 DB WAITING |
| 탭/새로고침 | 매장→주방 전환 및 페이지 재탐색 후 일반·대표 조리 상태 유지 |
| 묶음 OFF | 같은 주문 ADDON만 기존대로 연결/조리중, 다른 주문 POT는 별도 버튼으로 WAITING 유지 |

최종 전체 실행은 종료 0이며 fixture cleanup과 bundle settings restoration도 모두 PASS를 확인했다. 실패한 준비 실행마다 기존 runner가 fixture 및 설정을 정리/복원한 것도 확인했다. 스크린샷 .codex-backups/kds-b03-start-response.png를 저장하고 확인했다.

초기 통합 검증 보완 사항:

- 샌드박스에서 테스트 DB 직접 접속이 EACCES로 차단되어, TEST DB 이름을 검사하는 동일한 격리 runner를 승인된 네트워크 범위로 실행했다.
- 기본 ADDON 설정은 기존 정책상 POT 영속 task에 합쳐져 예상 task 수가 달랐다. fixture 메뉴에 별도 그룹 키를 지정해 독립 영속 ADDON을 만들고 기존 표시 연결 정책을 검증했다.
- 낙관적 COOKING/WAITING은 서버 반영보다 먼저 표시된다. UI만 기다리던 검증을 실제 응답 완료와 버튼 활성화까지 기다리도록 보완했다.
- displayAddonTaskIds는 클라이언트 계산 정보이므로 원본 API에 있다고 가정하던 검증을 DB 상태와 실제 대표 메뉴의 첨가 문구 확인으로 바꿨다.

이 문제들은 테스트 가정/대기 조건을 고쳐 해결했다. 제품 로직을 바꾸거나 검사를 생략해 통과시키지 않았다.

## 6. 전체 KDS 단위

기존 범위 src/lib/kds-*.test.mjs, tests/kds-*.test.mjs 및 주방 로그인 route.test.mjs를 기존 alias loader로 실행했다.

```text
node --experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>
```

26개 파일 / 등록 225건 / PASS 212 / FAIL 0 / SKIP 2 / TODO 11.

A04의 25개 파일 / 등록 222 / PASS 209에서 새 회귀 3건만 증가했다. SKIP·TODO를 PASS에 포함하지 않았고 기존 B06 계약 테스트를 변경하지 않았다. model 59, grouping 52, 대표 정책 11, 현재 보호 5, table-double-click 5, completion-cancel 15건 등 관련 기존 테스트도 통과했다.

## 7. 품질 검사

- TypeScript: 빌드 종료 후 npx.cmd tsc --noEmit --incremental false, 종료 0.
- 변경 파일 ESLint: KitchenClient.tsx 및 위 테스트 3개 파일, 종료 0, 경고 없음.
- git diff --check: 종료 0.
- 프로덕션 빌드: npm.cmd run build, 종료 0. 컴파일 10.9초, 내부 TypeScript 8.8초, 정적 페이지 142개 생성 완료.
- 기존 menu-image-storage.ts 18·34행 동적 filesystem 추적 경고 2건 유지. 새 빌드 경고 없음.
- 기존 Node alias loader의 experimental 안내는 제품 빌드 경고와 구분한다.

## 8. 기존 변경사항 보존

이번 대상 6개 파일을 제외한 프로젝트 내 기존 비제외 파일 1,424개의 경로+내용 SHA-256이 작업 전후와 빌드 후 동일했다.

```text
89b9c1541818d816f28025b945fe3d959406c8e6c0a7d762dad9d28d7fd0fa5c
```

KitchenClient도 보관한 작업 전 파일에 helper 추가와 네 객체 교체만 적용한 예상 전체 파일과 정확히 일치했다. runner도 기존 파일에 선택 flag/분기 두 부분만 추가한 예상 내용과 일치했으며 원래 줄바꿈을 유지했다.

```text
KitchenClient 수정 전: 17413a3df993191742ddd99df3e348e58ef52ef2ba5439d2b81df59a2af85c28
KitchenClient 수정 후: a7335cf05ad7f877e2a9ae9cf5f5b0b7828139d09ec6cc3b94c925abf022d280
integration runner 수정 전: 990a76242cd2ce4855c1bb15c655f21ba16de34cf8a0581d350f52818dfcda6c
integration runner 수정 후: 3abf39740b8fc01bbb623dfa6fe5f51cc99b60117beaaceee92b3c36b56c7e85
```

기존 서버·API·SQL·인증·타이머·완료·색상·집계·UI와 POS/ADM/QR 작업을 보존했다. 전체 restore/reset, Git 커밋·푸시·NAS 배포를 하지 않았다.

## 9. 미검증 및 다음 후보

B03의 공통화 범위와 필수 Chrome 시작 검증은 완료했다. 의미가 다른 시작/완료 처리 흐름은 유지했으며 통합 보류 항목은 없다.

실제 두 브라우저의 동시 조작·폴링 경합, Chrome에서 예약 완료 및 COMPONENT 포함 독립 ADDON의 개별 시나리오는 별도로 실행하지 않았다. 예약/refresh 경로는 560건의 VM 비교, COMPONENT 정책은 기존 단위와 소스 보존으로 확인했다. 운영 환경과 실제 기기/터치 검증은 미실행이다.

분석서의 다음 후보는 B04(설정값의 순수 파싱 부분)이며 이번에는 착수하지 않았다.
