# TDKKDS 조리상태 즉시 오류 진단 — 2026-12-05

## 판정과 변경 범위

**원인 미확정.** 사용자 증상인 즉시 오류 → 2~3초 후 재클릭 성공은 실제 재현되지 않았다. UI가 빠르게 바뀌거나 응답 시간이 짧다는 이유로 HTTP 500·DB 잠금·폴링을 원인으로 단정하지 않는다.

기존 미커밋/미추적 변경을 확인하고 보존했다. 제품 코드 추가 변경은 `src/app/api/kitchen/tasks/[taskId]/route.ts`에 한정한다. 기존 `logUnexpectedKdsError`에 `elapsedMs`를 더하고 POST 진입 시 monotonic 시각을 기록한다. 기존 로그와 마스킹은 그대로 유지한다. 클라이언트/서버 조리 로직·SQL·인증·UI·자동 재시도·API 응답 계약은 수정하지 않았다.

## 오류 안내의 실제 경로

검색한 `src`에는 정확한 “조리상태를 변경할 수 없습니다” 문자열이 없다. 현재 서버의 일반 오류 문구는 “조리 상태를 변경하지 못했습니다.”이다. 화면에서는 `KitchenClient.tsx`의 `error` state가 `role=alert` 문단으로 렌더링된다(현재 약 1586행).

| 경로 | 현재 처리 및 구분 |
|---|---|
| 일반 메뉴 조리 시작 | `startTaskOptimistically`(약 261행): 클릭 시 task의 status/changedAt snapshot을 body로 보내며, 서버 JSON 실패를 Error로 바꾼다. catch는 refresh 후 Error.message 또는 일반 fallback을 표시한다. |
| 상태·개별 완료 요청/취소 | `changeStatus`(약 439행): `STATUS`, `REQUEST_COMPLETION`, `CANCEL_COMPLETION` 전송. 응답 JSON의 실패/업무 메시지를 catch로 전달하고 refresh 후 표시한다. |
| 일반 MENU/TIME/ACK | `act`(약 392행): 비정상 응답 처리. COOKING의 MENU 취소에서 HTTP 409는 별도로 refresh 후 return하여 안내를 생략하는 기존 분기가 있다. |
| SIMPLE 완료 | `toggleSimpleCookCompletion`: 별도 단순조리 문구와 API 메시지. |
| 끓이기 저장 | `saveBoilTime`(약 593행): snapshot 목록과 시간을 전송하고 실패 시 refresh 후 API 메시지 또는 “끓이기 시간을 저장하지 못했습니다.” 표시. |
| 테이블/대표 버튼 | `advanceCookingTableTasks`·`handleTableButton` 등: 테이블 start/complete API를 사용하며 테이블 전용 fallback도 있다. 모든 버튼이 task route만 사용하는 것은 아니다. |
| HTTP 409 | task route의 `KdsActionError`는 기존 메시지/상태 반환. 클라이언트의 대부분 경로는 메시지를 표시한다. 기존 일부 취소 409 예외 처리와 구분한다. |
| HTTP 500 JSON | task route의 일반 catch → 안전한 서버 로그 → 기존 500 JSON 메시지 → 클라이언트 Error.message → alert. |
| 비JSON/프록시 오류 | `readJsonResponse`가 content-type/JSON 파싱을 확인하고 `ApiResponseError`를 던진다. 409/500/비JSON에 따른 별도 기존 fallback이 있으며, 개발 모드에는 응답 분류 console.warn도 있다. |
| 네트워크/요청 취소 | fetch reject가 catch로 전달되면 Error.message가 표시된다. 이 경우 HTTP 상태가 없을 수 있으며 500과 동일시할 수 없다. 이번 실검증에서는 미관측. |
| API 호출 전 동기 실패 | handler의 guard는 return하여 요청/오류 안내를 만들지 않는다. JSON 생성은 try 안이므로 생성 오류는 catch 가능. 일부 optimistic/ref 변경은 try 밖에 있어 예외가 나면 자동으로 같은 alert 경로에 들어가는 구조가 아니다. 코드상 가능성과 실제 발생은 구분해야 한다. |

요청 중 pending/ref guard와 disabled 조건이 중복 클릭을 제한한다. guard 자체는 “조리 상태를 변경하지 못했습니다.”를 설정하지 않는다. 버튼이 잠시 반응하지 않는 것과 오류 안내 출현을 구분한다.

## 클라이언트 폴링·복구

- `refresh`(약 182행)는 `/api/kitchen` 조회, refresh request ID 일치 확인, `tasksRef`와 React state를 갱신한다. 응답 수신 시각 `receivedAtMs`와 serverNowMs로 clockOffset을 갱신한다.
- `setInterval` 폴링은 2,500ms이며 active mutation이 없을 때 refresh한다. 진행 중 refresh는 새 호출을 생략할 수 있다.
- 상태 mutation은 기존 task의 `status`, `changedAtMs`를 expected snapshot으로 보내고, optimistic UI는 별도로 표시한다. 서버 응답 버전/시작 시각을 반영하는 기존 처리도 유지한다.
- 실패 catch는 다음 주기 폴링만 기다리는 것이 아니라 `await refresh()`를 호출한 뒤 오류를 표시한다. 이후 정상 refresh가 오류를 지울 수 있다.
- 따라서 2~3초 뒤에는 최신 snapshot·pending 해제·오류 해제 등이 달라질 수 있지만 이번에 실패/성공 쌍이 없어 인과관계를 입증하지 못했다.

