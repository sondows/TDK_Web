# TDKKDS 간헐적 HTTP 500 원인 정밀 조사 — 2026-12-05

## 조사 범위와 안전 조건

- 원인 분석 전용으로 수행했다. 조리 상태 처리/API/DB 로직은 수정하지 않았다.
- 개발 서버는 `DB_NAME=TDK_POS_TEST` 및 `/api/db-test`로 테스트 DB 연결을 확인했다. 운영 DB `TDK_POS`는 접근하지 않았다.
- 기존 서버를 추가 재시작하지 않았다. 조사 중 실행 중인 `localhost:3000` 서버는 계속 유지한다.
- 서버 API route에 요청 ID, task/action, 안전한 요청 스냅샷, 처리 phase, 예외 class/status/code/stack을 TEST 전용으로 임시 기록했다. 인증 정보·쿠키·직원 PIN·DB 비밀번호는 기록하지 않았다. 진단 코드는 조사 후 제거했고 해당 파일은 기준 소스와 diff가 없다.
- 기존 미커밋 변경은 보존했다. 특히 이미 변경된 `tests/kds-pot-controls.mjs` 등 조사 범위 밖 파일은 복원하거나 수정하지 않았다.

## 이전 실패 기록

앞선 테스트에서 `/api/kitchen/tasks/3058`의 `SET_BOIL_TIME` 요청이 HTTP 500을 반환한 기록이 있다. 당시 요청 요약:

- `expectedStatus=COOKING`
- `expectedChangedAtMs=1796458957557`
- `postCookTimerMinutes=7`
- task 3058, 3059 스냅샷 모두 같은 changedAt, boil time null
- 응답: `500 {"success":false,"message":"조리 상태를 변경하지 못했습니다."}`

task 2849 및 3007에서도 이전 실행의 500이 보고됐으나 요청 본문과 서버 stack은 확보되지 않았다. 실패 당시 서버 stdout이 연결되어 있지 않아 실제 서버 예외는 남아 있지 않다. 따라서 DB 반영 전 실패인지, 반영 후 응답 생성 실패인지, 다른 요청과의 경합인지 확정할 수 없다.

## 현재 코드 경로

`src/app/api/kitchen/tasks/[taskId]/route.ts`는 `SET_BOIL_TIME`에서 설정 조회 후 `saveKdsBoilTime`을 호출한다. `saveKdsBoilTime`의 stale snapshot·그룹 대상·상태 충돌은 `KdsActionError`로 반환되어 HTTP 4xx/409가 되며, DB/pool 등 그 밖의 예외는 route의 공통 catch에서 일반 HTTP 500 메시지로 변환된다.

그러므로 확인된 구현상 HTTP 500은 이 경로에서 처리되지 않은 예외를 뜻하지만, 기존 실패의 예외 종류와 발생 단계는 로그가 없어 판별할 수 없다. DB 잠금/풀 고갈을 원인으로 단정할 근거는 없다.

## TEST 전용 진단 및 비교

- 진단 로깅을 붙인 현재 개발 서버에서 POT controls Chrome 시나리오를 실행했다. 단일 및 그룹 `SET_BOIL_TIME` 저장은 정상 응답했고 fixture 정리와 설정 복원이 통과했다.
- table controls Chrome/API/DB 시나리오를 두 차례 실행했고 모두 통과했다. 설정된 동시 요청 경합에서 기록된 예외는 모두 `KdsActionError`/HTTP 409였다(예: 이미 완료 요청 중, task 상태 변경, 같은 POT 구성 변경). 예상된 충돌 응답이 HTTP 500으로 오분류되는 현상은 재현되지 않았다.
- 현재 진단 실행에서 `UnhandledError`, SQL error code, `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`에 해당하는 HTTP 500은 관측하지 못했다.
- 첫 실패 후 2~3초 대기하여 같은 버튼을 재시도하는 실제 사용자 순서는 HTTP 500 자체가 재현되지 않아 직접 비교하지 못했다. 재시도 테스트 PASS만으로 과거 오류가 해결됐다고 간주하지 않는다.
- TEST DB 사후 읽기 전용 task 집계에는 기존 WAITING 85건, COOKING 17건이 보였다. 이 집계는 열린 회차로 한정되지 않았으며, 기존 기준선과 행별 비교를 완료하지 못했으므로 잔여 기존 task의 소유/활성 여부를 단정하지 않는다. 테스트 runner는 fixture cleanup 및 bundle settings restoration PASS를 출력했다. 추가 DB 변경은 하지 않았다.

## 현재 결론

**근본 원인 미확정, 수정 보류.** 과거 HTTP 500 증거는 있으나 당시 stack/request 재료가 불완전하다. 새로 연결한 TEST 서버에서 끓이기 시간과 조리 경합 시나리오를 수행했을 때 500은 재현되지 않았고, 관측된 동시성 충돌은 정상 409였다. 서버 재시작 후 비재현은 해결 근거가 아니다.

다음 재현에서는 실패와 2~3초 뒤 재시도를 같은 진단 세션에서 기록하고, request ID로 API body/snapshot, 반환 status, DB 상태 전후, transaction/lock 및 원본 error code/stack을 결합해야 한다. 동일 증상 재발 시 임의 retry 추가나 locking 변경 전에 해당 증거를 먼저 확보한다.

## 검증 결과

| 검증 | 결과 |
|---|---|
| POT controls TEST DB + Chrome | PASS — 저장, 그룹 동작, 완료 흐름, fixture/settings 복원 |
| Table controls TEST DB + Chrome (2회) | PASS — 취소/완료/경합/새로고침/회차 경로, fixture/settings 복원 |
| 진단 로그 HTTP 500 / 일반 예외 / DB lock | 재현 없음 |
| 동시 요청 충돌 상태 | 관측된 요청은 `KdsActionError`, HTTP 409 |
| 전체 KDS 단위 테스트 | 이전 정식 실행 27개 파일, 224건: 218 PASS / 0 FAIL / 0 SKIP / 6 TODO. 본 조사에서는 전체 runner를 다시 실행하지 않음 |
| TypeScript | PASS — `node node_modules/typescript/bin/tsc --noEmit` |
| ESLint | PASS — route 파일 |
| `git diff --check` | PASS — 기존 파일의 LF/CRLF 경고만 출력, 공백 오류 없음 |
| 프로덕션 빌드 | 본 조사에서 미실행 — 제품 소스 변경이 없고 기존 개발 서버를 유지했음 |
| 실제 사용자 첫 500→2~3초 재시도 | 미검증 — 새 실행에서 첫 500 미재현 |

기존 전체 KDS 기준선의 상세는 `checkpoints/20261205-kds-final-integration-stage1.md`를 참고한다.