## 상시 HTTP 500 로그

`logUnexpectedKdsError(error, taskId, action, requestStartedAt)`는 기존 KdsActionError 분기 다음의 예상 밖 예외에서만 호출한다.

- UUID requestId, UTC time, POST/path/action/task ID, **POST 함수 진입부터 오류 처리까지 elapsedMs**, errorName/code, 마스킹한 message와 stack frame.
- HTTP 요청 수신부터 proxy/Next route 진입까지의 시간은 elapsedMs에 포함되지 않는다. Chrome 네트워크 시간과 직접 동일한 값이 아니다.
- 원본 error 객체·SQL·parameters·body·전체 headers는 출력하지 않는다. 기존 비밀 환경값/따옴표 값/URL/인증 필드/이메일/전화/SQL 마스킹 및 stack frame 선택을 유지한다. 비정형 텍스트의 모든 개인정보를 탐지하는 범용 보장은 아니다.
- 정상 요청은 상세 로그를 남기지 않으며 409는 기존 분기로 return한다. 출력 실패도 기존 500 응답을 깨지 않게 보호한다. 로그를 소스에 계속 유지한다.
- 인증 조회 및 입력 파싱 중 기존 try 밖에서 던져진 오류, 테이블 전용 route의 오류는 이 task route 로그 범위 밖이다. 예외 경계 이동이나 다른 route 수정은 하지 않았다.

`tests/kds-http500-logging.test.mjs` 3건 PASS: UUID/action/task/code/message/frame/elapsedMs, 민감값 비노출, 정상/409 무로그, 기존 500 계약, logger 실패 시 응답 보존. 실제 서버에 강제 오류 분기는 없다. 모의 로그 검증이 실제 간헐 500 재현을 뜻하지 않는다.

## 실제 서버 로그 확인 방법

현재 `node server.cjs` 개발 서버의 stdout/stderr가 연결된 터미널에서 Next 요청 로그를 확인했다. task 3264의 동시 START는 서버 로그상 39ms/409와 47ms/200, 교차 task 3268은 41ms/409와 56ms/200이었다. 이번 실행에 `[KDS_HTTP500]`은 관측되지 않았다. 500 기록 자체는 위 모의 테스트의 console spy로 검증했다.

로컬 재발 시 실행 터미널에서 `[KDS_HTTP500]`을 검색하고 인접한 경로·task/action·time과 requestId·elapsedMs·errorCode/frame을 확보한다. 로그 ID는 HTTP 응답에 추가되지 않으므로 Chrome 시간/task/action과 함께 대조해야 한다. 파일 기록/영구 보존/회전 설정을 새로 추가하지 않았다.

향후 NAS에 별도 승인으로 적용한 뒤에는 현재 저장소의 `docker-compose.yml` 서비스명이 `tdk-pos`이므로 배포 디렉터리에서 `docker compose logs --since 10m tdk-pos` 또는 `docker compose logs -f tdk-pos`로 stdout/stderr를 확인한다. 이 명령은 이번에 NAS에서 실행하지 않았다. 실제 NAS 로그 드라이버/보존 기간/관리 UI는 조회하지 않았으므로 현장 환경 확인이 필요하다. 비Docker 실행이라면 해당 프로세스 관리자의 stderr 수집 위치를 사용한다.

## Chrome 실제 요청 시간·DB 반영

TEST DB 확인 후 실행: `node tests/kds-addon-completion.integration.mjs --immediate-diagnostics`.

| 요청 | task | expectedStatus / changedAt | HTTP | body 읽기 완료까지 | DB/화면 |
|---|---:|---|---:|---:|---|
| 일반 STATUS 시작 | 3260 | WAITING / null | 200 | 77.2ms | COOKING 확인 |
| 대표 POT STATUS 시작 | 3261 | WAITING / null | 200 | 57.3ms | POT·연결 ADDON COOKING |
| SET_BOIL_TIME | 3261 | COOKING / 1796472731760 | 200 | 65.4ms | 7분 저장, 페이지 재탐색 후 표시 유지 |
| REQUEST_COMPLETION | 3261 | COOKING / 1796472731760 | 200 | 88.6ms | 요청 저장, 기존 완료 흐름 후 POT·ADDON DONE |

테스트 페이지에서 fetch를 감싸 타임스탬프·선택한 snapshot·HTTP/응답 요약만 기록했다. 이는 제품 클라이언트 로깅 변경이 아니다. timings는 헤더 수신과 clone JSON 완료를 나눠 기록하며 계측 자체의 작은 오버헤드가 있다. poll의 전송/수신/serverNow도 별도 기록했다. alert 관측 0, 네트워크 예외 0, 실제 500 0이었다.

원본 측정: `.codex-backups/kds-immediate-request-timings.json`, 화면 `.codex-backups/kds-immediate-diagnostics.png`. 향후 이 runner에서 실제 실패하면 fixture 정리 전에 `.codex-backups/kds-immediate-failure.json`에 브라우저 요청 기록과 세 task의 상태/시작·완료·변경 시각을 읽기 전용으로 저장한다. 자동 재시도는 추가하지 않았다.

## 실행 횟수·실패 및 재클릭

완료된 측정 실행 기준:

| 시나리오 | 실행 | 성공/예상 충돌 | 실제 비예상 실패 |
|---|---:|---|---:|
| 일반 메뉴 Chrome 시작 | 1 | 200 1건 | 0 |
| POT+ADDON Chrome 시작·완료 요청 | 각 1 | 200 각 1건 | 0 |
| Chrome 시간 저장·페이지 재탐색 | 1 | 200/값 유지 | 0 |
| 같은 SOLO 동시 START | 1쌍 | 200/409 | 0 |
| 대표 POT 동시 START | 1쌍 | 200/409, 독립 ADDON 유지 | 0 |
| 같은 SOLO 동시 완료 요청 | 1쌍 | 409/200, 단일 pending 요청 | 0 |
| 시작·완료 교차 | 2쌍, 호출 순서 반전 | 두 경우 200/409 | 0 |
| 두 독립 Chrome 프로필 최종 상태 | 2프로필 | 모두 COOKING 일치 | 0 |

사전 계측 실행 1회는 optimistic 화면 표시 직후 DB를 너무 일찍 비교해 WAITING/COOKING assertion이 실패했다. 서버 응답을 기다리지 않은 검사 시점 문제여서, 응답 수신을 기다리도록 테스트만 수정했다. 실제 HTTP 500이나 사용자 오류를 재현한 것으로 계산하지 않는다. 그 실행 fixture도 정리됐다.

첫 실패 후 2~3초 재클릭은 **미검증**이다. 실제 실패가 없었으므로 불필요한 재시도를 수행하지 않았다. 첫 요청 미도착/409/500/DB 반영 후 응답 실패/응답 전 브라우저 예외 중 사용자 증상이 무엇인지는 미확정이다.

## 서버·DB 판정과 보호

서버는 기존 트랜잭션과 row lock 안에서 expected status/version을 검사하고 KdsActionError로 충돌을 반환한다. 업무 오류와 SQL/pool 등 예상 밖 예외의 route 경로는 구분된다. 기존 commit/rollback/release와 요청 순서는 수정하지 않았다. 이번 관측의 정상적인 빠른 409를 과거 500의 원인으로 해석하지 않는다.

실제 DB명은 `TDK_POS_TEST`. 사전 `kds-stage1-audit.mjs --before`, 사후 같은 script 인자 없이 비교하여 **기존 task 전체 행·회차 전체 행·KDS 설정 정확한 일치 PASS**. fixture만 정리하고 설정은 변경하지 않았다. 열린 회차 활성 task 0, CLOSED WAITING 83/COOKING 17, CANCELLED WAITING 2로 이전과 같다. 테스트 동안 종료 회차 102건은 기존 KDS 응답에 노출되지 않음도 확인했다. 운영 DB/NAS 접근·스키마 변경·커밋·푸시는 하지 않았다.

## 품질 검사

- 로그 회귀: 3 PASS. TypeScript PASS. 변경 route·테스트 ESLint PASS.
- 현재 검색한 전체 `src/lib`, `tests`의 `kds-*.test.mjs` 27개 파일: **223 등록 / 217 PASS / 0 FAIL / 0 SKIP / 6 TODO**. `--experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test`로 각 파일 실행했다.
- 이전 단계 실제 결과와 동일하다. 사용자 기준 218 PASS와의 과거 집계 범위 차이는 여전히 미확정이며 건수를 맞추려고 기존 assertion/TODO를 변경하지 않았다.
- `git diff --check` PASS, 기존 LF/CRLF 경고만 유지.
- 프로덕션 빌드 PASS. 기존 `menu-image-storage.ts:18,34` 동적 파일 경로 경고 2건, 신규 경고 없음.

## 후속 권장

상시 로그와 네트워크 시간 측정 경로는 준비됐다. 간헐 오류의 해결로 판단할 수 없으며 조리 로직 추가 수정은 보류한다. 실제 재발 시 Chrome Request/Response/Timing과 같은 task/action/시간의 서버 로그, 첫 요청 직후 DB 상태를 먼저 확보한다. DB 반영을 확인한 뒤 안전한 재클릭만 비교한다. task route 외 table route·인증/프록시 경로에서 오류가 발생하면 해당 경로의 원본 증거를 별도 조사한다.
