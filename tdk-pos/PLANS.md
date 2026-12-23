# TDKON 단계별 개발 계획

## 사용법과 상태 기준

새 개발 목표를 받으면 현재 코드와 DB 의존성을 먼저 분석하고 이 표를 목표에 맞게 갱신한다. 각 단계에는 코드 분석, 최소 수정, 관련 테스트, 결과 확인을 순서대로 기록한다. `PASS`는 실제 검증 결과와 복구 지점을 남긴 경우에만 부여한다. 문제가 나면 해당 단계에서 원인을 수정하고 다시 검증한다. 같은 문제가 두 번 반복되면 다음 기능 단계로 넘어가지 않고 실행 코드·DB·API·화면·인증 로직·환경·배포 상태를 확인한다.

현재 목표: ADM 최초 인증 문제를 해결하고 POS·ADM·KDS 인증 흐름을 순차적으로 검증한다. HOS는 향후 개발 대상이다. 운영 DB `TDK_POS`의 변경, 인증 보안 정책 변경, 대규모 삭제, 운영 배포는 사용자 승인 후 진행한다. 개발 DB는 `TDK_POS_TEST`이다.

## 현재 기준선

- 2026-10-30: 기존 작업 트리에 프로그램 신뢰 토큰·마스터 비밀번호 복구 관련 수정 및 미추적 파일이 다수 존재한다. 이 코드는 단계별 검증 기록이 없어 완료로 간주하지 않는다.
- 앞선 점검에서 프로덕션 빌드와 TypeScript 검사는 통과했다. 변경 파일 대상 ESLint는 통과했으며, 전체 소스 ESLint에는 기존 파일의 오류가 남아 있다. 이 결과는 아래 개별 단계의 `PASS` 근거가 아니다.
- 인증 흐름과 DB 전환 설명은 `docs/program-trust-rollout.md`에 있다. 운영 DB와 NAS 배포는 진행하지 않았다.

## ADM 최초 인증 단계

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 기존 ADM 계정 및 마스터 비밀번호 상태 확인 | `scripts/check-owner-first-auth-test.cjs`, `TDK_POS_TEST` 읽기 전용 조회, 계획 기록 | 개발 DB 연결 및 계정 식별 | 조회 결과와 이후 복구 분기 | 대상 계정·최고관리자 권한·비밀번호 해시·PIN·잠금·복구 권한 상태를 확인하고 결과 기록 | 읽기 전용 스크립트 실행 및 조회 항목 확인 | PASS |
| 2 | ID 입력과 서버 상태 조회 연결 | `ProgramTrustGate.tsx`, ADM 신뢰·복구 상태 API | 1 PASS | ADM 최초 인증 화면·API | ID 입력 후 서버 상태가 의도된 화면 전환에 반영되고 계정 정보가 무단 노출되지 않음 | 관련 상태 전환 단위 테스트와 개발 환경 API 확인 | PASS |
| 3 | 마스터 비밀번호 미등록 시 등록 버튼 표시 | `ProgramTrustGate.tsx`, 복구 상태 API | 2 PASS | ADM 화면 분기 | 유효한 복구 권한이 있을 때만 등록 버튼이 표시됨 | 유효·만료·부재 복구 권한 화면/API 테스트 | PASS |
| 4 | 마스터 비밀번호 등록 및 저장 | 복구 등록 API, `staff` 해시, 개발 DB 스키마 | 3 PASS, 개발 DB 스키마 확인 | 최고관리자 인증 정보·기존 세션 | 유효한 권한으로 해시가 저장되고 권한이 일회용으로 소비되며 세션이 무효화됨 | 개발 DB 통합 테스트, 재사용·만료·실패 경로 확인 | PASS |
| 5 | ID + 마스터 비밀번호 인증 | ADM 신뢰 등록 API, 비밀번호 검증 로직 | 4 PASS | ADM 최초 인증·시도 제한 | 올바른 자격만 통과하고 오류·잠금 정책이 유지됨 | 성공·실패·잠금 테스트와 개발 환경 API 확인 | PASS |
| 6 | 프로그램별 보안토큰 발급 및 검증 | 신뢰 토큰 API·쿠키·DB·호스트 접근 검사 | 5 PASS | POS·ADM·KDS 신뢰 상태 | 토큰이 프로그램별로 분리되고 서버 검증·폐기가 작동함 | 토큰 발급·교차 사용 거절·폐기 테스트 | PASS |
| 7 | 개인 PIN 등록 또는 기존 PIN 인증 | PIN API, 개인 PIN 정책, 로그인 화면 | 6 PASS | 직원 PIN·업무 화면 진입 | 새 PIN 등록 또는 기존 PIN 확인 후에만 세션이 생성됨 | PIN 등록·오입력·재시도·세션 생성 테스트 | PASS |
| 8 | 재접속 시 토큰 + PIN 로그인 | POS·ADM·KDS 로그인 API·화면 | 7 PASS | 재접속 인증 | 유효 토큰에 개인 PIN을 요구하고 무효 토큰은 최초 인증으로 돌아감 | 재접속·쿠키 만료·토큰 폐기 테스트 | PASS |
| 9 | 퇴사·프로그램 권한 변경 시 인증 무효화 | 직원 변경·퇴사 API, 토큰·세션 조회 | 8 PASS | 직원 권한·기존 세션 | 퇴사 또는 권한 해제 직후 해당 토큰과 세션이 거절됨 | 퇴사·비활성화·권한 해제 통합 테스트 | PASS |
| 10 | POS·ADM·KDS 통합 회귀 검증 | 관련 API·화면·테스트, 배포 준비 기록 | 1~9 PASS | 세 프로그램 인증 및 기존 기능 | 개발 환경에서 전체 흐름과 기존 정상 기능을 확인하고 결과·DB 변경·배포 필요 여부 기록 | 관련 테스트 모음, 빌드, 개발 환경 시나리오 점검 | PASS |

## 단계 기록

### 1단계 — PASS

- 분석: 기존 `check-owner-first-auth-test.cjs`는 `DB_NAME=TDK_POS_TEST`를 강제하고 `sondows` 계정의 권한·마스터 비밀번호 해시 존재 여부·PIN·로그인 잠금·복구 권한 수만 읽기 전용으로 조회한다.
- 검증: `node scripts/check-owner-first-auth-test.cjs` 실행 성공. `TDK_POS_TEST`에서 `sondows`는 단일 행(`staff_id=1`)이며 활성 최고관리자이고 ADM 권한과 개인 PIN, 관리자 2차 비밀번호가 있다. 마스터 비밀번호 해시는 `NULL`, 로그인 잠금은 없고 활성 복구 권한은 0건이다. 만료 1건·폐기 3건이다. 해시나 토큰 값은 출력하지 않았다.
- 체크포인트: `checkpoints/20261030-adm-auth-stage-01.md`에 읽기 전용 검증 결과와 다음 분기를 기록했다. 계정 및 운영 DB 데이터는 변경하지 않았다.

### 2단계 — PASS

- 분석: 기존 화면은 복구 링크의 서버 상태 조회 결과로 ID를 읽기 전용으로 채우고 즉시 등록 단계로 이동했다. 상태 API는 유효한 복구 권한과 일치하는 ID를 함께 검증한다.
- 수정: 복구 화면에서 ID 확인 단계를 추가하고, 제출한 ID와 복구 권한으로 상태 API를 다시 호출한다. 다른 ID·무효 권한은 다음 단계로 진행하지 않는다. API 요청·응답 처리는 `master-recovery-client.ts`에 둔다.
- 검증: 상태 전환과 클라이언트 API 계약 단위 테스트 5건 통과, 변경 파일 ESLint 및 TypeScript 통과. `TDK_POS_TEST` 스키마 확인 통과. `integration-master-recovery-test.cjs`는 유효·다른 ID·무효 권한의 API 응답을 확인하고 임시 계정 정리를 완료했다. 브라우저 클릭 경로는 10단계 통합 검증에서 다시 확인한다.
- 체크포인트: `checkpoints/20261030-adm-auth-stage-02.md`에 수정 파일과 검증 결과를 기록했다.

### 3단계 — PASS

- 분석: 서버는 `passwordConfigured`를 반환하지만 기존 화면 버튼은 그 값을 사용하지 않았다. 만료 검증은 DB 현지 시각의 `DATETIME`을 앱 서버 시각과 비교해 약 9시간 어긋났다.
- 수정: ID 확인 응답의 비밀번호 상태에 따라 등록/재설정 버튼과 안내를 구분했다. 복구 상태 조회와 등록 API의 만료 판정을 DB `NOW()`로 통일했다. 상태 쿠키 유효기간도 DB의 남은 시간으로 계산한다.
- 검증: 관련 단위 테스트 6건, TypeScript, 변경 파일 ESLint 통과. 개발 DB 통합 검사에서 무효·다른 ID·만료 권한이 거절되고 유효 권한이 처리됐다. 헤드리스 Chrome에서 ID 확인, 미등록 계정의 등록 버튼, 만료 링크 차단, 기존 비밀번호 계정의 재설정 버튼을 확인했다.
- 오류 분석: 개발 DB의 복구 상태 조회 제한 키가 55회로 누적돼 429가 화면 검사를 가렸다. 테스트가 해당 키를 검사 동안 분리하고 원래 값으로 복원하도록 수정했다. 검사 후 55회 복원 확인.
- 체크포인트: `checkpoints/20261030-adm-auth-stage-03.zip`에 이 단계의 코드·테스트·계획 스냅샷을 저장했다.

### 4단계 — PASS

- 분석: 복구 등록 API는 복구 권한을 잠근 트랜잭션 안에서 직원 해시·권한 사용 시각·토큰 폐기·세션 종료·감사 로그를 갱신한다. 개발 DB의 관련 스키마는 준비 상태다.
- 검증: `integration-master-recovery-test.cjs`에서 약한 비밀번호와 무효·만료·재사용 권한은 거절됐고, 거절 후 해시는 여전히 비어 있었다. 정상 등록 뒤 `scrypt$` 해시와 권한 사용 표식을 확인했다. 재설정 뒤 활성 토큰·세션이 각각 0건이었다. 임시 계정·권한 정리 완료.
- 체크포인트: `checkpoints/20261030-adm-auth-stage-04.zip`에 이 단계의 복구 API·통합 검사·계획 파일을 저장한다.

### 5단계 — PASS

- 분석: ADM 최초 인증은 `enrollProgramTrust`에서 ID·마스터 비밀번호를 검증한다. 실패 횟수는 계정별/검증된 IP별로 기록하며 15분 동안 5회부터 잠근다.
- 검증: `TDK_POS_TEST` 임시 계정의 잘못된 비밀번호 1~4회는 401, 5회와 잠금 중 올바른 비밀번호는 429였다. 검사에서 저장된 실패 횟수 5회와 15분 이내 시각을 확인한 뒤 임시 계정·잠금 데이터를 정리했다. 관련 단위 테스트 1건 및 변경 파일 ESLint 통과.
- 체크포인트: `checkpoints/20261031-adm-auth-stage-05.zip`에 이 단계의 인증 코드·통합 검사·계획 파일을 저장한다.

### 6단계 — PASS

- 분석: POS·ADM·KDS 토큰 쿠키 이름은 분리돼 있다. 서버는 토큰 해시·프로그램·직원 활성 상태·해당 권한·폐기 상태를 함께 확인하고, 폐기 시 연결된 세션을 종료한다.
- 검증: 호스트 접근·토큰·등록 단위 테스트 11건 통과. `integration-program-trust-test.cjs`에서 세 프로그램의 잘못된 비밀번호 401, 정상 발급 200, 타 프로그램 토큰 사용 거절, PIN 로그인 200, 토큰 폐기 뒤 페이지/API·세션 차단을 확인했다. 임시 직원 정리 완료.
- 체크포인트: `checkpoints/20261031-adm-auth-stage-06.zip`에 관련 코드·계획을 저장한다.

### 7단계 — PASS

- 분석: 신규 PIN은 프로그램 신뢰 토큰을 먼저 검증한 뒤 저장한다. 마스터 비밀번호 없이 최초 PIN을 등록할 수 있는 시간은 토큰 발급 후 10분이며, 기존 PIN 변경에는 재인증이 필요하다. 기존 코드의 10분 판정은 DB `DATETIME`과 앱 시각을 섞어 사용했다.
- 수정: 최초 PIN 허용 시간을 DB `NOW()` 기준으로 계산하고 트랜잭션 안에서도 다시 확인한다. 개발 DB 통합 검사에 11분 지난 토큰의 재인증 요구를 추가했다.
- 검증: PIN 정책·인증 상태 테스트 4건, TypeScript, 변경 파일 ESLint 통과. POS·ADM·KDS 각각 신규 PIN 등록 후 로그인 200과 잘못된 PIN 401을 확인했다. ADM에서 11분 지난 토큰의 무비밀번호 등록 403, 마스터 비밀번호 재인증 후 등록 200을 확인했다. 모든 임시 직원 정리 완료.
- 체크포인트: `checkpoints/20261031-adm-auth-stage-07.zip`에 PIN API·통합 검사·계획을 저장한다.

### 8단계 — PASS

- 분석: 로그아웃은 직원 세션만 종료하고 프로그램 신뢰 토큰은 유지한다. PIN 로그인 API는 해당 프로그램의 유효 토큰을 먼저 확인한다.
- 검증: 인증 상태 단위 테스트 3건과 검사 스크립트 ESLint 통과. 개발 DB 임시 직원으로 POS·ADM·KDS 각각 로그아웃 뒤 토큰이 유지됨을 확인했다. 토큰 없는 PIN 로그인은 403, 유효 토큰+PIN 재접속은 200, 토큰 폐기 후 기존 세션·PIN 재로그인은 차단됐다. 임시 계정 정리 완료.
- 체크포인트: `checkpoints/20261031-adm-auth-stage-08.zip`에 재접속 검사와 관련 코드를 저장한다.

### 9단계 — PASS

- 분석: 직원 수정 API는 해제한 프로그램의 토큰과 관련 세션을 폐기하고, 비활성화 시 모든 프로그램 접근을 끊는다. 퇴사 API는 모든 토큰·세션과 프로그램 권한을 종료한다. 두 API 모두 최고관리자 2차 인증을 요구한다.
- 검증: 직원 수정 단위 테스트 6건 및 새 통합 검사 ESLint 통과. `integration-staff-access-lifecycle-test.cjs`에서 2차 인증 없는 수정 428, 인증 후 KDS 권한 해제, 계정 비활성화, 퇴사 API의 토큰·세션·권한 차단을 개발 DB에서 확인했다. 임시 최고관리자와 직원 정리 완료.
- 체크포인트: `checkpoints/20261031-adm-auth-stage-09.zip`에 관련 API·검사·계획을 저장한다.

### 10단계 — PASS

- 분석: 단계 1~9 변경의 통합 회귀, 개발 DB 상태, 빌드와 배포 필요 여부를 확인했다.
- 검증: 인증 관련 단위 테스트 51건, 변경 파일 ESLint, 프로덕션 빌드 및 TypeScript 검사가 통과했다. 개발 DB에서 마스터 복구, POS·ADM·KDS 토큰/PIN/재접속, 최고관리자 2차 인증을 거친 직원 권한 생애주기, 임시 비밀번호 교체를 실제 API로 검사했다. 헤드리스 Chrome에서 ADM 복구 화면의 ID 확인·등록·만료·재설정 분기를 검사했다. 각 통합 검사는 임시 데이터를 정리했다.
- DB 상태: 이 작업에서 마이그레이션을 적용하지 않았다. `TDK_POS_TEST`의 인증 스키마는 준비 상태이며 검증 후 기존 직원 4명, 활성 신뢰 토큰 0건이다. 기존 `sondows`의 마스터 비밀번호 해시는 여전히 `NULL`이고 활성 복구 권한은 0건이다. 운영 DB `TDK_POS`는 변경하지 않았다.
- 배포: 코드 변경을 실제 운영에 반영하려면 NAS 배포와 운영 DB 마이그레이션이 필요하다. 두 작업은 사용자 승인 후 진행한다. 기존 최고관리자의 실제 최초 인증은 본인의 일회용 복구 링크 사용과 비밀번호 등록 후 별도로 확인해야 한다.
- 체크포인트: `checkpoints/20261031-adm-auth-stage-10.zip`에 최종 소스·마이그레이션·스크립트·계획 스냅샷을 저장한다.

## 실제 계정 수용 및 운영 전환

| 항목 | 현재 상태 | 다음 조건 |
| --- | --- | --- |
| 기존 `TDK_POS_TEST` 최고관리자 `sondows`의 직접 최초 인증 | BLOCKED | 본인이 15분 유효한 일회용 복구 링크에서 마스터 비밀번호를 등록하고 ADM 로그인·개인 PIN·2차 인증을 확인해야 한다. 현재 활성 링크는 없다. |
| 운영 DB `TDK_POS` 마이그레이션 및 NAS 배포 | BLOCKED | 사용자 승인과 운영 백업 확인이 필요하다. 승인 전에는 운영 데이터를 변경하지 않는다. |

전체 저장소의 기존 ESLint 오류는 이번 인증 변경과 별개로 남아 있다. 이번 변경 파일만 대상으로 한 ESLint는 통과했다. 빌드의 메뉴 이미지 저장 경로 경고 2건도 기존 파일에서 발생한다.

## ADM 로그인 ID 입력값 전달 재확인 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `sondows` 입력의 화면 상태·입력 이벤트·기존 API 전달 확인 | ADM 로그인 화면 및 기존 복구 상태 조회 경로의 진단, 필요 시 ID 전달 부분만 | 개발 서버 및 기존 코드 확인 | ADM ID 입력과 상태 조회 | 실제 브라우저 입력·Enter·자동입력 유사 이벤트·기존 API 요청과 응답을 구분해 기록 | 개발 서버 브라우저 검사, 관련 단위 테스트, 서버 라우트 확인 | PASS |

이 단계에서는 마스터 비밀번호, PIN, 토큰, 권한, DB 구조, 인증 정책, POS·KDS 기능을 수정하지 않는다. 유효한 복구 권한이 없는 일반 로그인에서 계정 상태가 노출되지 않는 기존 정책은 유지한다.

### 1단계 — PASS: 진단 완료

- `src/components/ProgramTrustGate.tsx`의 ID 입력은 `value={loginId}`와 `onChange`의 `setLoginId(event.target.value)`로 연결된다. 앱 전용 `onBlur` 처리기는 없으며, 포커스 해제로 계정 조회를 시작하지 않는다.
- 개발 서버의 실제 `/tdkadm/login`에서 `sondows`를 입력한 뒤 화면 값과 React 렌더 속성 값이 모두 `sondows`임을 확인했다. 브라우저 이벤트는 `input` 3회, `change` 1회, `blur` 1회, Enter 1회였다. 포커스 해제와 Enter 후에도 ID가 유지됐다. 자동완성에 준하는 native setter + `input` 이벤트 후에도 두 값이 일치했다. 브라우저에 저장된 자격 증명의 실제 자동완성은 재현하지 않았다.
- 일반 ADM 로그인은 최초 로딩에 `GET /api/admin-center/trust`, `GET /api/admin-center/trust/initialize`를 호출한다. 이 요청은 ID를 포함하지 않는다. ID 입력·포커스 해제·비밀번호 없는 Enter 중 계정 상태 `POST` 호출은 없었다. 따라서 일반 화면에서 ID만 입력해도 계정 상태가 반영될 것이라는 기대는 현재 코드와 다르다.
- 기존 `POST /api/program-trust/master-recovery/status`는 유효한 일회용 복구 링크가 있을 때 `계정 상태 확인` 제출로만 호출된다. `master-recovery-client.test.mjs` 3건 통과: `sondows`를 요청 본문에 담는 동작, 다른 ID·권한 부재 응답 거절, 응답에 따른 분기를 확인했다. 서버 라우트는 본문 ID를 읽어 유효한 복구 권한과 계정을 함께 조회한다. 실제 `sondows` 계정의 유효한 복구 권한이 없어 이번 진단에서 해당 계정에 대한 서버 상태 응답은 검증하지 않았다.
- 수정: 진단 전용 `scripts/check-adm-id-input-test.cjs`와 이 계획 기록만 추가했다. 인증 코드와 DB 구조·데이터는 변경하지 않았다. 진단 스크립트 ESLint 통과. 운영 로그는 추가하지 않았다.
- 체크포인트: `checkpoints/20261031-adm-id-input-stage-01.zip`.

## ADM 마스터 비밀번호 최초 등록 및 화면 복귀 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | NAS 승인 권한으로 해시 미등록 계정의 마스터 비밀번호만 저장하고 최초 인증 화면으로 복귀 | ADM `ProgramTrustGate`, 전용 최초 등록 API, 격리 DB 브라우저/API 테스트 | ADM ID 전달 진단 PASS, 기존 복구 권한/해시 저장 방식 확인 | ADM 승인된 최초 등록 분기만 | 승인 없는 등록 거절, 해시 NULL 계정에만 scrypt 해시 저장, PIN·권한·세션·토큰 보존, 브라우저에서 지정 화면 복귀 | `TDK_POS_TEST` 임시 계정으로 API·DB·Chrome 검증 | PASS |

작업 제한: 실제 `sondows` 자격 증명 변경 금지. 운영 DB `TDK_POS`와 DB 구조 변경 금지. 최초 등록 API는 기존 비밀번호 재설정 API와 분리하고 세션·토큰·PIN을 변경하지 않는다. 성공 후에는 로그인이나 다음 인증 단계를 실행하지 않는다.

### 1단계 — PASS

- 분석: 기존 NAS 발급 복구 링크는 직원 계정과 일회용 권한을 묶고, 상태 조회는 ID와 비밀번호 해시 등록 여부를 확인한다. 기존 비밀번호 재설정 API는 세션·신뢰 토큰까지 폐기하므로 최초 등록에서는 재사용하지 않는다. `/api/admin-center/trust/initialize`는 기존 직원이 없는 신규 설치 전용이라 `sondows`에 적용할 수 없다.
- 권한: 기존 `TDK_POS_TEST`의 `sondows`는 활성 최고관리자이고 별도 소유자 2차 인증 상태는 `ACTIVE`지만 `security_password_hash`는 `NULL`이다. 현재 활성 NAS 복구 권한은 0건이다. 따라서 실제 계정 비밀번호는 설정하지 않았으며, 테스트에서는 NAS 발급 권한을 모사한 일회용 grant를 임시 계정에만 발급했다.
- 구현: ID blur 또는 Enter에서 기존 상태 API를 호출한다. NAS 승인 grant와 ID가 일치하고 마스터 해시가 없으면 `마스터 비밀번호 등록` 창을 자동으로 연다. 별도 `register-initial` API가 서버에서도 grant 유효성·계정 연결·해시 NULL을 재검증한 뒤 `scrypt` 해시를 `staff.security_password_hash`에 최초 한 번만 저장하고 grant를 소비한다. 해시가 이미 있거나 승인 토큰이 없으면 등록을 거절한다. 입력창은 길이·영문·숫자·특수문자·일치 조건을 화면과 서버 양쪽에서 검사한다.
- 완료 화면: 성공 시 등록창을 닫고 복구 URL 상태를 지운 뒤 동일 ID, 빈 마스터 비밀번호 입력창, `인증` 버튼으로 돌아온다. 인증 API, PIN, 토큰, 세션은 호출·발급하지 않는다.
- 검증: `check-adm-initial-master-registration-test.cjs`가 `TDK_POS_TEST` 임시 최고관리자와 실제 Chrome에서 blur·Enter 양쪽의 창 전환, 약한/불일치 비밀번호 차단, 승인 없는 요청 거절, 상태 및 등록 API 응답 200, 해시 저장, grant 재사용 거절, ID 유지·빈 비밀번호·`인증` 표시를 확인했다. 임시 계정은 cleanup 완료했다. 테스트 행은 기존 PIN 센티널과 ACTIVE 소유자 2차 인증 정보를 그대로 보존했으며 토큰·세션은 생성되지 않았다. 인증 관련 단위 테스트 12건, 변경 파일 ESLint, TypeScript 검사 모두 통과했다.
- DB/배포: 테이블 구조 및 운영 DB `TDK_POS`를 변경하지 않았다. 테스트는 격리된 `TDK_POS_TEST` 임시 행만 사용 후 삭제했다. 실제 `sondows` 화면 등록은 NAS 관리자가 15분 일회용 권한을 발급한 뒤 별도 수행해야 한다. 이 단계에서 실제 로그인·PIN·토큰 단계로 진행하지 않았다.
- 체크포인트: `checkpoints/20261031-adm-master-password-initial-stage-01.zip`.

## 개발 서버 HMR 404 및 수정 반영 재확인 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Next.js 개발 서버 HMR 연결·자동 반영을 확인하고 실행 상태를 재시작 | `server.cjs`, Next 설정·Proxy, HMR 진단 스크립트, 계획 기록 | 현재 3000 포트 서버 식별 | 개발 서버와 ADM 화면 갱신 | 개발 모드·올바른 프로젝트 경로·WebSocket 101·실제 소스 자동 반영·일반 새로고침·POS/ADM/KDS 경로 확인 | 재시작 전후 Chrome CDP와 임시 문구 변경 및 복구 | PASS |

### 1단계 — PASS

- 조사: `npm run dev`는 `node server.cjs`를 실행하며 `NODE_ENV`가 production이 아닐 때 `next({dev:true})`로 동작한다. 설치 버전은 Next.js 16.3.5, Turbopack이다. `getRequestHandler()`가 첫 요청의 Node HTTP 서버에서 Next 업그레이드 핸들러를 등록한다. `src/proxy.ts`와 인증 분기는 일반 HTTP 요청에 적용되며 정상 HMR WebSocket 업그레이드를 차단하지 않는다.
- 원인: 유효한 HMR은 `GET /_next/hmr?id=...` 형태의 WebSocket Upgrade이고 응답 `101`이 정상이다. Upgrade 헤더 없이 같은 경로를 일반 HTTP GET으로 요청하면 `404`가 반환된다. 재시작 직후 개발 로그에는 진단용 새 Chrome과 별개인 HMR `GET` 404가 한 차례 있었지만, 해당 요청 헤더와 출처는 수집하지 않아 오래된 세션 ID인지 비 Upgrade 요청인지 구분할 수 없었다. 진단용 새 Chrome의 WebSocket은 `101`을 받았고 HTTP 응답 404는 없었다. 서버 설정 오류는 재현되지 않았다. 기존 브라우저 탭에서 오류가 남으면 새로고침해 새 HMR 연결을 만든다.
- 경로: 포트 3000 소유 트리는 `npm run dev` → `node server.cjs`였고, Next가 시작 로그에서 현재 `D:\10_프로그래밍_소스\01_TDK_Web\tdk-pos`를 사용함을 확인했다. 실제 파일을 임시 변경해 브라우저 화면에서 읽어들인 것으로 소스·서버 경로가 일치함도 검증했다. 재시작 전후 임시 문구를 복구했다.
- 캐시/PWA: 프로젝트에 Service Worker 등록 코드나 서비스 워커 파일이 없다. 새 Chrome 프로필에서 localhost 서비스 워커 0개, Cache Storage 키 0개를 확인했다. 기존 사용자 프로필의 잔존 SW는 직접 접근하지 않았으며 이번 새 브라우저 검증에서는 PWA 캐시 영향이 없었다.
- 재시작 및 검증: 기존 터미널 세션에 연결할 수 없어 Ctrl-C와 비강제 종료를 시도했으나 종료되지 않았다. 포트 소유 트리를 재확인한 뒤 해당 개발 서버 프로세스만 종료하고 `npm run dev`를 다시 실행했다. 새 서버는 현재 실행 중이다. Chrome에서 `http://localhost:3000` 및 허용된 `http://192.168.0.54:3000` 모두 HMR 연결 101, 임시 텍스트의 자동 재컴파일·화면 반영, 원문 복구, 일반 새로고침 최신 화면 표시를 확인했다. Next 로그에 `Compiled in 2.5–2.8s`가 기록됐다. `/tdkadm/login`, `/tdkpos/login`, `/tdkkds`는 HTTP 200이었다.
- 변경/DB/운영: 런타임 서버·Proxy·인증 코드는 변경하지 않았다. `scripts/check-dev-hmr-test.cjs`는 임시 소스 문구를 자동 복구하는 개발 진단용으로 추가했다. `.next` 캐시를 삭제하지 않았고 DB·운영 빌드·Docker·NAS는 건드리지 않았다.
- 체크포인트: `checkpoints/20261031-dev-hmr-stage-01.zip`.

## ADM 최초 마스터 비밀번호 등록 흐름 단순화 — 2026-10-31

이 단계는 사용자의 최신 지시가 기존의 일회용 복구 링크 기반 최초 등록 정책을 대체한다. 별도 비밀번호 재설정용 복구 링크는 유지한다.

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 기존 최초 설치·복구 경로와 개발 DB 계정 상태 분석 | 초기화 API, 복구 API, ADM 화면, `TDK_POS_TEST` | 기존 코드와 개발 DB 읽기 | ADM 최초 등록 | `sondows` 해시 NULL 및 기존 권한·PIN 상태 확인 | 읽기 전용 `check-owner-first-auth-test.cjs` | PASS |
| 2 | NAS 로컬 초기 설정 경계 구현 | `kds-ingress.cjs`, `nas-owner-setup.ts`, 외부 Host 접근 정책 | 1 PASS | 최초 등록 API | 모드 미설정·LAN·외부 Host·위조 헤더 차단 | 입구 단위 테스트와 실제 HTTP Host 요청 | PASS |
| 3 | 최초 설치와 기존 최고관리자 NULL 해시 등록 | 초기화 API, 상태 API, 최초 등록 API | 2 PASS | 최고관리자 최초 비밀번호 | 1회 완료 표식, NULL 해시에만 해시 저장, 기존 PIN·권한 유지 | 최초 설치 API 단위 테스트, 개발 DB 격리 계정 통합 테스트 | PASS |
| 4 | ADM 등록창 및 인증 화면 복귀 | `ProgramTrustGate.tsx`, 인증 단계 흐름 | 3 PASS | ADM 로그인 화면 | ID blur·등록창·저장·ID 유지·빈 비밀번호·인증 버튼 | 실제 Chrome, `sondows` 읽기 전용 등록창과 격리 계정 저장 | PASS |
| 5 | 회귀 검증·운영 절차·복구 지점 | 관련 테스트, 문서, 체크포인트 | 4 PASS | 배포 전 검증 | 일반 모드 차단, 경로 200, 문서와 결과 기록 | TypeScript·ESLint·단위 테스트·일반 서버 API | PASS |

검증 결과: `TDK_POS_TEST`의 실제 `sondows`는 테스트 전후 모두 활성 최고관리자이며 `security_password_hash=NULL`, PIN·소유자 2차 인증 상태 유지. NAS 로컬 설정 모드에서 `sondows` ID의 blur와 Enter 후 실제 Chrome 등록창 표시를 확인했으며 비밀번호는 입력하거나 변경하지 않았다. 격리 계정에서는 실제 Chrome 등록·해시 저장·재등록 409·권한과 PIN 유지·ID 유지 및 빈 비밀번호와 `인증` 버튼 복귀를 확인하고 임시 행을 정리했다. 외부 Host는 403, 모드 종료 후 로컬 상태·등록 API도 403이다. 관련 단위 테스트 18건, TypeScript, ESLint 통과. 일반 모드에서 ADM·POS·KDS 경로는 모두 HTTP 200.

최초 설치 분기: 서버 1회 완료 표식과 중복 차단은 단위 테스트 통과. Chrome에서는 초기 설치 가능 API 응답을 모의해 ID·마스터 비밀번호·확인 입력 화면을 확인했다. 실제 빈 DB를 이용한 최초 최고관리자 생성은 기존 개발 데이터 보존 때문에 미검증이다. 운영 DB `TDK_POS`, DB 테이블 구조, 실제 `sondows` 비밀번호, PIN·토큰·세션, NAS 운영 배포는 변경하지 않았다.

복구 지점: `checkpoints/20261031-adm-nas-initial-setup.zip`에 이 단계에서 수정한 코드·테스트·문서·계획을 저장했다.

## ADM ID 입력 후 계정 상태 조회 루틴 점검 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 입력·조회·접근 제어와 개발 DB 상태 확인 | `ProgramTrustGate.tsx`, 기존 상태 API, `TDK_POS_TEST` | 이전 최초 등록 단계 PASS | ADM 최초 인증 화면 | 일반 모드와 NAS 설정 모드의 응답 차이, `sondows`·토큰 상태 확인 | 코드 추적·읽기 전용 DB/API·Chrome 요청 기록 | PASS |
| 2 | 누락된 입력값 확정 연결만 수정 | ADM ID 입력 이벤트 | 1 PASS | ADM ID 자동완성·초기값 | DOM 값과 React 상태를 일치시키고 최신 ID만 반영 | Chrome 입력·자동완성·연속 변경 | PASS |
| 3 | 실제 브라우저 및 회귀 검증 | Chrome, TypeScript, ESLint | 2 PASS | ADM 화면 | 조회 요청·응답·화면 상태와 일반 모드 차단 확인 | Chrome CDP·관련 정적 검사 | PASS |

운영 DB `TDK_POS`, 개발 DB의 계정·비밀번호·PIN·보안토큰 데이터와 스키마, 마스터 비밀번호 등록·PIN·보안토큰 발급 로직은 변경하지 않는다. 기존 상태 조회 API의 시도 제한 기록은 요청에 따라 증가한다.

- 원인: 일반 입력의 `onChange`·`onBlur`·Enter와 기존 상태 조회 POST는 실행됐다. 일반 개발 서버는 `TDK_NAS_OWNER_SETUP` 미설정이어서 `POST /api/admin-center/trust/initial-master/status`에 403/`available:false`를 반환하므로 화면 변경이 없는 것은 기존 접근 제어의 결과다. 자동완성으로 DOM에만 ID가 채워지고 `onChange`가 없으면 기존 함수가 빈 React 상태를 읽어 조회를 생략하는 누락도 있었다.
- 수정: ADM ID 확정 시 실제 입력 DOM 값을 React 상태와 기존 조회 함수에 전달하고, 화면이 처음 나타날 때 미리 입력된 DOM 값을 확인한다. 동일 ID 중복 조회를 억제하며 ID 변경·로그인 진행 시 이전 응답을 무시한다. 새 API와 등록 권한은 추가하지 않았다.
- 개발 DB 읽기 전용 확인: `sondows`는 활성 OWNER·ADM 허용·해시 NULL이며 최초 설치 완료 표식은 이미 완료 상태다. `sondows`의 ADM 토큰 행은 0건, 새 Chrome 프로필의 신뢰 토큰 상태는 `trusted:false`였다. 테스트 전후 해시·PIN·2차 인증 상태는 유지됐다.
- 실제 Chrome 일반 모드: `sondows` 입력·blur·Enter, 다른 ID로 변경, DOM 값만 채운 초기 자동 입력에서 상태 조회 요청을 확인했다. 요청 ID·서버 403/`available:false`·React 표시값 일치·등록창 미표시를 확인했다.
- 실제 Chrome NAS 설정 모드: `sondows` 요청의 200/`available:true`와 등록창 표시를 확인했다. 이후 개발 DB의 기존 15분 상태 조회 제한 버킷이 31회가 되어 다음 요청은 429였다. 제한 행을 삭제하거나 초기화하지 않았다.
- Chrome 모의 API 응답: 200/`available:true`·200/`available:false`로 ID 재조회, 초기 자동 입력, 늦게 도착한 이전 ID 응답 무시를 확인했다. 이 세부 동작의 연속 실서버 재검증은 429 때문에 미실시다.
- TypeScript, 변경 파일 ESLint, 브라우저 테스트 통과. NAS 설정 모드를 종료한 일반 개발 서버에서 상태 API 403과 `trusted:false`를 재확인했다. 복구 지점: `checkpoints/20261031-adm-id-status-stage-01.zip`.

## ADM ID → 다음 로그인 화면 전환 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 기존 ID·토큰·등록 상태 API 분석 | ProgramTrustGate, trust/status, initialize, initial-master/status | 이전 ID 조회 단계 PASS | ADM 최초 인증 화면 | 기존 API로 PIN·비밀번호·등록 화면을 분기할 수 있음 | 코드 추적·읽기 전용 개발 DB 조회 | IN_PROGRESS |
| 2 | ID 입력 → 다음 버튼 → 기존 상태 API 연결 | ProgramTrustGate, ADM PIN 화면의 선택 ID 전달 | 1 PASS | ADM 화면 전환 | 자동 조회 제거, 중복 제출 방지, 오류·뒤로가기·ID 유지 | Chrome 및 기존 화면 회귀 | PASS |
| 3 | 조건별 전환 검증 및 기록 | ADM UI 단위·브라우저 검증, PLANS | 2 PASS | ADM 화면 | 토큰·비밀번호·등록 권한 분기 확인 | Chrome, 테스트 계정/모의 응답, TypeScript·ESLint | PASS |

마스터 비밀번호 저장·검증 API, PIN 인증 API, 토큰 발급, DB 스키마·기존 계정·권한은 이 단계에서 수정하지 않는다. 운영 DB `TDK_POS`는 변경하지 않는다.
## ADM 로그인 ID → 다음 화면 전환 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 기존 상태 조회 API와 화면 흐름 확인 | ProgramTrustGate, 기존 trust/initialize/initial-master/status API | ID 상태 조회 단계 PASS | ADM 최초 인증 화면 | 기존 API와 권한 검증 유지 | 코드 추적 및 일반 모드 응답 확인 | PASS |
| 2 | ID 입력 후 다음 버튼에서만 상태 조회하고 결과별 화면 이동 | ProgramTrustGate, AdminLoginForm, program-auth-flow | 1 PASS | ADM 최초 인증 및 PIN 진입 화면 | 자동 조회 제거, 중복 요청 차단, ID 유지 및 뒤로가기 | Chrome에서 입력·요청·분기 검증 | PASS |
| 3 | 오류 및 접근 권한 차단 검증과 기록 | Chrome 검사 스크립트, PLANS | 2 PASS | ADM 로그인 화면 | 일반 모드 등록 거부, 실패 안내, 기존 계정 데이터 보존 | 실제 일반 모드 요청과 모의 상태별 응답을 구분해 확인 | PASS |

- ID 입력 중 onChange/onBlur 및 자동완성 동기화는 상태 조회를 호출하지 않는다. 다음 버튼 제출만 기존 상태 API 세 곳(trust, initialize, initial-master/status)을 호출한다. 요청 중 버튼을 비활성화하고 동기화 잠금도 적용한다.
- 상태에 따라 유효 토큰은 기존 PIN 화면, 토큰이 없으면 기존 마스터 비밀번호 화면, 서버가 허가한 최초 등록은 기존 등록창, 초기 설치는 기존 최고관리자 등록 화면으로 이동한다. 실패 시 ID 화면에 오류를 표시한다. 화면 뒤로가기와 PIN 진입 시 ID를 유지한다.
- 일반 개발 모드 Chrome 요청에서 ID `sondows`가 상태 API에 전달되고 최초 등록 상태 API가 403을 반환하며 비밀번호 화면으로 이동하는 것을 확인했다. 따라서 ID만으로 비밀번호 등록창이 열리지 않는다.
- Chrome headless CDP 검증에서 입력만으로 API가 호출되지 않는 점, 응답 대기 중 중복 요청 차단, 토큰/PIN 분기, 초기 설치 분기, 서버 허가 등록창 분기, 서버 오류 안내, ID 유지 및 뒤로가기를 확인했다. 이 분기들의 응답은 격리된 브라우저 요청 모의 응답으로 검증했으며, 실제 NAS 초기 설정 권한으로 DB를 변경하지 않았다.
- TypeScript `tsc --noEmit`, 변경 파일 ESLint, 검증 스크립트 `node --check`, Chrome 검증을 통과했다. API, DB 스키마/데이터, 운영 DB `TDK_POS`는 변경하지 않았다.
- 복구 체크포인트: `checkpoints/20261031-adm-id-next-stage-01.zip`.

## ADM ID 다음 이후 화면 분기 오분기 수정 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | TDK_POS_TEST 계정, bootstrap latch, 초기 설정 모드/API 상태 확인 | TDK_POS_TEST 및 기존 상태 API | ADM ID 다음 화면 기존 구현 | ADM 로그인 분기 | DB/API 응답을 읽기 전용으로 확인 | MySQL SELECT 및 실제 로컬 API 요청 | PASS |
| 2 | 등록 허용·비허용·비밀번호 등록 상태별 분기 수정 | 기존 initial-master/status API 응답, ProgramTrustGate | 1 PASS | ADM ID 다음 이후 화면 | 미등록·비허가 계정이 비밀번호 인증으로 오분기하지 않음 | TypeScript, ESLint, Chrome 분기 검사 | IN_PROGRESS |
| 3 | 실제 승인 초기 설정에서 sondows 등록 화면 검증 | 개발 서버, Chrome, TDK_POS_TEST | 2 구현 | ADM 최초 설정 화면 | 실제 API 200/available:true 및 등록창 표시 | Chrome에서 API와 화면을 함께 확인 | BLOCKED |

- 읽기 전용 DB 확인: TDK_POS_TEST에서 sondows 계정 존재, master hash NULL, OWNER, 활성, ADM 허용, 미퇴사, owner 레코드 존재. security_bootstrap_state.completed_at은 설정 완료 상태.
- 최초 설정 모드는 기본 서버에서 비활성. 일반 모드 실 API는 initial-master/status 403 available:false, initialize 200 available:false, trust 200 trusted:false를 반환했다. 기존 화면은 setup status 403을 정상 분기로 취급한 다음 무조건 LOGIN_PASSWORD로 이동한 것이 오분기 원인.
- 수정: 승인 모드 응답에서만 기존 상태 API가 계정 존재/비밀번호 설정 여부를 함께 반환하도록 하고, 유효 owner의 미등록 계정은 기존 등록창, 등록된 계정은 비밀번호 화면, 등록 권한이 없는 미등록 계정은 안내만 표시한다. setup status 403도 ID 화면의 권한 안내로 남긴다. 등록 API, PIN/토큰, DB 구조·데이터 변경 없음.
- 일반 모드 실제 Chrome에서는 403 뒤 등록 권한 안내가 표시되고 비밀번호 입력 화면으로 이동하지 않는 것까지 확인했다. 격리된 응답 모의로 다른 분기도 확인했으나 실제 모드 검증의 대체 PASS로 취급하지 않는다.
- 실제 승인 모드 검증을 위해 개발 서버를 로컬 설정 모드로 재시작했으나, 상태 API가 기존 DB 요청 제한으로 429를 반환했다. 카운터는 33회였으며 초기화·우회하지 않았다. 검증 후 서버를 일반 모드로 재시작했다. 실제 available:true 및 등록창 노출은 미검증이므로 전체 단계 완료/PASS로 표시하지 않는다.
- 검증: TypeScript, 변경 파일 ESLint, 검증 스크립트 구문 검사, 일반 모드 Chrome 검증 통과. 개발 DB/운영 DB 데이터는 변경하지 않았다.
- 복구 체크포인트: checkpoints/20261031-adm-id-next-branch-fix.zip.
- 정정: API 검증은 기존 admin_auth_attempts 상태 조회 제한 카운터를 정상 증가시켰다. 계정/비밀번호/최초 설정 데이터는 변경하지 않았으며 이 카운터를 초기화하거나 우회하지 않았다. 승인 모드 검증은 카운터 33회로 429가 반환되어 실제 등록 가능 응답까지 미완료다.

## ADM 최초 설정 차단 원인 및 Windows 개발 모드 — 2026-10-31

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | NAS/DB/계정/초기화/API/요청 제한의 호출 순서와 차단 원인 확인 | ProgramTrustGate, setup status, initialize, ingress, auth limit | 이전 ID 분기 수정 | ADM 최초 등록만 | 계정 상태와 권한 정책, limiter 동작 확정 | 코드 추적 및 TDK_POS_TEST 읽기 전용 조회 | PASS |
| 2 | 최초 설정 계정 상태 판정 공통화, UI 분기 명확화 | 기존 status 및 register-initial API, 공통 정책 모듈, ProgramTrustGate | 1 PASS | ADM 최초 설정/인증 분기 | 최초 설치·비밀번호 미등록·등록됨·복구를 구분하고 권한 gate 유지 | 단위 테스트 및 typecheck | PASS |
| 3 | Windows 관리자용 TDK_POS_TEST 전용 개발 초기 설정 실행 절차 | Windows PowerShell 실행 스크립트, ingress attestation, 설정 문서 | 2 PASS | Windows 개발 환경 로컬 localhost만 | 상승된 관리자 토큰, 개발 모드, TDK_POS_TEST를 모두 확인; production 거부 | 스크립트 구문/비관리자 거부/ingress 단위 테스트 | IN_PROGRESS |
| 4 | 실제 Windows Chrome에서 sondows 등록창 표시 | dev 서버, Chrome, TDK_POS_TEST | 2·3 PASS 및 상태 조회 제한 해제 | ADM 최초 등록 화면 | 실제 DB 응답 available:true와 등록창 표시 | Chrome CDP 실제 API 확인, 비밀번호는 입력/저장하지 않음 | BLOCKED |

- 차단 원인: 일반 Windows npm run dev에는 NAS setup 플래그가 없어 기존 status API가 403을 반환했다. 이전 로컬 설정 모드 확인은 동일 IP 15분 상태조회 제한기에 걸려 429가 났다. DB의 admin_auth_attempts 해당 카운터는 기존 33회였으며 초기화/우회하지 않았다.
- TDK_POS_TEST 읽기 전용 조회에서는 sondows가 활성 OWNER/ADM 허용, 마스터 hash NULL, bootstrap latch 완료로 확인됐다. 그러므로 빈 DB 최초 관리자 분기가 아니라 기존 owner 비밀번호 미등록 분기가 적용되어야 한다.
- 최초 설정 상태 판단을 공통 분류 함수로 모으고 initialize GET/POST, 초기 마스터 상태 API 및 기존 초기 등록 write API가 같은 계정 판정 함수를 사용하게 했다. 복구 토큰 흐름은 별도로 유지했다.
- Windows 개발 절차는 관리자 토큰, NODE_ENV=development, DB_NAME=TDK_POS_TEST 조건을 검사한다. Node ingress는 localhost loopback 요청에만 내부 attestation을 붙이며, 브라우저 위조 헤더, LAN 요청, 운영 모드는 거부한다. NAS setup 경로는 유지했다.
- 검증: 일반 모드 실제 Chrome은 실 API 403 뒤 안내를 표시하고 마스터 비밀번호 인증 화면으로 이동하지 않았다. 분류 단위 테스트 2개, ingress 테스트 9개, TypeScript, ESLint, PowerShell 구문 검사를 통과했다. 비관리자 실행은 명시적으로 거부됐다.
- 현재 실행 환경의 Windows 관리자 토큰은 비상승 상태다. 따라서 안전 스크립트로 설정 모드를 시작할 수 없어 실제 설정 모드 DB 응답과 Chrome 등록창은 검증하지 못했다. 모의 응답 분기는 통과했지만 PASS로 계산하지 않는다. 등록창 검증 단계는 BLOCKED로 남기고, 사용자 비밀번호 입력/DB 저장은 수행하지 않았다.
- 운영 DB TDK_POS 및 계정/해시/PIN/권한/최초 설정 데이터 변경 없음. 복구 체크포인트: checkpoints/20261031-adm-windows-owner-setup.zip.
- 일반 Chrome 검증 후 이 작업에서 실행한 일반 모드 개발 서버를 종료해 3000 포트를 비웠다. 관리자 PowerShell에서 전용 스크립트를 바로 시작할 수 있다. 제한 카운터는 마지막 읽기 전용 조회 시 33회/984초 경과로 15분 창을 지난 상태였다.

## Windows 개발 초기 설정의 불필요한 상태조회 제한 분리 — 2026-11-01

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 현재 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ADM 진입 시 자동 호출 여부와 429 발생 조건 확인 | ProgramTrustGate, initial-master/status, admin-auth-limit | Windows 초기 설정 모드 지원 | ADM 최초 ID 다음 | 자동 호출 및 limiter 위치 확인 | 코드 추적, 기존 30회/15분 제한 동작 확인 | PASS |
| 2 | Windows 관리자·개발 DB·localhost 설정 흐름에 한해 상태조회 limiter 충돌 제거 | owner setup mode, initial-master/status | 1 PASS | Windows 개발 초기 등록 상태 조회 | local dev는 반복 조회 차단 오류 없음, NAS/일반 경로 limiter 유지 | 정책 단위 테스트, TypeScript, ESLint | PASS |
| 3 | 제한 이력 보존 및 결과 문서화 | PLANS, checkpoint | 2 PASS | 문서 | limiter 카운터 삭제/초기화 없이 검증 | 관련 테스트 및 코드 검사 | PASS |

- 실제 원인: ADM 첫 화면 진입 자체는 계정 상태 API를 호출하지 않는다. ID 입력 후 다음을 누를 때 initial-master/status가 호출된다. 상태 API는 승인된 설정 모드 요청마다 15분 IP 제한 카운터를 증가시키며 30회를 넘으면 429를 반환한다. 이전 조회 시 34회로 제한 창 안에 있었다.
- 수정: 인증 정책이나 카운터 기록을 지우지 않고, Windows 개발 전용 모드(NODE_ENV=development, DB_NAME=TDK_POS_TEST, TDK_WINDOWS_DEV_OWNER_SETUP=1)에서는 기존 loopback setup attestation 검사 이후에만 이 읽기 전용 상태조회 rate limit을 생략한다. NAS setup 및 다른 경로의 30회/15분 제한은 유지한다. 비밀번호 등록 write 실패 제한과 OWNER/hash NULL 검사도 그대로 유지.
- 기존 제한 카운터는 변경/삭제하지 않았다. production, 운영 DB, NAS 모드에서는 제한 로직이 유지됨을 정책 테스트로 확인.
- 검증: TypeScript, ESLint, 상태 정책 테스트 3건, ingress 보안 테스트 9건 통과. Chrome 실화면 검증은 이번 변경 범위에서 수행하지 않았다.
- 복구 체크포인트: checkpoints/20261101-adm-windows-status-limit.zip.

## 3000번 ADM 최초 설정 요청 제한 오류의 런타임 원인 — 2026-11-01

- 재현: 현재 `http://localhost:3000/api/admin-center/trust/initial-master/status`에 `sondows`를 1회 요청했고 HTTP 429, `{"available":false}`를 확인했다. DB·계정·마스터 비밀번호 저장 API는 호출하거나 변경하지 않았다.
- 코드 원인: 429는 기존 15분 요청 제한을 Windows 개발 설정 모드가 해제하지 못할 때 반환된다. 소스에는 개발 DB `TDK_POS_TEST`와 `TDK_WINDOWS_DEV_OWNER_SETUP=1`이 모두 설정된 경우 제한을 면제하는 로직이 있으며, 해당 정책 단위 테스트는 통과한다.
- 실행 원인: 현 요청이 429인 점으로 미루어 현재 응답 프로세스의 유효 런타임 환경은 Windows 설정 모드가 아니다. 실제로 포트 3000에 기존 PID 533464가 LISTENING 중이며, 프로세스 정보 조회는 권한 거부되어 어느 터미널에서 어떤 환경으로 시작됐는지는 확인할 수 없었다. 기존 프로세스가 일반 `npm run dev`로 시작된 상태에서 설정 스크립트 실행이 포트 충돌로 실패했거나, 브라우저가 그 서버에 계속 접속하는 상황이 root cause다. 제한 카운터나 초기 설정 latch를 지우지 않았다.
- 수정: `scripts/start-windows-owner-setup.ps1`는 기존 개발 서버를 종료하지 않고 첫 빈 포트(기본 3000, 현재처럼 점유 중이면 3001)를 선택해 전용 설정 서버를 띄운다. 시작 URL과 설정 모드/DB 이름을 출력한다. `server.cjs`도 개발 서버 시작 시 DB 이름과 Windows owner setup 활성 여부만 출력한다(비밀값 출력 없음).
- 검증: PowerShell 파서 PASS, `node --check server.cjs` PASS, TypeScript `tsc --noEmit` PASS, 변경 관련 ESLint PASS, `node --experimental-strip-types --test src/lib/initial-admin-setup.test.mjs` 3/3 PASS. 직접 브라우저 설정 모드의 등록 화면 검증은 현재 서버 프로세스를 재시작하지 못해 BLOCKED이며 PASS 처리하지 않는다.
- DB 변경 없음. 운영 DB `TDK_POS` 변경 없음. 테스트용 비밀번호 저장 없음.
- 다음 재개 시: 관리자 PowerShell에서 기존 3000 개발 서버를 실행한 터미널에서 Ctrl+C로 종료하고, `Set-Location 'D:\10_프로그래밍_소스\01_TDK_Web\tdk-pos'; .\scripts\start-windows-owner-setup.ps1` 실행. 서버 시작 시 `DB_NAME=TDK_POS_TEST, Windows owner setup=enabled`를 확인하고 브라우저에서 `http://localhost:3000/tdkadm` 새로고침 후 `sondows` 조회 결과를 확인한다.
## 마스터 비밀번호 → 프로그램 토큰 → PIN 연결 — 2026-11-01

| 단계 | 목표 | 수정 대상 | 선행 조건 | 완료 기준 | 검증 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 마스터 비밀번호 인증 결과가 다음 단계로 연결 | ProgramTrustGate, trust enrollment API | 기존 인증/계정 확인 | 일반 설정 모드에서 setup 전용 403은 등록 거절로 유지하면서 일반 비밀번호 인증은 진행; 실패 시 토큰 없음 | `TDK_POS_TEST` 임시 직원 실 API: 잘못된 비밀번호 401, 정답 200 | PASS |
| 2 | 프로그램 토큰 해시 저장 및 안전 쿠키 발급/사용 | program trust API, DB, 쿠키 | 1 PASS | 무작위 토큰, DB SHA-256, Secure·HttpOnly·SameSite 쿠키, 프로그램 간 분리, 기존 유효 토큰 재사용 | 실제 ADM API/DB 통합 검사 통과. 브라우저의 실제 쿠키 저장은 Chrome 검증 차단 | IN_PROGRESS |
| 3 | PIN 상태에 따른 등록/입력 분기 | ProgramTrustGate, trust status | 2 PASS | DB PIN 상태가 화면 분기와 일치 | 임시 계정 API는 pinSetupRequired=true; sondows는 기존 PIN 등록 | PASS |
| 4 | 최초 PIN 등록과 세션 생성 | `/api/program-trust/pin`, 세션 | 3 PASS | 6자리 정책, 해시 저장, 세션 쿠키/DB 행 | 임시 계정 실제 ADM API 통과, Chrome 화면은 미검증 | PASS |
| 5 | 기존 PIN 인증 및 로그인 | ADM 로그인 API/UI | 4 PASS | PIN 성공 시 세션, 실패 거부 | 임시 계정 실제 API 성공/실패 통과, Chrome 화면은 미검증 | IN_PROGRESS |
| 6 | 재접속 토큰 + PIN 흐름 | trust status, PIN login | 5 PASS | 유효 쿠키 후 PIN 재로그인, 폐기/퇴사 토큰 거부 | 임시 계정 API 재접속 통과, Chrome 쿠키 자동 저장은 미검증 | TODO |

- sondows 읽기 전용 상태: TDK_POS_TEST, staff_id=1, 활성 OWNER, ADM 권한, 퇴사 아님, 마스터 해시 등록(scrypt), 개인 PIN 등록, 활성 ADM 토큰 1건, 최근 마스터 로그인 잠금 없음. 그러므로 이 계정에서 `ID + PIN` 화면은 유효 토큰과 기존 PIN에 따른 정상 분기이며 PIN 등록 화면으로 바뀌면 안 된다.
- 차단 원인: ADM ID 다음 분기는 등록 권한 전용 `initial-master/status` API가 일반 로그인에서 반환하는 403을 전체 인증 실패로 처리했다. 이 때문에 마스터 해시가 있는 일반 계정도 비밀번호 인증 단계에 도달하지 못했다.
- 수정: setup status 403은 계정/해시 정보를 노출하지 않고 `LOGIN_PASSWORD`로 진행한다. API가 일반 계정의 마스터 해시를 검증하며, 미등록/없는/비활성/권한 없는 계정은 기존 generic 실패 응답으로 거부된다. 최초 등록 허용 판정은 기존처럼 setup status의 승인 응답에만 의존한다.
- 실제 통합 검사(개발 DB에 임시 직원 1명 생성 후 정리): 잘못된 마스터 비밀번호 401 및 쿠키 없음, 올바른 비밀번호 ADM 토큰 발급 200, DB SHA-256 해시 일치 및 원문 미저장, HttpOnly+Secure+SameSite=Strict, 상태 API trusted=true, 최초 PIN 등록과 세션, 잘못된 PIN 401, PIN 로그인·재접속·페이지 200을 확인했다. `cleanup=complete`; 기존 sondows 행/비밀번호/PIN/토큰은 변경하지 않았다.
- 단위 테스트 8건, TypeScript, ESLint, Node 구문 검사는 통과했다. Chrome CDP 검증은 새 격리 프로필에서도 `Page.enable timeout`으로 실패해 실제 UI 화면 및 브라우저 쿠키 자동 저장을 확인하지 못했다. 이를 PASS로 기록하지 않는다. 이 이유로 2단계에 머물며 3~6단계는 진행하지 않는다.
- 운영 DB TDK_POS, 스키마, 기존 직원 데이터 변경 없음. 테스트 계정은 개발 DB에서 제거 완료. 테스트 비밀번호/PIN은 로그에 출력하지 않았다.
## ADM 마스터 비밀번호 인증 단일화 — 2026-11-01

| 단계 | 목표 | 대상 | 선행 | 완료 기준 | 테스트 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 인증 API·검증 함수·저장 컬럼·호출처와 TDK_POS_TEST 상태 조사 | trust routes, owner-security routes, schema, read-only query | 없음 | 두 경로의 저장/검증 차이 및 이전 영향 범위 기록 | 코드 추적, 비밀값 없는 SELECT | PASS |
| 2 | OWNER 보안 확인이 직원 마스터 해시를 사용하게 전환 | admin-auth.ts, owner-password route | 1 PASS | 소유자 멤버십 검사는 별도로 유지, old owner hash fallback 없음 | helper/route tests, TypeScript | PASS |
| 3 | 보안 메뉴 비밀번호 변경을 직원 마스터 해시 변경으로 연결 | owner-password route/UI | 2 PASS | 새 비밀번호가 ADM 인증과 보안 재인증에 동일, 세션·토큰 수명 정책 보존 | 개발 DB 임시 OWNER 통합 테스트 | PASS |
| 4 | OWNER 관리 흐름에서 레거시 비밀번호 인증 의존 제거 | owners route/UI, owner helper | 2 PASS | 권한 관리는 membership 기반, 레거시 hash는 인증·가용성 판정에 미사용 | owner management/role tests | PASS |
| 5 | 문구 변경 및 POS·ADM·KDS 회귀 | OwnerSecurityPrompt, auth routes/tests | 2~4 PASS | 보안 확인에 ‘마스터 비밀번호’, 일반 직원 차단, 기존 PIN·토큰 보존 | 실제 API/DB + Chrome 가능한 항목, full relevant suite | IN_PROGRESS |

- 조사 결과: ADM trust enrollment(`src/lib/program-trust-routes.ts`)는 `staff.security_password_hash`를 `verifySecurityPassword`로 확인한다. ADM 보안 메뉴(`/api/admin-center/security/owner-password`, `getOwnerSecurityState`)는 `admin_security_owners.password_hash`와 `credential_state`를 별도로 확인한다. 직원 관리·토큰 관리·OWNER 관리 API는 `requireOwnerSecurityAccess`로 이 별도 상태에 의존한다.
- 저장: `staff.security_password_hash`는 직원별 마스터 비밀번호이며, `admin_security_owners.password_hash`는 기존 OWNER 전용 확인값이다. `admin_security_settings.owner_security_password_hash` 컬럼도 있으나 현재 런타임 코드에서는 참조되지 않는다. 두 scrypt 해시가 모두 설정된 것은 읽기 전용으로 확인했지만 해시 비교만으로 원문 비밀번호 동일/상이 여부를 단정하지 않는다.
- TDK_POS_TEST sondows: staff_id=1, 활성 OWNER/ADM 허용, 직원 마스터 해시 설정, OWNER 전용 해시 설정/ACTIVE, 개인 PIN 및 활성 ADM 토큰 존재. 두 해시 원문은 읽거나 기록하지 않았다.
- 정책: OWNER 여부는 `admin_security_owners` 멤버십으로 계속 판정하고, 인증만 `staff.security_password_hash`로 통합한다. 레거시 OWNER 해시는 삭제·덮어쓰기하지 않고 인증 fallback에도 쓰지 않는다. DB 스키마와 운영 DB `TDK_POS`는 변경하지 않는다.

- Implementation: ADM master login and OWNER security reauthentication both verify `staff.security_password_hash`. OWNER access is still gated separately by `admin_security_owners` membership. Legacy OWNER hash and status are no longer used for verification or availability; stored values and schema are preserved. Changing the master password updates only the staff master hash and clears OWNER reauthentication freshness. Existing PIN, program trust tokens, and login sessions remain active. Temporary master-password issuance can target another OWNER but blocks self-targeting.
- Actual TDK_POS_TEST API integration: temporary OWNER master login 200, master password change 200 and changed password ADM login 200, legacy OWNER password 401, master reauthentication 200, owner management 200, trust-token management 200, regular ADM employee owner-management access 403. Existing OWNER PIN hash and active token count stayed unchanged across password change; legacy OWNER hash stayed unchanged. Regular employee PIN setup/login/re-entry also passed. Temporary rows, tokens, sessions, and logs were cleaned (`cleanup=complete`).
- Read-only sondows state after test: TDK_POS_TEST; active OWNER with ADM access; master password and PIN configured; one active ADM token. No sondows credential or token data was changed.
- Verification: `tsc --noEmit` PASS, changed-file ESLint PASS, owner-password route/helper tests 7/7 PASS, program-trust tests 5/5 PASS, live development-server + TDK_POS_TEST API integration PASS. Direct Chrome UI inspection was unavailable, so visual rendering remains unverified and stage 5 stays IN_PROGRESS. No production DB, schema, or sondows data was changed.

- Screenshot follow-up: corrected the OWNER security prompt Korean strings that had been written as question marks. The source now contains UTF-8 Korean for the title, description, input label, and button. TypeScript and ESLint pass; post-fix visual browser confirmation is still pending.

## 공통 마스터 비밀번호 검증 함수 통합 — 2026-11-01

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 기존 비밀번호 검증 함수·API·해시 저장 위치 조사 | program-trust-routes, owner-password, temporary-password, PIN setup | 없음 | POS/ADM/KDS 최초 인증 및 ADM 보안 재인증 | 검증 코드가 분산된 위치와 레거시 저장소 사용 여부 기록 | 코드 추적, 스키마 확인, 읽기 전용 조회 | PASS |
| 2 | 직원 활성/퇴사 상태와 scrypt 해시를 확인하는 서버 공통 함수 구현 | src/lib/master-password.ts, 단위 테스트 | 1 PASS | 서버 내부 인증만 | 정상·오류·미등록·비활성·퇴사 계정 결과 검증 | 격리된 단위 테스트, TypeScript, ESLint | PASS |
| 3 | 프로그램 최초 인증 및 기존 마스터 검증 호출을 공통 함수로 교체 | program-trust-routes, temporary-password, PIN setup | 2 PASS | POS/ADM/KDS/HOS 공용 라우트 | 공통 함수 사용, 토큰/쿠키/PIN 로직 유지 | route tests, TDK_POS_TEST 임시 계정 통합 | PASS |
| 4 | ADM 보안 메뉴 재인증과 비밀번호 변경 검증을 공통 함수로 교체 | owner-password, 관리자 보안 route guards | 2 PASS | 직원·신뢰토큰·OWNER 관리 및 기타 OWNER 전용 API | 세션 직원 ID만 인증 대상으로 사용, OWNER 권한 분리 유지 | API 테스트, TDK_POS_TEST 임시 OWNER | PASS |
| 5 | 구형 OWNER 비밀번호 경로가 인증에 사용되지 않는지 확인 | auth helpers, owners route, 전체 참조 | 3~4 PASS | 레거시 데이터 보존 | 구형 해시 fallback 없음, 런타임 참조 제거 | 저장소 검색, 테스트 | PASS |
| 6 | 통합 회귀 검증 및 단계 결과 기록 | 관련 API와 기존 통합 테스트 | 3~5 PASS | POS/ADM/KDS | 공통 인증, 권한 차단, 기존 토큰/PIN 동작 확인 | TypeScript, ESLint, 단위·실제 API 통합 테스트 | PASS |

- 조사 결과: 현재 scrypt 비교 원시 함수는 `src/lib/auth.ts`의 `verifySecurityPassword(password, storedHash)`이며, 프로그램 trust enrollment와 PIN 재인증, 임시 비밀번호 변경, OWNER 재인증/변경에서 각각 직원 해시를 직접 가져와 호출한다.
- 저장 위치: 활성 직원 마스터 해시는 `staff.security_password_hash`이다. 구형 OWNER 비밀번호는 `admin_security_owners.password_hash`에 남아있을 수 있으며, 구형 전역 컬럼 `admin_security_settings.owner_security_password_hash`는 런타임 검증 경로에서 참조되지 않는다. 현재 인증 경로는 모두 직원별 해시를 향하도록 이미 전환되어 있으며 저장된 레거시 값은 보존한다.
- Stage 2 PASS: added server-only `verifyMasterPassword(employeeId, password)`; validates employee ID, active status, non-terminated status, configured staff master hash, and delegates scrypt comparison to the existing verifier. Unit tests 3/3, TypeScript, and ESLint passed.
- Stage 3 PASS: shared verifier applied to POS/ADM/KDS trust enrollment, temporary master-password replacement, and PIN reauthentication. Targeted tests, TypeScript, ESLint, and live TDK_POS_TEST integration passed; token, cookie, and PIN flows were retained.
- Stage 4 PASS: OWNER security reauthentication and password change use the shared verifier with the session actor staff ID; OWNER membership and route authorization remain separate. Route tests and live TDK_POS_TEST integration passed.
- Stage 5 PASS: runtime search shows `admin_security_owners.password_hash` and `credential_state` are not used for authentication; the only `owner_security_password_hash` reference is the preserved schema column. Removed the unused OWNER-only password hash/policy helpers. The generic scrypt comparator remains used only by `verifyMasterPassword`.
- Stage 6 PASS: 20 targeted unit/route tests passed. TDK_POS_TEST live program-trust integration passed for POS, ADM, and KDS: wrong master password 401, enrollment 200, wrong PIN 401, login/reconnect/page 200; temporary test data cleanup completed. Live OWNER integration passed: master login/change/re-auth, legacy OWNER password rejected, owner/trust-token management accepted, regular employee blocked, PIN/token hashes retained; cleanup completed. TypeScript and ESLint passed.
- No production DB or schema changes. No sondows credentials, PIN, trust tokens, or permissions were modified.



## sondows authentication reset and first-login retest preparation ? 2026-11-01

- Database guard and read-only preflight confirmed the connected database was exactly TDK_POS_TEST and the unique target was staff_id 1 / staff_code 001, role OWNER, active, ADM enabled, with one OWNER membership. No production database was accessed.
- Reset only staff.security_password_hash and staff.employee_pin_hash to NULL; set security_password_change_required to 0. No password or PIN was generated. Employee identity, OWNER membership/role, ADM permission, activation state, and work data were retained.
- Revoked the target employee's one active ADM program trust token and logged out the two active ADMIN sessions. No other program token/session counts changed.
- Post-transaction read-only verification: account present; OWNER membership 1; ADM enabled; master password and PIN unset; active ADM tokens 0; active ADMIN sessions 0. The first-owner bootstrap latch remains completed and unchanged.
- Recovery checkpoint: checkpoints/20261101-sondows-auth-reset-20261031230923182.dpapi. It contains only pre-reset credential hashes/flag and the affected ADM-token/session state, encrypted with Windows DPAPI for the current Windows user. Restore/decrypt only under that same Windows user if recovery is needed; never commit or share this file.
- Registration readiness: the existing-account route classifies an active OWNER with ADM access and a NULL master hash as MASTER_PASSWORD_REQUIRED. The one-way first-owner latch is not reset. Status/registration still require server setup attestation. The dedicated script enables it only for NODE_ENV=development, DB_NAME=TDK_POS_TEST, and TDK_WINDOWS_DEV_OWNER_SETUP=1.
- To start the isolated local setup server, open an elevated PowerShell in the project directory and run: powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-windows-owner-setup.ps1. The script selects an available localhost port and prints the URL. Use that printed URL on this PC only, open /tdkadm, enter sondows, then choose Next. Enter the new master password and PIN directly in the browser. Stop the setup server with Ctrl+C after the test; the script's process-local setup mode ends with it.
- Verification limit: DB state and server route preconditions were checked. The setup server was not started and Chrome registration, token cookie, PIN enrollment, and re-entry were not browser-verified.
- No schema or authentication API/UI code changed.


## ADM ID validation and access-control inspection ? 2026-11-01

| Check | Result | Evidence / limits |
| --- | --- | --- |
| ID existence | PASS | Read-only TDK_POS_TEST status API returned MASTER_PASSWORD_SET for sondows and ACCOUNT_NOT_FOUND for a valid-format typo ID. |
| Active account | PASS (code/unit) | Classifier rejects inactive accounts as ACCOUNT_UNAVAILABLE; a DB inactive fixture exists but has no admin_login_id, so it cannot be exercised through the login-ID endpoint. |
| Terminated account blocked | UNVERIFIED | Status/classifier and token lookup filter terminated accounts; TDK_POS_TEST contains no terminated employee fixture. |
| ADM permission | PASS (code) | Status classifier and trust enrollment/token lookup enforce admin_enabled; one DB no-ADM fixture exists but has no admin_login_id, so no live ID API case was possible. |
| Same generic error | FAIL | In authorized setup mode the missing ID falls through to a generic account-status message, while ACCOUNT_UNAVAILABLE has a distinct message. The requested exact generic copy is not used. |
| Invalid ID cannot enter authentication | FAIL in ordinary mode | ProgramTrustGate intentionally treats initial-master/status HTTP 403 as normal-login fallback and changes to LOGIN_PASSWORD without establishing whether the ID exists. In authorized setup mode, ACCOUNT_NOT_FOUND does not advance. |
| Direct API bypass | PASS (guards verified; no valid-credential exploit attempted) | Initial master registration requires server-attested setup and an eligible OWNER with an unset hash. Trust enrollment filters active/non-terminated/ADM-enabled staff and verifies the master password. PIN setup requires a current program trust token and rechecks permission. Safe live malformed requests returned ID-only registration 400, malformed trust enrollment 401, and malformed PIN setup 400. |
| Existing token invalidation | PASS (DB + unit logic) | sondows has zero active ADM tokens and zero active ADMIN sessions in TDK_POS_TEST. The isolated trust unit test confirms a revoked token is not accepted. A browser holding the old raw cookie was not available for live replay. |

- Frontend analysis: ID is sent from the submit handler to three requests (ADM trust GET, bootstrap GET, and initial-master status POST). It preserves the typed ID on status errors and renders an aria-live alert below the form, but no code focuses the ID input after an error.
- Actual server/API: localhost /tdkadm/login returned HTTP 200. Read-only trust GET returned trusted=false. Initial-master status returned MASTER_PASSWORD_SET for sondows and ACCOUNT_NOT_FOUND for the typo. Safe malformed direct API probes were rejected. No valid password/PIN/token was sent, and no token or account data was changed.
- Browser: scripts/check-adm-id-next-test.cjs was attempted with headless Chrome, but Chrome DevTools Protocol timed out at Page.enable before navigation; browser behavior is therefore UNVERIFIED. This is not recorded as a PASS.
- Isolated tests: initial-admin-setup, program-trust, and program-trust-enrollment tests passed 8/8. No application code, DB schema, employee credential, token, or permission was modified. The task remains limited to inspection; the ordinary-mode fallback and generic-message mismatches are findings only.


## ADM master-password screen prompt and autofocus ? 2026-11-01

| Step | Goal | Target | Prerequisite | Impact | Completion criteria | Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Remove ADM password-stage back link, change stage-specific helper copy, and focus password input after phase render | src/components/ProgramTrustGate.tsx | Existing ADM ID-to-password flow | ADM login UI only | ADM password phase has no back link, correct helper text, and password input receives focus after transition | TypeScript, changed-file ESLint, actual Chrome focus check | IN_PROGRESS |

- Implemented the ADM-only link removal and password-stage copy; ID-stage guidance, other program screens, and bootstrap back navigation are preserved. Added a password input ref and an effect keyed only to program/phase, so ordinary rerenders do not refocus or clear the password value.
- TypeScript PASS; ESLint for the changed component PASS.
- Chrome verification remains unverified: the installed Chrome 156 opened the debug endpoint but did not return Page.enable responses; temporary headless and UI-mode extension automation also returned no result. The app route itself returned HTTP 200. No password was entered or submitted. Do not mark this stage PASS until focus is observed in Chrome.
- No authentication API, credential verification, token, PIN, or database code was changed.


## ADM initial PIN setup helper text ? 2026-11-01

| Step | Goal | Target | Prerequisite | Impact | Completion criteria | Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Show the requested helper under the ADM initial PIN registration button | src/components/ProgramTrustGate.tsx | SETUP_PIN with ADM and no PIN reset | ADM initial PIN setup only | Centered text-xs slate-500 copy under button, natural existing form/card spacing | TypeScript, ESLint, actual Chrome screen | IN_PROGRESS |

- Added ??? ??? ?? 6?? PIN?? ??????.? only when program=ADM, phase=SETUP_PIN, and pinReset=false. Existing form space-y-4 and card padding provide button-to-copy and bottom spacing; input/button styles are unchanged. POS/KDS and PIN reset screens do not render this copy.
- TypeScript PASS; ESLint for ProgramTrustGate.tsx PASS. No auth/API/DB changes.
- Actual Chrome screen rendering was not verified. Chrome DevTools automation in this environment times out on Page.enable; do not mark this UI step PASS until the text is observed in Chrome.


## ADM staff master-password and PIN reset ? 2026-11-01

| Step | Goal | Target | Prerequisite | Impact | Completion criteria | Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Inspect existing staff reset, master registration, program token, session, and PIN flows; create source checkpoint | Existing routes/components/schema | None | Read-only | Reuse existing fields/tables and document dependencies | Source inspection, schema review | PASS |
| 2 | Replace temporary-password endpoint with OWNER-confirmed atomic credential reset | Staff modal, owner action, security-password route | 1 PASS | Target employee only | Master/PIN unset, reset authorization set, all-program tokens and sessions revoked, audit row recorded in one transaction | Live endpoint, authenticated non-owner denial, DB effect inspection | PASS |
| 3 | Allow one-time master-password re-registration only for explicitly reset employees | Initial-master status/register route, shared program login flow | 2 PASS | Reset-flagged account only | Status prompts registration; successful registration consumes flag; NULL hash alone never grants permission | Live status/register API, ordinary account denied | PASS |
| 4 | Verify program-specific token and shared PIN behavior after re-registration | Trust enrollment, PIN flow | 3 PASS | POS/ADM/KDS, HOS token records if present | Current-program token issued; shared PIN enrolled; stale tokens/sessions rejected | Live API and DB inspection | PASS |
| 5 | Run isolated end-to-end validation in TDK_POS_TEST and clean temporary fixtures | Test script, all relevant APIs/DB rows | 2-4 PASS | Temporary test OWNER and employee only | Reset, state, registration, master auth, token, PIN, session, permissions and other-employee isolation all verified; cleanup complete | Guarded live integration against TDK_POS_TEST only | PASS |
| 6 | Record outcomes and retain a recoverable checkpoint | PLANS.md, .codex-backups | 1-5 results | Documentation | Results accurately distinguish PASS/unverified; test fixtures removed | Read-only post-check | PASS |

- Stage 1 findings: existing staff.security_password_change_required can serve as the one-time reset authorization when paired with a NULL master hash; staff.employee_pin_hash is the current shared PIN; program_trust_tokens records POS/ADM/KDS/HOS tokens; staff_sessions stores active POS/ADMIN/KDS sessions. No schema change is currently needed.
- Pre-change source checkpoint: .codex-backups/20261101-staff-credential-reset-before.zip.
- Production DB TDK_POS is out of scope. Live testing is guarded to TDK_POS_TEST and temporary fixtures only.
- Stage 2 PASS: replaced the former temporary-password action with an OWNER-reauthenticated confirmation and one DB transaction. The target's unified and legacy POS/ADM/KDS PIN hashes are cleared, the master hash is NULL, the one-time reset flag is set, all POS/ADM/KDS/HOS trust rows are revoked, all active staff sessions are logged out, and the actor/target/time are audited. Account identity, role, activation, and available permission fields are not updated. No password is returned.
- Stage 3 PASS: reset state is accepted only for active, non-terminated, non-shared target staff with `security_password_change_required=1` and a NULL master hash. This explicit state takes priority over initial-owner setup mode. An ordinary account with a NULL hash was rejected (HTTP 409); successful re-registration saved the hash and cleared the flag. POS/KDS trust enrollment returns a registration prompt only for the same explicit reset state.
- Stage 4 PASS: the live TDK_POS_TEST flow issued a new ADM token after the newly registered master password, detected the shared PIN as unset, registered one PIN, and created a session. Revoked POS/ADM/KDS cookies were rejected; HOS trust-row revocation was verified directly in DB.
- Stage 5 PASS: isolated live integration passed OWNER reset, authenticated non-OWNER denial (403), all four token revocations, zero active target sessions, unchanged active status/role/POS/KDS/ADM permissions, one reset audit row, reset status, unauthorized registration denial, new master authentication, and PIN registration. The temporary OWNER/employee, trust tokens, sessions, and audit rows were cleaned. TDK_POS was not accessed.
- Verification: TypeScript `tsc --noEmit` PASS; targeted ESLint PASS; related unit tests 8/8 PASS; guarded TDK_POS_TEST live integration PASS. Chrome visual inspection was not run. The test DB lacks `staff.hos_enabled` even though the current source schema declares it; no schema change was made, so HOS permission preservation could not be directly queried. HOS token-row revocation was verified.
- Post-implementation checkpoint retained at `.codex-backups/20261101-staff-credential-reset-after.zip`.


## KDS employee master-password, trust-token, and PIN login integration — 2026-11-01

| Step | Goal | Target | Prerequisite | Impact | Completion criteria | Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Inspect KDS login, common auth, API/page gates, real-time transport, and test DB schema | KDS auth/UI/API/server files | None | Read-only | Existing flows and gaps recorded without changing ADM/POS | Source and schema inspection | PASS |
| 2 | Make KDS login ID-first and connect ID → KDS trust check → master/password or PIN phase | KDS-only branch of ProgramTrustGate, KitchenLogin | 1 PASS | KDS login UI only | ID persists across phases, KDS token checked for that ID, KDS-specific focus and guidance | TypeScript, ESLint, auth-flow tests | PASS |
| 3 | Verify server master auth, KDS token, shared PIN enrollment/login, and KDS permission enforcement | Existing shared trust/PIN/KDS session routes | 2 PASS | KDS auth only | Active/non-terminated/KDS-enabled checks; KDS-only token; PIN shared across programs | Unit and live TDK_POS_TEST API integration | PASS |
| 4 | Audit protected page, every KDS data/action API, session invalidation, and real-time transport | KDS page, APIs, server ingress | 3 PASS | KDS access boundary | Stale/revoked token and session denied; all data/action routes guarded; real-time transport documented | Route tests and direct API probes | PASS |
| 5 | End-to-end KDS login, reconnect, permission denial, reset invalidation, and regression tests | Isolated fixture and KDS surfaces | 3-4 PASS | Temporary test employee only | Valid and invalid flows pass; order data untouched; cleanup complete | TDK_POS_TEST live API and browser/tablet | IN_PROGRESS |
| 6 | Record results and checkpoint | PLANS.md, `.codex-backups` | 1-5 results | Documentation | Accurate PASS/unverified reporting and recoverable checkpoint | Read-only post-check | PASS |

- Stage 1 findings: `ProgramTrustGate` already uses shared `enrollProgramTrust`, `verifyMasterPassword`, program-specific cookies, and shared PIN setup. KDS PIN login creates a `staff_sessions` KDS session linked to the KDS trust token. `getCurrentKdsStaff` checks active account, KDS permission, active session, PIN presence, and current non-revoked KDS trust; protected KDS order read and mutation routes call it. No WebSocket or EventSource transport exists; `KitchenClient` polls `/api/kitchen` and uses authenticated POST actions. ADM/POS code and KDS work/order logic remain out of scope.
- Existing UI gap: KDS opens in `LOGIN_PASSWORD`/trust auto-check and shows ID + master password together when untrusted; the nested PIN form independently asks for ID and does not consume the ID already checked by `ProgramTrustGate`. KDS also lacks explicit stage focus transitions.
- KDS-only edits to the shared gate are permitted only behind `program === "KDS"`; preserve ADM and POS behavior.
- Production DB `TDK_POS` is out of scope. Live fixtures must assert `DB_NAME === TDK_POS_TEST` and be removed in `finally`.
- Stage 2 PASS: KDS now starts with ID and Next, queries the KDS trust status for that ID, preserves the ID, then shows the password or PIN phase from the server result. Password/PIN inputs receive stage-specific focus; the nested KDS PIN screen consumes the gate's ID context. ADM/POS flows are unchanged. TypeScript and targeted ESLint pass.
- Stage 3 PASS: the shared trust enrollment verifies the common master password and issues only a KDS-scoped trust token. KDS ID status checks active, non-terminated, non-shared, KDS-enabled staff; token enrollment and PIN login retain server-side permission/session checks. Live TDK_POS_TEST standard-PIN and first-PIN flows passed, including wrong password/PIN, login, reconnect, and page response. POS/ADM/HOS trust cookies did not cross-authenticate as KDS.
- Stage 4 PASS: KDS page session validation and `/api/kitchen`, task mutation, table start, and table completion handlers call `getCurrentKdsStaff`; live calls to the read and three action APIs returned 401 after trust revocation. KDS reset-token invalidation uses the existing all-program reset route. No WebSocket or EventSource endpoint exists; KitchenClient polls `/api/kitchen` and sends authenticated action requests, so no live socket remains to revoke.
- Stage 5 partial: live fixture tests covered KDS ID status, inactive/terminated/KDS-OFF denial, token issuance, shared PIN registration, PIN login, reconnect, logout, and revoked-token data/action API denial. All fixture data was removed and no order data was changed. Chrome verification is UNVERIFIED: the Chrome DevTools Page.enable request timed out, and headless DOM capture exited with code 2147483651 before rendering. No browser PASS is claimed.
- Related unit tests: 13/13 PASS; TypeScript `tsc --noEmit`, targeted ESLint, integration script syntax, and `git diff --check` PASS. The live TDK_POS_TEST API integration passed with cleanup; production DB was not accessed and KDS order/cooking data was not modified.
- Browser limitation: Chrome DevTools `Page.enable` timed out; headless DOM capture exited with code 2147483651 before rendering. Chrome/tablet visual and focus behavior remain UNVERIFIED, so stage 5 remains IN_PROGRESS.
- Post-change source checkpoint: `.codex-backups/20261101-kds-auth-after.zip` (KDS gate/UI/routes/tests and PLANS.md). Stage 6 documentation and checkpoint PASS.


## KDS login replacement using the verified ADM flow — 2026-11-01

| Step | Goal | Target | Prerequisite | Impact | Completion criteria | Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Compare the active ADM login implementation with KDS UI, status lookup, token, password and PIN paths | ProgramTrustGate, AdminLoginForm, KitchenLogin, KDS trust route | None | Read-only | Differences and reusable shared code recorded | Source and route inspection | PASS |
| 2 | Align KDS ID/status/password phases and guidance with ADM while preserving KDS eligibility and token scope | KDS-only paths in ProgramTrustGate and program-trust-routes | 1 PASS | KDS login only | ID-only first step, server KDS checks, common password/token path, no password-stage back link | TypeScript, ESLint, auth-flow unit tests | PASS |
| 3 | Remove the legacy separate KDS PIN presentation and align it with ADM's shared PIN stage | KitchenLogin and shared auth context | 2 PASS | KDS login only | Shared employee PIN, KDS login endpoint/session and existing design constraints preserved | TypeScript, ESLint, PIN/API tests | PASS |
| 4 | Validate KDS login, token isolation, authorization and protected KDS work APIs against TDK_POS_TEST | Existing KDS APIs and isolated fixtures | 2-3 PASS | Temporary test fixtures only | Positive and negative paths pass; order data untouched; fixtures cleaned | Guarded live API integration | IN_PROGRESS |
| 5 | Verify the rendered login and navigation in Chrome, record results and retain a checkpoint | KDS browser route, PLANS.md, .codex-backups | 2-4 results | Browser and documentation | Chrome confirms ID-only first step, stage transitions, focus, PIN and KDS entry; checkpoint retained | Actual Chrome; post-check | TODO |

- ADM implementation baseline: both programs use `ProgramTrustGate`; ADM ID submit uses ADM-only bootstrap and setup-status APIs, while KDS correctly uses `/api/kitchen/auth/trust?loginId=...` so account eligibility is checked against `kds_enabled` and the token remains KDS-scoped. Both programs submit master-password verification through the same `enrollProgramTrust` and `verifyMasterPassword` server path. PIN registration uses the shared `/api/program-trust/pin` path and employee PIN hash; PIN login must use each program's own session route.
- KDS-specific differences found: the shared gate starts KDS at `LOGIN_ID`, but its password phase still renders the selected ID beside the password and includes the `뒤로가기 · ID 변경` link; the request explicitly requires removing that KDS password-stage link. KDS has its own PIN-login form because its endpoint creates a KDS session; it already consumes the shared gate's ID and employee PIN. ADM's bootstrap/status APIs are ADM-scoped and must not be called for KDS.
- Existing KDS main page and order/action APIs remain guarded by `getCurrentKdsStaff`; polling remains the live update method. No WebSocket/EventSource route was found. No KDS order/cooking logic, DB schema, ADM login code, POS login code, or production DB is in scope.
- Pre-change checkpoint for this replacement: `.codex-backups/20261101-kds-login-replacement-before.zip`.
- Stage 2 PASS: KDS begins with an ID-only form, validates active/non-terminated/KDS-enabled status through the KDS trust endpoint, and follows server status to KDS PIN, reset-password registration, approved first-owner registration, or the common master-password login path. The permitted reset flag is exposed as a boolean only after KDS eligibility checks. Master verification/token issuance still uses the shared `enrollProgramTrust`/`verifyMasterPassword` path and KDS token cookie. The password screen retains the ID but no longer renders the old back link; KDS copy matches ADM. Password input autofocus remains phase-driven. No ADM/POS logic or token policy changed.
- Stage 2 verification: TypeScript, targeted ESLint and related unit/API tests PASS (13/13). The unit suite now checks the explicit-reset status behavior. Checkpoint for this completed step: `.codex-backups/20261101-kds-login-replacement-stage2.zip`.
- Stage 3 PASS: KDS PIN login now uses ADM's login-card CSS and two-field layout while retaining the KDS-specific PIN session API, current KDS auth context ID, error handling, and autofocus. PIN setup remains on the shared ProgramTrustGate path. No ADM source or KDS work-screen code changed.
- Rate-limit root cause found while diagnosing the live 429: the existing Drizzle upsert's generated assignment order updates `window_started_at` before evaluating the `attempt_count` reset expression. On an expired bucket, that expression then sees the new timestamp and increments the old count instead of resetting it, so the IP can remain locked past the 15-minute window. `reserveKdsIpAttempt` now uses a transaction, inserts a no-op row if absent, locks and reads the row, evaluates expiry once, and writes either 1 or the incremented count. The 30-per-15-minute policy is unchanged. Unit coverage asserts both expired-window reset and active-window denial.
- Stage 4 live retry: guarded script again confirmed `DB_NAME=TDK_POS_TEST` and cleaned its temporary employee, but got HTTP 429 before authorization assertions. A read-only DB query showed the limiter bucket at 33 attempts and 256 seconds into its window. This indicates the server on `localhost:3000` is still executing the older compiled limiter; the updated source's expiry logic is not yet verified against the live API. No limiter row was edited or deleted, and no production DB was accessed.
- Related TypeScript, targeted ESLint, and unit/API checks now PASS (15/15); `node --check scripts/check-kds-chrome-login.cjs` and `git diff --check` PASS. Stage 4 remains IN_PROGRESS until live API integration can run against the updated server after the pre-existing limiter window expires.
- A disposable Chrome end-to-end check is available at `scripts/check-kds-chrome-login.cjs`. It creates a random reset-authorized employee only in `TDK_POS_TEST`, drives ID → registration → master authentication → PIN setup → KDS page in Chrome, checks focus and HttpOnly token behavior, then cleans the fixture and temporary browser profile. Actual browser verification remains unverified: prior attempts connected to Chrome DevTools but timed out waiting for `Page.enable`; no browser PASS is claimed. Stage 5 remains TODO.

## KDS ID 조회 429 근본 원인 및 limiter 식별 개선 — 2026-11-01

| 단계 | 작업 | 완료 기준 | 결과 |
| --- | --- | --- | --- |
| 1 | ID submit → status API → limiter 경로와 ADM 비교 | fetch 수, 응답 및 카운터 소유 범위 확정 | PASS (코드 추적 및 TDK_POS_TEST read-only 확인) |
| 2 | 개발 환경 IP 식별 및 상태조회/PIN limiter 분리 | 위조 헤더 미신뢰, 제한 정책 유지, 목적별 독립 카운터 | PASS (단위 테스트) |
| 3 | 타입·lint·API 관련 테스트 | 전체 통과 | PASS |
| 4 | 실제 서버 및 Chrome 재검증, ADM 회귀 확인 | 새 코드를 제공하는 서버에서 ID 조회와 인증 흐름 정상 | IN_PROGRESS |

- 최초 원인: KDS 상태 API `GET /api/kitchen/auth/trust?loginId=...`가 `reserveKdsIpAttempt`를 사용한다. 개발 ingress의 localhost 경로는 `x-tdk-local-dev`만 설정하고 `x-tdk-verified-client-ip`는 설정하지 않아, `getKdsRateLimitIp()`가 null을 반환했다. limiter는 null 모두를 SHA-256(`unverified-client-ip`) 하나로 합쳐 개발 요청을 전역 IP 버킷 하나에 누적했다. `TDK_POS_TEST` read-only 조회에서 해당 버킷은 34회였고, 15분 창 내라 단 한 번의 새 클릭도 429를 받는 상태였다. 이 KDS 버킷은 PIN 로그인도 공유했다. 이전 만료 처리 순서 오류가 있으면 창이 만료된 뒤에도 누적 횟수가 초기화되지 않을 수 있었다.
- 프런트엔드 추적: ID 화면 폼에는 `onSubmit`만 있고 다음 버튼은 submit 버튼이다. KDS ID 상태 조회 `useEffect`, 자동 재시도, 클릭 핸들러 중복은 없다. 제출 lock이 중복 제출을 막는다. 요청 과다 오류는 실제 HTTP 429에서만 표시된다. 429 응답이면 먼저 실패 분기에서 반환하므로 **KDS 상태 API 요청은 1회**, ADM 초기설정 상태 조회 후속 요청은 0회다. 200 응답일 때만 후속 `POST /api/admin-center/trust/initial-master/status`를 호출한다. 이벤트 계측을 통한 실제 Chrome 네트워크 횟수는 아직 확인하지 않았다.
- ADM 비교: ADM의 ID 다음은 `/api/admin-center/trust` 상태 조회이며 KDS IP limiter를 사용하지 않는다. 그 외 setup/status 요청은 별도 정책이다. Strict Mode는 이벤트 핸들러를 중복 실행하지 않고, ID 화면 자동 조회도 없다.
- 수정: `kds-ingress.cjs`에서 비운영 환경의 limiter 주소는 위조 가능한 forwarded header 대신 TCP socket peer에서 정규화해 설정한다. `reserveKdsIpAttempt` 카운터 키에 목적(`id-status` 또는 `pin-login`)을 포함해 ID 상태조회와 PIN 인증의 횟수를 분리했다. 두 경로 모두 기존 30회/15분 정책을 유지한다. 만료 창은 기존 트랜잭션/row-lock 방식으로 1부터 다시 시작한다. ADM/POS, 운영 ingress, 계정/PIN/토큰 데이터는 변경하지 않았다.
- 정적 검증: TypeScript PASS, 변경 관련 ESLint PASS, 관련 ingress/auth/API 테스트 26/26 PASS, `node --check kds-ingress.cjs` PASS.
- 실제 서버 확인은 BLOCKED: `localhost:3000`의 sondows GET은 HTTP 200을 반환했지만 새 IP+scope limiter 버킷 기록이 없었다. 격리 통합 테스트에서는 임시 테스트 직원의 KDS status API가 현 소스상 기대하는 403 대신 200을 반환했고 임시 직원 정리는 완료됐다. 이는 3000번 서버가 현재 작업 트리의 코드를 실행하지 않는다는 증거다. limiter 데이터는 수정하지 않았고 운영 DB는 접근하지 않았다. 따라서 수정 후 실제 API/Chrome 및 ADM 회귀는 PASS로 표시하지 않는다.
- 복구 체크포인트: `.codex-backups/20261101-kds-id-status-limit-root-cause.zip`.

## KDS PIN 로그인 429 및 인증 경로 점검 — 2026-11-01

| 단계 | 목표 | 결과 |
| --- | --- | --- |
| 1 | PIN 화면부터 토큰 확인, PIN 제한, 검증, 세션 생성까지 호출 경로 조사 | PASS (코드 및 read-only DB 확인) |
| 2 | 중복 제출 방지, limiter 원인 식별 테스트, 오류 코드 구분 | PASS (TypeScript, ESLint, 테스트) |
| 3 | 개발 서버·Chrome에서 실제 PIN 로그인과 ADM 회귀 확인 | IN_PROGRESS (실행 중 서버가 현재 코드와 불일치) |

- 현재 단일 PIN 경로: `KitchenLogin` 폼 `onSubmit` → `POST /api/kitchen/auth/login` (ID와 PIN JSON; same-origin fetch는 브라우저 쿠키를 자동 첨부) → `getCurrentProgramTrust("KDS", { loginId })`로 직원·KDS 프로그램·서명 토큰 쿠키 확인 → `reserveKdsIpAttempt("pin-login")` → 활성 직원 조회 → 직원 단위 제한 → 공통 `verifyEmployeePin` → `KDS_LOGIN_SUCCESS` 감사 이벤트와 KDS 타입 `staff_sessions` 생성 → `tdk_kds_session` HttpOnly 쿠키 반환. 토큰이 없거나 직원 ID와 다르면 IP limiter 전에 `403 TRUST_REQUIRED`로 처리한다. 별도 구형 KDS PIN API 호출은 없으며 다른 프로그램용 `verifyStaffPin` / `verifyAdminStaffPin`은 KDS route에서 사용하지 않는다.
- 원인 판정: `KitchenLogin.errorText`가 HTTP 429를 PIN 오류와 구분하지 않고 같은 “로그인 시도가 많습니다” 문구로 바꾼다. TDK_POS_TEST read-only 조사에서 `kds_auth_ip_attempts`에는 단일 레거시 `SHA-256("unverified-client-ip")` 버킷이 있었고 35회, 15분 창 안이었다. `kds_login_attempts` 행은 0개였으며 sondows 직원 단위 실패 카운터도 없었다. 서버 코드는 KDS IP 제한을 PIN 검증보다 먼저 실행하므로 해당 네트워크 버킷이 차단하면 PIN 불일치 여부와 관계없이 429가 난다. 앞선 ID 조회 제한 수정이 현재 서버에서 실행되지 않아 이전 공용 미확인 IP 버킷이 남아 ID 조회와 PIN 로그인을 함께 막는 것이 직접 원인으로 확인됐다.
- 중복 인증 여부: 실제 KDS PIN route는 하나뿐이다. PIN 화면에는 submit handler 하나만 있고 로그인 fetch도 한 곳이다. 중복 `onClick`/`onSubmit`은 없다. `useState(busy)` 방어 외에 in-flight ref lock이 없어서 빠른 연속 제출 경합 가능성은 제거하고 `submitLock` ref를 추가했다. 잘못된 PIN 제한은 직원별 5회/15분이고 IP 제한은 별도 30회/15분이다. KDS 마스터 비밀번호 등록은 `trust-enroll-kds` 인증 제한을 사용하며 PIN 카운터와 분리되어 있다. ADM PIN은 공통 PIN 검증 함수를 쓰지만 `adm-login` 계정/IP 실패 제한을 사용하고 KDS IP 제한을 공유하지 않는다.
- 수정: PIN 로그인 제출 ref lock 추가. 오류 UI에서 `KDS_IP_RATE_LIMIT`와 `KDS_EMPLOYEE_RATE_LIMIT`를 구분해 표시. 앞 절의 수정사항처럼 KDS ID 조회와 PIN 제한 key는 각각 `id-status`와 `pin-login`으로 분리하고, 개발 ingress는 TCP peer IP를 limiter 식별자로 넣는다. 기존 30/15 IP, 5/15 직원 실패 정책은 유지. 인증 함수·DB 스키마·계정/PIN/토큰 데이터를 수정하지 않았다.
- 검증: TypeScript PASS, 관련 ESLint PASS, 관련 auth/ingress/API 테스트 27/27 PASS. route unit test는 신뢰 KDS 토큰이 있을 때 IP limiter가 `429 KDS_IP_RATE_LIMIT`을 반환하고 PIN/직원 조회로 진행하지 않음을 확인한다.
- 실제 API/브라우저 미검증: 앞선 `localhost:3000` 통합 검사는 임시 직원을 정리했지만 현 소스가 기대한 미등록 ID 403 대신 200을 반환했다. 같은 런타임에서 sondows trust status GET은 200이었으나 새 scope 카운터 기록이 없었다. 따라서 해당 서버가 현재 작업 트리 수정사항을 반영하지 않는다. PIN POST 실제 HTTP 응답/쿠키와 Chrome Network 패널, ADM 회귀는 확인하지 않았다. 35회 레거시 카운터와 직원 단위 0건은 TDK_POS_TEST에서 읽기 전용 확인했으며 카운터를 지우거나 운영 DB를 사용하지 않았다.
- 복구 체크포인트: `.codex-backups/20261101-kds-pin-login-root-cause.zip`.

## KDS 네트워크 로그인 요청 제한 근본 원인 수정 — 2026-11-01

| 단계 | 목표 | 수정 대상 | 완료 기준 | 검증 | 상태 |
| --- | --- | --- | --- | --- | --- |
| 1 | KDS 요청 제한, IP 식별, 인증 API 호출 경로 조사 | KDS ingress, 인증 API, limiter | 429 경로와 로그인 요청별 카운터 확인 | 소스 추적 및 개발 API 관찰 | PASS |
| 2 | IP 미확인 공용 버킷 제거 및 네트워크/단계별 제한 분리 | KDS limiter, ID/비밀번호/PIN API | IP 없으면 503, 네트워크와 단계별 30회/15분 독립 카운터 | 단위/API 테스트 | PASS |
| 3 | 오류를 제한 종류별로 표시하고 재시도 폭주 방지 | KDS 로그인 UI, 상태 확인 | 네트워크/단계 제한과 IP 식별 오류 구분 | TypeScript, ESLint, 코드 검토 | PASS |
| 4 | 최신 개발 서버와 Chrome에서 전체 로그인 재검증 | Windows dev runtime, TDK_POS_TEST, Chrome | 최신 ingress에서 IP 식별 및 로그인 확인 | 실제 브라우저/API | BLOCKED |
| 5 | 결과와 복구 체크포인트 기록 | PLANS.md, .codex-backups | 검증/미검증을 구분하고 복원 지점 보존 | 문서와 checkpoint | PASS |

- 근본 원인: 이전 TDK_POS_TEST 조회에서 unverified-client-ip 공용 버킷 하나에 36회가 누적되어 있었다. IP 확인 실패 때 모든 개발 클라이언트와 인증 단계가 그 한 키로 합쳐져 30회 제한을 넘긴 뒤 정상 ID 조회도 429가 됐다. 이전 만료 처리에는 만료된 값을 1로 재설정하지 못하는 SQL assignment 순서 문제도 있어 row-lock 트랜잭션으로 고쳤다.
- IP 식별: 개발은 Node TCP peer를 사용하고 브라우저 전달 헤더는 폐기한다. 운영 reverse proxy는 Caddy 공유 비밀이 검증된 요청의 x-tdk-proxy-client-ip만 사용한다. 미확인 IP는 공용 fallback 없이 503 KDS_RATE_LIMIT_IP_UNAVAILABLE로 처리한다. X-Forwarded-For는 신뢰하지 않는다.
- 제한: 인증 요청 한 건은 network bucket과 해당 단계 bucket 각각 한 번 집계한다. 양쪽 모두 30회/15분이며 id-status, initial-master-status, master-auth, initial-master-register, pin-setup, pin-login이 분리된다. 비밀번호 실패 및 직원별 PIN 실패 제한도 별도 유지한다. 31번째 요청은 네트워크 또는 해당 단계에서 429다.
- 코드상 일반 최초 로그인은 ID 상태 GET 1회, 일반 초기 설정 확인 POST 1회, 마스터 인증 POST 1회, PIN 등록 또는 PIN 로그인 POST 1회다. 초기 비밀번호 등록/재등록 경로에서는 상태 POST 대신 비밀번호 등록 POST가 실행되어 총 5회가 된다. 각 HTTP 요청은 network에 1회와 해당 단계에 1회만 집계된다. 이 요청 수는 코드 추적 결과이며 Chrome에서 실측하지 않았다.
- 검증: limiter/PIN API/enrollment 12/12 PASS; ingress/IP spoofing 10/10 PASS; npx.cmd tsc --noEmit PASS; 대상 파일 ESLint PASS.
- 실행 서버: localhost:3000의 KDS ID 상태 API가 HTTP 503 KDS_RATE_LIMIT_IP_UNAVAILABLE을 반환했다. 현재 ingress 소스의 개발 IP 설정과 달라 실행 서버가 오래된 코드를 사용 중이라는 직접 증거다. PID 104608 Node 종료는 Access denied로 실패했다. 최신 서버에서 DB 카운터 증가, 31번째 요청, 다중 기기/직원 및 Chrome 로그인은 미검증이며 단계 4는 BLOCKED다. 개발 서버 재시작 후 실제 검증이 필요하다.
- TDK_POS 운영 DB는 접근하거나 변경하지 않았다. 복구 체크포인트: .codex-backups/20261101-kds-network-rate-limit-after.zip.

### 실행 서버 재검증 — 2026-11-01

- 사용자가 최신 개발 서버를 재시작한 뒤 KDS trust status API를 실제 호출했다: `GET /api/kitchen/auth/trust?loginId=sondows` → HTTP 200, `success=true`, `trusted=false`, `passwordRegistrationRequired=false`. IP 식별 503은 재현되지 않았다. `trusted=false`는 이 HTTP 요청에 브라우저 KDS 쿠키가 없다는 뜻이다.
- TDK_POS_TEST를 지정한 읽기 전용 조회에서 sondows는 1행, OWNER, 활성, 미퇴사, KDS 사용 허용, 마스터 비밀번호 설정, PIN 설정 상태였다. 미폐기 KDS token row는 1개였다. 비밀번호/PIN 해시 원문은 출력하지 않았다. 계정의 비밀번호를 알 수 없어 sondows 마스터 인증이나 해당 계정으로 새 토큰 발급은 시도하지 않았다.
- 실제 Chrome headless를 통해 TDK_POS_TEST 임시 직원으로 ID부터 마스터 등록, 공통 마스터 인증, KDS token 발급, PIN 등록, KDS 화면 진입을 검증했다. 별도 재접속 검증에서는 KDS 로그아웃 후 새로고침 시 KDS token cookie가 유효한 상태로 PIN 화면이 나타났고, PIN 제출 후 KDS 메인 화면에 도달했다. 이는 토큰 값을 브라우저 스크립트에 노출하지 않은 functional cookie 전달 검증이다. 테스트 직원, 세션, 감사 및 토큰 행은 스크립트에서 정리 완료됐다.
- Chrome UI에서 KDS PIN 로그인 후 실제 메인 화면 진입 PASS. PIN 경로는 KDS 전용 API를 사용했고 성공 응답 이후 보호된 KDS page가 렌더링됐다. 별도의 주문 변경은 하지 않았다.
- ADM 회귀: `/tdkadm/login` HTTP 200, `/api/admin-center/trust?loginId=sondows` HTTP 200. 자격증명을 제출하지 않았으므로 ADM 비밀번호 인증 자체는 실행하지 않았다.
- 제한 집계 검토(코드 수정 없음): 현재 limiter는 성공/일반 요청도 network 및 단계별 30회/15분 카운터에 포함한다. ID 상태 GET, 일반 최초 설정 상태 POST, 성공한 마스터 인증, PIN 등록 또는 PIN 로그인 각각이 카운트된다. 첫 인증은 보통 네트워크 카운터 4회(최초 마스터 등록까지 포함하면 5회)를 사용하며, 같은 NAT IP 매장 직원들이 공유한다. 따라서 이 값은 실패 횟수 전용이 아니고 정상 트래픽으로 소진될 수 있다.
- 정책 권고: 보안 기준 30회/15분은 유지하되 의미를 실제 잘못된 마스터 비밀번호/PIN 시도에 적용되는 실패 카운터로 두고, 성공 인증/상태 조회는 실패 카운터에서 제외하는 것이 매장 사용량과 공격 시도를 구분한다. ID 조회 abuse/계정 열거 방지는 별도 요청 카운터·응답 균일화로 다루되, 조회 제한값은 매장 피크 사용량 측정 없이 변경하지 않는다. 본 요청은 추가 코드 수정 금지이므로 정책은 적용하지 않았다.
- DB 접속 시도는 TDK_POS_TEST로 가드했으며 읽기 전용 계정 조회와 승인된 임시 E2E fixture 외에 인증정보 변경은 없었다. 운영 DB는 접근/변경하지 않았다. 이전 단계의 BLOCKED는 사용자가 재시작한 뒤 기능 검증을 진행해 해소됐고, 실제 sondows 인증은 사용자 비밀번호 미제공으로 미검증이다.

## TDKON POS 로그인 전면 교체 및 구형 인증 소스 정리 — 2026-11-01

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ADM 성공 로그인과 POS 기존 로그인/UI/API/페이지 보호 구조 비교 | ProgramTrustGate, POS login page, auth/trust routes, POS session helpers | 없음 | 읽기 전용 | 재사용 API, 중복 호출, 보존해야 할 POS 업무/보조 PIN 참조를 식별 | 참조 검색, route/source 조사, Next Route Handler 문서 확인 | PASS |
| 2 | POS ID 조회에서 직원 활성/퇴사/POS 권한/마스터 상태/POS token을 서버에서 판정 | POS trust status API, shared trust route | 1 PASS | POS 로그인 상태 조회 | 무효 계정 차단, reset/initial setup 상태만 등록 허용, POS 전용 trust만 확인 | route unit/API tests, TDK_POS_TEST | PASS |
| 3 | POS 화면을 ID → 다음 → 등록/마스터 인증 흐름으로 연결 | POS branch in ProgramTrustGate | 2 PASS | POS login UI only | ADM과 같은 단계, ID 유지, 포커스/오류/안내 문구, 불필요한 뒤로가기 제거 | auth-flow tests, TypeScript, ESLint, Chrome | PASS |
| 4 | 공통 POS token/PIN 등록 및 POS PIN 로그인으로 단일 요청 연결, 중복 PIN 사전검증 폐기 | program trust APIs, POS login child, auth login/verify-pin routes | 3 PASS | POS auth endpoints only | POS 전용 HttpOnly token/session, 공통 PIN, login 성공 1회 요청, 참조 없는 구형 route 제거 | route tests, TDK_POS_TEST integration | PASS |
| 5 | POS 페이지/API 인증 및 다른 프로그램 token 차단 확인 | POS page, sales/order/payment APIs, getCurrentStaff | 4 PASS | POS access boundary | POS permission/revocation/session 검사 유지, 주문/결제 코드 변경 없음 | API access audit, guarded negative probes | PASS |
| 6 | 인증 정상/오류/재접속과 ADM·KDS 회귀를 실제 개발 환경에서 검증 | isolated test fixture, Chrome, related tests | 2-5 PASS | 임시 TDK_POS_TEST fixture only | 모든 요구 시나리오 통과, fixture cleanup, 업무 데이터 무변경 | TypeScript, ESLint, unit/API integration, Chrome | PASS |
| 7 | 파일 삭제/변경 목록과 검증 결과를 기록하고 복구 체크포인트 보존 | PLANS.md, .codex-backups | 1-6 results | documentation/checkpoint | 미검증 항목을 분리 표기, 복원 가능한 checkpoint | checkpoint/file check | PASS |

- Stage 1 findings: ADM and POS both use ProgramTrustGate and the same `/api/{program}/trust` plus `enrollProgramTrust`, which calls `verifyMasterPassword` and issues a program-specific trust token. Shared `/api/program-trust/pin` registers the shared employee PIN. POS `/api/auth/login` is the current POS-specific PIN-to-session API and should remain; it creates a POS session linked to the POS token. The old login page calls `/api/auth/verify-pin` and then `/api/auth/login`, verifying the same PIN twice. The UI also fetches `/api/staff/active` and shows an employee picker; that endpoint remains used by POS secondary PIN checks in order summary/table/admin flows and cannot be removed globally.
- Existing gap: POS ProgramTrustGate currently begins with an unscoped trust check and falls into combined ID+master-password UI; there is no POS ID-submit branch. `trustStatus("POS", request)` currently checks token cookies but does not validate a supplied ID's active/terminated/POS permission state. PIN re-entry component is the older staff list/keypad UI. `getCurrentStaff` protects the POS page/session and checks POS permission plus matching non-revoked POS trust. `getPosLoginMode()` is hard-coded PERSONAL. Existing POS work/payment APIs are out of scope for edits.
- Route safety: `/api/auth/verify-pin` is referenced only by the old POS login component; `verifyActiveStaffCredentials` is still used by admin/sales reauthentication and must not be removed. `/api/staff/active` is also used outside login and must remain. No database schema or staff data changes are planned.
- Next.js implementation reference reviewed: installed Next 16 App Router Route Handler docs under `node_modules/next/dist/docs/01-app/...`; request/response handlers use Web Request/Response APIs and GET handlers are not cached by default unless explicitly opted in.
- Pre-change checkpoint to create before step 2: `.codex-backups/20261101-pos-auth-replacement-before.zip` (POS and shared gate/auth source, tests, PLANS).
- Production DB `TDK_POS` is prohibited. Integration fixtures, where schema supports them, must be created and cleaned only in `TDK_POS_TEST`; no real sondows password/PIN will be changed.
- Pre-change checkpoint created: `.codex-backups/20261101-pos-auth-replacement-before.zip`.
- Stage 2 implementation: POS trust status validates the submitted ID against exactly one active, non-terminated, POS-enabled non-shared employee. Registration state is returned only from the explicit reset flag; a POS token is usable only when the master hash exists and the reset flag is clear. Initial setup still requires the existing approved setup or OWNER-reset permission. `program=POS` registration also checks POS access.
- Stage 2 tests: POS status unit tests passed 4/4 for eligible account, reset-only registration, NULL hash without reset denied, and trusted POS token/PIN state.
- POS login UI now starts ID-only, requests `/api/auth/trust?loginId=...` only on Next, branches into approved registration/master auth/PIN, retains ID, focuses the active input, and removes the POS password-stage back link. ADM and KDS branches were not changed.
- POS PIN login now consumes the ID from `ProgramAuthContext` and calls `/api/auth/login` once. Removed unused `/api/auth/verify-pin` endpoint after confirming no remaining source caller; `/api/staff/active` and shared credential helpers remain for secondary reauthentication.
- Chrome POS E2E PASS on localhost:3000 with a random temporary TDK_POS_TEST employee: ID-only screen; retained ID; password and PIN focus; master auth; POS-only token; PIN login; `[data-pos-app]` main page. Network showed one GET `/api/auth/trust`, one POST `/api/auth/trust`, one POST `/api/auth/login`, and no verify-pin call. Browser could not read the HttpOnly trust cookie. DB contained one active 64-hex POS token hash and one linked POS session.
- POS API integration PASS on TDK_POS_TEST: eligible ID 200; unknown/inactive/terminated/POS-disabled ID denied; token enrollment denied for ineligible accounts; PIN without POS trust denied (403); wrong master password and PIN denied (401); successful enrollment/login/reconnect/page returned 200. First PIN registration and subsequent login also passed. All fixture rows were deleted.
- POS access audit PASS: `/tdkpos` without a session redirected to `/tdkpos/login` (307); `/api/pos/menu-catalog` without a session returned 401; `/api/auth/login` without POS trust returned 403. `getCurrentStaff` remains the POS page/API session guard, and all nine `src/app/api/pos/**/route.ts` handlers retain the guard. Order/payment business files were not modified.
- ADM/KDS regression PASS: API integration wrong-password 401, enrollment 200, wrong-PIN 401, login/reconnect/page 200 for both. Existing KDS Chrome registration/master-auth/token/PIN/main-page flow passed after shared gate changes. Temporary test rows/tokens/sessions were cleaned.
- TypeScript passed after `npx next typegen` refreshed generated route types following obsolete route removal. ESLint passed on changed code/scripts; related unit tests passed 11/11. No schema change or production DB access/change.
- Checkpoints: pre-change `.codex-backups/20261101-pos-auth-replacement-before.zip`; after-change `.codex-backups/20261101-pos-auth-replacement-after.zip`; manifest `checkpoints/20261101-pos-auth-replacement-after.md`.

## TDKON 공통 인증 요청 제한 시스템 개선 — 2026-11-01

| 단계 | 목표 | 수정 대상 | 선행 조건 | 영향 범위 | 완료 기준 | 검증 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ADM/POS/KDS ID·마스터 비밀번호·PIN·등록·IP·429 제한과 저장/만료/호출 경로 전수 조사 | limiter modules, login/status APIs, ingress, schema | 없음 | 읽기 전용 | 정상/실패 요청별 실제 카운터, cross-NAT 경로, 런타임 한계 파악 | source trace, TDK_POS_TEST read-only counters | PASS |
| 2 | 실패 카운터를 직원 및 인증 단계별로 통합하고 성공/입력오류/권한거부를 제외 | shared auth limit helper, ADM/POS/KDS login routes | 1 PASS | 인증 제한만 | 마스터와 PIN 독립, 직원 ID 정규화, 30/15 명시 정책 보장 | unit tests, TypeScript, ESLint | PASS (코드/정적 검증) |
| 3 | ID/status와 PIN 등록 남용 제한을 인증 실패 카운터에서 분리 | ID status, setup APIs, KDS request limiter | 2 PASS | 인증 요청 제한만 | 기존 ID/setup 요청 제한 별도 유지, 정상/실패 인증 분리 | source trace, route unit tests | PASS (코드 검증; 실제 API 미검증) |
| 4 | 30회·31회, 기간 만료, 직원·단계 독립성 검증 | auth limit tests, TDK_POS_TEST fixtures | 2-3 PASS | 테스트 직원만 | 실패만 증가, 최대 30회·31번째 차단, 15분 만료 및 다른 직원 정상 인증 | pure unit tests; API/counter integration pending | IN_PROGRESS |
| 5 | 실제 Chrome에서 정상/실패 인증과 ADM·POS·KDS 회귀 확인 | current dev server, TDK_POS_TEST, Chrome | 4 PASS | 임시 테스트 계정 | 정상 트래픽의 실패 카운터 영향 없음, 여러 직원 NAT 영향 분리 | Chrome KDS/POS PASS; API all programs PASS; ADM Chrome pending | IN_PROGRESS |
| 6 | 결과를 기록하고 복구 체크포인트 생성 | PLANS.md, checkpoints | 1-5 results | documentation/archive | 변경·검증·미완료 항목 보존 | archive inspection | IN_PROGRESS |

- Stage 1 findings: `admin-auth-limit.ts` uses `admin_auth_attempts` with SHA-256 keys for `{scope,account}` and `{scope,ip}`, currently 5/15m; a wrong credential increments both and any success clears both, so one employee can block all staff on the same IP within that scope. Scope strings differ among ADM/POS/KDS, so identical master credentials are not one stage-wide bucket. `admin-login-limit.ts` is a process-local 5/15m map used by POS PIN; KDS layers another 5/15m process-local map over `kds_login_attempts` DB rows for known employees, while unknown IDs are process-local only. ADM PIN uses the shared DB helper and a shared IP bucket.
- KDS additionally calls `reserveKdsIpAttempt` for every ID-status, master-auth, PIN-login, and PIN-setup request. It increments both an IP-wide `network` bucket and an API-scope bucket at 30/15m before credentials are checked. Therefore valid KDS ID lookups, valid master authentication, and valid PIN logins consume the same network budget. ID status and setup should remain on separate abuse/request limits; master/PIN auth should count actual credential failures only.
- Current data is opaque hashed counters, not request telemetry. A read-only query to `TDK_POS_TEST` found `admin_auth_attempts`: 3 rows, 0 active in 15m, historical max 44; `kds_auth_ip_attempts`: 7 rows, 0 active, historical max 36; `kds_login_attempts`: 0 rows. No keys, employee identities, IPs, or secrets were read. Expired rows were not cleared. No historical request logs or traffic baseline were found, so no new ID-abuse threshold should be introduced; existing ID/status and setup caps remain 30/15 where already implemented.
- Existing per-employee credential cap is actually 5/15m in the DB and in-memory helpers, despite the requested policy describing 30/15m. The explicit requested 30 failed attempts then 31st blocked policy is being treated as the target for password/PIN failures; successful and malformed/permission-denied requests will not consume it. Legacy request-count caps remain separate and will not deny valid credentials due to shared NAT failures.
- Counter storage: `admin_auth_attempts` is DB-persistent and shared across processes, with old rows purged only during failed-auth recording; `kds_auth_ip_attempts` is DB-persistent with row-lock transactions and 1-day cleanup; `kds_login_attempts` is DB-persistent but currently duplicated by process-local state and has no automatic stale-row purge. POS/KDS in-memory counters reset on process restart and do not coordinate across processes. DB schema will be reused; no new table or counter reset is planned.

- Implementation: `auth-attempt-policy.ts` now sets the requested 30 failures/15 minutes and allows failure 30 to be recorded; failure 31 is rejected. Hashed keys normalize staff IDs and separate `master-password` from `employee-pin`. `admin-auth-limit.ts` advances persistent rows under transaction/row lock, clears only that employee's stage counter on success, and records IP failures separately. A full IP failure bucket is not checked before valid authentication, so a wrong-password/PIN sequence from one staff member does not block a correct coworker behind NAT. ID/status abuse and setup/recovery requests retain separate existing 30/15 request counters.
- Route changes: POS, ADM, KDS PIN routes now use the shared employee PIN counter; program-token enrollment and password reauthentication share the master-password counter. KDS no longer reserves the shared network+phase request buckets for every PIN login or master-password authentication; valid ID status in ADM/POS/KDS does not consume invalid-ID request buckets. Invalid/ineligible ID status and setup/recovery APIs remain separately request-limited. Malformed requests, missing/ineligible accounts, permission denials, PIN-not-configured responses, and successful verification do not increment credential-failure counters.
- Code verification: `npx.cmd tsc --noEmit` PASS; ESLint on changed TypeScript/MJS files PASS; policy + KDS limiter + KDS PIN route unit tests 12/12 PASS. Unit tests cover normalized/separate keys, employee separation, stage separation, 30th/31st behavior, 15-minute expiry, and KDS not spending a general IP request token before PIN credential checks.
- Runtime verification (2026-11-01): PID 334720 was no longer running; its executable path/command/parent could not be queried after exit. No listener on port 3000 and no `.next/dev/lock` were present; no lock cleanup was needed. `npm.cmd run dev` was started from the project directory and Next logged `D:\10_프로그래밍_소스\01_TDK_Web\tdk-pos` and `DB_NAME=TDK_POS_TEST`. The first sandboxed server could not reach the remote development DB `192.168.0.83` and returned 503 for ADM/POS/KDS status GET. After restarting the local dev server with network access, all three ID/status GETs returned HTTP 200. No production DB was accessed.
- Chrome: isolated KDS login PASS (ID, master registration, master authentication, KDS token, PIN setup, KDS page); cleanup complete. Isolated POS login PASS (ID, master authentication, POS token, PIN login, POS page; one GET status, one POST trust, one POST PIN request); cleanup complete. A temporary ADM Chrome check did not pass because it timed out waiting for the master-password form after the ID step; cleanup completed. Do not count ADM browser flow as verified.
- API integration: `integration-program-trust-test.cjs` passed for POS/ADM/KDS. For each, wrong master password returned 401, token enrollment returned 200, wrong PIN returned 401, PIN login and reconnect returned 200, protected page returned 200, and revoked-token login was denied; fixture, sessions, tokens, and audit rows were cleaned.
- Limit verification boundary: live API integration exercised one wrong master password and one wrong PIN per program and subsequent success. It did not exercise 30/31 requests, real counter values, 15-minute expiry in DB, concurrent requests, or multi-employee NAT behavior. Those limits are unit-tested only. ADM Chrome remains unverified, so stages 4–5 remain IN_PROGRESS.
- Recovery checkpoints: `checkpoints/20261101-common-auth-rate-limit-policy.zip` and `checkpoints/20261101-common-auth-rate-limit-policy-v2.zip` (the latter includes the final ADM ID-status adjustment). These are review/restore points, not Git commits.

### 실제 저장소·동시 요청 최종 검증 — 2026-11-01

- 실행 서버: `npm run dev`에서 시작한 현재 프로젝트 경로의 개발 서버, `DB_NAME=TDK_POS_TEST`. 운영 DB는 접근하지 않았다.
- 격리 직원 4명을 생성해 실제 KDS 인증 API와 `admin_auth_attempts`를 대조했다. 마스터 비밀번호 실패 30회는 각각 HTTP 401, 31회째는 HTTP 429였고 저장 카운터는 30이었다. PIN도 동일한 결과였으며 PIN 실패는 마스터 카운터를 바꾸지 않았다.
- 만료 시각은 DB 테스트 행에 UTC 기준 16분 전을 주입했다. 이후 실제 잘못된 인증은 HTTP 401로 다시 허용되고 마스터/PIN 카운터가 각각 1로 재생성되었다. 따라서 15분 후 차단 해제와 새 카운터 생성은 PASS. 단, 행 자체는 15분 시점에 물리 삭제되지 않는다. 현재 `admin-auth-limit.ts`는 마지막 업데이트 후 1일 지난 행을 요청 처리 중 정리하므로 물리 삭제 정책은 15분 만료와 다르며 이번 검증에서 1일 정리는 기다려 확인하지 않았다.
- 같은 출발 IP(`127.0.0.1`)에서 A의 반복 실패 중에도 B의 PIN 로그인, C의 마스터 인증, D의 정상 마스터/PIN 로그인이 HTTP 200이었다. 정상 로그인 직원의 마스터/PIN 실패 카운터는 모두 0이었다.
- 동시 경계 테스트에서 각 카운터를 29로 설정하고 동일 직원의 잘못된 요청 2개를 동시에 보냈다. 마스터와 PIN 모두 결과는 HTTP 401 1건 + HTTP 429 1건, 최종 저장 횟수 30이었다. 서로 다른 직원 2명도 동시 실패 4회씩 저장되어 카운터 충돌이 없었다.
- 모든 임시 직원, 직원별 카운터, 세션, 토큰 및 감사 행을 스크립트 종료 시 정리했다. 공유 IP 카운터는 테스트 전 스냅샷을 복원했다. 임시 검증 스크립트도 삭제했다.
- ADM API 통합은 앞서 실제 TDK_POS_TEST 격리 계정으로 검증되었으나, ADM Chrome 화면 검증은 완료되지 않았다. 기존 자동 Chrome 시도는 ID 다음 단계에서 비밀번호 화면 대기에 실패했으며 테스트 계정은 정리되었다. 따라서 ADM Chrome 항목은 미검증이고 전체 ADM Chrome PASS를 주장하지 않는다.
- 현재 작업 판정: 요청 실패 저장소의 30/31 경계, 단계 분리, 논리 만료, NAT 직원 독립성 및 원자적 동시 경계는 PASS. 15분 시점의 물리 행 삭제는 미지원/미검증이며, ADM Chrome 회귀 검증은 미검증. 인증 코드와 정책은 수정하지 않았다.

### ADM 실제 Chrome 최종 회귀 시도 — 2026-11-01

- Chrome에서 `http://localhost:3000/tdkadm/login`을 열고 임시 ADM 테스트 직원을 사용해 ID를 입력한 뒤 `다음`을 눌렀다. 브라우저는 아래 세 요청을 모두 실제 서버에 보냈고 HTTP 200을 받았지만, 마스터 비밀번호 화면으로 이동하지 않고 `계정 상태를 확인할 수 없습니다. ID를 확인하거나 관리자에게 문의해 주세요.`를 표시했다.
  - `GET /api/admin-center/trust?loginId=<fixture>` → 200, `{success:true,trusted:false,passwordRegistrationRequired:false,invalidated:false,pinSetupRequired:false}`
  - `GET /api/admin-center/trust/initialize` → 200, `{available:false}`
  - `POST /api/admin-center/trust/initial-master/status` → 200, `{resetPasswordRequired:false}`
- 실제 분기 원인: ADM trust-status 응답은 `masterPasswordConfigured`를 제공하지 않는다. 승인된 초기 설정 쓰기 환경이 아닌 일반 개발 로그인에서 initial-master status API는 등록 상태를 공개하지 않고 `{resetPasswordRequired:false}`만 반환한다. 그러나 `ProgramTrustGate.checkAdmId`는 HTTP 403일 때만 일반 마스터 비밀번호 단계로 진행하고, HTTP 200 응답에 `state`가 없을 때는 오류 안내로 빠진다. 따라서 이 경로의 실패는 Chrome 자동화 문제가 아니라 프런트엔드와 API의 상태 응답 계약 불일치다.
- 실제 master input 화면까지 진입하지 못했으므로 마스터 입력 포커스, 비밀번호 인증, ADM 토큰 발급/쿠키, PIN 로그인 및 재접속은 이번 Chrome 검증에서 미검증이다. 별도 API 통합 테스트의 결과를 브라우저 PASS로 간주하지 않는다.
- 초기 Chrome 스크립트는 DOM 노드를 반환값으로 비교해 ID 입력 대기에서 시간초과가 발생했으나, boolean DOM 확인으로 수정한 뒤 재시도했다. 이후 실제 응답/오류가 재현되어 자동화 대기 오류와 실제 로그인 실패를 구분했다. 모든 임시 직원, 세션, 감사 기록 및 ADM 토큰을 각 시도 후 정리했으며 임시 스크립트와 Chrome 프로필도 삭제했다.
- 코드 변경은 하지 않았다. 사용자 제한에 따라 발견된 분기 불일치 수정은 수행하지 않았다. ADM 실제 Chrome 전체 회귀는 **BLOCKED (프로그램 오류 확인, 수정 금지 조건)** 이며 전체 회귀 PASS로 표시하지 않는다.

### ADM 로그인 상태 분기 수정 및 실제 Chrome 회귀 — 2026-11-01

| 단계 | 목표 | 결과 | 상태 |
| --- | --- | --- | --- |
| 1 | ADM trust/initialize/initial-master API 응답과 프런트 분기 비교 | 정상 비설정 응답 `{resetPasswordRequired:false}`를 프런트가 미인식하던 원인을 확정 | PASS |
| 2 | 응답 필드 기반 화면 분기와 ADM 계정 적격성 확인 연결 | 상태 해석을 `resolveAdmIdStatus`로 통합하고 무효·비활성·퇴사·ADM 미허용 ID는 공통 403 응답 | PASS |
| 3 | 타입, 린트, 단위/API 테스트 | TypeScript PASS, ESLint PASS, 관련 테스트 9/9 PASS | PASS |
| 4 | 격리 직원을 사용한 실제 Chrome 인증 및 예외 검증 | 마스터 입력 자동 포커스, ADM 토큰 쿠키, PIN 로그인, 로그아웃 후 PIN 재접속 모두 PASS | PASS |

- 실제 Chrome Network 응답: 적격 일반 직원은 trust GET 200(`trusted:false`), initialize GET 200(`available:false`), initial-master/status POST 200(`resetPasswordRequired:false`)을 받은 뒤 마스터 비밀번호 입력 단계로 이동했다. `resetPasswordRequired:false`는 로그인 오류가 아니라 일반 인증 분기로 처리한다.
- 화면 검증: 격리 직원 ID → 다음 → 마스터 입력 자동 포커스 → 마스터 인증 200 → ADM 신뢰토큰 DB 기록 1건 및 HttpOnly `tdk_adm_trust_*` 쿠키 → 기존 PIN 로그인 200 → `/tdkadm` 진입. 로그아웃 후 같은 브라우저에서 ID 조회는 PIN 화면으로 분기했고 PIN 로그인 200 후 다시 `/tdkadm`에 진입했다. HttpOnly ADM 세션 쿠키도 확인했다.
- 예외 분기: 존재하지 않는 ID, 비활성 직원, 퇴사 직원, ADM 권한 OFF 직원은 동일한 일반 안내를 보이고 마스터 입력 화면에 진입하지 않았다. 마스터 해시 NULL·등록 플래그 미승인 계정은 비밀번호 입력 화면만 보이고 등록 대화상자는 노출되지 않았다. 명시적으로 재등록 플래그가 설정된 격리 계정만 등록 대화상자에 진입했다.
- 코드 변경: `ProgramTrustGate.tsx`에서 ADM 상태 분기를 공통 응답 결정 함수에 연결하고, 예측하지 못한 응답은 개발 모드에서 민감정보 없이 상태 코드/분기 필드만 기록한다. `program-trust-routes.ts`는 기존 ADM 적격성 조회 결과가 없을 때 기존 별도 남용 제한을 유지하며 같은 일반 403 안내를 반환한다. 비밀번호 검증, 토큰 구조, PIN 검증 및 DB 스키마는 변경하지 않았다.
- Chrome은 설치된 실제 Chrome 바이너리의 격리된 headless 세션으로 실행했다. 모든 테스트 직원, 세션, 토큰 및 감사 기록을 종료 시 정리했고 임시 테스트 스크립트와 프로필을 삭제했다. TDK_POS_TEST만 사용했으며 운영 DB는 접근하지 않았다.
- Checkpoint: `checkpoints/20261101-adm-login-status-branch.zip`.

## TDKON POS 인증 소스 재조사 및 잔여 정리 계획 — 2026-11-01

> 이번 1단계는 읽기 전용 소스 조사다. 소스 코드, API, DB, 직원 데이터는 수정하지 않았고 테스트나 브라우저 검증도 실행하지 않았다. 아래 상태는 현재 코드 정리 계획의 상태이지 런타임 인증의 재검증 결과가 아니다.

### 현재 소스 확인 결과

- POS 로그인 페이지는 `src/app/login/page.tsx`이며 `ProgramTrustGate`에 POS 프로그램으로 연결된다. ID 조회/다음 버튼, 마스터 비밀번호, PIN 단계의 상태 전환은 ADM과 공유하는 `src/components/ProgramTrustGate.tsx`가 담당한다. 기존 ID+비밀번호 동시 입력 폼과 구형 POS `verify-pin` 로그인 API는 현재 소스에 없다.
- POS ID 상태 조회 및 신뢰 토큰 등록/폐기는 `/api/auth/trust`가 `trustStatus("POS")`, `enrollProgramTrust`, `revokeCurrentProgramTrust`로 위임한다. 공통 비밀번호 검증은 `src/lib/master-password.ts`의 `verifyMasterPassword`를 사용한다.
- PIN 등록은 공통 `/api/program-trust/pin` 경로와 직원 공통 PIN 해시/검증을 사용한다. PIN 로그인 후 POS 세션 생성은 POS 전용 `/api/auth/login`이 수행한다. POS trust 쿠키와 POS 세션 쿠키/세션 타입은 POS 전용으로 남아 있다.
- POS 페이지 및 업무 API의 세션 가드는 `getCurrentStaff()`다. 세션 검증은 활성 직원, POS 권한, POS 세션 타입과 POS trust를 재확인한다. POS 로그아웃은 `/api/auth/logout`에서 POS 세션을 종료한다. 기존 POS 업무 페이지/API의 접근 가드는 이번 조사에서 변경하지 않았다.
- POS 이외 업무에서도 사용되는 2차 인증 경로가 남아 있다. `/api/admin/verify-pin`, `/api/admin/verify`는 POS 관리자 재확인에서 사용되고, `/api/staff/active`는 테이블 관리·주문 요약·관리자 재확인 화면에서 호출된다. 이들은 POS 최초 로그인 잔여물로 삭제할 수 없다.
- `verifyActiveStaffCredentials`도 관리자/판매 재확인 호출자가 있으므로 공통 함수에서 삭제하지 않는다. `verifyStaffPin` 및 `verifyAdminStaffPin`의 구형 해시 fallback과 `staff.pinHash` 참조는 현재 로그인 경로와 분리되어 있으나, 이력 데이터·관리 UI·테스트 참조 관계를 추가 확인하기 전까지 삭제 대상으로 확정하지 않는다.
- `admin-login-limit.ts`는 KDS에서도 참조되는 공용 제한 코드다. POS 전용 잔여물로 보아 제거하면 안 된다. 별도 POS 로그인 전용 스타일/인증 상태 모듈은 현재 주 로그인 경로에서 확인되지 않았다.
- 기존 계획 기록에는 `/api/auth/verify-pin`이 이전 POS 로그인에서만 쓰여 제거되었고, POS 흐름의 Chrome/API 검증도 완료되었다고 기록되어 있다. 이번 단계에서는 이를 재실행하지 않았다.

### 분류

| 분류 | 현재 식별 항목 | 처리 방침 |
| --- | --- | --- |
| A. 삭제 대상 | 구형 POS ID+마스터 비밀번호 동시 입력 로그인, 구형 POS PIN 로그인 폼, `/api/auth/verify-pin` fallback API | 현재 소스에서 로그인 경로로 사용되지 않음. `/api/auth/verify-pin`은 이미 제거된 것으로 확인되어 추가 삭제 없음. |
| B. 공통 기능으로 유지 | `ProgramTrustGate`, `verifyMasterPassword`, `verifyEmployeePin`, 공통 PIN 등록·상태/토큰 관리, 공통 직원 상태/권한 검증, 공통 인증 실패 제한 | POS/ADM/KDS가 공유하므로 POS 정리 중 제거·복제하지 않음. |
| C. POS 전용으로 유지 | `/api/auth/login`, `/api/auth/logout`, `/api/auth/trust`의 POS 바인딩, POS trust/session 쿠키 및 세션 타입, POS 접근 권한 검사, `getCurrentStaff()` 보호 경로 | 업무 세션/토큰 경계이므로 유지한다. ADM 토큰이나 세션과 합치지 않는다. |
| D. 추가 검토 필요 | `verifyStaffPin`/`verifyAdminStaffPin` 호환 fallback, `staff.pinHash` 및 `hasLegacyPosPin` 메타데이터, 2차 인증 API와 `/api/staff/active`, 관련 단위 테스트 | 호출 그래프·운영 데이터 호환성·직원관리 화면 의존성을 별도 확인한 뒤 제거 가능 여부 결정. 이번 단계에서는 변경하지 않음. |

### 후속 단계 계획

| 단계 | 작업 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트 방법 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POS/ADM 인증 소스 대조 및 잔여 코드 분류 | `ProgramTrustGate.tsx`, POS 로그인 페이지/API, `auth.ts`, POS 2차 인증 호출자, 본 계획 | 없음 | 읽기 전용 조사 및 문서 | 현행 주 경로와 삭제/유지/추가 검토 항목을 근거와 함께 기록 | 정적 호출 검색 및 파일 확인. 실행 검증은 범위 밖 | PASS |
| 2 | 호환 PIN·legacy 메타데이터의 전체 참조와 데이터 의존성 조사 | `src/lib/auth.ts`, 직원관리 API/UI, POS 관리자·판매 재인증, 관련 테스트 및 스키마 정의 | 1 PASS | 공통 인증 보조 함수, 관리자 재인증, 직원관리 표시 | 런타임 호출자, 테스트, 저장 필드와 마이그레이션 이력을 모두 매핑하고 삭제 가능/불가 판정 | 정적 참조 검색, 스키마/마이그레이션 읽기. DB는 읽기 전용이며 운영 DB 접근 금지 | TODO |
| 3 | 확인된 POS 전용 미사용 로그인 잔여물만 최소 정리 | 2단계에서 안전성이 입증된 POS 전용 파일만 | 2 PASS 및 정리 범위 확정 | POS 인증 진입 경로에 한정; 공유 인증 및 업무 경로 제외 | 구형 POS 인증 fallback이 남지 않고 공통 로그인 흐름 하나만 진입점으로 사용 | 관련 단위/API 테스트, TypeScript, ESLint. 실패 시 해당 단계에서 수정 | TODO |
| 4 | POS 인증 회귀 검증 | POS 로그인 API/화면 및 `TDK_POS_TEST` | 3 PASS | ID 조회, master auth, POS 토큰, 공통 PIN, POS 세션/로그아웃 | 격리 직원으로 기존 정상 흐름과 접근 거부 조건이 실제 API 및 브라우저에서 확인됨 | TDK_POS_TEST API 통합과 실제 Chrome. 실제 계정 인증정보 변경 금지 | TODO |
| 5 | 결과 및 복구 지점 기록 | `PLANS.md`, 체크포인트 | 4 PASS | 문서/복구 자료 | 검증 결과, 변경 파일, DB 영향, 미검증 항목을 기록하고 복구 가능한 체크포인트 생성 | 체크포인트 내용 확인 | TODO |

- 현재 결론: POS 최초 로그인 경로의 전면 교체는 이미 반영된 상태로 기록되어 있다. 다음 개발 단계는 재교체가 아니라 2단계의 구형 PIN 해시 호환 경로 및 직원관리 참조 조사를 완료한 뒤, 안전성이 확인된 잔여 코드만 선택적으로 정리하는 것이다.
- 본 조사에서는 DB에 접속하지 않았고 계정/토큰/세션 데이터를 읽거나 변경하지 않았다. 운영 DB `TDK_POS` 접근·변경 없음.

### 2단계 실행 결과 — 구형 PIN 호환 코드 및 메타데이터 감사 — 2026-11-01

| 점검 | 확인 결과 | 상태 |
| --- | --- | --- |
| 과거/현재 PIN 해시 생성 형식 | `hashPin`은 4자리 PIN을, `hashEmployeePin`은 6자리 PIN을 검증하지만 둘 다 `scrypt$16384$8$1$<salt>$<key>` 형식과 동일한 scrypt 파라미터를 사용한다. 해시 문자열만으로 구형/신형 PIN 길이를 판별할 수 없다. 저장 컬럼과 기존 검증 함수 경로로만 구분 가능하다. | PASS (소스 확인) |
| 현재 인증 함수 | `verifyEmployeePin`은 6자리와 `staff.employee_pin_hash`만 확인한다. `verifyStaffPin`은 공통 해시가 없을 때 `staff.pin_hash`의 4자리 PIN으로 fallback하고, `verifyAdminStaffPin`은 `staff.admin_pin_hash`로 fallback한다. 이 두 호환 함수는 테스트 외 런타임 호출자가 없음을 전체 소스 검색으로 확인했다. | PASS (호출 관계 확인) |
| 활성 직원 구형 PIN 데이터 | 조회 스크립트는 `DB_NAME=TDK_POS_TEST`로 강제하고 읽기 전용 연결을 시도했으나 MySQL 연결이 `ECONNREFUSED`로 실패했다. 두 차례 시도 모두 데이터베이스 세션이 생성되지 않아 해시 형식/컬럼별 건수를 확인하지 못했다. 운영 DB에는 연결하지 않았다. | BLOCKED |
| 직원관리 메타데이터 | `pin_hash`, `employee_pin_hash`, `admin_pin_hash`, `kds_pin_hash`는 `staff` 스키마와 `staffColumns`/직원 요약 변환에서 읽는다. 구형 POS 직원관리 API `/api/admin/staff`의 GET은 `employee_pin_hash` 또는 `pin_hash` 존재 여부를 `hasPin`으로 반환하며 POS 관리자 직원관리 화면에서 호출된다. `hasLegacyPosPin`, `hasKdsPin`, `hasLegacyAdminPin` 등 일부 요약 boolean은 현 프런트엔드에서 직접 사용되지 않지만 API 응답/호환 참조를 보존했다. PIN 등록 상태인 `hasEmployeePin`과 `kdsPinChangeRequired` 등은 직원관리/초기화 흐름의 상태 데이터다. | PASS (소스 참조 확인) |
| POS 인증 잔존 코드 분류 | A 유지: POS trust/login/logout, POS 세션/권한 가드, 관리자 재인증, POS 직원관리 GET. B 공유 유지: 공통 마스터/PIN 검증, ProgramTrustGate, 직원 상태/요청 제한. C 제거 가능: 이번 감사에서 현재 존재하는 안전한 삭제 후보를 찾지 못함 (`/api/auth/verify-pin`은 이미 제거됨). D 보존: `verifyStaffPin`/`verifyAdminStaffPin`와 legacy PIN 컬럼/요약 필드 — 실제 개발 DB 사용 건수를 확인할 수 없어 제거 보류. | PASS (분류) |
| 회귀 검증 | PIN/직원관리/KDS 로그인/ADM 보안 관련 단위 테스트 23/23 PASS, `tsc --noEmit` PASS, 관련 파일 ESLint PASS. 이들은 현 코드 베이스라인 검증이며 코드 변경 후 회귀 결과는 아니다. DB/API/Chrome 인증 시나리오는 실행하지 못했다. | PASS (정적/단위) |

- 삭제한 파일·함수·API: 없음. 실제 PIN 데이터가 구형인지 확인하지 못한 상태에서 호환 verifier를 제거하면 직원 계정의 잠재적인 구형 데이터 접근 경로를 잃을 수 있어 삭제하지 않았다. `/api/auth/verify-pin`은 1단계 당시 이미 제거된 상태로 이번 변경이 아니다.
- DB 호환성 조치 제안(미적용): 구형 POS PIN 레코드가 남아 있다면 4자리 legacy hash를 6자리 공통 PIN hash로 변환할 수 없다. PIN 원문을 복원할 수 없으므로 직원이 정상적인 신뢰 토큰을 보유한 세션에서 새 6자리 PIN을 직접 재등록하도록 안내하는 마이그레이션이 필요하다. 건수 확인 전 데이터 초기화/변환은 하지 않는다.
- 현재 결과: 소스 감사는 완료했으나 데이터 건수 확인과 구형 fallback의 제거 여부 결정은 개발 DB 접속 불가로 차단되었다. 코드/DB 변경은 없다. 아래 단계는 이 데이터 확인이 끝날 때까지 진행하지 않는다.

| 단계 | 목표 | 현재 상태 |
| --- | --- | --- |
| 2 | 구형 PIN 해시/메타데이터 사용처와 개발 DB 데이터 의존성 확인 | BLOCKED — `TDK_POS_TEST` 연결 `ECONNREFUSED`; 구형 PIN 컬럼별 건수 미확인 |
| 3 | 확인된 POS 전용 미사용 인증 잔여물 최소 정리 | TODO — 2단계 PASS 선행 필요; 현재 안전한 삭제 대상으로 확정된 코드 없음 |
| 4 | POS 및 ADM/KDS 인증 회귀 검증 | TODO — 코드 정리 이후 격리 계정과 개발 DB/Chrome 필요 |
| 5 | 정리 결과 기록 및 복구 체크포인트 | TODO — 정리 단계 완료 후 생성 |

- 이번 단계 체크포인트: `.codex-backups/20261101-pos-auth-step2-audit.zip` (PLANS.md 문서 스냅샷; 소스는 변경하지 않음).

### 개발 DB 연결 원인 확인 및 PIN 데이터 조사 후속 — 2026-11-01

| 항목 | 결과 | 상태 |
| --- | --- | --- |
| 기존 `ECONNREFUSED` 원인 | 이전 조사 스크립트가 기본 `dotenv.config()`로 `.env`를 찾았으나 프로젝트 설정은 `.env.local`이었다. 환경변수가 로드되지 않아 DB 호스트를 지정하지 못했고 로컬 기본 주소로 연결을 시도했다. 프로젝트 자체의 DB 중단으로 볼 근거는 없었다. 실제 `.env.local`을 읽은 뒤 sandbox 네트워크는 `EACCES`로 차단됐지만, 허용된 읽기 전용 실행에서 원격 DB 연결에 성공했다. | PASS |
| 실제 DB 연결 설정 | `.env.local`에서 민감정보를 제외해 확인: `DB_HOST=192.168.0.83`, `DB_PORT=3306`, `DB_NAME=TDK_POS_TEST`. `server.cjs`는 Next를 실행하며 설치된 Next 런타임은 서버 초기화에서 프로젝트 환경 파일을 로드한다. DB 모듈은 `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`을 사용한다. 실제 SQL `SELECT DATABASE()` 결과는 `TDK_POS_TEST`. | PASS |
| 서비스/Docker 상태 | 개발 DB는 로컬 Docker가 아니라 원격 호스트다. 이 Windows 환경에는 Docker CLI가 없고, `docker-compose.yml`에는 앱 서비스만 있으며 DB 서비스가 정의되어 있지 않다. 로컬 MySQL/MariaDB Windows 서비스와 로컬 3306 listener도 발견되지 않았다. 원격 MySQL은 읽기 전용 접속과 SELECT가 성공해 실행 중임을 확인했다. | PASS |
| 개발 서버 상태 | 확인 당시 로컬 3000 포트 listener가 없었다. 따라서 실행 중인 서버 프로세스의 환경을 직접 검사하지는 못했지만, `npm run dev`에서 사용하는 Next 런타임의 환경 로딩과 `.env.local`의 TDK_POS_TEST 값을 확인했다. 서버 재시작이나 서비스 변경은 하지 않았다. | PASS (설정 확인; 실행 프로세스 미확인) |
| 직원 상태 및 공통 PIN | `TDK_POS_TEST`의 비공용 직원 3명: 활성·미퇴사 2명, 비활성·미퇴사 1명, 퇴사 0명. `employee_pin_hash`는 총 2건이며 두 활성 직원에 각각 1건. 해시 원문 및 직원 ID는 출력하지 않았다. | PASS |
| 구형 POS PIN | `pin_hash`는 총 2건: 활성·미퇴사 1건, 비활성·미퇴사 1건. 활성 1건은 `employee_pin_hash`도 보유해 공통 PIN에 의해 가려져 있으며, 공통 PIN이 없는 활성 계정은 0건. 활성 `pin_hash` 1건의 형식은 scrypt. | PASS |
| 구형 ADM/KDS PIN | `admin_pin_hash` 1건은 활성 직원에 있고 해당 직원은 공통 PIN도 보유한다(활성 fallback 필요 0건). `kds_pin_hash`는 0건. 활성 해시의 형식은 scrypt. | PASS |
| 전체 해시 형식 | 비어 있지 않은 값의 형식별 집계: `employee_pin_hash` scrypt 2건, `pin_hash` scrypt 2건, `admin_pin_hash` scrypt 1건, `kds_pin_hash` 0건. PIN/해시 값 자체는 출력하지 않았다. scrypt 형식은 같은 파라미터를 써 PIN 자릿수나 컬럼의 용도를 단독 식별하지 못한다. | PASS |
| 직원관리 메타데이터 | `/api/admin/staff` GET의 `hasPin`은 공통 PIN 또는 구형 POS PIN 컬럼을 읽어 반환하며 POS 관리자 직원관리 화면이 호출한다. 따라서 그 endpoint와 `pin_hash` 표시 참조는 삭제할 수 없다. ADM 직원관리 응답의 `hasLegacyPosPin`, `hasLegacyAdminPin`, `hasKdsPin`, `hasEmployeePin` 등 요약 boolean은 현재 프런트엔드에서 직접 소비하지 않지만 API 계약 및 기존 저장 컬럼은 보존했다. `kdsPinChangeRequired`는 서버 PIN 등록/재설정 상태 판정에서 사용된다. 실제 인증은 요약 boolean이 아니라 `employee_pin_hash`를 사용한다. | PASS (정적 호출 추적) |
| 소스/데이터 변경 제한 | DB transaction은 `READ ONLY`로 시작하고 SELECT 후 rollback했다. DB 스키마·행·토큰·세션 변경 없음. 이번 요청의 7항에 따라 source edit 금지이며 파일 삭제/수정도 없음. 분석 중 시도했던 로컬 편집은 사전 체크포인트와 파일 해시 대조 후 정확히 복원했다. | PASS |

- 정정: 앞선 하위 절의 `TDK_POS_TEST ECONNREFUSED` 표시는 조사 스크립트가 잘못된 env 파일을 읽은 결과였다. 실제 개발 DB 서비스 중단으로 판정했던 기록은 본 후속 결과로 대체한다. `.env.local`을 읽지 않은 수동 probe의 오류였으며, 올바른 개발 설정으로는 데이터베이스에 연결됐다.
- 구형 POS/관리자 PIN 해시 생성 함수와 `verifyStaffPin`/`verifyAdminStaffPin` 호환 fallback은 런타임 인증 API에서 호출되지 않는다. TDK_POS_TEST에서도 공통 PIN 없이 legacy hash만 가진 활성 직원은 0명이다. 따라서 향후 별도 소스 변경 권한이 주어진 정리 단계에서 해당 미사용 helper와 테스트 fallback만 제거하는 방안은 안전성이 높다. 단, legacy 해시 컬럼과 저장 값은 보존하며 데이터 삭제/자동 변환은 하지 않는다.
- 비활성 직원 1명의 `pin_hash`는 legacy 값으로 보존된다. 계정을 다시 활성화할 경우 현재 공통 인증 흐름에서 공통 PIN이 미등록이면 직원 본인이 새 6자리 PIN을 등록해야 한다. 4자리 PIN 해시를 6자리 PIN으로 직접 변환할 수 없다. 이번 작업에서는 그 직원의 인증정보를 변경하지 않았다.
- 체크포인트: `.codex-backups/20261101-pos-auth-db-readonly.zip` (PLANS.md 기록 스냅샷).

| 후속 단계 | 상태 |
| --- | --- |
| 개발 DB 연결 원인 및 PIN 컬럼별 실제 건수 확인 | PASS |
| POS 전용 미사용 legacy verifier/helper 코드 정리 | TODO — 현 요청의 소스 코드 변경 금지에 따라 다음 승인된 코드 정리 단계에서 수행 |
| legacy hash 컬럼 및 직원관리 표시 호환성 유지 | 유지; DB 스키마/데이터 삭제 계획 없음 |
| 정리 후 POS/ADM/KDS 통합 API·Chrome 회귀 | TODO — 코드 정리 단계 완료 후 실행 |

### POS 인증 2단계 후속 — 구형 PIN 인증 호환 코드 제거 — 2026-11-01

| 확인 항목 | 결과 | 상태 |
| --- | --- | --- |
| 런타임 호출 관계 | `verifyStaffPin` 및 `verifyAdminStaffPin`은 런타임 호출자가 없었고 테스트에서만 참조됐다. POS, ADM, KDS 로그인 및 POS 재인증 경로는 `verifyEmployeePin(pin, employee_pin_hash)`를 직접 사용한다. | PASS |
| 공통 PIN 검증 | `verifyEmployeePin`는 6자리 검증과 `employee_pin_hash`만 사용한다. legacy 4자리 scrypt 해시만 전달한 경우 거부되는 단위 테스트를 추가했다. | PASS |
| 삭제한 인증 helper | `verifyStaffPin`, `verifyAdminStaffPin`, 구형 `verifyPin`/`verifyAdminPin` 및 그 생성·검증용 `hashPin`/`hashAdminPin`과 정책 helper를 `src/lib/auth.ts`에서 제거했다. `src/lib/pin.ts`에서는 legacy `isValidPin`/패턴을 제거했다. DB 컬럼·기존 값은 보존했다. | PASS |
| 직원관리 메타데이터 | `pin_hash`, `admin_pin_hash`, `kds_pin_hash`, `employee_pin_hash`, `/api/admin/staff` 및 PIN 등록 상태 표시는 유지했다. 직원관리 조회 메타데이터와 인증 검증 경로를 분리했다. | PASS |
| 비활성 계정의 legacy PIN | 비활성 직원의 legacy `pin_hash` 데이터는 변경하지 않았다. 로그인 API는 활성 계정·프로그램 권한 검증과 공통 `employee_pin_hash` 검증만 수행하므로 legacy 값만으로 인증되지 않는다. | PASS (소스/단위 검증; 비활성 실계정 변경 테스트 미수행) |
| 관련 자동 테스트 | `employee-pin-auth`, 직원 업데이트, KDS login, program-auth-flow, ADM owner-password 관련 테스트 묶음 22/22 통과. | PASS |
| 정적 검사 | `npx.cmd tsc --noEmit` 및 변경 파일 ESLint 통과. | PASS |
| API 통합 및 브라우저 | 기존 통합 검증에서 POS/ADM/KDS 공통 PIN API 로그인 및 거부 경로 통과, 격리 계정 Chrome POS 로그인과 세션 진입 통과. Chrome ADM/KDS 및 직원관리 화면은 이번 작업에서 직접 확인하지 않음. | 부분 검증 |
| DB 및 운영 영향 | 이번 소스 정리 과정에서 스키마·직원 PIN·마스터 비밀번호·토큰·세션은 변경하지 않았다. 테스트용 격리 계정은 정리했다. 운영 DB `TDK_POS`에는 접근하지 않았다. | PASS |

- 변경 파일: `src/lib/auth.ts`, `src/lib/pin.ts`, `src/lib/employee-pin-auth.test.mjs`, `PLANS.md`. 저장소에는 이전 단계에서 시작된 다른 미커밋 변경도 있어 이 목록은 이번 단계의 변경 범위만 뜻한다.
- 함수 제거 외에는 파일 삭제나 DB 변경이 없다. `PIN_LENGTH=4`는 기존 직원관리 UI 참조 때문에 남겼다. `scripts/create-owner.mjs`와 `scripts/reset-staff-pins.mjs`의 로컬 `hashPin`은 인증 검증 fallback이 아니라 별도 생성/관리 스크립트라 이번 범위에서 수정하지 않았다.
- 체크포인트: `.codex-backups/20261101-pos-auth-legacy-fallback-before.zip` (변경 전), `.codex-backups/20261101-pos-auth-legacy-fallback-after.zip` (변경 후).
- 미검증: 실제 Chrome ADM/KDS 로그인, 관리자 재인증 UI, 직원관리 UI 렌더링. 자동 테스트/API 검증을 브라우저 검증으로 간주하지 않는다.
- 최종 잔존 참조 감사: 로그인/재인증 실행 경로에서 `verifyStaffPin`, `verifyAdminStaffPin`, legacy `verifyPin`, `admin_pin_hash`/`pin_hash` 기반 검증 호출은 남지 않았다. POS 재인증의 불필요한 `staff.pinHash` 조회 필드도 제거했다. 남은 `staff.pinHash`/`adminPinHash`/`kdsPinHash` 참조는 직원관리 메타데이터 조회이며, legacy 생성 스크립트는 인증 verifier가 아니다. 이 마지막 조회 정리 후 관련 테스트 22/22, TypeScript 및 ESLint를 재실행해 통과했다.
### 공통 PIN 인증 통합 회귀 — 실제 서버/Chrome 확인 — 2026-11-01

| 영역 | 실제 확인 결과 | 상태 |
| --- | --- | --- |
| POS Chrome | 격리 직원으로 ID→마스터 비밀번호(자동 포커스)→POS 전용 토큰→공통 PIN→POS 메인 화면 진입. API는 `GET /api/auth/trust`, `POST /api/auth/trust`, `POST /api/auth/login` 각 1회. 토큰 쿠키 HttpOnly 및 DB 해시 저장 확인. | PASS (Chrome 로그인 흐름) |
| ADM Chrome | 실제 DOM에서 ID 단계와 안내 문구는 확인. 전체 로그인을 수행하는 Chrome 하네스는 탭 연결 단계에서 timeout되어 비밀번호·PIN 로그인을 검증하지 못했다. 기존 ADM UI 점검 스크립트도 일반 상태 응답을 403으로 가정했으나 현재 API는 200과 reset 상태를 반환해 해당 낡은 assertion에서 중단됐다. | 미검증 (전체 로그인) |
| KDS Chrome | 격리 직원으로 ID→마스터 비밀번호→KDS 토큰→공통 PIN 등록→KDS 메인 조리 화면 진입. 메인 화면은 표시됐고 테스트 매장 주문은 0건. | PASS (로그인·화면 진입) |
| POS·ADM·KDS API 회귀 | 각 프로그램에서 잘못된 마스터 비밀번호와 PIN은 401, 토큰 발급·정상 PIN 로그인·재접속·페이지 응답은 각 200. | PASS |
| 토큰 프로그램 분리 | 격리 직원으로 여섯 개 교차 조합 모두 403, 각 프로그램 자체 토큰 로그인은 200. ADM 토큰 폐기 뒤 POS/KDS 토큰은 유효. POS·ADM·KDS 로그아웃 API는 모두 200. | PASS (API) |
| KDS 주문 조회 | 인증된 KDS 세션으로 `GET /api/kitchen` 응답 200. 주문/조리 상태 변경은 실제 주문 데이터 보호를 위해 실행하지 않았다. | PASS (읽기만) |
| 직원 인증정보 초기화 API | 임시 OWNER/직원으로 reset 200, 일반 직원 403, POS·ADM·KDS·HOS 토큰 4개 폐기, 활성 세션 0, 재등록 허가·새 마스터 비밀번호·새 PIN 등록 성공. | PASS (API) |
| 직원관리 Chrome | 직원 목록, 기존 PIN 표시, 초기화 확인 팝업·실행 UI를 실제 Chrome에서 확인하려 했으나 CDP 탭 연결이 timeout됐다. 초기화 API 검증은 통과했으나 UI 확인은 미완료. | 미검증 (UI) |
| 정적/회귀 검사 | 관련 자동 테스트 22/22, `tsc --noEmit`, 변경 범위 ESLint 통과. | PASS |
| 테스트 데이터 정리 | `TDK_POS_TEST`에서 테스트 계정 코드 접두사별 잔여 건수 POS Chrome/KDS Chrome/ADM Chrome/직원관리/token matrix 모두 0. 운영 DB는 접근하지 않았다. | PASS |

- 이번 회귀 검증에서는 애플리케이션 인증 소스와 DB 스키마를 수정하지 않았다. 임시 Chrome 하네스는 `%TEMP%`에서 실행 후 제거했다.
- Chrome의 재접속 동작은 API 통합검증으로 확인했으며 POS/KDS 실제 Chrome 스크립트는 로그인 후 로그아웃·재접속까지 수행하지 않았다. ADM 브라우저 전체 로그인과 직원관리 브라우저 UI도 미검증이다. KDS 주문 목록 조회 API는 200이지만 실제 주문/조리 상태 변경은 미검증이다.
- 복구 체크포인트: `.codex-backups/20261101-common-pin-regression-after.zip`.
### 최종 인증 통합 검증 — ADM Chrome 및 직원관리 UI — 2026-11-01

| 확인 항목 | 결과 | 상태 |
| --- | --- | --- |
| 응답 가정의 근본 원인 | same-origin Chrome POST에는 출처 검증이 통과하므로 `initial-master/status`가 HTTP 200과 `{resetPasswordRequired:false}`를 반환한다. Origin 없는 요청은 403이다. 기존 `check-adm-id-next-test.cjs`는 일반 same-origin 요청도 403이라고 예상해 실패했다. 테스트 스크립트를 실제 정책에 맞게 수정했으며 애플리케이션 코드는 변경하지 않았다. | PASS |
| ADM 실제 Chrome 인증 | 격리 OWNER로 ID→다음→마스터 비밀번호 화면 및 자동 포커스→ADM 토큰 해시 저장/HttpOnly 쿠키→기존 PIN 로그인→`/tdkadm` 메인 화면을 확인했다. | PASS |
| ADM 로그아웃·재접속 | 로그아웃 API HTTP 200, 이전 세션 비활성 확인. 같은 Chrome에서 ID를 다시 조회하고 PIN으로 로그인해 ADM 메인 화면에 재진입했다. | PASS |
| 직원 목록·수정 UI | Chrome에서 `/tdkadm/security/staff`에 접속해 격리 직원을 목록에서 확인하고 수정 화면을 열었다. | PASS |
| 인증정보 초기화 확인/취소 | 초기화 버튼과 확인 팝업을 확인했다. 취소 후 테스트 직원의 마스터 해시와 PIN 해시가 유지됨을 확인했다. | PASS |
| 초기화 실행·갱신 | 확인 팝업에서 실행 후 테스트 직원의 마스터/PIN 해시가 NULL, 네 프로그램 토큰 4개가 폐기됐고 수정 모달이 닫히며 목록이 갱신됐다. | PASS |
| 직원관리 인증 상태 표시 | 목록/수정 UI는 직원 ID, 프로그램 권한, 계정 상태와 초기화 기능을 표시한다. 현재 UI에는 마스터 비밀번호 등록 여부, 공통 PIN 등록 여부, legacy PIN 데이터 여부를 나타내는 별도 상태 문구/열이 없다. API 메타데이터와 DB 컬럼은 유지했다. | 미표시 확인 |
| 테스트 및 데이터 정리 | 자동 회귀 22/22 PASS, TypeScript PASS, ESLint PASS. `TDK_POS_TEST` 테스트 계정 접두사 잔여 건수 0. 운영 DB에는 접근하지 않았다. | PASS |

- 수정 파일은 테스트 스크립트 `scripts/check-adm-id-next-test.cjs`와 이 기록뿐이다. 인증 애플리케이션 코드, DB 스키마 및 기존 직원 인증정보는 변경하지 않았다.
- 동일 출처 상태 조회의 실제 응답은 HTTP 200 `{resetPasswordRequired:false}`이며 `GET /api/admin-center/trust/initialize`는 HTTP 200 `{available:false}`였다. 계정 설정 권한이 없으므로 마스터 비밀번호 입력 단계로 진행했다.
- 복구 체크포인트: `.codex-backups/20261101-adm-chrome-staff-ui-final.zip`.
- 최종 Chrome 재실행은 `actualAdmChromeLogin=PASS`, `admPinReconnect=PASS`, `staffListAndEdit=PASS`, `resetCancel=PASS`, `resetConfirmAndRefresh=PASS`를 반환했다. 실제 DOM 검사에서는 `credentialStatusColumn`과 `credentialStatusEditField`가 모두 `NOT DISPLAYED`였다. 재검증 후 임시 직원 계정 접두사 잔여 건수는 각각 0이었다.
## 구형 PIN 시스템 완전 제거 — 1단계 전체 참조 조사 — 2026-11-01

> 이 조사는 이전 POS PIN 조사 기록을 대체하는 최신 스냅샷이다. 이전 기록의 DB 수치는 당시 스냅샷으로 보존하며, 아래 수치는 이번 읽기 전용 접속 결과다.

| 단계 | 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 확인 방법 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 구형 PIN 전체 코드·DB 참조 조사 | 소스 정적 검색, `TDK_POS_TEST` 읽기 전용 조회, `PLANS.md` | 개발 DB 연결, 대상 DB 확인 | 구형 인증 메타데이터 및 스키마 정리 계획 | 컬럼·데이터·호출관계·삭제 선행조건 기록 | 실제 DB명 확인 후 SELECT, 전체 소스 참조 추적 | PASS |
| 2 | 구형 PIN 서버 코드·API 정리 | `auth.ts`, 소유자 초기화 스크립트, 직원관리/reset API, 테스트·진단 SQL | 1 PASS; 활성 구형 PIN 전용 직원의 공통 PIN 등록/인증 처리 방안 확정 | 초기 계정 생성·직원 인증정보 초기화·관리자 목록 메타데이터 | 런타임/운영 스크립트가 구형 해시를 만들거나 조회하지 않고 공통 PIN만 사용 | 관련 단위/API 테스트, 정적 검색 | IN_PROGRESS |
| 3 | 직원관리 구형 PIN 메타데이터 제거 | `staff-management-server.ts`, `staff-management.ts`, `/api/admin-center/staff`, POS 직원 목록 API/UI | 2단계 코드 정리 | ADM/POS 직원 목록의 PIN 상태 표시 및 권한 선택 | UI가 공통 PIN 상태만 표시하고 오래된 필드를 요구하지 않음 | 직원관리 API/단위 테스트, 공통 PIN 상태 확인 | IN_PROGRESS |
| 4 | 개발 DB의 구형 PIN 데이터 및 컬럼 정리 | 새 전진 마이그레이션, `TDK_POS_TEST` | 2~3 PASS; legacy-only 직원의 공통 PIN 재등록 완료; 명시적 변경 승인 | 직원 PIN 저장 컬럼, 구형 KDS 계정/세션 테이블 | 구형 데이터의 폐기/보존 근거와 복구점 확보 후 구조 정리 | 사전/사후 스키마·건수 비교, 공통 PIN 로그인 회귀 | TODO |
| 5 | POS·ADM·KDS 공통 PIN 회귀 | 인증 API·프로그램 경로 | 4 PASS | POS/ADM/KDS 로그인, PIN 등록·실패 제한 | 세 프로그램의 공유 PIN 인증과 프로그램별 토큰 독립성 유지 | API 통합 및 실제 브라우저 테스트 | TODO |
| 6 | 구형 PIN 최종 잔존 감사 | 전체 소스·DB·마이그레이션 | 2~5 PASS | 배포 준비 및 이력 | 런타임/현재 스키마에 구형 인증 참조가 없고 공통 PIN만 인증에 사용 | 정적 검색, 개발 DB 스키마 확인, 회귀 테스트 | TODO |

### 개발 DB 실측 결과 (모두 ID·해시 미출력)

- 연결 설정은 프로젝트 `.env.local`의 DB 이름 `TDK_POS_TEST`였고, 실제 `SELECT DATABASE()` 결과도 `TDK_POS_TEST`였다. 운영 DB `TDK_POS`는 접속하지 않았다. 조회는 `START TRANSACTION READ ONLY`에서 수행하고 ROLLBACK했다.
- `staff`는 총 4명: 활성·미퇴사 3명, 비활성·미퇴사 1명, 퇴사 0명.
- `staff.pin_hash` (구형 POS PIN): `VARCHAR(255) NULL DEFAULT NULL`; 비어 있지 않은 값 3건(활성 2, 비활성 1). 공통 PIN과 중복 1건, 구형 POS PIN만 있고 공통 PIN은 없는 계정 2건(활성 1, 비활성 1). 활성 구형 전용 1건은 삭제 전에 직원이 공통 PIN을 등록하도록 처리해야 한다.
- `staff.admin_pin_hash` (구형 ADM 관리자 PIN): `VARCHAR(255) NULL DEFAULT NULL`; 1건(활성 1), 해당 값은 공통 PIN도 보유한다. 구형 PIN만 보유한 활성 계정은 0건.
- `staff.kds_pin_hash` (구형 직원별 KDS PIN): `VARCHAR(255) NULL DEFAULT NULL`; 데이터 0건.
- `staff.employee_pin_hash` (현재 공통 6자리 PIN): `VARCHAR(255) NULL DEFAULT NULL`; 2건이며 모두 활성·미퇴사 계정이다. 반드시 유지한다.
- 별도 구형 KDS 계정 저장소 `kds_accounts.pin_hash`: `VARCHAR(255) NOT NULL`, 기본값 없음. 테이블 행 0건이며 연결된 `kds_sessions`도 0건이다. `kds_sessions.kds_account_id` → `kds_accounts.kds_account_id` FK (`fk_kds_sessions_account`)가 있다. `kds_accounts`에는 PK와 `login_id` 유니크 인덱스, 세션 테이블에는 PK·토큰 유니크·계정 인덱스가 있다.
- `staff`의 PIN 해시 컬럼에는 PIN 전용 인덱스나 제약조건이 없다. PIN 참조 뷰·트리거·저장 프로시저는 조회되지 않았다. PIN 컬럼을 이름으로 가진 별도 테이블은 없으며 위 `kds_accounts`가 유일한 별도 인증 테이블이다.
- `staff.kds_pin_change_required` (`TINYINT NOT NULL DEFAULT 1`)는 현재 공통 PIN 등록·직원관리 응답과 연결되어 있어 구형 KDS PIN 해시 컬럼과 동일 취급하지 않는다. `staff.cancel_requires_pin` (`TINYINT(1) NOT NULL DEFAULT 1`)은 POS 취소 재인증 정책 설정이며 PIN 해시가 아니다. 둘 다 이번 조사만으로 삭제 후보에 넣지 않는다.

### 코드·API·UI 참조 및 호출 관계

- 공통 인증 유지: `src/lib/auth.ts`의 `verifyEmployeePin`; POS `/api/auth/login`, ADM `/api/admin-center/login`, KDS `/api/kitchen/auth/login` 및 취소 재인증 API가 공통 `employee_pin_hash`를 검증한다. `src/app/api/program-trust/pin/route.ts`와 `src/lib/program-trust-routes.ts`의 지역 변수명이 `pinHash`여도 실제 조회·저장은 `staff.employeePinHash`다. `/api/staff/active`도 공통 해시 상태만 반환한다. 이 경로들은 삭제 범위가 아니다.
- 구형 PIN 전용 생성/검증 후보: `src/lib/auth.ts`의 `hashKdsPin`·`verifyKdsPin`은 전체 런타임 import/호출 검색에서 호출자가 없었다. `verifyStaffPin`, `verifyAdminStaffPin`, 구형 `verifyPin` 구현은 현재 소스에 없으며 테스트도 해당 export가 없음을 확인하는 형태다.
- 구형 생성 스크립트: `scripts/create-owner.mjs`가 `OWNER_PIN`을 해시해 `staff.pin_hash`에 삽입한다. `scripts/reset-staff-pins.mjs`가 고정 초기 PIN으로 `staff.pin_hash`를 갱신한다. 두 스크립트는 실행하지 않았다. 공통 PIN 체계 전환 후 계정 생성·복구에 잘못된 인증정보를 만들 수 있으므로 2단계에서 공통 등록 흐름으로 바꾸거나 폐기해야 한다.
- 구형 상태 API/UI: `src/app/api/admin/staff/route.ts` GET은 `employee_pin_hash`와 `pin_hash`를 함께 읽고 `hasPin = common || legacyPos`로 반환한다. 이 응답은 `src/app/pos/admin/staff/StaffManagementClient.tsx`의 직원 목록 PIN 상태 표시가 사용한다. 따라서 `pin_hash` 제거 전에 응답을 공통 PIN 기준으로 바꾸어야 한다. 같은 API의 POST와 `/api/admin/staff/[staffId]`, `/api/admin/staff/[staffId]/admin-credentials`는 410 종료 응답이며 구형 DB를 조회하지 않는다.
- ADM 직원관리 메타데이터: `src/lib/staff-management-server.ts`의 `staffColumns`가 `pinHash`, `kdsPinHash`, `adminPinHash`를 읽고 `toStaffSummary`가 `hasLegacyPosPin`, `hasKdsPin`, `hasLegacyAdminPin` boolean을 생성한다. `/api/admin-center/staff`가 이를 JSON으로 반환하고, `src/lib/staff-management.ts`가 타입을 선언한다. 전체 UI 참조 검색상 현재 직원관리 화면은 이 세 legacy boolean을 사용하지 않는다. 따라서 서버 선택/JSON/type은 제거 후보지만, 우선 UI/API 계약 테스트를 확인해야 한다.
- `src/app/api/admin-center/staff/[staffId]/route.ts`는 해당 공통 `staffColumns`로 행을 읽고 갱신 시 구형 해시 값은 수정하지 않는다. 주석은 구형 KDS credentials 보존을 명시한다.
- `src/app/api/admin-center/staff/[staffId]/security-password/route.ts`는 인증정보 초기화 트랜잭션에서 공통 PIN과 함께 `pinHash`, `adminPinHash`, `kdsPinHash`를 NULL 처리한다. 컬럼 제거 후 이 쓰기 필드를 제거해야 한다.
- 구형 KDS 계정/세션: `src/db/schema.ts`의 `kdsAccounts`, `kdsSessions` 정의와 `db-migrations/20261020_kds_tablet_login.sql`만 발견됐다. 런타임 import/쿼리 호출자는 검색되지 않았고 테스트 DB 행도 0건이다. 운영 서버/DB 전체에 대한 부재는 이번 조사로 증명하지 않았다.
- 관련 화면: `src/app/pos/admin/staff/StaffManagementClient.tsx`는 `/api/admin/staff`의 `hasPin`을 표시한다. POS 관리자 인증 화면 `src/app/pos/admin/AdminVerifyGate.tsx`는 `/api/staff/active`를 사용하므로 공통 PIN 상태 기반이며 구형 컬럼과 무관하다. ADM UI에서 legacy metadata boolean을 사용하는 코드는 발견하지 못했다.

### 전체 구형 참조 파일 목록

- ORM 및 런타임/API: `src/db/schema.ts`, `src/lib/auth.ts`, `src/lib/staff-management-server.ts`, `src/lib/staff-management.ts`, `src/app/api/admin/staff/route.ts`, `src/app/api/admin-center/staff/route.ts`, `src/app/api/admin-center/staff/[staffId]/route.ts`, `src/app/api/admin-center/staff/[staffId]/security-password/route.ts`.
- 구형 유지보수/테스트 도구: `scripts/create-owner.mjs`, `scripts/reset-staff-pins.mjs`, `scripts/test-takeout-sale-api.cjs` (OWNER 선정 조건이 `admin_pin_hash` 존재 여부), `scripts/integration-staff-credential-reset-test.cjs` (구형 3컬럼을 요구하고 초기화 검증), `src/lib/admin-access.test.mjs`, `src/lib/staff-update-route.test.mjs`. `src/lib/employee-pin-auth.test.mjs`는 이전 인증 함수 export가 없는 것을 확인하는 회귀 테스트다.
- 마이그레이션/SQL/문서: `db-migrations/20261018_admin_permission.sql`, `db-migrations/20261020_kds_tablet_login.sql`, `db-migrations/20261027_kds_employee_pin.sql`, `db-migrations/20261028_kds_https_devices_totp.sql`, `db-migrations/20261029_admin_managed_devices.sql`, `db-migrations/20261029_unified_employee_pin.sql`, `db-migrations/20261030_admin_owner_security.sql`, `sql/add_admin_login.sql`, `sql/check_staff_login_target.sql`, `deploy/ADMIN-STAFF-SECURITY-MIGRATION.md`.
- 마이그레이션 해석 주의: `20261029_unified_employee_pin.sql`은 `pin_hash` 존재 여부로 `pos_enabled`를 이행하고, `20261018_admin_permission.sql` 및 `20261030_admin_owner_security.sql`은 `admin_pin_hash`를 기존 권한 backfill 판단에 참조한다. 이미 적용한 과거 migration 파일은 이력/신규 설치 순서 보존을 위해 삭제·수정하지 말고, 추후 필요하면 검토한 전진 migration을 추가한다. `staff_common_pin_hos_test.sql` 및 `staff_common_pin_hos_production.sql`의 `employee_pin_hash`는 공통 PIN 컬럼이므로 유지 대상이다.
- `sql/check_staff_login_target.sql`은 구형 해시 값 자체 대신 해시 지문을 계산하는 진단 쿼리다. PIN 관련 감사 목적 외 사용 여부를 확인한 뒤 후속 단계에서 제거/정리한다.

### 삭제/유지 분류

- A — 구형 코드 정리 후보: 미사용 `hashKdsPin`/`verifyKdsPin`; `create-owner.mjs`·`reset-staff-pins.mjs`의 구형 PIN 생성/쓰기 경로; `/api/admin/staff`의 legacy PIN fallback; staff reset에서 구형 컬럼을 NULL 처리하는 부분; 구형 OWNER 선택 조건과 해당 통합 테스트 fixture. 제거 전 공통 직원 생성·PIN 재등록의 기존 절차로 대체되는지 확인한다.
- B — 구형 메타데이터 후보: `hasLegacyPosPin`, `hasKdsPin`, `hasLegacyAdminPin`의 선택·계산·타입·JSON. ADM UI에서 소비되지 않지만 API 계약에서 제거하는 단계가 필요하다. POS 직원 목록 `hasPin`은 common-only로 전환하고 화면 상태가 일치하는지 확인한다.
- C — DB 정리 후보: `staff.pin_hash`, `staff.admin_pin_hash`, `staff.kds_pin_hash`, 데이터 0건인 `kds_accounts`·`kds_sessions` 및 FK/인덱스. 단, 활성 직원 1명은 구형 POS PIN만 있고 공통 PIN은 없다. 해당 직원이 공통 PIN을 직접 등록/검증하기 전에는 `pin_hash`를 제거하면 정상 로그인 준비가 보장되지 않는다. DB 컬럼/테이블 삭제와 데이터 삭제는 별도 승인 및 복구 계획이 필요하다.
- D — 반드시 유지: `staff.employee_pin_hash`, `verifyEmployeePin`, 공통 PIN 로그인/등록/변경 API, 실패 제한, 인증정보 초기화의 공통 PIN 처리, POS·ADM·KDS·향후 HOS 공유 구조. 또한 `cancel_requires_pin`은 POS 업무 정책값이므로 삭제하지 않는다. `kds_pin_change_required`는 공통 PIN 등록 상태 흐름에서 사용되므로 별도 의존성 분석 전 보존한다.

### 다음 단계 진입 기준

2단계에서는 런타임 호출 관계를 다시 확인한 뒤 미사용 KDS 전용 해시 함수와 구형 쓰기 스크립트를 공통 PIN 정책으로 정리하고, `/api/admin/staff`의 `hasPin` legacy fallback 및 staff reset의 legacy 컬럼 참조를 제거한다. 활성 legacy-only 직원은 인증정보를 변경하지 않고 공통 PIN 등록 완료 여부만 확인한다. 3단계에서 ADM 메타데이터 boolean과 타입/API 응답을 정리한다. 4단계의 DB 변경은 TDK_POS_TEST만 대상으로 별도 사용자 승인 후 실행하며, 마이그레이션 이력은 보존한다. 운영 DB `TDK_POS`와 운영 배포는 이 작업에서 다루지 않는다.

- 검증 범위: 정적 참조 및 DB 읽기 전용 조사 완료. 코드 수정 없음, DB 수정 없음, PIN 원문·해시 원문·직원 ID 미출력. 사용자가 이번 단계에서 요청한 것은 조사이므로 애플리케이션 테스트/브라우저 테스트는 실행하지 않았다.
- 복구 체크포인트: `checkpoints/20261101-legacy-pin-stage1.zip` (본 조사 계획과 확인한 코드/SQL의 스냅샷; 비밀 환경파일은 포함하지 않음).
## 구형 PIN 완전 제거 — 2단계 서버 코드 및 생성 기능 — 2026-11-01

| 단계 | 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 테스트/검증 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 구형 KDS PIN helper 및 PIN 생성 경로 정리 | `src/lib/auth.ts`, 구형 소유자/PIN 초기화 스크립트, takeout API test fixture | 1단계 조사 PASS | 공통 PIN 인증을 유지하며 구형 PIN 신규 저장 방지 | 구형 KDS PIN 함수와 구형 PIN 쓰기 스크립트가 제거되고 테스트 fixture는 공통 PIN 기준 | 공통 PIN/KDS/직원 수정 테스트 19건, TypeScript, 변경 파일 ESLint, 정적 참조 검색 | IN_PROGRESS — 구현 및 위 검증 PASS; DB 변경 금지에 따라 실제 DB 쓰기가 필요한 통합 시나리오는 미실행 |

### 조사 및 변경

- 변경 전 `hashKdsPin`, `verifyKdsPin`, `isValidKdsPin`의 런타임 호출자가 없음을 재검색으로 확인했다. 이 함수들을 `src/lib/auth.ts`에서 제거했다. 공통 `hashEmployeePin`/`verifyEmployeePin`, 내부 scrypt 검증, 프로그램 마스터 비밀번호, KDS 비밀번호 함수는 보존했다.
- `scripts/create-owner.mjs`와 그 입력 래퍼 `scripts/create-owner.ps1`는 `OWNER_PIN`으로 scrypt PIN을 만들어 `staff.pin_hash`에 기록하는 구형 POS OWNER 생성 경로였고, 저장소 참조는 래퍼→스크립트뿐이었다. 두 파일을 제거했다. 초기 OWNER 구성은 기존 ADM 최초 OWNER 설정 절차를 사용한다.
- `scripts/reset-staff-pins.mjs`는 고정된 초기 PIN을 구형 `staff.pin_hash`에 쓰는 스크립트였다. 실행 참조가 없음을 확인하고 제거했다. 실행하지 않았다.
- `scripts/test-takeout-sale-api.cjs`의 OWNER 테스트 대상 선택 기준을 구형 `admin_pin_hash`에서 공통 `employee_pin_hash`로 변경했다. 이 테스트 스크립트는 이번에 실행하지 않았다(개발 DB 행을 변경할 수 있는 통합 경로).
- `src/app/api/admin-center/staff/[staffId]/security-password/route.ts`의 공통 PIN·마스터 비밀번호 초기화, 토큰 폐기, 세션 무효화와 함께 구형 hash 컬럼을 NULL 처리하는 부분은 DB 컬럼 제거 전 임시 정리 동작으로 유지했다. 인증 fallback은 아니다.
- `/api/admin/staff`의 legacy 상태 fallback과 ADM 직원관리 API의 legacy 메타데이터는 이번 작업 범위대로 변경하지 않았다. DB 컬럼·데이터·스키마도 변경하지 않았다.

### 검증 결과

- 개발 DB 읽기 전용 확인: 실제 DB `TDK_POS_TEST`. 활성·미퇴사 계정의 구형 POS PIN만 존재하고 공통 PIN은 없는 상태가 1건 유지됨을 집계로 확인했다. 직원 ID나 해시 값은 조회·출력하지 않았다. DB 쓰기는 하지 않았다.
- 공통 PIN, PIN 정책, 프로그램 인증 흐름, KDS 로그인 API, 직원 수정 경로의 관련 테스트: 19/19 PASS (`node --experimental-strip-types --test ...`). 기본 Node 실행은 TypeScript import 미지원으로 PIN 정책 테스트가 로더 단계에서 실패했으며, TypeScript strip 옵션으로 재실행해 전체 통과했다.
- 변경 대상 ESLint: PASS (`eslint src/lib/auth.ts scripts/test-takeout-sale-api.cjs`).
- TypeScript 검사: PASS (`tsc --noEmit`).
- 정적 검색: 구형 KDS PIN 생성/검증 함수, `OWNER_PIN`, `RESET_PIN`, 삭제한 스크립트의 런타임 참조 없음. 현재 구형 hash를 새로 저장하는 런타임 코드는 없음. 구형 컬럼 조회/메타데이터와 reset 시 NULL 처리 및 과거 migration/test 데이터 fixture는 3단계·4단계 전까지 남아 있다.
- 미검증: 실제 POS·ADM·KDS 브라우저 로그인, POS 관리자 재인증 API와 DB 기반 인증정보 초기화 통합 시나리오. 이 작업은 인증정보 변경이나 DB 쓰기를 금지하므로 수행하지 않았다.
- 복구 지점: `checkpoints/20261101-legacy-pin-stage2.zip`; 직전 상태는 `checkpoints/20261101-legacy-pin-stage1.zip`에 보존했다.

## 구형 PIN 완전 제거 — 3단계 직원관리 API 및 메타데이터 — 2026-11-01

| 단계 | 목표 | 수정 대상 | 선행 조건 | 예상 영향 범위 | 완료 기준 | 검증 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 직원관리 API·ORM·타입에서 구형 PIN 참조 제거 | staff 목록 API, staff summary helper/type, credential reset API, ORM schema 및 관련 테스트 | 2단계 코드 정리 | 직원 목록의 PIN 상태와 credential reset | 애플리케이션 코드/DB 쿼리가 세 legacy 컬럼을 참조하지 않고 공통 PIN·권한·세션 처리를 보존 | API mock, 직원관리 회귀, TypeScript, ESLint, 전체 참조 분류 | IN_PROGRESS — 코드/단위 검증 PASS; 실 DB 통합 및 프로그램 로그인 회귀 미수행 |

### 수정 내용

- POS `/api/admin/staff`의 SELECT에서 legacy POS hash를 제거하고 `hasPin`을 `employee_pin_hash`만으로 계산한다. JSON의 기존 `hasPin` 형태는 유지해 기존 화면 계약을 보존했다.
- ADM 직원관리 `staffColumns`, `StaffRow`, `toStaffSummary`, `StaffSummary`에서 구형 POS·ADM·KDS PIN 상태 선택·계산·타입을 제거했다. `hasEmployeePin`과 직원 상태·프로그램 권한·보안 설정 메타데이터는 유지했다. UI는 앞서 확인한 대로 legacy boolean을 소비하지 않아 컴포넌트 레이아웃 변경은 없다.
- `src/db/schema.ts`의 staff legacy hash 매핑과 미사용 `kdsAccounts`·`kdsSessions` ORM 모델을 제거했다. 이 작업은 ORM 소스 정의만 바꿨으며 실제 DB 테이블/컬럼은 변경하지 않았다.
- 직원 인증정보 초기화 API에서 legacy hash 3개에 대한 NULL 대입을 제거했다. 마스터 비밀번호·공통 PIN 초기화, PIN setup state, 모든 프로그램의 신뢰 토큰 폐기, 활성 세션 로그아웃, 감사 로그는 유지했다.
- POS 직원관리의 테스트 fixture와 credential-reset 테스트에서 구형 컬럼을 제거했다. `sql/check_staff_login_target.sql`은 legacy PIN 지문/상태 대신 공통 PIN 등록 여부를 읽도록 변경했다.
- `employee_pin_hash`, `verifyEmployeePin`, 공통 PIN 로그인·등록 흐름 및 마스터 비밀번호 검증은 변경하지 않았다. 직원관리 화면과 로그인 UI도 변경하지 않았다.

### 전체 참조 감사

- A — 런타임/애플리케이션 제거 완료: `src/` 및 `scripts/`에서 `staff.pin_hash`, `staff.admin_pin_hash`, `staff.kds_pin_hash`의 SQL/ORM 접근과 legacy metadata 매핑은 검색되지 않는다. `/api/admin/staff`에는 common-only `employee_pin_hash` 읽기만 남았다. legacy KDS 계정 ORM 모델 참조도 제거했다.
- B — 과거 migration으로 유지: `db-migrations/20261018_admin_permission.sql`, `20261020_kds_tablet_login.sql`, `20261027_kds_employee_pin.sql`, `20261028_kds_https_devices_totp.sql`, `20261029_admin_managed_devices.sql`, `20261029_unified_employee_pin.sql`, `20261030_admin_owner_security.sql`, `sql/add_admin_login.sql`. 이력과 신규 환경의 마이그레이션 순서를 보존하기 위해 수정·삭제하지 않았다.
- C — 문서/체크포인트로 유지: `deploy/ADMIN-STAFF-SECURITY-MIGRATION.md`의 기존 배포 시점 설명, `PLANS.md`의 감사 기록, 앞선 체크포인트는 당시 정책과 상태의 이력이다. 현재 애플리케이션 동작에는 사용되지 않는다.
- D — 테스트 assertion만 존재: `src/app/api/admin/staff/route.test.mjs`와 `src/lib/staff-update-route.test.mjs`는 구형 응답 필드가 다시 나타나지 않음을 검증하기 위해 필드 이름을 문자열로 언급한다. 이는 컬럼 조회/저장/매핑이 아니다. `sql/check_staff_login_target.sql`의 legacy 컬럼 참조는 common-only로 정리했다.
- 프로젝트 전체의 구형 컬럼 검색 결과는 위 historical migration·롤아웃 문서와 부재를 검사하는 테스트 assertion에 한정된다. historical migration 외 실행 가능한 SQL에 대상 legacy 컬럼 쿼리는 남지 않았다.

### 보호 및 검증 결과

- DB에는 연결하지 않았다. DB 컬럼·기존 데이터·활성 legacy-only 직원·토큰·세션은 읽거나 변경하지 않았다. 소스 변경만 수행했다.
- POS 직원 목록 API common-only 응답 테스트, credential-reset mock API 테스트(공통 자격 초기화·토큰 폐기·세션 무효화·감사 기록), 직원 권한 수정 및 PIN 정책/인증 테스트를 포함해 26/26 통과.
- TypeScript `tsc --noEmit`: PASS. 변경 파일 ESLint: PASS. DB 통합 테스트 스크립트는 `node --check` 문법 검증 PASS.
- 미검증: 실제 DB에 대한 직원 목록/상세/수정/초기화 API 실행, 실제 credential reset으로 인한 token/session 무효화, POS·ADM·KDS 로그인 회귀 및 브라우저 확인. 이 단계에서 DB 쓰기는 금지되어 통합 스크립트(테스트 직원 생성·변경·정리)와 실제 인증 경로를 실행하지 않았다. 해당 항목은 PASS가 아니다.
- 복구 체크포인트: `checkpoints/20261101-legacy-pin-stage3.zip`. 단계 2 이후 상태는 `checkpoints/20261101-legacy-pin-stage2.zip`에 보존했다.
## 4단계 실행 결과 — 공통 PIN 전환 및 DB 삭제 사전 검증 — 2026-11-01

### DB 확인 (읽기 전용)

- `.env.local`의 개발 연결 설정과 실제 `SELECT DATABASE()` 결과가 모두 `TDK_POS_TEST`임을 확인했다. `TDK_POS`에는 연결하지 않았다.
- 직원 테이블에는 공통 PIN `employee_pin_hash`, 마스터 비밀번호 `security_password_hash`, 구형 `pin_hash` / `admin_pin_hash` / `kds_pin_hash`가 존재했다. 이번 단계에서 스키마와 직원 인증 데이터는 수정하지 않았다.
- 전체 직원 4명: 공통 PIN 등록 2명, 미등록 2명. 구형 PIN 데이터 보유 3명, 구형 PIN 데이터 없음 1명.
- 활성·미퇴사 직원 3명: 공통 PIN 등록 2명, 미등록 1명. 구형 PIN만 보유한 직원 1명, 공통 PIN과 구형 POS PIN 모두 보유한 직원 1명.
- 구형 PIN만 보유한 활성 직원은 활성, 미퇴사, POS 접근 ON, 공통 PIN 미등록, 구형 POS PIN 데이터 존재 상태였다. 해당 직원의 마스터 비밀번호 해시는 NULL이었다. 즉, 현재 DB에는 보존되어 사용할 기존 마스터 비밀번호가 없어 기존 자격증명 그대로 PIN 전환을 시작할 수 없다. 직원 ID와 인증값은 조회·기록하지 않았다.

### 로그인 흐름 및 격리 통합 테스트

- 코드 확인: `ProgramTrustGate`는 토큰 등록 후 PIN 등록 상태를 확인하고, 공통 PIN이 없으면 `SETUP_PIN` 화면으로 전환한다. `/api/program-trust/pin`은 활성/미퇴사/프로그램 권한과 공통 마스터 비밀번호 또는 최근 토큰 등록 상태를 확인하고 `employee_pin_hash`만 저장한다. 구형 PIN 인증 fallback은 없다. 성공 시 프로그램별 세션을 만들며, 재접속 PIN 로그인은 해당 프로그램 토큰을 요구한다.
- 격리 직원으로 POS 실제 개발 서버 API 흐름을 실행했다. 잘못된 마스터 비밀번호 `401`, POS 토큰 등록 `200`, 안전 쿠키 속성(HttpOnly/Secure/SameSite=Strict), 미등록 PIN 상태, 최초 공통 PIN 등록 및 세션 생성 `200`, 잘못된 PIN `401`, 정상 PIN 로그인 `200`, POS 화면 `200`, 로그아웃, 토큰 유지 확인, 토큰 없는 PIN 로그인 차단 `403`, 토큰을 이용한 재접속 `200`, 토큰 폐기 후 접근 차단까지 스크립트 검증이 통과했다.
- 테스트 직원과 테스트 세션/토큰/감사 레코드 정리는 완료됐다. 사후 읽기 전용 집계에서 직원 수는 4명으로 돌아왔고 `INTG-` 테스트 직원은 0명이었다. 실제 직원, 운영 DB, 기존 직원 토큰/세션은 변경하지 않았다.
- 로그인 실패/상태조회 제한은 IP 범위 카운터를 사용하므로 테스트 중 로컬 개발 IP의 임시 제한 카운터가 갱신될 수 있다. 이 카운터는 직원별 데이터가 아니며 인증 정책에 따라 15분 후 만료된다. 다른 사용자의 카운터를 보존하기 위해 강제로 지우지 않았다.
- 실제 Chrome UI 확인은 하지 않았다. 검증은 실행 중 개발 서버의 실제 HTTP/API 통합 테스트다.

### DB 컬럼 삭제 사전 조건

- 활성 직원 전원이 공통 PIN 보유: **FAIL** (3명 중 1명 미등록)
- 활성 공통 PIN 미등록 직원 0명: **FAIL** (1명 남음)
- POS/ADM/KDS 공통 PIN 흐름: **PASS (소스 경로 확인)**; 이번 실제 통합 테스트는 POS만 수행했다. ADM/KDS 브라우저 검증은 하지 않았다.
- 구형 PIN 인증 fallback 제거: **PASS (런타임 경로 검색)**
- 애플리케이션 런타임의 구형 PIN 컬럼 참조 제거: **PASS**; 현재 참조는 보존된 과거 SQL 마이그레이션 이력에만 남아 있다.
- 직원관리 API/프런트엔드 legacy PIN 메타데이터 제거: **PASS (소스 확인)**
- 과거 마이그레이션 이력 보존: **PASS**

**종합 판정: DB 삭제 준비 미충족.** 활성 직원 1명이 공통 PIN을 등록하지 않았고 마스터 비밀번호 해시도 NULL이다. 이 직원은 기존 구형 PIN으로 로그인할 수 없으며, 소유자 승인하에 유효한 마스터 비밀번호를 먼저 등록한 다음 POS에서 본인이 새 공통 6자리 PIN을 직접 등록해야 한다. Codex는 해당 직원의 인증정보를 설정하거나 변경하지 않았다. PIN 완료 후 읽기 전용 집계로 활성 공통 PIN 미등록이 0인지 다시 확인하고 별도 5단계에서 삭제 여부를 판단해야 한다.

### 상태

- 4단계: **IN_PROGRESS** — 격리 POS API 흐름 PASS, 실제 직원의 전환은 미완료이며 직원 직접 등록 대기.
- DB 컬럼 삭제: 수행하지 않음.
- 잔여 위험: 활성 직원의 마스터 비밀번호가 NULL이므로 먼저 안전한 최고관리자 승인 등록 절차가 필요하다. 실제 Chrome 및 ADM/KDS 실통합 검증은 미실시.
- 체크포인트: `checkpoints/20261101-legacy-pin-stage4.zip`

### 4단계 후속 결과 — 구형 PIN 전용 직원 전환 절차 — 2026-11-01

#### 초기화 API 및 재인증

- `POST /api/admin-center/staff/{staffId}/security-password`는 same-origin 확인, `confirmed: true`, `requireOwnerSecurityAccess()`, 현재 ADM 직원 세션 검증을 요구한다. 대상은 활성·미퇴사 직원만 허용하며 본인 초기화는 거부한다.
- API는 DB 트랜잭션에서 `security_password_hash=NULL`, `employee_pin_hash=NULL`, `security_password_change_required=1`을 기록하고, 해당 직원의 모든 프로그램(POS/ADM/KDS/HOS) 미폐기 토큰을 폐기, ACTIVE 세션을 LOGGED_OUT 처리한 뒤 `STAFF_CREDENTIALS_RESET` 감사 로그를 기록한다. 구형 PIN 컬럼은 읽거나 갱신하지 않는다.
- `POST /api/admin-center/security/owner-password`의 `action=verify`는 현재 로그인 OWNER의 마스터 비밀번호를 `verifyMasterPassword`로 확인하고 성공 시 세션의 `ownerReauthenticatedAt`을 기록한다. 잘못된 비밀번호는 401, 성공은 200이다. 초기화 권한은 이 단기 재인증 상태를 요구한다.
- 격리 OWNER로 잘못된 재인증 401, 올바른 재인증 200, 비 OWNER 초기화 403, OWNER 초기화 200을 확인했다. 초기화 후 토큰 4개 폐기, ACTIVE 세션 0개, 마스터 재등록 대기 플래그 및 감사 기록을 검증했다.

#### 구형 PIN 전용 격리 직원 end-to-end

- `TDK_POS_TEST`에만 활성·POS 허용 직원(마스터 해시 NULL, 공통 PIN NULL, 구형 POS PIN 데이터 존재)을 임시 구성했다.
- 유효한 POS 토큰을 동반해 구형 PIN으로 로그인했으나 HTTP 403 `EMPLOYEE_PIN_NOT_CONFIGURED`로 거부됐다. 구형 PIN fallback은 작동하지 않았다.
- OWNER 초기화 후 기존 POS/ADM/KDS/HOS 토큰 4개 모두 폐기, 기존 세션 0개, 초기 마스터 등록 허용 상태를 확인했다. 구형 POS PIN 값은 초기화 전후 동일하게 보존됐다.
- POS 전용 초기 등록 API로 새 마스터 비밀번호 등록 200, POS 전용 신뢰토큰 발급 200, 공통 PIN 최초 등록 및 세션 생성 200, PIN 로그인 200, POS 화면 200, 로그아웃 200, 토큰을 이용한 PIN 재접속 200을 확인했다. 토큰 쿠키의 HttpOnly/Secure/SameSite 속성도 검증했다. 토큰 없이 PIN만 보낸 요청은 403이었다.
- 별도 기존 인증정보 초기화 통합 테스트에서도 ADM 초기화 후 마스터 재등록, 이전 마스터 비밀번호 거부(401), 새 마스터 인증, 공통 PIN 등록을 확인했다. 테스트 계정과 토큰·세션·감사 레코드는 모두 정리됐다.
- 사후 읽기 전용 확인: 직원 4명, 활성·미퇴사 3명, 활성 공통 PIN 미등록 1명으로 기존 집계와 동일하며, 테스트 직원은 0명이다. 실직원 및 운영 DB는 변경하지 않았다.

#### 실제 직원 적용 절차와 판정

1. OWNER가 ADM에서 **보안 → 직원관리 → 해당 직원 수정 → 마스터 비밀번호 · PIN 초기화**를 선택한다.
2. OWNER 본인의 마스터 비밀번호로 보안 재인증을 완료하고 초기화를 승인한다. 이 작업은 직원의 모든 프로그램 토큰과 세션을 무효화한다.
3. 직원은 POS 로그인 화면에서 ID를 입력하고 **다음**을 누른다. 서버가 초기화 대기 상태를 확인하면 마스터 비밀번호 등록 화면을 표시한다.
4. 직원이 새 마스터 비밀번호를 직접 등록하고, 돌아온 인증 화면에서 새 비밀번호로 인증한다.
5. POS 전용 토큰 발급 후 공통 PIN 등록 화면에서 직원이 새 6자리 PIN을 직접 등록한다. 이후 같은 브라우저에서 ID와 새 PIN으로 재접속한다.

- 실제 직원에게 초기화 버튼을 누르거나 인증정보를 변경하지 않았다. 현재 해당 직원의 마스터 해시는 NULL이며 구형 PIN은 더 이상 로그인에 사용할 수 없다. 따라서 위 절차는 OWNER가 실제 초기화를 승인한 뒤 직원이 직접 진행해야 한다.
- 실제 Chrome UI로 이 절차를 열어 확인하지는 않았다. API 통합과 서버 코드에서의 화면 전환 조건을 확인했다.
- DB 컬럼 삭제 사전 조건은 계속 **미충족**이다. 활성 직원 1명이 공통 PIN 미등록이므로 활성 미등록 수가 0이 된 뒤 별도 5단계에서 다시 판단한다.
- 4단계 상태: **IN_PROGRESS** — 격리 end-to-end PASS, 실제 직원의 직접 등록 및 Chrome 확인 대기.
- 체크포인트: `checkpoints/20261101-legacy-pin-stage4-followup.zip`

## 테스트 직원 삭제 사전 확인 — 2026-11-01

### DB 및 보호 계정 확인

- `.env.local` 접속 설정을 사용했고 각 연결의 `SELECT DATABASE()`를 확인했다. 첫 연결은 `TDK_POS_TEST`, 둘째는 `TDK_POS`였다. 두 DB 모두 읽기 전용 조회만 수행했다.
- 두 DB 모두 직원 행 4개다. `sondows`, `jindows`, 공용 직원(`staff_code=000`)을 확인했다. 보호 계정은 삭제·비활성·권한 변경·인증정보 초기화하지 않았다.
- 개발 DB에서 `sondows`는 활성 OWNER 및 OWNER 멤버십, ADM/POS/KDS 권한, 마스터 해시와 공통 PIN 해시가 설정되어 있다. `jindows`는 활성·권한과 마스터/공통 PIN 해시가 설정되어 있다.
- 운영 DB에서 두 보호 계정은 활성이고 POS/ADM/KDS/HOS 권한이 켜져 있으며 공통 PIN 해시가 설정되어 있다. 두 계정의 `security_password_hash`는 현재 NULL이다. 인증 해시 원문은 읽거나 출력하지 않았고 이 상태를 변경하지 않았다. `jindows`는 `OWNER` 직원 역할이지만 OWNER 별도 멤버십 행은 없으며 그 상태도 그대로 보존했다.

### 삭제 대상 대조 및 참조 검사

- 각 DB에서 표시명 `연습용`, `staff_code=003`인 비활성 직원 1개를 확인했다. 두 DB의 행은 생성일 및 속성이 일치하여 같은 테스트 직원의 개발/운영 사본으로 보인다. 따라서 확인된 테스트 직원은 DB당 1명(동일 계정 사본)뿐이며, 요청된 두 직원 계정과 일치하지 않는다.
- 해당 행은 로그인 ID가 없고 비활성, OWNER 역할 문자열은 있으나 `admin_security_owners` 멤버십은 없다. 생성 시점은 두 DB 모두 2026-09-30이다. 각 DB 감사 로그에는 해당 직원 관련 CREATE 1건과 추가 UPDATE 기록이 남아 있다. 코드 검색에서 이 영구 행을 생성한 테스트 스크립트는 찾지 못했다.
- `staff_code=000`의 `매장 공용` 행은 시스템 공용 계정이며 삭제 대상이 아니다.
- 두 DB에서 직원 테이블을 참조하는 외래키와 정수형 직원 ID 컬럼 참조를 집계했다. `연습용` 행을 가리키는 외래키 및 그 외 직원 ID 컬럼 참조는 0건이었다. 감사 로그는 존재하며 중요 감사 자료로 보존해야 한다.

### 작업 판정

- 삭제 대상은 요청된 “정확히 2명”으로 확인되지 않았다. `연습용` 행을 두 개의 서로 다른 직원으로 간주할 근거도 없다.
- 사용자 지시에 따라 **삭제를 중단**했다. DB 행, 토큰, 세션, 실패 카운터, 인증 설정, 주문/매출 자료를 변경하지 않았다.
- 대상 수가 확인되지 않아 삭제 전 백업을 만들거나 트랜잭션을 시작하지 않았다. 이번 검사는 사전 조사만 수행했다.
- 다음 진행에는 실제 삭제하려는 두 직원의 식별 기준(예: 표시명 또는 직원 코드)이 필요하다. 현재 유일하게 확인된 `연습용` 계정만 삭제하는 것은 본 요청의 2명 조건을 충족하지 않아 실행하지 않았다.
- 상태: **BLOCKED — 삭제 대상 불일치**. 복구 체크포인트 `checkpoints/20261101-test-staff-cleanup-preflight.zip`에는 조사 결과만 포함하며 인증 해시는 포함하지 않는다.

## 테스트 직원 계정 삭제 — 개발/운영 DB 정리 — 2026-11-01

### 대상 및 보호 계정

- `.env.local` 설정으로 접속하고 각 세션에서 `SELECT DATABASE()`를 확인했다. 개발 연결은 `TDK_POS_TEST`, 운영 연결은 `TDK_POS`였다.
- 두 DB에서 보호 대상 `sondows`, `jindows`와 공용 시스템 직원(`staff_code=000`), 비활성 연습용 직원(`staff_code=003`, 표시명 `연습용`)을 구분했다. 연습용 직원은 각 DB에 한 행씩 있어 개발/운영 사본 총 2행을 삭제했다.
- `sondows`, `jindows`의 전체 직원 행 및 관련 OWNER 멤버십·토큰·세션 지문은 각 DB 삭제 트랜잭션 전후 동일했다. 개발 DB에서는 두 계정 모두 마스터/공통 PIN 해시가 설정되어 있고, 운영 DB의 두 계정 마스터 해시는 삭제 전부터 NULL이며 공통 PIN은 설정되어 있었다. NULL 상태도 변경하지 않았다.

### 백업 및 트랜잭션

- 삭제 전 백업을 DB별로 생성하고 DB 이름, 대상 행, 보존 감사 로그 13건의 읽기 범위를 검증했다.
- 백업 위치: `checkpoints/private-staff-cleanup/20261101-TDK_POS_TEST-staff003.json`, `checkpoints/private-staff-cleanup/20261101-TDK_POS-staff003.json`.
- 백업에는 비밀번호/PIN 원문은 없고 해시와 인증 관련 레코드가 들어 있다. DPAPI 암호화는 실행 세션에 Windows 사용자 프로필이 로드되지 않아 사용할 수 없었다. 대신 파일과 폴더 NTFS ACL을 제한해 현재 Windows 사용자, 로컬 사용자 및 SYSTEM만 접근 가능하다. 경로는 `.gitignore`에 추가했다. 백업은 일반 공유/커밋하지 않는다.
- 두 테이블 모두 InnoDB였고 DB별 별도 트랜잭션에서 대상 한 행씩 삭제 후 검증을 통과해 COMMIT했다. 대상과 연결된 토큰, 세션, KDS/공통 인증 실패 카운터는 각각 0건이라 삭제된 인증 종속 행은 없었다.
- 대상과 연결된 감사 로그 13건은 두 DB 모두 그대로 보존했다. 주문/결제/정산/재고/세션 업무 테이블의 행 수는 트랜잭션 전후 같았다.

### 삭제 후 검증

| DB | 삭제 직원 행 | 직원 수 | 보호 계정 | 연습용 계정 | 감사 로그 보존 | 업무 데이터 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `TDK_POS_TEST` | 1 | 4 → 3 | 2명 유지, 지문 일치 | 0건 | 13건 | 건수 동일 |
| `TDK_POS` | 1 | 4 → 3 | 2명 유지, 지문 일치 | 0건 | 13건 | 건수 동일 |

- 미폐기 토큰 0, 세션 0, 인증 실패 카운터 0, 남은 대상 직원 0을 사후 읽기 전용으로 확인했다.
- `sondows`, `jindows` 모두 활성 상태와 권한을 유지했다. 운영 DB 마스터 해시가 NULL인 기존 상태도 유지했다.
- POS 직원 목록 및 직원 수정 관련 단위 테스트 7/7 PASS. 실제 인증 세션을 사용한 직원관리 API 및 Chrome 화면 확인은 수행하지 않았다.

### 보존한 시스템 행

- `staff_code=000`은 사용자 로그인 ID가 없는 POS 공용 시스템 직원이다. 소스에서 cash-check, opening-fund, business-session, rice-stock, takeout API가 이 계정을 직접 조회한다. 개발 DB에는 주문 229건 및 결제 273건 등, 운영 DB에는 주문 1,309건 및 결제 508건 등 다수 업무 레코드가 이 직원 ID를 FK로 참조했다. 요청의 업무 데이터 보존 조건에 따라 이 시스템 행은 삭제하지 않았다.

### 완료 상태

- 두 DB에서 확인된 유일한 연습용 직원 사본 2행 삭제: **PASS**.
- 보호 계정 및 업무 데이터 보존: **PASS (DB 지문/건수 확인)**.
- 시스템 공용 직원 `000`: **유지** — 업무 기능과 기존 거래 참조가 있어 삭제하지 않음.
- 스키마 변경 없음. 체크포인트: `checkpoints/20261101-test-staff-cleanup-final.zip`.

### 공용 직원 `000` 삭제 요청 재검토 — 2026-11-01

- 사용자가 로그인 ID 인증 통일 후 공용 직원 삭제를 요청하여 두 DB의 FK 삭제 규칙과 현재 런타임 참조를 다시 읽기 전용으로 확인했다. 어떠한 DB 변경도 수행하지 않았다.
- `TDK_POS_TEST`와 `TDK_POS` 모두 공용 직원의 업무/감사 외래키가 `RESTRICT`다. 개발 DB에는 주문 생성/승인 229건, 결제 273건, 재고 거래 176건, 세션 개설/종료 218/242건 등이 연결되어 있다. 운영 DB에는 주문 1,309건, 결제 508건, 재고 거래 671건, 세션 개설/종료 538/532건 등이 연결되어 있다. 감사 로그도 staff FK로 연결된다.
- 현재 코드도 POS cash-check, opening-fund, business-session, rice-stock, takeout, checkout, 주문 취소/할인 등에서 `staff_code=000`을 공용 업무 주체로 조회한다. 따라서 ID 기반 로그인으로 통일된 것만으로 업무 공용 직원 레코드의 의존성이 제거되지는 않았다.
- 이 행을 삭제하면 DB FK가 거부한다. FK를 제거하거나 주문/결제/업무 이력을 다른 직원으로 재할당하면 업무 기록의 보존/정확성을 훼손한다. 따라서 삭제하지 않았다. 해당 레코드는 `admin_login_id`가 NULL이고 인증 코드가 `staff_code=000`을 차단하므로 로그인 사용자 계정으로는 사용할 수 없다.
- 재검토 상태: **BLOCKED — 업무 데이터의 RESTRICT FK 및 런타임 의존성**. 공용 직원 레코드를 없애려면 별도 단계에서 공용 모드 업무 귀속을 대체하고 모든 이력 참조를 보존하는 데이터/코드 마이그레이션 계획이 먼저 필요하다.

### 공용 직원 `000`을 `sondows`로 귀속 변경 후 삭제 — 2026-11-01

- 사용자가 공용 직원 참조를 `001` (`sondows`)로 모두 변경한 뒤 공용 직원 행을 삭제하도록 명시적으로 요청했다. `.env.local` 설정으로 연결하되 각 연결에서 `SELECT DATABASE()`를 확인했으며, 개발 `TDK_POS_TEST`와 운영 `TDK_POS`를 구분해 작업했다.
- 변경 전 `000` 직원 행과 그 직원 ID를 참조하는 모든 FK 행의 PK/참조 컬럼 값을 제한된 로컬 백업에 저장하고 파일을 다시 읽어 검증했다. 백업은 `checkpoints/private-staff-cleanup/20261101-TDK_POS_TEST-shared000-reassignment-backup.json`, `checkpoints/private-staff-cleanup/20261101-TDK_POS-shared000-reassignment-backup.json`에 있으며 해당 디렉터리는 현재 Windows 사용자, `sondo`, SYSTEM만 접근 가능하고 Git에서 제외된다.
- `TDK_POS_TEST`: 19개 참조 컬럼의 값 1,752건을 `001` 직원 ID로 변경하고 `000` 직원 행 1건을 삭제했다.
- `TDK_POS`: 18개 참조 컬럼의 값 5,654건을 `001` 직원 ID로 변경하고 `000` 직원 행 1건을 삭제했다.
- 변경에는 주문/접수 담당, 결제/체크아웃, 현금 시재, 재고, 테이블 세션, 취소/할인뿐 아니라 `audit_logs.staff_id`와 이미 로그아웃된 POS 세션 이력도 포함된다. 사용자의 “전부” 요청에 따라 과거 귀속도 `sondows`로 변경된 점을 기록한다.
- 두 DB 모두 업무 테이블 행 수는 변경 전후 동일했다. 커밋 후 읽기 전용 확인에서 `000` 행 0건, 과거 `000` 직원 ID를 참조하는 FK 값 0건, `sondows`와 `jindows` 직원 행 각 1건을 확인했다. 트랜잭션 중 `sondows` 및 `jindows` 직원 레코드 지문도 변경 전후 동일했다.
- 소스에서 해당 생성 스크립트의 다른 호출자를 찾지 못해 `scripts/ensure-shared-staff.mjs`를 제거했다. POS 공용 로그인 모드는 현재 소스에서 `PERSONAL`로 고정되어 있다.
- 완료 상태: **PASS** — 두 DB의 참조 이관 및 `000` 행 삭제, 보호 계정 유지, 업무 테이블 행 수 보존 확인.

## 개발·운영 DB 구조 비교 감사 — 2026-11-01

### 접속 및 권한

- `.env.local` 설정을 사용해 DB별 별도 연결을 열고 각각 `SELECT DATABASE()`로 이름을 확인했다. `TDK_POS_TEST` 및 `TDK_POS`에 정확히 연결됐다. 두 연결 모두 MariaDB `10.11.18`, NAS 호스트 `AS5304T-SON`, 포트 `3306`이다.
- 현재 계정의 SELECT 읽기는 성공했다. 개발 DB에서 `SHOW CREATE VIEW`는 `SHOW VIEW command denied`로 거절됐다. 읽기 전용 감사 외에 권한 변경이나 쓰기 SQL은 실행하지 않았다.

### 전체 구조 비교

| 항목 | TDK_POS_TEST | TDK_POS | 결과 |
| --- | ---: | ---: | --- |
| 테이블/뷰 객체 | 91 (기본 테이블 85, 뷰 6) | 91 (기본 테이블 85, 뷰 6) | 이름 및 테이블 엔진/Collation 동일 |
| 컬럼 | 753 | 754 | DIFF |
| 인덱스 엔트리 | 324 | 324 | 구조 및 순서 동일 |
| 외래키 컬럼 | 120 | 120 | 참조 대상과 ON DELETE/UPDATE 동일 |
| 뷰 | 6 | 6 | 이름과 출력 컬럼 구조 동일, 정의 비교는 개발 DB 권한으로 미완료 |
| 트리거 | 0 | 0 | 동일 |
| 프로시저/함수 | 0 | 0 | 동일 |
| 이벤트 | 0 | 0 | 동일 |

- 확인된 실질 컬럼 차이: `staff.hos_enabled`는 운영에만 존재하고, `managed_devices.device_type`은 개발에서 `ENUM('POS','KDS','ADM','HOS')`, 운영에서 `ENUM('POS','KDS')`다.
- 컬럼 위치 차이 34건은 `employee_pin_hash` 및 ADM/HOS 기기 필드가 각 DB에서 다른 위치에 추가된 데 따른다. 그 밖의 컬럼 자료형, NULL, 기본값, AUTO_INCREMENT/추가 속성, 문자셋 및 Collation은 일치한다.
  - `staff`: 개발 `employee_pin_hash` 6번, 운영 22번. 이에 따라 `kds_enabled`, 구형 PIN/KDS 필드, `admin_login_id`, `role`, 인증 필드 등의 순서가 이동한다. 구체적인 다른 이동 컬럼은 `kds_enabled`, `kds_pin_hash`, `kds_password_hash`, `kds_totp_secret_enc`, `kds_totp_pending_secret_enc`, `kds_totp_pending_expires_at`, `kds_pin_change_required`, `admin_login_id`, `admin_pin_hash`, `admin_permission`, `role`, `is_active`, `cancel_requires_pin`, `created_at`, `updated_at`, `admin_enabled`, `security_password_hash`, `security_password_change_required`, `terminated_at`이다.
  - `managed_devices`: 개발에만 있는 enum 값/필드와 추가 위치 차이로 `adm_enabled`, `hos_enabled`, `token_hash`, `request_token_hash`, `confirmation_code`, `registered_by_staff_id`, `requested_at`, `request_expires_at`, `approved_at`, `created_at`, `last_used_at`, `expires_at`, `revoked_at`, `updated_at` 순서가 달라졌다.
- 여섯 뷰 이름은 양쪽에 모두 있다: `v_daily_menu_sales`, `v_daily_theoretical_ingredient_usage`, `v_inventory_status`, `v_open_table_sessions`, `v_session_order_totals`, `v_supplier_payables`. 운영 DB의 확인 가능한 정의는 모두 `TDK_POS.` 스키마를 명시적으로 참조한다. 개발 DB는 `SHOW VIEW` 권한이 없어 실제 정의를 읽지 못했다. 따라서 개발 뷰가 `TDK_POS_TEST`를 참조하는지 확인되지 않았으며, 개발 뷰가 운영 데이터를 읽을 가능성을 배제할 수 없다. 권한을 얻어 정의를 대조하기 전까지 개발 뷰 사용에 주의가 필요하다.

### 직원·인증 구조 및 데이터

- 두 DB 모두 직원은 2명이며 `sondows`, `jindows`가 존재한다. `000` 공용 및 `003` 연습 직원 행은 없다. 두 삭제 직원 ID의 staff FK 참조 및 인증 관련 토큰/세션 참조도 각각 0건이다.
- `sondows`는 두 DB에서 활성 `OWNER`이며 `admin_security_owners` 멤버십 1건, POS/ADM/KDS 권한이 있다. `jindows`도 활성 상태이고 POS/ADM/KDS 권한이 있다. HOS 권한은 운영에서 양 직원 ON, 개발에서 양 직원 OFF다.
- `security_password_hash`: 개발 등록 2명, 운영 등록 0명. `employee_pin_hash`: 각 DB 2명 등록, 활성·미퇴사 직원의 공통 PIN 미등록은 양쪽 모두 0명이다. 인증 해시값은 조회하거나 출력하지 않았다.
- 구형 컬럼 `staff.pin_hash`, `staff.admin_pin_hash`, `staff.kds_pin_hash`는 양쪽 모두 남아 있다. 비 NULL 레코드는 각각 개발 1/1/0건, 운영 2/2/0건이다. 구형 PIN 컬럼 값은 현재 공통 PIN 인증과 별개다.
- 인증 관련 테이블 구조는 양쪽에 존재한다. 데이터는 개발 `program_trust_tokens` 8건(유효 7, 폐기 1), 운영 0건이다. `staff_sessions`는 개발 181건, 운영 208건이다. `admin_auth_attempts`는 개발 16건/운영 0건, `kds_auth_ip_attempts`는 8건/1건, `kds_login_attempts`는 양쪽 0건이다. 토큰/세션 원문이나 해시는 출력하지 않았다.
- 직원 세션 상태는 개발 활성 POS/ADM/KDS 각 1건, 운영 활성 POS 4건/ADM 10건/KDS 3건이다. 관리 기기는 개발 POS 승인 1건·KDS 폐기 1건·ADM 거부 1건, 운영 POS 승인 3건·KDS 대기 1건·승인 2건으로 데이터 상태가 다르다. `admin_security_owners` 멤버십은 양쪽 모두 `sondows` 1건, `jindows` 0건이다.

### 데이터 행 수 차이

업무 데이터의 개발/운영 행 수는 목적과 사용 이력이 달라 다르며 스키마 차이와 구분한다. 전체 기본 테이블 중 34개에서 행 수가 달랐다. 주요 항목:

| 테이블 | TEST | 운영 |
| --- | ---: | ---: |
| `orders` | 331 | 1,411 |
| `payments` | 274 | 551 |
| `checkouts` | 142 | 518 |
| `audit_logs` | 144 | 111 |
| `inventory_transactions` | 202 | 749 |
| `table_sessions` | 303 | 585 |
| `program_trust_tokens` | 8 | 0 |

- 그 외 행 수 차이가 확인된 테이블: `admin_auth_attempts` (16/0), `business_sessions` (3/2), `checkout_items` (516/2,098), `customer_prepaid_ledger` (52/17), `daily_closing_snapshots` (1/6), `discount_rules` (1/2), `kds_auth_ip_attempts` (8/1), `kds_party_table_order` (4/0), `kds_table_order` (10/4), `kds_tasks` (156/303), `managed_devices` (3/6), `master_password_recovery_grants` (4/0), `menu_modifier_groups` (13/15), `modifier_groups` (10/12), `modifier_options` (42/50), `order_item_cancellations` (160/65), `order_item_options` (131/321), `order_items` (684/2,146), `party_groups` (51/43), `payment_method_settings` (3/5), `payment_methods` (7/8), `payment_other_details` (24/9), `payment_session_allocations` (348/602), `staff_sessions` (181/208), `system_settings` (25/15), `table_session_discounts` (10/44), `table_session_merges` (29/0). 업무 행은 수정하지 않았다.

### Migration 상태

- DB 안에서 migration 이력/ledger 테이블을 찾지 못했다. 저장소에는 `db-migrations` 아래 SQL 파일 49개가 있으나 파일명만으로 실행 여부를 확정할 수 없다. 따라서 전 migration의 실제 적용 시점/파일 이력은 확인 불가이며, 아래는 파일 의도와 현재 구조를 대조한 결과다.
- `staff_common_pin_hos_test.sql`: 파일은 개발 DB용 `hos_enabled` 추가를 선언하지만 현재 개발 `staff.hos_enabled`가 없다. `employee_pin_hash`는 존재한다. 개발 DB 적용 여부가 부분적이거나 이후 구조가 되돌아간 상태로 확인 필요.
- `staff_common_pin_hos_production.sql`: 운영에는 `employee_pin_hash`와 `hos_enabled`가 모두 존재한다.
- `managed_devices_add_adm_hos.sql`: 개발 DB의 ADM/HOS 확장은 반영됐고 운영은 `device_type`이 POS/KDS만 허용하며 ADM/HOS 필드 확장이 없다. 파일 자체도 운영 반영은 승인 후로 명시하므로 현재 차이는 승인 대기 변경으로 보인다.
- `20261029_program_trust_{test,production}.sql` 계열 구조는 양쪽에서 동일하게 확인됐다. 실제 적용 파일 이력은 ledger 부재로 확정할 수 없다.
- `20261031_retire_shared_staff_account.sql`은 `000` 직원을 보존하는 구형 의도를 문서화하지만, 현재 두 DB에서는 최근 요청에 따라 `000` 행이 삭제되고 참조가 `sondows`로 변경돼 있다. 이 파일은 현재 데이터 변경 이력을 나타내지 않으므로 재실행하지 않는다.

### 분류 및 권고

- **A. 동일:** 모든 테이블/뷰 이름, 스토리지 특성, 인덱스, 외래키, 트리거/루틴/이벤트 개수. 인증 테이블 구조도 양쪽에 존재한다.
- **B/C/D. 구조 차이:** `staff.hos_enabled` 운영 전용, `managed_devices`의 ADM/HOS 확장 개발 전용, 관련 컬럼 순서 차이. 전체적으로 개발과 운영은 일치하지 않는다.
- **E. 데이터 차이:** 업무 테이블 행 수, 직원 HOS 권한, 마스터 해시 등록 상태, 신뢰 토큰 및 실패 카운터가 다르다. 이는 실제 운영 데이터 차이이며 자동 복사 대상으로 삼으면 안 된다.
- **F. 확인 필요:** 개발 DB의 6개 VIEW 정의는 `SHOW VIEW` 권한 부족으로 확인하지 못했다. 운영 VIEW 정의는 `TDK_POS`를 명시하므로 개발 VIEW 정의를 읽기 권한으로 확인하기 전까지 운영 DB 참조 가능성이 남는다. 적용 migration ledger도 없다.
- DB 변경은 수행하지 않았다. 구조를 통일한다면 현재 소스가 요구하는 개발 구조를 기준으로 개발 DB를 먼저 보완·검증하고, 승인된 migration만 운영에 별도 적용하는 순서를 권고한다. 특히 HOS는 향후 개발 범위이므로 권한을 자동 활성화하지 않는다. VIEW 정의 확인과 기능 영향 검토를 통합 migration의 선행 조건으로 둔다.
- 최종 결론: **STRUCTURAL DRIFT**. 알려진 구조 차이가 있고 개발 VIEW 정의도 권한 부족으로 검증되지 않았다.
- 조사 체크포인트: `checkpoints/20261101-db-structure-audit.md`.

## TDKON 개발 DB → 운영 DB 직원·인증 동기화 — 2026-11-01

### 결과: PARTIAL

- 대상 연결을 각각 `SELECT DATABASE()`로 확인: 기준 `TDK_POS_TEST`, 대상 `TDK_POS`.
- 두 DB 모두 직원은 `sondows`, `jindows` 두 명뿐이었다. 각 직원의 운영 `staff_id`는 보존했다.
- 운영 직원 레코드 2건에 개발 기준 이름/직원 코드/로그인 ID/역할/활성·퇴사 상태/POS·ADM·KDS 권한/관리 권한/인증 정책 필드를 동기화했다.
- `security_password_hash`, `employee_pin_hash`를 개발 DB 값과 직접 비교해 동일함을 확인했다. 평문과 해시값은 기록하지 않았다.
- `admin_security_owners`의 OWNER 멤버십과 `admin_security_settings`의 로그인 ID 매핑은 이미 양 DB에서 같아 변경하지 않았다.
- 운영 전용 `staff.hos_enabled` 컬럼은 미래 HOS 권한 구조를 위해 보존했다. 개발 DB에 대응 권한 컬럼이 없어 두 직원 값은 0으로 설정했다.
- 운영의 `sondows`, `jindows` 활성 세션 17건을 `LOGGED_OUT` 처리했다. 두 직원의 활성 프로그램 신뢰 토큰은 변경 전 0건이었으며 변경 후에도 0건이다. 개발 토큰/세션은 복사하지 않았다.
- 구형 PIN 컬럼은 보존했고 데이터를 변경하지 않았다. 운영 DB 재조회 집계는 POS 구형 PIN 2건, 관리자 구형 PIN 2건, KDS 구형 PIN 0건이다.
- 운영 업무 데이터는 변경 전후 행 수와 전체 행 SHA-256 지문이 같았다: orders 1,419, payments 551, checkouts 518, audit_logs 111, inventory_transactions 752, table_sessions 587.

### 구조 변경 및 미완료 항목

- `managed_devices.device_type`을 개발 기준 `ENUM('POS','KDS','ADM','HOS')`로 확장하려 했으나 DB 계정에 `ALTER` 권한이 없어 거부되었다. 해당 DDL은 적용되지 않았고 현재 운영 값은 `ENUM('POS','KDS')`이다. 기존 데이터는 POS 3건, KDS 3건으로 확인했다.
- `staff.hos_enabled`는 운영에만 존재하며 보존했다.
- 사전 비교에서 확인한 34개 컬럼 순서 차이는 SQL 호환 영향이 없어 그대로 두었다.
- 6개 VIEW 정의는 개발 DB 계정의 `SHOW VIEW` 권한 부족으로 개발 정의를 읽을 수 없어 비교·동기화하지 않았다. 운영 VIEW는 변경하지 않았다.
- 개발 DB migration ledger가 없어 파일 목록만으로 실제 적용 이력을 판정할 수 없다.
- 따라서 두 DB 전체 구조 동기화는 완료되지 않았으며 결론은 `PARTIAL`이다. DB 관리자 권한으로 ENUM 확장 및 VIEW 정의 비교를 별도 진행해야 한다.

### 백업 및 복구 체크포인트

- 운영 전체 스냅샷: `checkpoints/private-staff-cleanup/20261101-TDK_POS-full-before-auth-sync.json.gz` (압축 해제 및 행 수/무결성 검증 PASS).
- 개발 직원·인증 스냅샷: `checkpoints/private-staff-cleanup/20261101-TDK_POS_TEST-staff-auth-before-sync.json.gz` (무결성 검증 PASS).
- 실제 복구 테스트는 격리 DB가 없어 수행하지 않았다. 백업 파일은 보존하며 접근 제한 ACL을 유지한다.
- 세부 결과: `checkpoints/20261101-production-sync.md`.
## TDKON 개발 기준 운영 DB 스키마 SQL 생성 — 2026-11-01

### 결과: SQL 초안 생성 / 전체 동기화 실행본은 BLOCKED

이번 작업은 `.env.local`에서 접속 설정을 읽어 두 DB에 각각 연결하고 `SELECT DATABASE()`로 확인했으며, DB는 읽기 전용으로 조사했다. SQL 파일은 생성했지만 실행하지 않았다.

### 최신 스키마 비교

- MariaDB 10.11.18, 기본 문자셋/Collation은 두 DB 모두 `utf8mb4` / `utf8mb4_unicode_ci`.
- 양쪽 모두 기본 테이블 85개와 VIEW 6개. 테이블 이름/엔진/테이블 Collation은 일치.
- 컬럼 수: TEST 753, 운영 754. 컬럼 이름 추가/누락은 `staff.hos_enabled`(운영에만 존재) 1건.
- 컬럼 정의 차이: `managed_devices.device_type`만 다름. TEST `ENUM('POS','KDS','ADM','HOS')`, 운영 `ENUM('POS','KDS')`.
- 컬럼 순서 차이 34건은 `staff` 20개, `managed_devices` 14개. 타입/기본값/NULL/기타 속성 변경을 동반하지 않음.
- 인덱스 정의 324항목 비교 결과 차이 없음. 외래키 컬럼/참조/ON DELETE/ON UPDATE 120항목 차이 없음.
- 트리거, 프로시저/함수, 이벤트는 양쪽 모두 0개.
- VIEW 6개 이름/메타데이터는 확인. 운영 VIEW 정의는 읽을 수 있으나 TEST의 `SHOW CREATE VIEW`가 `ER_TABLEACCESS_DENIED_ERROR`이고 `information_schema.VIEWS.VIEW_DEFINITION`도 NULL이다. 따라서 각 VIEW의 실제 정의 및 참조 테이블/DB를 양쪽 비교하지 못했다. CREATE OR REPLACE SQL은 생성하지 않았다.
- QRS 문자열 및 객체는 소스/마이그레이션 검색에서 확인되지 않았다. QRS 구조 변경 SQL은 만들지 않았다.

### 소스 참조 판단

- HOS 권한은 `src/db/schema.ts`, `src/lib/program-trust.ts`, 직원관리 API/화면에서 참조한다. 운영 `staff.hos_enabled`를 제거하면 현재 HOS 권한 기능 및 향후 HOS 동작에 위험이 있으므로 DROP SQL은 만들지 않았다. 개발 DB 스키마가 현재 코드보다 뒤처져 있어, 개발 스키마를 별도 승인 절차로 보완하는 편이 안전하다.
- `managed_devices` CRUD/인증 런타임 호출은 현재 소스에서 확인되지 않았다. 다만 Drizzle schema는 ADM/HOS ENUM을 선언하고 있으며 컬럼 확장은 기존 POS/KDS 데이터를 바꾸지 않는 비파괴 변경이다. 운영 값은 POS 3건, KDS 3건이었다.
- 34개 위치 차이는 `staff`와 `managed_devices`에 국한된다. 관련 테이블 대상 `SELECT *` 또는 컬럼 목록 없는 `INSERT ... VALUES` 사용은 찾지 못했다. 별도 검색된 `SELECT *`는 legacy_daily_sales 및 명시적 파생 events 쿼리로, 위치 차이 대상 테이블이 아니다. 따라서 위치만 맞추는 ALTER는 생성하지 않았다.

### 생성 파일 및 실행 범위

- `sql/schema-sync/01_preflight.sql`: 양 DB 메타데이터/키/객체 및 주요 업무 테이블 행 수, 직원 인증 해시 일치 여부를 값 노출 없이 확인한다. VIEW SHOW 권한 필요.
- `sql/schema-sync/02_production_schema_sync.sql`: 운영 `managed_devices.device_type` ENUM 확장 1건만 포함. 실행 시 관리 기기 행을 변경하지 않는다. HOS 컬럼 차이와 VIEW는 해결되지 않으므로 전체 동기화본이 아니다.
- `sql/schema-sync/03_verify.sql`: 컬럼/인덱스/FK/VIEW/객체와 직원 인증정보·업무 행 수 확인용 SELECT.
- `sql/schema-sync/04_rollback.sql`: 향후 ENUM 확장 후 ADM/HOS 타입 행이 전혀 없을 때에만 ENUM을 POS/KDS로 되돌리는 절차. DDL 자동 커밋이므로 트랜잭션 롤백이 아니다.

### 예상 권한, 순서 및 위험

1. 전체 백업 및 변경 창 확보.
2. 개발 DB에 `SHOW VIEW` 읽기 권한을 부여받고 6개 정의를 확보한다. 정의의 DB 참조와 테이블 참조까지 비교한 후 02에 정확한 CREATE OR REPLACE VIEW를 추가한다.
3. HOS 컬럼은 현재 코드가 사용하므로 제거하지 않는다. `TDK_POS_TEST`를 HOS 지원 구조로 별도 승인 하에 보완하고 양 DB를 재비교한다. 이 절차가 끝나기 전에는 스키마 완전 일치를 주장하지 않는다.
4. DBA가 운영 `managed_devices`에 필요한 ALTER 권한을 제공한 뒤 01 출력과 DDL을 검토하고 02를 실행한다.
5. 03을 실행하고 업무 테이블 행 수를 01 결과 및 백업과 비교한다.

컬럼 위치를 맞추는 DDL은 만들지 않았다. 02의 ENUM 변경은 허용값만 추가하는 변경이다. 04는 ENUM 이후 ADM/HOS 데이터를 생성했을 때 데이터 손실 위험이 있으므로 사전 COUNT 결과가 0일 때만 실행해야 한다. 운영 직원/인증정보, 주문/매출/정산/재고/감사 데이터, 토큰/세션을 수정하는 SQL은 생성하지 않았다.

### DB 실행 여부

네 SQL 파일 모두 생성만 했으며 실제 DB에서 실행하지 않았다. 기존 운영 DB 변경은 이 작업에서 수행하지 않았다. 상세 체크포인트: `checkpoints/20261101-schema-sync-sql.md`.
### VIEW 참조 테이블 보충 확인

운영 DB의 6개 VIEW 정의에서 읽은 테이블 참조는 다음과 같다: `v_daily_menu_sales` → `order_items`; `v_daily_theoretical_ingredient_usage` → `order_items`, `menu_recipes`, `inventory_items`; `v_inventory_status` → `inventory_items`; `v_open_table_sessions` → `dining_tables`; `v_session_order_totals` → `orders`; `v_supplier_payables` → `suppliers`, `purchase_payment_allocations`. 개발 DB 정의는 권한 거부로 확인하지 못했으므로 운영 참조와 같다고 판정하지 않았다.
## TDKON DB 동기화 SQL 선행 정보 확보 — 2026-11-01

### DB/VIEW 권한 확인

- 두 DB에 각각 연결해 `DATABASE()`, `CURRENT_USER()`, `USER()`를 확인했다. 개발 접속 주체는 `tdk_pos@%`이며 네트워크 사용자 표시는 로컬 접속 호스트를 포함한다.
- `SHOW GRANTS`를 확인했다. 결과에는 MariaDB 인증 verifier가 포함될 수 있어 원문을 계획/체크포인트에 저장하지 않았다. 개발 스키마에는 `SHOW VIEW`가 없고, 운영 스키마에는 조회 권한이 있다.
- 개발 VIEW 6개의 `SHOW CREATE VIEW`는 모두 `ER_TABLEACCESS_DENIED_ERROR`. `information_schema.VIEWS.VIEW_DEFINITION`도 사용 가능한 정의를 반환하지 않았다. 운영 VIEW 6개는 조회 가능하다.
- DBA 최소 권한 SQL은 `sql/schema-sync/00_dba_show_view_grant.sql`: `GRANT SHOW VIEW ON TDK_POS_TEST.* TO 'tdk_pos'@'%';`. 실행하지 않았다. 권한 승인·적용 뒤 `05_view_definition_extract.sql`로 정의를 읽을 수 있다.
- 운영 VIEW의 현재 참조 테이블: `v_daily_menu_sales`→`order_items`; `v_daily_theoretical_ingredient_usage`→`order_items/menu_recipes/inventory_items`; `v_inventory_status`→`inventory_items`; `v_open_table_sessions`→`dining_tables`; `v_session_order_totals`→`orders`; `v_supplier_payables`→`suppliers/purchase_payment_allocations`. TEST 정의가 없어 스키마 한정 및 참조 일치 여부는 미확인이다.

### HOS 컬럼 정의 및 코드 사용

- 운영 `staff.hos_enabled`: `TINYINT(4)`, NOT NULL, 기본값 `0`, COMMENT 빈 문자열, EXTRA 없음, 운영 컬럼 순서 23, 관련 인덱스 없음.
- 개발 DB에는 컬럼이 없다. 현재 소스의 Drizzle staff schema, `program-trust.ts`, 직원관리 API/UI, trust-token API, 직원 종료 및 최초 설정 경로가 HOS 권한을 참조한다. 운영 컬럼을 삭제하는 방식은 현재 앱 기능을 위험하게 하므로 제외한다.
- 개발 DB에 동일한 정의를 추가하기 위한 검토 SQL: `sql/schema-sync/06_development_hos_column.sql`. `AFTER employee_pin_hash`는 가독성 배치이며 전체 컬럼 위치 정렬은 하지 않는다. 기존 직원 행은 DEFAULT 0을 받는다. 실행하지 않았다.

### managed_devices 판단

- 런타임의 managed-device CRUD/API 참조는 찾지 못했다. 다만 Drizzle ORM 선언과 `staff_sessions.managed_device_id` 읽기 경로가 남아 있고, 양 DB 모두 FK `fk_staff_sessions_managed_device`가 `ON DELETE SET NULL / ON UPDATE RESTRICT`로 연결돼 있다.
- 실제 레코드 및 토큰성 값이 남아 있다. TEST는 3행(POS 승인 1, KDS 폐기 1, ADM 거부 1), 운영은 6행(POS 승인 3, KDS 대기 1·승인 2)이다. 토큰 원문은 조회·기록하지 않았다.
- 결론: 즉시 삭제 대상이 아니라 HOS/QRS 완료 후 세션 FK 및 레거시 토큰 데이터 정리 계획을 거쳐 검토할 DB 정리 후보다. ENUM 확장은 현재 런타임에서 쓰이지 않고 레거시 데이터가 있어 운영 실행 대상으로 확정하지 않았다.

### SQL 초안 재검토 및 수정

- `01_preflight.sql`: `CURRENT_USER()`/`USER()`와 안전한 SHOW VIEW 권한 조회를 추가했다. SHOW GRANTS 원문은 인증 verifier 노출 가능성 때문에 SQL 출력 파일에 넣지 않았다.
- `02_production_schema_sync.sql`: 이전 ENUM 확장 실행문을 제거하고 BLOCKED 게이트로 수정했다. 현재 확정 가능한 전체 운영 DDL은 없다. HOS 제거와 추측 VIEW SQL은 금지했다.
- `03_verify.sql`: 읽기 전용 비교 쿼리로 유지. 해시 값 자체를 반환하지 않고 일치 여부만 확인한다.
- `04_rollback.sql`: 실행 가능한 운영 롤백 DDL을 제거했다. HOS 개발 컬럼을 나중에 롤백할 때는 값이 모두 기본값인지 확인한 뒤에만 검토하도록 DROP 예시를 주석 처리했다.
- `05_view_definition_extract.sql`: DBA 권한 확보 후 사용할 VIEW SHOW CREATE 목록.
- `06_development_hos_column.sql`: 개발 DB HOS 컬럼 추가안.
- 전 파일은 생성/검토만 했고 SQL, GRANT, migration을 실행하지 않았다. 소스와 두 DB도 수정하지 않았다.

### 완전 동기화 SQL 가능 여부와 후속 순서

현 단계에서는 완성된 운영 동기화 SQL 생성 불가. 원인은 TEST VIEW 정의 미확보, HOS 권한 컬럼의 dev/prod 불일치, managed_devices 최종 유지 정책 미확정이다.

1. DBA가 제한된 SHOW VIEW 권한만 TEST 계정에 부여.
2. 6개 VIEW의 TEST/PROD `SHOW CREATE VIEW` 결과 및 DEFINER/SQL SECURITY/테이블 참조를 비교.
3. 개발 DB HOS 컬럼 추가 SQL을 별도 승인 후 실행하고 정의/기본값 확인.
4. HOS/QRS 완료 시점에 managed_devices와 세션 FK·레코드 정리 정책 결정.
5. 최신 구조 재비교 후 02에 정확한 production DDL 및 view SQL을 생성하고 03/04를 맞춘다.

세부 체크포인트: `checkpoints/20261101-schema-sync-prerequisites.md`.
## Docker runtime 파일 누락 재발 방지 — 2026-11-01

### 상태

- 런타임 의존성 분석: **PASS**. `server.cjs`가 `kds-ingress.cjs`, `src/lib/owner-setup-mode.cjs`, `next`를 require하고 `kds-ingress.cjs`도 owner setup 모듈을 require한다. 복구 스크립트는 `mysql2/promise`, `dotenv`를 필요로 한다.
- Dockerfile 런타임 복사: **PASS**. `src/lib/owner-setup-mode.cjs`를 기존 `node:node` 소유권 규칙으로 복사하도록 추가했다. 기존 HEALTHCHECK, `USER node`, ingress 환경변수/검증은 변경하지 않았다.
- 빌드 시 런타임 누락 검증: **PASS (검증기 구현)**. `scripts/verify-runtime-files.cjs`를 추가했고 런타임 이미지 파일 복사 뒤 실행한 다음 `/tmp` 검증기를 제거하도록 Dockerfile에 연결했다. 누락 파일, 로컬 require, production package resolution, CJS 구문 오류를 발견하면 이미지 빌드를 실패시킨다.
- 정적 CJS 검사: `server.cjs`, `kds-ingress.cjs`, `owner-setup-mode.cjs`, 검증기 모두 `node --check` 통과.
- 로컬 의존성 검증기는 Next 빌드 산출물이 있던 시점에 4개 CJS 파일 그래프 및 `next` 로딩 경로를 확인해 PASS했다. 이후 빌드 실패로 `.next/BUILD_ID`가 없어졌고, 재실행 시 이를 감지해 의도대로 FAIL-CLOSED했다.

### 미검증 / 차단

- Docker CLI 및 podman/nerdctl/buildah가 이 환경에 없어 별도 태그 이미지 빌드, 이미지 내부 검사, 컨테이너 서버 시작, 실제 Docker HEALTHCHECK는 수행하지 못했다.
- `npm.cmd run build`는 Next 설정 로딩 후 Google Fonts(`fonts.googleapis.com`) 네트워크 fetch 실패로 중단됐다. 해당 오류는 외부 네트워크 제한이며 Dockerfile 변경과 무관하다. 따라서 production build PASS 및 실제 runtime startup은 판정하지 않았다.
- 운영 NAS·운영 DB·컨테이너·볼륨에는 접근하거나 변경하지 않았다.

### 변경 파일 및 복구 지점

- `Dockerfile`: runtime owner 모듈 COPY와 임시 이미지 검증 단계 추가.
- `scripts/verify-runtime-files.cjs`: runtime CJS local/package 의존성 검증기 추가.
- 상세 체크포인트: `checkpoints/20261101-docker-runtime-copy.md`.

테스트 이미지 확인은 Docker 실행 환경에서 별도 태그(예: `tdk-pos:runtime-check-20261101`)로 빌드한 뒤 이미지 내부 검증기 통과, 서버 준비/종료, HEALTHCHECK 응답을 확인하는 순서로 남아 있다. 운영 태그 `tdk-pos:1.0.0`은 덮어쓰지 않는다.
### 검증기 보충 확인

최종 검증기에는 package.json의 모든 production dependency resolve 검사도 포함했다. production build 실패 후 재실행 결과 유일한 오류는 `.next/BUILD_ID` 누락이었다. 이는 실패한 Next 빌드 산출물이 없음을 정확히 차단한 것이며, 로컬 모듈 및 production package resolve 오류는 보고되지 않았다.
## TDKON Google Fonts 로컬화 및 Docker 빌드 안정화 — 2026-11-01

### 조사 결과

- `src/app/layout.tsx`에서 `next/font/google`의 `Geist`와 `Geist_Mono`를 사용했고, CSS 변수는 `--font-geist-sans`, `--font-geist-mono`였다. 두 글꼴 모두 가변 폰트 굵기 `100 900`, normal style, `font-display: swap`을 사용했다.
- 기존 Next 개발 산출물의 실제 Google font 서브셋을 확인했다. Geist Sans 5개, Geist Mono 6개이며 CSS의 unicode-range 선언과 각 woff2 파일을 그대로 대응시켰다. 외부 폰트 URL은 앱 소스에서 추가로 발견되지 않았다.
- Geist 공식 저장소의 OFL 1.1 라이선스를 확인하고 `public/fonts/OFL.txt`에 포함했다. Geist 글꼴은 OFL 조건에 따라 소프트웨어에 번들해 배포할 수 있다. (공식 라이선스: https://github.com/vercel/geist-font/blob/main/OFL.txt)

### 변경 및 보존

- `src/app/layout.tsx`: Google 폰트 빌드 플러그인 호출을 제거하고 기존 HTML 레이아웃 클래스는 유지했다.
- `src/app/globals.css`: 원본 글꼴명, 100–900 굵기, `swap`, 서브셋별 unicode-range, fallback metric, CSS 변수 연결을 로컬 `@font-face`로 옮겼다. 레이아웃 및 색상 규칙은 수정하지 않았다.
- `public/fonts/`: 기존 빌드 산출물에서 가져온 Geist Sans/Mono woff2 11개와 `OFL.txt`를 추가했다. 폰트 파일 합계는 146,464 bytes다.
- 기존 Dockerfile의 `owner-setup-mode.cjs` 복사와 `verify-runtime-files.cjs` 검사, `node` 사용자, HEALTHCHECK 및 ingress 설정은 보존했다. Git commit/push는 수행하지 않았다.

### 검증

- TypeScript `npx tsc --noEmit`: PASS.
- 전체 `npm run lint`: 실행 중 `.pos-runtime/chrome-profile/Default/Extensions`의 Chrome 확장 파일까지 순회하며 장시간 진행되어 중단했다. 폰트 변경 파일 대상 `npx eslint src/app/layout.tsx`: PASS. CSS는 프로젝트 ESLint 대상이 아니다.
- 후속 `npm run lint -- --ignore-pattern .pos-runtime/** --ignore-pattern .next/**`: FAIL. 기존 코드와 백업 폴더에서 33 errors / 5 warnings가 보고됐다. 변경한 `layout.tsx`는 개별 ESLint 검사 PASS이며 보고된 오류 파일은 이번 작업에서 수정하지 않았다.
- `npm run build`: PASS. Google Fonts 네트워크 요청 없이 production 빌드가 완료됐고 `.next/BUILD_ID`가 생성됐다. 빌드 과정에서 `src/lib/menu-image-storage.ts`의 동적 파일시스템 접근에 관한 기존 Turbopack 경고 2건이 출력됐으며 이번 폰트 변경과는 별도다.
- 소스 및 빌드 산출물의 `next/font/google`, `fonts.googleapis.com`, `fonts.gstatic.com` 참조 검색: 없음.
- production CSS의 로컬 Geist URL 11개가 모두 `public/fonts` 파일로 연결되는지 확인: PASS.
- `node scripts/verify-runtime-files.cjs .`: PASS (`4 CommonJS files`).
- Docker 이미지 빌드 및 이미지 내부 폰트 파일/서버 시작/HEALTHCHECK 검증: 미검증. 이 개발 환경에서 Docker, Podman, nerdctl, buildah CLI를 찾지 못했다. Dockerfile은 `public` 전체를 런타임 이미지로 복사하므로 로컬 폰트도 포함되는 구성이다.
- DB, 앱 인증 및 업무 코드, 운영 자원 변경: 없음.

### 단계 상태

- 폰트 사용처·굵기·라이선스 조사: PASS
- 로컬 폰트 전환: PASS
- TypeScript 및 변경 파일 ESLint: PASS
- 외부 Google Fonts 없이 production 빌드 및 BUILD_ID: PASS
- 기존 런타임 의존성 검사기: PASS
- 실제 Docker 이미지 및 HEALTHCHECK: BLOCKED (Docker CLI 부재)

복구 체크포인트: `checkpoints/20261101-google-fonts-localization.md`.

## NAS 실제 HTTP ingress 403 진단 계측 — 2026-11-01

### 코드 경로 및 판정 근거

- `server.cjs`의 Node HTTP 요청 콜백은 `prepareKdsIngressHeaders(request, ingressConfig)` 결과가 `untrusted`이고 운영 모드이면 `Cache-Control: no-store`와 함께 403을 반환한다.
- `kds-ingress.cjs`의 Caddy 판정은 소문자화한 수신 Host와 `publicHost`의 정확한 일치, 그리고 `x-tdk-proxy-origin-secret`의 `validSecret()` 일치를 모두 요구한다. `validSecret()`은 64자리 hex 형식을 확인하고 `timingSafeEqual`로 비교한다.
- `prepareKdsIngressHeaders()`가 인증 헤더를 삭제하므로 요청 수신 직후 원래 Host와 헤더 존재·길이 및 비교에 필요한 값만 읽어 둔 후, 반환값이 `untrusted`일 때 진단 로그를 남기도록 했다. 원문 비밀키는 로그에 포함하지 않는다.

### 수정 및 로그 형식

- 수정: `server.cjs`에 `TDK ingress rejected`와 JSON 진단 필드 추가. `kds-ingress.cjs`에서 기존 `validSecret()`을 서버 진입점에 재사용하도록 export. `src/lib/kds-ingress.test.mjs`에서 허용/차단 응답과 로그 필드 및 비밀키 미노출 검증 추가.
- 로그 필드: `receivedHost`, `publicHost`, `hostMatches`, `originSecretPresent`, `originSecretLength`, `expectedSecretLength`, `secretMatches`, `ingress`, `remoteAddress`, `nodeEnv`.
- ingress 조건, HTTPS 판단, 403 응답, Caddy 설정, 환경변수, DB, 로그인 정책은 변경하지 않았다.

### 검증 및 현재 상태

- `node --check server.cjs` 및 `kds-ingress.cjs`: PASS.
- `npx tsc --noEmit`: PASS.
- 변경 파일 ESLint (`server.cjs`, `kds-ingress.cjs`, `src/lib/kds-ingress.test.mjs`): PASS.
- `node --experimental-strip-types --test src/lib/kds-ingress.test.mjs`: 10/10 PASS. 기존 허용 요청 200, 차단 요청 403, 로그는 `untrusted`에서만 출력, 비밀키 원문 미출력 검증. 일반 `node --test`는 이 Windows Node 22.17 환경에서 테스트가 import하는 `.ts` 파일을 로드하지 못해 실패했으며 타입 제거 옵션으로 재실행했다.
- `git diff --check`: PASS.
- 실제 NAS HTTP 요청의 로그는 아직 확보하지 않았다. 403의 구체적인 원인은 **BLOCKED**: 변경 코드가 운영 서버에서 실행되고 동일 요청의 진단 로그가 수집돼야 `hostMatches`, `secretMatches`, 소켓 주소를 판별할 수 있다. 운영 배포·설정 변경은 수행하지 않았다.

### 단계 상태

- 실제 요청 경로·기존 판정 로직 조사: PASS
- `untrusted` 전용 진단 계측: PASS
- 로컬 구문·TypeScript·ESLint·ingress 회귀 테스트: PASS
- 실제 NAS 요청의 차단 원인 확정: BLOCKED (운영 로그 미수집)

복구 체크포인트: `checkpoints/20261101-ingress-diagnostics.md`.

## POS 외부 HTTPS 접근 차단 및 내부·외부 주소 통합 — 2026-11-02

### 원인 확인

- 외부 POS 경로는 `src/proxy.ts`에서 `isTrustedPosNetwork()`를 요구했다. 이 판정은 별도의 `caddy-vpn-validated` 표시와 Caddy가 증명한 LAN/VPN 클라이언트 IP를 모두 요구하므로, 유효한 HTTPS Caddy ingress라도 일반 외부 클라이언트는 POS 화면 및 `/api/auth/*`에 도달하기 전에 차단된다.
- 반면 ADM과 KDS의 공개 HTTPS 경로는 같은 POS LAN/VPN gate를 사용하지 않는다. 마스터 비밀번호 및 PIN 등록 API는 공통 `isHttpsSameOriginRequest()`와 ingress가 설정한 `x-tdk-verified-https`를 사용한다.
- POS 내부 IP HTTP에서는 화면과 상태 조회가 가능해도 운영 모드 마스터 인증·토큰 발급에서 HTTPS same-origin 검사가 실패한다. `Secure` 신뢰 쿠키와 HTTPS PIN 등록 조건도 유지해야 하므로 이 동작은 의도된 차단으로 판단했다. 내부에서도 같은 HTTPS 도메인을 사용하도록 split DNS 또는 NAT loopback이 필요하다.
- 운영 NAS의 활성 Caddy 설정과 실제 Chrome 요청은 이번 작업에서 조회하지 않았다. 따라서 운영 403의 계층별 실측은 미검증이다.

### 수정 및 보안 범위

- `src/proxy.ts`: 공개 POS 표면과 POS alias 통과 조건을 네트워크 IP가 아닌 Node ingress가 검증한 HTTPS 표시로 변경했다. 잘못된/임의 브라우저 헤더는 `server.cjs` ingress가 먼저 삭제하며, Caddy origin secret 검증이 통과한 경우에만 표시를 재설정한다.
- POS 직원 ID, 프로그램 권한, 마스터 비밀번호, 신뢰 토큰, PIN, 세션 검증은 변경하지 않았다. HTTPS 검사, Secure/HttpOnly 쿠키, Caddy 비밀키 검증, ADM·KDS 경로 및 QR/주문 API 로직도 수정하지 않았다.
- `src/lib/host-access.ts` 및 관련 ingress/host 테스트에 verified HTTPS ingress 판정을 명시하고 위조 표시 제거 및 POS 경로 gate를 확인하도록 보강했다.

### 검증 및 상태

- 관련 POS/ADM/KDS ingress·인증 테스트: 28/28 PASS.
- 전체 테스트 중 alias 미지원 테스트 한 개(`src/lib/initial-owner-setup.test.mjs`)를 제외한 기존 테스트: 233/233 PASS.
- 전체 테스트를 그대로 실행하면 같은 파일이 테스트 mock에 `@/lib/initial-admin-setup` 모듈을 등록하지 않아 로딩 실패한다. 이번 POS 변경과 무관하며 테스트 하네스는 수정하지 않았다.
- TypeScript `tsc --noEmit`: PASS. 변경 파일 ESLint: PASS. `npm run build`: PASS. 기존 menu-image-storage 동적 파일시스템 경고 2건은 출력됐으며 이번 변경과 무관하다.
- 실제 운영 NAS 배포, Caddy 활성 설정, 내부 split DNS, Chrome 로그인 및 주문/QR 실사용: TODO. 배포 전후 실제 HTTPS 주소에서 POS 인증과 기존 ADM/KDS를 확인해야 한다.
- DB, 환경변수/비밀키, Caddy 설정, Docker 이미지/컨테이너, NAS 운영 상태는 변경하지 않았다.

### 단계 상태

- POS 403 경로와 ADM/KDS 공통 HTTPS 비교: PASS
- 검증된 HTTPS ingress 기반 POS 접근 정책 수정: PASS
- 관련 회귀 테스트·TypeScript·변경 파일 ESLint·production build: PASS
- 운영 HTTPS 및 split DNS 브라우저 검증: TODO

복구 체크포인트: `checkpoints/20261102-pos-https-ingress.md`.

## 2026-11-02 — Device Agent와 TDKPOS 실행 분리

- `Program.cs`의 시작 시 POS Edge 자동 실행 등록을 제거했다. Device Agent의 루프백 바인딩, Origin/CORS 검사, 프린터·현금서랍·시스템 종료 API와 `/pos/exit` API는 유지했다.
- `/pos/exit`는 기존과 같은 `%LOCALAPPDATA%\\TDK-POS\\EdgeProfile` 및 현재 사용자 세션으로 한정해 POS Edge만 찾고 종료하도록 유지했다.
- `start-pos-kiosk.ps1`을 추가해 원격 HTTPS POS 주소를 별도 Edge 프로필과 kiosk fullscreen으로 실행하고 중복 실행을 막는다. 기존 POS 로그온 작업은 12초 지연 실행을 등록하도록 변경했다. 기존 로컬 Node/Chrome updater 파일은 보존했고 자동 시작에서는 분리했다.
- Device Agent 전용 로그온 작업 등록/해제 및 준비 확인 런처를 추가했다. Agent 실행 파일 경로는 설치 위치를 가정하지 않도록 등록 인자로 받는다.
- HTTPS POS Origin을 Device Agent 기본 및 POS 배포 allowlist에 정확히 추가했다. wildcard Origin이나 인증 완화는 없다.
- 검증: `dotnet build --no-restore` PASS(경고 0/오류 0), `ReceiptRenderChecks` PASS. Device Agent Windows 서비스 실행, 프린터·현금서랍 물리 출력, Edge kiosk, Windows 재로그온 및 예약 작업은 이 개발 환경에서 실제 수행하지 않아 미검증이다.
- 등록 절차: `tdk-device-agent/deploy/README-startup.md`, `tdk-pos/deploy/README.md`.

## 2026-11-02 — Device Agent 자동 실행 제거 Release 검증

- 프로젝트 전체 소스 검색 결과 `EnsureStarted()` 호출 및 Device Agent의 Edge 실행 인자는 없음. `msedge.exe` 참조는 전용 POS 프로필을 조회·종료하는 `PosEdgeManager`와 별도 POS 키오스크 런처에만 있다. Windows POS 로그온 작업은 별도 등록 스크립트로 유지된다.
- Release `win-x64` self-contained 빌드: PASS, 경고 0/오류 0. 신규 게시 폴더: `배포/TDK-POS_Printer/DeviceAgent-independent-20261102`.
- 새 게시 폴더의 기본 `appsettings.json`은 기존 POS 배포 설정과 비교해 프린터, 로깅, 허용 Origin 설정을 유지했고, 허용 목록에는 HTTPS POS Origin이 포함된다. 기존 `배포/TDK-POS_Printer/DeviceAgent` 폴더는 덮어쓰지 않았다.
- 게시된 EXE를 개발 PC에서 직접 실행해 `http://127.0.0.1:5168/` HTTP 200을 확인했다. 실행 전후 현재 세션의 Edge PID가 늘지 않아 Device Agent 실행으로 POS Edge가 뜨지 않음을 확인했고, 테스트 프로세스는 종료했다.
- Windows WMI 명령행 조회는 액세스 거부되어 대체로 현재 사용자 세션의 Edge PID 전후 비교를 사용했다. 프린터 실제 출력, 현금서랍, Windows 재로그온 및 스케줄러 등록은 미검증이다.

- 예약 작업 후속: 기존 POS 시작 작업이 현재 사용자에게 미등록이어서 `TDK Device Agent Auto Start`와 `TDK POS Auto Start`를 각각 등록했다. 읽기 전용 재확인에서 둘 다 현재 사용자 SID의 Interactive 로그온 작업이며, Agent는 새 게시 EXE를 사용하고 POS는 kiosk 런처를 12초 뒤 실행하도록 설정됐다. 등록만 했으며 로그오프/로그온 동작은 아직 확인하지 않았다.

## TDKPOS PWA 설치 지원

- 상태: IN_PROGRESS
- 현황: Next.js 16 `app/manifest.ts` 및 `/tdkpos/manifest.webmanifest` Route Handler를 재사용. POS 전용 192/512/180px 아이콘이 있고 Apple touch icon 메타데이터도 연결되어 있음. POS external path는 `proxy.ts` alias 처리; manifest 응답은 no-store. Service Worker/오프라인 캐싱 미사용.
- 수정 계획: 공통 manifest helper에서 POS의 short_name을 TDKPOS로 설정하고 POS maskable 아이콘을 추가. POS manifest route/metadata에서 앱 이름·외부 scope·Apple 아이콘 연결을 검증. 보안 및 POS API cache 정책은 그대로 유지.
- 검증 계획: manifest 단위 테스트, TypeScript, ESLint, production build, 외부 GET 확인 가능 여부 및 공개 자산 URL 확인. 실 Edge 설치는 실제 브라우저에서 검증 여부를 구분해 기록.

### 2026-11-02 PWA 구현·로컬 검증 결과

- POS 전용 manifest는 `TDKON POS` / `TDKPOS`, `start_url`·`scope` `/tdkpos`, standalone display, 테마 `#2563EB`로 제공한다. 기존 root manifest와 `/tdkpos/manifest.webmanifest` 별칭을 재사용했으며 Apple touch icon 메타데이터와 POS 로그인 흐름은 유지했다.
- 기존 192×192, 512×512, 180×180 POS 아이콘을 유지하고 512×512 maskable 아이콘을 추가했다. manifest에 선언된 아이콘 및 Apple 아이콘 모두 로컬 production 서버에서 HTTP 200, `image/png`로 응답했다.
- 로컬 production 서버에서 `/tdkpos/manifest.webmanifest`는 HTTP 200, `application/manifest+json`, `Cache-Control: no-store`를 반환했고 name, start_url, scope, display, 아이콘 경로가 요구사항과 일치했다.
- 경로 확인 중 alias rewrite 이후 내부 경로가 다시 canonical redirect되어 `/tdkpos/login`이 자기 자신으로 307되는 문제를 확인했다. `src/proxy.ts`와 `src/lib/host-access.ts`에서 surface marker를 권한 부여에 사용하지 않는 routing hint로만 판정해 해당 내부 rewrite에 한해 canonical redirect를 건너뛰도록 수정했다. POS HTTPS ingress, route 권한, API 인증 검사는 그대로 유지했다.
- 수정 후 local production HTTP 확인: `/tdkpos/login` HTTP 200, `/tdkpos`는 비로그인 상태에서 `/tdkpos/login`으로 정상 이동, POS session 경로는 비로그인 상태에서 `/tdkpos/login`으로 인증 redirect했다. 이전의 자기 자신 redirect는 재현되지 않았다.
- 검증: TypeScript PASS, 변경 파일 ESLint PASS, manifest·host access 단위 테스트 10/10 PASS, `npm run build` PASS. 빌드에서 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건이 출력됐다. 전체 lint 명령은 `.pos-runtime`의 브라우저 프로필 파일까지 탐색하여 완료되지 않아 변경 파일 대상으로 lint했다.
- Edge 설치 UI 및 실제 운영 도메인 검증은 미실시다. 외부 도메인 HTTP 요청은 이 개발 환경에서 연결 불가였고, 변경 사항은 운영 서버에 배포하지 않았다. 따라서 실제 Edge 설치와 독립 창 실행은 미검증이며, HTTPS 운영 도메인에 반영 후 Edge의 앱 설치 메뉴에서 확인해야 한다.
- DB, Docker, NAS, Caddy, POS 업무 로직 변경 없음. 기존 Docker 런타임 파일 복사 및 검증기 변경은 유지했다.
- 상태: 코드 구현 및 로컬 검증 PASS, 실제 Edge/운영 HTTPS 확인 TODO.

## 2026-11-02 — Device Agent / TDKPOS 자동 실행 및 금고 복구

- 상태: IN_PROGRESS
- 조사: 현재 `Program.cs`에는 `ApplicationStarted`/`EnsureStarted` 호출이 없고, `PosEdgeManager`는 전용 프로필의 Edge 종료만 한다. Device Agent의 `Process.Start`는 shutdown.exe와 taskkill.exe에 한정된다.
- 확인된 구형 시작 경로: `deploy/update-and-start-pos.ps1`가 Chrome으로 `http://localhost:3000/pos`를 열 수 있었고, 기존 POS 등록 스크립트는 같은 작업명만 교체하여 이름이 다른 구형/중복 작업을 정리하지 않았다. `start-pos-kiosk.ps1`은 전용 프로필의 이전 내부 URL 인스턴스를 HTTPS로 교체하지 않고 이미 실행 중으로 간주할 수 있었다.
- 작업 스케줄러 열람: 이 실행 환경의 `Get-ScheduledTask` 및 `schtasks /Query`가 CIM 경로 오류를 반환하여 POS PC에 등록된 실제 작업 목록을 확인하지 못했다. 배포 스크립트에서 작업 XML을 먼저 백업하고 POS 자동 실행 관련 작업을 하나의 `IgnoreNew` 작업으로 교체하도록 준비한다.
- 금고: `PrinterTest.OpenCashDrawer`의 SRP-350III DLE DC4 펄스와 Windows RAW `OpenPrinter`/`WritePrinter` 코드는 수정 전후 동일하다. 기본 `appsettings.json`의 프린터 이름이 POS 배포 설정과 달랐고, 이를 `BIXOLON SRP-350III`로 정정했다. 프린터 열거는 실행 환경 권한 오류로 확인되지 않아 실물 프린터 존재 및 금고 동작은 미검증이다.
- 진행 중: HTTPS-only Edge launcher의 낡은 전용 프로필 정리, 작업 백업/복구 및 단일 등록, 기존 설정을 보존하는 Release 적용 패키지 생성.
- 검증 계획: PowerShell AST 구문 검사, Release build/publish, `ReceiptRenderChecks`, JSON/Origin 검증, 배포 실행 파일로 Agent를 시작해 5168 응답 및 Edge 미실행 확인. 실물 영수증/금고와 POS PC의 실제 작업 교체는 해당 PC/프린터가 없어 미검증으로 구분한다.
### 2026-11-02 — Agent/POS 수정 및 Release 배포 결과

- 수정: 기본 Agent `appsettings.json`의 프린터 이름을 `BIXOLON SRP-350III`로 정정했다. 기존 네 개 Origin 항목은 보존했다. POS용 배포 설정도 같은 모델명과 HTTPS Origin을 가진다.
- POS 실행: `start-pos-kiosk.ps1`은 전용 Edge 프로필만 조회한다. 실행 중 프로필이 이미 HTTPS kiosk 설정이면 중복 실행하지 않고, 오래된 URL/비-kiosk 구성이라면 그 전용 프로필 프로세스만 종료한 뒤 HTTPS kiosk로 교체한다. 일반 Edge 프로세스는 건드리지 않는다.
- 구형 경로: `update-and-start-pos.ps1`의 Chrome `--app=http://localhost:3000/pos` 실행 코드를 제거하고 POS Edge kiosk launcher를 호출하도록 변경했다. Device Agent의 `Program.cs` 시작 시 Edge 호출은 이미 제거된 상태임을 확인했다. `EnsureStarted` 런타임 호출은 없고 `/pos/exit` 전용 프로필 종료 동작은 유지한다.
- 작업 스케줄러: 등록 스크립트는 TDK POS 자동 실행 후보들의 XML 백업 후 구형/중복 작업을 제거하고 `TDK POS Auto Start` 하나를 현재 사용자 로그온, `IgnoreNew`, 12초 지연, HTTPS 전용 launcher로 등록한다. XML 복구 스크립트와 사용자용 적용 스크립트를 추가했다.
- Release `win-x64` build: PASS, 경고 0 / 오류 0. `ReceiptRenderChecks`: PASS. Self-contained `dotnet publish`: PASS.
- 배포 폴더: `배포/TDK-POS_Printer/DeviceAgent-repair-20261102`. EXE, 정정된 기본 설정, POS kiosk/task 교체 스크립트, 설정 보존형 적용 스크립트 및 복구 안내를 포함한다.
- 최신 publish 실행 시험: 현재 5168 포트는 기존 프로세스가 점유해 종료하지 않았다. 대신 별도 5169 테스트 포트의 개발 모드로 새 publish Agent를 직접 시작해 `/` HTTP 200을 확인했다. 실행 전후 새 Edge 프로세스 0개였고 시험 Agent는 종료했다.
- 미검증: 작업 스케줄러 조회가 이 환경에서 CIM 오류를 반환해 POS PC에 현재 몇 개의 작업이 등록됐는지 직접 확인하거나 실제 교체할 수 없었다. 프린터 열거도 권한 거부로 막혀 영수증 실출력 및 금고 개방은 검증하지 않았다. ADM/KDS 실기기 회귀도 수행하지 않았다.
- 상태: 코드·빌드·publish·Agent 분리 검증 PASS. POS PC의 작업 교체와 실물 프린터/금고 확인은 TODO.
### 2026-11-02 final Device Agent/POS package audit
- PowerShell parser validation: PASS for repair, POS launcher, task registration, task restore, and legacy updater scripts.
- Repair package scripts were compared with source copies; hashes match. The package contains no test build artifacts.
- Static source audit: no Device Agent startup callback or EnsureStarted reference remains. The only Agent Edge references inspect/stop the dedicated profile for `/pos/exit`; `Program.cs` Process.Start is the Windows shutdown path.
- POS launcher is HTTPS-only (`https://tdkon.myasustor.com/tdkpos`), identifies only the dedicated Edge profile, replaces stale instances in that profile, and the task uses IgnoreNew.
- Actual POS PC scheduled-task inventory/replacement and physical receipt/cash-drawer checks remain TODO because this environment could not query the target PC task scheduler or printer. Do not mark deployment/hardware validation PASS until checked on that PC.

## 2026-11-02 TDKPOS PWA identity isolation

- Root cause confirmed from rendered local server HTML: `/tdkpos` redirected to `/tdkpos/login`, whose `<link rel="manifest">` originally pointed to `/manifest.webmanifest`. The POS alias rewrites to the shared `/login` route, and neither that route nor the POS layout declared a manifest; root metadata therefore depended on the external-surface request header. On the public host, the root manifest defaults to ADM, so Edge could install TDKADM from the POS login page.
- Added one shared POS metadata object and attached it to the POS `/login` route layout and `/pos` application layout. Both now explicitly publish `/tdkpos/manifest.webmanifest` and POS-specific app names/icons. Root metadata, ADM layout, ADM manifest route, proxy rules, auth, and Device Agent were not changed.
- Live local HTTP verification after hot reload: `/tdkpos` and `/tdkpos/login` render `rel="manifest" href="/tdkpos/manifest.webmanifest"`; `/tdkadm` retains its prior root manifest link. POS manifest returns HTTP 200, application/manifest+json, TDKON POS / TDKPOS, id/start_url/scope `/tdkpos`, and POS icons. ADM manifest endpoint returns HTTP 200 with TDKON ADM, id/start_url/scope `/tdkadm`, and ADM icons. POS and ADM identities are distinct. All referenced icon HEAD requests returned HTTP 200 image/png.
- Validation in a sanitized temporary source copy: production build PASS (existing unrelated menu-image-storage tracing warnings); TypeScript PASS; changed-file ESLint PASS; app-manifest tests 4/4 PASS. Full repository ESLint remains FAIL from 33 pre-existing errors and 5 warnings in unrelated files; none are in the files changed for this task.
- Public HTTPS host could not be reached from this environment, and Edge installation UI was not exercised. Local rendered HTML and both app manifest routes were verified against the running development server.

## 2026-11-02 TDKKDS Android PWA fullscreen

- Confirmed the KDS page renders `rel="manifest" href="/tdkkds/kds.webmanifest"`. The active manifest is the route handler at `src/app/tdkkds/kds.webmanifest/route.ts`; the older `public/kds.webmanifest` is not linked by the KDS page and remains untouched.
- Added a KDS-only display-options helper and applied `display: fullscreen`, `display_override: [fullscreen, standalone]`, and `orientation: landscape` to the active KDS response. Existing KDS name, id, start URL, scope, colors, and icons remain unchanged. POS and ADM manifest endpoints still return standalone, their own IDs/scopes/icons, and were not modified.
- Verified live local HTML and manifest responses: KDS HTML points to the KDS route; KDS, POS, and ADM manifests returned HTTP 200 with distinct identities; KDS icons returned HTTP 200 image/png. No Service Worker or Workbox registration was found in `src`, `public`, package.json, or Next config. The KDS response retains `Cache-Control: no-store`.
- Validation: TypeScript and production build PASS in an isolated source copy; changed-file ESLint PASS; manifest tests 5/5 PASS. Build reports two pre-existing menu-image-storage tracing warnings.
- Android device/UI validation is TODO. Manifest requests fullscreen and landscape, but Android status and navigation bars remain browser/device controlled. Recommend uninstalling the existing KDS PWA and reinstalling from `https://tdkon.myasustor.com/tdkkds` for deterministic adoption of the display/orientation change; Chrome may update installed manifests later, but rollout timing is browser-managed.

## 2026-11-02 TDKPOS receipt / Device Agent diagnosis

- Traced checkout completion to receipt setting lookup, `/api/sales`, and Device Agent `/api/printer/document` (legacy `/api/printer/receipt` fallback); account-transfer payments additionally call `/api/account-transfer-notice` before local printing.
- Code-level 403 source found for account-transfer notice: `/api/account-transfer-notice` was absent from `isExternalPosPath`, so the public-host proxy returned plain-text `Forbidden` before the existing authenticated route ran. The client called `response.json()` unconditionally, producing the reported JSON parse error. Added this endpoint to the existing verified POS ingress policy; the route's employee/session checks remain unchanged. A live production Network capture was unavailable, so the exact failed request from the physical POS is not independently confirmed; if this was a non-transfer payment, use the improved error details to identify its endpoint.
- POS response handling now reports endpoint, stage, HTTP status, and a bounded response body for non-JSON failures in checkout, receipt preparation, transfer-notice preparation, auto-print settings, and local Device Agent printing. No credentials or token values are logged. Device Agent request origin policy, CORS, localhost binding, printer configuration, raw output, cash drawer API, and POS Edge lifecycle were not changed.
- Changed files: `src/lib/host-access.ts`, `src/lib/host-access.test.mjs`, `src/lib/api-response.ts`, `src/lib/api-response.test.mjs`, `src/lib/receipt-print.ts`, `src/lib/account-transfer-notice.ts`, `src/lib/device-printer.ts`, `src/app/pos/PaymentModal.tsx`.
- Validation in a sanitized temporary source copy: TypeScript PASS; changed library ESLint PASS; endpoint/response tests 10/10 PASS; production build PASS. Build continues to emit two existing menu-image-storage tracing warnings. PaymentModal ESLint reports an existing unrelated `Date.now()` render purity finding at line 427; this work did not alter that line. The repository's direct `tsc` run was also affected by stale `.next/dev/types`; clean-copy TypeScript and Next production build passed.
- Hardware / runtime validation TODO: this environment cannot access the actual POS PC's localhost Device Agent, installed `appsettings.json`, BIXOLON SRP-350III, cash drawer, public NAS server, or Chrome Network panel. No Device Agent Release publish was performed because no Agent-side defect was confirmed and changing its deployment package would not address the code-proven proxy route omission. Deploy the POS app change, then verify a normal payment, account-transfer notice, local Agent HTTP status/body, paper output, and cash-drawer operation on the POS PC. If a non-transfer receipt still fails, capture the diagnostic endpoint/status/body to distinguish app proxy, ingress, local Agent Origin, and printer-stage failure.

## 2026-11-02 TDKPOS payment CashBox control

- Added a transparent text-only `CashBox` touch target above “총 결제금액” in the payment center column. It has no fill, border, or shadow, uses a 44px minimum hit height, and remains enabled independently of payment busy/completed state. An in-flight ref blocks rapid duplicate requests; failures display beside the control without changing payment state.
- Reused the existing `/cash-drawer/open` API through `openCashDrawer()`; no Device Agent endpoint or cash command was changed. The shared helper now distinguishes localhost Agent connection/CORS failure, 5-second timeout, and HTTP/command errors, safely reading the Agent's JSON error or a bounded non-JSON response.
- Changed files: `src/app/pos/PaymentModal.tsx`, `src/lib/cash-drawer.ts`.
- Validation in the sanitized temporary source copy: TypeScript PASS; cash drawer response tests 4/4 PASS; targeted ESLint PASS (the unrelated existing PaymentModal `Date.now()` render-purity rule was disabled for that file during this scoped lint); production build PASS with two existing menu-image-storage tracing warnings.
- Not verified on a physical POS touchscreen or BIXOLON SRP-350III/cash drawer. The actual API command/hardware response and touch usability still require on-site confirmation. The existing Dev Agent project was not modified.

## 2026-11-02 CashBox alignment adjustment

- Applied `-translate-y-2` to the CashBox control only. This moves the label and its unchanged 44px+ hit target upward by 8px while leaving the control's layout slot, total-payment title/amount, and the rest of the three-column layout in place.
- TypeScript and focused ESLint passed in the sanitized validation copy. The red-line screenshot was not available in this message context, so pixel-level alignment against that reference and PC/tablet visual confirmation remain unverified.

## 2026-11-02 POS customer selector balance switch

- Added a second right-panel switch below 거래관리 using the same 52px row height and 76×40px ON/OFF control; the two controls are separated by 6px. The balance switch is disabled when 거래관리 is OFF, and switching 거래관리 OFF resets balance display to OFF.
- When balance is ON, customer rows show formatted trade balance in place of phone number; when OFF, existing phone display and selection behavior are retained. The user clarified that POS scope is balance display plus normal customer selection, so no ADM-only ledger management UI was exposed in POS.
- Adding the switch reduces the logo's flexible spacer, moving the centered logo downward without changing its size/color or the right panel's outer layout. Recent/name/phone/sort controls and left customer list were not changed.
- TypeScript and focused ESLint passed in the sanitized validation copy. No screenshot was supplied in this turn and no authenticated browser screenshot was available; exact visual screenshot confirmation and PC/tablet appearance remain unverified.

## 2026-11-02 POS customer balance ledger dialog

- CustomerSelectDialog의 기존 거래관리/잔액 스위치 상태를 그대로 사용한다. 거래관리 ON + 잔액 ON일 때 고객 행을 누르면 POS 잔액 창이 열리고, 잔액 OFF에서는 기존 고객 선택 콜백을 유지한다. 스위치 디자인과 위치는 변경하지 않았다.
- Added a read-only POS ledger dialog with the ADM title “거래관리”, date presets (전체/최근 90일/최근 30일/당월), print action, transaction list, and current balance. It uses the existing ledger GET API response and server-calculated running balances; POS does not calculate or mutate ledger values.
- Transaction rows open the existing ADM CustomerTradeDetailModal. The ledger and detail GET endpoints now permit authenticated POS sessions as well as existing ADM sessions. Ledger POST remains behind requireAdminAccess and the ADM member check; no POS write access was added.
- Added print layout styles for the POS dialog. No database or business data was changed.
- Targeted ESLint: PASS. TypeScript: PASS in the isolated validation copy. The repository-root `tsc --noEmit` remains blocked by stale mixed `.next/dev/types` and production route types (`/login` is rejected by the generated `LayoutRoutes` type); no application source change was made for that generated-artifact conflict. Production build and authenticated browser/print verification were not run. Visual and runtime checks remain pending.

## 2026-11-02 POS customer balance toolbar alignment

- Moved the existing print button after the four date presets, with an 84px spacer (reduced to 48px on narrow viewports), and moved the existing current-balance summary to the toolbar's far right. Kept amount formatting and type size/weight/color unchanged; removed its former bottom placement.
- The toolbar remains a single non-wrapping row; narrow layouts can scroll horizontally rather than overlap. Table markup, date filtering, print action, and balance calculation were not changed.
- CustomerBalanceDialog targeted ESLint: PASS. TypeScript in the isolated validation copy: PASS. Actual Chrome screenshot/print preview was not available in this environment, so visual confirmation remains TODO.

## 2026-11-02 POS customer balance ledger printer output

- Replaced browser `window.print()` with the existing `sendPrintDocument()` path to Device Agent `/api/printer/document`. The request contains only per-transaction row commands and the required final cut command; it does not call the cash-drawer API or the legacy receipt endpoint. Printer settings, CORS/origin checks, and Device Agent source/config remain unchanged.
- Added a printer-width-aware document builder using the Device Agent's 504px raster width with 8px margins on each side (488px printable width), 12px Malgun Gothic canvas measurement, dynamically allocated fixed date/amount/balance columns, and grapheme-safe `..` clipping for descriptions. Printing uses exactly the current visible entry array and preserves its order; large ledgers are sent sequentially in batches under the Agent's 250-command limit.
- Output errors are surfaced by category: Device Agent connection, Agent/printer response, request, and document-generation errors. No transaction or balance data is changed.
- Targeted ESLint: PASS; isolated TypeScript check: PASS; customer-balance printer unit tests: 5/5 PASS; existing cash-drawer tests: 4/4 PASS; isolated Next production build: PASS (two existing menu-image-storage tracing warnings). Existing Device Agent Windows GDI renderer accepted and rasterized a Korean/long-description/wide-amount sample document at 504px; the sample rendered exactly three transaction rows on three text lines, and the existing receipt render cases passed.
- Actual BIXOLON SRP-350III physical printing and Agent response on the POS PC remain unverified. The sample width estimate passed the existing Windows GDI raster renderer without wrapping; the production browser canvas measurement and the real printer still need on-site confirmation before marking hardware output PASS.

## 2026-11-02 POS customer balance ledger print format finalization

- Updated the ledger printer layout to the standard receipt body size (24px Malgun Gothic) and the Device Agent's 488px printable width. Standard receipt store header/logo and customer-title position are reused through `buildCustomerLedgerHeader`; the customer name replaces the ordinary receipt title. A POS-session-protected read-only route supplies the existing store information and receipt logo. No DB or Agent changes were made.
- The visible period-filtered rows are printed in their existing order. Date is `YY/MM/DD`; amount and running balance use comma formatting, outflows/negative balances keep `-`, and each transaction is exactly one 24px row. The description column takes the remaining width and clips on grapheme boundaries with `..`. The last receipt section shows the current full-history balance in bold, then a separator and cut. It is not recalculated from filtered rows.
- Initial Windows GDI raster inspection showed the final date digit wrapping with the browser canvas width estimate. Increased only the reserved date column margin, regenerated the fixture and re-rendered it; all three sample ledger entries now occupy one raster line each at the standard font size, including `-9,999,999` and `9,999,999`. Long Korean and mixed English descriptions clip without wrapping.
- Verification: targeted ESLint PASS; TypeScript PASS after the production build regenerated route types (the earlier root tsc invocation hit stale mixed `.next/dev/types`); customer-ledger print tests 5/5 PASS; Next production build PASS with two existing `menu-image-storage.ts` tracing warnings; Device Agent GDI document-render validation PASS. No physical BIXOLON SRP-350III or POS browser/Agent was available, so actual paper output and on-device canvas/GDI equivalence remain unverified.
- No authentication, receipt-sale, cash drawer, balance calculation, transaction data, Device Agent, or database schema logic was changed. Status: code and local render validation PASS; physical printer validation TODO.

## 2026-11-02 POS customer ledger receipt two-line format

- Changed each filtered ledger transaction to exactly two 24px body rows: `YY/MM/DD  내용`, then a date-width indent followed by right-aligned signed amount and transaction balance. Description uses the full first-line remainder and is clipped with `..` only when required. Input order and ADM-calculated running balances are preserved.
- The standard receipt-style header now includes the selected customer name in the receipt-title position and the chosen period label (전체/최근 90일/최근 30일/당월). The final section is separator → bold actual current balance → one feed line → existing Device Agent cut command. Device Agent's `BuildDocumentCommand` adds no extra feed for cut, so no duplicate/extra feed was introduced.
- Verification: TypeScript PASS, targeted ESLint PASS, ledger print unit tests 5/5 PASS, Production Build PASS (two pre-existing menu-image-storage tracing warnings), Windows Device Agent GDI document renderer PASS. GDI sample includes Korean and mixed English descriptions, deposits, withdrawals, maximum-format values, negative balance, selected period, and final balance/feed/cut sequence. No physical printer or live POS session was available; paper output and actual Device Agent hardware response remain TODO.
- No DB, balance calculation, ADM transaction data, regular receipt printing, cash drawer, or Agent security/API changes. Status: implementation and local rendering PASS; physical printer validation TODO.

## 2026-11-02 POS customer ledger receipt truncation and cut-position follow-up

- Root cause confirmed in document batching: the Agent limit is 250 commands; the final document fits 119 two-line trades plus header/footer, while a no-footer document fits 121 trades. The previous loop always consumed 121 when the remainder was just above 119. At 120 trades it sent all trades on a cut document, then emitted a separate header/footer-only document; at other boundary counts it could similarly separate the ending trade from the balance or create a nearly empty extra slip. The transaction commands were generated, but the final balance was detached from the ledger and could appear absent to the operator.
- Fixed batching to calculate the minimum document count and balance batches while preserving each transaction's two commands together. The final document always contains the last trade's two rows, current-balance row, two feed lines, and final cut. Added boundary tests for 119/120/121/240/241/242 transactions and exact row counts.
- Confirmed no async cut race: POS awaits each `sendPrintDocument`; Device Agent validates one final cut, constructs raster and cut bytes in order, checks `WritePrinter` wrote the full buffer, and only then returns the request response. Agent cut command adds no feed of its own. The customer-ledger footer now emits `feed(2)` immediately before the existing cut; regular receipts and Agent code remain unchanged.
- Verification: TypeScript PASS, targeted ESLint PASS, customer ledger tests 6/6 PASS, Next production build PASS (two existing `menu-image-storage.ts` tracing warnings), Device Agent GDI render PASS with final balance + two feed lines + final cut. Actual ledger row count at the POS and physical BIXOLON paper result were not available in this environment; hardware output remains TODO.
- No database, trade data, balance calculation, general receipt, account-transfer notice, cash drawer, Device Agent, or authentication changes.

## 2026-11-02 POS customer ledger print Agent-free revision

- Per the follow-up requirement, removed the new Agent batch route and batch RAW builder. `Program.cs` retains only the unrelated pre-existing POS auto-start removal; `PosPrintDocument.cs` and its render test are restored to their pre-batch contents. No receipt, cash drawer, printer configuration, or Origin code was changed for ledger printing.
- The ledger is now sent by TDKON as one `PrintDocument` to the existing `/api/printer/document` API through `sendPrintDocument()`. The document contains all visible transactions, current balance, `feed(2)`, and one final cut. POS checks displayed and generated transaction counts and verifies that sequence before making the request.
- Existing Agent contract: `/api/printer/document` accepts one document with at most 250 commands, and validation requires exactly one cut at the final command. With the current 7 header and 4 footer commands and two commands per trade, a single request supports at most 119 transactions. Larger ledgers are rejected before printing rather than split into multiple jobs.
- Local development-machine Agent probe: `GET /` returned HTTP 200; `OPTIONS /api/printer/document` returned 204 with the configured public Origin, POST/Content-Type and Private Network headers; `OPTIONS /api/printer/document/batch` returned 404; an intentionally invalid empty POST to the existing document endpoint returned 400 validation JSON without creating a print job. This confirms that the Agent currently running on this development machine does not have the batch route. The actual POS PC Agent was not inspected.
- Validation after this revision: TypeScript PASS; targeted ESLint PASS; customer ledger tests 6/6 PASS; Next production build PASS with two existing `menu-image-storage.ts` tracing warnings; Agent Release build from restored source PASS (0 warnings/errors). The generated Agent DLL was not retained or deployed. Actual Chrome-to-POS-Agent printing and BIXOLON paper output remain unverified. Deploy the TDKON update only; no Agent update is required for this structure.

## 2026-11-02 KDS 찌개 첨가 그룹 표시

- ADM 메뉴 편집은 `찌개 첨가`를 `ADDON`으로 저장하고 메뉴 API/페이지는 `kds_kind`, `kds_group_key`를 읽고 쓰는 것을 소스에서 확인했다. KDS는 `materializeOrder()`에서 그 값을 주문 작업 스냅샷으로 저장하며 `INSERT IGNORE`로 이미 만들어진 작업을 다시 구성하지 않는다. 따라서 분류 변경 전 생성된 대기 주문은 예전 독립 작업으로 남을 수 있었다. 개발 DB 연결은 읽기 전용 확인 시 `EACCES`로 거부되어 특정 메뉴의 실제 저장값은 검증하지 못했다.
- KDS 응답에 현재 메뉴의 분류와 그룹키를 포함하고, 기존 스냅샷이 SOLO인 ADDON 작업은 동일 세션·동일 주문·동일 조리 그룹 및 일치하는 조리 상태를 가진 찌개 작업 하나가 명확할 때만 화면/동작 행에서 함께 묶도록 했다. 이 경우 행의 기존 상태 버튼이 두 작업 ID를 함께 처리한다. 불명확하거나 조리 상태가 다르면 독립 작업으로 남겨 누락을 방지한다.
- 새 작업 구성에서 그룹키가 있는 ADDON은 정확히 같은 POT 그룹에 연결한다. 그룹키가 비어 있으면 기본 POT 그룹, 또는 유일한 찌개 그룹에만 연결한다. 여러 그룹 중 어느 것인지 불명확하면 첨가를 독립 작업으로 유지한다. 메뉴명 문자열로 분류하지 않는다.
- 가로 상세 표시의 구분자를 쉼표에서 공백으로 바꿔 `꽁치김치찌개 흑돼지추가 두부추가`처럼 같은 두 번째 줄에 이어 붙인다. 별도 카드 디자인과 조리 상태 제어 규칙은 유지했다. 표시 박스 그룹 기준에 주문 ID도 추가해 같은 테이블의 서로 다른 주문을 합치지 않는다.
- 검증: KDS 모델/그룹핑 테스트 69/69 PASS, `tsc --noEmit` PASS, 수정 파일 ESLint 오류 0 (기존 경고 2건), `npm run build` PASS (기존 `menu-image-storage.ts` 동적 파일 접근 경고 2건). 실제 개발 DB 질의와 Chrome/KDS 실기기 화면 검증은 접근 권한 및 실행 서버 부재로 미수행이며 PASS로 표시하지 않는다. DB 및 주문 데이터 변경은 없다.
- 그룹으로 표시되는 분류 변경 전 첨가 작업은 테이블 시작·선택 냄비 완료 API도 같은 주문 ID, POT 그룹키, 현재 `ADDON` 분류, 조리상태를 서버에서 재검증하며 해당 task ID들을 일괄 처리한다. 기존 3초 시작 취소는 서버의 동일 batch ID/task ID 경로를 유지한다.
- Project-wide ESLint excluding `.pos-runtime/**` was attempted and exits with pre-existing errors in unrelated migration scripts, admin/customer screens, POS files, and existing test files (33 errors / 5 warnings). ESLint on the changed KDS files exits 0 with two pre-existing warnings; no new changed-file errors were reported.
## 2026-11-03 TDKHOS 1차 개발 계획 및 선행 조사

### 목표

- `/tdkhos` 직원용 모바일 HOS를 공통 직원 인증과 HOS 권한 검사에 연결한다.
- 기존 테이블 배치, 주문 세션, 메뉴·옵션 가격 검증, 주문 취소 트랜잭션을 재사용한다.
- POS/ADM/KDS와 Device Agent 업무 기능을 변경하지 않고, QR 대기 주문은 실제 승인 API가 있는 경우에만 연동한다.

### 현재 조사 결과

- HOS 전용 화면 경로는 아직 없다. `src/proxy.ts` 및 `src/lib/host-access.ts`의 외부 별칭은 POS/ADM/KDS만 매핑한다.
- `src/lib/program-trust.ts`에는 HOS 권한 열, 토큰 프로그램 식별자, `tdk_hos_trust` 쿠키가 정의되어 있다. `trustStatus()`는 HOS 직원/접근 권한 조회 분기가 없고, PIN 로그인과 임시 비밀번호 API는 HOS를 명시적으로 거부한다.
- `staff_sessions.session_type` 스키마 ENUM은 `POS`, `ADMIN`, `KDS`만 허용한다. HOS 세션을 정확히 격리하려면 DB ENUM 변경 마이그레이션이 필요하며, 본 작업에서 DB에 적용하지 않는다.
- POS 테이블/주문 API는 기존 세션 및 트랜잭션 검증을 제공하지만 POS 전용 세션 가드를 사용한다. HOS에 필요한 API만 HOS 세션을 허용하도록 범위를 한정해야 한다.
- POS 화면은 `qr_orders`를 조회하지만 프로젝트에서 고객 QR 주문 접수/승인/거절 API는 확인되지 않았다. QR 데이터를 운영 중 주문처럼 표시하거나 자체 승인 로직을 만들지 않는다.
- HOS 권한은 직원관리 API가 `hos_enabled` 컬럼 존재를 동적으로 확인한다. DB 컬럼이 없는 배포에서는 HOS 로그인을 허용할 수 없다.

### 단계 및 상태

1. 기존 HOS 권한·인증·테이블/주문/취소·QR 경로 조사 — IN_PROGRESS
2. HOS 전용 안전 세션과 공통 로그인 화면 연결; 필요한 session_type ENUM 마이그레이션 SQL은 별도 작성, DB 적용 금지 — TODO
3. 모바일 테이블 배치·세션 미수금·주문 상세 조회 API 및 화면 — TODO
4. POS 트랜잭션 검증을 재사용하는 HOS 추가 주문 staging/단일 전송 — TODO
5. 기존 주문 취소 API의 부분 수량 취소 준비 및 단일 전송 — TODO
6. QR API 존재 재조사 및 미구현 상태/통합 지점 문서화 — TODO
7. 타입 검사, ESLint, 관련 테스트, production build, 회귀 확인 — TODO

### 안전 조건

- 운영 DB 접근/수정, 마이그레이션 실행, 직원 인증정보/권한 변경, Device Agent 수정은 하지 않는다.
- 개발 DB 연결/실제 브라우저 검증은 별도 가능 여부를 확인하고, 수행하지 못한 항목은 PASS로 기록하지 않는다.
- HOS API는 매 요청에서 HOS 전용 세션, 직원 활성/미퇴사 상태, `hos_enabled` 및 신뢰 토큰을 확인한다.
- 기존 POS API의 인증 범위를 전체적으로 넓히지 않는다. 필요한 주문/취소 진입점만 명시적으로 HOS 세션을 추가 허용한다.
- 완성 가능한 코드 변경과 검증을 진행한 뒤, DB ENUM 마이그레이션이 실제 실행을 막는 경우 배포 전 선행 작업으로 명확히 기록한다.
## 2026-11-03 TDKHOS 1차 구현 결과

### 구현

- 공통 `ProgramTrustGate`에 HOS ID 상태 조회, 마스터 비밀번호 등록/인증, HOS 신뢰 토큰, 개인 PIN 절차를 연결했다.
- `/tdkhos` 모바일 로그인 및 테이블 화면을 추가했다. 테이블/주문 자료는 기존 POS 테이블 세션·주문·메뉴 카탈로그를 사용하며 별도 HOS 주문 테이블은 만들지 않았다.
- HOS 전용 API에서 직원 활성·퇴사 상태, `hos_enabled`, HOS 신뢰 토큰 및 HOS 세션을 확인한다. 직원 세션 유형에 HOS를 추가하는 TEST/운영용 SQL을 작성했지만 어느 DB에도 적용하지 않았다.
- 주문 추가는 기존 테이블 세션 및 주문 API를 통해 전송하고, 취소는 기존 배치 취소 API를 사용한다. 전체 주문 취소에는 현재 HOS 직원의 PIN 재확인을 적용했다.
- 기존 QR 대기 주문 API 또는 승인 흐름을 확인하지 못해 QR 주문을 임의로 표시하거나 승인하지 않는다. 화면은 QR 미연동 상태를 명시한다.
- HOS를 HTTPS ingress 및 외부 경로 별칭에 추가했다. Device Agent, POS/ADM/KDS 업무 동작은 의도적으로 변경하지 않았다.

### 변경 파일

- 신규: `src/app/hos/**`, `src/app/api/hos/**`, `src/lib/hos-auth.ts`
- 공통 인증/세션/접근 제어 연결: `src/db/schema.ts`, `src/lib/program-trust-routes.ts`, `src/app/api/admin-center/trust/initial-master/status/route.ts`, `src/app/api/program-trust/master-recovery/register-initial/route.ts`, `src/app/api/program-trust/pin/route.ts`, `src/components/ProgramTrustGate.tsx`
- 기존 주문 API의 HOS 세션 허용: `src/app/api/table-sessions/route.ts`, `src/app/api/table-sessions/[sessionId]/orders/route.ts`, `src/app/api/order-items/cancellations/batch/route.ts`
- 경로 및 ingress: `src/lib/host-access.ts`, `src/proxy.ts`, `src/app/layout.tsx`
- 테스트: `src/lib/host-access.test.mjs`
- 별도 DB 변경 스크립트: `db-migrations/20261103_hos_staff_sessions_test.sql`, `db-migrations/20261103_hos_staff_sessions_production.sql`

### 검증 및 제한

- TypeScript: PASS (`npx tsc --noEmit --pretty false`)
- 변경 파일 ESLint: PASS (오류/경고 없음)
- Host 접근 테스트: PASS 7/7
- Next.js production build: PASS. 기존 `src/lib/menu-image-storage.ts` 동적 파일 접근 관련 경고 2건은 남아 있다.
- 소스 복구 체크포인트: `checkpoints/20261103-tdkhos-v1-source.zip`
- 실제 DB 연결, migration 실행, Chrome/태블릿 로그인과 주문 전송, 실물 QR 흐름은 검증하지 않았다. TEST/운영 DB와 직원·주문 데이터는 변경하지 않았다. HOS 세션 ENUM migration은 배포 전 대상 스키마를 확인한 뒤 TEST DB에서 먼저 검증해야 한다.

## 2026-11-03 TDKHOS 2차 개발 DB Migration 및 통합 검증 결과

### 개발 DB 구조 및 Migration

- `.env.local`의 대상은 `TDK_POS_TEST`였고 실제 연결 후 `SELECT DATABASE()`도 `TDK_POS_TEST`를 반환했다. 서버는 MariaDB 10.11.18, 테이블은 InnoDB다. 운영 DB에는 접속하지 않았다.
- `staff_sessions.session_type`은 이미 `ENUM('POS','ADMIN','KDS','HOS')`였다. 이에 `20261103_hos_staff_sessions_test.sql`의 ALTER는 실행하지 않았다. 현재 세션 186행 및 POS/ADM/KDS 세션 분포를 확인했다.
- HOS 로그인에 필요한 `staff.hos_enabled`는 개발 DB에 없었다. 기존 `staff_common_pin_hos_test.sql`의 HOS 컬럼 추가를 검토하고 사전 구조/행 수 복구 지점을 `.codex-backups/20261103-hos2-devdb-preflight.json`에 기록했다. 적용 시도는 `ER_TABLEACCESS_DENIED_ERROR`로 거부되었다. 권한 조회에서 계정에는 `TDK_POS_TEST`의 ALTER 권한이 없었으므로 우회하지 않고 중단했다.
- 적용 전후 재확인: `staff.hos_enabled` 없음, `staff` 2행, `staff_sessions` 186행, `session_type` ENUM 정의 동일. DB 데이터나 스키마 변경은 완료되지 않았다. `hos_enabled` 누락 때문에 개발 DB에서 HOS 권한 직원 수/마스터 비밀번호·PIN 준비 상태를 판정할 수 없다.

### 화면 및 API 점검

- 임시 로컬 개발 서버에서 `/tdkhos`, `/tdkpos`, `/tdkadm`, `/tdkkds` 페이지 요청은 HTTP 200이었다.
- HOS 세션 쿠키 없는 요청은 `/api/hos/tables`, `/api/hos/menu-catalog`, `/api/hos/tables/1`에서 각각 HTTP 401을 반환했다. `/api/hos/auth/trust`의 로그인 전 상태 요청은 HTTP 200이었다.
- 실제 직원 마스터 비밀번호/PIN 로그인, HOS 허용/거부 직원 분기, HOS 세션 발급·로그아웃은 검증하지 않았다. 권한 컬럼과 DB ALTER 권한이 없고, 실제 인증정보를 대신 입력하지 않았다.
- 테이블 배치/금액, 추가 주문·KDS 반영, 취소·부분 수량, 취소 해제, 중복 전송, 실패 후 초안 보존은 실제 DB 주문을 쓰지 않아 미검증이다. POS·ADM·KDS 회귀는 페이지 응답만 확인했고 실제 로그인/업무 API 회귀는 미검증이다.
- QR 참조를 재조사했다. POS 화면은 `qr_orders`와 `qr_sessions`를 조인해 기존 QR 주문 표식/언어를 표시하고, 관리 결제 정리 코드가 연결된 주문 ID를 초기화한다. 고객 주문 API로 검색된 `/api/customers/order`는 고객 정렬용 PATCH다. QR 주문 접수·승인·거절 서버 API는 찾지 못해 HOS에는 연동하지 않았다.

### 코드 검사

- TypeScript: PASS (`npx tsc --noEmit --pretty false`)
- HOS 및 관련 인증/세션/API 파일 ESLint: PASS (오류/경고 없음)
- 테이블 금액/세션/접근 관련 테스트: PASS 17/17
- Next.js production build: PASS. 기존 `menu-image-storage.ts` 동적 파일 접근 경고 2건은 유지됨.
- 주문 추가·취소 API 통합 테스트 및 실제 모바일/Chrome/태블릿 검증: 미수행. 권한 migration이 막혀 안전한 인증 세션으로 검증할 수 없었다.

### 다음 절차

1. DB 관리자가 승인된 경로로 `TDK_POS_TEST.staff`에 `hos_enabled TINYINT NOT NULL DEFAULT 0`를 추가한다. 기존 직원 권한은 자동으로 켜지지 않도록 유지한다.
2. 개발 DB에서 컬럼 정의와 기존 직원 권한 기본값을 읽기 전용으로 검증한 뒤, 격리된 HOS 테스트 직원/테이블로 인증 및 주문·취소 통합 검증을 진행한다.
3. POS·KDS 영향 및 TEST 회귀 결과를 확인한다. 운영 DB/NAS migration 또는 배포는 별도 승인·작업으로 남긴다.

- DB 사전 복구 지점: `.codex-backups/20261103-hos2-devdb-preflight.json` (DDL/행 수만 포함; 인증 해시·직원 ID 없음)
- 구현 소스 체크포인트: `checkpoints/20261103-tdkhos-v1-source.zip`
- 결론: 개발 DB의 HOS 세션 ENUM은 이미 준비됐으나 권한 컬럼 migration이 DB grant에 의해 차단되어, HOS 통합 검증은 BLOCKED다. 운영 환경은 변경하지 않았다.

## 2026-11-03 TDKHOS DB 권한 재확인 및 DBA 절차

- 재확인한 실제 DB는 `TDK_POS_TEST` (MariaDB 10.11.18)이다. 접속 계정은 `tdk_pos@%`이며 해당 DB grant는 `SELECT, INSERT, UPDATE, DELETE`로 `ALTER`가 없다. 운영 DB에는 접속하지 않았다.
- `staff`에는 공통 `employee_pin_hash`가 있으나 `hos_enabled`는 없다. `staff`는 2행(활성·미퇴사 2명)이다. 직원 ID, 이름, 인증 해시 값은 확인/기록하지 않았다.
- `staff_sessions.session_type`은 이미 `ENUM('POS','ADMIN','KDS','HOS')`; 186행이다. 이 정의는 변경하지 않는다.
- HOS 컬럼 추가는 DBA 권한 오류로 거부된 상태이며 재시도하지 않았다. `hos_enabled`가 없으므로 직원별 HOS 권한 부여와 인증/주문 통합 테스트는 계속 중단한다.
- DBA용 최소 SQL을 `db-migrations/20261103_hos_enabled_column_test_admin.sql`로 작성했다. 이 파일은 `TDK_POS_TEST.staff`에만 `hos_enabled TINYINT NOT NULL DEFAULT 0`를 idempotent하게 추가하며, 기존 직원 모두 HOS OFF로 유지한다. 인증정보나 세션 행은 업데이트하지 않는다.
- 적용 방법: DBA가 개발 DB 관리 클라이언트에서 파일의 Step 1 `SELECT DATABASE()`만 먼저 실행한다. 결과가 반드시 `TDK_POS_TEST`일 때만 Step 2 ALTER를 실행하고, 이어 `SHOW COLUMNS`와 집계 SELECT 결과를 확인한다. 대상 DB가 다르면 파일의 나머지 문장을 실행하지 않는다. 개발 계정에 GRANT하지 않는다. 운영 DB/NAS에는 이 파일을 적용하지 않는다.
- DBA 작업 전까지 DB 변경, 테스트 직원 권한 부여, 로그인 성공 테스트 및 주문 쓰기 통합 테스트를 보류한다. 관리자 작업 후 컬럼/기본값/기존 행 수를 읽기 전용으로 확인한 뒤 격리된 테스트 직원으로 검증을 재개한다.
- 복구 지점: `.codex-backups/20261103-hos2-devdb-preflight.json`; 검증 기록은 이 파일에 포함되어 있다.

## 2026-11-03 TDKHOS 2차 통합 검증 재개 결과

### 개발 DB 구조

- 접속 대상과 `SELECT DATABASE()` 결과는 모두 `TDK_POS_TEST`였다. 운영 DB `TDK_POS`에는 접속하지 않았다.
- `staff.hos_enabled`는 `TINYINT(4) NOT NULL DEFAULT 0`으로 존재한다. 관리자가 추가한 컬럼을 확인했으며 Migration을 다시 실행하지 않았다.
- `staff_sessions.session_type` 정의에 `HOS`가 포함되어 있어 세션 ENUM 변경도 실행하지 않았다.
- 테스트 전후 기존 기준 행 수는 유지됐다: 직원 2, 테이블 12, 테이블 세션 310, 주문 343, 주문 항목 707, 직원 세션 186, HOS 신뢰 토큰 0. 최종 임시 테스트 데이터 cleanup 검사도 PASS했다.

### 격리 계정 인증 및 권한

- 임시 테스트 직원 1명과 전용 테스트 테이블 1개를 `TDK_POS_TEST`에만 만들고, 무작위 마스터 비밀번호와 PIN은 테스트 메모리에서만 사용했다. 실제 직원 인증정보는 조회·변경하지 않았다.
- HOS 마스터 비밀번호 인증과 보안토큰 발급, 최초 공통 PIN 등록, PIN 로그인, 로그아웃 후 재로그인 및 세션 유지가 실제 로컬 API에서 통과했다.
- HOS 전용 신뢰토큰이 없을 때 로그인은 HTTP 403으로 차단됐다. 임시 직원의 HOS 권한을 OFF로 바꿔 확인했을 때 PIN 로그인은 HTTP 403, 보호된 테이블 API는 HTTP 401이었다. 해당 임시 권한은 cleanup으로 제거됐다.
- 같은 임시 직원으로 POS, ADM, KDS의 마스터 인증·프로그램별 신뢰토큰 발급·PIN 로그인 API도 각각 통과했다. 실제 기존 직원 계정은 사용하지 않았다.

### 테이블 및 주문 흐름

- HOS 테이블 배치, 메뉴 카탈로그, 빈 테이블 상세 조회가 통과했다. POS 공용 테이블 API에서도 테스트 테이블이 조회됐다.
- HOS에서 8,000원 메뉴 2개를 전송했고 주문 상세와 테이블 받을 금액 16,000원을 확인했다.
- 2개 중 1개 부분 취소가 통과했다. HOS 주문 상세의 취소 수량/잔여 수량과 받을 금액 8,000원을 확인했다.
- `HosHome`의 전송 중 `sendLock`/`busy` 중복 클릭 차단과 요청 실패 시 오류 표시·잠금 해제는 소스에서 확인했다. 실제 브라우저 연속 클릭 테스트는 하지 않았다.
- KDS 대상 메뉴의 주문 상태(`ACCEPTED`), `kds_visible=1`, `kds_kind=SOLO`를 확인했다. 단, `/api/kitchen`은 기존 대기·조리 KDS 큐 166건(그중 조리 중 7건)을 동기화/정리하는 쓰기 부수효과가 있어 호출하지 않았다. 실제 KDS task 생성 및 KDS 화면 표시 여부는 미검증이다.
- 전송 후 화면이 테이블 목록으로 돌아가는 것과 UI 실패 표시 동작은 코드로 확인했으며 실제 터치 화면은 검증하지 않았다.

### 검사 결과

- TypeScript `npx.cmd tsc --noEmit`: PASS
- HOS 및 인증/주문 API 대상 ESLint: PASS
- 전체 저장소 ESLint는 실행이 프로젝트 내부 `.pos-runtime/chrome-profile/Default/Extensions`까지 스캔하며 지연되어 중단했다. 대상 파일 lint는 별도로 완료했다.
- 인증/제한 관련 자동화 테스트: PASS 15/15
- KDS 모델 관련 자동화 테스트(`node --experimental-strip-types --test`): PASS 43/43
- Next.js production build: PASS. 기존 `menu-image-storage.ts` 동적 파일 접근 경고 2건은 남아 있다.
- Chrome 실행 파일은 설치되어 있으나 기본 프로필 실행은 이미 점유/권한 오류로 실패했다. Playwright/Puppeteer 자동화 패키지와 Android `adb` 연결은 사용할 수 없어 실제 브라우저 로그인 UI 및 모바일 검증은 미수행이다.

### 데이터 정리 및 결론

- 테스트 직원, 프로그램 신뢰 토큰, 직원 세션, 테스트 테이블·주문·부분 취소·관련 KDS task를 제거했고 테스트 전 기준 행 수로 복구됨을 검증했다. 인증 실패 카운터 중 테스트 중 새로 생긴 항목도 정리했다.
- 이번 검증에서는 애플리케이션 인증/주문 소스를 변경하지 않았다. 운영 DB/NAS, Device Agent, 실제 직원 및 운영 주문 데이터는 변경하지 않았다.
- 결론: 개발 DB에서 HOS 인증, 권한 차단, 테이블/주문 추가·부분 취소 및 POS·ADM·KDS 인증 API 회귀는 PASS다. KDS 실시간 task 표시와 실제 브라우저·모바일 UI는 미검증이므로 운영 적용 준비 완료로 판정하지 않는다. 운영 배포 전 격리된 KDS 브라우저/태블릿 확인이 남아 있다.


\r\n

## 2026-11-03 TDKHOS 3차 실제 Chrome 및 POS·KDS 연동 검증

### 검증 환경 및 범위

- 개발 서버는 127.0.0.1:3119에만 바인딩하고 .env.local의 TDK_POS_TEST 연결을 확인했다. 운영 DB/NAS에는 접속하지 않았다.
- Chrome 기본 프로필은 사용하지 않고 별도 임시 프로필을 사용했다. viewport는 390×844 CSS px로 에뮬레이션했다.
- 앱 코드와 Device Agent는 수정하지 않았다. 실제 KDS 공용 큐 API /api/kitchen은 기존 큐를 동기화/정리할 수 있어 호출하지 않았다.

### 실제 Chrome 및 서버 관찰

- /tdkhos 요청이 앱의 /hos 화면으로 라우팅되고 TDK HOS 로그온 화면이 렌더링됐다.
- 테스트 직원에 대해 ID 상태 GET, HOS 최초 상태 POST, HOS 마스터 인증/신뢰토큰 발급 POST, 공통 PIN 등록 POST가 각각 HTTP 200으로 서버 로그에 기록됐다. PIN 등록 뒤 보호된 HOS 테이블 목록 GET도 HTTP 200이었다. 임시 HOS 세션 및 토큰은 검증 종료 후 제거됐다.
- 모바일 viewport에서 임시 테이블의 버튼 높이가 44px 이상이고 테이블/상세 화면의 가로 overflow가 없음을 브라우저 DOM 측정으로 확인했다. 테이블 상세 및 메뉴 카탈로그 GET도 HTTP 200이었다.
- 브라우저 자동화가 메뉴 카탈로그 응답 이후 CDP 프로토콜 예외(Object reference chain is too long)로 중단됐다. 따라서 메뉴 선택, 주문 추가/취소 버튼 상호작용, 전송 실패 화면 유지, 전송 후 배치 복귀는 실제 Chrome에서 미검증이다. 이 자동화 오류를 애플리케이션 오류로 판정하지 않았다.

### POS·KDS 데이터 연동 및 안전성

- 이번 Chrome 세션에서는 주문 POST가 발생하지 않아 POS 금액 반영과 KDS 주문 표시를 검증하지 않았다.
- 2차 개발 DB API 검증에서 주문 추가, 일부 수량 취소, 받을 금액 갱신은 이미 PASS로 기록되어 있다. 다만 이를 이번 차수의 브라우저 UI PASS로 간주하지 않는다.
- KDS 전역 큐 API를 호출하지 않았다. 종료 후 DB에는 KDS task 166건(그중 COOKING 7건)이 있었고 임시 HOS 작업은 0건이었다. 기존 큐 보호를 위해 실제 KDS 화면 반영 여부는 미검증으로 남긴다.

### 테스트 데이터 정리

- 이번 검증용으로 생성된 마커 직원 4명과 임시 테이블 4개를 TDK_POS_TEST에서 제거했다. 이 브라우저 시도에서는 해당 테이블에 연결된 주문 세션/주문은 생성되지 않았다.
- 종료 후 직원 2명, 테이블 12개, table_sessions 310개, orders 343개, order_items 707개, staff_sessions 186개로 이전 개발 DB 기준 수치와 같았다. 임시 직원 0명, 임시 테이블 0개, 활성 HOS 토큰 0개, 활성 HOS 세션 0개를 확인했다.
- 공유 인증 요청 제한 저장소는 이전 카운터 상태를 보존하기 위해 삭제/초기화하지 않았다. 종료 시 저장 행은 admin 2개, KDS IP 8개였으며 합계 시도 수는 각각 12와 43이었다. 이 값은 직원별 비밀번호/PIN 원문이나 IP 원문을 포함하지 않으며, 사전 스냅샷이 없어 기존 값과 이번 요청 증가분을 분리할 수 없다.
- 격리 Chrome 프로필과 3119 서버를 종료했다. 임시 자동화 스크립트를 삭제했다.

### 코드 검증

- TypeScript npx.cmd tsc --noEmit: PASS
- HOS 및 인증 관련 변경 경로 ESLint: PASS
- 관련 인증·PIN·테이블 계산 자동화 테스트: PASS 33/33
- Production Build: PASS. 기존 src/lib/menu-image-storage.ts 동적 파일 경로 tracing 경고 2건이 남아 있으며 이번 작업 범위에서 변경하지 않았다.

### 결론

- 결과: PARTIAL. HOS 브라우저 로그인, HOS 보호 API, 테이블 목록/상세 및 메뉴 카탈로그 응답까지 확인했다. 주문 UI 상호작용과 POS·KDS 실제 화면 반영은 완료하지 못했다.
- 모바일 검증은 Chrome 390×844 에뮬레이션만 수행했다. 실제 Android 태블릿/스마트폰 터치 검증은 미수행이다.
- 운영 적용 전에는 자동화/CDP 문제를 해결하거나 수동 Chrome으로 메뉴 선택 → 주문 추가 → 부분 취소 → POS 금액 확인을 재검증해야 한다. KDS 확인은 별도 안전한 격리 큐/DB에서 해야 한다.

## TDKHOS 4차 — 실제 모바일 수동 검증 환경 준비 (2026-11-03)

- 개발 서버 구조: `npm run dev` → `node server.cjs`; 기본 포트 3000, 기본 bind는 `0.0.0.0`. 모바일 테스트용 권장 실행은 프로젝트 폴더에서 `PORT=3000`, `TDK_APP_BIND_HOST=192.168.0.54`로 지정해 LAN 인터페이스에만 바인딩하는 방식이다.
- 개발 DB 연결을 `.env.local` 기준으로 읽기 전용 검증했으며 `SELECT DATABASE()` 결과는 `TDK_POS_TEST`였다. 운영 DB/NAS에는 접속하거나 변경하지 않았다.
- 준비된 격리 직원: `admin_login_id=hos_mobile_20261103_e4ff31`, 활성 일반 직원, HOS 권한 ON, POS/ADM/KDS 권한 OFF. 마스터 비밀번호와 공통 PIN 해시가 설정됨을 원문 조회 없이 확인했다. 인증정보는 이 문서에 기록하지 않는다.
- 준비된 빈 테스트 테이블: `table_id=28`, `table_no=HME4FF31`, 이름 `HOS Smartphone Test e4ff31`. 확인 당시 연결된 테이블 세션 0건, 직원 로그인 세션 0건이었다. HOS 전송 후 생성되는 세션/주문은 이 테스트 테이블 범위에서만 정리해야 한다.
- 개발 PC LAN IPv4: `192.168.0.54/24`. 스마트폰 접속용 개발 URL은 `http://192.168.0.54:3000/tdkhos`.
- 현재 Windows Private 방화벽은 인바운드를 차단하고 로컬 방화벽 규칙은 GPO 관리 대상이다. 포트 3000/3120에서 실행 중인 개발 서버 listener도 확인되지 않았다. 방화벽/GPO를 변경하지 않았고 서버도 실행 상태로 남기지 않았다.
- 따라서 모바일 접속은 아직 준비 완료가 아니다. 관리자가 Private 프로필에 한해 출발지 `192.168.0.0/24`, 목적지 `192.168.0.54`, TCP 3000만 허용해야 한다. Public 프로필 및 외부망 허용은 불필요하다.
- HTTPS 개발 인증서 도구/구성이 없어 이 주소는 HTTP다. 개발 모드는 HTTP를 허용하지만, 테스트용 인증정보만 사용해야 한다. 운영 도메인/NAS로 우회하지 않았다. HTTPS가 필수인 경우 내부 개발 DNS와 스마트폰이 신뢰하는 사설 인증서 구성이 별도로 필요하다.
- 사용 전 개발 PC에서 실행:
  ```powershell
  Set-Location 'D:\\10_프로그래밍_소스\\01_TDK_Web\\tdk-pos'
  $env:PORT = '3000'
  $env:TDK_APP_BIND_HOST = '192.168.0.54'
  npm.cmd run dev
  ```
  서버 시작 로그에서 개발 모드와 포트 3000을 확인한 뒤 같은 사내 Wi-Fi/VLAN의 스마트폰에서 위 URL에 접속한다. 게스트 Wi-Fi의 client isolation이 켜져 있으면 연결되지 않는다.
- 수동 순서: 테스트 직원 로그인 → 테스트 테이블 번호 확인 → 테이블 선택 → 메뉴 추가 및 수량/옵션 선택 → 전송 → 같은 테이블의 주문 및 받을 금액 확인 → 주문 항목 선택 → 취소 지정(가능하면 일부 수량) → 전송 → 갱신된 주문/금액 확인 → 테이블 배치 복귀. 이 단계에서 실제 스마트폰 조작은 수행하지 않았다.
- 검증 구분: 테스트 계정·권한·빈 테이블 준비 및 DB 식별은 확인 완료. 스마트폰 네트워크 접속, 모바일 UI, 주문 추가/취소 실제 브라우저 조작은 방화벽 GPO 예외와 사용자의 수동 테스트가 필요하여 미검증. TDK Device Agent, 운영 NAS, 기존 POS/ADM/KDS 코드는 변경하지 않았다.
- 정리 대상 식별자는 직원 `staff_id=271` / 코드 `HOS_MOB_e4ff31`, 테이블 `table_id=28` / 번호 `HME4FF31`이다. 테스트를 마친 뒤 이 범위에서 발생한 HOS 세션·주문 및 직원 세션/토큰을 FK 의존 순서에 따라 개발 DB에서만 정리하고 테이블·직원 레코드를 제거한다. 테스트 종료 전에는 삭제하지 않는다.


## TDKADM HOS 테이블 배치 관리 — 구현 계획 (2026-11-03)

1. 기존 ADM 보호 레이아웃, 사이드바, 관리 권한, POS 테이블 편집 API와 HOS 테이블 조회 계산을 조사한다.
2. POS 좌표와 분리된 HOS 표시 좌표·크기·표시 여부를 선택한다. 현재 개발 DB 계정은 기존 테이블 ALTER 권한이 없으므로 신규 테이블을 만들지 않고, 스키마가 있는 `system_settings`의 `hos.table-layout.<tableId>` 키를 사용한다. DB에서 현재 접두사 키는 0건이며 TDK_POS_TEST에 한정해 확인했다. POS 테이블 레코드/좌표는 쓰지 않는다.
3. HOS API와 ADM 미리보기가 동일한 계산·레이아웃 함수를 사용하도록 연결한다. 미저장 테이블은 번호순 3열 열 우선 초기 배치에 넣고, 비활성·숨김 상태와 겹침을 검증한다.
4. ADM 메뉴/페이지/권한/API와 터치 드래그·크기 조절·격자 정렬·표시 전환·초기화·미리보기·저장 확인을 구현한다.
5. TypeScript, ESLint, 관련 단위/API 테스트와 production build를 실행한다. 개발 DB 동작은 TDK_POS_TEST에서만 확인하며 운영 DB/NAS 변경은 하지 않는다.
6. QR 주문 대기 표시는 선행 코드 조사 결과 현재 HOS API가 `qrOrdersAvailable:false`를 반환하고 승인 대기 기능이 연결되어 있지 않다. 실제 대기 데이터 모델 확인 전에는 임의 상태를 만들지 않고 기존 안내/데이터를 보존한다.

복구 체크포인트: `checkpoints/20261103-hos-admin-layout-prechange.zip`.


## TDKADM HOS 테이블 배치 관리 구현 결과 (2026-11-03)

### 구현
- OWNER 전용 사이드바 항목 `HOS → 테이블 배치`와 관리 페이지를 추가했다. 페이지 및 저장 API 모두 현재 ADM 세션의 OWNER 권한을 서버에서 확인한다.
- ADM 미리보기와 실제 HOS 테이블 화면이 `HosTableCanvas`를 공유한다. 스마트폰 기준 3:4 배치 캔버스, 3열 기본 정렬, 숫자순 세로 배치, 그리드 스냅, 드래그 이동, 가로·세로 크기 조절, 숨김/표시, 기본 배치 초기화, 저장/취소 및 변경 확인을 제공한다.
- 빈 테이블은 밝은 배경에 번호를, 사용 중인 테이블은 파란 배경에 번호와 기존 계산된 받을 금액을 표시한다. 주문이 있는 테이블은 HOS에서 숨길 수 없도록 서버에서도 검사한다.
- HOS 좌표·크기·표시 여부는 기존 `system_settings`의 `hos.table-layout.<tableId>` 설정 키에 저장한다. POS 테이블 좌표와 테이블 레코드는 쓰지 않는다. 신규 테이블은 기존 설정과 겹치지 않는 안전한 3열 기본 위치를 배정한다.
- HOS 테이블 조회는 공통 데이터 서비스를 사용해 실제 화면과 ADM 미리보기 계산을 일치시킨다.

### DB 및 보호 범위
- 개발 DB 계정은 DDL 권한이 없어 새 테이블을 만들지 않았다. 저장 전 개발 DB 설정 키의 테스트 upsert/read를 트랜잭션 안에서 수행하고 롤백하여 영구 데이터 변경이 없음을 확인했다. 대상 DB는 `TDK_POS_TEST`였으며 운영 DB/NAS에는 접근하지 않았다.
- POS 테이블 좌표, POS 주문·결제 데이터, KDS 기능, Device Agent를 수정하지 않았다.
- 현재 HOS QR 승인 대기 API/데이터 연결은 미구현이며 API가 `qrOrdersAvailable:false`를 반환한다. 편집 화면은 이 제한을 명시하고 QR 상태를 만들어내지 않는다.

### 검증 결과
- TypeScript: PASS (`npm.cmd exec tsc -- --noEmit`)
- 변경 파일 ESLint: PASS
- HOS 배치 단위 테스트: PASS 6/6. 숫자순 3열 배치, 신규 테이블 기본 위치, 그리드 스냅, 테이블 수 1~90개 기본 배치의 유효성/비중첩, 가장자리 제한을 검증했다.
- Production Build: PASS. 신규 `/admin/hos/table-layout`, `/api/admin-center/hos/table-layout`, HOS API 경로가 빌드에 포함됐다. 기존 `src/lib/menu-image-storage.ts`의 동적 파일경로 tracing 경고 2건은 남아 있으며 이번 작업과 무관하다.
- `git diff --check`: 코드 변경 오류 없음. 저장소의 기존 CRLF/LF 변환 경고만 출력됐다.
- 실제 Chrome/스마트폰/태블릿 화면의 드래그, 저장 후 재접속, 실제 QR 대기 표시 검증은 수행하지 않았다. 실제 기기 UI PASS로 처리하지 않는다.

복구 체크포인트: `checkpoints/20261103-hos-admin-layout-prechange.zip`.


## TDKADM 관리 화면 공통 콘텐츠 정렬 조정 (2026-11-03)

### 변경
- 공통 `.content` 래퍼에서 1200px 최대 폭과 좌우 자동 여백을 제거하고 남은 작업 영역 너비를 사용하도록 변경했다. 데스크톱 콘텐츠 시작점은 사이드바 너비 + 기존 본문 왼쪽 여백이며, 사이드바 너비와 패딩은 그대로다.
- 메뉴와 영업마감 목록은 내부 최대 너비도 제거해 넓은 화면을 활용한다. 할인, 기타 결제, POS/KDS 및 인쇄/포장 설정은 페이지 래퍼의 중앙 정렬을 제거하고, 폼에 필요한 기존 폭 제한은 유지한다.
- HOS 배치 화면은 공통 콘텐츠 폭을 그대로 받으며, 기존 스마트폰 미리보기와 우측 설정 패널 구성은 변경하지 않았다. HOS 편집/저장 로직과 권한은 변경하지 않았다.
- 모달의 `fixed` 중앙 정렬과 모바일 반응형 사이드바/본문 간격은 유지했다. DB, API, 인증 권한 및 업무 기능은 변경하지 않았다.

### 검증
- 공통 래퍼가 적용된 ADM 페이지 17개를 조사했다.
- TypeScript: PASS (`npm.cmd exec tsc -- --noEmit`)
- 변경 페이지 ESLint: PASS. CSS Module은 ESLint 설정 대상이 아니어서 해당 파일을 ESLint가 건너뛰었다.
- Production Build: PASS. 기존 `src/lib/menu-image-storage.ts` 동적 파일경로 tracing 경고 2건은 유지된다.
- 1920px/1366px/태블릿 브라우저 실제 렌더링 캡처는 이 환경에서 수행하지 않았다. CSS상 본문은 동일한 사이드바 옆 좌측 시작을 유지하고, 태블릿에서는 기존 반응형 규칙을 사용한다.

## TDKHOS 메인 화면 및 갱신 동작 정리 (2026-11-04)

- `src/app/hos/HosHome.tsx`의 테이블 메인 화면에서 `테이블 배치` 제목과 수동 새로고침 버튼을 제거했다. 기존 흰색 헤더, 로그인 직원 ID, 로그아웃 및 헤더 구분선은 유지했다.
- 기존 테이블 상태 자동 조회 주기인 6초를 유지한다. 테이블 화면에 진입하거나 상세 화면에서 돌아올 때 즉시 조회하고, 테이블 화면을 벗어나면 자동 타이머를 정리한다. 주문 상세 화면의 기존 5초 주문 조회는 변경하지 않았다.
- 테이블 화면 최상단에서 64px 이상 아래로 당겼다 놓으면 `/api/hos/tables`만 즉시 다시 조회하는 Pull to Refresh를 추가했다. 제스처 중 브라우저의 페이지 당김 새로고침을 막고, 당김 안내와 갱신 중 표시를 제공한다. 상세/메뉴 입력 화면에서는 갱신을 실행하지 않고 브라우저 기본 당김 새로고침만 막아 입력 중 데이터를 보호한다. 내부 스크롤 목록은 스크롤 위치에 따라 계속 스크롤할 수 있다.
- 자동·수동 요청은 진행 중 Promise를 공유하여 중복 호출을 막는다. 결과 갱신은 테이블 상태만 바꾸므로 주문 draft, 취소 예정 상태, 선택 화면 및 HOS 테이블 배치 좌표를 초기화하지 않는다. 실패는 기존 화면 오류 안내를 사용한다.
- 검증: `npx.cmd tsc --noEmit` PASS, `npx.cmd eslint src/app/hos/HosHome.tsx` PASS, `npm.cmd run build` PASS. Production build에서 `src/lib/menu-image-storage.ts`의 동적 파일 경로 추적 관련 기존 경고 2건이 출력됐다.
- 실제 Android 스마트폰/태블릿 브라우저 터치 검증은 이 환경에서 수행하지 않아 미검증이다. 특히 OS/브라우저별 native pull-to-refresh 억제와 실제 터치 감도는 기기에서 확인해야 한다.

## TDKHOS 테이블 버튼 정보 배치 개선 (2026-11-04)

- `src/app/hos/HosTableCanvas.tsx`의 실제 HOS 표시에서 사용 중 테이블을 상단 좌·우(테이블 번호, 실제 받을 금액), 하단 좌·우(인원, 상태) 영역으로 배치했다. HOS 편집 미리보기의 기존 표시 방식은 유지했다.
- 받을 금액은 기존 `/api/hos/tables` 응답의 `amountDue`를 그대로 사용한다. 해당 응답은 기존 `calculateTableFinancials` 공유 계산 결과를 사용하며, POS 계산 로직이나 별도 계산은 추가하지 않았다.
- 테이블 인원은 기존 세션의 `personCount + babyCount`를 사용하고 합계가 0이면 표시하지 않는다. 일반 빈 테이블은 번호만 중앙 표시한다. 테이블별 저장 위치·크기 및 반응형 좌표 적용은 변경하지 않았다.
- QR 표시는 `hasQrOrder`가 실제로 제공될 때만 표시할 수 있도록 상태 영역을 준비했다. 현재 HOS 테이블 API는 `qrOrdersAvailable: false`이며 QR 대기 플래그를 전달하지 않으므로 QR 표시를 만들지 않았다. 병합 테이블의 기존 상태 표시는 하단 상태 영역에서 유지한다.
- 검증: `npx.cmd tsc --noEmit` PASS, `npx.cmd eslint src/app/hos/HosTableCanvas.tsx src/app/hos/HosHome.tsx` PASS, `npm.cmd run build` PASS. 빌드 중 `src/lib/menu-image-storage.ts`의 동적 파일 경로 추적 경고 2건이 출력됐다.
- 실제 스마트폰·태블릿 렌더링, POS 화면과의 실데이터 금액 대조 및 주문 상태 시각 확인은 이 환경에서 수행하지 않아 미검증이다.

## TDKKDS PWA 방향 강제 원인 및 수정 (2026-11-04)

- KDS 페이지(`/tdkkds`, 내부 경로 `/kitchen`)는 `src/app/kitchen/layout.tsx`에서 `/tdkkds/kds.webmanifest`를 명시한다. 렌더링된 로컬 HTML에서도 동일한 `rel=manifest` 경로를 확인했다. `/kds.webmanifest`는 `public/kds.webmanifest`에서 제공되는 별도 정적 파일이며 KDS 페이지의 링크 대상이 아니다.
- 실제 수정 전 `http://127.0.0.1:3000/tdkkds/kds.webmanifest` 응답은 `display: fullscreen`, `display_override: [fullscreen, standalone]`, `orientation: landscape`였다. 원인은 `src/lib/kds-manifest.ts`가 공통 Manifest의 방향을 `landscape`로 덮어쓴 설정이다. `screen.orientation.lock()` 호출은 KDS 또는 공통 코드에서 발견되지 않았다. `requestFullscreen()` 검색 결과는 POS 코드뿐이며 방향 잠금과는 무관하다.
- KDS 전용 적용 함수의 orientation을 `any`로 변경해 세로·가로 모두 허용하며, fullscreen/display_override 설정은 유지했다. POS·ADM·HOS Manifest 및 인증/조리 코드는 변경하지 않았다. `public/kds.webmanifest`도 이미 `any`이며 이번 변경 대상이 아니다.
- Manifest 라우트는 `Cache-Control: no-store`로 응답하고 프로젝트에서 Service Worker 등록 코드나 서비스워커 파일을 찾지 못했다. 변경 후 로컬 실제 응답이 `orientation: any`인 것을 확인했다. 운영 도메인은 이 환경에서 원격 연결이 되지 않아 현재 배포 응답은 미확인이다.
- 검증: Manifest 단위 테스트 5/5 PASS, TypeScript PASS, 관련 ESLint PASS, Production Build PASS. 빌드에서 기존 `src/lib/menu-image-storage.ts` 동적 파일 경로 추적 경고 2건이 출력됐다. Android 태블릿 실기기 검증은 미수행이다.
- 태블릿 적용: 수정 소스를 운영 서버에 배포한 뒤 브라우저에서 정확한 KDS 주소를 한 번 열어 새 Manifest를 읽게 하고, 설치 앱을 닫았다 다시 실행한다. 계속 가로 고정이면 KDS 설치 앱만 제거 후 같은 주소에서 다시 설치한다(Chrome/Edge 브라우저 데이터 전체 삭제는 불필요). 시스템 빠른 설정의 자동 회전이 켜져 있는지 확인하고, 제조사에 앱별 방향 잠금 설정이 있으면 KDS에 고정 방향이 지정되지 않았는지 확인한다. Chrome과 Edge는 일반 탭과 설치 앱의 매니페스트 적용/업데이트 시점이 다를 수 있으므로 태블릿별 재검증이 필요하다.

## TDKPOS 신뢰 토큰 일일 재인증 원인 조사 (2026-11-04)

- 토큰 원문은 브라우저의 `tdk_pos_trust_<tokenId>` HttpOnly 쿠키에만 두고, DB `program_trust_tokens.token_hash`에는 SHA-256 해시만 저장한다. 쿠키는 host-only, `Path=/`, `Secure`, `SameSite=Strict`, `Max-Age=400일`이며 유효한 토큰 상태 조회 때 같은 쿠키를 재설정해 수명을 갱신한다.
- DB 신뢰 토큰 테이블에는 만료시각 필드가 없고 검증은 프로그램 POS 일치, 미폐기, 등록 직원 활성·미퇴사·POS 권한 ON을 확인한다. 토큰은 서버 메모리/프로세스 키가 아닌 DB 해시로 검증되므로 애플리케이션 재시작 자체로 무효화되지 않는다.
- 직원 POS 세션 쿠키는 HttpOnly, SameSite=Lax, 운영 Secure, 12시간 Max-Age이며 DB `loggedInAt`도 12시간 이내인지 확인한다. 따라서 하루 뒤 ID/PIN 재로그인은 정상 세션 만료일 수 있지만, 정상 토큰 쿠키가 있으면 마스터 비밀번호는 다시 요구하지 않아야 한다.
- POS 자동 실행 경로 차이를 확인했다. `deploy/start-pos-kiosk.ps1`은 `%LOCALAPPDATA%\TDK-POS\EdgeProfile`의 지속 프로필을 사용하지만 `배포/TDKPOS_Start.bat`은 기존에 Edge 기본 프로필을 사용했다. 다른 프로필에서 신뢰를 등록하고 다른 런처로 실행하면 쿠키가 공유되지 않아 `trustStatus`가 `trusted:false`를 반환하고 마스터 인증을 요구할 수 있다. POS 장비의 실제 로그인 경로/작업은 이 개발 호스트에서 확인할 수 없어 이것이 현장 증상의 직접 원인인지는 미확정이다.
- 재발 방지를 위해 `배포/TDKPOS_Start.bat`을 PowerShell 런처와 같은 지속 전용 프로필 `%LOCALAPPDATA%\TDK-POS\EdgeProfile`로 통일했다. `--inprivate`, 프로필 삭제, 쿠키 삭제는 적용하지 않았다. 기존 기본 프로필에만 신뢰가 등록되어 있었다면 새 전용 프로필에서 한 번 마스터 인증/등록 후부터 해당 프로필에 유지된다.
- 실제 POS PC의 예약 작업은 이 호스트에 없어 조회되지 않았다. 현장 적용 후 POS 작업이 `deploy/register-pos-task.ps1`가 등록한 `start-pos-kiosk.ps1`를 호출하는지 확인해야 한다. 두 런처를 섞어 실행하지 않고 동일 프로필을 유지한다.
- 검증: 프로그램 신뢰·등록·인증 흐름 테스트 17/17 PASS, TypeScript PASS, 관련 ESLint PASS, Production Build PASS. 기존 `src/lib/menu-image-storage.ts` 동적 파일 경로 추적 경고 2건이 있었다. 운영 DB, NAS, 직원 토큰/데이터는 조회·변경하지 않았다. 현장 Edge 재부팅 후 쿠키 존속은 이 개발 호스트에서 실제 확인할 수 없어 미검증이다.

## TDKKDS 주문 세션 간 찌개첨가 표시 연결 보정 (2026-11-06)

- `kds-server.ts`의 `materializeOrder`는 `buildKdsTaskDrafts(orderId, ...)`를 주문 단위로 호출한다. 같은 주문 안의 찌개첨가는 부모 POT 작업의 member로 저장되지만, 다른 order/session의 첨가 메뉴는 별도 SOLO 작업으로 생성된다. 이는 주문/세션 ID를 보존하는 현재 모델의 동작이다.
- KDS 조회 시 묶음 기준 시각은 `COALESCE(orders.accepted_at, orders.ordered_at)`를 epoch ms로 전달하고, 주문 시간 묶음 설정은 `system_settings.kds_order_bundle_enabled` 및 `kds_order_bundle_minutes`에서 읽는다. `/api/kitchen`은 설정 ON일 때 분을 밀리초로 바꾸어 작업 조회와 화면 묶음에 전달한다.
- 표시상 연결 함수가 조리분류 ADDON 및 `kds_group_key`로 유일한 부모 POT를 찾는 구조는 있었지만, 카드 묶음과 시간묶음을 겸하는 `orderBundleKey`를 부모 연결에도 사용했다. 이 키는 기존 일행 그룹 키로 승격될 수 있어, 부모 연결의 목적(같은 테이블 + 고정 시간 구간)과 의미가 섞여 있었다.
- `buildKdsTableOrderBundleKeys`를 추가하여 같은 물리 테이블의 최초 확정시각 고정 구간만 계산한다. 첨가 메뉴 표시 연결은 이 키를 사용하며 세션/일행 카드 키와 독립한다. 시간창 OFF, 테이블 불일치, 시간 초과, 조리분류 불일치, 대상 POT가 없거나 복수인 경우에는 임의 연결하지 않는다.
- 연결된 첨가 메뉴는 표시용 하위 항목으로 렌더링되고 독립 행/상태 버튼 및 대기 집계에서 제외된다. 원본 `order_item_id`, 주문 ID, 세션 ID 및 각 저장된 KDS 작업 상태는 병합/갱신하지 않는다. 하나의 화면 상태 버튼은 대상 POT 작업에 연결된다. 조리중/완료 시각의 원본 이력은 보존된다.
- `node --experimental-strip-types --test src/lib/kds-party-grouping.test.mjs`: PASS 37/37. 새 회귀 케이스는 같은 테이블·다른 세션·다른 party key·1분 내 추가 주문, 조리중 부모, 시간 초과, 단일 표시 행/버튼을 검증한다.
- `npx.cmd tsc --noEmit`: PASS. 대상 ESLint: 오류 0, 기존 `KitchenClient.tsx` hook dependency 경고 1건. Production Build: PASS. 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건.
- 개발 DB `TDK_POS_TEST` 읽기 전용 접속은 DB 연결 단계에서 `EACCES`로 실패했다. DB 이름·실제 저장된 ON/OFF/분 값·특정 10번 테이블 주문/세션/확정시각은 조회하지 못했다. 운영 DB에는 접속하거나 변경하지 않았다. 실제 KDS 브라우저 화면도 검증하지 못했다.
## TDKKDS 세션 간 POT-SOLO 조리 상태 동기화 (2026-11-06)

- 원인: 주문별 `materializeOrder`는 서로 다른 세션의 ADDON을 별도 SOLO 작업으로 저장한다. 기존 로직은 화면에서만 SOLO를 POT 아래 숨기고, 상태 요청은 task ID 한 건만 변경해 POT 완료 뒤 SOLO가 WAITING으로 남을 수 있었다.
- 수정: 설정 ON, 같은 물리 테이블, 서버 확정 시각 기준 동일 묶음, 유일한 조리분류/호환 POT일 때만 연관 SOLO를 찾는다. 조리중 POT에 추가 주문이 들어오면 KDS 동기화 트랜잭션에서 SOLO도 COOKING으로 맞춘다. 시작/3초 취소, 완료 카운트다운 요청/취소/최종 확정은 연관 작업을 같은 트랜잭션에서 변경하며 각 task/order/item/session ID와 개별 previous_state는 유지한다. 동시 완료에는 같은 완료 시각을 기록한다.
- 안전: 완료된 POT 아래의 미완료 SOLO, 완료 카운트다운 중인 POT, 시간 초과, 설정 OFF, 연결 후보가 모호한 항목은 숨기거나 자동 병합하지 않는다. 이미 DONE인 작업은 신규 상태로 초기화하지 않는다. 완료된 연결 항목은 완료 이력이 시간상 일치할 때만 화면에서 함께 숨겨 준비 목록 잔여·완료 탭 중복을 방지한다.
- 검증: KDS model, grouping, table completion cancellation fixture 88/88 PASS. `npx.cmd tsc --noEmit` PASS. 관련 ESLint 오류 0; 기존 `kds-model.ts`의 `needsNewCookingGroup` 미사용 인자 경고 1. Production Build PASS; 기존 `menu-image-storage.ts` 동적 경로 추적 경고 2.
- 실제 DB/화면: `TDK_POS_TEST` 읽기 전용 연결이 `EACCES`로 실패해 DB 데이터 검증은 미수행. 실제 KDS 브라우저 테스트도 미수행. 운영 DB/NAS는 조회·변경하지 않음.


## TDKKDS cross-session stew add-on follow-up (2026-11-06)

- Added an end-to-end fixture that follows the current KDS preparing pipeline: cross-session orders on one physical table, enabled bundle window, one unambiguous POT, ADDON classification, hidden SOLO row, one rendered POT control, and synchronized start/completion state transitions. Grouping test suite passes 40/40; full KDS model/grouping/completion suite passes 89/89.
- Source trace: /api/kitchen runs order sync, reads bundle settings, then lists tasks; KitchenClient attaches eligible add-on items before party grouping, filters the linked SOLO table row, and renders the POT row. Server task updates and completion request/cancel/finalize paths resolve linked SOLO tasks and update them transactionally while retaining task/order/item/session IDs.
- Cannot verify orders/settings/classification for tables 2, 10, or 11: read-only SELECT DATABASE() against the configured development DB failed with EACCES; no DB writes or operations DB/NAS access were attempted. Actual KDS browser rendering also remains unverified. No actual-case root cause is asserted.
- TypeScript passes. Related ESLint: 0 errors, 2 warnings (existing hook dependency and unused parameter warnings). Production build passes; it reports two existing dynamic filesystem tracing warnings in menu-image-storage.ts.

## TDKKDS 3개 버튼 통합 재정리 및 전체 구현

| 단계 | 작업 목표 | 수정 대상 | 완료 기준 | 현재 상태 |
| --- | --- | --- | --- | --- |
| 1 | 메뉴·상태·테이블 버튼의 설정값 기반 전이/되돌리기 정책 정리 | `kds-model.ts`, `KitchenClient.tsx` | 3개 입력이 설정된 되돌리기 창과 완료 경로를 공통 판정하며 그룹 정책을 보존 | IN_PROGRESS |
| 2 | 서버의 시작 undo window snapshot, 원자성 및 테이블 빠른 2회 완료 경로 정리 | KDS task/table API, `kds-server.ts` | DB 상태가 최종 기준이고 버전·권한·그룹 검증 유지, 설정된 전체 완료 카운트다운 유지 | TODO |
| 3 | 명세 회귀 자동 테스트 보강 및 실행 | KDS model/server 관련 테스트 | 버튼·찌개/단품·테이블·그룹·경합 및 복구 시나리오 테스트 통과 | TODO |
| 4 | TypeScript, 변경 대상 ESLint, KDS 테스트 전체, production build | 프로젝트 검증 명령 | 실행 결과와 미검증 브라우저 항목 기록 | TODO |

정책 적용 메모:
- 조리 시작 undo 시간은 조리완료 카운트다운 설정을 시작 시점에 snapshot해 사용한다. 메뉴 그룹 합류 시간 등 별도 3초 규칙은 변경하지 않는다.
- 테이블 버튼 빠른 재입력은 undo가 아니라 한 번의 완료 요청으로 합친다. 완료된 작업은 제외하고 기존 테이블 완료 API의 검증을 재사용한다.
- 국물 메뉴의 기존 3개 시간 선택 및 미선택 시 기본 시간 자동 선택 동작은 유지한다. 선택 단계 타이머와 서버 완료 확정 타이머는 별도다.
- 사용자 지시대로 DB schema, 운영 데이터, 운영 NAS, Git branch 및 백업은 변경/생성하지 않는다.

## TDKKDS three-button integration follow-up (2026-11-10)

- Step 1/2/3/4: PASS. Start undo uses the completion-countdown setting captured with the server start snapshot; the center menu button only starts or undoes its own recent start; grouped pot menu/status controls follow their initiating-button rules; table-button rapid second taps normalize to one completion request. Pot status selection and table-default boil-time paths remain distinct from the full server completion countdown.
- Final KDS automated suite: PASS 141/141 (`node --experimental-strip-types --test` over `src/lib/kds*.test.mjs`). TypeScript: PASS (`tsc --noEmit`, also run as part of production build). Related ESLint: PASS, zero errors/warnings.
- Production Build: PASS. Existing Turbopack dynamic filesystem tracing warnings remain in `src/lib/menu-image-storage.ts` (two notices; unrelated to KDS).
- No DB/schema changes, production DB access, NAS deployment, backup, or Git branch creation. Actual browser/device touch validation was not performed.

## TDKKDS completion countdown false configuration error (2026-11-10)

- Step 1 (trace the UI error through request/finalize API and task snapshots): PASS. The client fallback treated every `completed: 0` as a composition change; server returns zero for an early countdown, missing request, state/version drift, and actual task-set mismatch.
- Step 2 (persist and validate the server-side expected task ID set without relaxing checks): PASS. Table completion request snapshots the sorted server task IDs in each pending request; finalize compares that set to the still-pending server IDs inside the same transaction. Status/version/eligibility validation remains in place.
- Step 3 (distinguish countdown-not-ready from request/config/state mismatch and safely reschedule): PASS. API now reports typed outcomes; only an explicit COUNTDOWN_PENDING schedules a fresh read at the server-provided deadline. Actual membership mismatch is canceled atomically and reports expected/actual IDs; no completion is forced.
- Step 4 (add regression fixtures for pot + add-on completion, cancellation, early finalize, and changed IDs): PASS. Full KDS suite 145/145; tests include `[31,32]` matching at request/finalize, early finalize with identical IDs, and mismatch `[31,32]` vs `[31]` with no partial completion.
- Step 5 (KDS tests, TypeScript, targeted ESLint, production build; report browser/production limits): PASS. `tsc --noEmit`, targeted ESLint (0 warnings), and `next build` passed. Build retains the existing two `menu-image-storage.ts` dynamic filesystem tracing warnings.
- No production DB/log/host access was used, so the exact live request ID set, running app build, and whether the incident was an actual membership drift versus an early/other zero outcome remain unverified. No browser, production DB, NAS, or deployment validation was performed.
- Scope: KDS source/tests only. Do not access or modify production DB/NAS; no deployment.

## TDKKDS table-button completion and task snapshot alignment (2026-11-10)

- Step 1 (trace the table button, POST request, server snapshot, countdown, and finalize path): PASS. The reported message is emitted only from `finalizeKdsTableCompletion` outcome `TASK_SET_CHANGED`, when the immutable request snapshot differs from the still-pending server task IDs. The server uses an atomic transaction and still enforces task status/version, eligibility, and the configured countdown.
- Step 2 (align the table-wide client request with server session scope): PASS. Whole-session completion now snapshots raw `COOKING`, non-cancelled task rows for that exact `sessionId`; it no longer reconstructs the table request set from presentation grouping or attached add-on display metadata. Selected-pot actions retain their explicit display-group membership and same-session add-on validation.
- Step 3 (cover display grouping and atomic completion): PASS. Added checks for whole-session snapshot membership versus display-only grouping and an end-to-end mocked server request/finalize for two POT rows, a linked ADDON row, and a SOLO row. Boil time is saved only on timer-eligible POT rows; all requested eligible session rows finalize in one transaction.
- Step 4 (regression checks): PASS. Full KDS automated suite 147/147; `npm.cmd exec tsc -- --noEmit` PASS; targeted ESLint PASS; production build PASS. Existing two dynamic filesystem tracing warnings in `src/lib/menu-image-storage.ts` remain unrelated.
- Live incident limitation: no production logs, database, NAS, running client/server build, or browser access was used. Thus the exact live expected/actual task IDs and whether they drifted during the countdown cannot be confirmed from this workspace; report this as unverified rather than claiming a production reproduction.
- No schema/database changes, production deployment, NAS access, backup, or Git branch creation.

## TDKKDS table completion stale kitchen state (2026-11-10)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace table completion request, finalization, duplicate/cancel response, polling, and kitchen/store projection | `KitchenClient.tsx`, completion route, `kds-server.ts` | IN_PROGRESS |
| 2 | Reconcile authoritative server state after successful, already-processed, or missing completion responses | KDS table completion flow only | TODO |
| 3 | Preserve atomic task/version/snapshot checks and add regressions for competing finalizers, delayed/lost responses, polling, and actual cancellation | KDS tests and minimal server/client helpers | TODO |
| 4 | Run KDS suite, TypeScript, targeted ESLint, and production build; report unavailable live/browser checks | Project validation | TODO |

Constraints: no production DB/log/NAS/deployment access, no schema changes, no forced-success handling, no UI redesign. Preserve table button semantics, boil-time defaults, countdown duration, task snapshot checks, and atomic completion.

## TDKKDS table-button double-click full completion

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace table-button render/grouping and existing start/completion/cancel snapshots | `KitchenClient.tsx`, `kds-server.ts`, table APIs | PASS |
| 2 | Add distinct touch/mouse double-click dispatch and an atomic per-session server request that starts waiting tasks, requests completion, and stores exact restoration snapshots | KDS client/server/routes | PASS |
| 3 | Add cancellation/finalization and regression fixtures for WAITING/COOKING mixtures, POT/SOLO, grouping, and duplicate input | KDS tests | PASS |
| 4 | Run full KDS tests, TypeScript, targeted ESLint, and production build; report browser/live limits | Project validation | PASS |

Constraints: preserve single-click table behavior and individual controls, task/group/version checks, configured countdown, and existing POT/add-on atomicity. Do not alter schema, production DB, or NAS. No backup or Git branch required.

- Step 2 implementation: table-button clicks are disambiguated for 300ms; double-click sends the dedicated `DOUBLE_CLICK_REQUEST` per physical-table session. The server verifies the exact active task snapshot and writes a shared request ID/countdown inside a session transaction. WAITING tasks enter COOKING immediately; eligible POT tasks use the configured default boil time, while SOLO tasks skip it. A pending double-click command ignores ordinary table clicks so it cannot accidentally cancel itself.
- Step 3 coverage: added tests for a mixed WAITING/COOKING POT/SOLO/add-on set, duplicate requests, exact restoration on explicit cancellation, post-deadline completion that cannot be undone, and stale snapshots rejected without partial updates. Full KDS suite: 156/156.
- Step 4: `tsc --noEmit`, targeted ESLint, and `next build` passed. Build keeps the existing two dynamic filesystem tracing warnings in `src/lib/menu-image-storage.ts`.
- Multi-session physical tables issue one transaction per session, with client compensation if one session request fails; there is no cross-session database transaction. No live database/NAS or browser/device touch validation was performed, so operational multi-session behavior remains unverified. No DB/schema changes or deployment.

## TDKON QR customer menu phase 1

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Inspect HOS catalog, menu/image/modifier schema, QR visibility, translations, existing QR routes, and menu statistics | HOS catalog, schema, routes | PASS |
| 2 | Add a public, minimal QR catalog endpoint and mobile category/menu/detail/cart experience using shared menu IDs and option data | `/qr`, QR catalog API, pure cart/localization helpers | PASS |
| 3 | Add regression tests for visibility/category order, option price and selection validation, local cart restore/quantity/total, and locale preference | QR helpers and route tests | PASS |
| 4 | Run tests, TypeScript, targeted ESLint, production build, and report browser/DB limitations | Project validation | PASS |

Constraints: use existing `is_qr_visible`, QR image variants, HOS menu/category/modifier records; expose no KDS/admin internals and do not add schema fields or order submission. Selection rate is withheld without a defined metric; description/origin are absent from the current schema.

- Added `/qr` mobile client page and public `GET /api/qr/menu-catalog`. The route returns active QR-visible menus, active categories containing those menus in HOS sort order, QR thumbnail/large then POS image URLs, and active modifier choices only. It omits KDS, recipe/components, staff, and order data.
- HOS `getMenuChoice` is reused for configured defaults and the default spicy option; all group min/max/required rules are validated. Cart identity uses menu ID plus option IDs, is shared under one versioned localStorage key, and is revalidated against the live catalog on restore. Totals derive from the server-loaded menu and option prices. No order submission exists.
- Added QR helper tests: 4/4 pass (category page filtering, locale mapping, HOS defaults/option constraints, cart merge/restore/quantity/estimate). Targeted TypeScript and ESLint pass; production build passes with the existing two dynamic filesystem tracing warnings in `menu-image-storage.ts`.
- No browser/device visual test or DB-backed API test was available. Schema inspection found `menus.is_qr_visible` and `menu_images` QR image types, but no menu description, origin, localized name, or selection-rate field/metric. Existing order quantities could support a future popularity measure, but the unit, date range, and denominator need product definition. ADM menu editor does not currently expose description/origin fields. No DB/schema changes, operating DB access, or NAS deployment.

### Completion stale-state follow-up

- Step 1: PASS. Table FINALIZE read and returned task completion atomically; prior client logic did not await a canonical refresh after success and returned on `REQUEST_NOT_FOUND` without refreshing. A stale screen could then take the CANCEL path; if the server already committed, it returned the repeated/processed message, and that error path's refresh was what finally moved the rows. The reported live instance cannot be classified without its API response/log/DB snapshot.
- Step 2: PASS. FINALIZE now records the original expected task ID set in each completed marker. Repeated FINALIZE returns `ALREADY_COMPLETED` only if the exact marked task set is still DONE. Client awaits `/api/kitchen` after success, already-completed, missing-request, and ambiguous network/error outcomes; it suppresses a failure only when the refreshed server confirms every captured request task is DONE. CANCEL after the rollback window returns `alreadyCompleted` only from the server's matching completion markers; the existing short rollback window remains intact.
- Step 3: PASS. Added route/server fixtures for duplicate single-task and grouped POT/add-on finalization, post-completion cancel, lost/duplicate request semantics, and cancellation/missing request preservation. Full KDS suite: 150/150.
- Step 4: PASS. TypeScript, targeted ESLint, and Production Build passed. Build retains the two existing dynamic filesystem tracing warnings in `src/lib/menu-image-storage.ts`.
- Actual API+DB integration and live table 10 were not run: no development DB connection was available and production DB/log/NAS access was not used. Browser/device behavior remains unverified. No DB/schema changes or deployment.

## TDKON QR waiting-order phase 2

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Audit phase-1 QR, current POS waiting view, existing order confirmation APIs, and schema | QR client/catalog, POS shell, order/session routes, `src/db/schema.ts` | PASS |
| 2 | Add approved additive four-table schema and test-only migration | `qr_visit_sessions`, `qr_visit_events`, `qr_wait_orders`, `qr_wait_order_items`; no `orders`/`order_items` schema changes | PASS (migration prepared, not applied) |
| 3 | Implement customer wait QR registration/retrieval/edit/cancel and POS assignment/confirmation using existing order-write validation | QR and POS routes/UI; pending orders stay outside `orders`/KDS until staff confirmation | PASS (code) |
| 4 | Add idempotency, token authorization, price-change, cancellation, and confirmation regression tests | QR/POS tests | PASS (12 helper/policy tests) |
| 5 | Run TypeScript, scoped ESLint, relevant tests, and production build; report browser/live limits | Local validation only; no production DB/NAS | PASS |

Findings: phase-1 QR stored cart and locale in browser localStorage and had no visitor capability or event endpoint. POS had a waiting-tab placeholder. Existing `orders` rows are accepted immediately and feed KDS, so pending QR orders use separate tables and create a standard order only after staff confirmation. A legacy raw `qr_orders`/`qr_sessions` read exists in HOS projection; this work does not reuse or modify it.

Migration status: additive migration is pinned to `TDK_POS_TEST` and uses `CREATE TABLE IF NOT EXISTS`; it has not been applied because the local `.env.local` does not positively identify a test database. Do not run against any unverified connection.

## TDKON QR cart interest events (2026-11-10)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace QR cart add/decrement/remove, local persistence, current catalog price validation, and migration conventions | QR client/helpers, QR catalog API, schema, migrations | PASS |
| 2 | Add anonymous visit-cookie session and idempotent cart interaction event API with channel, option IDs, quantity deltas, and server-derived estimate fields | QR event route, schema, additive migration | PASS |
| 3 | Queue client events without blocking cart actions; record menu detail views and add/increase/decrease/remove interactions; retry safely | QR client and pure analytics helpers | PASS |
| 4 | Add dedupe, repeat-action, channel, option, and outbox regression tests; define bounded retention cleanup | QR helper tests and server retention job | PASS |
| 5 | Run targeted tests, TypeScript, ESLint, and production build; report DB migration/browser limitations | Local validation only; no production DB/NAS | PASS |

Policy: events contain no customer name, phone, IP, or raw visitor token. The anonymous token is HttpOnly and stored as a hash. Cart interaction telemetry is not inserted into `orders`; actual sales remain independently counted from accepted order rows. Menu selection rate can use menu-detail opens as its denominator; card impressions are not tracked. Retention target is 180 days with bounded application cleanup once per day. Tests: analytics/cart helper tests 8/8; TypeScript, targeted ESLint, and production build pass. DB-backed route behavior and browser/mobile interaction were not exercised because no development DB/browser session was used. Migration files were added but not applied; no production DB or NAS was accessed.
- Follow-up approved implementation: verified runtime DB is `TDK_POS_TEST`. All four QR tables are present with expected columns, indexes, InnoDB engine, charset/collation, and foreign keys. The prior agent's CREATE attempt was denied; the tables appeared afterward, likely through administrator application (origin not confirmed). Customer QR API integration against the local app/test DB passed and its unique test rows were cleaned. No production DB/NAS access.
- Steps: (1) source audit/schema prepared PASS; (2) table existence and metadata verified read-only PASS; (3) QR customer API integration (visit, analytics, registration, owner access, edit, cancel, idempotent replay, other visitor, CSRF) PASS; wait-order capability cookies use the wait API namespace path so a lost-response retry can return the existing order; (4) staff endpoints correctly reject unauthenticated calls PASS, positive staff assignment/confirmation unavailable without a test staff session; (5) QR tests 14/14, TypeScript, feature-targeted ESLint and build PASS; source-wide ESLint retains 16 unrelated/current-project errors and 2 warnings; (6) DB staff/order/KDS flows and browser/mobile tests NOT RUN.

## TDKON QR title photo management (phase 1)

- Added ADM QR → 타이틀설정 with multi-file selection, one-by-one mobile-ratio crop/zoom, preview, re-edit, ordering, activation, and deletion. Source copies stay outside `public`; deletion removes source and cropped WebP files. Existing `system_settings` stores compact ordering/active/crop metadata; no schema or migration change.
- `/qr` and `/qr/wait` render the same active title photo list before the existing QR header. One photo renders statically; multiple photos loop every 3 seconds with a right-to-left transition, touch swipe, dots, offscreen pause, and reduced-motion handling. Existing menu and wait/cart client flows remain in place.
- Persistent image path: `.pos-runtime/qr-title` for local/service startup and `/app/storage/qr-title` for Docker with a mounted `./storage/qr-title` volume. Runtime override is `QR_TITLE_IMAGE_STORAGE_PATH`.
- Verification: title model tests 3/3 PASS (`node --experimental-strip-types --test`); TypeScript PASS; scoped ESLint PASS; production build PASS. Build retains two existing dynamic filesystem tracing warnings in `menu-image-storage.ts`. PowerShell deploy-script syntax parse PASS. Docker Compose validation was unavailable because Docker CLI is not installed. The first sandboxed DB preflight was blocked with `EACCES`; the guarded read-only retry confirmed `TDK_POS_TEST`. No DB/schema change was needed or applied. No browser/mobile interaction test was available; upload and photo CRUD round-trip remain unverified against a live session.
- No deployment, production DB/NAS access, or runtime photo upload was performed.

## TDKON QR store name and business-hours card (phase 2)

- Reused the existing store_name system setting as the single store-name source. QR business hours use per-weekday and per-date keys in the existing system_settings.setting_value field; values are compact JSON within its 255-character limit. No table/column migration.
- Added the ADM title settings extension for store name, Sunday–Saturday hours, overnight spans, break periods, regular holidays, and up to 100 date exceptions. Admin API checks the existing ADM/menu-management session and validates all settings before a transaction. Public title data includes only store name, weekly/special hours, active title photos, and server time.
- Added the shared floating store card and hours sheet to /qr and /qr/wait. The clock uses shared Asia/Seoul business-status logic on server and client, refreshes every 30 seconds, handles overnight carry-over and date exceptions, and leaves document scroll position intact when the sheet opens/closes.
- Verification: business-hours/title-model tests 7/7 PASS; TypeScript PASS; scoped ESLint PASS; production build PASS. Two existing menu-image-storage.ts tracing warnings remain. Read-only database preflight confirmed TDK_POS_TEST; no SQL/schema changes or data writes were made. No real ADM session/browser/mobile interaction test; Docker Compose CLI unavailable. No production DB/NAS access or deployment.

## TDKON QR notice management and rich notice sheet

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Inspect QR scroll/title composition, existing admin authorization, image storage, schema, and migration conventions | QR client/title, ADM navigation, title API/storage, Drizzle schema | PASS |
| 2 | Add isolated notice schema and TDK_POS_TEST-pinned additive migration | `qr_notices`, migration only; no application to production DB | IN_PROGRESS |
| 3 | Implement validated notice models, admin CRUD/order/visibility APIs, and public read projection | notice helpers and API routes | PASS (code/type checks; DB roundtrip pending) |
| 4 | Implement authenticated image upload, safe public image serving, and unreferenced asset cleanup | notice image storage and routes | PASS (code/build checks; upload roundtrip pending) |
| 5 | Add ADM QR → 안내문 block editor and list management | admin page/client/sidebar | PASS (build; admin session/browser check pending) |
| 6 | Render active titles in shared QR title stack and show ordered text/image content in a bottom sheet | `/qr`, `/qr/wait`, `QrStoreTitle` | PASS (build; device/browser check pending) |
| 7 | Run notice model/storage tests, TypeScript, scoped ESLint, and production build; record database/browser limits | new feature files and app build | IN_PROGRESS |

Constraints: preserve existing QR scroll/category/cart behavior and all title/business-hours settings; no production DB or NAS deployment. Migration is prepared for `TDK_POS_TEST` and must not execute against an unverified DB connection.

### 단계 검증 기록

- Step 1 PASS: `QrMenuClient` owns document scrolling and the category sticky header; `QrStoreTitle` already provides the hours bottom-sheet overlay/scroll restoration pattern and a placeholder notice prop. ADM QR group permissions reuse `canManageMenu`; title photos use generated IDs, server-side Sharp processing, and a mounted runtime storage directory. `system_settings.setting_value` is limited to 255 characters, so notice content uses a separate `LONGTEXT` table rather than reusing settings.
- Step 2 IN_PROGRESS: added Drizzle schema and `db-migrations/20261113_qr_notices_test.sql` pinned with `USE TDK_POS_TEST`. `.env.local` DB name check returned `TDK_POS_TEST`. Applying the migration did not connect: sandbox attempt returned `EACCES 192.168.0.83:3306`; authorized guarded retry failed with `Too many connections` before executing DDL. No table changes are confirmed and no production DB was contacted.
- Steps 3–6 code implemented. Notice content is plain structured blocks rather than stored HTML, with allowlisted text styles and UUID image refs. Only active notices are returned publicly; customer pages render title rows and open a shared-style bottom sheet for detail. DB/API roundtrip and real browser/mobile interaction were not available.
- Step 7: notice model tests 4/4 PASS; TypeScript PASS; scoped ESLint PASS; production build PASS. Build has two existing tracing warnings in `src/lib/menu-image-storage.ts`. The new notice feature compiled without warnings. DB-backed CRUD, actual file upload/deletion, and browser/device checks remain unverified because the test DB connection could not be acquired and no browser session was available.

## TDKON database connection exhaustion audit (2026-11-13)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Audit pool creation/reuse, connection release, transactions, app processes, and recurring reads | `src/db`, all MySQL access, POS/ADM/KDS/HOS/QR polling | PASS |
| 2 | Fix verified HMR pool duplication and overlapping poll requests without changing their intervals | pool registry and existing polling clients | PASS |
| 3 | Classify trust-service DB failures in server logs without exposing secrets | program trust routes | PASS |
| 4 | Verify against TDK_POS_TEST only, run concurrent/repeated auth checks, lint/type/build | guarded dev DB preflight and local checks | PASS |

Constraints: never connect to `TDK_POS`, change environment files, alter schema or credentials, or deploy/restart the operating NAS. If the test DB cannot be reached, record that limitation and do not retry against any other database.

- Audit: only `src/db/index.ts` creates the runtime mysql2 pool. It is shared by the Next.js POS/ADM/KDS/HOS and `/qr` routes; `tdk-device-agent` contains no MariaDB client. Request queries use `pool.query/execute`, which return connections automatically. Every `pool.getConnection()` use in application source has a `finally` release; transactional paths rollback in `catch` and release in `finally`.
- Fixes: cache the one pool on `globalThis` so Next development module reloads reuse it. Keep the existing per-process `connectionLimit: 10` and queue behavior because there is no evidence supporting arbitrary limit changes. Add in-flight guards to KDS, POS kitchen alert, HOS detail, and POS QR wait polling; intervals are unchanged. Trust-status failures now log a safe category and allowlisted driver code only.
- Verification: guarded preflight confirmed `TDK_POS_TEST`. Simulated two module evaluations and 30 concurrent reads: same pool object; peak 10 connections; after work, 10/10 connections free, queue 0, active borrowed 0. POS trust status returned HTTP 200 for 30/30 read-only requests (10 concurrent x 3 rounds). Failure classification tests 4/4 PASS; TypeScript, scoped ESLint, and production build PASS. Build reports two existing dynamic filesystem tracing warnings in `menu-image-storage.ts`.
- Production NAS logs and MariaDB global/process connection statistics were not accessible. The outage's originating error is therefore not confirmed; HMR pool duplication is a verified development risk, while the previous server-side `Too many connections` event and current client polling show connection exhaustion is plausible but not proven for production.

## TDKON QR nearest business transition message (2026-11-13)

- Updated the shared QR business-status calculation to announce the nearest actual transition using Seoul time and Korean 12-hour labels. Early break, early close, special hours, holidays, closures, overnight shifts, and all-day schedules flow through the existing schedule resolver.
- The shared QR title component continues to refresh every 30 seconds and uses the same status result in its title card and business-hours sheet summary. No settings UI, stored hours, database schema, menu/order behavior, production DB, or NAS was changed.
- Verification: business-hours and display-model tests 19/19 PASS; scoped ESLint PASS; TypeScript PASS; production build PASS. Build reports the two existing dynamic filesystem tracing warnings in `menu-image-storage.ts`.
- Browser/mobile rendering and live customer-order interaction were not exercised in this local verification.

## TDKPOS inventory adjustment history shows today only (2026-11-13)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Confirm the shared adjustment modal/API and timestamp storage semantics | RiceStockModal, `/api/pos/rice-stock`, inventory transaction schema | PASS |
| 2 | Filter adjustment history by Seoul day only and refresh when the Seoul date rolls over | history GET query and modal history display | PASS |
| 3 | Verify date-boundary tests, TypeScript, and scoped ESLint | date helper, API route, modal | PASS |

Constraints: preserve current quantity and transaction write/calculation behavior; no schema, production DB, or NAS changes.

- Implementation: query bounds are derived from the current Asia/Seoul calendar date and converted from `+09:00` to the MySQL session time zone; returned row times are converted back to Seoul. Only adjustment history uses these bounds. A midnight timeout fetches the history-only endpoint and leaves current quantity untouched.
- Verification: Seoul midnight/month/year boundary tests 2/2 PASS; scoped ESLint PASS; TypeScript PASS. A guarded read-only check confirmed `.env.local` targets `TDK_POS_TEST`, but the connection was blocked with `EACCES`; MariaDB `CONVERT_TZ` query execution remains unverified. No database data was read or changed.

## TDKADM menu description and origin management (2026-11-14)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Confirm existing ADM menu authorization, catalog schema, DB target, and migration conventions | menus, ADM sidebar/pages/APIs, DB schema/config | PASS |
| 2 | Add language-ready menu description and origin schema plus isolated migrations | Drizzle schema, TDK_POS_TEST and production migration files | IN_PROGRESS (test DB denied CREATE) |
| 3 | Add authenticated read/write API with validation and atomic origin ordering | admin menu-description API and model tests | PASS (code/type; DB round-trip pending) |
| 4 | Add `/tdkadm/menus/descriptions` management page and submenu | ADM page, client, sidebar | PASS (production build) |
| 5 | Run model/API tests, type, lint, build, and guarded development DB checks | new feature files, `TDK_POS_TEST` only | IN_PROGRESS (DB permission blocks integration) |

Constraints: preserve existing menu management and QR/POS order behavior; only `TDK_POS_TEST` may be used for schema verification or writes. Never connect to or modify `TDK_POS`, never deploy to NAS. Existing unrelated workspace changes remain untouched. No backup or Git branch is created.

- Step 1 PASS: `/tdkadm/menus` and menu categories check `getCurrentAdminStaff` plus `canManageMenu`; protected admin APIs also call `requireAdminAccess`. `menus` has no description/origin fields; adding fields to the existing menu table is unnecessary. `.env.local` identifies `TDK_POS_TEST` (credential values were not printed). Migration convention uses explicit database pinning. Next.js app-router page/component and route-handler guidance reviewed.
- Steps 2–4 implemented: three additive, locale-aware tables keep menu copy and origin translations separate from menu/order data. The write API checks the ADM session and menu role, validates all fields, locks the menu while saving, and atomically reconciles origin rows/order. The ADM page lists existing menu/category data and supports search, edit, dirty-switch confirmation, and save status.
- Step 5 verification: model tests 4/4 PASS; TypeScript PASS; scoped ESLint PASS; production build PASS. The guarded DB connection confirmed `TDK_POS_TEST`, but CREATE returned `ER_TABLEACCESS_DENIED_ERROR`; read-only follow-up confirmed all three new tables are still missing. No DB changes occurred. DB-backed save/reload tests and authenticated browser interaction remain unverified until a DBA applies the test migration with a user granted CREATE/ALTER permissions. Production migration was only prepared and never run.

## QR menu detail order page refresh (2026-11-14)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace current QR detail, cart pricing, menu descriptions/origins, image storage, and trusted table context | QR client, catalog, ADM image APIs/schema | PASS |
| 2 | Build photo-first full-screen detail view with description/origin sheet, required and optional modifier groups, fixed total footer, and close gestures/history | shared `/qr` and `/qr/wait` client | PASS (code/type/lint; browser interaction not exercised) |
| 3 | Support multiple QR detail images with ordering, replacement crop, and individual deletion | ADM image manager and existing `menu_images` storage | PASS (code/type/lint; DB upload roundtrip not exercised) |
| 4 | Run cart/image/model tests and verify account/database safety boundaries | changed QR and image files | PASS (18 tests; TypeScript and ESLint) |
| 5 | Connect rice/sari menu choices and table headcount only if an existing explicit relationship and trusted QR session exist | existing menu/session data paths | BLOCKED (no QR-to-table session context or explicit addon-menu mapping found) |

Constraints: no schema migration or database writes, no production DB access, no NAS deployment. Do not infer menu addons from category membership or table identity from `source=table` analytics query.

- Step 1 finding: Korean QR detail descriptions and origin translations already exist in `qr_menu_descriptions` and `qr_menu_origin_*`; `menu_images` supports ordered multiple QR_LARGE rows. `menu_modifier_groups` is an explicit per-menu source for optional add-on choices and is shown under “메뉴별 추가”. `table_sessions.person_count` exists, but public QR has no trusted session lookup/token route; `source=table` is only analytics attribution.
- Step 2–3 implementation: detail UI uses QR_LARGE images (falls back to QR_THUMBNAIL), database descriptions and origins; origin sheet participates in history and closes first. QR_LARGE upload now appends; ADM supports ordering, re-cropping, and deleting individual detail images. QR_THUMBNAIL replacement remains single-image behavior.
- Step 4 verification: QR cart, QR analytics, crop, and menu-description model tests 18/18 PASS using `node --experimental-strip-types --test`; TypeScript PASS; scoped ESLint PASS. Browser/mobile interaction and DB upload/API roundtrip were not run. No production or development database connection/write was attempted.
- Step 5 remains unimplemented until a trusted table-session context and explicit menu-addon relation exist. No migration was added and no rice/sari category entries are guessed into the order.
## QR short-description input and display truncation (2026-11-14)

- Removed the two-line/manual-break validation that blocked ADM saves. The existing 1,000-character stability limit remains, and the server stores the submitted short-description string including manual line breaks and edge whitespace without trimming or truncating it.
- Kept the ADM preview and customer QR card at the same 12px, 1.375 line-height, pre-line, two-line-clamp style. ADM now shows a neutral note that QR displays at most two lines and ellipsizes overflow; save is enabled for dirty values regardless of measured line count.
- The existing PUT accepts short-only, detail-only, origin-only, and empty records; no database/schema/API changes were needed. Detailed-description behavior and maximum length were not changed.
- Verification: QR menu-description model tests 6/6 PASS; TypeScript PASS; scoped ESLint PASS. No browser/mobile visual session or DB roundtrip was run.

## ADM per-menu QR add-on management (2026-11-14)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace menu/modifier relations, linked-menu support, QR cart pricing, wait-order validation, and admin authorization | schema, ADM menu APIs, QR catalog/cart/order paths | PASS |
| 2 | Select an isolated data model that preserves POS/KDS behavior and prepare only a development-pinned migration if needed | schema and migration | PASS (reuse existing relation; no migration) |
| 3 | Implement authorized per-menu read/write, copy, add/remove, dedupe, and ordering APIs | ADM API/model | PASS (type/lint; DB round-trip pending) |
| 4 | Add standalone ADM submenu and two-pane management UI | admin navigation/page/client | PASS (production build; browser interaction pending) |
| 5 | Connect menu-specific add-ons, prices, order snapshots, and selection limits in QR without changing rice/sari choices | QR catalog/cart/wait-order paths | PASS (model/cart tests; DB order round-trip pending) |
| 6 | Verify model/API, order totals, TypeScript, scoped ESLint, diff, and record DB/browser limitations | changed feature files | PASS (local checks complete; DB/browser integration explicitly deferred) |

Constraints: preserve existing menu, modifier, POS, KDS, QR wait-order, and rice/sari behavior; do not change `TDK_POS`, apply migrations, deploy, or restart services. Existing unrelated workspace changes must remain untouched. Do not create a branch or backup.

- Step 1 finding: `modifier_options.linked_menu_id` plus a per-base-menu `menu_modifier_groups` link already models a selectable existing menu, while `order_item_options` snapshots option name and unit price. QR cart serialization already carries modifier IDs; no extra order table is needed.
- Step 2 decision: dedicate modifier groups with an internal QR-only name marker, derive addon label/price from the linked active menu, filter those groups from the POS catalog/order-option validation, and keep accepted order snapshots in the existing order option rows. No schema migration is planned.
- Step 3–5 implementation: added authenticated ADM read/save/copy endpoints, the `/tdkadm/menus/addons` two-pane editor, ordered add/remove and copy-with-confirmation, QR menu-name/current-price projection from linked active menus (including QR-hidden menus), a maximum of four selected add-ons, and order-time option-name/price snapshots for QR wait orders. QR-only marker groups are omitted from POS catalogs and rejected by regular POS order validation; existing rice/sari relationships remain untouched. Schema and migration files were not changed.
- Step 6 verification: add-on model and QR cart tests 8/8 PASS; TypeScript PASS; scoped ESLint PASS; production build PASS; `git diff --check` PASS (Git printed repository-wide LF/CRLF notices only). No `TDK_POS_TEST` database write, DB/API round-trip, authenticated ADM browser flow, or physical mobile QR order was performed. Existing build warnings in `menu-image-storage.ts` remain unrelated. Production DB/NAS were not accessed.

## QR legacy add-on source duplication (2026-11-14)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace QR optional-group catalog/rendering and legacy/new relation creation | QR catalog/client, addon admin model, modifier foundation script | PASS (two independent groups confirmed in code) |
| 2 | Restrict QR `메뉴별 추가` to ADM marker groups; isolate remaining optional groups and prevent legacy selection/pricing | QR catalog/client/cart validation | PASS |
| 3 | Verify addon order identity, price/selection constraints, TypeScript, ESLint, diff; document unavailable live DB IDs | QR tests and static checks | PASS (static/model checks; live DB/browser IDs unavailable) |

Constraints: do not alter legacy modifier rows or POS/KDS behavior; only the ADM-linked addon group may feed the QR `메뉴별 추가` area. Do not access `TDK_POS` or deploy/restart NAS. The earlier `TDK_POS_TEST` connection hit connection exhaustion; do not retry the DB in this task.

- Step 1 finding: `scripts/apply-order-modifier-foundation.mjs` creates one shared group named `추가메뉴`, assigns its four menu-linked options to each person-menu, and attaches that group to five base menus. The ADM feature separately creates a group named `__TDKON_QR_ADDON__:<baseMenuId>` for each base menu. `loadQrMenuCatalog` returns both group sources, then `QrMenuClient` puts every optional group (`minSelect === 0`) into the same `메뉴별 추가` section. The repeated items are therefore distinct modifier-option IDs from the shared legacy group and the ADM-linked per-menu group; it is not a duplicate render of one group. Exact live numeric IDs are not readable without the unavailable development DB connection.
- Step 2 implementation: `loadQrMenuCatalog` now excludes the known legacy `추가메뉴` group used by the modifier-foundation script. It tags remaining groups by source, verifies a QR add-on marker matches the current base menu ID, and emits only per-menu ADM-linked groups under `메뉴별 추가`. Other optional modifier groups remain available in a separate `기타 옵션` section. QR wait cart validation and totals use this same filtered catalog, so the hidden legacy option IDs cannot enter newly created or edited QR wait orders. POS catalog/order paths and existing stored orders are unchanged. ADM-linked duplicate connections are deduplicated by linked menu ID, not menu label.
- Step 3 verification: add-on and QR cart model tests 9/9 PASS; TypeScript PASS; scoped ESLint PASS; production build PASS; `git diff --check` PASS (LF/CRLF notices only). The two existing menu-image storage tracing warnings remain. Browser interaction and actual order round-trip were not run. The `TDK_POS_TEST` connection was not retried due the previously recorded connection exhaustion, so live numeric group/option IDs and stored rows remain unverified. Production DB/NAS were not accessed.

## QR add-on per-item quantities and cart total (2026-11-14)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace add-on quantity, cart price/count, QR wait create/edit, POS confirmation, and KDS display semantics | QR client/cart/order APIs, POS wait-order, KDS | PASS |
| 2 | Implement independent add-on quantities and detail footer count/price without changing ordinary option pricing | QR client and cart model | PASS |
| 3 | Preserve independent add-on quantities and totals through QR wait-order snapshots and POS/KDS order items | QR wait-order validation and confirmation | PASS |
| 4 | Add targeted quantity/pricing/order tests; run TypeScript, scoped ESLint, build, and diff check | changed files | PASS |

Constraints: only ADM-linked QR add-ons use independent quantities. Preserve ordinary modifier and rice/sari behavior, existing POS/KDS layout, and production data. Do not connect to either DB again in this task because the prior `TDK_POS_TEST` attempt exhausted connections; no production DB/NAS/deploy actions. Browser interaction and live DB round-trip must be reported as unverified if unavailable.

## ADM QR add-on divider and spacer entries (2026-11-15)

| Step | Goal | Scope | Status |
| --- | --- | --- | --- |
| 1 | Trace current ADM add-on ordered links, copy/save APIs, QR catalog projection, and order-option filtering | add-on model, APIs, QR catalog/client | PASS |
| 2 | Define display-only ordered entries using existing modifier-option rows without changing schema | add-on model/service and tests | PASS |
| 3 | Update ADM add/remove/move/copy/save/read flows for menu, divider, and spacer entries | add-on admin client/API/service | PASS (static checks; DB round-trip not run) |
| 4 | Project ordered display entries to QR while keeping only actual menu entries selectable/orderable | QR catalog/client/cart | PASS (static checks; browser not run) |
| 5 | Run model tests, TypeScript, scoped ESLint, build if applicable, diff check; record DB/browser limits | changed files | PASS |

Constraints: do not modify production or development DB data, schema, NAS, deployment, POS/KDS design, or existing addon quantities/pricing. Display-only entries must never become cart/order options. Preserve unrelated working-tree changes.

- Step 2 decision: persist divider/spacer as dedicated marker rows in the existing QR add-on `modifier_options` group, with null linked-menu IDs, generated option IDs, and the same sort-order sequence. This preserves repeated entries and copy position without a new table or migration.
- Step 3 implementation: ADM read/save/copy APIs now exchange ordered tagged entries, preserve old `addonMenuIds` writes for compatibility, reuse or insert marker rows, and deactivate removed rows without deleting history. The editor can add, move, and remove repeated divider/spacer entries alongside menu rows.
- Step 4 implementation: QR catalog projects a separate ordered display-entry list. Only linked-menu rows remain modifier options; marker rows render as a 1px divider or 20px spacer and never enter selection, price, cart quantity, or order snapshots.
- Step 5 verification: add-on model, QR cart, and POS summary tests 18/18 PASS; TypeScript PASS; scoped ESLint PASS; Production build PASS; `git diff --check` PASS (LF/CRLF notices only). No DB round-trip or ADM/QR browser test was run; development and production DBs and NAS were not accessed.

## TDKON menu-number removal — 2026-11-17

| Step | Goal | Status |
| --- | --- | --- |
| 1 | Trace menu_number/menuNumber usages and DB objects; keep menu_code and menu_id | PASS |
| 2 | Confirm sort order uses menus.sort_order and back up TDK_POS_TEST menus | PASS |
| 3 | Remove menu-number UI, API, POS card, and schema references; add guarded DB migrations | PASS |
| 4 | TypeScript, scoped ESLint, production build, and diff checks | PASS (full ESLint has unrelated repository errors) |
| 5 | Drop menu_number in TDK_POS_TEST and verify retained rows/references | BLOCKED: tdk_pos has no ALTER privilege on TDK_POS_TEST; server denied DDL before changes |
| 6 | Compare TDK_POS schema and prepare production change | PASS (read-only schema comparison); production backup/application pending development completion and explicit approval |

- The verified local logical backup is `.codex-backups/menu-number-removal/TDK_POS_TEST_menus_pre_menu_number_drop_20261117.json` (41 menu rows, IDs, sort orders, and full menu row data; SHA-256 `d826147cd59807550d4af60daf10ea553566c13c280e248aef68da16bf388c8e`).
- POS, ADM, and QR menu order already uses category/menu `sort_order` with menu ID tie-breaking. No menu_number index, foreign key, view, trigger, routine, or `ORDER BY` dependency was found. menu_id relationships and order tables were not modified.
- TDK_POS has the same menus columns/indexes/menu_id references as TDK_POS_TEST; its menu count is 35 versus 41 in the development database. No production DDL or full backup was performed.
- Focused ESLint and TypeScript pass; `next build` passes with two existing filesystem-tracing warnings. Full ESLint reports 33 errors and 2 warnings in unrelated existing files, including existing React Compiler findings in PosShell.
## TDKADM 사이드바 권한별 누락 — 2026-11-18

| 단계 | 작업 목표 | 수정 대상 | 완료 기준 | 검증 | 상태 |
|---|---|---|---|---|---|
| 1 | 사이드바 정의·라우트별 Shell·권한 전달·Git 변경 이력 조사 | AdminSidebar, AdminWorkspaceShell, 호출 페이지, auth/permissions | 누락 조건과 반복 경로 특정 | 읽기 전용 코드·Git·OWNER 역할 확인 | PASS |
| 2 | 공통 메뉴 정의와 필수 권한 전달로 페이지 간 사이드바 일관성 보장 | admin-navigation, shell 권한 helper, direct page shells | 실제 역할 필터 유지, 누락된 OWNER 메뉴 복원, 기본 false 누락 방지 | OWNER/MANAGER/일반직원 메뉴 테스트 4/4 PASS | PASS |
| 3 | TypeScript·ESLint·빌드·브라우저 확인 및 결과 기록 | 변경 파일, PLANS.md | 정적 검사 통과, 제한 사항 명시 | TypeScript, 변경 파일 ESLint, build, diff 검사 PASS; 로그인 브라우저 검증 불가 | PASS (브라우저 미검증) |

분석 결과: 2026-11-13 커밋에서 `canManageMenu` 조건부 필터가 추가됐으나 `/tdkadm/menus` 페이지가 그 이전부터 `AdminWorkspaceShell`에 권한 props를 전달하지 않아 기본 `false`가 적용된다. 다른 직접 렌더링 페이지들도 권한 props 전달 방식이 달라 페이지 이동 시 허용 메뉴가 달라질 수 있다. OWNER 두 계정은 개발·운영 DB 모두 활성 OWNER로 읽기 확인했고 계정 변경은 하지 않았다.

수정 결과: 사이드바 메뉴/권한 필터를 `src/lib/admin-navigation.ts` 한 곳으로 모으고 메뉴 전용 화면의 중복 그룹도 공통 정의를 재사용하게 했다. 셸 권한 props를 필수로 바꾸고 보호 레이아웃 및 직접 셸을 렌더링하는 ADM 페이지 모두 현재 직원의 권한 helper 결과를 전달한다. 네 가지 OWNER/MANAGER/일반 직원/메뉴 전용 메뉴 테스트, TypeScript, 변경 파일 ESLint, `next build`가 통과했다. 빌드에는 메뉴 이미지 파일 경로 추적 관련 기존 경고가 두 건 있으며 사이드바 변경과 무관하다. 인증된 브라우저 세션은 제공되지 않아 실제 UI 확인은 수행하지 않았다.
## TDKON QR 매운맛 표시 차이 조사 — 2026-11-18

| 단계 | 목표 | 완료 기준 | 상태 |
|---|---|---|---|
| 1 | `/qr`, `/qrorder/order`, `/q/[identifier]` 실제 라우트와 매운맛 렌더링/Git 이력 추적 | 양쪽 QR 화면의 컴포넌트·보안 모드와 문자열 함수 특정 | PASS |
| 2 | 개발/공개 운영 페이지 번들, 공개 카탈로그 응답, 캐시와 서비스워커 확인 | 실제 번들 로직 및 매운맛 데이터 차이 비교 | PASS |
| 3 | 사용자가 본 새 QR의 실제 인코딩 URL 및 locale과 공개 운영 응답 대조 | 보고된 괄호 표시가 현재 공개 서비스에서 재현되는지 확인 | IN_PROGRESS |
| 4 | 필요한 최소 코드 정리와 TypeScript·ESLint·빌드 검증 | 근거가 확인된 경우에만 변경, 기존 주문 의미 유지 | IN_PROGRESS (TypeScript/ESLint/diff PASS; 코드 변경이 없어 빌드 미실행) |

초기 조사 결과: 저장소에는 `/qr` 및 `/qrorder/order` 모두 같은 `src/app/qr/QrMenuClient.tsx`를 사용하며 QR 진입 인증 흐름은 `/q/[identifier]`에서 별도로 유지된다. 매운맛 텍스트 함수도 `qrOptionLabel` 한 곳이며 한국어 locale에서만 QR 설명을 괄호로 붙인다. 로컬 개발 API에는 매운맛 20행 전체의 설명이 있으나 공개 운영 API에는 설명이 비어 있다. 공개 운영 `/qr` 및 `/qrorder/order` 번들에는 현재 저장소와 동일한 `qrOptionLabel` 구현이 있고 HTML/API는 no-store이며 서비스워커 사용은 확인되지 않았다. 따라서 현재 공개 URL에서 보고한 괄호 표시가 생기는 경로는 재현되지 않았으며, 새 QR의 실제 인코딩 URL 확인이 남아 있다. 코드나 DB는 수정하지 않았다.

## TDKON QR 상호박스/상단 주문 바 — 2026-11-18

| 단계 | 목표 | 완료 기준 | 상태 |
|---|---|---|---|
| 1 | 상호박스·주문 바·테이블 번호·4단계 스냅 연결 추적 | 메뉴 화면과 주문내역 화면의 공유 범위 및 기존 좌표 특정 | PASS |
| 2 | 메뉴 화면의 파란 주문 바 제거, 상호박스 3열 재배치, 인증된 테이블 번호 표시 | 기존 주문 전송, 영업 안내, 각 라우트의 4단계 스냅 보존 | PASS |
| 3 | TypeScript·ESLint·회귀 테스트 및 가능한 브라우저 확인 | 모바일 겹침, 기본/주문/주문내역 화면과 기능 검증 | PARTIAL |

분석 결과: `/qrorder/order` 메뉴 화면에만 `QrOrderTitleBar title="주문하기"`가 고정 오버레이로 표시되며, 이 컴포넌트는 별도의 주문 클릭 동작이 없다. 주문 전송은 장바구니의 기존 `submitTableOrder` 버튼이 처리한다. 파란 바의 높이와 접촉 밀림 계산은 상호박스의 top 스냅 계산에 연결되어 있었고, 파란 바 컴포넌트는 주문내역 화면에서도 상태 표시용으로 사용된다. 메뉴 화면에서만 바를 제거하며 주문내역용 바는 유지한다. 테이블 번호는 인증된 `GET /api/qr/table-orders` 응답의 `tableNo`를 사용한다.


## TDKON QRS 주문대기 화면 및 QR 공유

| 단계 | 목표 | 완료 기준 | 상태 |
|---|---|---|---|
| 1 | 주문대기 화면, 주문 API, KDS 시각, 초대 토큰 흐름 조사 | 합산 기준·실제 조리 상태·기존 공유 정책 확인 | PASS |
| 2 | 주문대기 전용 상단 고정 상호박스, 집계/상세 탭 및 반응형 화면 구현 | 메뉴 화면/4단계 스냅/토큰 인증 불변 | PASS |
| 3 | 기존 초대 API로 공유 모달·QR·링크 공유 구현, KDS 타임스탬프 연결 | 만료·취소·권한 정책 보존, 중복 발급 억제 | PASS |
| 4 | TypeScript·ESLint·관련 테스트·diff 및 가능한 브라우저 검증 | 확인한 항목과 미검증 항목을 구분 보고 | IN_PROGRESS |

조사 결과: 주문대기는 /qrorder의 QrOrderHistory이며 5초 주기로 /api/qr/table-orders를 조회한다. 이 API는 이미 주문 회차, 옵션, 메뉴별 금액, KDS 상태, POT 후조리 타이머를 반환한다. 초대 공유는 /api/qr/order-invites가 기존 토큰 해시/만료/현재 세션 검증을 수행하므로 이를 재사용하며, 화면 진입 때가 아니라 사용자가 QR 공유를 누를 때만 발급한다. 현재 총액은 PENDING/ACCEPTED 주문만 합산한다.


검증 결과: TypeScript와 변경 파일 ESLint 통과, QR 주문내역 집계·QR 타이틀·장바구니·영업시간 테스트 31개 통과, 로컬 개발 서버에서 /qrorder와 /qr HTTP 200 및 주문대기 화면 요소 제거/일반 QR AI 메뉴도우미 유지 확인. 실제 브라우저/400px viewport 시각 검증은 실행할 브라우저 자동화 도구가 없어 미완료이며 stage 4는 IN_PROGRESS로 유지한다. DB 변경과 운영 배포는 하지 않았다.


## TDKON QRS QR 접속 유형별 종료 버튼

| 단계 | 목표 | 완료 기준 | 상태 |
|---|---|---|---|
| 1 | QR 라우팅, 이미지 레이어, 장바구니 저장 및 테이블 인증 흐름 조사 | 일반/테이블/대기 QR 경로와 상호박스 덮개 관계 확인 | PASS |
| 2 | 이미지 컨테이너 내부 종료 버튼 및 일반 QR 종료 확인/안내 구현 | 이미지 레이어에 종속되고 대기 QR/기존 스냅 불변 | PASS |
| 3 | 테이블 QR의 장바구니별 종료·인증 확인 후 주문내역 이동 구현 | 토큰·장바구니 유지, 미인증 상태는 이동 차단 | PASS |
| 4 | TypeScript·ESLint·QR 회귀 테스트·diff 및 가능한 브라우저 확인 | 결과와 브라우저 미검증 범위를 구분 | IN_PROGRESS |

분석 결과: /q/[identifier]에서 유효한 TABLE_ORDER QR은 토큰 쿠키를 설정한 뒤 /qrorder/order 또는 /qrorder로 이동하며, /qrorder/order만 	ableOrderMode를 전달한다. 식당 앞 메뉴는 /qr에서 같은 QrMenuClient를 사용하고, /qr/wait는 별도의 waitingMode이므로 종료 UI 대상에서 제외한다. 대표 사진은 QrTitleCarousel의 fixed hero(z-0), 메뉴 콘텐츠는 z-10 위에 렌더되어 있어 버튼을 hero 내부에 추가하면 상호박스/콘텐츠가 이미지와 버튼을 함께 덮는다. 장바구니는 기존 localStorage 저장 효과로 유지된다.


검증 결과: TypeScript, 변경 파일 ESLint, QR 타이틀/장바구니 테스트 16개 통과. 로컬 서버의 /qr, /qrorder/order, /qr/wait는 HTTP 200이며 종료 버튼은 일반/테이블 QR에서만 서버 렌더링되고 대기 QR에는 없음을 확인했다. 실제 400px 브라우저 조작, 가려진 hit-testing, 테이블 인증·장바구니 동작, 브라우저 close 동작은 자동화 브라우저가 없어 미검증이므로 단계 4는 IN_PROGRESS로 유지한다. DB 및 운영 배포는 하지 않았다.


## TDKON QRS X 버튼 주문내역 이동 오류

| 단계 | 목표 | 완료 기준 | 상태 |
|---|---|---|---|
| 1 | X 클릭부터 주문내역 라우트의 인증·빈 주문 처리까지 추적 | 이동/되돌림 조건을 코드 기준으로 특정 | PASS |
| 2 | 서버 주문 배열 확인, 빈 주문 안내, 승인대기 주문 이동 처리 | 장바구니 보존, 무효 세션 차단 | PASS |
| 3 | 집계 로직 단위 테스트, TypeScript·ESLint·diff 및 라우트 검증 | 검증되지 않은 브라우저 흐름은 명시 | PASS |

원인 분석: X 버튼은 /api/qr/table-orders의 성공과 	ableNo만 확인한 뒤 /qrorder로 이동했으며 주문 배열은 확인하지 않았다. /qrorder 화면은 API의 orders.length === 0일 때 /qrorder/order로 다시 보내므로, 주문 없는 테이블에서는 이동 후 원래 메뉴로 되돌아올 수 있다. PENDING도 배열에 존재하는 제출된 주문이므로 접수/승인 여부와 무관하게 주문내역으로 이동시키고, 빈 배열일 때만 현재 메뉴에서 안내한다.


검증 결과: 주문 판별 모델에서 빈 배열은 없음, PENDING·CANCELLED 기록은 있음으로 처리하는 테스트를 추가했고 QR 주문내역/타이틀/장바구니 테스트 18개, TypeScript, ESLint, diff 검사를 통과했다. 인증 쿠키 없는 로컬 API 요청은 401을 반환해 무인증 접근이 차단됨을 확인했다. 실제 tableNo 1의 API 응답과 브라우저 상호작용은 현재 브라우저 인증 세션을 사용할 수 없어 확인하지 못했다.

## TDKON QRS Table QR sharing

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace table QR authentication and active sticker URL mapping | Existing `/q/[identifier]` route, session resolver, QR tables and public URL helper reviewed | PASS |
| 2 | Add an authenticated read-only endpoint and QR sharing dialog | Endpoint resolves only the active QR linked to the authenticated table; no token creation; UI uses the same URL for QR, copy and share | PASS |
| 3 | Run TypeScript, focused ESLint, production build and diff review | Authenticated browser/mobile checks are recorded separately because no customer session is available | PASS |

## TDKON 1단계 — QR 토큰 상태 및 POS·HOS 테이블 표시

| 단계 | 목표 | 확인 기준 | 상태 |
|---|---|---|---|
| 1 | QR 세션 발급·검증·초기화, POS/HOS 갱신 및 테이블 표시 흐름 조사 | QR 세션 상태/12시간 유효 기준, 현재 주문 대기 판별과 화면 슬롯 확인 | PASS |
| 2 | 공통 서버 조회로 테이블별 유효 토큰과 미처리 QR 주문 상태 제공 | POS/HOS가 같은 활성 QR 세션 및 PENDING 주문 데이터 사용 | PASS |
| 3 | POS/HOS 테이블 번호 하단에 상태 아이콘/QR 표시 | 크기·위치·클릭 동작 유지, 다중 테이블 독립 표시 | PASS |
| 4 | TypeScript, ESLint, 관련 테스트 및 diff 검증 | 검증 결과와 브라우저 미검증 범위를 구분 보고 | IN_PROGRESS |

## TDKON Stage 2 — QR Orders Tab and Table List UI (2026-11-18)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Extend the shared active-token query with issuance time, table number, pending state, and registered party counts | Uses current active token/sticker/session and pending QR order rules; no schema change | PASS |
| 2 | Add a stable token-issuance-ordered QR table list and selection pane to POS and HOS | Two-line list rows, unregistered people remain explicit, selecting a table is local and never changes on new orders | PASS |
| 3 | Preserve default table screen and existing POS/HOS workflows | POS defaults to Tables; HOS defaults to its existing table canvas; HOS retains its existing routes and has no takeout/reservation/waiting top-level screens | PASS |
| 4 | Run focused tests, TypeScript, ESLint, build, and diff review | Browser/device checks and existing unrelated lint findings are reported separately | IN_PROGRESS |

Verification update: `tsc --noEmit`, focused ESLint for the QR workspace, list model, shared data loader, HOS and POS route passed. Seven focused QR list/token indicator tests passed. `next build` completed successfully; it emitted the existing dynamic filesystem tracing warnings in `src/lib/menu-image-storage.ts`. `PosShell.tsx` ESLint still reports the pre-existing React Compiler manual-memoization errors and unused `handlePosExit` warning, so the full modified-screen lint stage remains partial. `git diff --check` passed. No browser/device validation, DB mutation, schema change, or deployment was performed.

## TDKON Stage 3 — QR Order Detail View (2026-11-18)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace QR order session/table ownership, statuses, option snapshots, AI helper use tracking, and billing policy | Reuse `qr_orders` history and `PENDING`/`ACCEPTED` billing policy; AI helper has only a preparation toast and no usage record; no schema change | PASS |
| 2 | Add shared authenticated read-only QR order history for POS and HOS | Restrict to the selected table's currently valid QR session and current TABLE_ORDER sticker; no approval/rejection mutation | PASS |
| 3 | Show token info, order count/amount, newest-first rounds, line items/options, and statuses | Keep selection stable; poll details while selected; token cancel and pending decision buttons remain UI-only | PASS |
| 4 | Run focused tests, TypeScript, ESLint, build, diff review, and browser checks | Browser checks are reported separately when unavailable | IN_PROGRESS |

Verification update: `tsc --noEmit` passed; focused ESLint for the shared detail UI, staff history API, HOS/POS loaders, and QR history models passed with no findings. Eleven QR history, round ordering, token list, and billing tests passed. `next build` completed successfully and includes `/api/qr/staff-order-history`; only the existing `menu-image-storage.ts` dynamic filesystem tracing warnings were emitted. `git diff --check` passed. POS/HOS live records and browser screens were not available for interactive verification; approval/rejection and token cancellation remain disabled UI. No DB/schema change or deployment was made.

## TDKON Stage 4 — QR Order Processing and Token Cancellation

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace QR approval/rejection, POS order/KDS delivery, customer history, and token invalidation | Reuse the existing transactional QR decision endpoint; identify static sticker retirement behavior and pending-order guard | PASS |
| 2 | Enable approval and confirmed rejection from the selected table panel for both POS and HOS | Preserve one-time PENDING transition and refresh authoritative data after conflicts | PASS |
| 3 | Add confirmed token cancellation with pending-order safety and invalidate existing shared sticker URLs | Close active table QR sessions and retire current sticker only after no PENDING orders remain; preserve order rows | PASS |
| 4 | Run race/status, amount/history, TypeScript, ESLint, build, diff and available browser checks | No schema change or operating deployment | PASS |

Verification update: confirmed that accepted QR orders are inserted as standard accepted POS orders with ordered items, and `syncKdsOrders()` materializes eligible open-session orders into `kds_tasks`; rejected QR orders do not create POS orders. The existing QR decision row lock and PENDING guard prevent a second decision after the first commits. Token cancellation blocks when related QR orders remain PENDING, closes active QR sessions, revokes invites, retires the linked table sticker (so existing `/q/[identifier]` links cannot mint a new session), and preserves QR/order rows. Added the same QR manager authorization used by sticker retirement. Re-ran `tsc --noEmit`, focused ESLint, 13 QR history/policy/list/indicator tests, production build, and scoped `git diff --check`; all passed. Build emitted only the existing dynamic filesystem warnings in `menu-image-storage.ts`. No browser automation is available in this environment; database-backed concurrency and cancellation checks, POS/HOS browser/device validation, actual QR rescan, and live customer/KDS synchronization remain unverified. No database migration or operating deployment was performed.

## TDKON Stage 5 - QR tab navigation and request alerts

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace POS/HOS table click, QR order polling, and request message UI | Preserve occupied-table click behavior and current non-QR request messages | PASS |
| 2 | Route empty pending-QR table clicks and alert actions to the selected QR order table | Blue-token/no-token/occupied table clicks keep their existing action | PASS |
| 3 | Detect accepted QR order submissions in both clients and show deduplicated clickable alerts | Events are sourced only from inserted qr_orders rows; both clients share the authenticated endpoint and deduplicate by order ID | PASS |
| 4 | Verify full workflow and QR/POS/KDS regressions; record browser and live-system limits | No production DB or NAS changes | IN_PROGRESS |

Verification update: added the shared authenticated notification cursor API, 3-second POS/HOS polling, order-ID deduplication, exact Korean alert text, clickable table routing, live QR indicator refresh, and empty pending-QR table shortcut with newest pending order highlight. Token/menu/cart/page-view events do not create notifications because the API reads only persisted qr_orders. TypeScript and production build passed; 22 focused notification, QR policy/history/list/indicator, and POS summary tests passed; ESLint passed for changed files except PosShell.tsx, where the existing refresh-return state update and React Compiler memoization findings remain. The build emitted the existing menu-image-storage.ts dynamic filesystem tracing warnings. Interactive POS/HOS, connected database, customer QR rescan, and live KDS verification were unavailable, so full workflow validation remains IN_PROGRESS. No production DB change or NAS deployment was made.
## TDKON - QR token conflicts and full order flow audit (2026-11-18)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace token issuance/sharing, order submission/decision, checkout, session reset, and KDS | Confirm source-level rejection condition and timestamp/session ownership semantics; individual DB row remains unavailable | PASS |
| 2 | Fix verified session/order conflict behavior without weakening occupancy protection | First QR-created table session adopts same-table active unbound sessions with pending orders; existing POS session still blocks unbound orders | PASS |
| 3 | Add persistent rejected-order hiding only if current schema has a safe supported field/table | Persist staff hide action in existing audit_logs; never delete QR order rows or affect customer history | PASS |
| 4 | Verify checkout closes temporary QR sessions while preserving fixed QR stickers and history | COMPLETE closes QR sessions and revokes invites; token cancellation preserves the assigned fixed sticker | PASS |
| 5 | Run focused regression, TypeScript, ESLint, build, and available integration checks | 89 focused QR/POS/KDS policy and summary tests, TypeScript, ESLint, and production build pass; live DB/browser/KDS scenarios remain unverified | IN_PROGRESS |

Findings: the exact rejection note is written only when an order's QR session is still unbound (session_id IS NULL) while the table already has an OPEN DINE_IN session. The first accepted standalone QR order creates the table session and previously bound only its own qr_session_id; another customer's independently scanned token with a pending order remained unbound and was then rejected. The acceptance transaction now adopts all active unbound QR sessions on that table that own PENDING orders, but only when there was no open table session before acceptance. A pre-existing POS session continues to reject unrelated unbound QR orders; invite-linked tokens already share the bound session.

Timestamp findings: customer QR tokens use a 12-hour fixed lifetime from qr_sessions.created_at; lastActiveAt does not extend it. The staff table label is MIN(created_at) across the table's active QR sessions, so it is the earliest active token for that table, not necessarily the token that submitted each order. New QR order ordered_at values now use the database CURRENT_TIMESTAMP default, matching token issuance's DB clock. Expired tokens remain unusable, while their still-pending orders remain visible to staff and are not dropped from QR history. The supplied 11:47/07:31 row could not be queried: the local environment targets TDK_POS_TEST and the read-only connection returned EACCES. The source-level rejection condition is confirmed, but that specific row's qr_session_id and stored timestamps are not independently verified.

Lifecycle findings and changes: explicit checkout COMPLETE previously closed table_sessions but not qr_sessions or invites. It now closes all active QR sessions attached to the completed session or its table and revokes its invite links. COMPLETE, manual close, and table cancellation now block while PENDING QR orders exist, so closure cannot strand a request. Partial payment and payment cancellation still do not close table use. The prior staff token-cancel route retired qr_codes and removed qr_table_links; it now closes temporary QR sessions and revokes invites while preserving the fixed sticker assignment and code. Rejected QR orders remain in qr_orders and do not cancel tokens. Staff deletion of a rejected round is a durable audit_logs event (QR_ORDER_HIDE / QR_ORDER); POS/HOS history hides it after refresh, while customer order history and settlement rows remain unchanged. Server deletion rechecks authentication and REJECTED status under a row lock. No schema or operational data was changed.

Verification update: 89 focused tests passed, including multi-session adoption/occupancy policy, hide eligibility, token list expiry behavior, QR history, POS summaries, and KDS grouping. TypeScript, changed-file ESLint, production build, and scoped git diff --check passed. Build emitted the existing menu-image-storage.ts dynamic filesystem tracing warnings. The read-only TDK_POS_TEST database connection was denied (EACCES), so row-level reproduction, concurrent DB transactions, POS/HOS browser flows, customer QR rescan, payment/reset integration, and live KDS synchronization remain unverified. No operating DB writes or NAS deployment were performed.

Pre-change checkpoint: checkpoints/20261118-qr-full-flow-prechange.zip.

Final verification addendum (2026-11-18): fixed the staff notification cursor query to use `latestOrderId` instead of the MariaDB-reserved alias `cursor` reported by the runtime error screen. Removed row locks from pending-order existence reads in closure/cancellation guards to avoid lock inversion with QR approval; these transactions continue to lock the table/session rows they mutate. Re-ran TypeScript, changed-file ESLint, production build, and diff check successfully. Focused QR/POS financial regression tests: 23 passed. Full repository test discovery: 471 passed / 41 environment-dependent failures, limited to test DB EACCES and Chrome automation timeouts. The full environment run is not a QR flow PASS. Post-change checkpoint refreshed after this addendum. Live MariaDB SQL execution, row reproduction, POS/HOS browser, customer QR, concurrency, and KDS integration remain unverified; no DB/schema changes or deployment were performed.

## TDKON 2nd task - invitation token expiry aligned to the first QR order session (2026-11-19)

Status: implementation complete; code-level verification PASS. The customer-session lifetime remains six hours, and the development test-token lifetime remains thirty minutes. New invitation expiry is calculated in MariaDB as the first accepted QR order owner's `qr_sessions.created_at + QR_ORDER_ACCESS_MAX_AGE_SECONDS`; invitation creation or reuse does not extend it. Invite redemption clamps the new customer's cookie to the smaller remaining time of the invitation and the original table-session deadline. Bound customer-token authentication, POS/HOS active-token indicators, and staff QR history use the same root deadline. No schema or operational data change was made.

Verification: 18 focused QR expiry/order/session tests passed; TypeScript, changed-file ESLint, production build, and scoped `git diff --check` passed. Build emitted the existing `menu-image-storage.ts` dynamic filesystem warnings. DB-backed invite expiry/redeem and POS/HOS integration were not run; no NAS deployment was performed. Pre-change checkpoint: `checkpoints/20261119-qr-invite-session-expiry-prechange.zip`.

## TDKON - TDKADM QR usage history and anomaly indicators (2026-11-19)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace QR sticker, audit, customer session, cart, order, and checkout storage and authorization | Only events with a direct QR ID are attributed; identify data that requires schema support | PASS |
| 2 | Add a manager-authorized, read-only per-QR history API and separate history page | Validate QR ID, return only records whose audit entity ID matches that QR, never infer past use from current table | PASS |
| 3 | Open the history page from the QR image and show supported events plus explicit unavailable metrics | Preserve image dimensions, test-window action, and QR lifecycle; no invented session/order events | PASS |
| 4 | Run focused tests, TypeScript, changed-file ESLint, production build, and scoped diff review | Report unavailable live DB/browser validation and any schema-dependent follow-up | PASS |

Checkpoint before implementation: `checkpoints/20261119-qr-usage-history-prechange.zip`.

Verification update: the manager-authorized read-only history API and protected history route are implemented. The QR image opens the selected code's history in a separate tab. The viewer includes issue time, current mapping/status, and up to 200 QR-ID-scoped audit events (issue, mapping/target changes, unassignment, retirement); scan, invite, cart, QR order, and checkout metrics remain explicitly unavailable because those records have no fixed QR ID relationship. 93 QR-related automation tests passed, including two new history mapping/attribution tests. TypeScript, changed-file ESLint, production build, and scoped diff check passed. Build emitted only the existing dynamic filesystem tracing warnings from src/lib/menu-image-storage.ts. Browser and live database verification were unavailable. No schema change, operating DB access/write, or NAS deployment was performed.

## TDKON - QR fixed-sticker access anomaly monitoring (2026-11-19)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace fixed QR lookup, token reuse/issuance/failure points, existing history, and business-hours settings | Use only direct QR ID; distinguish malformed identifiers that cannot be attributed | PASS |
| 2 | Record minimum QR access outcome using the existing audit log structure without blocking customer routing | Persist issued, reused, and typed failure events; logging errors do not alter auth response | PASS |
| 3 | Detect after-hours, 5-minute repeat access/failure, and retired QR attempts in history and the QR list | Show one investigation badge per QR; do not treat findings as confirmed abuse | PASS |
| 4 | Run focused tests, TypeScript, ESLint, production build, and review retention/performance limits | No schema/operating DB/NAS changes; report unverified live DB/browser behavior | PASS |

Checkpoint before implementation: `checkpoints/20261119-qr-access-monitor-prechange.zip`.

Verification update: fixed table QR attempts are written to the existing audit_logs table as QR_ACCESS_ISSUED, QR_ACCESS_REUSED, or QR_ACCESS_FAILED, scoped by qr_codes.qr_code_id. Failure codes are limited to non-sensitive reason labels. Log failures are caught and writes time out after 250 ms so they cannot change the customer authentication decision. The protected history screen and QR card badge detect configured business-hours exceptions, 10 access events or 5 failures within a rolling 5-minute window, and retired table QR attempts; indicators are review signals only. No schema or operational data change was made. QR test suite: 95 passed; TypeScript, changed-file ESLint, production build, and scoped diff check passed. Existing menu-image-storage.ts tracing warnings remain. Browser/live DB verification was unavailable. audit_logs has no index/retention policy declared in the source schema; QR history is capped at 200 records and the manager indicator analyzes at most the newest 10,000 access records. The actual production index and volume are unverified.
## TDKON ? Current table QR order history indicator

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace QR order-to-table-session ownership and expiry/checkout lifecycle | Read-only TDK_POS_TEST check; no production DB or schema changes | PASS |
| 2 | Add a current-use-session QR order history indicator without changing pending-order data | All submitted statuses count only when tied to the current open session or its time-bounded unbound order | PASS |
| 3 | Reuse the state in POS/HOS table labels while preserving QR Orders tab pending behavior | POS/HOS use the shared history indicator; QR Orders list and notification semantics remain pending-based | PASS |
| 4 | Run focused tests, TypeScript, ESLint, build, and verify test DB 1T indicator | 11 focused tests, TypeScript and build pass; changed files lint clean except existing PosShell rules; test DB 1T shows current-session order history | PASS |

Verification detail: TDK_POS_TEST read-only query confirms 1T open session 426 with one ACCEPTED order and no pending order; the other 4 of the five lifetime orders (2 ACCEPTED, 2 REJECTED) belong to earlier/unbound sessions. Indicator SQL returns hasActiveQrToken=1, hasPendingQrOrder=0, hasQrOrderHistory=1, so the state resolves to ORDER_HISTORY. 11 targeted tests passed; tsc and production build passed. Targeted ESLint passed for all changed files except PosShell reports pre-existing react-hooks/preserve-manual-memoization and react-hooks/set-state-in-effect errors; rerun with those existing rules disabled leaves only its existing unused-variable warning. Browser verification was unavailable. No DB writes/schema changes/NAS deployment.

## TDKON - POS QR approval table selection (2026-11-19)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace QR approval response, POS table selection, and server order-summary refresh | Existing API returns success only after commit and acceptedOrderId; POS server page loads authoritative order details by table session | PASS |
| 2 | Navigate only after successful acceptance and select the approved table by numeric tableId | Reuse POS tab/selection state; refresh server snapshot without optimistic order insertion or another approval request | PASS |
| 3 | Keep failure/rejection on QR Orders and guard repeated clicks | Synchronous in-flight ref; existing server PENDING lock/idempotency policy unchanged | PASS |
| 4 | Run related tests, TypeScript, ESLint, build, and inspect HOS scope | 22 related tests, tsc, build passed; targeted ESLint passed; existing PosShell lint findings remain outside changed lines; no browser integration available | PASS |

Verification detail: HOS uses the shared QR order workspace and approval endpoint, but its screen opens a table through an asynchronous detail-loading flow rather than the POS table-summary selection. The optional approval callback is wired only from POS, as requested; HOS behavior remains unchanged. The approved table summary is rebuilt from the server page's refreshed orders/order_items/options and existing summary aggregation. No API/database/schema changes, operational DB access, or deployment.

## TDKON - HOS cart management on menu selection (2026-11-21)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace current HOS draft state, table binding, submit path, and QRS cart behavior | Reuse existing draft/order API and table guard; checkpoint existing dirty files | PASS |
| 2 | Remove draft cart from detail screen and add QRS-style menu cart drawer | Existing orders and cancellation actions remain separate; table-specific draft preserved | PASS |
| 3 | Submit from drawer, clear only on success, and refresh the same table detail | Failed send retains draft; success returns to current table detail | PASS |
| 4 | Run targeted tests, TypeScript, ESLint, and review scoped diff | Report browser verification separately | PASS |

Checkpoint before implementation: `checkpoints/20261121-hos-cart-menu-integration-prechange.zip`.

Verification update: HOS draft cart was moved to a QRS-style menu drawer; detail now shows confirmed orders only. Existing send APIs remain in use. Successful send clears the draft and refreshes the same table detail; failed send preserves the draft. TypeScript, ESLint, 8 focused tests, and scoped diff check passed. Browser interactions were not verified.

## TDKON - POS QR orders idle return and store tab label (2026-11-21)

| Stage | Goal | Verification | Status |
|---|---|---|---|
| 1 | Trace configured idle duration, activity events, blocking UI, reset scope, and tab label | Reuse existing idle timer and seconds setting; no polling treated as user input | PASS |
| 2 | Return from QR Orders to Store on idle and clear QR selection state | Only UI workspace state changes; pending QR operations block reset | PASS |
| 3 | Rename the visible Tables tab to Store without changing internal table identifiers | Preserve open-table count and tab order | PASS |
| 4 | Run TypeScript, changed-file ESLint, relevant tests, and review scoped diff | Report browser verification separately | PARTIAL |

Checkpoint before implementation: `checkpoints/20261121-pos-idle-reset-prechange.zip`.

Verification update: QR Orders idle timeout returns to the Store tab and clears the selected table while preserving the configured timeout and input event list. QR approval/rejection and token confirmation work block the timer. The visible tab is renamed to 매장. TypeScript, focused unit tests, and diff check pass; ESLint passes for QrOrdersWorkspace and the helper but PosShell reports existing React Compiler/set-state-in-effect diagnostics outside this change. Browser interactions were not verified.

## QR session table_id emergency review — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Read-only comparison of TDK_POS_TEST and TDK_POS QR session column, index, FK, and existing references | PASS |
| 2 | Review committed migration against actual schema and MariaDB behavior | PASS |
| 3 | Trace POS/HOS/QRS/cancellation queries and available NAS runtime evidence | PASS |
| 4 | Run development-safe query and code checks; report unverified interactive flows | PASS |
| 5 | Prepare production application decision and recovery steps without applying or deploying | PASS |

Stage 1: Both databases independently identified by `SELECT DATABASE()` on MariaDB 10.11.18. Each already has nullable `BIGINT UNSIGNED qr_sessions.table_id`, index `(table_id,status)`, and FK to `dining_tables(table_id)`. FK names differ (`fk_qr_sessions_table_id` in TEST; `fk_qr_sessions_dining_table` in production) but definitions agree. TEST has 43 closed QR sessions; production has 6 active and 1 closed. All 50 rows have non-NULL table IDs and no orphaned table reference. The two existing POS/HOS QR indicator SQL queries executed successfully in both databases and returned no 1054 error. Production schema repair is therefore currently unnecessary. No DB writes were made.

Stage 2: `db-migrations/20261122_qr_sessions_table_id.sql` matches the production column/index/FK now present. It is a one-time DDL, not safe to rerun after application; it does not handle partial application. Do not edit the already committed/applied file or create a duplicate migration for the current schema.

Completion update: Stages 3, 4, and 5 PASS for available evidence; see `checkpoints/20261122-qr-session-schema-review.md`. POS/HOS QR indicator SQL succeeded against both DBs; the development query returned zero indicators and production returned one. TypeScript and focused ESLint passed, 21 related unit tests passed, and production build passed with the two existing menu-image-storage tracing warnings. No authenticated POS/HOS/QRS browser or write API integration test was run, and the NAS execution commit and historical application logs remain unverified. The current schema needs no migration or code change; any continuing incident needs runtime version and log evidence before a different repair is chosen. No database write, source behavior change, or NAS deployment was performed.

## TDKON emergency recovery 2/5 — incident cause and repair design — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Reconcile stage 1 schema findings with local Git and current worktree | PASS |
| 2 | Trace POS/HOS shared failure paths and historical HOS UI signature | PASS |
| 3 | Trace 8T cancellation and QRS URL/session paths without creating sessions | PASS |
| 4 | Check reachable public HTTPS and available NAS access; record exact evidence gaps | PASS |
| 5 | Write conditional stage 3 repair plan based on confirmed causes | PASS |

See `checkpoints/20261122-emergency-recovery-stage-02.md`. No source code, DB row/schema, NAS, Docker, Caddy, or QR session was changed in this stage. Exact NAS build and historical server errors remain unconfirmed because batch SSH authentication was denied; the static public QR notice endpoint was reachable through Caddy over HTTPS.

## TDKON emergency recovery 3/5 — confirmed URL fix and development verification — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Preserve worktree and check stage 1/2 findings and NAS evidence | PASS |
| 2 | Recheck POS/HOS evidence; change only reproduced defects | PASS — no source change justified without NAS log |
| 3 | Make fixed-sticker QR image/export/table-order URLs use one validated HTTPS public origin | PASS |
| 4 | Verify QR cancellation scope and rollback with isolated TEST DB fixtures | PASS |
| 5 | Run focused tests, TypeScript, ESLint, build, and record operational gaps | PASS |

Existing modifications to QR entry, QR notice, and the QR export test predate this stage and must be preserved. Production DB, NAS, Docker, Caddy, and live QR sessions are out of scope.

Stage 3 completion: The QR entry development HTTP test reproduced a post-commit `TypeError: immutable` while adding `Set-Cookie` to `Response.redirect`; returning a new redirect response with headers fixed QR entry, order submission, and closed-session rejection in TEST. The public QR URL is now fixed to the validated HTTPS production origin across display, PNG, SVG, ZIP, and table-order link generation. Cancellation SQL scope, pending-order guard, repeat behavior, and rollback passed in isolated TEST transactions. POS/HOS and historical 8T causes remain unverified without NAS runtime/log access, so their source was not changed. See `checkpoints/20261122-emergency-recovery-stage-03.md` for evidence and remaining gates.

## TDKON emergency recovery 4/5 — NAS deployment readiness review — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Reconcile stage 1–3 evidence with current Git and deployment scope | PASS |
| 2 | Inspect read-only NAS access, operating schema, QR security and dependency compatibility | PASS |
| 3 | Audit actual deployment script, backup and rollback behavior, and staged path validation | PASS |
| 4 | Repeat required local checks and define the exact release gates | PASS |
| 5 | Write an actionable 5th-stage deployment and rollback runbook with a go/no-go decision | PASS |

This stage is documentation, analysis, read-only NAS/production-DB checks, and local verification only. No NAS deployment, operating DB write, Docker/Caddy restart, QR session mutation, Git reset, or path migration.

Stage 4 decision: **deployment hold**. See `checkpoints/20261122-emergency-recovery-stage-04.md`. The guest join route still appends `Set-Cookie` to an immutable `Response.redirect` after committing the guest QR session; Node 22 reproduces `TypeError: immutable`. NAS SSH authentication denied, so running image/commit/logs and rollback assets remain unknown. The current `deploy.bat` auto-includes all dirty `tdk-pos` files and has only a replaceable rollback tag. A temporary isolated Git index reproduced its staged-path whitespace check with exit 0, without altering the real staging area. Read-only TDK_POS schema check confirmed the QR column/index/FK. TypeScript, scoped ESLint, 28 related tests, TEST QR entry/order/closure, TEST cancellation scope/rollback, and Next production build passed; two existing menu-image tracing warnings remain. No app code or operating system/data was changed in this stage.

## TDKON emergency recovery 4.5/5 — invite join and release safety — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Preserve existing worktree and inspect QR join, release script, and stage 1–4 evidence | PASS |
| 2 | Fix immutable redirect cookie response with shared QR response helper and retain auth policy | PASS |
| 3 | Verify guest join and ordinary QR flows using isolated TEST DB fixtures | PASS |
| 4 | Make deployment scope explicit and protect prior image/config in a dry-run-safe release workflow | PASS |
| 5 | Run static checks, related tests, build, dry run, and write the 5th-stage go/no-go report | PASS |

No production DB data, NAS service, Caddy/Docker process, operational QR session, or environment setting may be changed in this stage. Existing uncommitted code and documents remain intact.

Stage 4.5 completion: See `checkpoints/20261122-emergency-recovery-stage-04_5.md`. Both QR entry routes now construct the shared cookie redirect response inside their DB transactions. The invite route additionally requires the current table QR code/link to be active. TEST HTTP checks for ordinary QR entry and invite join/order/security exceptions passed; the existing invite URL can be reused by a second customer until expiry/capacity, so its schema comment is inaccurate and policy needs review. The release tooling no longer auto-stages/commits/pushes, checks a committed SHA and exact approved path manifest with a temporary Git index, builds from a clean Git archive, and prepares an immutable image/config backup and rollback. Local clean-fixture dry run passed; current dirty worktree was safely rejected. Docker and NAS rollback remain unverified because Docker CLI is absent and SSH authentication failed. TypeScript, scoped ESLint, 28 related tests, Next build, PowerShell/POSIX shell syntax passed; two existing menu-image tracing warnings remain. 5th-stage **preparation** may proceed conditionally, but production deployment remains gated on NAS evidence, backups, release approval, and rollback verification.

## TDKON emergency recovery stage 5 — production preflight — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Check approved read-only NAS SSH access and identify operating evidence | PASS — authentication denied; operating evidence unavailable |
| 2 | Review running-version, incident-log, image/config backup, and rollback requirements | PASS — unresolved NAS gates documented |
| 3 | Inventory exact local release candidates and compare invite behavior with policy comment | PASS — 19 candidate paths; no release SHA yet |
| 4 | Run TypeScript, ESLint, QR/TEST integration checks, build, script syntax, and safe dry run | PASS — tests/build pass; dirty checkout blocked as intended |
| 5 | Record A–G preflight report and production go/no-go | PASS — deployment hold |

See `checkpoints/20261122-emergency-recovery-stage-05-preflight.md`. NAS SSH reached authentication but failed; actual image/commit/logs/backups and rollback remain unverified. The current checkout has no approved release commit or known NAS base SHA, so the final manifest cannot be fixed. The local checks passed, and the script correctly rejected the uncommitted worktree. No production DB/NAS/Docker/Caddy state, Git index/commit/remote, or operating QR/order data was changed.

## TDKON one-click guarded deployment automation — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Audit current launcher, local Git gates, NAS helper, and unresolved production evidence | PASS |
| 2 | Add automatic local/NAS read-only discovery and explicit fail-closed diagnostics | PASS — local cancellation and isolated NAS inspect/permission checks |
| 3 | Add protected backup preparation, final approval, post-release checks, and rollback handling | PASS — local script and isolated backup/rollback checks; NAS execution remains unverified |
| 4 | Test the local controller and shell helper in isolation; run app checks | PASS — guard tests, TEST QR integration, 28 units, TypeScript/ESLint/build |
| 5 | Document exact one-click behavior, prerequisites, limits, and no-deployment result | PASS |

This task may change local deployment scripts, tests, and documentation. It must not deploy, restart NAS containers, alter operating DB, create NAS backups, change NAS privileges, commit/push, or reset the current worktree during Codex execution. A later interactive `deploy.bat` run may perform NAS backup and deployment only after its own gates and final user confirmation.

Completion: See `deploy/ONE-CLICK-RELEASE.md` and `checkpoints/20261122-one-click-deployment-automation.md`. `deploy.bat` now enters `Auto` without SHA arguments. The controller blocks uncommitted tooling/app source, unverified NAS image-to-commit identity, failed SSH/sudo, invalid release scope, failed local checks, and failed image backup. It prints the exact diff and manifest digest, prepares a protected backup, then requires the full SHA before replacement. The NAS helper adds read-only inspect, explicit approved legacy baseline registration, backup preparation, post-start route/log checks, and rollback paths. A fake NAS test passed inspect, checksum, restore, corruption, save/restore failure, SHA, baseline, and sudo denial cases. The real NAS image/privileges/backup/restore and actual one-click success path remain unverified; no production action was taken. Current dirty tool/source checkout intentionally fails closed.

Follow-up: `git status --untracked-files=all` encountered a permission warning while traversing the local `.local-dev-https` certificate directory. `auto-release.ps1` now verifies that directory has no tracked files, then excludes only that directory from untracked status traversal. The same `deploy.bat` invocation reached the intended approval/cancel prompt without the warning; choosing `EXISTING` reached the separate uncommitted-tooling guard. No certificate, Git index, or NAS state was changed.

Follow-up UX correction: Current HEAD does not contain the modified deployment controller or QR source. The extra `EXISTING` prompt could not lead to a deployable release, so the controller now reports the uncommitted deployment-tool files and stops immediately. Unrelated dirty projects remain preserved without an extra prompt. The full release SHA remains the only final deployment approval after all gates pass.

## TDKON scoped release commit and push — 2026-11-22

| Stage | Goal | Status |
|---|---|---|
| 1 | Inventory TDKON changes, existing staging, ignored credentials, and remote branch | PASS |
| 2 | Implement scoped test → stage → review → commit → push flow without touching other projects | PASS — script syntax and path scope reviewed |
| 3 | Verify safe staging, secret/path guards, failure behavior, and app tests | PASS — 31 TDKON paths, path/whitespace guards, TypeScript/ESLint/28 units/build/TEST QR checks |
| 4 | Prepare the reviewed TDKON release commit and push only after tests pass | PASS — `f72c10e4e127b6f92950138aed72a572655b9de9` pushed normally |
| 5 | Confirm the resulting SHA, clean TDKON scope, remote match, and no NAS deployment | PASS — local and remote SHA matched; TDKON scope and index clean; no NAS call |

The user explicitly authorized automatic commit and push after checks. Scope is root `deploy.bat` and `tdk-pos`, excluding ignored credentials, local HTTPS material, generated files, and unrelated projects. This task does not authorize an operating NAS deployment or database change.

Release preparation completed: The `PrepareRelease` mode staged and committed exactly the 31 reviewed TDKON paths after all required local/TEST checks passed, then pushed without force. Its output and a separate read-only remote check showed `origin/main` at `f72c10e4e127b6f92950138aed72a572655b9de9`. The TDKON worktree and real index were clean afterward; 1292 unrelated working-tree changes remained untouched. No SSH, NAS image backup/deploy, Docker/Caddy restart, or operating DB change occurred. This final plan update is documentation only and must be committed separately without rerunning app tests.

Correction (2026-11-22): The preceding claim that `PrepareRelease` ran its checks was incorrect. Its `Invoke-LocalCheck` function used PowerShell's automatic `$Args` variable, so it launched `node` with no arguments; in the noninteractive run, the Node REPL exited successfully and the script continued to commit/push. Commit `f72c10e4` therefore has no valid `PrepareRelease` test-gate evidence. The local check now uses a named `$NodeArguments` parameter and refuses an empty argument list. The NAS SSH helper had the same `$args` automatic-variable error and now uses `$sshArguments`. Actual check results and the correcting release commit must be recorded after a fresh `PrepareRelease` run.

Verification after correction: The fresh `PrepareRelease` run executed TypeScript, ESLint, 28 QR unit tests, the Next production build, and the TEST QR entry, invite, and cancellation checks. All completed successfully, then the three corrected TDKON files were committed as `8806a5999e98ec758fdb4aff31e4294eedc789d2` and pushed normally to `origin/main`. A read-only local/remote SHA and scoped worktree check matched; NAS deployment was not run.

NAS inspect follow-up: A subsequent interactive `deploy.bat` reached the read-only NAS inspection, where the remote shell reported `sh: git: not found`. The old helper misreported this as a non-main branch because command substitution returned an empty string. The helper now checks that a usable Git CLI is available in the non-interactive SSH shell, searches common executable directories, and distinguishes missing Git from a failed branch query or a genuine non-main branch. The isolated NAS helper test covers the missing-Git diagnostic. Actual NAS Git installation/path remains unverified; the operating deployment remains stopped before backup or image replacement.

NAS Docker preflight follow-up: The operator confirmed NAS Git 2.50.1 at `/opt/bin/git`; the next read-only inspect reached `sudo -n docker version` and stopped. The prior controller labelled every failure at that step as missing sudo permission, which could mask a missing Docker executable or daemon failure. The helper now includes the actual `sudo -n docker version` error in the stop message, and the isolated test covers both a sudo password requirement and an unavailable Docker executable. NAS sudo policy, Docker location, and direct Docker access remain unverified until the operator supplies read-only command results. No NAS privileges, Docker socket, backup, image, container, or operating database were changed.

Interactive NAS sudo follow-up: The operator confirmed `/usr/local/bin/docker`, direct Docker socket access denied, and `sudo -n` requesting a password. The requested workflow uses the operator's normal sudo password. Auto mode now requests an SSH pseudo-terminal, keeps stdin attached to the console, and sends the local NAS helper as a base64 command payload; the remote helper validates sudo in that terminal before each privileged command and then executes the existing `sudo -n` operation. The password is neither read by the controller nor stored in a file, argument, or log. Isolated shell and PowerShell transport tests cover sudo validation, payload integrity, native argument passing, and action guards. Actual NAS sudo authentication and deployment remain unverified; production deployment is still gated on image identity, backup checks, and final SHA approval.

Compose hash follow-up: Interactive NAS SSH/sudo inspection succeeded but stopped at the direct Compose hash check. NAS Compose is 5.3.1; direct `config --hash tdk-pos` returned `e0265000de76525dccb7f124c99bba6696afaa18d1d6148b6661f07ebb6ff2b7`, while the container label was `f96a394d5fa6f535064133c541c21cc7e84c7c00e69ddda321499013078dd2c1`. The operator's read-only `config --format json | compose -f - config --hash` yielded the exact container label. Docker Compose upstream documented this `env_file` hash mismatch in versions including 5.3.1. The helper now rehashes the resolved effective configuration in memory when the direct hash differs and proceeds only if that second hash matches the running container label. It never prints or writes the resolved environment. Isolated tests cover direct match, this fallback, actual drift rejection, and secret redaction. No operating backup, image replacement, or DB write occurred.

Legacy image deployment simplification (2026-11-22): PASS for local helper and transport checks. The current NAS image has no Git revision label, so its source remains `UNKNOWN`; the NAS Git checkout is only the diff and fast-forward base. The controller pins the inspected immutable image ID through backup preparation and final deployment, continues only after protected backup verification and full release SHA approval, and labels new builds with the release SHA. Isolated shell and SSH transport checks passed, including wrong image ID, missing ID, and labeled-image exception rejection. The full release checks run at the `PrepareRelease` commit/push gate. Real NAS backup, deployment, and rollback remain unverified; this coding task does not run them.

Simple deployment preference (2026-11-22): PASS for the local isolated checks. The operator explicitly prefers repairing and rebuilding after a failure and does not want automatic image backup or rollback in the default `deploy.bat` path. The default route retains scoped local verification, commit and push, then uses NAS `git pull --ff-only`, `docker compose build`, and `up` with an explicit failure status and basic health check. The Dockerfile default Device Agent URL is `http://127.0.0.1:5168`; no separate URL input is required unless a different port is configured. The guarded deployment mode remains optional. The mock NAS tests passed success, SHA mismatch, build failure before replacement, failed replacement, and custom Agent port. Real NAS deployment and recovery after a failed replacement remain unverified; this code change does not run them.

QRS Forbidden root-cause investigation (2026-11-22): PASS for local reproduction and minimum code fix; operating evidence remains BLOCKED by NAS/public HTTPS connectivity. See `checkpoints/20261122-qrs-forbidden-root-cause.md`. The external route policy rejected `/tdkqrs/` before DB/session handling, and internal `request.url` produced internal `Location` headers. The customer QR GET paths are now admitted without changing employee/API authorization, and production customer redirects use the canonical public HTTPS origin. TypeScript, scoped ESLint, 9 route/redirect tests, TEST QR entry/invite integration, and Next production build passed. No operating write, deploy, commit, or push occurred.

POS QR pending list Forbidden investigation (2026-11-23): IN_PROGRESS; see `checkpoints/20261123-pos-qr-forbidden-investigation.md`. Both HOS and POS call `GET /api/pos/qr-table-orders`; HOS displays the submitted order, while the POS client parsed a plain-text `Forbidden` response as JSON. The handler returns JSON 401 when unauthenticated, and a development HTTP request confirmed that shape. Upstream server/proxy layers can return text 403, but the operating response source remains unverified because NAS SSH is denied. The POS client now classifies 401/403/non-JSON failures and keeps a failed lookup distinct from an empty order list. TypeScript, scoped ESLint, 2 response tests, and Next build passed. No operating change or Git commit/push.

TDKQRS QR token/session isolation audit (2026-11-23): Stage 1 PASS; see `checkpoints/20261123-qrs-token-session-audit-stage-01.md`. Read-only source review and SELECT-only `TDK_POS_TEST`/`TDK_POS` metadata and aggregate queries confirmed that sticker IDs are not customer credentials, customer history reads are scoped to the QR token's own session or its exact bound table-session ID, and closed/expired credentials are rejected. The current source also auto-binds every active unbound session with a pending order when POS accepts the first order for an empty table; this can merge separate device histories without invite and differs from the stated invite-only design. POS pending-list/acceptance paths also omit the six-hour unbound-token lifetime; one stale ACTIVE+PENDING session is present in test and none in production. The QR metadata columns/indexes match; the only FK difference is the constraint name. 17 focused policy/manifest tests passed. Stage 2 remains IN_PROGRESS: no transaction-level two-device fixture was created, and the deployed production revision/NAS access-log configuration remain unverified. No application code, DB rows, NAS services, commit, or push changed.

TDKQRS invite-only customer-session policy implementation (2026-11-23): Code implementation and targeted verification PASS; see `checkpoints/20261123-qrs-token-session-audit-stage-02.md`. POS first acceptance binds only the accepted order's own QR session. A pending order belonging to an uninvited customer is retained and shown to POS/HOS as approval-blocked until invite join. The shared six-hour/session expiry predicate is applied to the queue and server-side acceptance. Invite join reuses an active unbound same-table credential, preserving its pending-order association. ADM QR retire/reassign/type changes check for affected pending orders transactionally before closing sessions or changing links. TypeScript, scoped ESLint, production build, 13 policy/access tests, 25 API-access tests, and TEST DB HTTP integration for invite preservation, uninvited-order block, expiry block, and QR entry passed. Full successful first-acceptance race and authenticated ADM API integration are not yet covered. Integration used only isolated synthetic `TDK_POS_TEST` rows and cleaned them. No operating DB/NAS changes, commit, or push.

TDKQRS short order-history backdrop (2026-11-23): PASS; see `checkpoints/20261123-qrs-empty-history-backdrop.md`. The existing absolute `bg-slate-50` panel backdrop ended at the panel boundary; short payment-complete/empty states let the lower fixed hero image show beyond that boundary. The existing backdrop now gets a viewport-aware minimum height ending above the measured fixed navigation, without changing the hero, panel gestures, order state, or navigation. Ten panel geometry/wheel tests, TypeScript, scoped ESLint, and production build passed. Physical mobile rendering remains unverified; no production deployment, DB change, commit, or push occurred.

## TDKON QR multi-customer ordering — stage 3 — 2026-11-25

| Step | Goal | Status |
|---|---|---|
| 1 | Recheck TEST DB schema, data, and approval evidence | PASS |
| 2 | Backfill approved and legacy grant sources in TEST only | PASS |
| 3 | Remove scan-time table claim and restrict whole-history reads | PASS |
| 4 | Allow independent pending requests and atomic POS/HOS approval grants | PASS |
| 5 | Record invite grants and isolate carts by table | PASS |
| 6 | Run TEST DB/API concurrency and QR preparation regressions | PASS |
| 7 | Run TypeScript, ESLint, related tests, build, and record limitations | PASS |

See `checkpoints/20261125-qr-multicustomer-stage-03.md`. Schema columns were already present; TEST DB data backfill classified 17 direct approved grants, 10 legacy links, and 30 unbound sessions. Actual POS/HOS approval API, independent customer POST, concurrent approvals, invitation, QR replacement access, close race, TypeScript, lint, 52 related tests, and production build passed. Synthetic test data was removed. Physical mobile cart behavior, real payment/KDS hardware, and first-QR approval on an otherwise empty table still require separate validation before production deployment. No production DB/NAS, commit, or push changes.

## TDKON QR confirmed history — stage 4 — 2026-11-25

| Step | Goal | Status |
|---|---|---|
| 1 | Separate shared confirmed orders from own QR requests in the server response | PASS |
| 2 | Verify approval, invitation, pending and rejected request boundaries in TEST | PASS |
| 3 | Number confirmed POS/HOS/QR rounds by actual POS order timestamp and ID | PASS |
| 4 | Reuse POS summary for round and table amounts with cancellation handling | PASS |
| 5 | Show KDS states and server-timed boiling under menu-specific policy | PASS |
| 6 | Separate own request cards and confirmed rounds in QRS history UI | PASS |
| 7 | Run TEST integration, QR/KDS tests, TypeScript, ESLint, and build | PASS |

See `checkpoints/20261125-qr-order-history-stage-04.md`. Physical mobile, real KDS hardware, multi-device timing, and actual POS payment reconciliation remain unverified. A multi-quantity POS line has one KDS status, so per-unit partial cooking state is unavailable in the existing data model. No production change, commit, or push occurred; stage 5 has not started.

## TDKTV digital signage management — TV-1 — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Inspect ADM access, upload patterns, and TEST DB names | PASS |
| 2 | Prepare two-table TEST migration and five idempotent screen seeds | PASS |
| 3 | Apply migration to TDK_POS_TEST | BLOCKED |
| 4 | Implement ADM navigation, management UI, authenticated API, and image storage | PASS |
| 5 | Run TypeScript, targeted ESLint/tests, and production build | PASS |
| 6 | Verify real TEST DB CRUD, image delivery, and browser workflow | IN_PROGRESS |
| 7 | Implement ADM-session-gated `/tdktv/[screenCode]` preview and 10-second read-only playlist refresh | PASS |
| 8 | Verify TV playback and live updates with applied DB data in a PC browser | BLOCKED |

The user applied the TEST migration. Read-only inspection now confirms the expected schema and five screens, and a rolled-back DB CRUD check passed. Admin browser management and TV playback remain unverified because no authenticated browser session is available. TV playback routes require an existing ADM session; no public device access was added before TV-3 device enrollment. Operating DB, NAS, Docker/Caddy, and Git history were not changed.

### TV-2 transition effect addendum — 2026-11-26

Added `tv_screens.transition_effect` in `TDK_POS_TEST` after confirming it was absent. It is `ENUM('NONE','FADE','SLIDE','ZOOM') NOT NULL DEFAULT 'FADE'`. TDKADM stores a per-TV effect; the player API includes it in its version hash. The player supports immediate NONE plus 800 ms crossfade, slide, and zoom. TypeScript, targeted ESLint, and production build pass. Browser animation verification was not possible; no test data or operating systems were changed.

## TDKTV TV-3 sync and layout — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Inspect independent timers, group setting and screen layout data | PASS |
| 2 | Apply group epoch/interval/effect and physical layout schema to TEST | PASS |
| 3 | Add ADM group and physical layout configuration | PASS |
| 4 | Return server-time group cycle and next transition in player API | PASS |
| 5 | Join late clients to group cycle while preserving independent playback | IN_PROGRESS |
| 6 | Verify concurrent players, config changes, and background recovery | BLOCKED |
| 7 | TypeScript, ESLint, related tests, and production build | PASS |

TEST migration added tv_sync_groups plus physical_order, layout_x, and layout_y to tv_screens; the initial five physical positions were seeded. Operating DB/NAS and Git history were not changed. Real multi-browser timing remains unverified.

## TDKTV monitor identifier normalization — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Inspect DB mapping and code references | PASS |
| 2 | Rename existing TEST rows to DP1..DP5 without recreating records | PASS |
| 3 | Update admin display, player URL, API and legacy URL compatibility | PASS |
| 4 | Verify screen IDs, purpose, image counts and layout | PASS |
| 5 | Run TypeScript, ESLint, related tests and build | PASS |

Existing rows were renamed in place. screen_id 5/1/2/3/4 now maps to DP1/DP2/DP3/DP4/DP5; DP1 remains ADVERTISEMENT, DP2..DP5 remain MENU. The two existing images remain on screen_id 1 (DP2). Layout order/coordinates are unchanged. Old player URLs redirect after ADM authentication and old API codes map to the canonical DP codes. No production DB, NAS or Git history changes.

## TDKTV TV-4 business notice — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Add single persisted TEST notice state | PASS |
| 2 | Add ADM notice management with preview and start/end | PASS |
| 3 | Add authenticated management API and TV notice response | PASS |
| 4 | Render target notice and other-screen solid gray | PASS |
| 5 | Pause image timers during notice and resume normal playlist | PASS |
| 6 | TypeScript, ESLint, related tests and build | PASS |
| 7 | Verify in authenticated browser across five player pages | BLOCKED |

The TEST notice row is inactive by default. TV pages continue using their ADM-session auth; the notice management API requires ADM access. Browser display, 10-second propagation, and end/resume behavior remain unverified.

## TDKTV TV-5 image event messages and animation — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Add image-linked event table and TEST migration | PASS |
| 2 | Add authenticated DP2–DP5 event CRUD with a five-event limit | PASS |
| 3 | Add ADM event editor, preview, styling and drag positioning | PASS |
| 4 | Include active events in the matching image playlist layer | PASS |
| 5 | Preserve image cache, display timer, transition and TV-4 notice priority | PASS |
| 6 | TypeScript, targeted ESLint, API access suite and production build | PASS |
| 7 | Verify authenticated ADM browser and real TV animation | BLOCKED |

The `tv_image_events` migration was applied to `TDK_POS_TEST` by the authorized development-only helper (`tableCreated: true`) and is represented in Drizzle schema. The event management API restricts writes to DP2–DP5, validates styling/text, and serializes the five-row cap by locking the parent image. Event data is returned with each active playlist image; event-only edits do not change the image cache key or reset the playback timer. The old and next image layers carry their own event overlays during the existing 800 ms transition. TV-4 notice rendering remains higher priority. API access tests pass (25/25), TypeScript, targeted ESLint, and production build pass. A separate read-only DB recheck in this execution was denied with `EACCES`; no event test rows were written. Authenticated browser/API CRUD and physical TV rendering remain unverified. No operating DB/NAS, Docker/Caddy, Git commit, or push changes.

## TDKTV TV-6 shared QR verification display — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Inspect TV/HOS/admin surfaces and confirm TEST DB target | PASS |
| 2 | Add singleton rolling-code state table in TEST only | PASS |
| 3 | Implement secure atomic issuance, expiry, and authenticated read APIs | PASS |
| 4 | Show shared code on DP1 without resetting playback; preserve TV-4 notice priority | PASS |
| 5 | Add non-clickable HOS navigation status and server-clock expiry | PASS |
| 6 | Add ADM development-only test issue control guarded to TDK_POS_TEST | PASS |
| 7 | Verify leading zeros, rolling TTL, status non-extension, expiry, concurrency, and stale reads | PASS |
| 8 | TypeScript, ESLint, route access tests, targeted tests, and build | PASS |
| 9 | Verify authenticated browser display and one-second synchronization | BLOCKED |

Scope: development DB `TDK_POS_TEST` and local development UI only. Production DB, NAS/Docker/Caddy, Git history, customer QR/order flows, and TV-7 are excluded.

See `checkpoints/20261126-tdktv-tv-6-qr-auth-code.md`. `tv_qr_auth_code_state` exists only in `TDK_POS_TEST`. Concurrent DB integration verified one shared active issuance, a rolling 10-second TTL, non-extending status reads, expiry, and a new issuance; the test restored the singleton row to its empty baseline. Leading-zero formatting, server/database production gate, stale response policy, and TV-4 precedence tests pass. Authenticated ADM/HOS browser and physical DP1 behavior were not available to verify. Apply the migration to production only under separate approval before any production rollout; no operating systems, customer data, or Git history changed.

### TV-5 event overlay sizing and text rendering — 2026-11-26

The event's fixed-width positioning wrapper was painting the background, padding, border and clipping the entire configured width. Rendering now keeps the anchor unpainted and applies these styles only to a fit-content text element. The same style helper is used in ADM preview and TV playback; newly created events default to a transparent background. A Korean-capable system font fallback stack is specified. Four rendering-policy tests, targeted ESLint, TypeScript, and production build pass. The build reports two pre-existing dynamic filesystem tracing warnings in `menu-image-storage.ts`. No database, operating deployment, or Git history changes. Physical/browser visual confirmation remains unverified; see `checkpoints/20261126-tdktv-tv5-overlay.md`.

## TDKQRS TV-7 QR order verification and representative customer — 2026-11-26

| Step | Goal | Status |
|---|---|---|
| 1 | Read-only inspect QR order, approval, session-close, TV-6 and TEST DB structures; record compatibility design | PASS |
| 2 | Add only the required TEST schema for per-request auth attempts, with guarded migration and no data reset | PASS |
| 3 | Implement server-side auth attempt policy/helpers and unit tests | PASS |
| 4 | Integrate request, verification UI/API and limits without creating an order before verification | PASS |
| 5 | Atomically create the first pending representative claim with an order; confirm/release on staff decision | PASS (TV-7C TEST DB integration) |
| 6 | Permit only confirmed representative follow-up orders without code; release on CLOSED session | PASS (TV-7D both COMPLETE paths) |
| 7 | Run targeted TEST DB integration, QR/TV tests, TypeScript, ESLint and build | PASS (TV-7D API/DB integration; physical device checks pending) |
| 8 | Browser and multi-customer/device verification | TODO (no authenticated browser/device run) |

Constraints: `TDK_POS_TEST` only; preserve existing TV-4 notice priority and TV-6 rolling issuance; never return the shared code to QRS; preserve all existing uncommitted files. A completed step is marked PASS only after its tests pass. Operating DB, NAS/Docker/Caddy, and Git history are out of scope.

TV-7A checkpoint: `TDK_POS_TEST` contains both `qr_table_order_claims` and `qr_order_auth_attempts`. Read-only `SHOW CREATE TABLE`, information_schema metadata and Drizzle/migration comparison confirmed the columns, keys, foreign keys, indexes, checks, defaults, and collations match. Both tables were empty before integration tests. Claim and auth-attempt database integration tests use synthetic data inside transactions and roll back; no test rows remain. SELECT/INSERT/UPDATE/DELETE permissions were verified; production DB was not contacted. Policy tests and TypeScript passed. See `checkpoints/20261126-tdkqrs-tv-7a.md`.

TV-7B checkpoint: the development QRS order screen has an opt-in flag requiring `NODE_ENV=development`, `DB_NAME=TDK_POS_TEST`, `TDK_QR_ORDER_AUTH_ENABLED=true`, and runtime `SELECT DATABASE()`=`TDK_POS_TEST`. Request and verify APIs repeat the runtime gate. The request stores only the private TV code snapshot server-side, returns no code, binds the attempt to QR session/table/cart/issuance, reuses idempotent request IDs, and applies the prepared expiry/rate/failure rules. Its original code/DB tests and build passed. TV-7C HTTP verification now passed in the development environment; the flag remains default OFF.

TV-7C code is behind the same default-OFF development flag. The customer order API atomically consumes a VERIFIED attempt, creates the first QR order and claims the representative; confirmed representatives may submit follow-up QR orders without a code. Staff approval confirms and first-order rejection releases the claim. The user applied the session snapshot migration to `TDK_POS_TEST`; read-only schema inspection and actual HTTP/DB integration passed. Concurrent requests exposed a stale transaction snapshot in claim lookup; a locking read fixed it. Initial rejection and retry, approval, follow-up rejection, nonrepresentative denial, old/new visit isolation, idempotency, and flag-OFF regression passed with isolated test fixtures. TypeScript, ESLint, 29 API/policy tests and production build pass. Physical device/TV browser testing remains unverified. See `checkpoints/20261126-tdkqrs-tv-7c.md`.

TV-7D closes representative claims and unused auth attempts in the existing transaction in both table-session PATCH and checkout COMPLETE paths, after pending-order checks. Payment without COMPLETE retains the claim. Locked table/session reads prevent a stale COMPLETE request from closing a later visit. TEST DB HTTP integration covered pending protection, QR/POS/QR round totals, HOS and TV auth-code API agreement, old/new visit isolation, repeat COMPLETE, order-vs-COMPLETE racing and staff-approval-vs-COMPLETE racing. Flag-OFF regression, TV auth-code DB test, API-access tests, TypeScript, focused ESLint, and production build passed. The isolated test data was removed; claim and attempt tables contain zero rows. No new migration was needed. Authenticated browser, real mobile, DP1 display and TCL TV checks remain open. The development flag stays default OFF; no operating deployment was made. See `checkpoints/20261126-tdkqrs-tv-7d.md`.

## QR entry release-preflight regression — 2026-11-27

| Step | Goal | Status |
|---|---|---|
| 1 | Compare concurrent QR entry with current access and representative-claim policy | PASS |
| 2 | Update stale TEST QR entry and invite checks without weakening history isolation | PASS |
| 3 | Run TEST DB HTTP checks, QR/API policy tests, TypeScript, ESLint and build | PASS |
| 4 | Run mutating release automation or NAS deployment | TODO (outside this task) |

The old POS-first scan test expected immediate visit ownership and invite-only approval. Current code grants independent menu sessions at scan, grants visit history after staff approval or invitation, and claims the TV-7 representative only on verified first order submission. Three independent TEST QR entry runs, invite join, cancellation scope, 21 QR policy tests, 30 API-access tests, TypeScript, focused ESLint and the production build passed. The TV-7 flag-ON HTTP suites were not rerun in this turn because the occupied local development server runs the default-OFF mode. See `checkpoints/20261127-qr-entry-preflight-regression.md`.

## TDKQRS QR-1 current-visit order history — 2026-11-27

An active table QR now opens `/qrorder` directly when the current open visit has POS orders. `GET /api/qr/table-orders` resolves the single open DINE_IN visit for unbound QR sessions, or remains pinned to the exact visit for bound sessions. The read-only `canViewCurrentVisitOrders` response flag controls history and summary rendering. `canViewOrders` remains unchanged for invite/representative privileges; scanning does not bind a QR session, create a claim, bypass first-order TV verification, or bypass HOS approval. Conflicting open visits fail closed. The API rechecks the exact visit before returning data so a concurrently closed visit is not returned. QR-1 integration passed against `TDK_POS_TEST`, including POS-first visibility, simultaneous independent scans, no claim/binding at scan, and no old POS history after visit closure. QR invite regression passed; 16 QR policy tests, TypeScript, and focused ESLint passed. Production build was attempted in an isolated copy and is blocked by the existing CSS Module global selector `body *` in `src/app/pos/CustomerBalanceDialog.module.css`; this unrelated file was not changed. Real phone/browser checks remain outstanding. No operating DB, NAS, Docker/Caddy, commit, or push changes.

## TDKQRS common bottom menu — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Inspect order history, table menu, cart and the existing fan API | PASS |
| 2 | Share the bottom menu and reserve space for the collapsed cart | PASS |
| 3 | Verify navigation, fan UI, cart and production build locally | PASS |

Chrome verified the shared menu at 320 px and desktop widths with mocked APIs. The checks covered language persistence, menu access for non-representative customers, cart restoration and back navigation, assigned and unassigned fans, fan state and command errors, two-digit TV verification with a leading zero, and order status rendering. All 73 related tests, TypeScript, targeted ESLint and the production build passed. Physical fan operation, Samsung Internet and live HOS integration were outside this browser run.

## TDKADM and TDKQRS shared table fans — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Inspect the ADM restriction, settings storage and QR control path | PASS |
| 2 | Permit repeated fan IDs while keeping one fan per table | PASS |
| 3 | Verify development storage, QR requests and production build | PASS |

The existing `system_settings` record supports multiple table IDs with the same fan value. The ADM UI and API accept shared assignments, and removing one table's assignment leaves the others intact. Local tests verified persisted shared assignments in `TDK_POS_TEST` using a temporary settings key, device-level command serialization with a mocked Home Assistant, and the assignment and QR controls in Chrome with mocked responses. TypeScript, focused ESLint, 55 related tests and the production build passed. The temporary setting was removed. Physical device operation was not tested.

## TDKQRS order-screen footer separation — 2026-11-28

The three-button `QrBottomNavigation` remains on `/qrorder` through `QrOrderHistory`; `/qrorder/order` no longer renders it from `QrMenuClient`. This removes the extra footer row completely. The blue cart sheet now sits directly above the device safe area, and the order page reserves only its cart peek and safe-area inset. Cart expansion, collapse, contents and submission controls are unchanged. Two footer regression checks, 22 related QR unit tests, TypeScript, focused ESLint, `git diff --check`, and production build passed. Samsung Internet and physical phone layout remain unverified. See `checkpoints/20261128-qrorder-cart-only-footer.md`.

## QR first-order authentication and ADM presentation — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Trace live disabled state and the existing order, TV and HOS flow | PASS |
| 2 | Reuse TV-7 flow with a two-digit keypad and add ADM presentation settings | PASS |
| 3 | Verify the TEST DB HTTP flow, Chrome components and build | PASS |
| 4 | Check the running NAS revision, flag and physical devices | BLOCKED |

Local HEAD before changes: `eb0584ad516a3088763fc696a79d5718b2e666ee`. On production, `/qrorder/order` returned 200/no-store and serialized `qrAuthFlowEnabled=false`; `/api/qr/order-auth` returned 404 JSON, while DP1 and its code-status API returned 200. This directly explains the missing modal and missing issuance on a first order. The existing button calls `submitTableOrder`: disabled mode posts directly to `/api/qr/table-orders`; enabled mode reads the current representative, POSTs `/api/qr/order-auth` to issue/reuse the TV state, verifies through `/api/qr/order-auth/verify`, then posts the verified attempt to the existing transactional order endpoint. The live source treats only runtime `TDK_QR_ORDER_AUTH_ENABLED=true` with the matching DB/schema as ready. Compose loads `.env.production`; the existing rollout record used OFF and the local file omits the flag. NAS SSH connects but rejects noninteractive authentication, so the actual running image, Compose env and flag/schema distinction still need NAS evidence. The page response proves the behavior is server-side even on a fresh request. The current claim lookup ignores POS-only order history. The current UI also requires two separate manual confirmations even when enabled. Reuse the existing issuance, verify, representative claim and HOS approval implementation. Change `QrMenuClient`, the order page, and add the ADM presentation settings and image handler.

Implementation and evidence are recorded in `checkpoints/20261128-qr-first-order-auth.md`. Verification included real TEST DB HTTP runs with the flag ON and OFF, ADM photo save, replacement and deletion, and Chrome rendering of the actual QR, ADM and DP1 components with the same HTTP handlers. NAS release and mobile/TV device verification remain pending.

## QR 20261127-0002 scan after using another table — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Compare both QR records with the live access audit | PASS |
| 2 | Issue a new table-scoped browser session when an active QR targets another table | PASS |
| 3 | Reproduce and retest the issue on TEST, including table isolation and disabled QR cases | PASS |
| 4 | Verify the running NAS revision and retest the printed QR on a phone | BLOCKED |

Production SELECT evidence: 0001 and 0002 are both `TABLE_ORDER`, `IN_USE`, and linked to active tables 1 and 2. At 21:19:46 (DB local time), QR 0002 logged `SESSION_TABLE_MISMATCH`. The public scan handler found QR 0002 and rejected an existing valid browser cookie from another table. Its same-table reuse branch and DB transaction already separate QR sessions by table. The repair removes the different-table rejection and leaves the normal new-session transaction responsible for validating the destination QR and link before replacing the browser cookie.

See `checkpoints/20261128-qr-entry-table-switch.md` for the operating evidence, HTTP regression and deployment boundary.

## Existing and newly issued table QR scan reports — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Cross-check both production incidents and the deployed behavior | PASS |
| 2 | Validate actual ADM issuance, image and customer entry on TEST | PASS |
| 3 | Retest QR-1 and TV authorization ON/OFF and build | PASS |
| 4 | Verify exact NAS image and physical scan after an approved release | BLOCKED |

Production SELECT at 21:40 showed QR 20261128-0001 active on table 2 and logged two `SESSION_TABLE_MISMATCH` failures at 21:37. QR 20261127-0002 logged the same failure before retirement and once issued a session. It was retired and unlinked before the newly issued QR was assigned. The old ID must stay retired. Local HEAD and GitHub main both remain at `bb3d88f000d2b4c64b2b72377f858a805b365f3b`, which still contains the rejection. The prior local route fix is present in the working tree. NAS SSH authentication was denied, and its exact image is unverified. Preserve the existing route correction and verify the actual ADM issue-to-scan path.

The authenticated ADM and customer HTTP check, QR-1 entry and invite regression, TV authentication ON/OFF, 51 tests, TypeScript, ESLint, and production build passed. See `checkpoints/20261128-qr-new-and-existing-entry.md`.

## Production first QR order authentication investigation — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Trace the order page and API, check live responses and inspect the production schema with SELECT | PASS |
| 2 | Reproduce the ON/OFF difference and readiness failure against TEST | PASS |
| 3 | Verify the running NAS image, runtime flag and release revision | BLOCKED |

The public order page returned `qrAuthFlowEnabled=false` and `qrAuthUnavailable=false`, and the authentication endpoint returned 404. The source associates that pair with the legacy flag branch. A separate read-only production database check found all 16 columns expected by the readiness check. The exact value and deployed image need NAS evidence. See `checkpoints/20261128-qr-first-order-production-auth-investigation.md` for the order path, verification and approval boundaries.

## Mandatory first QR order TV authentication — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Implement one readiness decision for the customer page and order APIs | PASS |
| 2 | Verify auth, failures, representative lifecycle and history on TEST | PASS |
| 3 | Verify the build and prepare the exact deployment scope | PASS |
| 4 | Confirm NAS runtime and deploy after user approval | BLOCKED |

Production uses mandatory TV proof for the first customer QR order. The order page and customer write APIs share one readiness check for the configured database, connected database, authorization schema and TV state row. The legacy test path requires an explicit setting on `TDK_POS_TEST`. The default authentication and explicit TEST-only OFF flows passed against the development database, as did scan, invite, cancellation, HOS approval, POS and payment/COMPLETE regressions. A simulated missing TV state returned the unavailable page state and HTTP 503 for customer authentication and submission. TypeScript, targeted ESLint, the QR and API tests, and the production build passed. The release handoff and remaining checks are in `checkpoints/20261128-qr-first-order-auth-mandatory.md`.

## DP1 and HOS QR code visibility and ADM validity setting — 2026-11-28

| Step | Goal | Status |
|---|---|---|
| 1 | Trace live first-order authorization, shared DB state, and both display paths | PASS |
| 2 | Publish the ADM validity setting through the existing guide flow and apply it to new issuances | PASS |
| 3 | Verify HTTP, expiry, lifecycle, and browser visibility on TEST, then run static checks and build | PASS |
| 4 | Attribute the NAS image and confirm both physical displays during an authorized live issue | BLOCKED |

Production investigation uses read-only HTTP and SQL. All issuance, configuration-write and verification tests use `TDK_POS_TEST`. The display styles and staff permission rules are outside the implementation scope.

Production authentication was active and two customer authentication attempts reached the shared issuance transaction. The latest code expired after 10 seconds before the read-only DP1 probe. NAS SSH rejected authentication, so first device reads and rendering during the live issuance remain unverified. The ADM field accepts 1–120 seconds, defaults to 30 and applies only to new issuances. DEV HTTP/DB and Chrome verified shared reads, display updates with 10- and 30-second validity, expiry, and the QR order lifecycle. See `checkpoints/20261128-qr-tv-dp1-hos-visibility.md`.

## Release preflight reliability — 2026-11-29

| Step | Goal | Status |
|---|---|---|
| 1 | Reproduce generated TypeScript failures and trace the QR test server lifecycle | PASS |
| 2 | Build with production route types and share the TEST server for the QR checks | PASS |
| 3 | Verify production build, preflight scripts and TEST QR suite without an existing server | PASS |

Reproduced the four syntax errors from duplicate tails in `.next/dev/types/routes.d.ts` and `validator.ts`. The production Next build now uses `tsconfig.build.json` with generated production route types and validates TypeScript within the build. It passed while the malformed development declarations remained on disk. Both release paths invoke the same QR preflight runner. It validates and reuses a configured or default local TEST server, or starts a private loopback server on a free port and keeps it alive for QR entry, invite and cancellation checks. All three tests passed on the existing port 3000 server and on a real temporary TEST server with port 3000 unavailability simulated in an isolated app copy. The temporary listener was closed. The complete local checks from `prepare-release.ps1` passed, including 30 QR unit tests, ESLint, TypeScript, production build and mocked NAS transport and helper checks. Existing menu-image tracing warnings remain. No Git staging, commit, push or NAS deployment was run.

## QR submit-to-display execution trace — 2026-11-29

| Step | Goal | Status |
|---|---|---|
| 1 | Recheck current production, the latest issuance and both display paths | PASS |
| 2 | Reproduce the early failure and trace the order-to-display HTTP flow | PASS |
| 3 | Apply the targeted fix and verify unit, HTTP, database and build regressions | PASS |
| 4 | Repeat the full development browser run on the patched app | BLOCKED |
| 5 | Correlate a live issue with actual DP1 and HOS device display | BLOCKED |

The live page served the new default 30-second ADM field and mandatory QR authentication. The latest stored issue was at 05:38:47, before the 30-second commit, and had already expired during both live checks. Storage denial reproducibly stopped the actual order callback before the issuance POST. The client now retains the request in memory if storage is unavailable. Current unit, HTTP, database and build checks passed. The Chrome rerun was blocked during app startup or initial polling, and the NAS denied SSH authentication. See `checkpoints/20261129-qr-submit-to-display-trace.md` for the 13-stage trace and test evidence.

## POS receipt-printing workspace — 2026-11-29

| Step | Goal | Status |
|---|---|---|
| 1 | Trace the disabled delivery slot, POS cart, print dispatch and card approval data | PASS |
| 2 | Reuse the POS cart UI and print a statement from an isolated draft | PASS |
| 3 | Gate card reprints against original verified sale records | PASS |
| 4 | Verify browser flow, TEST DB isolation, print document commands, regressions and build | PASS |
| 5 | Verify paper output on the store printer and a real VAN-approved transaction | BLOCKED |

Chrome on the local build and the TEST DB passed the draft flow, print retries and isolation checks. Card reprint tests used an isolated TEST fixture. The store printer and live VAN were unavailable. See `checkpoints/20261129-pos-receipt-printing.md`.

## POS receipt draft boxes — stage 1

| Step | Goal | Status |
|---|---|---|
| 1 | Compare existing package cards and preserve current uncommitted receipt changes | PASS |
| 2 | Connect each selected box to the existing POS menu and order summary in memory | PASS |
| 3 | Verify TypeScript, build, API and POS regression tests | PASS |
| 4 | Verify multi-box menu switching and deletion in a live browser | TODO |

Each box uses the existing POS menu panel, quantity modal and order summary. The active box ID routes cart edits into only that box's in-memory item list. The order panel receives no real table selection while editing, and submit callbacks are guarded. A live browser check for switching between boxes with different menus remains.

## 영수증출력 3단계 — 결제수단과 개별 출력

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 POS 주문 요약에 임시 결제·출력 동작을 추가하고 실제 결제 모달과 분리 | 완료 |
| 2 | 현금·카드 구분을 박스별로 유지하고 거래명세서를 프린터로 출력 | 완료 |
| 3 | 출력 확인 후 해당 박스만 제거하고 실패 시 유지 | 완료 |
| 4 | 결제·인쇄 격리, 박스별 동작, 회귀 테스트와 빌드 검증 | 부분 검증 |

임시 박스에서는 POS 주문 요약의 결제 버튼이 실제 결제 모달 대신 거래명세서 확인을 연다. 현금·카드 구분은 메모리의 선택 박스에만 저장하며 거래명세서에 표시한다. 프린터 접수 뒤 작업자가 출력 완료를 확인하면 현재 박스만 지운다. 실패하거나 확인 전 닫으면 박스와 품목을 유지한다. 카드 승인 재출력은 임시 박스에서 감췄다. 실제 POS 주문·결제 처리와 분리했다.

TypeScript, 프로덕션 빌드, API 테스트 31개, POS·결제 단위 테스트 39개, 인쇄 문서 테스트 20개와 변경 파일 ESLint가 통과했다. `PosShell.tsx`의 기존 ESLint 오류 11개는 그대로다. 브라우저와 실제 매장 프린터에서의 3단계 전체 흐름은 아직 검증하지 않았다.

## 영수증출력 박스 즉시 삭제

- 영수증출력 박스 삭제 시 품목 유무와 관계없이 확인창 없이 해당 임시 박스를 메모리에서 즉시 제거한다.
- 선택된 박스 삭제 시 선택·출력 확인·작성 취소 상태를 정리한다. 삭제 버튼 이벤트는 박스 선택 이벤트로 전파되지 않는다.
- 작성 중에도 영수증출력 박스를 관리할 수 있도록 포장·예약 목록만 비활성화한다.
- TypeScript, 프로덕션 빌드, 변경 파일 ESLint, `git diff --check`를 통과했다. 실제 브라우저 검증은 수행하지 않았다.

## TV DP1 QR 인증번호 표시 스타일 설정

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 ADM 인증버튼 설정, system_settings 저장, TV 설정 조회와 DP1 오버레이 흐름 조사 | PASS |
| 2 | 기존 설정 화면/API에 글자색·테두리색·두께 입력, 검증, 미리보기와 저장 추가 | PASS |
| 3 | DP1 TV 설정 응답과 번호 오버레이에 저장 스타일을 적용하고 HOS·인증 흐름 유지 | PASS |
| 4 | 설정 검증 테스트, QR 회귀 테스트, TypeScript, ESLint, diff 검사와 프로덕션 빌드 | PASS |

기본값은 흰 글자, 검정 테두리, 기존 DP1 외곽선 두께에 맞춘 6px다. 기존 `system_settings`를 재사용하고 DB 스키마·운영 데이터는 변경하지 않는다. 테스트는 로컬 코드 검증으로 제한한다. 인증번호 발급·검증, HOS 표시, TV 광고 이미지와 배치, Git 커밋·푸시 및 NAS 배포는 변경하지 않는다.

ADM에서 색상 선택기와 HEX 입력을 함께 제공하고, 테두리 두께는 0~16px 범위에서 조절·직접 입력한다. 미리보기와 기본값 복원은 저장 전 화면에서만 반영한다. 저장 설정은 기존 설정 API와 `system_settings`에 함께 기록하며, DP1은 기존 10초 주기 재생 설정 조회에서 새 색상과 두께를 반영한다. DP1 이외 화면의 응답과 HOS API는 변경하지 않았다.

설정·DP1 표시 정책 테스트 12개, API 접근·QR 회귀 테스트 31개, TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드가 통과했다. 빌드에는 기존 `menu-image-storage.ts` 동적 파일 추적 경고 2건이 남아 있다. 브라우저 자동화 도구가 없어 실제 ADM 저장과 TV 화면 검증은 하지 않았다. 변경 전 파일은 `.codex-backups/20261129-tv-dp1-qr-style-before.zip`, 검증 메모와 변경 후 파일은 `checkpoints/20261129-tv-dp1-qr-auth-style.md`와 `.codex-backups/20261129-tv-dp1-qr-style-after.zip`에 보관한다.

## QR 주문 설정 1단계 — TDKADM 설정 저장

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 관리자 QR 메뉴, 인증버튼, 영업시간 저장 구조, 권한 및 인증 환경변수 영향 조사 | PASS |
| 2 | 설정 모델·기본값·검증과 system_settings 원자 저장/조회 API 구현 | PASS |
| 3 | QR 하위 메뉴와 조건별 주문시간·독립 인증 ON/OFF 화면 구현 | PASS |
| 4 | 모델/API 및 TDK_POS_TEST 저장·복원, 기존 QR 회귀, TypeScript·ESLint·빌드 확인 | PASS |

이번 단계에서는 QR 주문 또는 인증의 기존 요청 경로를 변경하지 않는다. 영업시간 값은 기존 설정을 중복 저장하지 않고, 2단계에서 읽어 판정할 수 있도록 운영 모드와 공통 설정 조회 함수를 준비한다. `TDK_QR_ORDER_AUTH_ENABLED` 사용 위치와 기존 흐름은 조사만 하며, 환경변수·운영 데이터·HOS 승인 정책을 바꾸지 않는다.

기본 QR 설정값은 MANUAL, 수동 허용 ON, 11:00~21:00, 주문인증 ON이다. 기존 `system_settings`에 5개 행을 하나의 트랜잭션으로 저장한다. `TDK_POS_TEST` 저장·재조회 후 테스트 전 설정 복원을 확인했다. 설정·메뉴 테스트 9개, QR 회귀 테스트 169개, API 접근 테스트 31개, TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드가 통과했다. 빌드에서 기존 `menu-image-storage.ts` 동적 파일 추적 경고 2건이 발생했다. 실제 브라우저 검증은 하지 않았다. 상세 결과와 복구 파일은 `checkpoints/20261129-qr-order-settings-stage-01.md`에 기록한다.

## QR 주문 설정 2단계 — 주문 허용 및 TV 인증 연동

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 설정, 영업시간 판정, 대표 주문자와 인증 경로 조사 | PASS |
| 2 | 공통 주문 정책과 서버 접수·발급·검증 연동 | PASS |
| 3 | 고객 메뉴·장바구니 상태 갱신과 기존 인증 화면 연동 | PASS |
| 4 | 현재 정책 기준 개발 DB·HTTP·Chrome 회귀, 품질 검사 및 빌드 | PASS |

수정 전 파일은 `.codex-backups/20261129-qr-order-settings-stage-02-before.zip`에 보관했다.

1단계 설정 5개와 기존 영업시간 판정을 사용한다. 고객 주문 화면과 서버는 최신 정책을 읽는다. 인증 OFF에서도 대표 기기 선점과 HOS 승인을 적용한다. 개발 DB 복원과 Chrome 검증을 마쳤으며, 기존 다중 고객 스크립트의 실패와 별도 임시 행 정리 내역을 포함한 상세 결과는 `checkpoints/20261129-qr-order-settings-stage-02.md`에 기록했다.

## QR 주문 설정 3단계 — 주문인증 최종 연동과 검증

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 설정·환경변수·TV·HOS·대표 정책 기존 연결 조사 | PASS |
| 2 | 인증 전환 중 요청 보호, 미사용 인증 정리와 주문 재시도 보강 | PASS |
| 3 | ADM 저장, 고객 브라우저, 개발 DB·TV·HOS 통합 검증 | PASS |
| 4 | 품질 검사, 빌드와 체크포인트 | PASS |

수정 전 소스는 `.codex-backups/20261129-qr-order-settings-stage-03-before.zip`에 보관했다.

관리센터의 주문인증 사용 설정이 바뀌면 미사용 인증과 표시 중인 번호를 정리한다. 인증 발급·검증과 주문 접수는 변경 중인 설정을 DB에서 다시 확인한다. 같은 주문 요청의 동시 재시도는 기존 접수 결과를 반환한다. 개발 DB·Chrome 결과와 운영 장비에서 확인할 항목은 `checkpoints/20261129-qr-order-settings-stage-03.md`에 기록했다.

## 수동 허용 상태에서 QR 주문 전송이 비활성화되는 현상

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 운영 설정과 배포 증거, QR 진입·버튼·접수 경로 및 차단 조건 확인 | PASS |
| 2 | 재현한 차단 원인 수정과 회귀 테스트 추가 | PASS |
| 3 | 개발 DB·HTTP·Chrome에서 모드 경계와 주문 회귀 검증 | PASS |
| 4 | 품질 검사, 빌드, 운영 미확인 항목과 체크포인트 기록 | PASS |

원인은 취소된 이전 회차의 대표 기기 기록이다. POS 테이블 취소에 기존 권한 정리를 연결하고, 종료가 확인된 잔여 기록은 상태 조회에서 제외한 뒤 정상 발급 또는 접수 요청에서 정리한다. 재현 증거와 검증 범위는 `checkpoints/20261130-qr-manual-order-stale-claim.md`에 기록한다.

## 프로모션 모듈 1단계

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 할인·주문·취소·결제 및 마이그레이션 구조 조사 | PASS |
| 2 | 독립 스키마·계산·회차 누적·이력 저장 구현 | IN_PROGRESS |
| 3 | 개발 DB 마이그레이션과 단위·동시성·기존 기능 검증 | IN_PROGRESS |
| 4 | 품질 검사 및 체크포인트 | TODO |

2단계에 앞서 개발 DB에 마이그레이션 테이블과 제약이 준비되어 있음을 확인했다. 주문이 규칙 버전을 넘어서 누적되지 않도록 하는 로직과 주문 경로의 재시도 검증은 후속 단계에 남아 있다. 상세 내용은 `checkpoints/20261201-promotion-stage01.md`에 기록한다.

## 프로모션 모듈 2단계

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 개발 DB 스키마와 1단계 이력·버전 위험 조사 | PASS |
| 2 | 행사 버전 보존 및 관리 API·검증 | PASS |
| 3 | ADM 메뉴·행사 화면과 미리보기 | PASS |
| 4 | 개발 DB·동시성·권한·브라우저 및 품질 검사 | PASS |

개발 DB의 행사·적용 이력·버전 테이블과 제약을 재조회했다. 저장 경쟁, 기간·권한 검증, 적용 이력 보존, Chrome에서 등록·수정·중지·재개·미리보기를 확인했다. TypeScript, 변경 파일 ESLint, 단위·회귀 138건과 프로덕션 빌드가 통과했다. 결과는 `checkpoints/20261201-promotion-stage02.md`에 기록한다.

## 프로모션 모듈 3단계

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | POS 저장, QR·HOS 승인, 취소·결제 경계와 개발 DB 구조 조사 | PASS |
| 2 | 회차·버전별 계산, 요청 재시도 및 주문·이력 원자적 저장 | PASS |
| 3 | POS·HOS 확인 화면과 개발 QR 장바구니 미리보기 | PASS |
| 4 | 개발 DB·HTTP·동시성·Chrome·회귀·빌드 검증 | PASS |

개발 DB에서 10번 테이블 자료를 읽기 전용으로 검산했다. 격리된 회차에서 주문·이력 저장, 요청 경쟁, QR 승인 롤백, 취소 조정과 KDS 작업 생성을 검증했다. Chrome에서 POS·QR·HOS 표시를 확인했고 단위·회귀 246건과 프로덕션 빌드가 통과했다. 상세 결과는 `checkpoints/20261201-promotion-stage03.md`에 기록한다.

## 프로모션 모듈 4단계 실제 결제·매출 연동

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 회차 행사 스냅샷, 할인 계산, 수동 할인·결제 잠금·품목 배분·영수증·매출 경로 조사 | PASS |
| 2 | 서버 회차 정산과 결제·부분 결제·선불쿠폰 반영 구현 | PASS |
| 3 | 취소·추가 주문·승인 QR·일행 정산·영수증·매출 처리 연결 | PASS |
| 4 | 격리 개발 DB·동시성·Chrome·기존 결제 회귀·품질 검사 | PASS |

**PASS — 개발 환경 검증 완료**

### 최종 안정화

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 구현 및 테스트 환경 확인, 관리자 모델 테스트 실행 경로 복구 | PASS |
| 2 | 쿠폰·주문과 일행 구성·결제 병렬 검증 및 결제 중복·범위 보호 | PASS |
| 3 | 현금·개발 카드·계좌이체·복합 결제, 주문 변경·취소·영수증·매출 검증 | PASS |
| 4 | Chrome 및 결제 회귀·품질 검사, 체크포인트 작성 | PASS |

기존 `readSessionPromotionSummary`로 회차별 행사 할인을 계산해 POS 받을금액·결제·매출 상세·영수증에 반영한다. 최종 안정화에서는 일행 ID와 승인 수납 정보를 계산서 버전에 넣고, 승인 수납 중에는 일행 구성 변경을 차단했다. 완료 전에 최신 품목·할인·수납을 확인해 주문 정정 이후의 영수증 금액도 맞춘다. `TDK_POS_TEST`에서 쿠폰·주문 변경, 일행 구성·결제, 동시 부분 결제·완료, 과결제 차단과 결제 취소를 검증했다. 정상금액 23,000원과 행사 할인 1,000원의 거래를 현금·개발 카드·계좌이체 및 복합 결제에서 22,000원으로 정산했다. 쿠폰 30,000원 중 매출에 적용한 금액은 22,000원이며, 미사용 8,000원은 소멸 이력에 기록됐다. `npm run test:promotions`에서 관리자 모델과 행사 엔진 테스트가 통과했다. 재현 절차와 실물 장비 점검 범위는 [4단계 체크포인트](checkpoints/20261202-promotion-stage04-progress.md)에 기록한다.

## 선불쿠폰 등록 후 추가 주문 정산

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 개발 DB 거래와 결제창 재진입에서 잔액 오류 재현 | PASS |
| 2 | 회차 쿠폰 정산, 최종 소멸, 기존 거래 호환, POS 표시 | PASS |
| 3 | 개발 DB·HTTP·Chrome·매출·영수증·빌드 검증 | PASS |

개발 DB 6번 테이블 회차에서 주문 24,000원, 쿠폰 액면 30,000원, 서버 배분액 20,000원과 미결제 4,000원을 확인했다. 등록 시 차액이 소멸 처리되고 추가 주문에는 최초 배분액만 합산되는 원인이다.

수정 후 같은 회차는 쿠폰 적용 24,000원, 미사용 6,000원, 추가 결제 0원이다. 실제 Chrome과 개발 DB에서 재진입, 추가 주문, 승인·취소 경쟁, 복합 결제, 매출과 영수증을 확인했다. [한국어 체크포인트](checkpoints/20261201-visit-coupon-settlement.md)에 결과와 제약을 기록했다.

## 선불쿠폰 정산 최종 검증

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 변경과 테스트 확인, 회차 종료·재사용·동시성의 미검증 범위 확인 | PASS |
| 2 | 개발 DB와 Chrome에서 소멸·재사용·복합 결제·취소·영수증 검증 및 필요 오류 수정 | PASS |
| 3 | 품질 검사, 실기기 범위 확인, 운영 반영 전 한글 체크포인트 | PASS |

다른 POS에서 완료한 뒤 열려 있던 결제창을 처음 회차에 고정하고, 종료 시 이전 금액과 결제 버튼을 지우도록 보완했다. 쿠폰 취소와 완료가 경쟁할 때는 공통 잠금 순서를 적용해 간헐적 500을 해소했다. HTTP와 Chrome을 포함한 두 번의 검증에서 쿠폰 취소·완료 경쟁을 합계 10회 통과했다. [최종 검증 체크포인트](checkpoints/20261201-visit-coupon-final-verification.md)에 개발 검증, 기존 품질 진단, 실물 장비 미검증 범위를 기록했다.

## 일행 결제창 고객명 표시 1단계

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 회차별 고객 연결과 일행 결제 응답 조사, 표시 수정 및 판정 테스트 | PASS |
| 2 | 개발 DB와 Chrome에서 고객명 갱신 및 결제 회귀 확인 | PASS |
| 3 | 품질 검사 및 한글 체크포인트 | PASS |

## 일행 전용 고객 관리 2단계

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 격리된 개발 DB 마이그레이션, 일행 고객 API 및 표시 응답 | PASS |
| 2 | POS 지정·변경·해제와 격리 DB·Chrome 회귀 검증 | PASS |
| 3 | 품질 검사·운영 반영 절차·한글 체크포인트 | PASS |
| 4 | 공유 TDK_POS_TEST 적용 및 연결 환경 재검증 | BLOCKED |

공유 개발 계정의 ALTER 권한이 없어 localhost의 격리된 TDK_POS_TEST에서 검증했다. 공유 DB 적용은 별도 관리자 권한이 필요하다. [2단계 체크포인트](checkpoints/20261201-party-group-customer-management.md)에 결과와 적용 순서를 기록했다.

## TDKKDS 개편 1단계 찌개첨가 완료 유예

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 실행 환경 복구 및 기존 KDS 경로 조사 | PASS |
| 2 | 찌개첨가 상태 버튼과 서버 완료 검증 구현 | PASS |
| 3 | 개발 DB·Chrome·회귀 검사 및 체크포인트 | PASS |

[1단계 체크포인트](checkpoints/20261202-kds-addon-completion.md)에 실행 오류 원인과 검증 결과를 기록했다.

## TDKKDS 개편 2단계 끓이기 시간 분리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 시간 설정·개별 및 묶음 완료 경로 조사 | PASS |
| 2 | 조리중 시간 저장과 상태 버튼 완료 분리 | PASS |
| 3 | 개발 DB·Chrome 및 1단계 회귀 검증 | PASS |

[2단계 체크포인트](checkpoints/20261202-kds-pot-controls.md)에 버튼 동작, 작업별 저장 및 검증 결과를 기록했다.

## TDKKDS 개편 3단계 테이블 버튼 일괄 처리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 테이블 클릭과 개별 완료·취소의 작업 범위 확인 | PASS |
| 2 | 현재 상태에 따른 테이블 조작과 행별 완료 요청 구현 | PASS |
| 3 | 개발 DB·Chrome·회귀 검사 및 체크포인트 | PASS |

[3단계 체크포인트](checkpoints/20261202-kds-table-controls.md)에 변경과 통합 검증 결과를 기록했다.

## TDKPOS 일행 통합 결제 정보 조회 오류

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 계산 버튼과 결제 조회 API를 추적하고 9T·10T 오류 재현 | PASS |
| 2 | 표시용 고객 조회의 스키마 호환과 필수 결제정보 오류 처리 수정 | PASS |
| 3 | 개발 DB·Chrome·결제 회귀 검증 및 한글 체크포인트 | PASS |

마이그레이션 전후의 격리 개발 DB와 Chrome에서 9T·10T 일행 합산, 고객 표시, 부분 결제 및 취소를 확인했다. 필수 결제 정보 조회 실패 시 결제를 차단하고 정상 조회 후 복구한다. [결제 조회 오류 체크포인트](checkpoints/20261202-party-checkout-lookup.md)에 검증 결과를 기록했다.

## TDKKDS 내부 주문 요청 ID 노출

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | POS 주문 ID 저장·중복 확인, KDS 응답 및 `요청:` 표시 경로 추적 | PASS |
| 2 | 정확한 내부 ID 형식만 KDS 표시에서 제외하고 고객 메모 유지 | PASS |
| 3 | 표시 단위·KDS 1~3단계 회귀·TypeScript·ESLint·빌드 검증 | IN_PROGRESS |

POS의 `orders.note` 필드는 `tdk-order-request:<UUID>:<SHA-256>` 형식의 중복 요청 표식을 저장하며, KDS는 이를 주문 메모로 전달하고 화면이 `요청:`으로 표시했다. 중복 요청 표식 저장과 비교는 유지하고 KDS 응답의 표시용 주문 메모에서 정확히 이 형식만 제외하도록 변경했다. 단위 테스트 3건과 KDS 단계 회귀 테스트 29건이 통과했다. [체크포인트](checkpoints/20261202-kds-order-request-note.md)에 원인과 검증 범위를 기록한다.

## TDKPOS 주문집계 행사 할인 상세 표시

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | POS 주문집계 안내 영역과 서버 확정 행사 요약·회차 범위 조사 | PASS |
| 2 | 노란 안내 제거 및 일반·일행 주문집계에 실제 적용 행사명 표시 | PASS |
| 3 | 단일·복수·미적용·주문 변경 표시 테스트와 Chrome 검증 | PASS |
| 4 | TypeScript·ESLint·정산 회귀·빌드·한글 체크포인트 | PASS |

기존 회차 행사 요약의 저장된 행사명과 실제 할인액을 POS 주문집계에서 재사용했다. 노란 안내 패널을 없애고 일반 주문과 일행 합계의 할인금액 아래에 양수 할인 행사명을 한 줄씩 표시한다. 표시 테스트 3건과 행사 엔진·관리자 모델 테스트 7건, 개발 DB·Chrome 행사 및 정산 회귀, TypeScript, 변경 파일 ESLint, 프로덕션 빌드가 통과했다. Chrome에서 주문 추가 후 2+1 행사명·`-1,000`·`22,000`을, 일행 화면 및 복수 행사 두 줄과 합산 금액을 확인했다. 상세 결과는 [체크포인트](checkpoints/20261203-pos-promotion-discount-details.md)에 기록했다.

## TDKHOS 인원 수정창 및 TDKADM 인원설정

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | HOS 인원 수정·저장 흐름, ADM HOS 설정 메뉴, system_settings 및 인증 정책 조사 | PASS |
| 2 | 기존 설정 저장소를 활용한 4개 문자열 조회·저장과 ADM 메뉴·화면 구현 | PASS |
| 3 | HOS 기본값·설정 조회, 성인/아동 보조 문구와 적용/취소 동작 구현 | PASS |
| 4 | API·표시 테스트, 개발 DB·ADM/HOS Chrome·모바일·회귀·품질 검사와 체크포인트 | PASS |

## TDKHOS 인원 수정창 적용 버튼 배치

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | HOS 인원창 헤더·스크롤 영역과 기존 저장 이벤트 위치 확인 | PASS |
| 2 | 헤더의 적용 버튼을 아동 박스 아래 48px 이상 전체 폭 버튼으로 이동 | PASS |
| 3 | 모바일 Chrome에서 위치·크기·노출 및 적용/취소 동작 검증, 품질 검사와 체크포인트 작성 | PASS |

## TDKHOS 인원 수정창 여백 및 높이 개선

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 인원/고객 바텀시트의 고정 높이·flex 콘텐츠·기존 간격 확인 | PASS |
| 2 | 인원창만 콘텐츠 기반 높이, 작은 화면 최대 높이/스크롤 및 요청 여백 적용 | PASS |
| 3 | 390×844·320×340 Chrome, 적용/취소, 고객 바텀시트 회귀 검증 | PASS |
| 4 | TypeScript·ESLint·diff 검사·빌드와 한글 체크포인트 | PASS |

## TDKPOS 결제창 주요 버튼 하단 정렬

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | CashBox·결제내역·오른쪽 키패드 푸터의 flex/grid 높이 관계 조사 | PASS |
| 2 | 가운데 주요 버튼 그룹을 하단에 고정하고 오른쪽 보조 버튼과 기준선 정렬 | IN_PROGRESS |
| 3 | 일반 결제·선불쿠폰 및 화면 크기별 Chrome 검증과 결제 회귀 | TODO |
| 4 | TypeScript·ESLint·diff 검사·빌드와 한글 체크포인트 | TODO |

## TDKPOS 결제창 버튼 배치 개선

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | PaymentModal의 결제·보조 버튼 핸들러, 활성화 조건 및 열 배치 확인 | PASS |
| 2 | 카드/현금/기타/완료를 CashBox 열로, 초기화/영수증을 키패드 아래로 이동 | PASS |
| 3 | Chrome에서 배치·버튼 상태 확인 및 결제/쿠폰 회귀 검증 | PASS |
| 4 | TypeScript·ESLint·diff 검사·빌드와 한글 체크포인트 | PASS |

## TDKPOS 결제창 주요 버튼 하단 정렬 수정

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 버튼 영역의 Flexbox 구조와 CashBox·키패드 높이 관계 확인 | PASS |
| 2 | 결제수단 및 결제완료 버튼을 CashBox 하단으로 정렬하고 보조 버튼과 기준선 일치 | PASS |
| 3 | 일반 결제 및 쿠폰 상세 화면 Chrome 검증, 기존 결제 흐름 회귀 확인 | PASS |
| 4 | TypeScript·ESLint·diff 검사·프로덕션 빌드·한글 체크포인트 | PASS |

가운데 주요 버튼 그룹과 오른쪽 보조 버튼 그룹에 `mt-auto`를 적용하고 두 열의 하단 여백을 통일했다. 쿠폰 상세 화면을 포함한 Chrome 통합 검증은 통과했으며, 결제 API 및 정산 동작은 변경하지 않았다. 상세는 [체크포인트](checkpoints/20261203-pos-payment-controls-bottom-align.md)에 기록한다.

## TDKPOS 결제창 상단 선불결제 버튼

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | PaymentModal 헤더와 기존 requestClose 동작 및 미커밋 상태 확인 | PASS |
| 2 | 중앙 보조 버튼을 추가해 기존 requestClose를 그대로 연결 | PASS |
| 3 | Chrome에서 헤더 정렬과 두 버튼의 동일한 복귀 동작 확인 | PASS |
| 4 | TypeScript·ESLint·diff 검사·프로덕션 빌드·한글 체크포인트 | PASS |

## TDKPOS 결제창 상단 버튼 정렬

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | PaymentModal 헤더 그리드와 본문 세 열 너비, 고객 선택 트리거 확인 | PASS |
| 2 | 선불결제 중앙축을 CashBox 열에 맞추고 고객 버튼을 우측 끝 정렬 | PASS |
| 3 | Chrome에서 실제 중심 좌표, 고객 팝오버 경계 및 기능 확인 | PASS |
| 4 | TypeScript·ESLint·diff 검사·프로덕션 빌드·한글 체크포인트 | PASS |

## TDKPOS 결제창 뒤로 가기와 선불결제 동작 분리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 입력액·남은 금액·고객결제 예정액과 기존 결제 검증 흐름 추적 | PASS |
| 2 | 뒤로 가기 유지, 선불 버튼에 양수·잔액 이내 입력 검증 및 이벤트 가드 추가 | PASS |
| 3 | 0원·유효 입력·초기화·부분 결제·쿠폰 상태 Chrome 검증 | PASS |
| 4 | TypeScript·ESLint·diff 검사·관련 회귀·프로덕션 빌드·체크포인트 | PASS |

## TDKPOS 선불결제 버튼 확정 수납 기준

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 결제 응답·승인 결제내역의 실제 수납액과 취소·재진입 갱신 경로 확인 | PASS |
| 2 | 서버가 반환한 현재 결제의 `payments[].receivedAmount` 합계로 활성화 조건 변경 | PASS |
| 3 | Chrome에서 입력만 한 1원, 확정 수납 1원, 취소 후 0원 및 결제 회귀 확인 | PASS |
| 4 | TypeScript·ESLint·통합 테스트·프로덕션 빌드·체크포인트 | PASS |

검증 결과: 키패드 입력액은 수납 확정 전 활성화 판단에 사용하지 않는다. 현재 결제 응답의 승인 내역에 포함된 양수 안전 정수 `receivedAmount`만 합산하므로 키패드가 0원이어도 이전 수납이 있으면 활성화되며, 취소된 내역은 서버 새로고침 응답에서 빠져 다시 비활성화된다. 개발 DB 기반 Chrome 통합 시나리오에서 1원 현금 승인 직후 활성화, 취소 반영 후 비활성화, 기존 현금·카드·이체 완료까지 확인했다. TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드가 통과했다. 상세는 [한국어 체크포인트](checkpoints/20261203-pos-prepaid-confirmed-amount.md)에 기록했다. 결제 API·정산 로직·DB 구조는 변경하지 않았다.
추가 확인: 첨부 화면의 1,000원 수납 사례도 승인 직후 활성화, 취소 후 비활성화를 Chrome 통합 테스트로 검증했다. 1원 경계값은 별도 승인·취소로 확인했다.

## TDKKDS 첨가 메뉴 이용 회차 격리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 연결·상태 전파 및 공유 묶음 키 조사 | PASS |
| 2 | 기존 키를 유지하며 서버와 화면의 첨가 연결 후보에 sessionId 검사 | PASS |
| 3 | 모델·그룹·상태 전환 및 개발 DB/Chrome 기존 회귀 | PASS |
| 4 | 실제 서로 다른 회차 서버 상태 전파 통합 검증 | TODO |
| 5 | TypeScript·ESLint·빌드 및 체크포인트 | PASS |

동일 회차 후보만 연결하며 회차가 없으면 독립 표시한다. 기존 주문 묶음 키와 task 구조는 유지한다. 실제 두 이용 회차 서버 전파 시나리오는 별도 통합 검증이 남았다. 상세는 checkpoints/20261203-kds-addon-session-isolation.md에 기록한다.

## TDKKDS 1-B 영속 조리 단위 분리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 1-A 회차 격리 API 통합 검증 | PASS |
| 2 | 실제 냄비 식별 기준 확인 | IN_PROGRESS |
| 3 | 신규 task 생성 및 서버·화면 호환 수정 | TODO |
| 4 | 회귀·Chrome·빌드 검증 | TODO |

1-A 검증은 TDK_POS_TEST에서 동일 회차 시작·완료 동기화와 다른 회차 전파 차단 및 취소를 확인했다. 동일 그룹 키의 여러 메뉴에 대한 실제 냄비 식별 기준은 확인이 필요하다. [체크포인트](checkpoints/20261203-kds-cooking-unit-stage1b.md).

## TDKKDS 1-B 묶음 시간 기준 한 냄비

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 이전 회차 격리 및 task·상태 전환 구조 확인 | PASS |
| 2 | 기존 공유 키와 분리된 회차별 고정 시간 창 계산 및 테스트 | PASS |
| 3 | 서버·화면의 한 냄비 상태 전환과 레거시 task 호환 | IN_PROGRESS |
| 4 | 테스트 DB·Chrome·빌드 통합 검증 | TODO |

KDS 전용 시간 창 함수는 추가했으나 기존 조리 상태 처리에 연결되지 않아 한 냄비 기능은 미완료다. [체크포인트](checkpoints/20261203-kds-one-pot-stage1b.md).

## TDKKDS 1-B-2 조리 묶음 서버 연결

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 task·서버·화면 처리 범위 확인 | PASS |
| 2 | 서버 조회에 KDS 전용 회차별 시간 창 식별 전달 및 DB 검증 | PASS |
| 3 | 시작·완료·취소·시간 설정 및 화면 조작의 동일 냄비 동기화 | IN_PROGRESS |
| 4 | 조리중·완료 대기 중 신규 주문 및 동시성 통합 검증 | TODO |
| 5 | Chrome 검증 및 최종 체크포인트 | TODO |

새 `cookingWindowKey`는 조회 응답에만 추가되었다. 조리상태 변경은 기존 방식으로 유지되어 한 냄비 처리는 아직 구현되지 않았다. [체크포인트](checkpoints/20261203-kds-one-pot-stage1b2.md).

## TDKKDS 1-B-3 한 냄비 조리 시작 동기화

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 시작·취소·완료와 화면 처리 범위 확인 | PASS |
| 2 | 시간 창 기준 시작 대상 및 트랜잭션 동기화 구현 | TODO |
| 3 | 조리중 추가 주문 및 기존 화면 호환 | TODO |
| 4 | 개발 DB·Chrome·빌드 검증 | TODO |

기존 단위 테스트 126건은 통과했다. 실제 시작 동기화는 미구현이며 [체크포인트](checkpoints/20261204-kds-one-pot-start-1b3.md)에 남은 범위를 기록했다.

## TDKKDS 1-B-4 한 냄비 조작 범위

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 task·batch 및 완료 검증 조사 | PASS |
| 2 | 시간 창별 POT·ADDON 후보 계산과 단위 검사 | PASS |
| 3 | 서버·화면 시작·취소·완료·시간 변경 연결 | IN_PROGRESS |
| 4 | 테스트 DB·Chrome·동시성 통합 검증 | TODO |

새 후보 함수는 기존 조리상태 변경 경로에 연결되지 않아 한 냄비 조작은 미완료다. [체크포인트](checkpoints/20261204-kds-one-pot-operation-1b4.md).

## TDKKDS 구조 단순화 2-A 기준 테스트

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 KDS 단위 테스트 기준선 확인 | PASS |
| 2 | 기존 동작 보호·고정 fixture 및 신규 정책 계약 작성 | PASS |
| 3 | 테스트 DB 찌개·테이블 통합 회귀 | IN_PROGRESS |
| 4 | TypeScript·ESLint·diff·빌드 및 체크포인트 | PASS |

단위 127건 및 신규 보호 5건 PASS, 신규 계약은 SKIP 2건·TODO 11건이다. 테스트 DB 찌개 시간 설정 검증은 예상 409 대신 200으로 두 차례 실패하여 원인 확인이 남았다. [체크포인트](checkpoints/20261204-kds-simplification-2a-tests.md).

## TDKKDS 2-A-1 끓이기 시간 API 회귀 복구

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 409/200 재현 및 설정·task 상태 원인 확인 | PASS |
| 2 | 테스트 설정 백업·복원 및 fixture 격리 수정 | PASS |
| 3 | KDS 단위·보호·비브라우저 API 통합 회귀 | PASS |
| 4 | Chrome 재실행 중 발생한 별도 HTTP 500 원인 확인 | IN_PROGRESS |
| 5 | TypeScript·ESLint·diff·빌드 및 한글 기록 | PASS |

409/200의 원인은 테스트 묶음 설정 누락 및 배열 바인딩 백업 오류였다. Chrome은 한 차례 전체 통과했으나 후속 실행 중 별도 500이 발생해 전체 검증은 보류한다. [체크포인트](checkpoints/20261204-kds-boil-api-regression-2a1.md).

## TDKKDS 기존 조리 코드 안전 정리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 동작과 미커밋 변경 조사 | PASS |
| 2 | 묶음 설정 및 입력 변환의 중복 정리 | PASS |
| 3 | 단위·테스트 DB·Chrome 회귀 및 빌드 | PASS |
| 4 | 한 냄비 신규 정책 구현 | TODO |

기존 조리 정책은 유지하고 중복만 정리했다. 신규 정책 계약의 SKIP·TODO 및 과거 일회성 500 원인 미확정은 그대로 남는다. [체크포인트](checkpoints/20261204-kds-safe-simplification.md).

## TDKKDS 대표메뉴 한 박스 전환

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 현재 표시·서버 조작과 영속 상태 연결 분석 | PASS |
| 2 | 대표 박스·서버 조작 범위 및 이력 보호 구현 | TODO |
| 3 | 단위·테스트 DB·Chrome 회귀 검증 | TODO |
| 4 | 한글 체크포인트 작성 | PASS |

현재 표시만 합치면 비대표 영속 task가 완료에서 누락된다. 대표 박스 전환은 미구현이며 재현 사례와 필요한 서버 변경 범위를 [체크포인트](checkpoints/20261204-kds-representative-constraints.md)에 기록했다.

## TDKKDS 대표메뉴 종속 task 처리 구현

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 표시·서버 조작 범위 및 안전 조건 확인 | PASS |
| 2 | 대표 그룹과 영속 task 처리 구현 및 단위 검증 | IN_PROGRESS |
| 3 | 테스트 DB·Chrome 동시성 회귀 | IN_PROGRESS |
| 4 | TypeScript·ESLint·빌드 및 체크포인트 | PASS |

동일 상태의 다른 찌개는 기존 배치 경로로 함께 조작한다. 다른 그룹의 첨가와 조리 중 추가된 대기 task 처리 등은 미완료다. [체크포인트](checkpoints/20261204-kds-representative-partial.md).

## TDKKDS 대표 박스 2차 첨가 연결

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 화면·서버 연결 및 기존 상태 보호 분석 | PASS |
| 2 | 동일 회차·시간 창 첨가 연결과 task 처리 | PASS |
| 3 | 단위·테스트 DB·Chrome 회귀 | PASS |
| 4 | 품질 검사와 한글 체크포인트 | PASS |

대기 상태에서 연결 가능한 일반 ADDON에 적용했다. 조리 중 새 대기 task의 전체 정책, 단순조리 ADDON 및 구성품을 포함한 ADDON은 별도 검토가 남는다. [체크포인트](checkpoints/20261204-kds-representative-addon-stage2.md).

## TDKKDS 대표 박스 3차 조리중 주문 합류

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 동기화·완료 잠금 및 시작 취소 범위 분석 | PASS |
| 2 | 신규 task 합류 및 표시·완료 처리 | PASS |
| 3 | 단위·테스트 DB·Chrome 회귀 | PASS |
| 4 | 품질 검사 및 한글 체크포인트 | PASS |

조리중 새 찌개·일반 ADDON의 합류 및 완료를 검증했다. 테이블 Chrome 회귀의 일회성 시간 초과는 재실행에서 재현되지 않아 원인을 확정하지 못했다. [체크포인트](checkpoints/20261204-kds-representative-join-stage3.md).

## TDKADM 조리 그룹 설정 제거 및 KDS 단순조리 첨가 연결

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 그룹 키 및 단순조리 의존성 조사 | PASS |
| 2 | 메뉴 설정 보존 및 KDS 연결 구현 | IN_PROGRESS |
| 3 | 단위·테스트 DB·Chrome 재현 및 회귀 | IN_PROGRESS |
| 4 | 품질 검사·한글 체크포인트 | PASS |

일반 품목인 단순조리 ADDON은 대표 박스에 연결했다. 구성품 포함 ADDON의 실제 데이터 검증과 레거시·묶음 OFF 그룹 경로 정리는 남는다. [체크포인트](checkpoints/20261204-kds-simple-addon-admin-group.md).

## TDKKDS 두 찌개·두부첨가 실제 조합 분리 조사

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 코드 및 안전한 실제 조합 재현 | PASS |
| 2 | 원인이 확인된 경로만 수정 | PASS |
| 3 | 테스트 DB·Chrome 및 회귀 | PASS |
| 4 | 품질 검사와 한글 체크포인트 | PASS |

테스트 DB의 실제 10번 회차에서 묶음 설정 누락으로 OFF가 적용되어 같은 주문의 단순조리 ADDON이 분리되는 경로를 확인했다. [체크포인트](checkpoints/20261204-kds-real-tofu-same-order.md).

## TDKKDS 조리완료 60초 숫자·상태 색상

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 완료 색상 원인 및 기존 회색 토큰 확인 | PASS |
| 2 | 완료 후 60초 숫자·문구 색상만 수정 | PASS |
| 3 | 테스트 DB·Chrome 상태별 색상 및 60초 경계 확인 | PASS |
| 4 | TypeScript·ESLint·diff·빌드 및 한글 체크포인트 | PASS |

기존 완료 메뉴명의 `slate-400` 토큰을 숫자와 상태 문구에 재사용한다. 시간·상태·서버 로직은 변경하지 않는다.

찌개·계란말이 Chrome 색상, 3초 완료·취소, 실제 60초 경과 후 분 표시 전환 및 fixture 정리를 확인했다. [체크포인트](checkpoints/20261204-kds-completed-countdown-grey.md).

## TDKPOS 결제창 선불결제·CashBox 박스 버튼

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 핸들러·활성 조건·헤더 및 본문 배치 확인 | PASS |
| 2 | 중앙 상단 버튼 줄과 박스 스타일 적용 | PASS |
| 3 | Chrome 활성·비활성·클릭·레이아웃 회귀 | PASS |
| 4 | TypeScript·ESLint·diff·빌드 및 한글 체크포인트 | PASS |

기존 중앙 열 상단 높이를 유지하며 선불결제는 왼쪽, CashBox는 가운데에 배치한다. 카드·현금·기타·결제완료 버튼 및 기능 로직은 수정하지 않는다.

Chrome 1440·1280·1024px 배치와 기존 결제 회귀 통과. CashBox는 실제 하드웨어 응답 대신 테스트 응답으로 요청·비활성 동작을 검증했다. [체크포인트](checkpoints/20261204-pos-payment-utility-box-buttons.md).

## TDKPOS 결제창 상단 두 버튼 크기·정렬

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | Chrome 기준 주문상세 탭·결제완료 실제 크기 측정 | PASS |
| 2 | 같은 높이·상단 및 2등분·8px 간격 적용 | PASS |
| 3 | Chrome 좌표·기능 회귀 및 품질 검사 | PASS |
| 4 | 한글 체크포인트 작성 | PASS |

기존 박스 디자인과 클릭·활성 조건은 유지하며 상단 두 버튼의 크기 및 배치만 수정한다.

Chrome에서 높이 33px·상단 동일, 각 폭 135.5px·간격 8px·전체 279px 및 결제완료 좌우 경계 일치를 확인했다. [체크포인트](checkpoints/20261204-pos-payment-utility-size-alignment.md).

## TDKKDS 3초 완료 취소와 완료 후 경과시간 표시 분리

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | ADM 필드·영속 task·API·주방/매장 표시 조건 추적 | PASS |
| 2 | 완료 후 표시 조건 최소 수정 및 회귀 fixture 보정 | PASS |
| 3 | 테스트 DB·Chrome ON/OFF·취소·주방/매장·대표 회귀 | PASS |
| 4 | 단위·TypeScript·ESLint·diff·빌드·한글 체크포인트 | PASS |

주방의 `isInactiveCompleted` 분기가 메뉴별 `completionTimer` 검사를 우회했다. 기존 품목별 스냅샷과 대표 POT 기준을 유지하고 표시 조건만 맞춘다.

주방·매장 OFF/ON 및 새로고침, ADDON 3초·취소, 대표 시작·취소·완료, 실제 60초 경계 회귀와 단위 122건 통과. [체크포인트](checkpoints/20261204-kds-completion-timer-policy-separation.md).

## TDKKDS 조리 박스 고유 배경색 유지

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 색상 원인·표시 박스 경계·안정 식별 및 저장 방식 확인 | PASS |
| 2 | 기존 설정 저장소의 표시 메타데이터·조회 응답·박스별 색상 적용 | PASS |
| 3 | 단위 및 테스트 DB·Chrome 이동·제거·추가·새로고침·기기 간 검증 | PASS |
| 4 | KDS 회귀·TypeScript·ESLint·diff·빌드·한글 체크포인트 | PASS |

현재 외곽 테이블 카드의 표시 index가 색상을 결정한다. 최초 생성 순서의 교대 배정과 대표 task 교체 시 별칭 유지, 새로고침·다른 기기 일치를 위해 기존 system_settings에 task별 표시 식별자/배정 번호만 저장한다. 컬럼·테이블·영속 task/조리상태 구조는 변경하지 않는다. 화면 정렬과 cookingWindowKey는 색상 고정 키로 쓰지 않는다.

Chrome 앞·중간 박스 제거, 추가·정렬·새로고침·주방/매장·대표 교체·별도 프로필 및 8개 동시 조회 통과. 초기 저장 잠금 교착은 원인을 확인해 배타 잠금으로 수정했다. 단위 125건·완료 표시/실제 60초 회귀·빌드 통과. [체크포인트](checkpoints/20261204-kds-stable-box-palettes.md).

## TDKKDS 고유 팔레트 교대 배정 오류 수정 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 테스트 DB의 저장값·API·실제 DOM을 비교해 원인 재현 | PASS |
| 2 | 원인 경로만 최소 수정하고 재현 회귀 테스트 추가 | PASS |
| 3 | 격리 주문 Chrome 교대·제거·상태·전환·동시 조회·대표 교체 검증 | PASS |
| 4 | 전체 KDS 단위·타입·린트·diff·빌드 및 한글 체크포인트 | PASS |

기존 저장 기록·counter·잠금·색상값을 보존하며 관련 없는 그룹화·조리·타이머와 다른 정리 후보는 변경하지 않는다.

기존 1·5·9 테이블의 외곽은 정상 홀수 번호(57·55·53)다. 신규 배정 오류는 재현되지 않았으며 개별 행의 borderColor만 설정되고 테두리 폭이 0px인 표시 누락을 Chrome에서 재현했다. 기존 색상의 1px 테두리만 추가하고 양쪽 counter 홀짝에서 교대·고정을 검증한다.

## TDKKDS 고유 박스 번호 홀짝 단순화 사전 확인 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 실제 task·그룹·주문·저장 박스 ID의 안정성 확인 | PASS |
| 2 | 저장 없는 홀짝 방식 및 기존 배정·잠금 제거 | BLOCKED |
| 3 | 신규 홀짝 정책의 Chrome 통합 | BLOCKED |
| 4 | 현재 코드 회귀·정적 검사 및 한글 체크포인트 | PASS |

현재 task ID는 대표 교체 시 101→102로 바뀌며, 같은 주문에 독립 박스가 여러 개 존재한다. 조리 그룹 ID는 대기중에 null이고 최초 박스 ID는 기존 설정 별칭에만 보존된다. 모든 조건을 충족하는 저장 독립적인 고유 번호를 확인하지 못했으므로 사용자 요청의 안전 조건에 따라 제품 코드와 저장·잠금·DB 기록을 변경하지 않는다.

## TDKKDS 물리 테이블 번호 홀짝 색상 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | table_no 출처·색상 호출처·소비자 및 기존 변경 확인 | PASS |
| 2 | 테이블 공통 순수 색상 계산 및 팔레트 저장·잠금 제거 | PASS |
| 3 | 단위와 격리 테이블 주문의 Chrome·DB 검증 | PASS |
| 4 | 타입·린트·diff·빌드·보존 및 한글 체크포인트 | PASS |

최신 요청은 박스 고유 번호 대신 물리 테이블 번호를 명시한다. 홀수 청색·짝수 보라색으로 같은 테이블의 메뉴 전체를 통일한다. 숫자가 아닌 이름·포장은 중립 스타일을 사용하고 기존 팔레트 DB 기록을 삭제하지 않는다. B06 및 조리·묶음·타이머 로직을 수정하지 않는다.

9번 전체 청색·10번 전체 보라색, 대표 교체·새 메뉴·제거·주방/매장·새로고침·동시 조회·별도 프로필을 Chrome에서 확인했다. 기존 팔레트/counter 4행 불변, 완료 표시 정책 회귀, 단위 198 PASS 및 품질 검사 통과. [체크포인트](checkpoints/20261205-kds-table-parity-colors.md).

## TDKKDS 최종 표시 카드 순서 교대 색상 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 최종 정렬 목록과 카드 내부 팔레트 범위 확인 | PASS |
| 2 | 카드 인덱스 한 번 계산 및 번호 홀짝 함수 제거 | PASS |
| 3 | Chrome 3개 교대·내부 통일·앞 카드 제거·주방/매장 검증 | PASS |
| 4 | 타입·린트·diff·KDS 단위 및 한글 체크포인트 | PASS |

색상은 화면 구분용이며 위치 변경 시 달라져도 정상이다. 서버·API·DB 변경 없이 실제 KitchenClient를 격리 fixture와 Chrome에서 렌더링해 검증한다.

## TDKKDS 메뉴 행 중간 장식 제거 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 중간 배경 div와 레이아웃·클릭 역할 확인 | PASS |
| 2 | Chrome 수정 전 캡처·버튼 크기 측정 및 장식만 제거 | PASS |
| 3 | Chrome 수정 후·한 메뉴·복수 메뉴·상태별 배치 확인 | PASS |
| 4 | KDS·타입·린트·diff·빌드 및 한글 체크포인트 | PASS |

각 행의 aria-hidden div는 색상 배경 장식이며 클릭 처리가 없다. DOM/그리드 위치는 유지하고 배경·테두리·라운드만 제거한다. 세로 간격 6px, 가로 간격 8px와 메뉴/상태 버튼 자체 스타일은 유지한다.

Chrome 전후 수치와 캡처로 장식 제거, 버튼 크기/스타일/클릭 대상 유지, 단일/복수 메뉴·상태별 정렬을 확인했다. KDS 198 PASS·타입·린트·diff·빌드 통과. [체크포인트](checkpoints/20261205-kds-menu-row-cleanup.md).

## TDKKDS 주방·매장 실제 표시 테이블 집계 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 집계·표시 조건 차이 및 1·5·9 재현 | PASS |
| 2 | 실제 탭 표시 목록을 재사용하는 중복 없는 테이블 집계 | PASS |
| 3 | 단위 및 TDK_POS_TEST 격리 회차의 Chrome 집계 검증 | PASS |
| 4 | 타입·린트·diff·빌드·보존 및 한글 체크포인트 | PASS |

매장 목록은 모든 표시 대상 카드를 보여주지만 과거 숫자는 DONE task가 있는 테이블만 셌다. 목록·조리상태는 바꾸지 않고 기존 탭 목록에서 물리 테이블을 중복 없이 센다. 서버·API·DB 제품 코드는 수정하지 않는다.

TDK_POS_TEST 격리 주문의 실제 Chrome에서 주방 [1,5]=2 / 매장 [1,5,9]=3, 완료·새 메뉴·회차 종료/재개·새로고침을 확인했다. KDS 201 PASS 및 타입·린트·diff·빌드 통과. 테스트 중 관찰한 중복 완료 확정 500은 범위 밖으로 별도 기록했다. [체크포인트](checkpoints/20261205-kds-tab-table-count-fix.md).

## TDKKDS B01 옵션 서명 순수 계산 통합 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 실제 계산·입력/예외·호출 계약·의존성 비교 | PASS |
| 2 | 기존 kdsCookOptionSignature 재사용만 적용 | PASS |
| 3 | 관련·전체 KDS 단위 및 입력 계약 회귀 | PASS |
| 4 | 타입·린트·diff·빌드·보존 및 한글 체크포인트 | PASS |

두 계산식의 AST가 동일하며 model은 import 없는 순수 모듈이다. grouping의 중복 구현과 두 호출명만 공통 함수로 교체한다. 데이터 변환·묶음·대표/첨가·집계·색상은 수정하지 않는다.

## TDKKDS B02 일반 경과 분 계산 통합 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 계산식·입력 경계·시간 보정·의존성 비교 | PASS |
| 2 | 기존 elapsedMinutes export 및 클라이언트 중복 제거 | PASS |
| 3 | 경계/표시·전체 KDS 단위 회귀 | PASS |
| 4 | 타입·린트·diff·빌드·보존 및 한글 체크포인트 | PASS |

공통 계산식은 그대로 두고 export만 추가한다. 기존 serverNow 전달과 clockOffset, 완료 전용 계산·3초/60초·끓이기 시간·색상·집계·서버 코드는 변경하지 않는다.

두 기존 계산식의 AST 및 경계/생성 입력 1,026건이 동일했다. 표시·입력 회귀 3건을 추가해 전체 KDS 24개 파일, 206 PASS / 0 FAIL / 2 SKIP / 11 TODO를 확인했다. 타입·린트·diff·빌드 통과, 기존 빌드 경고 2건 유지. [한글 체크포인트](checkpoints/20261205-kds-code-cleanup-b02.md).

## TDKKDS A04 미사용 regularOnly 옵션 제거 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 전체 참조·호출 인자·공개 계약·기본 경로 확인 | PASS |
| 2 | regularOnly 선언과 항상 참인 조건만 제거, 결과·SQL·잠금 비교 | PASS |
| 3 | 관련 및 전체 KDS 단위 회귀 | PASS |
| 4 | 타입·린트·diff·빌드·기존 작업 보존 및 한글 체크포인트 | PASS |

비export 함수의 직접 호출 3곳에서 네 번째 인자는 모두 생략된다. lockItems의 인자 위치·기본값·SQL·트랜잭션과 ADDON/COMPONENT 처리, 호출부는 그대로 유지한다. A04 외 정리는 진행하지 않는다.

수정 전후 412건에서 반환 순서·SQL·인자·잠금 및 오류 경로가 같았다. 회귀 3건 추가 후 KDS 25개 파일, 209 PASS / 0 FAIL / 2 SKIP / 11 TODO. 타입·린트·diff·빌드 통과, 기존 빌드 경고 2건 유지. [한글 체크포인트](checkpoints/20261205-kds-code-cleanup-a04.md).

## TDKKDS B03 시작 응답 상태 패치 중복 통합 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 개별·대표·테이블·독립 ADDON 경로 및 응답/복구 차이 조사 | PASS |
| 2 | 같은 파일의 순수 시작 패치 생성만 통합, 순서·결과 비교 | PASS |
| 3 | 관련·전체 KDS 단위 및 TDK_POS_TEST Chrome 회귀 | PASS |
| 4 | 타입·린트·diff·빌드·보존 및 한글 체크포인트 | PASS |

개별 시작은 changedAtMs와 시작 시각 fallback을 사용하고, 테이블 시작은 서버 task ID 집합과 batch ID를 사용한다. 초기 낙관적 처리·요청·ref/state·refresh 순서 및 취소/완료 예약은 각각 유지한다. 완료 처리와 ADDON 3초 정책은 통합하지 않는다.

수정 전후 핸들러 560개 조합의 요청·상태 기록이 동일했다. TDK_POS_TEST 실제 Chrome에서 MENU/STATUS 시작·대표+첨가·독립 메뉴·실패 복구·빠른 재클릭·묶음 ON/OFF·탭 전환/새로고침을 확인하고 fixture 및 설정 복원을 완료했다. KDS 212 PASS / 0 FAIL / 2 SKIP / 11 TODO, 타입·린트·diff·빌드 통과. [한글 체크포인트](checkpoints/20261205-kds-code-cleanup-b03.md).

## TDKKDS B04 주문 묶음 설정 순수 파싱 통합 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 두 조회·파싱·기본값 및 호출/트랜잭션 경계 비교 | PASS |
| 2 | 기존 순수 model에 파서 추가, 각 조회 어댑터 유지 및 동등성 비교 | PASS |
| 3 | 경계/조회/묶음 회귀·전체 KDS 및 TEST DB/Chrome 확인 | PASS |
| 4 | 타입·린트·diff·빌드·보존 및 한글 체크포인트 | PASS |

일반 설정 객체와 트랜잭션의 밀리초 반환은 구분한다. 기존 false/3 기본값·정확한 문자열 1 판정·1~60 정수 범위를 유지하며 DB 쿼리와 연결·조회 시점은 옮기지 않는다. B04 외 정리는 진행하지 않는다.

645개 설정 스냅샷의 두 조회 경로 1,290건에서 반환값·타입·예외·쿼리 기록이 동일했다. TEST DB/Chrome에서 누락/이상값·1/60 경계·ON→OFF→ON 신규 주문 및 기존 영속 task 보존을 확인하고 fixture/설정을 복원했다. KDS 217 PASS / 0 FAIL / 2 SKIP / 11 TODO, 타입·린트·diff·빌드 통과. [한글 체크포인트](checkpoints/20261205-kds-code-cleanup-b04.md).

## TDKKDS B06 SKIP·TODO 계약 정비 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 현재 KDS 러너 기준선 및 실제 SKIP/TODO 출처 확인 | PASS |
| 2 | 각 계약을 현재 활성 테스트·통합 테스트와 대조 분류 | PASS |
| 3 | 중복 SKIP/TODO를 근거에 따라 정리하고 시간 창 순수 계약 보강 | PASS |
| 4 | 관련·전체 KDS 테스트와 정적 품질 검사 | PASS |
| 5 | 변경 범위·검증 결과·통합 미검증 항목을 한글 체크포인트에 기록 | PASS |


기준선 27개 파일, 230건, 217 PASS / 0 FAIL / 2 SKIP / 11 TODO에서 최종 27개 파일, 224건, 218 PASS / 0 FAIL / 0 SKIP / 6 TODO다. 입력 순서 양방향 대표 선택 assertion을 활성화하고 시간 창 밖 POT의 표시/조리 대상 분리를 새 순수 테스트로 보강했다. 3초 ADDON, 설정 전환, 테이블 취소/시작, 묶음 OFF/회차 격리의 기존 계약과 중복된 4 TODO는 대체 테스트를 문서화해 제거했다. 남은 6건은 DB·Chrome·복수 KDS 요청 경합 통합 계약으로 유지했다. TypeScript·변경 테스트 ESLint·빌드·diff 검사를 통과했다. 운영 코드와 DB는 수정하지 않았다. [한글 체크포인트](checkpoints/20261205-kds-code-cleanup-b06.md).

## TDKKDS 최종 통합 검증 1단계 (2026-12-05)

| 영역 | 결과 |
|---|---|
| TEST DB·설정·fixture 복원 | PASS — `TDK_POS_TEST`만 사용, 기존 KDS 설정 복원, 열린 활성 task 0 |
| 대표 POT/ADDON/COMPONENT·묶음·집계·완료 60초 | PASS — 실제 Chrome 및 TEST DB runner 확인 |
| 독립 KDS 동시 완료·transaction | PASS — 두 인증 세션의 동시 완료 요청/확정과 최종 task 상태 확인 |
| POT 끓이기 시간 Chrome 변경 | FAIL — `/api/kitchen/tasks/2849` POST가 HTTP 500, 원인 미확정; API 전용 경로는 PASS |
| B06 TODO 6건 | PASS 1 / FAIL 1 / BLOCKED 2 / NOT RUN 2; 테스트 `TODO` 선언은 그대로 유지 |
| KDS 단위·타입·린트·diff·빌드 | PASS — 218/0/0/6, 기존 빌드 동적 파일 경고 2건 |

F2 화면 순서 색상과 F3 메뉴 행 computed style 검사는 Chrome DevTools `Runtime.enable` timeout으로 BLOCKED, 실기기 터치도 기기 부재로 BLOCKED다. 동일 메뉴/대표 POT 동시 START, 완료 뒤 신규 주문, 지연 poll, legacy 복합 이력은 다음 통합 단계에서 검증한다. 제품/테스트 코드는 수정하지 않았다. [체크포인트](checkpoints/20261205-kds-final-integration-stage1.md).

## TDKKDS 간헐적 HTTP 500 원인 정밀 조사 (2026-12-05)

| 단계 | 목표 | 상태 |
|---|---|---|
| 1 | 기존 500 증거·route 예외 변환·TEST DB 실행 환경 확인 | PASS |
| 2 | TEST 전용 진단 로그로 POT 저장 및 동시 상태 요청 재현 | PASS — 현재 실행에서 500 미재현 |
| 3 | 첫 실패와 재시도 비교 및 근본 원인 확정 | TODO — 같은 실패가 재현되지 않아 원인 미확정 |
| 4 | 임시 진단 코드 제거, 타입·린트·diff 확인, 한글 체크포인트 | PASS |

기존 기록의 HTTP 500은 확인했으나 당시 stack과 일부 요청 body가 없어 DB 반영 여부 및 예외 원인을 알 수 없다. 현재 서버의 POT/table controls Chrome+TEST DB 실행에서 저장은 성공했고 예상 동시성 충돌은 `KdsActionError`/409였다. 진단 중 500/SQL lock 오류는 재현되지 않았다. 수정은 보류하며 이 결과를 해결로 간주하지 않는다. 임시 route 계측은 제거했다. 전체 KDS 정식 기준선은 218 PASS / 0 FAIL / 0 SKIP / 6 TODO이며, 본 조사에서 전체 runner는 재실행하지 않았다. [조사 체크포인트](checkpoints/20261205-kds-intermittent-http500-root-cause.md).

## KDS HTTP 500 로그 및 1단계 마무리 (2026-12-05)

1. PASS — 예외 로그 보호 및 409/500 계약 테스트
2. PASS — TEST DB 기준선·동시 시작/교차 요청·Chrome 색상/행 확인
3. PASS — 전체 KDS·타입·린트·빌드 및 복원·체크포인트

검증 결과: 로그/응답 모의 3건 PASS. 실제 두 인증 세션 동시 START와 시작·완료 교차 요청은 200/409, 두 Chrome 프로필 수렴 PASS. 색상/행 및 다중 물리 테이블 party Chrome PASS. 열린 회차 활성 task 0, 과거 102건은 KDS 응답에 없음. 기준선 task/session/KDS 설정 정확한 보존 PASS. 현재 KDS 27파일 217 PASS / 0 FAIL / 0 SKIP / 6 TODO(과거 218 집계와 범위 차이 미확정). 타입·린트·빌드 PASS, 기존 경고 2건. 실기기 BLOCKED, 실제 500 재현 NOT RUN. [체크포인트](checkpoints/20261205-kds-http500-logging-and-stage1-closeout.md).

## KDS 즉시 오류 추적 및 상시 로그 소요 시간 (2026-12-05)

1. PASS — 오류 안내 경로·폴링·서버 예외 조사, elapsedMs 추가
2. PASS — TEST DB/Chrome 시간 측정 및 동시 요청, 기준선 복원 확인
3. PASS — 로그·전체 KDS·타입·린트·diff·빌드, 한글 체크포인트

실제 Chrome STATUS 시작 77.2/57.3ms, SET_BOIL_TIME 65.4ms, 완료 요청 88.6ms 모두 200 및 DB 반영 확인. 동시 시작/완료·교차 요청은 기존 200/409. 실제 첫 500→재클릭 성공 미재현으로 원인 미확정, 로그는 유지한다. 전체 KDS 217/0/0/6, 타입·린트·빌드 통과, 기존 경고 2건. 기존 DB task/회차/KDS 설정 정확한 보존 확인. [체크포인트](checkpoints/20261205-kds-immediate-error-diagnostics.md).

## KDS HTTP 500 영구 로그 확인 (2026-12-05)

1. PASS — 기존 상시 로그 보존·안전성 및 독립 프로세스 stderr 검증
2. PASS — 전체 KDS·타입·린트·diff·빌드 확인
3. PASS — 로컬/NAS 로그 경로 조사·보존 한계·최종 diff 체크포인트

최종 task route diff에 HTTP 500 로그 유지 확인. 로그 회귀 4 PASS(독립 모의 HTTP 프로세스 두 번 신규 기동/stderr 포함). 전체 KDS 218/0/0/6, 타입·린트·diff·빌드 PASS, 기존 빌드 경고 2건. Compose 로그 보존 설정 없음; 실제 NAS daemon 보존과 기존 Next 서버 자체 재기동 후 500은 미검증. 제품 코드 추가 변경·DB 접근·배포 없음. [체크포인트](checkpoints/20261205-kds-http500-persistent-logging.md).

## 주문→KDS 전체 E2E 종합 검증 (2026-12-05)

1. PASS — 구현 경로·TEST DB·기준선 및 추적 매트릭스 작성
2. PASS — 실제 POS/HOS/QR 주문과 Chrome·API·KDS 연결, 메뉴/수량/옵션/구성 대표 조합 검증
3. PASS — 추가·취소·묶음·회차·조리/끓이기·현금 결제/회차 종료 API 검증
4. PASS — 실제 변경 요청 경합·브라우저 장애 주입·UI 회귀 및 단위/품질 검사
5. PASS — fixture/설정 복원·제한 분류 및 한글 종합 문서

추적 시나리오 53개: PASS 41 / FAIL 0 / BLOCKED 2 / NOT RUN 9 / NOT IMPLEMENTED 0 / NOT APPLICABLE 1. 실제 주문부터 KDS 완료·3분+30초 벽시각 경과·현금 PAY/COMPLETE·새 회차, COMPONENT ADDON 독립 Chrome 완료를 확인했다. 기존 15개 데이터 영역과 설정은 기준선 해시/값이 일치했다. KDS 218 PASS / 0 FAIL / 0 SKIP / 6 TODO, TypeScript·ESLint·빌드 통과(기존 경고 2건). 단계 PASS는 기록한 실행 범위에 한하며 실기기와 미실행 조합을 포함하지 않는다. 실제 간헐 500은 미재현·원인 미확정이다. 조건부 적용 가능으로 판단하며 제품 코드·운영 DB·NAS·커밋·푸시는 변경하지 않았다. [한글 체크포인트](checkpoints/20261205-tdkon-order-to-kds-full-e2e-validation.md).

## QR 승인 전 수량 수정 (2026-12-06)

1. TODO — POS·HOS 승인 UI, 가격·행사 계산, 고객 주문내역과 원본 보존 구조 분석 (방문 인원 기능 이후 재개)
2. TODO — 승인 트랜잭션의 수량 검증·원본 보존·고객 내역 연계 및 행사 미리보기
3. TODO — 공통 편집 계산과 POS·HOS 수량 UI 구현
4. TODO — TEST DB에서 동시 승인·취소·금액·KDS·고객 내역 회귀 및 Chrome 좌표 검증
5. TODO — 타입·린트·빌드와 한글 체크포인트

현재 승인 API는 QR 주문 행을 잠근 뒤 최초 총액과 현재 메뉴 가격을 비교하고 POS 주문 생성 및 QR 승인 상태 변경을 하나의 트랜잭션으로 처리한다. 수량 편집은 이 가격 검증과 고객 최초 주문 이력을 함께 보존해야 한다. POS·HOS는 같은 API를 사용하며 HOS의 행사 미리보기는 현재 원본 수량을 사용한다. 구현 및 검증 전까지 기능 완료로 간주하지 않는다.

## QR 장바구니 방문 인원 확인 (2026-12-06)

1. IN_PROGRESS — 장바구니·ADM 설정·방문 회차·QR 승인과 동시성 및 기존 데이터 구조 분석
2. TODO — 최초 주문의 방문 인원 임시 저장과 승인 트랜잭션 반영, 기존 인원 보호
3. TODO — QR 장바구니 자동 산정·직접 수정·연령 표시 및 POS/HOS 대기 화면 표시
4. TODO — TEST DB 동시 주문·승인·거절·회차 전환 및 PC/모바일 Chrome 검증
5. TODO — 타입·린트·회귀·빌드 및 한글 결과 기록

기존 `table_sessions` 인원 필드는 0 기본값이며 QR 주문 자체에는 인원 필드가 없다. 기존 HOS 연령 안내는 성인·아동 각각 자유 문자열로 저장되므로 두 값이 일관된 연령 경계인지 추가 확인이 필요하다. 고객 전송과 직원 승인 사이에는 인원을 회차에 확정하지 않아야 한다. 수량 수정 기능은 이 작업 완료 후 재개한다.

진행 기록: QR 메뉴 카탈로그에 `kdsKind`를 포함하고 `qrCartPotServingCount`와 단위 테스트를 추가했다. 해당 테스트 1건, TypeScript, 변경 파일 ESLint 통과. 이 계산 함수는 아직 장바구니에서 사용하지 않는다. 사용자는 ADM의 두 연령 안내 문자열을 변환 없이 재사용하고 누락 시 안내를 생략하도록 확정했다. 기존 직원의 명시적 0명도 보존하려면 인원 저장 API뿐 아니라 세션 생성·복사 및 QR 생성 경로를 검토해 등록 여부를 지속적으로 기록해야 한다. 승인 대기 인원 필드, 직원 등록 여부, UI·API 연결 및 DB 마이그레이션은 아직 미구현이며 TEST DB 적용과 Chrome·동시성·빌드는 미실행이다.

### 1-B 장바구니 UI 및 임시 인원 (2026-12-06)

IN_PROGRESS — 찌개 합산 함수를 장바구니에 연결하고 자동 인원·직접 수정·0~99 버튼·장바구니 비우기/주문 전송 시 초기화 및 미전송 안내를 구현했다. 연결된 테이블의 `NO_REPRESENTATIVE` 상태에서만 표시하며 승인 대기·기존 대표 주문 상태 및 입구 메뉴에서는 숨긴다. 직원 등록 여부와 COMPLETE 후 동일 컴포넌트에서 새 회차를 판정하는 정보는 현 클라이언트에 없어 후속 서버 단계가 필요하다. 인원은 서버에 전송되지 않는다.

관련 단위 테스트 13건, TypeScript, 변경 파일 ESLint 및 추적 파일 diff 공백 검사 통과. TEST DB 확인 후 Chrome 통합 테스트를 두 차례 시도했으나 기존 브라우저 테스트가 첫 메뉴 추가 버튼을 기다리다 시간 초과하여 방문 인원 화면에 도달하지 못했다. 메뉴 API는 HTTP 200, 두 실행 모두 설정 복원과 격리 fixture 정리 통과. 버튼 부재의 원인은 아직 미확정이며 Chrome 크기·동작·초기화 및 모바일 스크롤은 미검증이다. 테스트에 방문 인원 버튼·위치·재열기 검증을 추가했으나 해당 assertion은 실행되지 않았다. 1-B 전체 완료로 간주하지 않는다. ADM 연령 안내 1-C는 시작하지 않았다.

### 1-C ADM 연령 안내 연동 (2026-12-06)

PASS — QR 공개 메뉴 API가 기존 ADM 설정 키 중 성인·아동 연령 안내 두 값만 조회하며, 누락·빈 값에는 기본 연령을 넣지 않는다. 바깥 괄호를 정리해 한 쌍만 표시하고 긴 텍스트는 버튼 영역을 밀지 않도록 생략한다. 메뉴 조회는 no-store이며 새 조회 시 현재 저장값을 사용한다. 방문 인원의 기존 임시 상태 및 미전송 안내는 유지했다. 관련 단위 테스트 17건, TypeScript 및 변경 파일 ESLint 통과. TEST DB 연결 확인 후 로컬 공개 메뉴 API에서 양쪽 안내 응답을 읽기 전용으로 확인했다. ADM 값을 실제 변경해 재조회하는 통합 실험과 Chrome 실제 화면·좌표는 미검증이다. 기존 1-B Chrome 테스트는 메뉴 추가 단계에서 두 차례 시간 초과했으므로 재실행하지 않았다. DB 변경 없음. 2-A는 시작하지 않았다.

### 2-A QR 방문 인원 저장 구조 (2026-12-06)

BLOCKED — TEST DB `TDK_POS_TEST`, MariaDB 10.11.18 및 기존 두 테이블 구조를 확인했다. `db-migrations/20261206_qr_visitor_counts_test.sql`에 QR 주문별 nullable unsigned 정수 두 개, 양쪽 NULL 또는 양쪽 숫자 CHECK, 회차 인원 출처 nullable ENUM(`UNSET`/`STAFF`/`QR`)을 준비했다. 기존 회차의 NULL 출처는 미확정으로 취급하며 명시적 미입력으로 추정하지 않는다. 기존 행 일괄 변경 및 기본 인원 변경은 없다. 값 검증 타입과 단위 테스트를 추가했다.

개발 계정 `tdk_pos`는 TEST DB의 `qr_orders` ALTER 권한이 없어 첫 DDL이 `ER_TABLEACCESS_DENIED_ERROR`로 거부됐다. DB 마이그레이션은 적용되지 않았으며 저장·조회·제약 및 재실행 검증은 미완료다. 미적용 컬럼을 Drizzle 스키마에 추가하면 기존 전체 행 조회에 실패할 수 있으므로 스키마 매핑은 적용 후 연결한다. TypeScript·변경 파일 ESLint·관련 단위 테스트 2건 통과. 권한을 가진 관리자가 TEST 전용 SQL을 검토·적용하거나 TEST DDL 권한이 부여된 후 `node tests/qr-visitor-schema.integration.mjs`로 재실행하여 보존·제약·반복 실행을 확인하고 Drizzle 매핑을 추가해야 한다. 운영 DB 적용은 별도 검토가 필요하며 현재 실행하지 않았다. 2-B 주문 전송·반영 로직은 진행하지 않았다.

추가 진행: 사용자가 TEST 마이그레이션을 적용한 뒤 세 컬럼의 타입과 NULL 기본값을 확인하고 Drizzle에 매핑했다. 기존 QR 주문은 새 인원값이 모두 NULL임을 확인했다. 트랜잭션 롤백 테스트에서 NULL·0·정상 인원 조회와 한쪽 NULL·음수 거부를 확인했고, 검증 전후 기존 열의 행 해시가 동일했다. 이는 관리자의 DDL 적용 전후 해시 비교가 아닌 검증 실행 전후 비교다. 일반 앱 계정에 ALTER 권한이 없어 DDL 반복 실행은 미검증이다. TypeScript·변경 파일 ESLint·단위 테스트 2건 통과. 기존 QR HTTP 통합 테스트는 기존 TV 인증번호를 보호하는 가드에서 중단됐으며 설정 복원·fixture 정리는 통과했다. 기존 주문 승인 회귀는 미검증이다. 기존 인증번호를 변경하지 않았다. 2-A 저장 구조 및 데이터 검증은 완료했으나 전체 승인 호환성·반복 DDL은 별도 확인이 남는다.

### 2-B QR 주문 방문 인원 전송 및 저장 (2026-12-06)

IN_PROGRESS — QR 상태 조회에 현재 회차의 인원 입력 가능 여부와 회차 식별자를 포함하고, 최초 주문의 명시적 인원 쌍을 QR 주문 트랜잭션에 저장한다. 0~99 정수, 양쪽 필수, 합계 양수를 서버에서 검사하며 기존 생략 요청은 NULL로 유지한다. 테이블 잠금 뒤 출처 UNSET 또는 열린 회차 없음과 대표 주문 상태를 재검사한다. STAFF·QR·기존 NULL 출처는 입력을 허용하지 않으며 회차 인원은 변경하지 않는다. 동일 요청 ID의 인원이 다르면 409로 거부한다. 서버 저장 검증 후 미전송 안내를 제거했다.

TEST DB의 격리 fixture에서 2/0·2/1·0/2·생략 저장, 잘못된 입력 거부, 중복 요청 및 다른 인원 거부, 대기 상태와 STAFF·QR·NULL 출처, 회차 값 불변을 실제 API로 확인했다. fixture 및 설정 복원 통과. 단위 테스트 3건, TypeScript, 변경 파일 ESLint, 추적 파일 diff 공백 검사 통과. Chrome 주문 전송·인증 ON 전체 흐름, 실제 추가 주문·동시 주문·COMPLETE 이후 재방문은 미검증이다. 1-B Chrome 시간 초과와 2-A TV 인증번호 보호 및 DDL 반복 검증도 계속 남는다. POS/HOS 표시와 승인 시 회차 반영은 3-A·3-B 대상이다. 기존 회차 출처 NULL은 안전하게 입력 생략하며 향후 정책/이행 검토가 필요하다. DB 구조 변경과 마이그레이션 재실행은 하지 않았다.

### 3-A POS·HOS QR 방문 인원 표시 (2026-12-06)

IN_PROGRESS — 기존 직원 대기 조회에 원본 인원과 확정/대기 출처를 제공하고 직원 주문내역에 주문별 인원을 추가했다. POS 테이블 목록은 회차의 확정 인원을 우선하고, 없으면 현재 대기 주문 중 가장 이른 인원 쌍을 표시한다. POS 상세와 HOS 화면에도 인원을 표시하며 0은 0으로, NULL 쌍은 미입력으로 표시한다. 기존 출처 NULL이면서 양수인 회차는 기존 표시를 유지하고 출처 미확정 상태 자체는 변경하지 않는다. 회차나 주문 데이터를 변경하는 제품 로직은 없다.

TEST DB 격리 주문 API에서 2/0·2/1·0/2·NULL의 직원 대기 조회, 주문내역 및 POS 목록 응답과 직원 등록 0/0 우선순위를 확인했다. 테스트 초기에는 이전 fixture 대기 행을 정리하지 않아 예상과 달리 최초 행이 선택됐으며 해당 fixture 상태를 정리한 뒤 재검증 통과했다. 설정 및 fixture 복원 확인. 관련 단위 테스트 5건, TypeScript·변경 파일 ESLint·추적 파일 diff 공백 검사 통과. 기존 Chrome 메뉴 추가 시간 초과가 두 차례 발생한 상태이므로 POS/HOS 실제 화면은 이번에 검증하지 않았고 추가 주문·여러 회차 전체 조합과 승인 버튼 실제 클릭도 미검증이다. 3-B 회차 인원 반영은 시작하지 않았다.

### QR 방문 인원 기능 3-A-1 실제 화면 확인 (2026-12-06)

BLOCKED — 기존 로컬 개발 서버 `http://127.0.0.1:3000`의 `/api/db-test`가 `TDK_POS_TEST`를 반환했고 고객 메뉴 페이지는 HTTP 200, 메뉴 카탈로그는 6개 분류/33개 메뉴와 성인·아동 안내값을 반환했다. `npm run dev`는 PID 12600의 기존 Next 개발 서버가 이미 실행 중이라고 응답했으며 서버를 중지·재시작하지 않았다. POS `/pos/qr`은 세션 없이 307 인증 리다이렉트였다. 기존 TEST 활성 테이블 QR 2개 중 1번은 열린 이용 회차가 없고 2번은 기존 대기 주문이 있어 사용하지 않았다. TEST DB에 방문 인원이 있는 PENDING QR 주문은 0건이었다.

QR 주문 인증 설정은 명시값이 없어 기본 보호 정책이 적용되는 상태다. 인증 보호나 TV 인증번호를 우회하거나 설정을 끄지 않았고 주문을 만들지 않았다. POS/HOS 인증된 화면을 열 수 있는 현재 브라우저 세션도 제공되지 않아 직원 화면 캡처는 진행할 수 없었다. 기존 브라우저 테스트의 메뉴 추가 선택자는 제품의 `aria-label="${menu.name} ${t.add}"`와 테스트 선택자 `menuName + " 장바구니에 담기"`가 일치한다. 이전 시간 초과는 이 선택자 불일치로 설명되지 않으며, 실제 QR 세션을 연 브라우저 실행이 불가능해 추가 원인은 미확정이다.

고객 장바구니 영역 진입, 방문 인원 2/1 설정·유지, 인증을 통한 주문 전송 및 저장, POS 목록·상세, HOS 화면, 모바일 스크롤/잘림은 미검증이다. 요청된 4개 PNG 캡처는 생성되지 않았다. 이 단계에서 제품 코드 및 DB는 변경하지 않았고, 다음 3-B도 시작하지 않았다. 캡처를 계속하려면 TEST 전용으로 열린 테이블 QR·새 회차, 정상 TV 인증 절차 접근, POS/HOS 직원 로그인 세션이 필요하다. 상세 기록은 `checkpoints/20261206-qr-visitor-display-3a1.md`를 참조한다.
### 3-B QR 승인 시 방문 인원 반영 (2026-12-06)

IN_PROGRESS — 공통 승인 트랜잭션에서 유효한 QR 인원을 현재 OPEN 회차의 출처가 UNSET인 경우에만 조건부 갱신하고 출처를 QR로 설정한다. 신규 QR 승인 회차는 UNSET으로 생성한다. 직원 회차 생성 시 명시된 인원은 STAFF, 생략은 UNSET으로 기록하고 직원 인원 수정은 STAFF로 기록한다. 기존 NULL·STAFF·QR 출처는 QR 승인으로 덮어쓰지 않는다. 고객 주문집계 API와 화면은 확정된 성인·아동을 표시한다. 기존 NULL 출처이면서 양수 인원은 기존 표시 호환을 유지한다. TypeScript, 변경 파일 ESLint, 관련 단위 테스트 5건, git diff --check 통과. 실제 TEST DB 승인 API, 경쟁·롤백, 거절, 중복 승인, 추가 주문, COMPLETE, POS/HOS 화면 자동 갱신 및 고객 화면은 아직 검증하지 않았다. 기존 TV 인증 보호 및 기존 미검증 항목 유지. DB 구조 변경 없음. 4-A 미착수.

별도 UI 수정 후보: 고객 QR 주문내역의 `흑돼지김치찌개 2.약간매운맛 ×2 ×2` 수량 중복 표시를 후속 단계에서 조사하고 수정한다. 이번 단계에서는 수정하지 않았다.
### TDKHOS QR 주문 방문 인원 미표시 점검 (2026-12-06)

현재 저장소 소스에서 HOS는 `HosHome.tsx`의 QR 주문 화면에 `HosQrPendingOrders`를 마운트하고, 해당 컴포넌트는 POS와 동일한 `/api/pos/qr-table-orders` GET API를 호출한다. API는 `qrOrderPeople`로 회차 확정 인원을 우선하고 없으면 해당 대기 주문의 저장 인원을 반환한다. HOS 컴포넌트는 응답의 `people.adult/child`를 `qrOrderPeopleLabel`로 회차 헤더 아래, 품목 위에 표시한다. 공통 레이블은 `2/0`을 `성인 2 · 아동 0`으로 표시하고 NULL만 `인원 미입력`으로 처리한다. 현재 코드에서 POS/HOS API 분기 누락 또는 HOS 표시 조건 누락은 발견되지 않았으며 제품 소스는 수정하지 않았다.

관련 회귀 테스트 3건, TypeScript, HOS·공통 API·레이블 변경 파일 ESLint 통과. `git diff --check` 오류 없음(기존 LF/CRLF 변환 경고만). 기존 로컬 서버에서 HOS 인증 UI를 열어 응답부터 DOM까지 확인하지 못해 실제 사용자 증상의 런타임 원인과 최신 번들 반영 여부는 미확정이다. DB·승인 처리 변경 없음. 사용자가 HOS 화면에서 다시 확인해야 하며, 계속 누락되면 인증된 화면의 API 응답 및 DOM 표시를 함께 점검한다. 4-A 미착수.
### 3-B 사용자 직접 확인 및 고객 QR 확정 인원 표시 점검 (2026-12-06)

사용자 TEST 환경 확인: 성인 2명·아동 0명 QR 주문 전송, POS 대기 목록 및 상세 인원, HOS 주문 상세 인원, QR 승인, 승인 후 POS 테이블 배치도의 2명·의자 표시, 주문금액 30,000원이 정상 동작했다. 이 결과는 사용자 직접 확인이며 예외 상황 테스트와 구분한다.

고객 QR 주문집계 소스 확인: `/api/qr/table-orders`는 현재 OPEN 회차의 인원과 `people_count_source`를 읽고, `QR`/`STAFF` 출처를 확정 인원으로 반환한다. 기존 출처 NULL은 양수 인원이 있는 레거시 데이터만 기존 호환 방식으로 표시한다. `QrOrderHistory`는 `confirmedPeople`를 `성인 N명 · 아동 N명`으로 표시하므로 아동 0도 표시되며, 확정 인원이 없으면 `인원 확인 불가`를 유지한다. 최초 QR 임시 입력값이나 주문 수량을 집계하지 않는다. 화면은 동일 API를 5초 주기로 다시 조회한다. 직원 인원 수정 후에도 다음 조회에서 회차의 확정값을 반영한다. 이 단계에서 제품 코드 변경은 하지 않았다.

고객 QR 화면의 실제 표시를 이번 실행에서 직접 확인하지는 않았다. 확인이 더 필요하면 사용자가 승인된 QR 주문내역에서 `성인 2명 · 아동 0명` 및 인원 확인 불가 상태를 확인한다. 동시 승인·중복 승인·승인 롤백·거절·추가 주문·COMPLETE 후 새 회차·기존 NULL 출처 보호·인증 ON 전 흐름·마이그레이션 반복 실행·전체 빌드/통합 테스트는 여전히 미검증이다. 3-B의 사용자 확인된 정상 경로와 전체 검증 완료를 구분한다. 4-A/4-B는 시작하지 않았다. 고객 QR 주문내역의 수량 중복 표시 수정은 후속 UI 작업으로 유지한다. 승인 전 인원 및 품목 수정 계획도 기존 PLANS 기록대로 보존한다.
### QR 승인 전 수정 5-A POS 임시 편집 UI (2026-12-06)

IN_PROGRESS — POS QR 주문 상세의 PENDING 주문에만 `수정` 버튼과 주문별 임시 draft 상태를 추가했다. 수정 모드에서 기존 버튼은 `수정취소`로 바뀌고, 방문 인원 및 품목 수량을 화면에서 편집한다. 메뉴명/수량/금액 3열을 사용하고 수량 컨트롤 너비를 항상 유지한다. 0개 품목은 취소선으로 남기며 되살릴 수 있다. 임시 품목 금액은 저장된 품목 총액을 기존 수량 비례로 재계산하고 회차합계도 임시로 합산한다. 편집 상태에서 승인 버튼을 비활성화하고 미저장 경고를 보여주며, 거절 확인에는 draft 폐기를 알린다. 서버 저장, 승인 API, DB는 변경하지 않았다.

단위 테스트 5건, TypeScript, 컴포넌트 ESLint, 변경 파일 `git diff --check` 통과. Chrome 화면·수량 위치 실측은 사용자 확인 예정. 남은 위험/제한: 옵션별 합계의 새 수량별 재배분은 수정하지 않고 원 주문 옵션 내역을 유지하며, 할인 미리보기는 기존 원본 주문을 기준으로 유지된다. 임시 금액은 예상값으로만 사용하며 실제 승인에 전달되지 않는다. null 방문 인원은 임시 편집에서도 미입력으로 유지한다. 5-B HOS 미착수.
### QR 승인 전 수정 5-A-1 수정 버튼 간헐 작동 보정 (2026-12-06)

원인 확인: `수정` 버튼의 `setOrderDrafts(current => ...)` updater 내부에서 `beginEdit(order)`를 호출했고, `beginEdit`가 다시 `setOrderDrafts`를 실행하는 중첩 상태 갱신이었다. React 상태 updater 안에서 상태 변경을 다시 예약해 updater 재실행/배치 시 draft 생성이 비결정적일 수 있는 구조다. 자동 조회 effect는 `historyState`만 갱신하며 draft를 초기화하지 않고 있었으므로 직접 충돌 원인은 아니었다.

버튼 핸들러를 분기해 편집 진입 시 `beginEdit`를 직접 호출하고, 취소 시에만 순수 functional updater로 해당 주문 draft를 제거하도록 고쳤다. draft는 기존처럼 QR 주문 ID별로 보관되고, 3초 자동 조회 주기는 유지된다. 승인/거절 및 서버 API, DB는 변경하지 않았다. 5개 관련 단위 테스트, TypeScript, 변경 파일 ESLint, `git diff --check` 통과. 실제 POS에서 반복 20회, 자동조회 경합, 30초 유지 및 다른 직원의 승인/거절은 Chrome으로 검증하지 않았다. 원인 구조는 제거했지만 재현 방지 실기 확인은 사용자 POS에서 필요하다. 5-B 미착수.
### QR 승인 전 수정 5-B HOS 임시 편집 UI (2026-12-06)

IN_PROGRESS — 실제 HOS QR 승인 대기 화면에서 `HosHome`이 `HosQrPendingOrders`를 사용하며 POS와 같은 `/api/pos/qr-table-orders` 데이터를 받는 것을 확인했다. 해당 컴포넌트에 PENDING 주문별 임시 수정/수정취소 버튼을 추가하고, POS 5-A의 중첩 updater 오류를 재사용하지 않도록 진입은 클릭 핸들러에서 직접 실행한다. HOS 기존 3초 조회는 유지하며 draft는 주문 ID로 분리해 자동 조회 응답 교체에도 남는다. 회차·방문 인원·품목 ID/수량/금액/옵션 서명과 원본이 달라지면 오래된 draft 수량을 렌더링하지 않고 재수정 안내를 표시한다. 승인 버튼은 draft 동안 비활성화하고 거절 확인에는 임시 수정 폐기를 알린다. 거절/승인 성공 시 해당 draft를 폐기한다.

성인·아동 0~99 조정, NULL 유지, 품목 수량 0~99 조정 및 복원, 취소선, 좁은 스마트폰용 메뉴명/수량/금액 3열, 임시 회차합계를 구현했다. 옵션 구성과 기존 승인 API·DB는 수정하지 않았다. 관련 단위 테스트 7건, TypeScript, HOS 변경 파일 ESLint, `git diff --check` 통과. 실제 HOS 스마트폰 화면, 반복 버튼 조작, 3초 폴링 중 30초 편집 유지, 직원 간 경합은 미검증이며 사용자가 화면에서 확인해야 한다. 옵션/행사 할인 재산정은 5-D, 승인 적용은 5-C 대상이다. DB 및 승인 API 변경 없음. 5-C 미착수.
### QR 승인 전 수정 5-C — 실제 승인 API 연동 (2026-12-06)

IN_PROGRESS — POS/HOS 편집 draft를 공통 승인 PATCH에 연결하고, 트랜잭션 안에서 기준 스냅샷 검증, 서버 측 품목/옵션 가격 재계산, 최종 POS 주문 생성, 방문 인원 출처 갱신, 승인 상태 기록을 처리하도록 구현했다. 승인 전 고객 QR 원본 주문행은 보존하며 고객 주문내역은 승인된 최종 POS 주문을 표시한다. 관련 편집 검증 단위 테스트 15건, TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드는 통과했다. DB 스키마 변경은 없다. 기존 빌드 경고는 `menu-image-storage.ts` 동적 파일 추적 2건이다.

TEST DB 통합 검증은 완료되지 않았다. 기존 전체 QR HTTP 스크립트가 전역 TV 인증번호 발급 상태를 변경하지 않도록 하는 보호 assertion에서 중단되었으며 설정 복원과 격리 fixture 정리는 통과했다. 별도 승인 시나리오를 추가했지만 로컬 Next 테스트 런타임이 `string_decoder` 및 Node 내장 모듈 번들 오류로 `/api/db-test` 500을 반환해 승인 API 요청까지 도달하지 못했다. TEST DB 전용 연결에서 운영 DB 및 기존 TV 인증번호는 건드리지 않았다. 임시 테스트 서버/파일은 정리했으며 사전 실행 중이던 개발 서버 PID 12600은 유지했다. Chrome POS/HOS 화면 확인도 미실행이다. 상세 기록은 `checkpoints/20261206-qr-order-edit-5c-approval-api.md`.

다음: 전역 TV 인증번호에 영향을 주지 않는 테스트 런타임에서 edited-approval-only API 시나리오를 재실행하고 POS/HOS 화면 확인을 완료한다. 그 전까지 5-C는 PASS로 표시하지 않는다. 5-D/5-E는 시작하지 않았다.

### QR 승인 전 수정 5-D — 주문금액 및 행사 할인 재계산 검증 (2026-12-06)

사용자 직접 확인: 5-C 수정 승인 흐름은 전반적으로 정상 작동했다. 자동 검증: 기존 개발 서버가 `TDK_POS_TEST`에 연결된 것을 `/api/db-test`로 확인한 뒤, TV 인증번호를 건드리지 않는 `--edited-approval-only` 격리 시나리오에서 최종 수량·금액, 방문 인원 STAFF 출처, QR 원본 보존 및 HOS 최종 내역을 확인했다. 기존 5-C의 POS/HOS 실제 화면과 전체 동시성 검증은 여전히 별도 미검증이다.

서버 승인 경로는 현재 메뉴·옵션 가격으로 원본 주문과 수정 주문을 각각 재계산하고, 수정 수량 0인 행을 제외하며, 계산 실패와 오래된 가격을 승인 전에 차단한다. 행사 종류는 `N_PLUS_M`·`AMOUNT`·`PERCENT`·`FIXED_PRICE`이며 활성화·기간·메뉴 조건을 기존 `promotion-store`가 판정한다. 승인 트랜잭션에서 행사 이력을 기록하고 결제 집계에서 회차별 할인을 반영한다. QR 원본 금액은 매출에 다시 합산하지 않는다. 쿠폰과 행사 할인은 기존 결제 집계 정책대로 구분한다. ADM 행사 설정·DB 스키마·할인 적용 시점은 변경하지 않았다.

발견·수정: POS/HOS 수정 모드는 종전 `원래 품목금액 × 새 수량 / 원래 수량`으로 독립 추가 메뉴 금액까지 비례 확대했다. 두 화면이 공통 `qrApprovalEstimatedLineAmount`를 사용해 `저장된 단가 × 새 수량 + 독립 추가 금액`으로 표시하도록 고쳤다. 무료·유료 옵션을 포함한 저장 단가가 수량에 따라 변하고 독립 추가 금액은 고정된다. 수정 중 금액은 임시임을 표시하고, 원본 기준 옵션 금액과 행사 미리보기를 확정 금액처럼 보이지 않게 했다. 부모 찌개를 0개로 제거하면서 같은 주문의 찌개첨가를 남기는 수정은 연결 대상 정보가 없어 임의 재연결하지 않도록 승인 전에 422로 차단한다. 기존 조리 연결 정책 자체는 변경하지 않았다.

격리 TEST DB 통합 검증: 행사 없는 메뉴의 수량 수정은 30,000원·할인 0원, 인원만 수정한 추가 주문은 10,000원·할인 0원, 회차 합계는 40,000원으로 확인했다. 합성 2+1 행사 메뉴와 무료·유료 옵션을 적용한 QR 주문에서 수량 2→3, 다른 품목 1→0을 승인했으며 유료 옵션 300원 × 3, 무료 옵션 0원 × 3, 주문 총액과 할인·결제 금액이 일치했다. 추가 QR 주문 승인 후 같은 회차의 누적 행사 할인이 한 번씩 반영됐다. 전체 품목 0개는 422, 찌개 제거·첨가 잔존은 422, 등록 가격 변경은 409로 승인되지 않았다. 행사 계산 실패를 유도한 합성 규칙에서 수정 승인 503 후 QR 주문은 PENDING, 실제 주문·행사 이력 0건, 방문 인원은 UNSET으로 유지됐고 규칙 복구 후 정상 승인됐다. 일반 승인·행사 비활성/기간 외·수량 조건·결제 및 영수증 회귀도 기존 `promotion-orders.integration.mjs` 실행에서 통과했다. 모든 합성 테이블·주문·옵션·행사 데이터는 테스트 종료 시 정리됐다.

검증: `qr-order-approval-edit`·`promotion-engine`·`promotion-admin-model`·`qr-menu-cart` 단위 테스트 25건 통과, `promotion-orders.integration.mjs` 전체 종료 코드 0, `qr-auth-off-http.integration.mjs --edited-approval-only` 종료 코드 0, TypeScript·변경 파일 ESLint·변경 파일 `git diff --check` 통과. 이전에 실패했던 별도 테스트 서버 대신 현재 TEST DB에 연결된 기존 개발 서버에서 API 통합 검증을 완료했다. 기존 활성 개발 서버를 종료하지 않았고 TV 인증번호·운영 DB·NAS에는 접근하지 않았다. POS/HOS 실제 수정 화면 좌표, 실제 매장 메뉴의 복수 찌개·첨가 연결 조합, 모든 행사 종류의 수정 승인 조합, 결제 실물 장비 및 전체 동시 승인 부하는 이번 단계에서 직접 검증하지 않았다. 활성 개발 서버의 `.next` 파일을 건드리지 않도록 이번 단계의 프로덕션 빌드는 실행하지 않았다. 고객 QR·KDS 최종 반영은 5-E에서, 전체 동시성은 6-A에서 확인한다. 5-E는 시작하지 않았다.

### QR 승인 전 수정 5-D-1 — HOS 승인 후 행사 할인 표시 (2026-12-07)

사용자 직접 확인: TEST 환경 No.2에서 흑돼지김치찌개 2인분 20,000원과 도시락김 3개 3,000원, 상품합계 23,000원, 실제 행사 할인 1,000원, POS 최종 주문금액 22,000원인데 HOS 승인 완료 후 매장 주문내역은 23,000원으로 표시됐다. 이는 사용자 화면 확인 결과이며 이번 실행의 Chrome 자동 검증 결과로 계산하지 않는다.

원인: 승인 대기 `HosQrPendingOrders`가 아니라 `HosHome`의 매장 테이블 상세 화면이 `/api/hos/tables/[tableId]`를 조회한다. 해당 API는 실제 행사 할인액을 전달하지 않았고, `HosHome`은 `orders.totalAmount`만 합산해 파란 `주문금액`에 표시했다. 실제 행사 이력은 승인 시 기존 `promotion-store`에 기록되고 POS 결제 집계는 `readSessionPromotionSummary`의 회차별 할인을 사용한다.

수정: HOS 테이블 상세 GET에서 현재 열린 이용 회차와 활성 병합 회차 각각의 기존 `readSessionPromotionSummary` 결과 중 실제 할인액만 읽기 전용으로 합산해 `promotionDiscount`를 전달한다. HOS 화면은 할인액이 양수일 때만 표시 중인 유효 품목의 할인 전 상품합계, 붉은 `행사 할인 -금액`, 기존 파란 `주문금액`을 순서대로 표시한다. 주문금액은 상품합계에서 이 행사 할인액을 한 번만 차감한다. 할인액 0이면 기존 한 줄 구성과 기존 금액 계산을 유지한다. 메뉴명·옵션·수량·품목 금액의 기존 배치는 변경하지 않았다. 데이터는 기존 5초 상세 조회 주기에 따라 갱신된다.

격리 `TDK_POS_TEST` 통합 검증: 합성 QR 주문의 상품합계 23,000원·행사 할인 1,000원·POS 결제 집계 22,000원을 확인했다. 추가 주문 뒤 상품합계 26,000원·행사 할인 2,000원으로 갱신되고, 품목 1개 취소 뒤 상품합계 25,000원·행사 할인 1,000원·POS 최종 24,000원으로 다시 갱신됐다. 별도 테이블은 행사 할인 0원이었다. 기존 일반·수정 QR 승인 및 결제 회귀를 포함한 `promotion-orders.integration.mjs`가 종료 코드 0이고 합성 데이터 정리가 통과했다. TypeScript, 변경 파일 ESLint, `git diff --check` 통과. 실제 HOS 스마트폰 화면의 표시·스크롤·색상은 사용자가 직접 확인할 예정으로 미검증이다. 운영 DB·DB 스키마·ADM 행사 설정·승인 로직·TV 인증번호·NAS는 변경하지 않았고 개발 서버도 종료하지 않았다.

후속 단계 구분: 5-D-2는 고객 QR 메뉴·장바구니의 예상 행사 할인, 5-D-3은 POS/HOS 승인 전 예상 할인 재계산, 5-D-4는 기존 할인과 주문금액 전체 검증, 5-E는 고객 QR·KDS 최종 반영, 6-A는 동시성·예외, 6-B는 전체 통합 테스트다. 기존 5-D 요구사항 및 5-C의 전체 동시성·실화면 미검증 항목은 유지한다. 이번 실행에서 5-D-2는 시작하지 않았다.

### QR 행사 할인 5-D-2 진행 기록 (2026-12-07)

사용자 직접 확인: 5-D-1 HOS 실제 화면에서 상품합계 23,000원, 행사 할인 1,000원, 주문금액 22,000원이 정상 표시됐다. 기존 자동 테스트 기록은 위에 유지한다.

5-D-2 미완료. 현재 `/api/qr/table-orders`의 `previewPromotion`은 개발 환경·TEST DB·로컬 접속으로 제한되고 `resolveQrOrderRequest`의 테이블 세션이 필요하다. `QrCartPromotionPreview`는 개발용 문구만 표시하고 할인액을 주문금액에 반영하지 않는다. 기존 `previewOrderPromotions`는 활성·기간·단일 유효 규칙을 확인하고 승인된 동일 이용 회차 이력을 이용해 추가 할인액을 계산한다. 고객 메뉴 공개 행사 안내 및 입구 QR용 읽기 전용 계산 경로는 아직 연결되지 않았다.

다음 시작 위치: 고객에게 공개 가능한 행사 규칙과 문구를 메뉴 API에 최소 전달하고, 입구에서는 회차 없이, 테이블에서는 기존 인증된 세션에 한정해 서버 가격으로 예상 할인을 읽기 전용 계산한다. 장바구니에서는 응답 순서 및 회차 변경을 검증해 예상액을 표시하고, 오류 시 주문 가능 상태를 유지한다. 이후 요구된 격리 TEST DB·단위·정적 검사를 수행한다. 미완성 미리보기의 접근 제한은 유지한다. 기존 5-C 및 5-D의 미검증 항목과 5-D-3 이후 계획은 유지한다.

### 5-D-2-A 고객 QR 예상 행사 할인 서버 API (2026-12-07)

`POST /api/qr/promotion-preview`를 추가했다. `mode: entrance`는 회차 없이 계산하고 `mode: table`은 기존 QR 토큰을 검증한다. 주문 조회 권한이 확인된 현재 열린 회차만 기존 승인 주문과 합산한다. 서버 카탈로그·옵션 검증 및 기존 행사 계산을 재사용하며, 요청은 32KiB와 기존 장바구니 제한을 적용한다. 토큰 확인 시 활동 시각 기록을 생략하고 행사 조회는 읽기 전용 트랜잭션으로 수행한다. 기존 개발 전용 미리보기와 고객 UI는 유지했다.

응답은 `subtotal`, `discount`, `expectedTotal`, `rules`(행사 ID·ADM 이름·메뉴·종류·조건), `discounts`(행사 ID·이름·메뉴·단가·추가 할인·`menu_price` 범위)를 포함한다. 같은 메뉴와 단가의 여러 옵션 행에 대한 임의 배분은 하지 않는다. 메뉴 전체 목록의 행사명 조회 및 장바구니 UI 연결은 5-D-2-B/C에서 별도 처리한다. 총 할인은 기존 회차에 이미 적용된 할인 전체가 아닌 이번 장바구니의 추가 할인이다.

검증: 기존 행사·주문 단위 테스트 9건과 TypeScript·변경 파일 ESLint 통과. 격리 TEST DB 통합 실행에서 입구 3개 3,000원·추가 할인 1,000원·예상 2,000원, 행사명, 인증 없는 테이블 요청 401, 음수 수량 400, 테이블 조회 전후 QR 활동 시각 불변 및 기존 행사 회귀를 확인하고 fixture를 정리했다. 추가 주문 토큰의 회차별 API 결과, 만료 토큰, 1·2·6개 및 복수 옵션별 세부 API 조합, 전체 데이터 불변은 이번 신규 API로 직접 검증하지 못했다. 실제 운영 DB 및 서비스 접근과 고객 UI 변경은 없었다. 5-D-2-B 메뉴명 UI, 5-D-2-C 장바구니 표시, 5-D-2-D 입구·테이블·추가 주문 전체 검증, 5-D-3 POS/HOS 미리보기 및 5-D-4 전체 금액 검증은 후속 작업으로 남긴다.

### 5-D-2-B-1 ADM QR 홍보 문구 설정 (2026-12-07)

IN_PROGRESS — ADM 메뉴 관리는 `src/app/admin/menus/page.tsx`에서 공유 `src/app/pos/admin/menus/MenuManagementClient.tsx`를 사용하고, 등록·수정은 `/api/admin/menus` 및 `/api/admin/menus/[menuId]`를 사용한다. 기존 QR 설명 필드는 다른 용도다. `src/lib/qr-menu-title-label.ts`에 일곱 색상과 30자·제어문자·색상·자료형 검증을 추가하고 단위 테스트 1건, TypeScript, 해당 파일 ESLint를 통과했다. `db-migrations/20261207_qr_menu_title_label.sql`에 메뉴별 사용 여부·문구·색상 컬럼 초안을 작성했다. 마이그레이션은 적용하지 않았고 Drizzle 스키마·서버 저장·ADM 화면은 아직 연결하지 않았다.

남은 작업: 마이그레이션 재실행과 부분 적용 정책을 점검하고 TEST DB 대상을 검증한 뒤 적용; Drizzle 스키마와 ADM 메뉴 조회·POST/PATCH에 연결하되 기존 요청의 필드 누락은 값 보존; 공유 메뉴 관리 컴포넌트에서 ADM에만 사용 여부·입력·팔레트·미리보기를 표시; 격리 메뉴 생성·수정·비활성화·재조회 및 기존 요청 호환성 테스트; TypeScript·ESLint·diff 검사. 실제 QR 화면과 메뉴 조회 API 연동은 5-D-2-B-2에서 진행한다. 기존 5-C 및 5-D-2-A 미검증 항목은 그대로 유지한다.

### 5-D-2-B-1b QR 홍보 문구 DB 및 메뉴 API (2026-12-07)

PASS — 사용자가 사전에 TEST DB에 컬럼을 생성한 상태를 확인했다. `menus.qr_title_label_enabled` TINYINT NOT NULL DEFAULT 0, `qr_title_label` VARCHAR(30) NOT NULL DEFAULT 빈 문자열, `qr_title_label_color` VARCHAR(7) NOT NULL DEFAULT `#D32F2F`에 Drizzle을 맞췄다. SQL을 컬럼별 존재 확인 방식으로 변경하고 `TDK_POS_TEST`에서 두 번 실행해 오류 없이 기존 컬럼을 보존했다. 기존 컬럼의 자료형이 다른 환경에서는 배포 전 별도로 확인해야 한다.

기존 `POST /api/admin/menus`, `PATCH /api/admin/menus/{menuId}`, 신규 읽기 메서드 `GET /api/admin/menus/{menuId}`는 `qrTitleLabel: { enabled, text, color }`를 사용한다. POST 기본값은 false·빈 문자열·빨강이며 PATCH는 각 필드를 독립적으로 전달할 수 있고 생략된 값은 보존한다. JSON과 기존 multipart 수정 요청을 지원한다. 기존 메뉴 권한 검사를 재사용하고 화면에서 텍스트를 표시할 때 React 텍스트로 처리해야 한다. QR 공개 메뉴 API와 ADM 화면은 변경하지 않았다.

격리 TEST DB 메뉴의 등록·재조회, 사용 해제·재사용, 개별 문구·색상 변경, 전체 설정 생략, 공백 삭제, 길이·색상 거부, 비인증 거부 및 가격 유지를 실제 HTTP로 검증했다. 기존 행사 통합 회귀도 통과하고 합성 데이터는 정리했다. 관련 단위 테스트 2건, TypeScript, 변경 파일 ESLint, 추적 파일 `git diff --check` 통과. 서로 다른 두 메뉴의 설정 격리, multipart 저장, 실제 ADM 화면 및 초기 컬럼이 일부만 존재하는 DB에서의 마이그레이션은 직접 검증하지 않았다. 운영 DB·NAS는 변경하지 않았다. 5-D-2-B-1c ADM 화면, 5-D-2-B-2 고객 QR, 5-D-2-C 장바구니, 5-D-2-D 통합 검증은 후속 단계이며 기존 미검증 항목을 유지한다.

### 5-D-2-B-1c ADM QR 상단 홍보 문구 화면 (2026-12-07)

PASS — ADM 메뉴 등록·수정 대화상자의 가격 아래에 사용 여부, 한 줄 30자 입력·글자 수, 공통 7색 버튼, 실시간 미리보기를 추가했다. 기본값은 미사용·빨강이고 기존 메뉴 설정은 ADM 메뉴 조회 결과에서 복원한다. 사용 해제 시 입력·색상 버튼을 비활성화하되 값을 유지하며 미리보기의 문구만 숨긴다. 문구·색상·사용 여부·메뉴명·가격과 기존 이미지가 편집 상태에 즉시 반영된다. 다른 메뉴로 전환하면 메뉴 ID별로 편집 컴포넌트를 새로 생성한다. 별도 저장 버튼 없이 기존 등록 JSON 및 수정 multipart `qrTitleLabel` 필드를 사용한다. 수정 응답에 QR 표시 상태를 포함해 저장 직후 목록 상태를 유지하고, 빈 가격을 0원으로 저장하지 못하게 막았다. DB·행사·QR 공개 API는 변경하지 않았다.

검증: `tests/qr-title-label-adm.integration.mjs --browser`를 TEST DB·로컬 개발 서버에서 실행했다. 격리 신규 메뉴 기본값 2건, Chrome ADM 등록·수정 화면의 데스크톱/모바일 폭, 7색 선택, 문구 30자 제한, 공백 미리보기 숨김, 메뉴명·가격·문구·색상 즉시 미리보기, 사용 해제·재사용, 빈 가격 저장 실패 뒤 입력 유지, 실제 화면 저장·API 재조회, 취소 후 DB 불변, 서로 다른 두 메뉴 값 격리를 통과했다. ADM과 같은 multipart 수정 요청으로 홍보 설정만 저장, 이미지와 설정 동시 저장, 이미지 3종 유지, 가격 유지, 해제 후 문구·색상 보존·복원 및 GET 재조회를 통과했다. 테스트 메뉴·이미지·인증 fixture는 정리했다. 기존 `qr-menu-title-label` 단위 테스트 2건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과. Chrome 검증은 자동 DOM 확인이며 실제 관리자 육안 배치 확인은 남는다. ADM에 기존 이미지 선택 UI가 없어서 이미지 동시 변경은 동일 multipart 형식의 HTTP 요청으로 검증했다. 1b에서 남은 부분 적용 DB 마이그레이션 검증과 5-C·5-D-2-A 등 기존 미검증 항목은 그대로 유지한다.

### 5-D-2-B-2 고객 QR 메뉴 상단 홍보 문구 (2026-12-07)

PASS 구현 — 기존 `loadQrMenuCatalog`가 고객 QR에 표시 가능한 활성 메뉴를 한 번에 조회하므로 같은 메뉴 ID 결과에 공통 `parseQrMenuTitleLabel`과 7색 정의를 적용했다. 사용 중이며 검증된 비공백 문구에만 `{ text, color }` 표시용 필드를 반환하고, 내부 DB 컬럼명/사용 플래그/비활성·빈 문구 설정은 공개 응답에서 제외한다. 고객용 직원 인증 API 신규 호출은 없으며 식당 입구·테이블 최초·추가 주문이 공유하는 `QrMenuClient`의 메뉴명 바로 위에 작은 일반 텍스트로 표시한다. 기존 색상은 inline text color로만 적용되며 2줄 줄바꿈으로 긴 문구가 카드 폭 안에 머문다. 기존 이미지, 가격, 설명, 카드 액션과 카탈로그 갱신 주기(45초 및 창 focus)는 유지하므로 ADM 변경은 현재 화면에서 다음 기존 갱신/포커스 시 반영되고 새로 진입하면 즉시 재조회된다. 주문 라인 메뉴명과 행사 할인 API는 변경하지 않았다.

검증: 관련 `qr-menu-title-label` 단위 테스트 2건, TypeScript, 변경 QR 파일 ESLint 및 `git diff --check` 통과. 이 실행에서는 TEST DB 고객 카탈로그 API/Chrome에서 식당 입구 및 테이블 최초·추가 주문의 화면 표시, 설정 변경 새로고침, 장바구니 및 행사 회귀를 실제 검증하지 않았으므로 미검증으로 남긴다. DB·행사 할인 정책·인증 정책은 변경하지 않았으며 다음 5-D-2-C는 시작하지 않았다.

### 5-D-2-B-2-1 ADM 홍보 설정 간소화 및 QR 글씨 크기 (2026-12-07)

PASS — ADM 미리보기 이미지는 QR 미디어가 아니라 기존 ADM 메뉴 조회 결과의 `imageUrl`을 사용했다. `/tdkadm/menus`의 `src/app/admin/menus/page.tsx`는 활성 `menu_images.image_type='POS'` URL을 전달하고, 수정 창의 `previewUrl`은 `useState(menu.imageUrl)`로 초기화된다. 홍보 설정 편집기는 이 값을 `<img src={imageUrl}>`로 표시했으며, 이미지 파일은 기본 저장소 `public/uploads/menu/{menuId}/pos-{UUID}.webp`의 `/api/menu-images/{menuId}/...` 경로(또는 구성된 외부 공개 URL)이다. 고객 QR은 `loadQrMenuCatalog`에서 동일 메뉴 ID의 활성 `QR_THUMBNAIL` 이미지를 선택해 사용하며 생성 시 `qr-{UUID}.webp`인 별도 600px 파생본이다. 따라서 화면 간 이미지 차이는 POS와 QR 썸네일이 각각 별도 활성 레코드/파일이라는 구조로 설명된다. 메뉴 목록이 변경된 뒤 열린 수정창의 초기 state가 다시 동기화되지 않는 경우 오래된 `menu.imageUrl`이 보일 가능성도 코드상 존재한다. 이번에는 이미지 파일/저장 정책을 건드리지 않고 미리보기 전체를 삭제했다. 실제로 특정 메뉴의 이전 파일 또는 브라우저 캐시가 문제였는지는 특정 메뉴를 대조하지 않아 미확인이다. 실제 고객 QR에서 과거 이미지가 뜨는지 여부도 별도 미검증이다.

UI 수정 — 홍보 문구 설정에서 이미지·메뉴명·가격·문구 실시간 미리보기와 그 제목/배경/여백 코드를 제거했다. 입력·안내·글자 수와 설정 제목·사용 여부, 색상 제목만 유지하고 7색명을 시각 표시에서 제외한 채 28px 원색 원형 swatch 7개와 흰 체크를 표시한다. 버튼은 44px 터치 영역, flex-wrap으로 좁은 화면에서 줄바꿈하며 사용 해제 비활성 상태를 보존한다. 고객 QR 홍보 문구는 기존 11px semibold에서 10px medium, 14px line-height로 낮추고 메뉴명에 붙여 배치했다. 2줄 제한 및 미사용 시 요소 생략을 유지한다. DB·저장 API·데이터 구조 변경은 없다.

검증 — `tests/qr-title-label-adm.integration.mjs --browser`를 TEST 전용 메뉴로 실행해 ADM 화면에서 미리보기 제목/이미지/메뉴명/가격/문구 미리보기가 없는 것, 색상명 없이 버튼 7개, 각 색상의 선택 상태와 흰 체크 대상, 모바일 폭, 설정 저장·재조회·취소, 두 메뉴 격리 및 이미지 저장 경로 유지가 통과했다. 해당 통합 스크립트의 multipart 저장 검증도 통과했고 테스트 데이터는 정리했다. TypeScript, 변경 파일 ESLint, 단위 테스트 2건, `git diff --check`를 통과했다. 고객 QR 실기기/브라우저 글자 크기·간격 및 실제 메뉴에서 POS/QR 이미지 대조는 미검증이다. 특정 이전 파일/캐시가 문제였는지도 메뉴별 대조 없이는 확정할 수 없으며, 고객 QR에서 이전 이미지가 재현되는지는 별도 확인이 필요하다. DB와 저장 API는 변경하지 않았다. 5-D-2-C는 시작하지 않는다.

### 5-D-2-C 고객 QR 장바구니 행사 예상 할인 표시 (2026-12-07)

IN_PROGRESS — 기존 읽기 전용 `POST /api/qr/promotion-preview`를 장바구니 패널에 연결 중이다. 장바구니/옵션/수량이 바뀌면 250ms debounce 후 entrance 또는 table 모드로 요청하고, table 요청 키에는 테이블 ID 및 방문 회차 키를 포함한다. AbortController와 요청 키 검사로 늦은 응답은 현재 UI에 적용하지 않는다. 비어 있는 장바구니에는 요청하지 않으며 API 오류는 안내만 표시하고 장바구니·주문 버튼을 유지한다. 응답 subtotal/discount/expectedTotal로 합계 행을 표시하고 할인 0원이면 요약을 숨긴다. `discounts`는 menuId와 단가 기준으로 기존 장바구니 행에 연결하며 일치하는 품목이 한 개뿐일 때만 바로 아래에 행사명과 음수 할인액을 표시한다. 같은 메뉴/단가의 복수 옵션 행 등 귀속이 모호하면 할인액을 해당 품목에 중복 배정하지 않고 별도 미배정 행사 행으로 표시한다. 실제 API가 제공하지 않는 옵션별 품목 ID는 추정하지 않는다. 홍보 문구와 실제 행사명을 구분하며 주문 승인/할인 API는 변경하지 않았다.

검증 — 새 모델 단위 테스트 3건(명확한 연결, 동일 메뉴·단가 복수 행 미배정, 테이블/회차 요청 격리), TypeScript, 변경 파일 ESLint 통과. `tests/promotion-orders.integration.mjs`가 TEST 격리 fixture에서 입구 subtotal 3,000·할인 1,000·예상 2,000, 행사명, 테이블 API 2,000·할인 0, 비인증 401, 잘못된 수량 400 및 기존 행사 회귀 assertion을 통과하고 fixture를 정리했다. 다만 테스트 스크립트는 전체 fixture cleanup 후 KDS 서버 코드를 로드하다 Node 22의 `.ts` 확장자 오류로 종료 코드 1을 반환했다. `--browser` 실행은 같은 스크립트에서 cleanup 뒤 Chrome을 시작해 행사 대상 메뉴가 없어 timeout으로 종료되었으므로 UI 통합은 아직 검증되지 않았다. 이 두 사유를 해결하기 위한 독립 Chrome fixture를 준비하거나 해당 검증을 별도 단계에서 수행해야 한다. API, DB, 주문 승인 및 실제 할인 정책은 변경하지 않았다. 5-D-2-D는 시작하지 않는다.

검증 기록 정정 (2026-12-07): `--browser`의 QR UI 검증은 API fixture가 살아 있는 동안 실행되며, Chrome assertion timeout 뒤 `finally`에서 fixture가 정리됐다. 따라서 cleanup 이후 Chrome을 시작했다는 앞 문장은 부정확하다. 일반(비-browser) 실행은 API assertions와 fixture cleanup을 통과한 뒤 Node 22의 KDS `.ts` import 오류로 종료 코드 1을 반환했다. 최신 재검증은 모델 단위 테스트 3건, TypeScript, 변경 파일 ESLint, `git diff --check` 통과다. 브라우저 자동 UI 검증은 여전히 미통과/미검증 상태이며 재시도하지 않았다.

### 5-D-2-C-1 고객 QR 장바구니 상품 행 배치 간소화 (2026-12-07)

IN_PROGRESS — 사용자가 실제 화면에서 확인한 기준값을 기록한다: 계란말이 2개 8,000원, 흑돼지김치찌개 4인분 40,000원, 도시락김 3개 3,000원, 도시락김2+1 할인 -1,000원, 상품합계 51,000원, 총 할인 -1,000원, 예상 주문금액 50,000원. 이 금액 표시 확인은 사용자가 전달한 실제 화면 확인 결과이며 이번 코드 변경의 자동 검증 결과로 간주하지 않는다.

`QrMenuClient` 장바구니 품목을 고정된 4열 CSS Grid(상품명/옵션, 폭 104px 수량 조절, 우측 정렬 금액, 폭 36px 삭제 버튼)로 재배치했다. 메뉴명은 첫 열에서 필요한 경우 줄바꿈하고 옵션은 그 아래에 표시한다. 상품금액은 한 줄로 유지한다. 상품별 예상 할인 행도 같은 열 정의를 사용해 행사명은 첫 열, 할인액은 금액 열에 맞추고 수량·삭제 열은 비운다. 기존 수량/삭제 핸들러와 계산·주문 코드는 변경하지 않았다.

검증 결과는 아래에 기록한다. 수량 변경에 따른 예상 할인 갱신, 좁은 스마트폰 실화면 레이아웃 및 추가 주문 동작은 기존 미검증 항목으로 유지한다. 5-D-2-D는 시작하지 않는다.
검증 결과 — TypeScript, `src/app/qr/QrMenuClient.tsx` ESLint, 해당 파일 및 PLANS.md `git diff --check` 통과. 본 단계에서는 DB/API/주문 정책을 건드리지 않았고 별도 DB 검증은 실행하지 않았다. 이번 CSS Grid 변경의 실제 스마트폰·PC 렌더링, 수량 조작 및 삭제 동작은 브라우저에서 확인하지 못해 미검증으로 남긴다. 이전 5-D-2-C 브라우저 검증이 시간 초과된 이력이 있어 자동 Chrome을 반복 실행하지 않았다. 사용자가 제공한 금액 사례는 변경 전 화면에서의 기준 확인이며, 변경 후 정렬은 사용자 직접 확인이 필요하다.
### 5-D-2-C-3 고객 QR 장바구니 결제금액 요약 간소화 (2026-12-07)

IN_PROGRESS — 장바구니 하단의 상품합계·총 할인금액·예상 주문금액 세 줄과 승인 시 확정 안내를 제거하고 `결제금액` 한 줄로 변경했다. 현재 예상 할인 API 응답이 있으면 `subtotal`과 `expectedTotal`을 그대로 표시하며 두 값이 다를 때만 원래 금액에 취소선을 적용하고 최종 금액을 굵게 표시한다. 할인 없는 응답에서는 취소선 없이 최종 금액만 표시한다. API 응답 전·실패 시에는 현재 장바구니 금액만 표시하고 이전 예상 할인값을 결제금액으로 사용하지 않는다. 상품별 행사 할인 행, 상단 금액, 수량·삭제·방문인원 및 주문 동작은 유지했다. 행사 API와 계산 로직은 수정하지 않았다. 기존 브라우저 통합 assertion은 새 `data-qr-payment-summary` 식별자를 확인하도록 갱신했다.

검증 — TypeScript, `QrMenuClient.tsx` 및 관련 통합 테스트 ESLint, 변경 파일 `git diff --check` 통과. 브라우저에서 할인 있음/없음 전환과 실제 한 줄 배치는 확인하지 않아 미검증이다. 기존 Chrome QR UI 자동화가 timeout된 바 있어 이번에도 반복 실행하지 않았다. 5-D-2-D는 시작하지 않았다.
### 5-D-2-C-4 고객 QR 장바구니 상품 행 수직 정렬 및 보조 정보 간격 (2026-12-07)

IN_PROGRESS — 기존 4열 그리드를 유지하면서 각 상품 정보를 이름/보조정보 세로 그룹과 정상금액/할인금액 세로 그룹으로 묶었다. 단일 상품은 36px 수량 조절 및 삭제 아이콘을 포함한 행 높이 중앙에 메뉴명·금액을 정렬한다. 옵션과 행사명이 있으면 메뉴명 아래 2px 간격, 작은 보조 텍스트로 쌓고, 정상금액과 할인액도 같은 줄 간격으로 맞춘다. 수량 그룹은 전체 상품·옵션·행사 표시 높이의 세로 중앙에 정렬한다. 행사 할인은 더 이상 별도 높이의 행으로 만들지 않고 같은 상품 그리드 내부에서 행사명/할인액을 배치한다. 수량 버튼 크기, 삭제 동작, 옵션/할인 데이터, C-3 하단 결제금액 표시는 변경하지 않았다.

검증 — TypeScript, `QrMenuClient.tsx`와 관련 통합 테스트 ESLint, 변경 파일 `git diff --check` 통과. 사용자 화면에서 계란말이/흑돼지김치찌개/도시락김 금액과 행사 할인 합계가 보였다는 이전 확인 기록은 유지했다. 이번 수직 정렬 변경의 실제 모바일/PC 렌더링, 수량 변경과 할인 갱신은 브라우저에서 확인하지 않아 미검증이다. 이전 QR UI Chrome 자동화 timeout 이후 반복 실행하지 않았다. 5-D-2-D는 시작하지 않았다.
### 5-D-2-C-5 고객 QR 최초 주문 인원 확인 팝업 (2026-12-07)

IN_PROGRESS — 테이블 QR 장바구니 하단의 인원 영역을 제거하고 결제금액/주문 전송 UI만 유지했다. 주문 전송을 누르면 기존 `/api/qr/order-auth` 상태 응답의 `visitorInputAllowed`와 `visitKey`를 다시 확인한다. 입력이 필요한 회차에서만 중앙 인원 모달을 열고, 주문량 기준 성인 기본값·아동 0명·기존 ADM 연령 안내·기존 +/- 조작 및 합계 1명 이상 검증을 사용한다. 확인은 별도 주문 버튼 클릭 없이 기존 주문 전송 흐름을 이어가며 QR 인증이 필요한 경우 선택 인원을 메모리 ref에 회차 키와 함께 보존해 인증 후 기존 table-orders 요청에 포함한다. 전송 직전 상태도 재조회해 같은 회차에서 아직 입력이 필요한 경우에만 인원을 포함하고, 직원/QR이 확정했으면 고객 값은 보내지 않는다. 회차가 바뀌어 새 입력이 필요하면 이전 인원 값을 지우고 모달을 다시 열며, 확인 연타는 동기 ref로 중복 진입을 막는다. 취소 시 주문 및 인증 요청 없이 장바구니와 수정 인원을 보존한다. 추가 주문/직원 확정/입구 QR/대기 메뉴보기는 기존 서버 상태 구분을 사용하므로 인원 팝업을 열지 않는다. DB·서버 API·인원 저장/승인 정책은 변경하지 않았다.

검증 — TypeScript, 변경 QR 화면 및 브라우저 테스트 ESLint, `git diff --check`, 기존 `qr-visitor-storage` 단위 테스트 2건 통과. `tests/qr-ordering-browser.integration.mjs`의 QR_VISITOR_UI_TEST 시나리오를 팝업 기본값·제목·증감·취소/재개·취소 시 주문/인증 미전송·확인 후 주문 1회 및 선택 인원 전달 검증으로 갱신했으나 실행하지 않았다. 실제 첫 주문 및 추가 주문, 직원 확정/회차 변경 경합, 취소·실패 보존, 모바일 팝업 화면은 미검증이다. 기존 Chrome QR 자동화 timeout 이력이 있어 반복 실행하지 않았고, TEST DB 주문 검증도 이번에는 수행하지 않았다. 5-D-2-D는 시작하지 않았다.
### 5-D-2-C-6 고객 QR 장바구니 하단 중복 구분선 제거 (2026-12-07)

PASS — 상품 목록과 결제 영역 사이 외곽 `border-t`는 유지했다. 결제금액 행의 내부 `border-t`, `mt-2`, `pt-2`만 제거해 중복선과 내부 추가 간격을 없앴다. 결제금액 폰트·색상·취소선, 좌우 정렬/여백, 주문 버튼 및 인원 팝업은 변경하지 않았다. DB/API/할인/주문 로직 변경 없음.

검증 — TypeScript, 변경 파일 ESLint, `git diff --check` 통과. 실제 기기 렌더링은 별도로 확인하지 않았다. 5-D-2-D는 시작하지 않았다.
### 5-D-2-D 고객 QR 통합 검증 (2026-12-08)

IN_PROGRESS — 기존 기록에서 사용자가 실제 화면에서 확인한 51,000원 상품합계·1,000원 할인·50,000원 금액 사례를 유지한다. 코드 점검 중 5-D-2-C-3 하단 요약 간소화 이후 귀속이 모호한 할인(`unassigned`)의 별도 행이 사라진 실제 오류를 발견하여 상품 목록 끝에 행사명과 할인액을 복원했다. 할인 계산/차감 및 서버 API는 변경하지 않았다. 브라우저에서 수정 결과는 검증하지 않았다.

이번 실행: 홍보 설정·할인 매핑·인원 검증 단위 테스트 7건, TypeScript, 관련 QR 파일 ESLint, `git diff --check` 통과. 기존 `promotion-orders.integration.mjs`를 Node 22의 기존 TS loader로 실행했으며 API가 보고하는 DB 이름과 스크립트 DB_NAME은 TDK_POS_TEST로 확인됐다. 최초 sandbox 실행은 DB 연결 EACCES로 중단했고 승인 후 재실행하여 격리 메뉴 홍보 설정 생성/조회/수정/검증 API assertions를 통과했다. 이후 테스트는 `Temporary opening fund changed outside the test fixture; preserve it for review` 정리 보호 assertion에서 종료 코드 1로 중단됐다. cleanup 트랜잭션은 롤백되었으며 테스트 fixture가 남았을 가능성이 있다. 실패 지점에서 원래 테스트 오류가 cleanup 오류로 가려져 원인은 아직 확인하지 못했다. 보호 조건을 우회하거나 기존 데이터를 삭제하지 않았다. 이 실행은 전체 통합 테스트 통과가 아니며 기존 Node .ts import 오류 해결도 확인하지 못했다.

미검증: 고객 카탈로그/입구 및 테이블 화면의 홍보 설정 갱신, 옵션·첨가 메뉴와 수량별 행사, 결제금액/취소선 및 미배정 할인 실제 화면, 최초·추가 주문과 인원 팝업, STAFF/QR/NULL 및 회차 변경 경합, 토큰 만료·무효, 추가 주문 합산 및 예상 할인 조회 전후 전체 데이터 불변. Chrome은 실행하지 않았다. 다음 시작 위치: TEST DB에서 이번 실행의 ZZP3 합성 fixture와 시재 행을 읽기 전용으로 식별하고 보호 assertion 원인을 확인한 뒤 해당 fixture만 안전하게 정리한다. 그 후 격리된 API/브라우저 시나리오로 미검증 항목을 이어간다. 부분 컬럼 DB 마이그레이션 등 기존 미검증 사항은 유지하며 5-D-3은 시작하지 않았다.
### 5-D-2-D-1 TEST DB 합성 데이터 확인 (2026-12-08)

IN_PROGRESS — 실제 연결의 `SELECT DATABASE()`가 `TDK_POS_TEST`임을 확인하고 SELECT만 수행했다. 실패 실행과 일치하는 합성 식별자 `ZZP326dfdb4d62`는 직원 544, 메뉴 1315·1316·1317, 행사 201·202, 테이블 3965·3966, 이용 회차 4605·4606, 직원 세션 1674~1677, 등록 토큰 1267~1270, 임시 시재 50과 연결된다. 해당 두 테이블의 실제 주문·QR 주문·QR 세션·행사 이벤트는 각각 0건이다. 메뉴 홍보 API 검증용 메뉴는 독립 finally에서 삭제된 것으로 보이나 해당 ID는 기록되지 않아 별도 잔존 여부를 확인하지 못했다. 상품/행사 버전 및 기타 참조 전체는 아직 조사하지 못했다.

원인 — `tests/promotion-orders.integration.mjs`의 임시 시재 INSERT가 business_date와 생성/수정 직원 ID 세 자리에 `[staffId, staffId, staffId]`를 전달했다. 직원 544가 날짜 자리에 전달되어 시재 50의 business_date가 `0000-00-00`으로 저장됐고 금액과 권종은 모두 0이었다. cleanup은 저장된 날짜가 테스트 시작 시 기록한 영업일과 일치해야 한다는 조건으로 삭제하므로 affectedRows 0으로 보호 assertion이 발생했다. 보호 정책은 그대로 작동했고 cleanup 내부에서 앞서 수행한 DELETE 전체가 트랜잭션 롤백됐다. 원래 테스트의 선행 오류는 cleanup 예외에 가려져 아직 알 수 없다. 코드에서 INSERT 인자만 `[openingBusinessDate, staffId, staffId]`로 수정했다. DB 구조·제품 정책·정리 보호 조건은 변경하지 않았다.

정리 — 시재 50은 날짜 보호 조건에 맞지 않아 보존했다. 이와 관련된 직원 및 합성 데이터의 참조 전체와 이번 실행 소유 여부를 충분히 재검증한 후 정확한 ID 단위 정리를 해야 하므로 이번 실행에서 삭제한 데이터는 0건이다. 기존 데이터와 시재도 수정하지 않았다. 기존 데이터 전체의 전후 무결성은 별도 비교하지 못했다. TypeScript, 변경 테스트 ESLint, `git diff --check` 통과. 새 합성 데이터 생성이나 전체 통합 테스트 재실행은 하지 않아 수정된 INSERT 및 정리의 실제 실행 결과는 미검증이다.

다음 시작 위치: 시재 50을 보호 조건에 따라 계속 보존하고, ID별 참조·외래키 및 이번 실행 소유 관계를 추가 확인해 분리 가능한 합성 데이터만 트랜잭션으로 정리한다. 불명확한 데이터는 유지한다. 정리 완료 전 5-D-2-D-2는 시작하지 않는다. 후속 순서: 5-D-2-D-2 예상 행사 할인 API, 5-D-2-D-3 최초·추가 주문 및 인원 팝업, 5-D-2-D-4 고객 QR 최종 회귀, 5-D-3 POS·HOS 승인 전 예상 할인 재계산. 기존 미검증 항목을 유지한다.
### 5-D-2-D-1a 비정상 시재 및 잔존 합성 데이터 정리 (2026-12-08)

IN_PROGRESS — `SELECT DATABASE()`는 TDK_POS_TEST였다. 정리 직전 기록된 식별자 ZZP326dfdb4d62와 정확한 ID, 직원 544·시재 50, 메뉴 1315~1317, 행사 201·202, 테이블 3965·3966, 회차 4605·4606, 직원 세션 1674~1677, 등록 토큰 1267~1270 총 19건을 재확인했다. 행사 버전 2건도 확인했다. 시재 50은 생성·수정 직원 544이고 영업일 0000-00-00, 금액과 권종 0이다. DB가 선언한 시재 참조 외래키는 없고 대상 테이블의 주문·QR 주문·QR 세션·행사 이벤트는 앞선 조회에서 0건이었다. 모든 비외래키 참조의 부재는 증명하지 못했다.

대상 확인과 외래키 참조 재검사 후 단일 트랜잭션에서 정확한 ID 및 테스트 전용 이름을 조건으로 메뉴 3, 행사 2, 행사 버전 2, 테이블 2, 회차 2, 직원 세션 4, 등록 토큰 4를 삭제하고 각 삭제 건수와 대상 외 데이터 해시를 검증한 뒤 commit했다. 정리 후 해당 ID 잔존은 각각 0건이다. 원래 19건 중 17건을 정리하고, 추가 참조 행사 버전 2건도 정리했다. 직원 544와 시재 50은 유지한다. 대상 외 staff 3, cash_opening_funds 45, menus 41, promotions 1, promotion_versions 2, dining_tables 13, table_sessions 454, staff_sessions 356, program_trust_tokens 13, orders 577, order_items 1251, qr_orders 34, payments 436, checkouts 283, promotion_events 5 행은 정리 전후 전체 행 내용 SHA-256 비교가 일치했다. 비교하지 않은 테이블 및 외래키로 선언되지 않은 참조는 미검증이다.

시재 복구 검토 — 시재 50 생성 시각은 DB 2026-12-08 06:01:52이며 테스트는 생성 직전에 같은 DB `CURRENT_DATE()`를 조회한다. 따라서 의도한 영업일은 2026-12-08로 추정되지만 당시 SELECT 결과 자체의 로그가 없어 정확한 값으로 확정하지 않았다. 영업일 직접 수정 및 시재 삭제는 실행하지 않았다. 사용자 별도 승인 및 정확한 날짜 확인 없이 보호 조건을 통과시키기 위한 수정을 해서는 안 된다. 기존 시재 보호 정책은 유지했다. 읽기 전용 조사와 ID 고정 정리 절차는 `scripts/audit-zzp3-cleanup.mjs`, `scripts/cleanup-zzp326dfdb4d62.mjs`에 기록했으며 후자는 이미 실행된 일회용 절차로 재실행하지 않는다. 5-D-2-D-2는 시작하지 않는다.
### 시재-1-A 영업일별 마감 시재 이월 (2026-12-08)

IN_PROGRESS — 원인: POS opening-fund GET은 직전 달력 날짜의 cash_opening_funds 시작 시재를 `yesterday`로 반환하고, 화면은 그 값을 수동 적용한다. 마감 API는 daily_closing_snapshots에 직원 확인 actualCash와 actualCashFund를 저장하지만 이월 조회에서 사용하지 않았다. daily-closing은 CASH 결제 및 취소/환불 시각과 기존 현금 선불 ledger, 기타 결제 거스름돈을 합산한다. 기존 확정 실제 시재가 예상 시재와 다를 수 있어 예상액을 확정액으로 대체하지 않는다.

부분 수정: 직전 날짜 시작 시재 대신 오늘 이전의 최신 마감 스냅샷 최신 revision에서 검증된 actualCashFund와 actualCash 합계가 일치할 때만 전일 카드에 제공한다. 마감 이후 더 최근 시작 시재가 존재하면 미마감 가능성이 있어 과거 스냅샷을 제공하지 않는다. 휴무일은 날짜를 건너뛴다. 기존 적용 버튼은 유지하며 자동 생성/자동 확정은 아직 구현하지 않았다. 전일 결산 미완료 정책 및 마감 이후 발생한 현금 거래 처리 정책은 확인이 필요하다. GET은 쓰지 않으며 기존 시작 시재 및 보호 정책을 변경하지 않았다.

실제 TDK_POS_TEST SELECT DATABASE 확인 후 읽기 전용 조사: 2026-10-07~12-07 시작 시재 45건 중 다수 50,000원, 일일 마감 스냅샷 최신 revision은 2026-10-19 시작 60,000·예상/실제 82,000과 2026-11-13 시작/예상/실제 65,000 두 날짜였다. 다른 날짜 실제 마감액이 없어 전체 오류 범위·현 시재 영향과 복구액은 확정할 수 없다. 과거 데이터 및 시재 50/직원 544는 변경하지 않았다. 과거 복구는 별도 대조와 승인 필요.

검증: business-cash 및 daily-closing-idempotency 단위 테스트 4건, TypeScript, 변경 API ESLint, git diff --check 통과. 격리 TEST DB 3일 연속 실제 이월, 현금·카드·환불 및 휴무/동시성 통합, UI와 자동 이월, 미마감 처리, 과거 거래 대조는 미검증이다. 신규 TEST 데이터는 생성하지 않았다. 다음: 전일 미마감/마감 후 거래 정책을 확인하고 mutex·중복 보호를 갖춘 자동 이월과 격리 통합 테스트를 구현한다. 시재-1-A 완료가 아니며 5-D-2-D-1a 잔여 및 5-D-2-D-2/5-D-3은 유지한다.
### 시재-1-B 정상 마감 시재 자동 이월 (2026-12-08)

IN_PROGRESS — POS 초기 로그인 상태 확인에서 별도 POST initialize를 호출하고 서버는 기존 권한 검사 후 business mutex 트랜잭션에서 당일 행 및 설정을 확인한다. 이미 등록된 당일 0원 포함 시재는 변경하지 않는다. 최신 과거 마감의 실제 현금 및 권종을 검증하고, 더 최근 시작 시재, 마감 후 현금 결제/취소·현금 선불 ledger·기타 결제 거스름돈 또는 당일 이전에 시작한 테이블 회차가 있으면 자동 이월하지 않는다. 이 검사는 마감 시각과 같은 초의 거래 및 상태가 불명확한 거래도 보수적으로 차단한다. 조건 통과 시 기존 cash_opening_funds에 총액·권종을 저장하고 감사 기록을 남긴다. 고유 영업일 제약과 mutex가 중복 이월을 막도록 구성했다. GET 조회만으로는 저장하지 않는다. 테스트 환경에 영향을 주지 않도록 이번 단계에서 DB 데이터 쓰기나 서버 재시작은 하지 않았다.

검증 — TypeScript, opening-fund API ESLint, 기존 business-cash/daily-closing-idempotency 단위 테스트 4건, git diff --check 통과. PosShell ESLint는 기존 다른 코드의 react-hooks/preserve-manual-memoization 등 11건 오류와 경고 1건으로 실패했다. 이월 조건·실제 저장에 대한 새 단위 및 격리 TEST DB 통합 테스트는 미실행이다. 3일 50,000→70,000→170,000, 권종/0원, 휴무·미마감, 마감 후 거래, 동시 요청, POS 실제 화면과 기존 수동 입력은 미검증이다. 실제 저장 및 거래 경합을 검증하기 전 완료 처리하지 않는다. 시재 50/직원 544와 기존 시재 데이터는 변경하지 않았다. 5-D-2-D-1a 미완료 및 기존 미검증을 유지하고 시재-1-C와 5-D-2-D-2는 시작하지 않았다.
### KDS 긴급수정-1-A 테이블 일괄 상태 취소 (2026-12-08)

IN_PROGRESS — `KitchenClient.tsx`의 실제 테이블 번호 `dispatchTableButtonClick`은 표시 행을 START_VISIBLE, 단일 품목 완료, 첨가 카운트다운, 찌개 그룹 완료의 여러 독립 요청으로 분기한다. START_VISIBLE 응답의 배치 ID/품목 ID를 `startVisibleTableTasks`가 저장하지 않으며, 재클릭은 동일 작업 복원이 아닌 각 행의 현재 상태에 따라 새 동작으로 처리된다. 완료 대기 품목은 `getKdsTableAdvanceAction`에서 제외된다. 별도의 `handleTableButton`과 서버 UNDO/CANCEL 경로는 있지만 실제 테이블 번호 dispatcher가 이를 일괄 취소로 결합하지 않는다. Git의 해당 파일 최신 이력 255402c(2026-12-05)는 확인했으나 누락을 도입한 정확한 변경 지점은 확정하지 못했다.

기존 loader를 사용한 kds-table-advance, kds-table-double-click, kds-table-completion-cancel 테스트 22건과 TypeScript 통과. loader 없이 실행한 첫 시도는 @/ 별칭 해석 실패로 종료 코드 1이었다. 이 테스트는 현재 실제 테이블 번호 dispatcher의 혼합 상태 일괄 재클릭을 검증하지 않는다. 실제 화면·격리 DB는 실행하지 않았다. 제품 코드 수정은 아직 없다. START_VISIBLE의 배치 ID뿐 아니라 각 개별/첨가/찌개 완료 요청의 실제 성공 결과, 요청 중 재클릭, 회차 및 다른 기기의 변경 검증을 함께 보존하고 기존 서버 UNDO/CANCEL을 연결해야 한다. 일부 시작 작업만 되돌리는 불완전한 수정은 혼합 품목을 잘못 복원할 수 있어 적용하지 않았다. 다음 시작 위치는 `dispatchTableButtonClick` 및 각 요청 함수의 성공 결과 추적과 3초 내 취소 조합 테스트다. 시재-1-B-1 및 5-D-2-D-2는 보류한다.
### KDS 긴급수정-1-B 일괄 취소 추적 (2026-12-08)

IN_PROGRESS — `src/lib/kds-table-undo-coordinator.ts`에 테이블/회차 키별 최초 시각, 진행 중 요청, 취소 중복 방지, 성공 요청의 취소 함수 및 3초 만료를 추적하는 기초 코드를 추가했다. 취소는 요청 결과를 기다려 성공한 작업만 취소하고, 취소 실패를 오류로 반환한다. 신규 테스트 2건에서 지연 응답·실패한 요청 제외·중복 취소·3초 경계·취소 실패를 확인했다. 기존 KDS 관련 테스트 22건과 함께 총 24건(loader 사용), TypeScript, 신규 파일 ESLint 및 git diff --check 통과.

중요한 미완료: 이 추적기는 아직 `KitchenClient`의 테이블 번호 dispatcher나 서버 API에 연결되지 않았다. 따라서 실제 오류는 복구되지 않았고 이 테스트를 화면·서버 복원 검증으로 취급하지 않는다. 기존 `changeStatus`, `advanceCookingTableTasks`, `startVisibleTableTasks`, `beginAddonCountdown`의 비동기 성공 및 취소 메타데이터를 추적기에 안전하게 연결하고, 요청 실패·polling·새 회차 및 추가 주문 격리와 화면에서 테이블이 사라지는 문제를 검증해야 한다. 단순히 시작 요청만 연결하면 혼합 품목이 부분 복원되므로 적용하지 않았다. 실제 화면·TEST DB 검증은 미실행이며 KDS 긴급수정-1-C는 시작하지 않았다. 시재-1-B-1 및 5-D-2-D-2는 보류한다.
### KDS 긴급수정-1-B-1 실제 테이블 번호 버튼 3초 일괄 취소 (2026-12-08)

PASS (제품 연결 및 회귀 검증) — 주방·매장 탭의 테이블 번호 버튼을 `dispatchTableButtonClick`의 기존 대상 선정과 `KdsTableUndoCoordinator`에 연결했다. 물리 테이블 및 이용 회차에 첫 클릭 기준 3초를 적용한다. 재클릭을 현재 행 상태보다 먼저 처리하며 응답을 받은 요청부터 취소한다. 지연된 성공 응답은 도착 즉시 취소하고 실패한 시작 요청은 제외한다. 중복 클릭은 기존 취소 중에 새 작업으로 실행하지 않는다. 폴링이 행을 숨긴 경우 남은 시간 동안 같은 번호 버튼을 표시한다. 다른 회차로 바뀌면 이전 작업을 새 회차에 적용하지 않는다.

대기 품목은 START_VISIBLE 응답의 배치 ID와 실제 시작 ID로 UNDO를 호출한다. 단일 조리 품목은 서버 완료 요청 시각과 회차로 CANCEL_COMPLETION, 찌개 묶음은 서버 요청 ID와 시각으로 CANCEL을 호출한다. 별도 첨가 메뉴는 해당 작업이 시작한 로컬 카운트다운을 취소해 완료 요청이 전송되지 않게 한다. 서버는 START_VISIBLE 이전 상태와 타이머, 단일 찌개 완료로 함께 바뀐 첨가 메뉴의 이전 상태를 복원한다. 묶음 취소 전에는 회차, 요청의 대상 집합, 서버 상태 버전을 확인한다. 개별 조작으로 변경되거나 서버 취소 시한이 지난 작업은 기존 보호 조건에 따라 거절되며, 일부 취소 실패 시 오류 표시와 서버 갱신을 실행한다.

프로젝트 loader로 관련 테스트 98건 통과. 기존 대상 테스트 22건과 추적기 2건, 실제 JSX 클릭 경로 5건, 서버 모의 트랜잭션 복원·보호 검증 3건, 조리 모델·첨가·시작 응답 등 추가 회귀를 포함한다. 주방·매장 혼합 요청, 자동 갱신 뒤 재클릭, 지연 응답, 만료, 중복, 부분 실패, 새 회차를 확인했다. TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 주방·매장 브라우저 조작과 TDK_POS_TEST 복원 및 기기 간 동시성은 미실행이며 긴급수정-1-C 검증 항목으로 남긴다. 시재-1-B-1과 5-D-2-D-2 보류를 유지한다.
### KDS 긴급수정-1-B-2 메뉴명 버튼 3초 취소 (2026-12-08)

PASS (제품 연결 및 회귀 검증) - `KitchenClient`의 메뉴명 버튼이 조리 중인 찌개를 곧바로 끓이기 시간창으로 보내던 분기를 제거했다. 단일 찌개는 개별 메뉴 의도 판단을, 묶인 찌개는 배치 의도 판단을 사용한다. 각각 동일 메뉴 버튼에서 시작한 작업의 취소를 먼저 판정한다. 시작 클릭 시각과 서버 응답의 작업 버전을 연결해 폴링 또는 응답 지연으로 찌개 메뉴의 3초 한도가 늘어나지 않는다. 서버가 설정한 시간이 더 짧으면 그 제한도 적용한다. 응답 전에 누른 취소는 대기시켜 개별 MENU 또는 서버 배치 ID와 실제 구성 ID를 포함한 UNDO를 한 번만 보낸다. 시한 후에는 기존 자격에 따라 끓이기 시간창을 열고 기존 SET_BOIL_TIME 요청을 실행한다.

서버는 기존 회차·상태·시각 검증을 사용한다. 개별 찌개에서 서버가 승인한 지연 취소의 운송 유예를 같은 시작 시각을 가진 연결 첨가 메뉴에도 적용한다. 이후 끓이기 시간이 수정되었거나 새 완료 요청이 생긴 경우에는 시작 취소로 덮어쓰지 않는다. 기존 테이블 번호 일괄 취소와 상태 버튼의 전환 정책을 유지한다. 매장 탭에서 일반 찌개 편집은 이전과 같이 비활성화되며, 허용된 단순조리 완료 취소를 실제 클릭 핸들러 테스트로 확인했다.

프로젝트 loader로 관련 109건 통과. 이전 98건에 더해 주방의 단일·묶음 찌개 메뉴 클릭, 폴링 후 취소, 응답 지연 및 연타, 만료 후 시간창 및 시간 저장, 매장 단순조리 메뉴 취소, 개별 상태 버튼 클릭, 연결 첨가 메뉴의 지연 취소 복원을 검증했다. TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 KDS 브라우저 및 TDK_POS_TEST의 품목·타이머 복원, 기기 간 동시성은 미실행이며 긴급수정-1-C에 남긴다. 기존 시재 및 행사 할인 단계 보류를 유지한다.
### KDS 긴급수정-1-B-3 오른쪽 상태 버튼 조리 시작 3초 취소 (2026-12-08)

제품 코드 수정 및 자동 회귀 검증을 마쳤다. 실제 KDS 화면과 TDK_POS_TEST 복원 확인은 긴급수정-1-C에 남긴다. 수정 전 JSX 클릭 회귀 테스트에서 단일 찌개는 `REQUEST_COMPLETION`, 묶음 찌개는 `REQUEST`를 보내는 오류를 재현했다. 시작 응답을 기다리는 동안에도 상태 버튼 재클릭이 시작 취소로 기록되지 않았다.

`KitchenClient`의 오른쪽 상태 버튼과 `handleIndividualTaskButton`·`handleTableButton`에서 같은 버튼의 시작 취소를 완료 요청보다 먼저 판정한다. 단일 찌개는 서버 상태 버전을 포함한 기존 품목 `STATUS` 요청으로 시작을 취소한다. 묶음은 기존 `UNDO` 요청에 서버가 반환한 배치 ID와 실제 변경 품목 ID를 보낸다. 시작 응답 전에 들어온 취소는 성공 응답을 받은 뒤 한 번만 실행한다. 최초 클릭의 단조 시각과 서버 상태 버전을 연결해 응답 지연과 폴링을 거쳐도 취소 시간을 연장하지 않는다. 묶음 표시가 줄어도 서버가 반환한 전체 배치를 사용한다. 3초 경과 뒤에는 기존 완료 요청과 완료 취소를 처리한다.

`kds-model`은 메뉴명 버튼에서 쓰던 찌개 시작 취소 시간 판정을 재사용한다. `kds-server`의 기존 취소 트랜잭션으로 연결 첨가 메뉴와 조리 시각을 복원한다. 해당 작업 뒤에 끓이기 시간이 변경됐거나 묶음에 완료 요청이 생겼으면 기존 상태 보호에 따라 시작 취소로 덮어쓰지 않는다. 이용 회차, 품목 버전, 실제 배치 구성 및 서버 취소 허용 시간 검증을 유지한다.

프로젝트 loader로 기존 109건과 신규 8건, 총 117건 통과. 신규 테스트는 JSX 상태 버튼을 직접 실행한 단일·묶음 시작 취소, 폴링 및 표시 목록 변경, 지연 응답과 중복 입력, 3초 이후 완료·완료 취소, 모의 DB 연결에서 실제 서버 함수의 단일 찌개 및 첨가 메뉴 조리 시각 복원을 확인했다. 기존 메뉴명 버튼 시작 취소와 시간 설정, 주방·매장 테이블 번호 버튼 일괄 취소 회귀도 통과했다. TypeScript, 변경 파일 ESLint 및 git diff --check 통과.

기존 TEST 통합 스크립트의 관련 모드는 공용 묶음 설정을 변경한다. 수정 코드가 반영된 격리 KDS 브라우저와 전용 합성 주문을 확인하지 못해 그 모드를 실행하지 않았다. 실제 화면의 단일·묶음과 첨가 메뉴 복원, 조리 타이머 및 폴링 이후 DB 복원, 기기 간 동시 조작은 긴급수정-1-C에서 확인한다. 시재 및 행사 할인 단계의 보류를 유지한다.

### KDS 설정-1-A 외부 끓임 기본 선택 (2026-12-08)

PASS — 제품 코드, 자동 테스트 및 격리 TEST DB 검증.

1. KDS 설정 최상단에 외부 끓임 시간 카드를 추가했다. 기존 KDS 목록 조회의 `cookingSettings`로 ADM 선택지와 순서를 표시한다. 저장 중에는 버튼 입력을 잠그고 확정 응답을 받은 뒤 선택 표시를 갱신한다. 실패 시 기존 선택과 오류 안내를 표시한다. 동일 값 재클릭을 무시하고 저장 전이나 도중에 시작한 조회가 저장 응답을 덮어쓰지 않도록 한다. 기존 2.5초 자동 갱신과 수동 갱신으로 최신값을 읽는다.
2. `PATCH /api/kitchen/cooking-settings`에 기존 KDS 직원 인증을 적용했다. 트랜잭션에서 ADM의 최신 선택지를 확인한 뒤 공용 `system_settings.kds_boil_time_default` 한 행만 저장한다. `kds_boil_time_1`~`kds_boil_time_3` 및 ADM의 OWNER 권한 정책을 유지한다. 신규 단일·묶음 찌개 완료 요청에는 기존 경로로 새 기본값을 읽고, 이미 열린 시간 선택이나 저장된 타이머에는 각 작업의 시간값을 사용한다.
3. KDS 회귀 117건, 설정 신규 5건, 주문 알림음 3건으로 총 125건 통과. TypeScript, 변경 파일 ESLint, `git diff --check` 통과. 신규 API 목록 등록·KDS 호스트 정책·인증·입력 제한을 확인했다. 전체 API 목록 검사의 2건은 기존 ADM 메뉴 상세 `GET`과 QR 예상 할인 `POST` 목록 누락에서 발생했다.
4. 실제 연결을 `TDK_POS_TEST`로 확인하고 `tests/kds-cooking-settings-db.integration.mjs`를 실행했다. 격리 트랜잭션에서 실제 SQL로 기본값 5→7분 변경, ADM 재조회, ADM의 선택지 변경 및 기존 선택값 거절, 조리완료 API의 신규 기본값·명시값 전달을 확인했다. 인증 정보와 주문 변경 함수는 테스트에서 대체했다. 전체 롤백 후 원래 선택지 7·5·3분과 기본값 5분, 네 행의 수정 시각과 수정자 일치를 확인했다.

TODO — 인증된 실제 KDS 및 ADM 브라우저에서 화면 조작, 실제 두 기기 갱신, 저장 커밋 후 새로고침·재로그인·서버 재시작 유지, 진행 중인 주문의 타이머 표시를 확인한다. KDS 긴급수정-1-C의 기존 미검증과 시재 및 행사 할인 단계의 보류를 유지한다.

### KDS 긴급수정-1-B-4 매장 메뉴 더블클릭 주방 리셋

IN_PROGRESS — 매장 완료 메뉴 버튼은 현재 비활성화되어 있으며 기존 시작·완료 취소는 시간과 이전 상태 검증에 묶여 있다. 서버의 `kdsPotDisplayGroupsForSession`, `linkedOrderBundleAddonTaskIds`, `lockOpenKdsVisit`, `taskCookingEligibility`와 결제의 `checkout_items`/`checkouts` 관계를 확인했다. 이 함수를 조합할 때 표시 묶음, 연결 첨가 메뉴, 결제 완료 품목 및 다른 기기의 변경을 같은 트랜잭션에서 일치시켜야 한다. 현재 제품 코드와 DB는 수정하지 않았고 필수 회귀·실제 화면·DB 검증도 수행하지 않았다.

다음 시작 위치는 `KitchenClient.tsx` 매장 메뉴 버튼의 기존 3초 취소 우선 처리 및 300ms 더블클릭 처리와 `kds-server.ts`의 회차 잠금 후 서버 표시 묶음 재구성이다. 결제 완료와 변경 버전 및 첨가 메뉴를 검증하는 원자적 리셋 API를 구현하고 실제 클릭 경로와 트랜잭션 회귀를 검증해야 한다. 기존 1-C 미검증 항목과 시재 및 행사 할인 단계 보류를 유지한다.

### KDS 긴급수정-1-B-4a 서버 주방 리셋

PASS — 서버 제품 코드, API 테스트, 격리 TEST DB 검증.

- 기존 KDS 직원 인증이 적용된 `POST /api/kitchen/tasks/{taskId}`에 `RESET_TO_WAITING` 동작을 추가했다. `taskId`는 메뉴 행의 대표 작업이며, 요청에는 `tableSessionId`와 해당 메뉴 행에 표시되는 본품 및 첨가 메뉴 작업의 `resetTasks: [{ taskId, changedAtMs }]`를 보낸다. 성공 시 `success`, 실제 변경된 `taskIds`, 그중 연결 첨가 메뉴인 `linkedAddonTaskIds`, `status: "WAITING"`, `sessionId`, 새 `changedAtMs`를 반환한다. 화면에 함께 표시되더라도 별도로 조리완료된 첨가 메뉴는 결과의 `taskIds`에서 제외된다.
- 결제 및 회차 종료와 동일하게 물리 테이블, 이용 회차 순으로 잠그고, 해당 회차의 주문·KDS 작업과 주문 품목을 확인한다. 최신 변경 시각과 서버가 다시 구성한 메뉴 행이 모두 일치해야 한다. 결제 완료·종료·취소 상태를 거절하며 일부 쓰기가 실패하면 전체를 롤백한다. 완료 상태에는 매장 끓이기 중인 품목도 포함된다. 상태를 `WAITING`으로 전환하고 조리·끓이기 시각, 타이머, 직전 작업에 지정한 끓임 시간, 취소/완료 대기 정보를 초기화한다. 주문·품목 정보와 ADM 설정의 보존을 확인했다.
- 기존 KDS 125건과 신규 5건으로 총 130건 통과. 결제 및 회차 변경, 뒤늦은 요청, 그룹 쓰기 실패를 모의 테스트로 검증했다. `TDK_POS_TEST`에서 격리 트랜잭션 안에 만든 합성 데이터로 단일·묶음과 함께 완료된 첨가 메뉴 초기화, 이미 따로 완료된 첨가 메뉴 보존, 조리 재시작, 결제 완료·종료 거절, 기존 주문·품목 및 ADM 설정의 일치를 확인했다. 외부 트랜잭션 롤백 후 테스트 테이블이 남지 않았음을 확인했다. TypeScript, 변경 파일 ESLint, `git diff --check` 통과.

TODO — 1-B-4b에서 매장 메뉴 버튼을 이 API에 연결한다. 실제 인증 브라우저와 두 DB 연결에서의 결제·회차 종료 경합은 미검증이다. 기존 1-C 미검증 항목과 시재 및 행사 할인 단계 보류를 유지한다.

### KDS 긴급수정-1-B-4b 매장 메뉴 더블클릭 주방 리셋

PASS — 제품 코드 연결 및 자동 회귀 검증. 매장 완료 메뉴명 버튼에 기존 300ms 기준의 동일 회차·동일 품목 더블클릭을 연결했다. 단일 클릭은 기존처럼 상태를 바꾸지 않으며 단순조리의 3초 완료 취소가 가능하면 먼저 실행한다. 터치 조작에는 `touch-action: manipulation`을 적용했다. 작업 중 중복 리셋을 막고 탭 변경 시 클릭 기록을 폐기한다.

서버에 표시 행의 품목 및 첨가 메뉴 ID와 최신 `changedAtMs`를 전달한다. 성공 응답의 실제 변경 ID에 대해서만 화면 투영과 시작 취소 정보를 정리하고 서버에서 다시 조회한다. 진행 중이던 오래된 폴링 응답은 무효화한다. 실패 시 오류를 유지하면서 최신 상태를 다시 조회한다. 매장 탭은 그대로 유지한다.

기존 130건과 실제 JSX 메뉴 버튼의 단일·묶음 더블클릭 및 다른 버튼·시간 초과 테스트 3건을 합쳐 133건 통과. TypeScript, 변경 파일 ESLint, `git diff --check` 통과. 실제 인증 KDS 화면, 스마트폰 더블터치, 실제 DB와 화면을 결합한 리셋·재시작은 1-B-4c에서 검증한다. 기존 두 DB 연결의 결제·회차 종료 경합과 1-C 미검증을 유지한다.

### 5-D-2-D-2a QR 예상 행사 할인 조회 실패 긴급수정

IN_PROGRESS — 고객 QR 외부 호스트 허용 목록에서 `/api/qr/promotion-preview` POST가 빠진 문제를 확인했다. TEST 개발 서버에 외부 Host로 빈 장바구니를 요청했을 때 API 진입 전 HTTP 403이 재현됐다. 해당 POST만 기존 고객 QR 허용 목록에 추가하고 프록시 회귀를 검증했다. 기존 API의 동일 출처 및 테이블 QR 인증은 유지한다. 고객 장바구니의 실패·로딩 안내는 제거하고 실패 상태, 이전 결과 무효화, 할인 전 금액 표시와 콘솔 오류 기록을 유지한다.

실제 연결 DB가 `TDK_POS_TEST`임을 확인하고 읽기 전용 API 실행을 검증했다. 기존 도시락김 2+1 행사로 1·2개 할인 0원, 3·4개 1,000원, 6개 2,000원을 확인했다. 흑돼지김치찌개 2개(기본 맵기 옵션 포함), 계란말이 1개, 도시락김 3개 요청은 HTTP 200, 합계 27,000원, 할인 1,000원, 예상 26,000원이었다. 수정된 프록시 POST 통과, 잘못된 출처 403, 잘못된 수량 400 및 인증 없는 테이블 요청 401을 확인했다. QR/행사 관련 단위 테스트 31건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 테스트는 DB 변경 없이 실행했다.

운영에서 발생한 실제 요청의 HTTP 응답과 서버 로그는 확인하지 못했으므로 운영 오류의 단일 원인을 확정하지 않는다. 마지막으로 확인한 NAS 배포는 `255402cee3294d7a82e15f24dee8bd91efa415ef`이며 해당 커밋에는 예상 할인 API가 없다. `5acb130e0a9f5ebe758f2ad788dd63b814384725`는 로컬 커밋·푸시 후 SSH 인증 실패로 NAS 배포가 중단된 기록이다. 이후 실제 운영 버전은 미확인이다. 인증된 실제 테이블 QR 최초·추가 주문, 승인된 이전 주문과의 중복 방지, POS·HOS 승인 결과 및 고객 주문내역과의 금액 비교, 실제 고객 화면은 미검증이다. 기존 시재 및 다른 단계의 미검증 기록을 유지한다.

### TDKPOS QR 주문 목록 카드 정보 배치

PASS — `QrOrdersWorkspace` 왼쪽 카드의 첫 줄에 테이블 번호와 기존 발행 시각을 배치하고, 오른쪽에 승인 대기 주문금액 합계와 기존 방문 인원의 합계를 표시한다. 기존 `/api/pos/qr-table-orders` 대기 주문 조회 결과를 테이블별로 합산하며 3초 갱신과 승인·거절 후 재조회를 사용한다. 임시 수정은 승인 전까지 서버에 저장된 금액으로 표시한다. 인원은 기존 확정·대기 우선순위를 적용한 한 쌍을 더하며 누락 시 미입력으로 표시한다. 조회 실패 또는 대기 목록 반영 전에는 금액을 `…`로 표시한다.

목록·승인 수정 관련 단위 테스트 10건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 POS 화면과 스마트폰·PC에서 카드 선택, 화면 폭별 겹침 및 승인·거절 후 갱신은 미검증이다. 기존 다른 단계의 미검증 기록을 유지한다.

### 5-D-2-D-2a-1 QR 예상 할인 및 승인 할인

IN_PROGRESS — 이전 단계에서 고객 QR 외부 호스트의 예상 할인 POST 403을 TEST 개발 서버에서 재현하고 허용 경로를 수정했다. TEST DB의 활성 도시락김 2+1 행사로 읽기 전용 API 응답 27,000원, 1,000원 할인, 26,000원을 다시 확인했다. 운영 요청 응답 및 현재 NAS 버전은 확인하지 못했다.

QR 승인 공통 `insertWaitOrderAsPosOrder`는 `recordOrderPromotions`를 호출한다. TEST DB에서 합성 테이블을 하나의 롤백 트랜잭션으로 생성해 실제 공통 주문 삽입 함수를 실행한 결과 원금 27,000원, 행사 이벤트 1,000원, 회차 예상 26,000원이었다. 도시락김 3개 추가 주문 이후에는 원금 30,000원, 할인 2,000원, 합계 28,000원이었다. 롤백 후 합성 테이블이 남지 않았음을 확인했다. 이 검증은 직원 인증 API 전체 또는 기존 운영 주문의 행사 기록을 확인한 결과가 아니다.

고객 QR 확정 집계가 `table_session_discounts`만 반영해 행사 이벤트 할인을 누락한 코드를 수정하여 POS·HOS와 같은 `readSessionPromotionSummary`를 합산하고 할인 후 주문금액을 표시한다. 자기 승인대기 주문은 기존 예상 계산 함수를 읽기 전용으로 호출하고 기존 매핑을 사용해 품목별 또는 귀속 불명 할인 행을 표시한다. 장바구니 조회 실패·조회 중에는 할인 전 금액을 주문금액으로 표시한다. TypeScript, 변경 파일 ESLint, 행사·QR 관련 21건, git diff --check 통과. TEST DB 예상 할인과 승인 공통 저장 롤백 테스트 통과.

미완료 — 실제 POS·HOS 직원 승인 API 및 고객 QR 승인 완료 응답·화면의 end-to-end 검증은 수행하지 못했다. 회차별 실제 행사 할인 표시와 확정 집계의 상품별 행사명 표시가 아직 연결되지 않았다. 수량 변경 승인, 행사 제외 승인, 중복 승인, QR 추가 주문과 취소 후 화면 일치도 미검증이다. 운영 테이블 6번의 실제 할인 기록과 행사 설정은 읽지 못했다. 기존 5-D-2-D-2a 및 다른 단계의 미검증·시재 50/직원 544 보존을 유지한다.

### TDKQRS 주문집계 방문 인원 표시

PASS — 고객 주문집계에서 성인과 아동 각각 1명 이상일 때만 표시하고, 둘 다 표시될 때 구분점을 넣는다. 둘 다 0명인 경우 인원 문구를 숨기고 기존 미입력 안내를 유지한다. 기존 자동 갱신 데이터에 따라 다시 렌더링한다. 실제 표시 JSX의 성인만·아동만·양쪽·0명·미입력·변경값 테스트와 TypeScript, 변경 파일 ESLint, git diff --check 통과. 인증된 실제 화면에서 직원 변경 후 자동 갱신은 미검증이다. 기존 다른 단계의 미검증을 유지한다.

### 5-D-2-D-2a-2 상품별·회차별 실제 행사 할인 표시

PASS — 기존 행사 이벤트의 행사 스냅샷, 버전, 주문 ID 및 품목 ID를 이용해 현재 회차의 유효 할인과 표시 귀속을 연결했다. 단일 품목으로 확정되는 할인은 상품 아래 표시한다. 여러 품목·옵션 또는 여러 주문에 걸쳐 상품 귀속이 불명확한 주문집계 할인은 별도 행사 행으로 표시한다. 취소·조정으로 이벤트별 금액과 현재 계산액이 일치하지 않거나 이전 품목이 누락되면 해당 할인 전체를 회차에 임의 배정하지 않고 이용 회차 별도 행으로 표시한다. 회차별 제목에는 저장된 이벤트로 귀속이 확인된 금액만 차감한다. 주문집계에는 할인 전 취소선과 할인 후 금액을 표시하고 행사 중복 차감을 하지 않는다.

기존 행사·QR 및 방문 인원 표시를 포함한 24건, TypeScript, 변경 파일 ESLint, git diff --check 통과. TEST DB 롤백 합성 주문으로 27,000원−1,000원, 3개+3개 주문의 각 회차 1,000원 및 전체 2,000원, 2개+1개의 둘째 회차 1,000원, 취소 후 귀속 불명 할인, 행사 비활성화 이후 저장된 할인 유지 및 데이터 롤백을 확인했다. 상품 연결과 미배정은 별도 단위 테스트로 검증했다. 실제 고객 브라우저 표시 및 인증된 POS·HOS 승인 전체 경로는 미검증이며 5-D-2-D-2a-3에 남긴다. 운영 6번 테이블 및 NAS 버전 미확인과 기존 안전수칙·미검증을 유지한다.

### TDKON 주문내역 제목 및 승인 상태 문구 통일

PASS — 고객 QR 주문내역, POS QR 주문 목록, HOS 승인대기 목록에서 회차 번호의 화면 표시를 제거하고 `주문 (시간)` 형식으로 맞췄다. 내부 회차 번호, 정렬, 최초/추가 주문 구분 및 주문 식별 데이터는 유지한다. 고객 QR 및 POS/HOS 표시에서 승인 상태를 `승인대기`, `승인완료`, `승인거절`로 통일했다. POS의 최신 대기 주문 찾기와 빨간 강조는 유지하고 배지 문구만 변경했다. 주문 취소·결제 완료 등은 그대로 두었고, 직원 조작 버튼의 문구와 기능은 변경하지 않았다.

공통 상태 라벨 테스트와 기존 주문 회차·정렬 테스트 7건 통과, TypeScript와 변경 파일 ESLint 통과, `git diff --check` 통과. 실제 고객 QR, POS, HOS 화면의 모바일·PC 줄바꿈 및 직원 승인/거절 버튼 동작은 브라우저에서 미확인이다. 기존 행사 할인 및 다른 단계의 미검증 항목을 유지한다.

### 5-D-2-D-2a-3a 최신 빌드 및 운영 환경 반영 상태 점검

IN_PROGRESS — 최신 소스에서 QR 주문내역의 0명 숨김, 회차 없는 `주문 (시간)`, 세 가지 승인 상태, 상품별/회차별 행사 표시, 주문합계 할인 및 취소선 금액, 독립 수량 열이 확인됐다. 고객 옵션에 표시되는 옵션 수량이 품목 가운데 수량과 중복될 때만 수량 꼬리표를 숨기고, 서로 다른 수량은 유지하도록 `qrOrderOptionDisplayLabel`을 보완했다. 회차 번호는 화면 JSX에서만 제거되어 내부 회차 데이터·정렬과 POS 최신 대기 주문 판정/빨간 강조는 유지된다. POS/HOS 주문 제목과 상태 라벨도 변경되어 있고, 조작 버튼은 유지된다. POS QR 왼쪽 목록의 주문금액 및 방문 인원 집계 코드는 존재한다.

로컬 기존 `.next/BUILD_ID`는 2026-12-08 15:21:31에 생성됐고 ID는 `Tm6JyOOVHtBikYUcvyNhY`다. 관련 QR 소스는 15:41~15:54 수정되어 기존 산출물은 당시 소스보다 이전 빌드다. 기존 `.next`를 건드리지 않도록 임시 작업 디렉터리에 현재 소스와 의존성을 복사해 프로덕션 빌드했다. Next.js 16.3.5 Turbopack 빌드 ID `GEDk42Y0VSZZ2P9Z_XKaq`, 16:00:44 생성, exit 0. TypeScript 및 143개 정적 페이지 생성 성공, `/qrorder`와 `/api/qr/promotion-preview`가 결과에 포함됐다. `src/lib/menu-image-storage.ts`의 동적 파일시스템 경로 두 곳에서 전체 프로젝트 추적 경고가 발생했으나 이번 QR 수정과 무관하다. Dockerfile은 `.dockerignore`에서 기존 `.next`를 제외하고 소스 복사 이후 `npm run build`를 수행한다. 로컬 Docker CLI가 없어 이미지/캐시 확인은 못 했다.

QR·행사·회차·인원 및 최신 상태 라벨 테스트 39건 통과. TDK_POS_TEST rollback 통합 검증은 실제 데이터베이스 이름을 assert한 뒤 합성 테이블/주문/행사 이벤트를 단일 트랜잭션에서 만들고 강제 롤백했다. 기본 27,000원 주문에 행사 이벤트 1,000원, 회차 예상 26,000원, 추가 주문 누적 할인 및 상품 귀속을 확인했다. 실제 운영 6번 테이블 주문은 조회하지 않았다. TypeScript, 변경 파일 ESLint, `git diff --check` 통과.

캐시 조사: QR 주문내역 페이지는 동적 렌더링, 데이터 요청은 `cache: no-store` 및 서버 `Cache-Control: no-store`, 5초 폴링과 포커스/화면 복귀 갱신을 사용한다. 서비스 워커 등록은 소스에서 발견되지 않았다. 이 구조에서 오래된 API 캐시가 확인되지는 않았으나 실제 휴대전화 캐시 및 운영 프록시 설정은 확인하지 못했다.

운영 확인은 접근 불가로 미완료다. NAS SSH(`192.168.0.83`)는 현재 연결 권한 거부, `https://tdkon.myasustor.com/qrorder`는 연결 불가였다. 따라서 실제 컨테이너·이미지·Caddy 대상, 고객 HTML/정적 파일, 예상 할인 API 운영 응답, 운영 주문 ID/회차/할인 이벤트 및 POS/HOS 실금액은 확인하지 못했다. PLANS의 마지막 성공 배포 기록은 `255402cee3294d7a82e15f24dee8bd91efa415ef`; 이후 `5acb130e0a9f5ebe758f2ad788dd63b814384725` 배포는 SSH 인증 실패로 중단됐다. 현재 로컬 HEAD는 `232f492f`이고 작업 디렉터리에 다수의 기존 수정/미추적 파일이 있으므로 현재 NAS 버전을 단정하지 않는다. 현재 접속 실패와 과거 배포 중단 기록상 구버전 미배포가 유력하지만 확정되지 않았다.

배포하지 않았다. 빌드 자체는 임시 디렉터리에서 성공했으나 NAS 접근이 복구되고, 검토된 TDKON 변경 목록 및 작업 디렉터리가 릴리스 준비 기준을 통과하기 전에는 배포 진행을 권고하지 않는다. 실제 인증 브라우저 승인, 운영 6번 주문 및 휴대전화의 최신 화면 확인은 미검증으로 유지한다.

### TDKQRS 주문집계 하단 슬라이드 패널 전환 — 2026-12-08

PASS: 고객 QR 주문내역 상단에 있던 집계 표시를 기본 접힘 상태의 하단 슬라이드 패널로 이동했다. 패널은 주문 목록 아래, 고정 하단 내비게이션 위에 표시되며 헤더 탭과 위·아래 드래그로 열고 닫을 수 있다. 헤더는 주문집계, 0명 항목을 제외한 방문 인원, 기존 확정 합계를 표시한다. 패널 본문에는 기존 집계 메뉴, 옵션·수량·행사 할인 및 금액이 유지되고 하단에는 할인 취소선/최종 주문금액과 기존 수동 할인·선결제 정보가 유지된다. 개별 주문 회차 목록과 조리 진행 표시, 주문 데이터 API, 5초 자동 갱신은 변경하지 않았다. 마지막 주문 항목이 패널에 가리지 않도록 내비게이션 및 패널 높이를 고려한 하단 패딩을 추가했다.

검증 PASS: QR 주문/집계/행사 관련 단위 테스트 30건, 행사 계산·표시 단위 테스트 10건, TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 최초 QR 테스트 실행에서 별칭 로더가 필요한 기존 promotion-admin-model 테스트 1건이 실행 실패했으나, 프로젝트 로더로 재실행하여 행사 테스트 묶음 전체가 통과했다.

실제 모바일/PC 브라우저 렌더링 및 터치 조작은 이번 작업에서 실행하지 않아 미검증이다. DB/API 데이터 변경, 운영 배포, 커밋/푸시는 하지 않았다. 후속 시작 위치: 실제 QR 주문내역에서 패널 접힘/열림, 세로 드래그, 작은 화면 safe area, 패널 내부 스크롤과 하단 주문 항목 가림 여부를 확인한다.

### TDKQRS 고객 QR 조리 진행바 정렬 및 표시 문구 개선 — 2026-12-08

PASS: 고객 QR 주문내역의 진행 단계를 메뉴 `kdsKind` 기준으로 표시한다. POT 메뉴는 `조리대기 / 조리중 / 주방완료 / 찌개끓이기 / 조리완료` 5개 단계, 사이드 메뉴는 `조리대기 / 조리중 / 조리완료` 3개 단계로 표시한다. 두 유형은 동일한 `17fr 17fr 17fr 29fr 20fr` 5열 그리드를 공유하며 사이드 조리완료 영역은 마지막 3열을 병합한다. 실제 끓이기 단계에서는 계산된 세그먼트 진행률을 `찌개끓이기 10%` 형식으로 단계 문구와 한 줄에 표시하고 남은 시간 문구/숫자는 고객 진행 표시에서 제거했다. 진행률 계산, 내부 상태 코드/전환, 타이머, 서버/API, 자동 갱신은 변경하지 않았다.

검증 PASS: 조리 진행 계산 및 표시 테스트 11건(진행률 10%·50%·100%, 레이아웃 연결 포함), TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 실제 스마트폰 브라우저에서 여러 메뉴의 픽셀 기준선과 문구 넘침/겹침 여부, 주방 리셋 후 화면 갱신은 미검증이며 PLANS의 후속 화면 검증 항목으로 유지한다. DB, NAS/서비스, 커밋/푸시는 변경하지 않았다.

### TDKQRS 고객 QR 선풍기 메뉴 및 제어 팝업 간소화 — 2026-12-08

PASS: `QrFanControl` 하단 메뉴에서 선풍기 아이콘을 유지하고 visible label을 확인된 `ON`/`OFF` 하나로 단순화했다. 기존 메뉴 버튼 터치 영역과 열기 동작은 유지했다. 팝업에는 기존 실제 선풍기명, 닫기 버튼, 80% 폭·60px 높이의 두 칸 캡슐형 슬라이드 토글을 배치했다. ON은 기존 QR 파랑(`#2459DF`), OFF는 회색(`#64748B`), 바탕은 `#E5E7EB`이며 슬라이더 전환은 200ms다. 기존 API를 그대로 사용하고 성공 응답 상태로 팝업과 하단 상태를 갱신한다. 현재 상태 재선택 및 요청 중 반복 입력은 요청하지 않으며 실패 시 마지막 확인 상태를 유지하고 기존 오류 안내를 표시한다. 모달 열림 중 5초, 닫힘 중 15초 상태 조회 주기를 유지한다.

검증 PASS: 선풍기 UI 연결 테스트 2건, TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 실제 선풍기 장치를 조작하거나 실제 QR 브라우저 화면을 확인하지 않았다. 제어 성공/실패와 여러 기기 간 상태 갱신은 실제 서비스/API 환경에서 미검증이며 기존 5초/15초 조회 정책을 유지했다. 운영 DB, NAS/서비스, 커밋/푸시는 변경하지 않았다.

### TDKQRS 주문집계 하단 슬라이드 패널 스크롤/드래그 충돌 수정 — 2026-12-08

PASS: 주문집계 패널이 열려 있는 동안 문서 배경 스크롤을 고정하고, 닫힐 때 기존 body/root 스타일과 문서 스크롤 위치를 복원하도록 했다. 패널 헤더의 기존 pointer 드래그는 유지했다. 흰 본문 전체에서 터치 시작을 추적하며, 목록 내부가 스크롤 중이면 내부 스크롤을 먼저 허용한다. 목록이 최상단에 도달하고 손가락이 아래로 움직일 때 비수동 `touchmove` 리스너가 기본 스크롤 체인을 차단하고 패널을 드래그한다. PC 마우스는 본문 목록의 기존 scrollTop을 먼저 소비한 다음 남은 아래 드래그를 패널 이동으로 전환한다. 목록 영역은 `overscroll-contain`을 유지하고 푸터 영역에서도 패널 드래그가 가능하다. 집계 표시, 할인, 자동 갱신, 내비게이션 및 데이터/API 로직은 변경하지 않았다.

검증 PASS: 패널 모델/연결/스크롤 관련 테스트 9건, TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 실제 iOS/Android/PC 브라우저, 짧거나 긴 주문목록, 빠른 플릭 및 가로 화면에서의 물리 입력은 이번 실행에서 미검증이다. 실제 운영 QR/DB/선풍기는 조작하지 않았으며 NAS 배포, 커밋, 푸시는 하지 않았다.

### TDKQRS 선풍기 ON/OFF 제어 반응속도 개선 — 2026-12-08

PASS: `QrFanControl`에서 선택 직후 낙관적 상태를 별도 관리하여 토글과 하단 ON/OFF 표시가 서버 응답 전에 즉시 갱신되도록 했다. 요청은 직렬 처리하고, 빠른 연속 입력은 마지막 선택을 대기열에 보관해 순서 역전 및 중복 제어를 막는다. 실제 상태가 목표와 일치한 응답만 확정하며 실패 시 마지막 확인 상태로 복원하고 기존 오류 안내 및 상태 재조회 흐름을 유지한다. 제어 중 오래된 상태 조회 응답은 무시하고, 제어 요청 시 진행 중인 조회를 취소한다. 토글 애니메이션은 200ms에서 150ms로 조정했다.

`pos-fan-ha-client`의 상태 확인 사이 명시적 대기는 400ms에서 200ms로 줄였다. 최초 확인, 최대 6회 확인, 각 HTTP 요청의 4초 제한은 유지했다. 따라서 확인 재시도 사이의 명시적 대기 상한은 최대 2초에서 1초로 감소한다. 서버의 인증, 팬 연결 권한, 장치 제어, 상태 확인 및 `GET_LOCK` 직렬화 정책은 변경하지 않았다. 코드상 제어 전에 별도 상태 조회는 없었고, 제어 POST 뒤 장치 상태 확인을 유지한다. 실장치/API 응답시간은 측정하지 않았다.

검증 PASS: 팬 제어기 및 UI/HA 클라이언트 관련 테스트 18건 통과. 기존 QR 주문·패널·표시 정책 회귀 테스트 묶음 통과(exit 0). TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check` 통과. 지연된 모의 응답으로 즉시 UI 반응, 마지막 입력 우선 직렬 제어, 중복 억제, 실패 복원을 확인했다. 실운영 선풍기, 실제 브라우저 및 실제 장치 API 응답시간은 검증하지 않았다. DB/장치 설정 변경, NAS 배포, 커밋/푸시, 서버 재시작은 하지 않았다.

수정 파일: `src/app/qrorder/QrFanControl.tsx`, `src/app/qrorder/qr-fan-control.test.mjs`, `src/lib/qr-fan-command-coordinator.ts`, `src/lib/qr-fan-command-coordinator.test.mjs`, `src/lib/pos-fan-ha-client.ts`, `src/lib/pos-fan-ha-client.test.mjs`, `PLANS.md`.

### TDKQRS 승인대기 주문내역 헤더 간소화 — 2026-12-09

PASS: 고객 QR의 각 승인대기 요청에 기존 연회색 둥근 주문 헤더를 적용했다. 한 영역에 `주문요청(시간)`, 기존 승인 상태 라벨, 행사 예상 할인을 반영한 주문금액, 해당 요청에 실제 저장된 방문 인원을 표시한다. 방문 인원은 0명 항목을 숨기며 두 값 모두 0이거나 입력되지 않은 경우 생략한다. 추가 주문에 인원이 입력되지 않은 경우 방문 인원을 임의로 만들지 않는다. 기존 미리보기 할인 응답을 사용하고 실제 할인 저장/계산 로직은 변경하지 않았다.

기존 `내 주문 요청` 별도 제목과 상품 목록 아래 주문합계를 제거했다. 상품명·옵션, 중앙 수량 열, 금액, 상품별 할인 문구/금액, 미지정 할인 행은 유지했다. 좁은 화면에서는 헤더 항목이 안전하게 다음 줄로 배치될 수 있도록 했다. 요청별 카드/목록 반복 구조를 유지해 여러 승인대기 요청을 각각 표시한다. 주문 응답에는 기존 `qr_orders`의 성인/아동 필드를 요청 목록에만 포함했으며 DB 구조와 저장 정책은 변경하지 않았다.

검증 PASS: QR 주문/표시/할인 관련 테스트 12건, `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 인원 라벨의 성인만/성인+아동/아동만/모두 0/미입력 사례 단위 테스트 통과. 실제 모바일 브라우저, 실제 승인 전환 화면, 실제 행사 주문의 브라우저 표시는 이번 실행에서 확인하지 않아 미검증으로 유지한다. DB 변경, 운영 데이터 조작, NAS 배포, Git 커밋/푸시, 서버 재시작은 하지 않았다.

수정 파일: `src/app/qrorder/QrOrderHistory.tsx`, `src/app/api/qr/table-orders/route.ts`, `src/lib/qr-order-history-model.ts`, `src/lib/qr-order-history-model.test.mjs`, `PLANS.md`.

### 5-D-3 POS·HOS 승인대기 예상 행사 할인 자동 계산 및 표시 — 2026-12-09

IN_PROGRESS: 기존 직원용 `GET /api/pos/qr-table-orders` 인증·회차 보호와 `previewOrderPromotions` 계산을 재사용해 POS/HOS 승인대기 주문에 자동 미리보기를 연결했다. 현재 주문의 수량과 같은 회차의 앞선 승인대기 주문 수량(임시 편집 수량 포함)을 미리보기 요청에 전달한다. 서버는 앞선 대기 주문이 적용받을 할인 합계를 기준으로 현재 주문의 추가 할인분만 계산하여, 동일 회차의 여러 대기 주문에 할인이 중복 표시되지 않도록 했다. 미리보기는 읽기 전용이며 행사 이벤트 생성/승인/저장 로직은 변경하지 않았다.

POS/HOS에서는 주문 목록 또는 QR 대기 화면 진입 후 자동 조회하고, 3초 자동 갱신으로 서버 주문·회차·행사 문맥 서명이 바뀌거나 직원이 수량을 편집하면 다시 계산한다. 동일 입력은 중복 요청하지 않고 오래된 요청은 취소/무시한다. 상품별로 귀속 가능한 행사명과 할인액을 표시하고, 불명확한 할인은 별도 행으로 유지한다. 합계는 할인 전 주문금액 취소선과 예상 최종금액으로 표시한다. 조회 중/실패에는 오래된 할인 결과를 재사용하지 않고 할인 전 금액을 보여주며, 승인은 기존 서버 재계산을 유지한다. 수량 0 제외와 수정 취소 시 원본 수량 복원 정책을 유지한다. 수동 확인 버튼을 제거하고 자동 HOS 미리보기 경로를 기존 통합 브라우저 테스트에 반영했다.

검증 PASS: 행사 엔진 및 QR 승인 편집/목록/할인 표시 관련 단위 테스트 24건, `tsc --noEmit`, 변경 코드 ESLint(통합 테스트 파일의 기존 불필요 파라미터도 제거), 통합 테스트 스크립트 구문 확인, `git diff --check`. 단위 테스트에는 회차 내 연속 승인대기 주문의 할인 한계분을 분리해 배분하는 테스트를 추가했다.

실제 TEST DB 및 브라우저 통합 검증은 미완료다. `.env.local`의 DB_NAME은 TDK_POS_TEST였지만 DB 호스트 `192.168.0.83:3306` 연결은 실행 환경에서 `EACCES`로 차단됐고, 기존 로컬 테스트 서버 `http://localhost:3000`도 실행 중이지 않았다. 기존 서버를 시작/재시작하거나 운영 DB/NAS에 접속하지 않았다. 따라서 실제 31,000원→30,000원 표시, POS와 HOS 실화면, 실제 승인 할인 일치, 수량 0~6 수정/취소, 추가 주문 누적 할인, 신규 브라우저 회귀는 미검증으로 유지한다. TEST DB 연결이 가능한 기존 테스트 서버에서 `node tests/promotion-orders.integration.mjs` 및 `--browser` 경로를 실행하는 것이 다음 시작 위치다. 실제 할인 승인 흐름에서 동일 값이 확인되기 전까지 이 단계는 완료(PASS) 처리하지 않는다.

주요 수정 파일: `src/lib/use-qr-approval-promotions.ts`, `src/lib/qr-promotion-preview-model.ts`, `src/lib/qr-promotion-preview-model.test.mjs`, `src/lib/qr-order-approval-edit.ts`, `src/lib/qr-order-approval-edit.test.mjs`, `src/app/api/pos/qr-table-orders/route.ts`, `src/app/api/qr/staff-order-history/route.ts`, `src/app/hos/HosQrPendingOrders.tsx`, `src/components/QrOrdersWorkspace.tsx`, `src/lib/qr-orders-list-model.ts`, `src/lib/qr-orders-list-model.test.mjs`, `tests/promotion-orders.integration.mjs`, `PLANS.md`.

### TDKPOS 주문정보 항목 제목 줄 제거 — 2026-12-09

PASS: POS 왼쪽 주문정보의 공통 `메뉴명 / 단가 / 수량 / 금액` 열 제목 행을 제거했다. 공통 헤더가 렌더링되지 않아 주문예정·주문합계·주문상세 세 탭 모두 제목 높이와 상단 간격이 사라지고, 기존 주문 테이블 정보 헤더 바로 아래에서 품목 목록이 시작된다. 품목 행 자체의 Grid 열 너비, 메뉴명·단가·수량·금액 정렬, 주문 구분선과 금액/할인/받을금액 영역은 변경하지 않았다. 상세 탭의 일행 주문 열 제목도 제거했다. 주방알림은 기존처럼 공통 제목 행 없이 렌더링되며 변경하지 않았다. 취소 상세 모달 및 영수증 편집 등 다른 영역에서 사용하는 `OrderSummaryColumnHeader`는 유지했다.

검증 PASS: TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 실제 POS 화면을 열어 탭별 여백과 픽셀 단위 정렬은 이번 실행에서 확인하지 않아 미검증이다. DB, API, 운영 서버, NAS, 커밋/푸시는 변경하지 않았다.

수정 파일: `src/app/pos/OrderSummaryPanel.tsx`, `PLANS.md`.

### 5-D-3a-1 POS 직원용 예상 행사 할인 API — 2026-12-09

### 5-D-3a-1a POS 직원용 예상 행사 할인 API — 2026-12-09

### 5-D-3a-1b POS 예상 할인 및 실제 주문 비교 — 2026-12-09

### 5-D-3a-1c POS 예상 할인 API 잔여 서버 검증 — 2026-12-09

### 5-D-3a-2 POS 장바구니 예상 행사 할인 자동 연결 — 2026-12-09

### TDKPOS 행사 할인 표시 문구 및 중복 행 정리 — 2026-12-09

### TDKPOS 주문합계·주문상세 할인 표시 통일 및 디자인 간소화 — 2026-12-09

### TDKPOS 주문취소 화면 단순화 — 2026-12-09

IN_PROGRESS: 주문상세의 취소 모드에서만 품목 행을 메뉴명, 수량 감소·수량·증가, 전체 취소 아이콘 및 draft 수량 기준 금액으로 표시한다. 옵션·단가·품목 할인 상세를 숨기고 0개 행은 취소선으로 남긴다. 전체 취소 아이콘은 기존 draft의 유지 수량을 0으로 설정하며 `+`로 복원한다. 수량 버튼은 연회색 배경과 테두리를 사용한다. 기존 선택 가능 조건, 무료 구성품 수량 상한, 실제 취소 요청 및 확인 절차는 유지한다. 일반 주문상세·주문합계·장바구니의 행 렌더링은 변경하지 않았다.

검증 PASS: 수량 감소·전체 취소·0개 복원 및 경계 테스트와 기존 주문집계·확정 할인 테스트 13건, TypeScript, 변경 파일 ESLint, `git diff --check`. 실제 POS 화면의 좁은 화면 배치, 품목·구성품 취소 및 복원, 취소 확인 금액과 서버 반영은 미검증이므로 실제 화면 회귀 전까지 IN_PROGRESS로 기록한다. 기존 미검증 항목을 유지하며 DB 및 서버 로직은 변경하지 않았다.

수정 파일: `src/app/pos/OrderSummaryPanel.tsx`, `src/lib/pos-cancel-quantity.ts`, `src/lib/pos-cancel-quantity.test.mjs`, `PLANS.md`.

### TDKPOS 이전 주문 할인 표시 기록

IN_PROGRESS: 기존 확정 행사 조회의 `allocations` 및 `unassignedAmount`를 사용한다. 배정 금액 합계가 실제 행사 금액과 같고 단일 품목 ID와 주문 ID가 주문합계 및 주문상세의 현재 품목과 일치할 때만 해당 품목 아래에 표시한다. 여러 품목에 걸치거나 취소·누락·불일치해 안전하게 귀속할 수 없는 금액은 하단 별도 행에 남긴다. 주문합계에서는 합쳐진 상품의 같은 행사 금액을 합산한다. SNS 리뷰 등 기존 회차 수동 할인은 저장된 명칭으로 하단에 표시한다. 기존 계산 및 받을금액은 그대로 사용하며 별도 주문금액 행 대신 할인이 있는 경우 받을금액 옆에 할인 전 금액을 취소선으로 표시한다. 주문상세 제목은 주문 번호 없이 `주문 (시간)` 및 웜그레이 배경으로 표시하고 반복 제목/그룹 구분선을 제거했다. 결제 모달에서 사용하는 읽기 전용 주문내역은 기존 형태를 유지한다.

검증 PASS: 확정 할인 귀속·불명확 귀속·중복 금액 방지, QR 확정 할인 및 주문 집계 관련 단위 테스트 16건, TypeScript, 변경 파일 ESLint, `git diff --check`. 실제 POS 화면에서 24,000원·상품할인 1,000원·SNS 할인 1,000원·받을금액 22,000원, 주문취소 및 결제 조작은 확인하지 않아 미검증이며 실제 화면 회귀 전까지 완료 처리하지 않는다. 기존 5-D-3a-2 및 5-D-3a-3 미검증 항목, KDS 전체 통합 오류를 유지한다. DB/API, 할인 저장 및 정책을 변경하지 않았다.

수정 파일: `src/app/pos/OrderSummaryPanel.tsx`, `src/app/pos/OrderSummaryRows.tsx`, `src/lib/pos-confirmed-promotion-display.ts`, `src/lib/pos-confirmed-promotion-display.test.mjs`, `PLANS.md`.

### TDKPOS 이전 행사 할인 표시 기록

PASS: 주문합계와 주문상세의 확정 행사 할인은 서버에서 받은 행사 ID별로 금액을 합산해 실제 행사명과 금액을 빨간색 한 줄로 표시한다. 자동 `행사 할인` 접미사 및 별도 들여쓰기 행은 제거했다. 수동 할인은 저장된 label과 금액을 각각 표시하며 할인 없는 경우 관련 행을 표시하지 않는다. 일행 주문에서도 같은 방식을 사용하고 행사 조회 전이거나 집계 금액이 일치하지 않으면 기존 총할인금액을 보존한다. 주문·할인 계산 및 받을금액은 변경하지 않았다. 기존 브라우저 통합 테스트의 행사명 및 금액 기대값을 새 표시 형식에 맞췄다.

검증 PASS: 행사 표시 집계 및 기존 행사 관련 단위 테스트 10건, TypeScript, 변경 파일 ESLint, `git diff --check`. 실제 POS 브라우저에서 주문합계·주문상세·일행 주문과 수동 할인 표시 확인은 미실행이다. DB 및 API 구조 변경, NAS 배포, 커밋/푸시, 서버 재시작은 하지 않았다. 기존 5-D-3a-2 화면 회귀 및 Node 22 KDS 통합 테스트 오류 미검증 기록을 유지한다.

수정 파일: `src/app/pos/OrderSummaryPanel.tsx`, `src/lib/pos-promotion-discount-labels.ts`, `src/lib/pos-promotion-discount-labels.test.mjs`, `tests/promotion-orders.integration.mjs`, `PLANS.md`.

### 5-D-3a-2 기존 화면 연결 기록

IN_PROGRESS: `OrderSummaryPanel`에서 실제 장바구니의 메뉴 ID·수량·옵션·구성품·무료 여부 및 선택 테이블과 회차를 `/api/pos/promotion-preview`로 자동 전송한다. 150ms 디바운스와 AbortController를 사용하고, 선택 버전·회차·주문 내용과 요청 정보를 포함하는 키가 일치하는 응답만 표시한다. 빈 장바구니 및 영수증 작성 모드에서는 요청하지 않는다. 기존 주문 변경 또는 기존 행사 요약 변경 시 재조회하고 행사 설정의 외부 변경을 반영하기 위해 장바구니가 있는 동안 60초마다 재조회한다. 요청 중·실패 시 이전 결과 대신 현재 장바구니 금액과 짧은 상태를 표시하고 주문을 차단하지 않는다.

서버의 `byLine`을 `PendingCartRows`에 전달하고 귀속이 불명확한 `unassigned` 행을 별도로 표시한다. 할인 시 서버 subtotal에 취소선을 적용하고 expectedTotal을 파란색으로 표시한다. 수량, 옵션, 무료 여부, 테이블 변경 및 비우기/주문 후 장바구니 변경은 요청 키를 바꿔 이전 응답을 즉시 무효화한다. 응답 형식과 금액 일관성을 검사한다. 기존 주문 API, 화면 버튼 및 무료 정책은 수정하지 않았다.

검증 PASS: 요청 직렬화 및 응답 검사 포함 단위 테스트 11건, TypeScript, 변경 파일 ESLint, TEST DB POS 할인 전용 통합 테스트 및 합성 데이터 정리. 서버 통합 테스트에서 7,000원→6,000원과 누적 할인은 확인했으나 이번 실제 POS 브라우저 화면, 수량·옵션 조작, 지연 응답 및 테이블 전환의 화면 연결 회귀는 실행하지 않아 미검증이다. UI 경로 자동 회귀 테스트도 아직 없어 이번 단계 완료 처리하지 않는다. 다음 위치: 지연 응답과 테이블 전환을 포함한 POS 실제 화면 또는 모의 브라우저 테스트를 추가하고 통과시킨 뒤 5-D-3a-3 통합 검증을 진행한다. 기존 Node 22 KDS 전체 통합 오류와 실제 권한 없는 직원 로그인 화면 미검증은 유지한다.

수정 파일: `src/app/pos/OrderSummaryPanel.tsx`, `src/lib/pos-cart-promotion-model.ts`, `src/lib/pos-cart-promotion-model.test.mjs`, `PLANS.md`.

### 5-D-3a-1c 서버 검증 기록

PASS: 정상 권한 실행에서 테스트 시작 전 서버와 직접 연결이 `TDK_POS_TEST`임을 확인하고 `--pos-preview-only` 격리 통합 테스트를 실행했다. 옵션 추가금 300원이 있는 유료 품목, 동일 옵션의 무료 품목, 추가금 0인 옵션의 무료 행사 품목 및 유료 행사 품목을 혼합하여 예상 및 실제 저장 결과가 각각 7,300원·할인 1,000원·최종 6,300원으로 일치했다. 저장된 유료 메뉴 단가 4,300원과 옵션 금액 300원, 무료 품목 및 옵션의 단가·금액 0원을 확인했다. POS 비활성 합성 직원은 활성 POS 세션·신뢰 토큰이 있는 상태에서 HTTP 401이고 할인 데이터를 받지 않았다. 테스트 세션은 fixture로 생성했으며 실제 로그인 화면은 검증하지 않았다. 정상 POS 직원 요청은 성공했다. 종료된 회차는 HTTP 400으로 거절되었고 같은 테이블에 새 회차가 생긴 뒤에도 옛 회차 요청은 거절됐다.

반복·무료 품목 포함 활성 회차, 신규 테이블, POS 권한 거절, 종료 회차 요청 전후 관련 행의 모든 열을 비교했다. 비교 대상: table_sessions(상태·방문 인원 포함), orders, order_items, order_item_options, promotion_events, kds_tasks(상태 및 시작·완료 시간 포함), checkouts, checkout_items, payments, payment_session_allocations, order_item_cancellations, table_session_discounts, menus, modifier_groups, modifier_options, menu_modifier_groups. 활성 회차에는 합성 KDS 작업과 부분 결제, 종료 회차에는 확정 결제 및 매출 조회에 쓰이는 checkout을 준비하여 비교했다. 신규 테이블의 회차 미생성도 확인했다. 비교 범위는 해당 합성 테이블과 합성 메뉴·옵션에 한정하며 인증 접근 기록 등은 포함하지 않는다. 합성 KDS 작업은 정확한 ID와 키로 삭제했고 전체 합성 데이터 정리 트랜잭션이 성공했다.

POS 할인 전용 통합 테스트와 단위 테스트 9건, TypeScript, 변경 테스트 ESLint 및 `git diff --check` 통과. 이전 전체 통합 테스트의 Node 22 KDS parameter property 오류와 해당 전체 회귀 미검증은 별도로 유지한다. 실제 브라우저/POS 장바구니 연결은 이번 범위가 아니며 5-D-3a-2에서 `OrderSummaryPanel.tsx`와 `PendingCartRows.tsx`에 `POST /api/pos/promotion-preview`의 `subtotal`, `discount`, `expectedTotal`, `byLine`, `unassigned`를 연결한다. 요청은 `tableId`, `sessionId`(신규 테이블은 null), 주문 형식 `items`다.

### 5-D-3a-1b 이전 검증 기록

IN_PROGRESS: 기본 실행 환경에서 TEST DB 직접 연결은 `EACCES`였으나 정상 권한으로 실행한 읽기 전용 연결 및 로컬 서버 모두 `TDK_POS_TEST`를 확인했다. 기존 격리 통합 스크립트에 `--pos-preview-only`를 추가하여 합성 테이블·메뉴·행사·직원으로 검증하고 트랜잭션 정리를 두 차례 성공했다.

실제 인증 API 검증 PASS: 4,000원 메뉴 1개와 1,000원 2+1 메뉴 3개의 응답 `subtotal=7000`, `discount=1000`, `expectedTotal=6000` 및 행사명; 수량 0~6, 무료 행사 3개와 유료 행사 3개 혼합, 기존 2개 후 1개 및 기존 3개 후 2개/3개 추가, 신규 테이블, 회차 불일치, 잘못된 메뉴·옵션·수량·무료 토글 값, 클라이언트 가격 무시. 실제 POS 주문 API 저장 후 주문 소계 7,000, 행사 이벤트 1,000 및 회차 금액 6,000을 예상값과 비교했다. 무료·유료 혼합 주문도 예상 및 확정 회차 총액을 비교했다. 미리보기 전후 해당 회차의 주문 건수와 행사 이벤트 불변, 신규 테이블에 회차가 생성되지 않음은 확인했다. 결제·매출·조리상태 등 다른 데이터의 호출 전후 비교는 미실행이다.

기존 전체 통합 스크립트는 여러 행사·결제 회귀 후 Node 22 strip-only에서 기존 `kds-server.ts` parameter property import 오류로 종료됐으나 합성 데이터 정리는 성공했다. 새 제한 실행은 정상 종료했다. 단위 테스트 9건, TypeScript, 변경 테스트 ESLint 통과. 옵션 포함 무료 품목, 권한 없는 직원, 종료 회차, 조회 전후 전체 데이터 불변, 잔여 전체 회귀는 미검증으로 유지하므로 단계 완료 처리하지 않는다. 다음 위치: 누락된 실제 API/DB 보호 사례를 격리 TEST 환경에서 검증한 다음 5-D-3a-2 화면 연결을 진행한다. 운영 데이터 및 DB 구조 변경, 배포, 커밋, 서버 재시작은 하지 않았다.

### 5-D-3a-1a 구현 기록

IN_PROGRESS: 확정된 기존 무료 제공 정책에 따라 직원이 지정한 `isComplimentary`를 기존 주문과 동일하게 처리한다. 직원 인증 및 POS 사용 가능 검증을 사용하는 `POST /api/pos/promotion-preview`를 추가했다. 테이블과 열린 회차를 일치시킨 뒤 반복 읽기 읽기 전용 트랜잭션에서 실제 주문과 공통으로 분리한 메뉴·옵션·구성품 가격 검증을 수행하고 `previewOrderPromotions`로 신규 할인만 조회한다. 무료 품목은 단가 0이며 행사 계산에서 제외한다. 응답은 subtotal, discount, expectedTotal, discounts, byLine, unassigned를 포함한다. 해당 API에서 주문·회차·할인 이벤트는 생성하지 않는다. UI 연결은 수행하지 않았다.

검증 PASS: 기존 행사 엔진·할인 귀속 및 주문 입력 검사 단위 테스트 9건, TypeScript, 변경 파일 ESLint. TEST DB 통합 스크립트에 7,000→6,000원, 무료 행사 품목, 미인증 및 회차 불일치 검증을 추가했으나 이번 환경에서 실제 API와 DB 테스트를 실행하지 못했다. 실제 주문 저장과의 비교, 실제 API 권한 거부, 누적 주문 및 DB 불변은 미검증이며 완료 기준 미충족으로 IN_PROGRESS를 유지한다. 다음은 TEST DB에 연결된 안전한 서버에서 통합 테스트와 실제 할인 비교를 수행한 후 5-D-3a-2 화면 연결이다.

추가 확인: 로컬 서버의 DB 확인 응답은 `TDK_POS_TEST`, 미인증 미리보기 요청은 HTTP 401이었다. 다만 테스트 실행기의 TEST DB 직접 연결이 `EACCES`로 거부되어 격리 fixture와 정리 절차를 검증할 수 없었으며 인증된 API 응답은 확인하지 못했다. `git diff --check` 통과.

별도 보안 검토: 기존 주문 서버는 직원이 지정한 무료 제공 대상과 수량을 별도로 제한하지 않는다. 이번 단계는 사용자가 확정한 기존 정책을 유지하며 이 정책의 권한 및 감사 적절성은 별도 검토 항목이다.

### 5-D-3a-1 기존 중단 기록

BLOCKED: 요청서의 기존 서버 무료 제공 대상 및 수량 검증을 재사용할 수 있는지 확인했다. `src/app/api/table-sessions/[sessionId]/orders/route.ts`의 `parseRequestedItems`는 `isComplimentary`의 불리언 형식만 확인하며, 주문 저장 시 요청 값이 참이면 메뉴와 수량에 대한 무료 제공 자격 확인 없이 단가를 0으로 처리하고 SERVICE 품목으로 저장한다. POS 메뉴 선택 화면에는 일반적인 무료 토글도 있다. 따라서 메뉴 및 수량의 서버 무료 제공 검증이 이미 존재한다는 전제와 실제 구현이 일치하지 않는다. 요청의 무료 제공 조건 검증을 추가하면 기존 주문 정책 변경 금지 조건과 충돌하고, 검증 없이 요청 값을 신뢰하면 이번 API의 무료 제공 검증 요구사항을 충족하지 못한다. API를 추가하거나 주문 정책을 변경하지 않았다.

다음 시작 위치: 무료 토글의 승인된 대상과 수량 정책 및 서버 적용 범위를 확정한 뒤, 실제 주문 저장과 읽기 전용 미리보기에서 공통으로 검증할 수 있는 경로를 구성한다. 기존 직원 인증, 테이블·회차 연결, 메뉴·옵션 가격과 행사 계산을 확인하여 신규 API 및 TEST DB 회귀를 수행한다. API·가격·무료 제공·누적 할인·DB 불변 및 실제 주문 비교 검증은 모두 미실행이다. 5-D-3a-2 화면 연결은 시작하지 않았다.

### 5-D-3a POS 직접 주문 장바구니 예상 행사 할인 — 2026-12-09

IN_PROGRESS: `PendingCartRows`에 기존 품목 열과 동일한 그리드로 상품별 행사명과 할인액을 표시할 수 있는 선택적 입력을 추가했다. 아직 화면에서 이 입력을 전달하지 않으므로 예상 할인은 실제로 표시되지 않는다. 기존 `previewOrderPromotions`는 재사용할 수 있으나 POS 직접 주문은 서버에서 메뉴·옵션 가격 및 무료 제공을 다시 검증하므로, 클라이언트 가격을 그대로 받아 미리보기에 사용하는 방식으로 연결하지 않았다.

검증 PASS: 행사 엔진·할인 귀속 단위 테스트 8건, TypeScript, `PendingCartRows.tsx` ESLint. 기존 테스트는 신규 POS 조회 경로를 검증하지 않는다. 실제 POS 화면 및 TEST DB 주문, 7,000원→6,000원, 옵션·무료 제공·추가 주문 누적 할인, 빠른 수량 변경 및 테이블 전환은 미검증이다.

다음 시작 위치: `src/app/api/table-sessions/[sessionId]/orders/route.ts`의 메뉴·옵션 검증 및 실제 할인 계산과 일치하는 직원 인증 기반 읽기 전용 미리보기 경로를 구현하고 신규 테이블과 활성 회차를 검증한다. `OrderSummaryPanel.tsx`에서 장바구니/테이블/기존 주문 변경에 따라 최신 응답만 반영하고 `PendingCartRows` 및 주문 예정 금액에 연결한다. 이후 수량·테이블 전환 회귀와 격리 TEST DB의 실제 주문/할인 이벤트 비교가 필요하다. 기존 미검증 기록은 유지한다.

### TDKPOS 주문예정 탭 문구 정리 — 2026-12-09

PASS: POS 왼쪽 첫 탭의 표시 이름을 `주문예정`에서 `장바구니`로 변경했다. 본문 상단의 `장바구니` 제목과 `장바구니 비우기` 버튼 행을 통째로 제거해 해당 행의 테두리·높이·여백도 남기지 않았다. 품목 목록과 주문 예정 금액은 기존 컨테이너 및 정렬을 유지한다. 하단 왼쪽 버튼은 `취소`에서 `비우기`로 바꾸고 기존 `requestClearCart` 핸들러를 그대로 연결했다. 하단 오른쪽 `주문`과 내부 탭 키 `pending`, 주문 제출 및 비우기 동작은 변경하지 않았다. 주문합계·주문상세·주방알림의 명칭과 구조는 변경하지 않았다.

검증 PASS: TypeScript `tsc --noEmit`, `OrderSummaryPanel.tsx` ESLint, `git diff --check`. 실제 POS 화면에서 여백 및 버튼 터치 동작은 확인하지 않아 미검증이다. 핸들러 연결은 코드에서 확인했다. DB/API/주문 처리 변경, NAS 배포, 커밋/푸시는 하지 않았다.

수정 파일: `src/app/pos/OrderSummaryPanel.tsx`, `PLANS.md`.

## TDKHOS 단계별 개발 계획

| 단계 | 작업 | 상태 |
| --- | --- | --- |
| HOS-1A | 테이블 번호 및 방문 인원 표시 개선 | IN_PROGRESS |
| HOS-1B-1 | 실제 상품별 할인 귀속 연결 | TODO |
| HOS-1B-2 | 상품별 할인 및 주문금액 화면 연결 | TODO |
| HOS-1C | 주문취소 모드 UI 및 상품별 삭제 | TODO |
| HOS-1D-1 | 전체 주문취소 서버 기능 및 직원 기록 | TODO |
| HOS-1D-2 | 전체 주문취소 화면 연결 | TODO |
| HOS-1E | 최종 통합 및 실제 화면 검증 | TODO |

### HOS-1A — 테이블 번호 및 방문 인원 표시 개선 (2026-12-09)

IN_PROGRESS: `HosHome.tsx` 주문내역 헤더에서 테이블 숫자를 주문내역 제목과 같은 `text-2xl`로 표시하고, `No.`는 기존 `text-xs`·회색을 유지하도록 분리했다. 방문 인원은 HOS 전용 `formatHosPeopleCount`로 `성인2`, `성인2.아동1`, `아동2`처럼 표시하며 0인 항목과 전체 0/0은 숨긴다. 포맷터는 입력값 null을 숫자 0으로 바꾸지 않는다. 기존 `resolveHosPeopleCount`의 직원 등록 및 찌개 주문 기본값 우선순위, 인원 입력·수정 경로는 변경하지 않았다. 공통 POS/QR 인원 표시 함수와 QR 승인대기 화면도 수정하지 않았다.

검증 PASS: 방문 인원 라벨 및 기존 우선순위 단위 테스트 6건, TypeScript `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. HOS 실제 브라우저의 좁은 화면/테이블 번호 정렬 및 기존 인원 입력·수정 UI 회귀는 확인하지 않아 미검증으로 유지한다. DB 및 API 데이터는 변경하지 않았고, NAS 배포·커밋·푸시는 하지 않았다. 화면 확인 전까지 HOS-1A는 IN_PROGRESS이며 HOS-1B-1은 시작하지 않았다.

### HOS-1B-1 — 실제 상품별 할인 귀속 연결 (2026-12-09)

IN_PROGRESS: HOS 테이블 조회 API에 `confirmedDiscounts.byItem` (eventId, orderItemId, orderId, menuId, promotionId, name, amount), `confirmedDiscounts.unassigned` (promotionId, name, amount), `confirmedDiscounts.sessionDiscounts` (id, sessionId, name, amount)를 추가했다. 기존 `promotionDiscount`는 유지한다. 공통 `readSessionPromotionSummary`의 확정 snapshot과 `posConfirmedPromotionDisplay`의 단일 품목·주문 ID 검증을 활용하며, 불명확한 행사 할인은 별도 항목으로 남긴다. 회차 수동 할인은 별도로 조회한다. 확정 행사 allocation에 원본 eventId를 추가했으며 할인 계산 및 저장은 변경하지 않았다.

검증: POS 확정 할인 귀속·QR 귀속·HOS 인원 단위 테스트 10건, TypeScript 및 변경 파일 ESLint 통과. 실제 HOS 인증 API 및 TEST DB 조회, 신규 HOS 경로 회귀 테스트, 취소·추가 주문·옵션·무료 품목의 실제 데이터 검증, 24,000→23,000/22,000원, 전체 할인과 실제 결제금액의 일치는 미검증이다. HOS 기존 promotionDiscount는 수동 회차 할인과 별도이며 기존 화면의 금액 정의와 공통 조회 합계가 일치하는지 추가 확인이 필요하다. 행사·주문 및 수동 할인 조회가 같은 트랜잭션에 있지 않아 동시 변경 시 일관성도 확인이 필요하다. 따라서 완료 처리하지 않는다.

다음 시작 위치: 인증된 TEST 전용 격리 HOS 조회 테스트를 구성해 실제 행사 이벤트와 회차 수동 할인, 취소 및 합산 금액을 확인하고 조회 시점의 일관성과 빈 회차 응답을 정리한다. 기존 HOS-1A 실제 화면, Node 22 KDS 오류 및 다른 미검증 항목을 유지한다. HOS-1B-2 화면 작업은 시작하지 않았다.

### HOS-1B-1a — 실제 할인 귀속 및 금액 일치 검증 (2026-12-09)

IN_PROGRESS: 기존 테스트 서버 `/api/db-test`와 통합 스크립트의 직접 연결이 `TDK_POS_TEST`임을 확인했다. 격리 fixture 및 기존 정상 HOS 직원 인증으로 실제 HOS 테이블 조회 API를 호출했다. 24,000원 합성 주문에서 행사 1,000원이 해당 품목 ID·주문 ID·메뉴 ID·행사 event ID와 이름으로 `byItem`에 반환되고 `unassigned`는 비었다. `promotionDiscount=1000`, 기존 결제 대상은 23,000원이었다. 합성 회차에 SNS 1,000원을 기록한 뒤 `sessionDiscounts=1000`, 결제 대상 22,000원을 확인했다. 행사 상품 3개 추가 시 행사 합계 2,000원, 추가 주문에서 1개 취소 시 1,000원 및 상품별·미귀속 합계 일치를 확인했다. 미인증 조회 401을 확인했다. 조회 전후 회차·주문·품목·옵션·행사·회차할인·취소·KDS·결제·checkout 등의 fixture 주요 행 전체 비교가 일치했다. 통합 스크립트는 합성 데이터 정리 트랜잭션 성공으로 종료했다. 실제 결제 완료는 검증하지 않았다.

서로 다른 연결에서 테이블·회차·행사·주문·수동 할인을 읽어 혼합 응답이 가능한 소스 구조를 확인해 `route.ts`의 모든 업무 조회를 하나의 읽기 전용 repeatable read 트랜잭션으로 묶었다. 제어된 동시 주문·취소·할인 변경 실험은 실행하지 않아 런타임 동시성 검증은 미완료다. 이벤트·옵션이 여러 개인 상품, 권한 없는 HOS 직원, 다양한 누적/취소 조합, 특정 상품 정률 행사 및 실제 HOS 화면은 미검증이다. 새 합성 금액 예시는 두부추가 대신 1,000원 별도 합성 메뉴를 사용했다. TEST DB 관련 사례는 기존 주문 API와 합성 회차 할인 행을 이용했다.

검증: `node tests/promotion-orders.integration.mjs --pos-preview-only` 통과 및 정리 완료, 기존 POS·QR 할인 귀속/HOS 인원 단위 테스트 10건, TypeScript 및 변경 파일 ESLint 통과. HOS-1B-1 및 HOS-1B-1a는 위 미검증 사항 때문에 IN_PROGRESS를 유지한다. 다음 시작 위치: 제어 가능한 두 연결로 조회 중 주문·취소·할인 변경의 일관성을 검증하고 남은 누적·취소·권한 사례를 보강한 뒤 HOS-1B-2를 진행한다. 기존 HOS-1A 화면 및 Node 22 KDS 미검증 사항은 유지한다.

### HOS-1B-1b — 동시 조회 일관성 및 잔여 서버 검증 (2026-12-09)

IN_PROGRESS: 기존 통합 스크립트의 서버 `/api/db-test`와 직접 `SELECT DATABASE()` 가드를 통해 TEST DB를 확인하고 기존 HOS 인증 fixture 및 안전한 정리 트랜잭션을 재사용했다. HOS 권한 없는 합성 직원에게 정상 HOS 세션·신뢰 토큰을 발급해 실제 조회 API 401과 주문정보 미반환을 확인했으며, 조회 전후 업무 데이터 snapshot은 일치했다. 추가 주문 2+1, 3+2, 3+3의 행사 할인은 각각 1,000원, 1,000원, 2,000원이었고 byItem+unassigned 및 결제 대상 금액과 일치했다. 취소 3→2, 6→5, 6→3, 3→0에서 행사 할인은 0, 1,000, 1,000, 0원이었고 동일하게 합계와 결제 대상을 확인했다. 전체 취소는 합성 직원 ID 및 PIN을 이용하여 기존 재인증 정책을 지켰다.

기존 시스템의 PERCENT 상품 행사 기능을 사용해 4,000원 합성 품목의 50% 행사 2,000원이 HOS byItem에 기록된 주문 ID·메뉴 ID·실제 행사명과 반환되고 결제 대상이 2,000원임을 확인했다. 첫 실행은 전체 취소의 기존 재인증 요청(401)에서 중단됐으며 합성 데이터 정리 성공 후 테스트에 합성 직원의 재인증을 연결해 재실행했다. 최종 통합 실행과 정리 성공, 기존 POS·QR/HOS 단위 테스트 10건, TypeScript 및 변경 테스트 ESLint 통과. 실제 결제 완료는 미검증이다.

소스상 활성 회차·주문·옵션·행사·수동 할인은 동일한 읽기 전용 repeatable read 트랜잭션의 `tx`를 사용하며 공통 행사 조회에도 같은 `tx`가 전달된다. 실제 결제 대상은 별도 API 조회다. 실제 HOS 요청의 스냅샷 형성 직후에 안전하게 대기시키는 기존 테스트 제어 지점을 찾지 못해 제어된 동시 추가 주문·취소·SNS 적용/해제 및 회차 전환은 실행하지 않았다. 이 부분은 소스 검사만으로 완료 처리하지 않는다. 상품 외 취소와 SNS 동시 취소 등 추가 조합도 미검증이다. HOS-1B-1, HOS-1B-1a 및 HOS-1B-1b는 IN_PROGRESS를 유지한다. 다음 시작 위치: 운영 API에 제어 엔드포인트를 추가하지 않는 격리 테스트 실행 방식으로 실제 조회의 스냅샷 형성과 외부 커밋 순서를 제어해 검증한다. HOS-1B-2와 기존 HOS-1A 화면 및 KDS 미검증 항목은 그대로 유지한다.

### HOS-1B-2 — 상품별 할인 및 주문금액 화면 연결 (2026-12-09)

IN_PROGRESS: `HosHome.tsx` 일반 주문내역에서 확정 할인 귀속의 주문·품목·메뉴 ID 및 행사 할인 합계를 확인한 경우 `byItem`을 상품 아래, `unassigned`를 주문금액 위에 실제 행사명과 빨간 금액으로 표시한다. 기존 행사 합계 행은 이 경우 제거하고 기존 주문금액 계산값 옆에 기존 상품합계 취소선을 표시한다. 취소 모드나 응답 누락·금액 불일치·회차 수동 할인이 있으면 기존 표시를 유지한다. 자동 갱신과 테이블 전환의 기존 요청 처리를 변경하지 않았다.

미완료: HOS 테이블 조회 응답은 수동 회차 할인 반영 전후의 서버 확정 합계와 실제 결제 대상을 제공하지 않는다. 이번 단계의 서버 조회 변경 금지와 임의 계산 금지에 따라 `sessionDiscounts` 표시 및 SNS 포함 24,000→22,000 UI는 연결하지 않았다. 기존 `orderAmount`는 회차 수동 할인을 반영하지 않으므로 이 경우 기존 화면이 결제 대상과 다를 수 있다. 새 상품별 표시도 서버의 확정 할인 전후 금액을 직접 제공받는 방식이 아니며, 기존 HOS 상품합계·행사 할인 계산을 이용한 제한적 연결이다. 인증된 실제 HOS 화면, 모바일 레이아웃, 취소/갱신 UI는 미검증이다. HOS-1B-1c 기록은 없으며 1b 제어된 동시성 실험 미완료 상태를 유지한다. HOS-1C 미착수.

검증: 신규 HOS 할인 표시 조건과 기존 할인 귀속·인원 테스트 11건, TypeScript, 변경 파일 ESLint 통과. TEST DB guard가 있는 `node tests/promotion-orders.integration.mjs --pos-preview-only`에서 기존 인증 HOS 할인 API 및 24,000→23,000/22,000 결제 대상, 누적·취소·정률·권한 테스트와 합성 데이터 정리 성공. 이 API 검증은 HOS 화면 표시 검증이 아니다. 다음 위치: 서버의 동일 스냅샷에서 신뢰할 수 있는 할인 전·후 금액 제공 및 HOS 호출부 연결 범위를 별도 확정한 후 회차 할인 표시와 실제 화면을 검증한다.

### HOS-1B-2a — 서버 확정 주문금액 제공 및 결제금액 일치 검증 (2026-12-09)

IN_PROGRESS: HOS 테이블 조회 API의 기존 읽기 전용 repeatable read 트랜잭션에서 회차별 주문 품목의 실제 수량·취소·무료 품목, 저장된 행사 및 회차 할인으로 금액 입력을 구성하고 POS 결제에서 사용하는 `summarizeSessionFinancials`를 재사용한다. `confirmedAmounts: { subtotal, promotionDiscount, sessionDiscountTotal, totalDiscount, finalTotal }` 숫자 필드를 추가했다. 할인 후 전체 금액이며 기결제 및 남은 결제 금액은 포함하지 않는다. 기존 `promotionDiscount` 및 할인 귀속 필드를 유지하며 화면은 변경하지 않았다.

인증된 TEST HOS API와 POS 결제 조회 비교: 할인 없음 24,000원, 행사만 24,000→23,000원, 행사+회차 24,000→22,000원, 회차만 24,000→23,000원 통과. 추가 주문·일부 및 전체 취소 사례, 조회 전후 관련 업무 데이터 snapshot 불변, 합성 데이터 정리 통과. 유료 옵션·무료 품목·옵션 혼합 및 부분결제 fixture에서 HOS 전체금액 6,300원, 결제 API 총액 6,300원과 남은 금액 5,800원을 확인했다. 기존 할인 귀속 등 단위 테스트 11건, TypeScript 및 변경 파일 ESLint 통과.

미검증 및 제한: POS 결제는 일행(groupId)에 속한 다른 테이블까지 결제 범위에 포함할 수 있지만 HOS 조회는 기존처럼 선택 테이블과 병합 원본 회차만 포함한다. 일행 및 병합 회차, 쿠폰·선결제, 회차 할인 해제, 다중 행사, 귀속 불명확 행사 및 빈 활성 회차의 실제 API 비교는 미검증이다. 이번 필드는 POS 결제의 남은 금액이 아니며 기결제를 반영하지 않는다. 1c 제어 동시성, HOS-1A 실제 화면, 기존 KDS 오류를 보존한다. 남은 범위 비교 및 금액 스코프 정의 전까지 이 단계는 IN_PROGRESS이고 HOS-1B-2b 및 HOS-1C는 시작하지 않았다.

### HOS-1B-2a-1 — 특수 회차 및 할인금액 검증 (2026-12-09)

IN_PROGRESS: 기존 격리 통합 테스트의 서버 `/api/db-test` 및 직접 `SELECT DATABASE()` 가드로 TDK_POS_TEST를 확인했다. 정상 POS/HOS 인증 fixture 및 실제 API로 두 테이블의 일행 연결 전·후·해제 후를 확인했다. 개별 HOS 금액은 24,000→23,000원과 34,000→33,000원이고 POS 일행 결제 총액은 58,000→56,000원이다. 주문의 회차 ID와 회차 할인 혼입이 없음을 확인했다. 별도 합성 두 회차의 정상 합석 API 실행 후 HOS 대상의 58,000원·행사 1,000원·회차 할인 1,000원·최종 56,000원이 POS 결제 총액과 같고 주문 ID 중복이 없음을 확인했다. 병합 회차 부분결제 500원 후 HOS 전체 56,000원과 POS 잔액 55,500원을 확인했다. 정상 회차 할인 API로 금액 할인 적용 및 해제 후 HOS 금액 및 sessionDiscounts 반영을 확인했다. 합성 쿠폰 고객의 정상 PAY_CUSTOMER와 CANCEL_PAYMENT에서 쿠폰은 주문 할인이 아닌 결제 수단으로 처리되어 HOS 주문 총액 22,000원은 유지하고 POS 잔액은 22,000→7,000→22,000원으로 변경됨을 확인했다. 각 대상 HOS 조회 전후 fixture 업무 데이터 snapshot은 일치했다.

첫 쿠폰 취소 검증은 테스트 정리 시 customer_prepaid_ledger 자기 참조 역전표 외래키로 전체 정리 트랜잭션이 롤백됐다. 해당 실패 실행 tag `ZZP3ae6d3b6a4a`의 합성 직원 576/577, 테이블 4232~4253, 메뉴 1416~1420, 고객 107, 합석 4904→4903 등 소유 관계를 TEST에서 확인하고 원본 테스트의 정확한 ID 기반 정리 절차에 역전표 우선 삭제 순서를 적용해 별도로 복구했다. 직원·테이블·메뉴·고객·합석 ID 0건을 재조회했다. 기존 시재 50과 직원 544는 변경하지 않았다. 테스트 정리 코드를 수정한 후 전체 제한 통합 테스트 재실행 및 정리 성공.

검증 PASS: 제한 HOS/POS 통합 테스트, 할인·인원 단위 테스트 11건, TypeScript, 변경 파일 ESLint, git diff --check. 제품 코드 및 confirmedAmounts 구조는 변경하지 않았다. 미검증: SNS 전용 실제 적용·해제, 쿠폰과 회차 할인 동시 적용/중복 보호, 일행 내 추가 주문·취소와 부분결제, 원본 테이블 직접 조회, 원본 할인 귀속 및 다중 원본 합석, 제어된 동시 조회와 실제 결제 완료, 실제 HOS 화면이다. 금액 할인 API 해제는 SNS 정책 검증으로 간주하지 않는다. 따라서 HOS-1B-2a와 2a-1은 IN_PROGRESS 유지. 다음 HOS-1B-2b는 `confirmedAmounts`의 subtotal/promotionDiscount/sessionDiscountTotal/totalDiscount/finalTotal과 `confirmedDiscounts`의 byItem/unassigned/sessionDiscounts를 사용하되 위 미검증 범위를 유지한다. HOS-1E에서 제어된 동시 조회 및 실제 결제 완료 통합 검증을 수행한다. HOS-1B-2b 및 HOS-1C 미착수.

### HOS-1B-2b — 회차 할인 및 최종 주문금액 화면 연결 (2026-12-09)

IN_PROGRESS: `HosHome.tsx` 일반 주문내역이 같은 응답의 `confirmedAmounts.subtotal` 및 `finalTotal`을 표시하고 할인 시 서버 subtotal에 취소선을 적용한다. 기존 `byItem` 상품별 할인과 `unassigned` 별도 할인에 `sessionDiscounts` 회차 할인 행을 추가했다. 행사·회차 할인 합계, 품목/주문/메뉴 ID, 중복 ID를 검사하고 실패하면 할인 상세를 숨기되 유효한 서버 최종금액은 유지한다. 서버 금액 누락 또는 금액 필드 오류 시 확인 불가를 표시한다. 쿠폰 및 부분결제는 주문할인으로 계산하지 않으며 기존 취소 모드 표시와 수량 계산, 테이블별 요청 버전 검사를 유지한다. API 및 서버 계산은 변경하지 않았다.

검증 PASS: HOS 할인 표시 조건, 인원 및 POS/QR 할인 귀속 단위 테스트 12건, TypeScript, 변경 파일 ESLint, TEST DB 서버·직접 연결 가드와 인증 HOS/POS API 통합 테스트 및 합성 데이터 정리, git diff --check. API 통합 테스트에서 일반/회차 할인, 부분결제, 쿠폰, 일행/병합 금액을 확인했지만 브라우저 렌더링 검증은 아니다. 정상 인증된 실제 HOS 화면 및 모바일 배치, 할인 적용/해제 및 테이블·회차 전환 화면 실측은 실행하지 않아 미검증으로 유지한다. 기존 HOS-1A 실화면, HOS-1B-1c 제어 동시성, SNS 전용 해제, 일행 추가·취소, 병합 원본 귀속 및 다중 원본, 쿠폰·회차 할인 동시 적용, 실제 결제 완료, POS/QR/KDS 기존 미검증 항목은 유지하며 HOS-1E에서 검증한다. HOS-1C는 시작하지 않았다.

### HOS-1C — 주문취소 모드 UI 및 상품별 전체 취소 (2026-12-09)

IN_PROGRESS: `HosHome.tsx` 취소 모드에서 옵션을 기본 숨김 처리하고 메뉴명·수량 조절·쓰레기통·금액의 공통 열을 사용한다. 동일 메뉴명이 여러 행에 있고 옵션이 있는 경우에만 접힌 `옵션 확인`을 제공하여 터치에서도 식별할 수 있다. 수량 버튼은 연회색, 쓰레기통은 연분홍/빨간색이며 각 품목 ID의 기존 남길 수량 draft를 0으로 지정한다. 감소로 0이 된 경우에도 행을 숨기고 draft는 유지한다. 전체가 숨겨져도 빈 목록과 변경 철회를 제공하며, 철회는 draft를 비우고 일반 모드로 복원한다. 기존 취소 적용 API 및 재인증 서버 정책을 변경하지 않았다. 임시 취소의 할인 전 상품금액은 별도 표시하고 확정 금액과 구분한다. 실제 할인 재계산 및 취소 확정은 기존 서버가 처리한다.

검증 PASS: HOS 취소 수량 및 초안·할인 표시·인원 단위 테스트 13건, TypeScript, 변경 파일 ESLint, TEST DB guard 및 기존 인증 API 통합 테스트의 취소·행사 재계산 및 합성 데이터 정리. 해당 통합 테스트는 HOS 신규 UI 클릭 및 실제 HOS 재인증 경로를 검증하지 않는다. 실제 모바일 HOS 화면에서 행 숨김·철회·동일 메뉴 옵션 구분·취소 확정, 연결 품목 및 외부 변경 경합은 미검증으로 유지한다. 기존 1A 화면, 1B-2b 화면, 동시 조회 및 이전 POS/QR/KDS 미검증 사항을 유지하며 HOS-1D-1은 시작하지 않았다.

### HOS-1D-1 — 전체 주문취소 서버 기능 및 로그인 직원 기록 (2026-12-09)

IN_PROGRESS: 기존 경로는 `POST /api/order-items/cancellations/batch`이며 `currentSessionId`, 품목 ID·수량, 사유를 받아 세션과 품목을 잠근 뒤 기존 취소 이력을 기록한다. HOS 전체 취소 화면의 `cancelAllExistingOrders`는 조회된 품목을 전량 취소 요청으로 바꿔 이 API를 사용한다. `getCurrentHosStaff`는 활성 HOS 직원·당일 세션·프로그램 신뢰를 검증한다. 그러나 전체 취소 전용 권한 검사는 찾지 못했고 `shouldRequireCancellationPin(true, "HOS")`은 현재 false다. 이는 기존 PLANS HOS 기록의 전체 취소 PIN 재확인 설명 및 이번 요구의 별도 전체 취소 권한 확인 조건과 충돌한다. 세션 인증만을 새 전체 취소 권한으로 해석하지 않았다.

기존 배치 API는 공용 POS 로그인 모드에서 HOS 요청이어도 `cancelledByStaffId`에 공용 직원 ID를 우선 설정할 수 있어 현재 로그인 HOS 직원 기록을 보장하지 않는다. 또한 결제 완료 보호 `assertNoCompletedTakeoutPayment`는 포장 결제 완료에 한정되어 있고 매장 부분결제·쿠폰의 전체 취소 보호를 이 경로에서 확인하지 못했다. 요청 품목은 회차/일행 접근을 검사하나 현재 선택 테이블과 전체 대상 스냅샷을 검증하는 별도 API는 없다. 따라서 로그인 기반 새 전체 취소 API를 추가하거나 인증 정책을 완화하지 않았다. 결제 보호·일행 격리·스냅샷·권한 및 직원 기록을 함께 보장하는 정책과 기존 경로의 동작 기준 확정이 필요하다.

정적 검증: 기존 취소 인증 단위 테스트 3건 통과(현 코드상 HOS 전체 PIN 생략, POS 전체 PIN 요구), `git diff --check` 통과. 실제 TEST API/DB 취소·KDS·할인·부분결제·동시성 및 롤백 검증은 수행하지 않았다. 기존 미검증 및 HOS-1C 실제 화면 검증을 보존한다. 다음 시작 위치: 전체 취소 권한의 실제 서버 기준 및 PIN 재인증 정책을 명확히 하고, HOS 인증 직원 기록과 매장 결제 보호·스냅샷 검증을 기존 트랜잭션에 안전하게 설계한 뒤 TEST 합성 데이터로 검증한다. HOS-1D-2 미착수.

### HOS-1D-1a — 전체 취소 권한 및 로그인 직원 식별 (2026-12-09)

IN_PROGRESS: 사용자 확정 정책은 활성 상태이고 개인 로그인 및 유효 HOS 세션과 HOS 사용 권한이 있는 모든 직원에게 전체 취소 인증을 허용하며 관리자 권한이나 ID·PIN 재입력을 요구하지 않는다. 과거 HOS 전체 취소 PIN 재확인 기록은 삭제하지 않고 이 확정 정책으로 대체한다. 전체 취소 확인창 1회는 HOS-1D-2 대상이다.

`getHosFullCancellationActor()`를 서버 전용 함수로 추가했다. 입력 없이 기존 `getCurrentHosStaff()`의 서버 검증 결과만 사용해 `{ staffId, source: "HOS" }` 또는 null을 반환하며 POS 공용 직원, 헤더 및 클라이언트 직원 ID는 참조하지 않는다. 기존 인증 함수는 활성 HOS 권한·유효 HOS 세션·신뢰 토큰·직원 상태를 확인한다. 인증 성공은 회차·취소 범위·결제 보호 검증이 아니다. 기존 배치 API는 변경하지 않았으며 POS 공용 모드의 기존 취소자 기록 문제도 아직 남는다. 다음 1D-1b에서 실제 취소 경로에 이 함수를 연결하고 HOS 직원 ID를 `order_item_cancellations.cancelled_by_staff_id`와 품목 취소자 필드에 전달해야 한다.

다음 단계 결제 보호: 미결제 회차만 정상 취소, 부분결제·쿠폰 결제는 기존 정상 결제 취소 절차 선행, 결제완료·checkout 완료·종료 회차 차단. 선택 테이블, 활성 회차, 확정 취소 대상 snapshot, 일행·병합 범위를 동일 트랜잭션에서 검증해야 한다. 1D-1c에서 실제 직원 이력·할인·KDS·경쟁 및 롤백을 검증한다. 1D-1b/1c, 1D-2 확인창/아이콘, 1E 실제 화면 검증은 미착수다.

검증: 모의 HOS 인증 결과를 이용한 신규 함수 테스트 2건 및 기존 POS/HOS 취소 인증 테스트 3건, TypeScript와 변경 파일 ESLint 통과. 실제 DB 기반 직원의 활성/권한 변경·세션 만료·위조 인증 및 공용 POS와 HOS 동시 쿠키 충돌에 대해 신규 함수가 연결된 HTTP 경로는 아직 없으므로 검증하지 않았다. 실제 취소 기록 및 TEST DB 변경도 수행하지 않았다. 기존 1C 화면, 1B 동시성 및 다른 미검증 항목은 유지한다. 실제 직원 인증 경로와 다음 API 연결 전까지 단계 완료로 표시하지 않는다.

### HOS-1D-1b — 전체 주문취소 전용 API 및 결제 보호 (2026-12-09)

IN_PROGRESS: 기존 배치 취소 경로에서 `X-TDK-Program: HOS`와 서버 검증된 HOS 세션이 모두 있을 때 POS 공용 로그인 설정과 무관하게 HOS 직원 ID를 취소자로 선택하도록 수정했다. POS 요청의 공용/개인 직원 선택 및 기존 재인증 조건은 유지한다. 선택 함수를 추가하여 HOS 세션이 없을 때 공용 직원으로 대체하지 않는 경우를 포함해 단위 테스트했다. 실제 HTTP 공용 모드와 HOS 동시 인증 및 취소 이력 검증은 아직 미실행이다.

신규 전체 취소 전용 API는 아직 구현하지 않았다. 기존 취소 업무 처리는 route 내부 트랜잭션에 결합돼 있으며, 매장 부분결제·쿠폰 보호와 전체 snapshot 검증이 없다. POS 결제는 테이블과 회차를 잠그고, POS 주문은 회차를 잠그므로 같은 잠금 순서로 결제 상태 검사와 전체 취소를 한 트랜잭션에 묶는 공통 업무 함수 분리가 필요하다. 기존 HOS 배치 경로를 통해 해당 결제 보호를 우회할 가능성도 남아 있으므로 안전하게 완료됐다고 판단하지 않는다. 전체 취소 API 호출 형식, 직원 이력·결제 보호·병합/일행·경쟁 테스트는 미완료다. 기존 1D-1a의 인증 모의 테스트는 유지하며 실제 인증 검증은 미완료다. 1D-1c 상세 검증과 1D-2 UI는 시작하지 않았다.

검증: 취소 인증·직원 선택 단위 테스트 6건, TypeScript, 변경 파일 ESLint 통과. 실제 TEST DB 변경 테스트는 이번 실행에서 수행하지 않았다. 다음 시작 위치: `src/app/api/order-items/cancellations/batch/route.ts`의 트랜잭션 본문을 기존 POS/HOS 동작이 유지되는 공통 함수로 분리하고, 서버 검증된 HOS actor와 동일 잠금 내 테이블/회차·스냅샷·결제 보호를 결합한다. 기존 배치 우회도 같은 보호에서 처리한 후 합성 TEST DB로 인증·직원 이력·결제·경쟁 및 정리를 검증한다.

### HOS-1D-1b-1 — 기존 배치 취소 업무 공통 함수 분리 (2026-12-09)

IN_PROGRESS: 기존 `POST /api/order-items/cancellations/batch`의 실제 업무를 서버 전용 `src/lib/order-cancellation-service.ts`의 `executeBatchOrderCancellation(tx, input)`으로 이동하고 기존 API에서 호출하도록 연결했다. `input`은 검증된 normalized/componentUpdates/allIds/currentSessionId/reason/detail 및 서버 인증 콜백을 받으며 결과는 기존 `reauth`·`isFullOrderCancellation`이다. PIN 재인증과 실제 직원 선택은 API 콜백에 남겨 이전과 같은 트랜잭션 처리 지점에서 실행한다. 요청/응답, `read committed` 트랜잭션, 회차·품목 잠금 순서, 품목/연결 구성품·재고·취소 이력·주문 금액 및 기존 checkout 처리 순서를 유지했다. 기존 코드에 없는 별도 할인·KDS·회차 종료 처리나 신규 결제 보호는 추가하지 않았다.

실제 TEST DB의 직접 연결 및 서버 DB 확인 가드가 있는 기존 `--pos-preview-only` 통합 테스트를 분리 전과 후 각각 실행하여 성공 및 합성 데이터 정리를 확인했다. 분리 후 합성 HOS 직원의 실제 API 요청으로 2+1 대상 3개 중 1개 취소 후 행사 할인 0·결제 대상 12,000원, 나머지 품목 전체 취소 및 취소 이력 직원 ID를 확인했다. 수량 초과와 이미 취소된 품목 요청은 409이며 업무 snapshot 불변을 확인했다. 기존 POS 전체 취소의 PIN 및 행사·수량 회귀 테스트도 통과했다. POS 공용 모드에서 HOS 직원 식별의 실제 HTTP 검증은 미실행이며, 단위 테스트 6건, TypeScript, 변경 파일 ESLint 통과. 실제 HOS 화면 및 KDS 작업 상태별 검증은 미검증이다.

결제 보호 위치: API의 `db.transaction`에서 서비스에 tx를 전달한다. 서비스 시작의 `lockOrderItemSessions`가 관련 회차를 잠그고 품목을 ID 순으로 잠근 뒤 현재 회차·품목을 확인한다. 첫 쓰기는 인증 콜백 이후 구성품 업데이트 또는 취소 이력 INSERT다. POS 결제 `currentBill`은 `billScope`에서 테이블 행 이후 활성 회차를 `FOR UPDATE` 잠그며, POS 주문은 회차를 잠근다. 현재 취소는 테이블 행 잠금을 선행하지 않고 포장 완료 결제만 검사하므로 매장 부분결제·쿠폰 보호 및 경합 안전성이 해결된 것은 아니다. 다음 1D-1b-2에서 실제 결제·checkout·쿠폰과 공통 잠금 순서를 확인하고 같은 트랜잭션 내 보호를 설계한다. 본 단계에서는 결제 보호와 신규 전체 취소 API를 추가하지 않았다. 이전 HOS 단계 미검증 사항과 Node 22 KDS 오류를 보존한다.

### HOS-1D-1b-2 — 결제 보호 및 공통 트랜잭션 개선 (2026-12-09)

IN_PROGRESS: 기존 배치 취소 공통 서비스에서 기존 전체 취소 판단과 재인증 직후, 최초 업무 쓰기 전에 같은 `read committed` 트랜잭션의 `assertNoActiveCancellationPayment`를 호출한다. 회차에 귀속된 PENDING/APPROVED 결제, 품목에 연결된 PAID 또는 완료 checkout, 할당 없는 과거 PENDING/APPROVED 결제는 전체 취소를 거부한다. CANCELLED/REFUNDED 결제는 활성 결제로 취급하지 않는다. 신규 전체 취소 API나 환불은 만들지 않았다.

TEST DB 서버/직접 연결 가드가 있는 기존 통합 스크립트에서 인증된 HOS API로 현금 부분결제 후 전체 취소 거부, 부분 취소 허용 후 마지막 품목 취소 거부, 기존 결제 취소 후 전체 취소 허용, 카드 부분결제 및 쿠폰 결제 후 전체 취소 거부를 확인했다. 차단 전후 해당 합성 회차 업무 snapshot 비교 및 전체 통합 데이터 정리 성공. 기존 HOS 직원 이력·할인·일행/합석 조회와 POS 회귀도 통과했다. 취소 인증 단위 테스트 6건, TypeScript, 변경 파일 ESLint, git diff --check 통과.

미완료: 취소는 여전히 회차→품목 잠금, 결제는 테이블→회차 잠금으로 공통 잠금 순서가 확보되지 않았다. 양쪽 모두 회차를 잠그지만 일행·합석의 다중 회차 잠금 순서, 결제 선행/취소 선행/결제 롤백의 제어된 실제 동시성은 검증하지 않아 완전한 상호 배제 및 데드락 안전성을 주장할 수 없다. 기존 전체 취소 판단은 대상 물리 회차별 기존 로직이므로 다중 회차 및 연결 품목의 전체 범위 보호, 완료 checkout·결제 진행 상태·일행 귀속의 실제 검증도 남는다. 부분 취소 후 남은 결제액이 주문액을 초과할 때의 기존 정책도 미확정이다. 따라서 보호 우회가 모두 해결됐다고 보지 않으며 1D-1b-3은 시작하지 않는다. 다음 시작 위치: 결제/주문/취소/QR/합석의 잠금 순서 및 범위를 정리하고 실제 제어 동시성·다중 회차 결제 귀속을 검증해 공통 잠금 및 기존 전체 취소 판정을 보완한다. 기존 HOS 화면·동시성 및 POS/QR/KDS 미검증 기록은 유지한다.

### HOS-1D-1b-2a — 결제·취소 공통 잠금 및 실제 동시성 보호 (2026-12-09)

IN_PROGRESS: 기존 `executeBatchOrderCancellation`에서 품목/취소 이력/주문 금액의 잠정 변경 후 커밋 전에 같은 회차 잠금과 read committed 트랜잭션에서 `assertCancellationDoesNotExceedPaid`를 호출한다. 기존 주문 품목 실수량과 취소, 무료 제공, 저장된 행사 이력의 `readSessionPromotionSummary`, 회차 할인 및 POS 공통 `summarizeSessionFinancials`로 물리 회차별 취소 후 금액을 구하고 승인된 결제 할당금액보다 작으면 오류를 던져 전체 트랜잭션을 롤백한다. PENDING 결제 및 할당 없는 기존 유효 결제는 안전하게 거부한다. 전체 취소 기존 결제 가드는 유지한다. 그룹 전체 결제액을 각 회차에 중복 반영하지 않으며 실제 회차별 할당금액을 사용한다. 결제·취소·할인 정책 및 UI 변경 없음.

실제 TEST DB 서버/직접 연결 가드가 있는 인증 HOS 배치 API와 합성 주문에서 2+1 행사 적용 주문의 부분취소 후 금액이 기결제액보다 큰 경우와 같은 경우 허용, 작은 경우 409 및 회차/주문/품목/옵션/행사/결제/KDS/취소/할인 snapshot 불변을 확인했다. 기존 현금·카드·쿠폰 전체 취소 차단, 결제 취소 후 전체 취소, 기존 할인·직원·일행/합석 조회 및 기존 통합 테스트 성공과 합성 데이터 정리 통과. 인증 단위 테스트 6건, TypeScript, 변경 파일 ESLint 통과.

핵심 미완료: 결제 테이블→회차, 취소 회차→품목의 잠금 순서는 변경하지 않았다. 공통 다중 테이블 잠금 및 잠금 후 관계 재검증, 결제 선행·취소 선행·각 롤백·일행/합석 경합의 제어된 독립 트랜잭션 동시성 실험은 미실행이다. 두 경로의 회차 잠금만으로 전체 순서/교착 안전성이 입증된 것은 아니다. 회차 할인·쿠폰 혼합 기결제 초과, 다중 일행·병합 및 과거 미할당 결제의 실제 HTTP 보호는 미검증이다. 따라서 1D-1b-2와 2a 모두 IN_PROGRESS로 유지하고 1D-1b-3은 시작하지 않는다. 다음 시작 위치: 결제/QR/주문/합석 잠금 획득 순서와 관계 변경을 포괄하는 공통 잠금 설계, 실제 제어된 경합 및 실패 롤백 검증. 기존 미검증 사항은 보존한다.

### HOS-1D-1b-2a-1 — 결제·취소 공통 잠금 구조 (2026-12-09)

공통 `src/lib/order-visit-lock.ts`의 `lockOrderVisits(tx, { tableIds?, sessionIds?, groupIds? })`에서 실제 활성 일행 회차와 활성 합석 양쪽의 연결 범위를 읽는다. 중복이 제거된 테이블 PK를 오름차순으로 모두 잠근 뒤 회차 PK를 오름차순으로 잠근다. 같은 READ COMMITTED 트랜잭션에서 테이블/회차 매핑, 활성 상태, 일행 및 병합 관계를 다시 읽고 변경되었으면 `OrderVisitScopeChanged`로 중단한다. 잠금 획득 뒤 발견한 새 범위에 잠금을 추가하지 않는다. 잠금 범위와 금액/취소 업무 범위는 각 기존 API의 정책을 따른다.

기존 POS `GET/POST /api/checkouts`의 `currentBill → billScope → lockOrderVisits`에 연결했다. 현금·카드·기타 수단·쿠폰 결제, 결제 취소, 절사, 완료에서 잠금 뒤 주문/결제 상태 및 기존 결제 버전을 확인한다. 완료 시 회차 잠금 이후 별도로 테이블을 잠그던 코드를 제거했다. 배치 취소는 `executeBatchOrderCancellation → lockOrderItemSessions → lockOrderVisits`로 진입한다. 품목의 회차 연결을 다시 확인한 뒤 기존 품목 잠금, 수량 검증, 인증, 결제 보호 및 취소를 같은 트랜잭션에서 실행한다. POS 개별 품목 수정/취소 또한 기존 `lockOrderItemSessions` 호출을 통해 공유한다. 기존 결제/취소 정책과 금액 보호 함수는 유지했다.

관련 쓰기 경로인 일행 생성/해제·일행 고객 지정, 합석/분리, 테이블 이동, 주문 복사, 회차 종료/할인, POS/HOS 고객 연결, 기존 테이블 취소에 동일 범위 잠금을 연결했다. 특히 합석 분리와 주문 복사에서 회차 이후 테이블을 잠그던 순서를 제거했다. QR 최초 주문 승인에서 새 회차가 필요할 수 있으면 시재 확인에 사용하는 업무 잠금을 테이블보다 먼저 잡는다. 기존 회차가 잠금 대기 중 닫힌 경우에는 다시 확인하도록 응답한다. 기존 단일 테이블 QR 승인 및 새 회차 시작은 테이블/회차 순서를 사용하고, 회차 한 건에만 주문을 추가하는 POS/HOS 요청은 회차 이후 테이블 잠금을 요청하지 않는다. 완료 판매의 ADM 결제수단 정정은 결제 금액이나 회차 귀속을 바꾸지 않는 별도 업무다.

PASS — 공통 잠금 구현 및 이번 단계의 회귀 검증 완료. 단위 테스트 8건(기존 인증 6건과 다중 잠금 순서·잠금 범위 변경 2건), TypeScript, 변경 파일 ESLint, 공백 검사 통과. `node tests/promotion-orders.integration.mjs --pos-preview-only`에서 서버와 직접 연결이 TDK_POS_TEST임을 검사한 뒤 기존 정상·부분 취소, 현금/카드/쿠폰 결제 후 전체 취소 차단, 정상 결제 취소 후 주문 취소, 기결제액 초과 차단 시 업무 데이터 불변, 행사 재계산, HOS 직원 이력, POS 부분결제·결제 완료, 일행 양쪽 테이블에서 같은 POS 합산 금액 및 합석 결제 금액을 확인했다. 최종 실행 tag `ZZP399b09705bf`, 직원 596/597, 테이블 4468~4494, 메뉴 1476~1480, 일행 359, 합석 5145→5144, 쿠폰 고객 117을 포함한 테스트 데이터 정리 트랜잭션이 성공했다.

제어된 결제 우선/취소 우선 커밋과 양쪽 롤백, 다중 회차 경합은 HOS-1D-1b-2a-2 범위다. QR 최초 승인·시재 경합과 합석 분리·이동·복사의 변경된 잠금 경로는 이번 제한 HTTP 실행에 포함되지 않았다. 기존 미검증 항목을 보존하며 상위 1D-1b-2와 2a는 계속 IN_PROGRESS다. 다음 실험은 기존 각 API의 READ COMMITTED 트랜잭션에서 `POST /api/checkouts → currentBill → billScope → lockOrderVisits`, `POST /api/order-items/cancellations/batch → executeBatchOrderCancellation → lockOrderItemSessions → lockOrderVisits`의 잠금 대기와 커밋/롤백을 실제 독립 연결로 확인한다. 1D-1b-3은 미착수다.

### HOS-1D-1b-2a-2 — 제어된 결제·취소 동시성 (2026-12-09)

PASS. `node --experimental-transform-types tests/promotion-orders.integration.mjs --controlled-payment-cancellation`의 A~G 실험을 통과했다. 기존 TEST 서버 `/api/db-test`와 직접 연결의 `SELECT DATABASE()`가 TDK_POS_TEST임을 검증했다. 첫 요청은 테스트 프로세스에서 실제 인증 쿠키를 사용해 제품 POST 핸들러와 READ COMMITTED 트랜잭션을 실행했다. 전용 DB 연결에서 실제 업무 쓰기가 끝난 뒤 커밋 또는 롤백을 제어했다. 두 번째 요청은 기존 TEST 서버의 인증된 HTTP로 실행했다. 결제는 `POST /api/checkouts → currentBill → billScope → lockOrderVisits`, 취소는 `POST /api/order-items/cancellations/batch → executeBatchOrderCancellation → lockOrderItemSessions → lockOrderVisits`에 진입했다. 범위 변경은 기존 일행 생성 `POST /api/table-sessions/party-groups`를 사용했다. 테스트 전용 제품 코드 및 인증 변경 없음.

기존 계정에 `PROCESS` 권한이 없어 InnoDB 잠금 그래프 대신 관측 연결의 정확한 합성 테이블 PK `FOR UPDATE NOWAIT` 충돌, 같은 계정 `PROCESSLIST`에서 독립 HTTP DB 연결이 실행 중인 동일 PK `FOR UPDATE`, InnoDB 현재 행 잠금 대기 수를 결합했다. 최종 실행 A~F에서 대기 수 0→1과 약 219~234ms 동안 진행 중이던 잠금 SQL을 확인한 뒤 첫 트랜잭션을 종료했다. 정상 업무 요청에서는 교착·잠금 시간 초과가 발생하지 않았다. `NOWAIT` 진단은 의도적으로 잠금 오류를 확인하며 C의 첫 결제 로그 500은 테스트가 주입한 롤백이다.

| 실험 | 실제 결과 |
| --- | --- |
| A 결제 커밋 | 승인 결제 500원과 checkout·회차 할당 유지. HOS 전체 취소 HTTP 409, 주문·행사·회차 할인·취소 이력·KDS·원장 불변. |
| B 전체 취소 커밋 | HOS 직원 이력 1건과 수량 3개 취소. 이전 결제 버전 요청 HTTP 409. 새 결제·checkout·이용 회차 없음. |
| C 결제 롤백 | 잠정 checkout 및 결제 ID의 잔존 행 없음. 대기 중인 HOS 취소 HTTP 200, 취소 이력 1건과 최종 금액 0원. |
| D 전체 취소 롤백 | 잠정 취소 ID의 잔존 행 없음. 기존 주문 수량·할인·KDS 작업 유지, 대기 결제 HTTP 200 및 500원 승인. |
| E 일행 범위 변경 | 일행 생성 커밋 후 기존 범위 결제 요청이 `OrderVisitScopeChanged`로 HTTP 409. 양쪽 주문·결제 데이터와 미결제 상태 유지, 일행 합산 3,500원. |
| F 중복 전체 취소 | 두 요청이 동일 잠금을 공유했다. 두 번째 HTTP 409, 수량 3개와 이력 1건 유지. 중복 행사 조정 없음. |
| G 독립 테이블 | 첫 테이블 취소가 커밋 전인 동안 별도 테이블 결제 HTTP 200 및 실제 500원 커밋 확인. |

각 실험에서 회차, 주문, 품목, 취소 이력, 행사 이벤트, 회차 할인, KDS 저장 행, checkout, 결제, 할당, 쿠폰 원장을 비교했다. 행사 1,000원과 회차 금액 할인 250원을 반영한 3,000원 주문은 유효 시 1,750원, 전체 취소 후 행사 적용액과 결제 대상 금액은 0원이었다. 합성 직원이 만든 checkout은 성공 결제 3건과 정확히 일치했다. 최종 tag `ZZP34da3238455`, 직원 602, 테이블 4507~4515, 회차 5161~5169, 주문 6627~6635, 품목 8960~8968, KDS 3670~3678, 메뉴 1498~1500, 일행 361의 정리 트랜잭션이 성공했다. Node 22 타입 변환 및 모듈 형식 경고는 테스트 실행을 차단하지 않았다. 기존 잠금·인증 단위 테스트 8건, TypeScript, 변경 파일 ESLint, `git diff --check` 통과.

별도 TEST DB 연결에서 커밋된 checkout·결제·취소와 롤백된 ID를 포함해 관련 20개 테이블을 조회했고 잔존 행은 0건이었다. 기존 `--pos-preview-only` 회귀도 별도로 통과했다. 현금·카드·쿠폰 결제 후 취소 보호, 결제 취소 후 정상 처리, 기결제액 초과 롤백, 실제 HOS 직원 이력, POS/HOS 금액 및 일행·합석 조회를 확인했다. 회귀 픽스처 `ZZP395e1f50557`도 기존 정리 절차로 정리했다.

상위 단계의 미검증 사항은 유지한다. 실제 KDS 화면, 회차 할인·쿠폰 혼합과 다중 합석 원본 결제, QR 최초 승인·시재 경합, 합석 분리·이동·주문 복사의 상세 회귀는 이번 실행 범위 밖이다. HOS-1D-1b-2a-3과 HOS-1D-1b-3은 미착수다.

재검증 (2026-12-10): 위 동일 테스트를 로컬 TEST 서버와 직접 연결의 `TDK_POS_TEST` 확인 후 다시 실행하여 A~G 전부 PASS. 첫 실행은 개발 서버를 `node -e`로 시작하여 Next 워커가 서버 시작 코드를 재실행하는 바람에 메뉴 조회 500으로 실험 전 중단됐고, 합성 데이터 정리는 성공했다. 일반 `node server.cjs` 진입점으로 새 로컬 서버를 시작한 후 재실행했으며 제품 코드는 변경하지 않았다. A~F의 독립 HTTP 연결에서 합성 테이블 PK의 `FOR UPDATE` 대기와 InnoDB 대기 수 0→1을 확인했다(관측 SQL 178~237ms). A/B는 대기 요청 HTTP 409, C/D는 강제 롤백 뒤 대기 요청 HTTP 200, E는 관계 변경 후 HTTP 409, F는 중복 취소 HTTP 409, G는 보유 트랜잭션 커밋 전에 독립 결제 HTTP 200이었다. 업무 요청의 교착 및 잠금 시간 초과는 없었고, C의 첫 요청 500은 테스트가 의도적으로 주입한 롤백이다. 성공 tag `ZZP3e866b45731`의 직원 606, 테이블 4543~4551, 회차 5197~5205, 주문 6667~6675, 품목 9017~9025, KDS 3680~3688, 메뉴 1509~1511, 일행 363과 실패 시도 직원 605의 정리 성공. 별도 직접 연결에서 직원·테이블·회차·주문·품목·취소·KDS·checkout·결제·할당·checkout 품목·원장·할인·행사·일행·메뉴·직원 세션·신뢰 토큰 18개 범위의 합성 ID 잔존 행이 모두 0건임을 확인했다. 잠금·인증 단위 테스트 8건, TypeScript, 해당 파일 ESLint, `git diff --check` 통과. 이 재검증에서는 기존 `--pos-preview-only` 회귀를 다시 실행하지 않았으며 2026-12-09 실행 결과를 유지한다.

### HOS-1D-1b-2a-3 — 특수 회차 및 관련 업무 회귀 (2026-12-10)

IN_PROGRESS. 순서: (1) 기존 테스트와 결제 귀속 분석, (2) 할인·혼합결제·일행·합석 보호 검증, (3) 분리·이동·복사 검증, (4) QR 최초 승인 및 시재 경합 검증, (5) 합성 데이터 정리와 직접 조회 및 결과 기록. 실제 확인하지 못한 항목은 미검증으로 유지한다.

부분 검증 (2026-12-10): 서버 `/api/db-test` 및 테스트 직접 연결 가드로 TDK_POS_TEST를 확인하고 인증 HTTP `node tests/promotion-orders.integration.mjs --pos-preview-only` 실행. 행사 할인과 회차 할인 적용된 23,000원 주문의 결제 대상 21,000원에 현금 1,000원·카드 1,000원·쿠폰 15,000원을 적용하여 기결제액 17,000원을 확인했다. 금액이 부족해지는 품목 취소 409 및 주문·옵션·행사·회차 할인·결제·취소·KDS snapshot과 쿠폰 원장 불변, 행사 재계산 후 정상 부분 취소, 현금 결제 취소 후 유효 결제 16,000원을 확인했다. 기존 단일 회차 현금 결제액보다 큰/같은/작은 취소 결과와 쿠폰 전체 취소 차단 및 정상 결제 취소도 통과했다. 일행 개별 HOS 23,000/33,000원과 양쪽 POS 합계 56,000원, 미결제 일행 해제 및 합석 합계와 부분 현금 결제 조회를 확인했다. 기존 단위 테스트 8건, TypeScript, 변경 테스트 ESLint 통과. 제품 코드 변경 없음.

최초 혼합결제 테스트의 결제수단 조회 SQL이 잘못되어 중단됐고 테스트 SQL을 수정하여 재실행 통과했다. 세 실행 tag `ZZP37cb5a25feb`, `ZZP3c59b5f5fca`, `ZZP33cbc46afed`의 정리 트랜잭션이 성공했고, 직접 연결에서 직원 607~612, 테이블 4552~4633, 해당 회차, 메뉴 1513~1529, 고객 119~121, 일행 364~366 및 해당 직원 checkout·세션·신뢰 토큰 잔존 0건을 확인했다.

미검증: 혼합결제 후 금액 동등 경계, 일행 부분결제의 실제 취소 보호와 결제 귀속 및 결제 후 연결/해제 정책, 합석 원본과 다중 합석 원본의 결제·쿠폰 취소 보호, 합석 분리·테이블 이동·주문 복사, QR 최초 승인 및 경합, 시재 업무 및 경합, 실제 KDS 생성과 연결. 취소 차단 snapshot에는 KDS 저장 행이 포함되나 전체 KDS 업무 회귀는 아니다. 이 단계와 상위 단계는 IN_PROGRESS이며 HOS-1D-1b-3 진행 여부는 잔여 결제 보호 검증 후 판단한다.

### HOS-1D-1b-2a-3a — 일행·다중 합석 결제 후 취소 보호

IN_PROGRESS. 순서: 기존 결제 배분 및 취소 범위 확인 → 합성 일행 결제·취소 HTTP 검증 → 합성 합석 원본 결제·취소 HTTP 검증 → 필요 시 확인된 결함만 수정 및 회귀 → 합성 데이터 직접 조회와 결과 기록.

부분 검증 (2026-12-10): `--pos-preview-only` 인증 HTTP 실행. 일행 양쪽 각 2,000원 주문에 기준 회차 현금 1,500원을 결제하고 실제 배분이 기준 회차 한 곳임을 확인했다. 양쪽 POS 조회는 1,500원으로 일치했다. 기준 회차 전체 취소 409, 정상 부분 취소 후 잔액 1,000원이 결제액보다 작아지는 순차 취소 409, 결제 취소 후 잔여 품목 취소 성공을 확인했고 다른 회차의 취소 이력은 없었다. 다중 합석은 대상 5369와 원본 5370·5371로 구성했다. 합산 58,000원에 현금 500원 및 쿠폰 15,000원이 대상 회차에 각각 한 번씩 귀속되고 기결제액 15,500원임을 확인했다. 원본 품목 한 개의 정상 부분 취소 후 전체 합석 품목 취소는 409이며 세 회차 snapshot과 쿠폰 원장 불변. 합석 관계 생성 당시 현금 500원 결제가 이미 존재했으며 정상 API가 허용했다. 이 한 사례는 원본에 결제가 저장된 사례는 아니다.

첫 시도에서 결제가 없는 합석 원본 회차만 전체 취소하는 요청은 HTTP 200이었다. 이것을 합석 전체 취소로 잘못 가정한 테스트 기대가 실패했으나, 해당 요청은 합석 전체 주문을 취소하지 않았으므로 결함으로 확정하지 않는다. 테스트를 합석 전체의 남은 품목 요청으로 바로잡아 409를 확인했다. 제품 코드는 변경하지 않았다. 모든 시도의 정리 성공: tag `ZZP3404b8ee0a0`, `ZZP3407e061fb6`, `ZZP3881ce6678e`; 별도 TEST DB 연결에서 직원 613~618, 테이블 4634~4723, 회차, 메뉴 1531~1547, 고객 122~123, 일행 367~372, 합석 관계, 직원별 checkout·세션·신뢰 토큰 잔존 0건. 단위 테스트 8건, TypeScript, 테스트 ESLint, diff check 통과.

남은 검증: 미결제 일행과 합석의 전체 취소 및 범위 밖 데이터, 다른 일행 회차에 배분된 결제 보호와 양쪽 결제 취소, 일행 동등 경계, 합석 원본에 귀속된 현금·쿠폰의 보호, 합석 부분 취소의 크다/같다/작다 경계, 다른 원본에 저장된 결제와 순차 취소, 성공 취소 직원 ID와 KDS/관계 snapshot의 각 조합. 실제 합석 원본 결제가 없는 원본 단독 전체 취소의 정책 적합성도 별도로 확인해야 한다. 완전한 3a PASS가 아니며 기존 3·3b 미검증은 유지한다.

### HOS-1D-1b-2a-3a-1 — 일행·합석 귀속 및 취소 경계

IN_PROGRESS. (1) 기존 결제 배분과 취소 정책 확인, (2) 실제 일행의 다른 회차 및 동등 경계 검증, (3) 실제 합석 원본 결제와 동등 경계·미결제 원본 정책 검증, (4) 합성 데이터 정리와 직접 조회, (5) 검증 결과 및 남은 항목 기록.

부분 검증 (2026-12-10): 서버 `/api/db-test`와 직접 DB 가드에서 TDK_POS_TEST 확인 후 `node tests/promotion-orders.integration.mjs --pos-preview-only` 인증 HTTP 실행. 일행 A/B의 각 할인 후 2,000원에 B에서 현금 1,000원을 결제해 B에만 배분됨을 확인했다. A의 전체 품목 취소 200 후 B 주문·할인·결제 등 snapshot 불변, B 2,000원 > 1,000원 및 1,000원 = 1,000원 부분 취소 허용, 마지막 전체 취소 409를 확인했다. 다른 일행의 취소 이력에 합성 HOS 직원 ID가 기록됐다. 별도 기존 1,500원 일행 사례는 2,000원 > 1,500원 허용, 1,000원 < 1,500원 부분 취소 409를 확인한다.

합석 전 원본에 정상 HTTP로 현금 1,000원 또는 쿠폰 15,000원을 결제하고 두 원본을 한 대상에 합석하는 것이 실제 허용됐다. 현금 원본의 유효 결제가 합석 후에도 원본에 1회 배분되고 합석 합계에 포함됨을 확인했다. 현금 원본 전체 취소 409, 원본 2,000원 > 1,000원과 1,000원 = 1,000원 부분 취소 허용. 별도 원본 현금 1,500원 사례에서 2,000원 > 1,500원 부분 취소 허용, 1,000원 < 1,500원 부분 취소 409 및 세 회차 snapshot·합석 관계·기존 KDS 작업 불변을 확인했다. 쿠폰 원본은 22,000원 중 15,000원이 원본에 배분됐고 합석 후 합산 26,000원/결제 15,000원이었다. 10,000원 품목 취소 409, 행사 재계산 후 정상 부분 취소 200을 확인했고 차단 전후 세 회차 snapshot·합석 관계·쿠폰 원장은 동일했다. 기존 합석 전체 취소 409도 통과했다.

미결제 합석 원본의 전량 취소는 다른 원본에 1,000원 현금이 귀속되고 합석에 주문이 남는 구성에서 200이었으며 대상과 결제 원본 snapshot 불변, HOS 직원 ID 이력을 확인했다. 이 확인된 구성은 요청의 추천 정책과 일치한다. 모든 가능한 원본 결제 및 할인 조합의 정책 적합성까지 입증한 것은 아니다. 실제 결함은 확인되지 않아 제품 코드 변경 없음. 결제 후 새 배분으로 원본에 귀속되는 사례, 쿠폰과 현금이 함께 원본에 귀속된 동등 경계, 미결제 원본 전량 취소 시 KDS·합석 관계 전체 snapshot 등은 미검증이며 3a와 3a-1은 IN_PROGRESS로 유지한다.

정리: tag `ZZP3eb4dda77e6`, `ZZP3f4b634aa58`, `ZZP340bdabcf07`의 정리 트랜잭션 성공. 별도 TEST DB 직접 연결에서 직원 619~624, 테이블 4724~4840 및 해당 회차, 메뉴 1549~1565, 고객 124~126, 일행 373~381, 합석 관계, checkout·직원 세션·신뢰 토큰 및 합성 KDS 작업 잔존 0건. 단위 테스트 8건, TypeScript, 변경 테스트 ESLint, `git diff --check` 통과. 기존 A~G 실험은 제품 코드 변경이 없어 이번에 재실행하지 않았다.

### HOS-1D-1b-2a-3a-2 — 일행·합석 결제 보호 잔여 검증

IN_PROGRESS. (1) 합석 이후 원본 결제 배분 확인, (2) 원본 현금·쿠폰 혼합결제의 대소·동등 경계 확인, (3) 미결제 원본 취소의 KDS·관계·이력 확인, (4) 합성 데이터 정리와 직접 조회 및 결과 기록.

PASS (2026-12-10): 인증 HTTP `node tests/promotion-orders.integration.mjs --pos-preview-only`, 서버 `/api/db-test`와 직접 연결 가드로 TDK_POS_TEST 확인. 합석 대상·원본 둘의 주문과 합석을 먼저 완료하고 현금 거스름 정책의 정액쿠폰 15,000원과 현금 3,000원을 결제했다. 실제 배분은 대상 쿠폰 2,000원, 결제 원본 쿠폰 13,000원과 현금 3,000원이며 전체 18,000원, 원본 16,000원이다. 미결제 원본 전체 취소 후 전체 금액 20,000원, 원본 18,000원. 행사 및 회차 할인 적용 원본의 세 차례 부분 취소 후 원본 금액이 18,000원 > 16,000원, 17,000원 > 16,000원, 16,000원 = 16,000원으로 재계산되며 모두 허용됐다. 이후 10,000원 품목 부분 취소와 결제 원본 전량 취소, 합석 전체 남은 품목 취소는 409였으며 세 회차 snapshot, 결제·할당, 취소 이력, KDS, 합석 관계, 쿠폰 원장 불변이다.

미결제 원본의 전량 취소 후 원본 주문·품목은 CANCELLED로 남고 HOS 직원 ID와 수량 3의 취소 이력이 생성됐다. 대상과 결제 원본 snapshot, 세 회차의 기존 DONE KDS 작업, 이용 회차 및 합석 관계, 원장과 결제는 유지됐다. KDS 작업은 테스트가 생성한 저장 행이며 실제 화면이나 다른 조리 상태의 처리는 검증하지 않았다. 행사 및 회차 할인은 실제 결제 금액 조회에서 재계산됐다. API는 결제 범위에 실제로 포함된 주문과 현금·쿠폰을 중복하지 않았다.

초기 두 시도에서 회차 전용 FORFEIT 쿠폰은 기준 회차에만 귀속되어 해당 조합을 만들지 못했다. 기준 회차 잔액이 없을 때 쿠폰 요청 409 및 쿠폰 선행 시 기준 회차에만 적용되는 실제 동작을 확인했다. 그 후 기존 CASH_CHANGE 쿠폰으로 정상 API 경로를 사용했으며 제품 코드는 변경하지 않았다. 네 시도 tag `ZZP3c0f509ac72`, `ZZP302220d73a5`, `ZZP3a0c4ad36b5`, `ZZP3919d03d5ae`의 정리 성공. 별도 TEST DB 연결에서 직원 625~632, 테이블 4841~5010, 회차 5493~5659, 주문, 메뉴 1567~1589, 고객 127~132, 일행 382~393, 합석, checkout, 직원 세션, 신뢰 토큰, 고객 원장 및 태그별 KDS 잔존 0건. 단위 테스트 8건, TypeScript, 변경 테스트 ESLint, `git diff --check` 통과. 기존 A~G 동시성 실험은 제품 코드 변경이 없어 재실행하지 않았다.

이번 세 가지 잔여 검증을 완료하여 HOS-1D-1b-2a-3a 및 3a-1도 PASS로 판정한다. 상위 3은 IN_PROGRESS이며 합석 분리·이동·복사, QR 최초 승인, 시재 경합 및 실제 KDS 화면 등 기존 미검증은 유지한다.

### HOS-1D-1b-2a-3b — 합석 분리·테이블 이동·주문 복사

IN_PROGRESS. (1) 기존 POS 업무·잠금·결제 정책 분석, (2) 인증 HTTP 합석 분리 검증, (3) 이동 검증, (4) 주문 복사 검증, (5) 직접 DB 정리 확인 및 정적 검증·결과 기록. 각 API의 동시성은 별도로 실험하지 않으면 미검증으로 유지한다.

부분 검증 (2026-12-10): 서버 `/api/db-test` 및 직접 연결 가드에서 TDK_POS_TEST 확인 후 `node tests/promotion-orders.integration.mjs --pos-preview-only` 인증 HTTP 실행. `POST /api/table-session-merges/{id}/separate`: 두 원본 중 하나를 부분 현금결제 500원 상태에서 원래 테이블로 분리 성공, 해당 관계 SEPARATED 및 다른 관계 ACTIVE, 주문·옵션·할인·결제·KDS snapshot 유지와 POS/HOS 금액 확인. 이미 사용 중인 목적지 409 및 세 회차 snapshot 불변. `PATCH /api/table-sessions/{id}/move`: 사용 중 목적지 409 및 불변, 빈 테이블로 부분결제 회차 이동 성공, 기존 회차 ID·주문·유료 옵션·할인·결제·KDS와 성인 3·아동 1·STAFF 출처 유지, 출발 테이블 OPEN 회차 0 및 POS/HOS 금액 확인. `POST /api/table-sessions/{id}/copy-orders`: 유효 결제 중 409 및 대상에 회차 없음, 결제 취소 후 복사 성공. 복사된 주문 1건과 메뉴·수량·유료 옵션·무료 품목, 행사 할인 1,000원 및 7,300원 gross를 확인했다. 원본 주문·할인·결제 취소·KDS 이력은 유지했고 새 대상에 결제·checkout·취소 이력·기존 KDS 행·회차 할인은 없었다. 기존 `preparePartyMembershipChange` 정책에 따라 기존 무결제 OPEN checkout은 새 일행 범위 변경 시 CANCELLED로 전환됐다.

각 API가 `lockOrderVisits`를 호출하고 테이블 우선·회차 후순위 정렬과 잠금 후 범위 검증을 이용하는 소스 경로를 확인했다. 독립 트랜잭션 경합은 이번에 실행하지 않았으며 공통 잠금 유닛 테스트는 2건 통과했다. KDS는 테스트가 생성한 DONE 저장 행 비교이며 실제 KDS 화면·신규 대상 작업의 이후 동기화는 미검증이다. QR 토큰이 연결된 회차 이동, 분리 전후 방문 인원, 복사 대상 직원 이력과 실제 주문 취소 이력이 있는 복사 원본 등은 미검증이므로 3b는 IN_PROGRESS다. 제품 코드 변경 없음.

첫 실행의 복사 비교는 정책상 CANCELLED로 전환되는 기존 checkout을 불변으로 잘못 가정해 실패했고 기대값을 수정하여 재실행 통과했다. 태그 `ZZP31ef4a63ec0`, `ZZP3b74c242073`의 합성 데이터 정리 트랜잭션 성공. 별도 TEST DB에서 직원 633~636, 테이블 5011~5116, 회차 5661~5765, 주문, 메뉴 1591~1601, 고객 133~136, 일행 394~401, 합석, checkout, 직원 세션, 신뢰 토큰, 쿠폰 원장, 태그별 KDS 잔존 0건. 단위 테스트 8건, TypeScript, 변경 테스트 ESLint 및 `git diff --check` 통과. 상위 3 및 기존 QR 최초 승인·시재 경합과 실제 KDS 화면 미검증을 유지한다.

추가 검증: 태그 `ZZP3ee9e431cab` 재실행에서 분리 원본의 성인 3·아동 1·STAFF 출처 유지, 취소 이력이 있는 복사 원본의 취소된 품목 제외 및 이력 유지, 복사 대상 주문 생성·승인 직원 ID를 확인했다. 전체 테스트와 정리 성공, 직접 TEST DB 조회에서 직원 637~638, 테이블 5117~5169, 회차 5765~5817, 주문, 메뉴 1603~1607, 고객 137~138, 일행 402~405, 합석, checkout·직원 세션·신뢰 토큰·원장 및 태그별 KDS 잔존 0건, 변경 테스트 ESLint 통과. 이 항목들은 위의 미검증 목록을 보완한다. QR 연결된 회차 이동과 KDS 이후 동기화, 이들 업무의 실제 독립 트랜잭션 경합은 여전히 미검증이며 3b 상태는 IN_PROGRESS로 유지한다.

### HOS-1D-1b-2a-3b-1 — QR 이동·복사 KDS·업무 경합

IN_PROGRESS. (1) 기존 QR 이동 및 KDS 동기화 경로 분석, (2) 안전한 합성 데이터로 실제 인증 API 검증, (3) 기존 독립 트랜잭션 테스트로 분리·이동·복사 경합 확인, (4) 정리 확인과 결과 기록. 실제 잠금 대기 또는 해당 업무 동기화를 확인하지 못한 항목은 미검증으로 유지한다.

부분 검증 (2026-12-10): 서버 `/api/db-test` 및 직접 연결 가드에서 TDK_POS_TEST 확인. `node --experimental-transform-types tests/promotion-orders.integration.mjs --controlled-visit-operations`에서 기존 인증 쿠키를 사용한 첫 제품 핸들러의 READ COMMITTED 전용 연결과 두 번째 실제 인증 HTTP 연결을 사용했다. C1 결제 먼저 쓰고 합석 분리 대기: 대상 테이블 PK NOWAIT 충돌, 동일 행 FOR UPDATE 실행 및 InnoDB 대기 수 0→1 확인 후 결제 커밋, 분리 HTTP 200, 결제 귀속 및 분리 상태 유지. C2 전체 취소 먼저 쓰고 이동 대기: 같은 방식으로 실제 행 대기 확인 후 취소 커밋, 이동 HTTP 200, 원래 회차 ID와 취소 이력 유지. C3 결제 먼저 쓰고 복사 대기: 결제와 복사가 방문 잠금 전에 `ensureDailyOpeningCash → business_session_mutex`를 획득하여 복사가 시재 업무 잠금에서 실제 대기했다. 해당 mutex NOWAIT 충돌, 같은 mutex의 FOR UPDATE 실행 및 InnoDB 대기 수 0→1 확인 후 결제 커밋, 복사 HTTP 409, 대상 회차 미생성. 따라서 C3의 실제 직렬화는 확인했지만 방문 테이블 행에 대한 대기 자체는 관찰하지 못했다. 정상 성공 실행의 교착 및 업무 잠금 시간 초과는 없었다.

첫 두 실행의 C3는 방문 테이블 잠금만 관측하려다 선행 mutex 대기를 10초 안에 식별하지 못하고 테스트가 종료됐다. 첫 실행은 실패 후 복사 요청이 진행되며 생성한 합성 일행 ID가 추적되지 않아 정리 트랜잭션이 롤백됐다. 합성 태그 `ZZP3a8b10c1537`, 직원 639, 테이블 5170~5175 및 그룹 406을 식별해 해당 합성 데이터만 별도 트랜잭션으로 정리했고 이후 실패 시 합성 직원이 생성한 그룹을 추적하도록 테스트 정리를 보완했다. 두 번째 실행 `ZZP355898d9fb6`은 정리 성공. 선행 잠금 원인 확인 후 mutex 관측으로 변경한 세 번째 실행 `ZZP3b48063c168`은 세 경합 및 정리 성공이다.

KDS는 전역 `syncKdsOrders`가 기존 TEST DB의 다른 주문과 공용 커서를 변경할 수 있으므로 호출하지 않았다. 대신 동일 동기화 경로의 `materializeKdsOrder`를 합성 원본·복사 주문 ID에 한정해 실행했다. 인증 POS 주문 복사 뒤 취소된 원본 품목이 복사되지 않았고, 복사 대상 찌개와 추가 품목은 하나의 POT 작업, 독립 메뉴는 별도 작업으로 생성됐다. 복사 대상 두 작업은 WAITING 및 조리 시작·완료 시간 NULL이며 같은 대상에 두 번째 호출해도 중복되지 않았다. 원본 생성 작업은 대상 처리 후 불변이었다. 이는 실제 업무 함수 기반 작업 생성 검증이며 전체 KDS 조회/커서 동기화, 원본 DONE 상태 복사 방지 및 실제 KDS 화면 검증은 아니다. 태그 `ZZP377847b7fbd` 정리 성공.

QR 이동은 미검증이다. 기존 TEST DB의 QR 인증 설정은 기본 인증 사용이며 TV 인증 상태에 기존 발급 ID가 있어 정상 인증 발급이 공용 상태를 갱신할 수 있다. 기존 TV 인증코드를 임의 변경하지 않는 조건에서 인증 발급이나 QR 연결 회차 이동을 실행하지 않았다. 소스상 QR 요청은 QR 세션의 원래 테이블과 OPEN 이용 회차의 테이블 일치를 확인하며 이동 API는 이용 회차의 table_id를 바꾼다. 실제 고객 주문내역·추가 주문 응답이나 정책 적합성은 검증하지 않았고 결함으로 단정하지 않는다.

별도 TEST DB 연결에서 직원 639~643, 테이블 5170~5242, 회차 5817~5885, 주문, 메뉴 1609~1629, 고객 139~140, 일행 406~412, 합석, checkout, 직원 세션, 신뢰 토큰, 원장 및 확인된 경합 KDS ID 3746~3753 잔존 0건. 단위 테스트 8건, TypeScript, 변경 테스트 ESLint, `git diff --check` 통과. 제품 코드 변경 없고 기존 A~G는 재실행하지 않았다. 3b 및 3b-1은 IN_PROGRESS, 상위 3과 기존 QR 최초 승인·시재 경합·실제 KDS 화면 미검증을 유지한다.

### HOS-1D-1b-2a-3c — 시재 잠금 및 QR 최초 승인

IN_PROGRESS. (1) 시재·결제·취소·QR·마감 잠금 순서 분석, (2) 실제 독립 연결의 시재 확인·현금 결제 및 마감·결제 경합, (3) TV 공용 인증 상태 변경 없는 정상 QR 환경 확인, (4) 정리 검증과 잔여 위험·다음 단계 판단 기록.

부분 검증 (2026-12-10): `--controlled-cash-operations`를 인증 HTTP 및 독립 DB 트랜잭션으로 두 차례 실행. 서버 `/api/db-test`와 직접 연결은 TDK_POS_TEST. B1 정상 시재 확인 API 핸들러가 합성 직원의 CASH_CHECK 이력을 쓰고 시재 mutex를 보유한 동안 별도 HTTP 현금 부분결제가 실제 대기했다. 같은 mutex NOWAIT 충돌, 실행 중인 mutex FOR UPDATE와 InnoDB 대기 수 0→1을 확인한 후 시재 확인 커밋, 현금 결제 200 및 500원 귀속·시재 확인 이력 1건을 확인했다. B2 현금 부분결제가 먼저 mutex를 보유한 동안 마감 HTTP가 실제 대기했다. 결제 커밋 후 마감은 진행 중 회차·결제에 대해 409를 반환했고 마감 이력은 생성되지 않았다. 양쪽 모두 기존 당일 시작 준비금 55 전체 행 불변, 최초 예상 시재 대비 각 500원 결제가 정확히 한 번씩 반영됨을 확인했다. 마지막 실행의 관측 잠금 SQL은 각각 약 113ms·103ms, 대기 수 0→1이며 업무 요청의 교착·잠금 시간 초과는 없었다. 기존 마감 기록 또는 기존 시재 기록은 수정하지 않았다. 완료된 마감 이후 실제 결제 가능 여부 및 역순 성공 마감 경합은 검증하지 않았다.

소스 확인: `PAY`/`PAY_OTHER`/`PAY_CUSTOMER`/`COMPLETE`는 `ensureDailyOpeningCash → lockBusinessMutex → currentBill → lockOrderVisits(테이블 오름차순 → 회차 오름차순 → 범위 재조회)` 순서, 주문 복사도 mutex 후 방문 잠금이다. `CANCEL_PAYMENT`와 주문취소는 방문 잠금 후 결제/주문 관련 잠금을 사용하며 시재 mutex를 요청하지 않는다. 시재 등록·시재 확인·마감은 시재 mutex를 잡고 시재·마감 데이터를 검사하며 확인한 경로에서 방문 행 FOR UPDATE를 요청하지 않는다. QR 승인 신규 회차 경로는 QR 주문 행 → 시재 mutex → 테이블/회차 순이며, 기존 회차가 사라져 새로 열어야 하는 경우 선행 mutex가 없었다면 409로 중단한다. 해당 범위에서 방문 행 보유 후 새로 시재 mutex를 요구하는 역순 경로는 발견하지 않았으나 QR 주문 행 등 다른 잠금과 모든 업무 조합의 교착 가능성을 배제한 것은 아니다. 이전 주문 복사·결제 경합에서 실제 대기는 방문 행보다 앞선 시재 mutex였으며 방문 행 대기는 관찰되지 않았다.

QR 최초 승인과 실제 경합은 환경 제약으로 미검증이다. 현재 TEST DB는 QR 인증 설정 기본값 ON이고 TV 공용 인증 상태에 기존 발급 ID가 남아 있어 정상 신규 인증 발급이 공용 상태를 변경할 수 있다. 독립된 정상 인증 환경이 확인되지 않아 인증 발급, 기존 TV 상태 변경 및 인증 우회를 수행하지 않았다. 소스상 QR 승인에는 PENDING QR 주문 행 잠금·테이블 잠금 후 OPEN 회차 재조회, 조건부 수락 및 인원 출처 보호 경로가 있으나 실제 중복 회차·승인·방문 인원·할인·KDS 경합 검증을 대체하지 못한다. QR 최초 승인·회차 생성 경합, QR 연결 회차 이동 및 고객 주문내역·추가 주문, 전체 KDS 동기화와 화면은 HOS-1E 최종 통합 검증으로 이관하며 미검증 상태다. 특히 QR 회차 중복/잘못된 주문 귀속은 결제 및 회차 안전성에도 영향을 줄 수 있는 미검증 위험이므로 운영 배포 전 실제 독립 환경에서 검증해야 한다.

합성 실행 태그 `ZZP37e6bcac727`, `ZZP37c55db1106`, 직원 644·645, 테이블 5243~5246, 회차 5885~5888, 주문 7423~7426, 품목 10121~10124, KDS 3774~3777, 메뉴 1631~1637과 합성 CASH_CHECK 이력은 테스트 cleanup으로 정리했다. 별도 TEST DB 직접 조회에서 이 ID 및 직원별 checkout·세션·신뢰 토큰·감사 및 마감 이력은 모두 0건. 제품 코드 변경 없음. 단위 테스트 8건, TypeScript, 변경 테스트 ESLint 및 diff check 통과. 기존 3b·3b-1 미검증 상태는 유지한다.

판단: 대표 시재·결제 경합과 조사한 잠금 경로에서 직접적인 시재/결제 결함은 확인되지 않았고 기존 결제 보호는 유지된다. 이 범위의 근거로 HOS-1D-1b-3 개발은 진행 가능하나 QR 최초 승인·회차 생성의 실제 안전성은 확인되지 않았으므로 해당 위험을 명시하고 HOS-1E에서 운영 배포 전 검증해야 한다. 3c의 시재 실험은 PASS, QR 실험은 환경 제약·미검증이며 3c 및 상위 3을 전체 PASS로 표시하지 않는다.

### HOS-1D-1b-3 — HOS 전체 주문취소 API 및 주문 스냅샷

IN_PROGRESS. (1) 상세 조회·인증·공통 취소 잠금 계약 분석, (2) 일관된 주문 스냅샷과 잠금 후 서버 대상 산출 구현, (3) 실제 인증 HTTP 및 TEST DB에서 정상·변경·결제·일행·합석 검증, (4) 정리 및 단위·정적 검사. 기존 QR·KDS·상위 단계 미검증 사항은 유지한다.

PASS — 핵심 API 및 기본 TEST DB 검증 (2026-12-10). `GET /api/hos/tables/{tableId}`의 동일 repeatable-read 조회에서 `orderSnapshot` SHA-256을 반환하며 선택 테이블·회차, 일행/합석 잠금 범위, 실제 주문/품목 ID와 상태·수량·연결 품목·옵션, 행사·회차 할인 및 확정 금액을 정규화·정렬해 포함한다. 시간·폴링 값은 포함하지 않는다. 활성 회차가 없는 상세 응답은 기존처럼 session null이다. `POST /api/hos/tables/{tableId}/cancel-all-orders`는 `{ "sessionId": 숫자, "orderSnapshot": "64자리 SHA-256" }`을 받고 `getHosFullCancellationActor()`로 실제 개인 HOS 직원을 확인한다. 클라이언트 직원·금액·품목 정보는 무시한다. READ COMMITTED 트랜잭션에서 공통 방문 잠금 → 활성 테이블/회차 및 최신 스냅샷 검증 → 서버 취소 대상 산출 → 공통 취소 함수의 잠금 후 본문 → 기존 결제 보호 및 취소를 실행한다. 기존 `executeBatchOrderCancellation`의 일반 호출은 기존 잠금을 계속 잡고, 이미 잠긴 신규 경로는 분리한 내부 본문을 사용한다. 일행은 선택 회차, 합석 대상은 활성 원본을 포함하며 합석 원본 테이블 직접 요청은 409다. 성공 응답은 `{ "success": true, "fullOrderCancellation": true }`; 잘못된 입력 400, 인증 실패 401, 변경·결제·업무 충돌 409다.

실제 인증 HTTP `node tests/promotion-orders.integration.mjs --hos-full-cancellation-only`: 미결제 여러 품목 취소와 HOS 직원 ID, 원본 주문/취소 이력 및 기존 DONE KDS 행 유지; 미인증·POS 인증만·HOS 권한 없음·비활성·만료 세션 거부, POS와 HOS 동시 쿠키의 HOS 직원 사용 및 전달 직원 ID 무시; 잘못된 테이블·회차·스냅샷·취소할 주문 없음·중복 요청 거부; 추가 주문·부분 수량 취소·동일 금액의 다른 품목·일행 관계 변경·테이블 이동 이후 오래된 스냅샷 거부를 확인했다. 현금·카드·쿠폰 결제 후 409 및 주문·품목·취소·결제·쿠폰 원장·행사 이벤트 불변과 정상 결제 취소 후 전체 취소를 확인했다. 일행 선택 회차만 취소하고 다른 일행 주문 유지, 합석 대상과 원본 주문을 취소하고 범위 밖 주문을 보존했다. 상세 조회/공통 함수 변경 후 기존 POS 미리보기·취소·일행·합석 회귀와 독립 트랜잭션 A~G 경합도 통과했다.

태그 `ZZP3ba3440c8a7`, `ZZP30c13cf3b8d`, `ZZP31cc9d118c5`, `ZZP32c34b38f0f`, `ZZP38e2941ab81`, `ZZP3b819140bcf`의 테스트 정리 성공. 별도 TEST DB 직접 연결에서 관련 직원 646~655, 테이블 5247~5364, 회차 5889~6001, 주문·메뉴 1639~1663·고객 141~146·일행 413~424·합석·checkout·인증·원장 및 테스트 태그 KDS 잔존 0건을 확인했다. 기존 잠금·인증 단위 테스트 8건, API 경로/접근 manifest 테스트 6건, TypeScript, 변경 파일 ESLint, diff check 통과. API manifest의 기존 누락 두 항목인 관리자 메뉴 GET과 POS 행사 미리보기 POST도 실제 인증·호스트 경로를 확인해 함께 반영했다.

HOS-1D-1c에 신규 API 독립 트랜잭션 경합, 세부 인증 변조/권한 변경 경합, 옵션 및 할인 변경·QR 승인으로 인한 스냅샷 변경, 연결 품목 및 다양한 KDS 상태, 완료 checkout·종료 회차·혼합결제 상세 검증이 남는다. HOS 화면 연결은 1D-2에서 진행한다. 기존 3b·3b-1·3c 및 HOS-1E의 QR/KDS 미검증 사항은 그대로 유지한다.

### HOS-1D-1c — 전체 주문취소 전용 API 상세 검증

IN_PROGRESS. (1) 기존 실제 인증·동시성 구조 분석, (2) 신규 API의 결제·취소·추가 주문·중복 취소 경합 및 쓰기 후 롤백, (3) 완료 checkout·종료 회차 및 인증·스냅샷 변경 검증, (4) KDS 업무 정책을 가능한 범위에서 검증, (5) TEST DB 정리와 결과 기록. 실제 확인하지 않은 항목은 미검증으로 유지한다.

PASS — 핵심 상세 검증 (2026-12-10). 서버와 직접 연결의 `TDK_POS_TEST` 확인. `--hos-full-detail-only`의 실제 인증 HTTP에서 ADM 권한 없는 STAFF의 개인 HOS 인증과 PIN 재입력 없는 전체 취소, POS 개인 쿠키와 HOS 쿠키 동시 요청의 실제 HOS 직원 기록을 확인했다. 미인증·POS 단독·HOS 권한 없음·권한 회수·비활성·만료 인증은 401. 기존 `getPosLoginMode()`는 PERSONAL 고정이며 공용 POS 인증은 폐기되어 공용 POS 쿠키 동시 요청은 기존 미지원이다. 행사 1,000원→0원 재계산, 회차 할인 등록·해제 이후 이전 snapshot 거부 및 할인 데이터 불변을 실제 업무 API로 확인했다. 정상 주문 후 동일 금액의 옵션 ID 교체와 옵션 수량 변경은 합성 DB 행을 테스트에서 변경해 각각 409 및 옵션 행 불변을 확인했으며 실제 주문 후 옵션 변경 API 회귀는 아니다. 반복 조회 및 끓이기 시간 경과 중 snapshot 안정성을 확인했다. 기존 정상 결제 완료로 PAID checkout 및 회차 종료 후 이전 snapshot 409, 같은 테이블 신규 회차 생성 후에도 이전 요청 409 및 양쪽 주문 보존을 확인했다.

`--controlled-hos-full-cancellation`에서 첫 제품 핸들러는 실제 HOS 또는 POS 인증·독립 DB 트랜잭션을 테스트 내부에서 제어하고 두 번째는 독립 인증 HTTP를 사용했다. D1 결제 선행·D2 HOS 전체 취소 선행·D4 중복 전체 취소에서 실제 테이블 행 NOWAIT 충돌, 동등 FOR UPDATE와 InnoDB 대기 수 0→1을 확인하고 선행 커밋 후 후행 409. D3 정상 POS 추가 주문 선행은 실제 회차 행 대기 후 기존 HOS snapshot 409, 주문 두 건 유지 및 잘못된 취소 이력 없음. 별도 F는 유료 옵션이 있는 두 주문의 실제 전용 API 취소·이력 쓰기 후 커밋 전에 테스트 내부 예외를 주입하여 롤백했고 주문·품목·옵션·행사·회차 할인·KDS·회차·결제/원장 snapshot이 원래대로임을 확인했다. 이 F의 결제·쿠폰 원장은 빈 픽스처다. 정상 요청의 교착/잠금 시간 초과는 없었다.

`--hos-full-detail-only --hos-full-kds`에서 실제 `materializeKdsOrder`, `updateKdsTask`, 완료 요청/확정 및 추가 품목 완료 함수를 합성 주문에 한정해 실행했다. 찌개(POT+ADDON) 및 독립 SOLO의 WAITING·COOKING·완료 요청 대기·DONE, 끓이기 타이머와 독립 완료 ADDON 사례에서 전용 API 취소 후 KDS 행·시간과 다른 회차 작업이 유지되고 취소된 작업의 상태 재시작은 거부됐다. 기존 취소 및 무료 품목을 포함하고, 대상 주문 재물질화 시 작업 중복이 없었다. 이는 직접 KDS 업무 함수/DB 검증이며 실제 KDS 화면·전역 동기화와 화면상 주방완료 단계 전체를 검증한 것은 아니다. 첫 KDS 시도는 정상 조리 시작 취소 가능 시간 내 완료 요청으로 409를 받았고 정리 후 기존 1초 정책을 준수하여 재실행 통과했다.

합성 실행 태그 `ZZP3bfcc1356c5`, `ZZP349f9b677ea`, `ZZP3a87ab4acb9`, `ZZP3639dc29a59`, `ZZP3780c2100a5`, `ZZP34ae0d3ec8f`, `ZZP32ebfa55583`, `ZZP339dc1bad8d`, `ZZP35de76d0e82`, `ZZP30bd4a1514f`는 정리 성공. 최종 KDS 행 4065~4116의 기록된 32개 ID를 포함해 직원 656~674, 테이블 5365~5621, 회차 6002~6250, 주문, 메뉴 1665~1735, 고객 147~154, 일행 425~440, checkout·인증·합석·원장 및 옵션 그룹 103의 합성 범위를 별도 TEST DB 연결로 조회해 잔존 0건을 확인했다. 기존 잠금·인증 단위 테스트 8건, API 경로 테스트 6건, TypeScript, 변경 테스트 ESLint, diff check 통과. 제품 코드 변경이 없어 기존 A~G는 이번에 재실행하지 않았다.

HOS-1D-2 화면 연결 개발은 이 핵심 검증 범위에서 진행 가능하다. 실제 공용 POS 인증은 기존 미지원이고 옵션 변경은 합성 DB 조작으로 검증했으며, KDS UI·전역 동기화·QR 최초 승인/이동 등 HOS-1E 미검증과 이전 3b·3b-1·3c 미검증 기록은 유지한다. 운영 배포 승인이나 전체 KDS 화면 검증을 뜻하지 않는다. 화면의 API 계약은 GET `/api/hos/tables/{tableId}`의 `session.sessionId`, `orderSnapshot`을 확인 후 POST `/api/hos/tables/{tableId}/cancel-all-orders`에 `{ "sessionId": 숫자, "orderSnapshot": "상세 조회 값" }`; 성공 200, 입력 400, 인증 401, 변경/결제/업무 충돌 409다.

### HOS-1D-2 — 전체 주문취소 화면

IN_PROGRESS (2026-12-10): 기존 HOS 취소 모드의 헤더와 확인창을 전용 API에 연결하고, 확인 당시 스냅샷 고정·중복 제출 방지·지연 조회 및 오류 후 재조회 보호를 구현한다. 관련 화면/상태 테스트, TypeScript, ESLint 및 가능 범위의 실제 인증 화면 검증 후 결과와 한계를 기록한다. 서버 정책과 HOS-1E 미검증 기록은 유지한다.

구현 및 부분 검증 (2026-12-10): HOS 취소 모드 헤더에 44px 전체 취소 버튼과 확인창을 추가하고 상세 응답의 테이블·회차·스냅샷을 확인 시 고정한다. 전용 API에 회차 ID와 고정 snapshot만 보내며 동기 ref 잠금으로 중복 전체/개별 취소와 뒤로 가기를 차단한다. 회차 변경 시 확인 요청을 무효화하고, 취소 전 시작된 상세 조회는 버전으로 무효화한다. 성공·409·네트워크 오류 후 서버 상세를 다시 조회하며 재조회 실패 시 상세를 닫아 재전송을 막는다. 409는 서버 메시지, 인증 만료는 기존 HOS 처리를 사용한다. 개별 취소의 기존 동작을 유지하고 이전 전체 취소용 개별 API 우회 경로를 제거했다. 서버 코드는 이번 단계에서 변경하지 않았다.

신규 snapshot 캡처·회차 판별 단위 테스트 2건과 기존 수량·인원·할인·API 경로 테스트 포함 21건, TypeScript, 변경 파일 ESLint 및 diff check 통과. 실제 HOS 인증 HTTP/TEST DB 검증은 이번 UI 단계에서 실행하지 않았으며 이전 HOS-1D-1c 서버 검증과 구분한다. 실제 컴포넌트를 목 응답으로 구동하는 격리 Chrome 테스트를 추가했으나 DevTools `Runtime.enable` 시간 초과로 실행하지 못했다. 따라서 해당 컴포넌트 테스트, 실제 브라우저·스마트폰 화면, 클릭 중복·409·네트워크 오류 UI 및 화면 캡처는 미검증이다. 브라우저 테스트는 DB를 사용하지 않았으므로 합성 DB 데이터 생성·정리는 없다. 운영 배포 가능성은 판단하지 않았고 기존 HOS-1E 미검증 항목은 유지한다. 단계는 화면 검증 미완료로 IN_PROGRESS 유지.

### HOS-1D-2a — 실제 화면 및 API 연동 검증

IN_PROGRESS (2026-12-10). 기존 로컬 서버의 읽기 전용 DB 확인 API와 별도 직접 연결에서 모두 `TDK_POS_TEST` 확인. 샌드박스 내부 DB 접속은 `EACCES`였으나 승인된 직접 접속에서 TEST DB를 확인했다. 기존 서버와 브라우저는 종료하거나 재시작하지 않았다. 격리 Chrome 컴포넌트 테스트를 한 차례 재실행했으나 이전과 동일하게 DevTools `Runtime.enable` 시간 초과가 재발하여 더 재시도하지 않았다. 정확한 Chrome 내부 원인은 확인하지 못했다. 실제 컴포넌트, HOS 인증 브라우저와 스마트폰 화면은 열지 못했으며 캡처도 없다.

기존 실제 인증 HTTP 테스트 `--hos-full-detail-only` 통과: 일반 HOS 직원 취소 이력, 전용 API, 기존 주문의 전체 취소, 추가 주문 후 오래된 snapshot 409 및 주문 보존, 실제 결제 보호 메시지와 결제 데이터 보존을 서버 수준에서 확인했다. 정상/오류를 UI가 표시하는 방식이나 임시로 숨긴 품목과의 연결은 검증하지 않았다. `--controlled-hos-full-cancellation`도 통과: 별도 연결의 실제 잠금 대기와 중복 HOS 요청 한 건만 처리, 결제 및 추가 주문과의 경합, 취소 쓰기 후 강제 롤백을 확인했다. 이는 화면의 더블클릭 POST 횟수 확인이 아니다.

실행 태그 `ZZP3316f73be6f`와 `ZZP30de3e482e1`의 테스트 자체 정리 성공. 별도 TEST DB 직접 조회에서 합성 직원 675~677, 테이블 5622~5648, 회차 6251~6276, 주문·인증·메뉴·옵션 그룹 104~105·KDS 작업 4122~4127 및 각 합성 checkout 등의 기록된 범위 잔존 0건. 기존 수량·인원·할인·경로와 신규 snapshot 상태 테스트 21건 재실행 통과. 실제 브라우저 실패로 정상/취소 모드의 인원·버튼·확인창·임시 수정 복원, 숨긴 주문의 실제 UI 전체 취소, PIN 창 유무, 성공/409/결제/네트워크 오류 표시, 자동 재시도 방지, 이전 응답 및 회차 전환의 UI 경합, 모바일 배치·터치 영역은 미검증이다. 브라우저 사용 가능 시 합성 TEST 회차로 이 항목들을 직접 확인해야 한다. 서버 및 제품 코드는 이번 검증에서 변경하지 않았다. HOS-1D-2와 HOS-1D-2a는 실제 화면 미검증으로 완료 처리하지 않으며 기존 HOS-1E 이관 항목은 유지한다.

### HOS-1E — 최종 통합 검증 및 미검증 정리

IN_PROGRESS (2026-12-10): 기존 검증을 재사용하고 TEST DB와 기존 실제 인증 환경을 확인한 뒤, 독립 트랜잭션으로 HOS 상세 조회의 일관성을 우선 검증한다. QR 공용 인증·전역 KDS 및 기존 브라우저를 보호하고 실제 수행한 항목과 환경 제약을 구분한다. HOS-2와 디자인 개발은 시작하지 않는다.

이번 실제 검증: 서버 `/api/db-test`와 직접 `SELECT DATABASE()`가 `TDK_POS_TEST`임을 확인했다. `--hos-detail-consistency`는 제품 `readHosTableDetail`의 첫 실제 SELECT가 반환된 직후 테스트 프로세스 내부 프록시로 읽기를 보류하고, 독립 정상 POS 인증 HTTP가 변경·커밋한 뒤 읽기를 재개한다. 추가 주문, 부분 취소와 행사 재계산, 직접 금액 회차 할인, 실제 결제 완료 후 종료 및 새 회차·주문 생성의 네 사례에서 기존 읽기의 회차·인원·주문·할인·확정금액·snapshot이 변경 전 인증 HTTP 응답과 일치하고 이후 인증 HTTP는 변경 후 금액과 새 회차를 반환했다. 보류한 쪽은 동일 업무 함수의 전용 read-only repeatable-read 트랜잭션이며 실제 HTTP 자체를 중단시킨 실험은 아니다. 금액 할인은 SNS 전용 적용/해제가 아니다. 테스트 전용 게이트를 운영 API에 추가하지 않았다.

`--hos-integration-scope` 실제 인증 HTTP에서 STAFF 출처 성인 3·아동 1과 HOS 표시, 일행 내 추가 주문·부분 취소 후 각 HOS 회차 금액과 POS 일행 전체 금액의 범위 차이를 확인했다. 두 원본을 합석한 사례에서 각 원본 주문의 행사 1,000원 귀속을 유지하고 세 주문 중복 없이 HOS·POS 총액 14,000원이 일치했다. 앞선 실제 인증 HTTP에서 회차 할인·쿠폰·현금/카드 혼합결제 보호, HOS 실제 직원 이력, 실제 완료 checkout, 개별 품목·전체 취소, 일행·합석 보호를 확인한 기록도 유지한다. 이전 KDS 개별 업무 함수 실험에서는 취소된 작업 상태 변경 거부 및 재물질화 중복 방지를 확인했으며 이는 전역 동기화나 화면 검증은 아니다.

테스트 태그 `ZZP34b876b3cf2`, `ZZP371b81aeb96`, `ZZP3beebc6338a` 정리 성공. 독립 TEST DB 조회에서 직원 678~680, 테이블 5649~5661, 회차 6277~6291(새 회차 포함), 주문, 각 메뉴, 일행 443, 합석 관계, checkout·직원 세션·신뢰 토큰 잔존 0건. 관련 테스트 33건, TypeScript 및 변경 테스트 ESLint 통과. 이번 제품 코드 변경은 없으며 테스트 helper 및 통합 테스트 분기만 추가했다.

남은 범위: 독립 정상 QR 인증 환경 부재로 최초 승인·중복 승인·회차 생성 경합 및 QR 연결 회차 이동·고객 조회/추가 주문은 미검증이다. 기존 공용 TV 인증을 변경하거나 우회하지 않았다. 전역 KDS 동기화는 기존 다른 주문과 커서·조리 작업을 변경할 수 있어 실행하지 않았고 실제 KDS 화면도 미검증이다. 이전 두 차례 동일한 Chrome DevTools 초기화 시간 초과가 있어 같은 격리 Chrome을 재실행하지 않았고 정상 인증 브라우저를 확보하지 못해 HOS 실제 화면·UI/API, 중복 클릭, 409·네트워크 오류 화면 및 스마트폰 터치는 미검증이다. SNS 전용 할인 적용/해제, 서로 다른 HOS 직원의 동시 전체 취소, 실제 주문 후 옵션 변경 API도 미검증이다. POS 공용 인증은 기존 폐기 상태이며 다시 활성화하지 않았다. 인증 만료·직원 비활성·권한 회수는 이전 실제 API 검증 통과를 재사용한다. 위 결과는 기존 3b·3b-1·3c 및 1D-2·1D-2a의 미검증 상태를 대체하지 않는다.

HOS-2 개발은 이번에 확인한 범위에서 인증·결제·회차·취소 범위·데이터 일관성의 직접적인 결함이 발견되지 않아 진행 가능하다. QR 최초 승인과 회차 경합, QR 이동, 전역 KDS 및 실제 HOS/KDS 화면은 운영 배포 전 필수 검증이며 HOS-1E는 IN_PROGRESS를 유지한다. 운영 배포 여부는 승인하지 않았다.

### AI 도우미 개발 계획

AI-1A ADM API 키 보안 관리 → AI-1B OpenAI 공통 호출 및 연결 테스트 → AI-2A ADM AI 설정 → AI-2B 매장·음식 안내 → AI-2C 테스트 채팅 → AI-2D 매장 정보 보완 → AI-3A QR 주문 도우미 API → AI-3B 고객 채팅 → AI-4A 직원 참가 → AI-4B 양방향 통역 → AI-4C HOS 고객채팅 → AI-5 사용량·비용 → AI-6 최종 검증. HOS 등록 할인은 보류한다.

AI-1A IN_PROGRESS (2026-12-10): 기존 ADM 보안 API 화면, OWNER 재인증, 전송 검증 및 감사 로그를 재사용한다. TEST DB 계정의 CREATE 권한이 없어 신규 테이블 적용이 거부되었고, 기존 `system_settings`의 255자 제한 안에서 암호문을 분할해 단일 트랜잭션으로 저장하는 방식으로 조정한다. 인증 암호화·기본 OFF·서버 전용 조회·정상 인증 및 합성 키 검증을 수행하며 실제 키와 외부 OpenAI 호출은 사용하지 않는다.

구현 및 검증 (2026-12-10): 기존 `/tdkadm/security/api`의 공휴일 API 영역을 유지하고 OpenAI 관리 영역을 추가했다. `/api/admin/security/openai` GET/PUT/DELETE는 기존 승인된 ADM 신뢰 기기·개인 세션·OWNER 보안 재인증을 요구하고, 쓰기는 검증된 HTTPS와 동일 출처만 허용한다. `TDK_API_ENCRYPTION_KEY`의 32바이트 16진 마스터 키와 API 키를 분리하고, 서버 전용 AES-256-GCM·무작위 IV·태그·버전·제공자별 AAD로 암호화한다. DB에는 암호문 조각과 마스킹용 마지막 네 글자만 저장하며 기존 행 잠금으로 변경·ON/OFF·감사 로그를 원자적으로 처리한다. 기본 OFF, 미등록 활성화 거부, 빈 키 유지, 명시적 삭제 시 OFF, 키 불일치·변조 복호화 차단을 구현했다. 서버 전용 `getEnabledOpenAiApiKey`는 활성화된 정상 키만 반환한다. 실제 키와 외부 OpenAI 호출은 사용하지 않았다. 스키마와 마이그레이션은 변경하지 않았다.

TEST DB 및 기존 서버 DB 대상 확인 후 `tests/openai-settings.integration.mjs`: 기존 실제 HTTP 서버에서 합성 OWNER 조회 200·일반 관리자 403 확인. 합성 OWNER·일반 관리자, 테스트 프로세스에만 임시 마스터 키, 격리 루프백 HTTP 브리지 및 실제 라우트/Next 인증 컨텍스트로 등록·변경·빈 입력 유지·ON/OFF·미등록 ON 거부·삭제·DB 암호문·내부 복호화·변조·마스터 키 누락/변경·미인증/POS/HOS/QR 쿠키·비활성 및 오래된 세션·만료된 OWNER 재인증·타 출처/HTTP 차단·실제 직원 ID 및 성공 감사 기록을 확인했다. HTTPS 검증 헤더는 격리 테스트 브리지에서 모의했으므로 실제 Caddy HTTPS 전송 검증은 아니다. 마지막 실행 합성 직원 689~690을 포함해 직원 681~690과 관련 설정·OWNER·세션·신뢰 토큰·감사 기록의 TEST DB 직접 조회 잔존 0건, 새 테이블 0건. 중간 만료 검증은 DB·프로세스 시간대 차이 때문에 9시간 전이 즉시 만료되지 않아 실패했고 48시간 전의 확실히 만료된 세션으로 수정해 통과했다. 만료 경계 시각 자체는 확인하지 않았다.

관련 단위·기존 KASI 및 ADM 메뉴/API 경로 테스트 18건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 실제 브라우저 화면·실제 HTTPS 인그레스·기존 서버 프로세스에서의 키 쓰기 및 운영 환경 설정은 미검증이며 AI-1A는 IN_PROGRESS로 유지한다. 실제 키 등록 전 환경변수 설정·보안 백업과 승인된 배포/적용이 필요하다. HOS 기존 미검증과 등록 할인 보류는 그대로 유지하며 AI-1B 이후는 시작하지 않았다.

### AI-1A-1 — OpenAI 관리 참고정보 및 수정 모달

IN_PROGRESS (2026-12-10): 기존 OWNER·HTTPS·암호화·감사를 유지한다. (1) 기존 설정을 보존하는 선택 입력과 검증, 공통 잠금 및 버전 충돌 보호를 추가하고 (2) 읽기 전용 요약·수정 모달과 공식 사이트 링크를 구현한다. (3) TEST DB 합성 인증·데이터 및 동시 수정과 정적 검사를 수행한다. 실제 브라우저·Caddy HTTPS의 기존 미검증 기록과 HOS 기록은 유지한다.

구현 (2026-12-10): 기존 공휴일 API 영역을 유지하고 OpenAI 요약을 읽기 전용 행과 별도 스크롤 모달로 변경했다. 계정·결제·키 이름은 모두 빈 값으로 시작하며 사용자가 입력한 참고정보임을 표시한다. 카드 끝 4자리 검증과 전체 카드번호·명시된 비밀번호/CVC·키/토큰 패턴 거부를 서버에 추가했다. 자유 입력의 모든 민감정보를 기술적으로 식별할 수는 없으므로 입력 금지 안내를 표시한다. 공식 Platform·결제·사용량·API 키 주소를 새 탭 링크로 제공하며 로그인 후 실제 페이지 권한은 검증하지 않았다.

기존 `system_settings`에 참고정보 필드별 행을 저장하고 기존 메타 행의 버전을 하위 호환 기본값 0으로 확장했다. 기존 메타 행을 잠그고 버전이 일치할 때만 설정·키·감사 기록을 하나의 트랜잭션으로 변경한다. 충돌한 저장 또는 키 삭제는 409이며 모달에서 최신 정보를 명시적으로 다시 불러올 수 있다. 참고정보만 바꿀 때 암호문 조각을 다시 저장하지 않고 키 삭제는 참고정보를 유지하며 OFF로 바꾼다. OWNER 보안 재인증, 검증된 HTTPS와 동일 출처, AES-256-GCM 및 비밀정보 없는 감사 기록은 유지한다. 새 테이블과 DB 마이그레이션은 없다. PUT과 DELETE는 이제 조회 시 받은 `revision`이 필요하며 기존 화면을 함께 변경했다.

검증: 기존 TEST 서버와 직접 DB가 `TDK_POS_TEST`임을 확인했다. 합성 OWNER의 기존 서버 GET 및 일반 관리자 거부, 격리 HTTP 브리지에서 합성 정보의 등록·변경·조회, 4자리 유효성, 키·참고정보 독립성, 빈 키 유지, 삭제 시 참고정보 보존, 암호문 행 내용·수정 시각 불변, 잘못된 입력의 원자적 거부, 동일 버전 동시 PUT 두 건 중 200 한 건·409 한 건 및 오래된 삭제 409를 확인했다. 기존 암호화·활성화·변조·인증 만료 및 감사 테스트도 통과했다. 테스트 브리지의 HTTPS 표시는 모의이며 실제 Caddy HTTPS는 미검증이다. 첫 실행은 새로 허용한 참고정보까지 비밀로 간주한 테스트 단언이 실패했고, 응답의 암호문 조각을 검사하도록 수정 후 통과했다. 최종 태그 `AI1A6cd0bdbef2`, 직원 697~698; 이번 직원 691~698과 관련 설정·OWNER·세션·신뢰 토큰·감사 행은 별도 TEST DB 조회에서 잔존 0건이다.

단위·기존 보안/메뉴/경로 테스트 20건, TypeScript, 변경 파일 ESLint 및 diff check 통과. 이전 Chrome DevTools 초기화 제약이 반복된 기록에 따라 동일 브라우저 초기화를 반복하지 않았고 PC·모바일 실제 화면, 모달 클릭·취소, 실제 Caddy HTTPS 및 로그인 후 외부 링크는 미검증이다. AI-1A와 HOS 미검증을 유지하며 AI-1A-1은 실제 화면 검증 전까지 IN_PROGRESS다. AI-1B는 시작하지 않았다.

추가 확인: 서로 다른 합성 최고관리자 두 명이 동일 버전으로 동시에 저장한 실제 TEST DB 경합에서 한 요청 200, 다른 요청 409를 확인했다. 태그 `AI1A8e1cee2da4`, 직원 699~701의 설정·OWNER·세션·신뢰 토큰·감사 잔존 0건을 별도 DB 조회로 확인했다.

### AI-2A — ADM AI 도우미 기본 설정

IN_PROGRESS (2026-12-10): AI-1B 공통 호출·연결 테스트·모델 목록은 현재 소스와 기록상 구현되지 않았다. 이번 단계는 이 의존성을 가정하거나 외부 호출을 추가하지 않고 OWNER 전용 메뉴와 선택적 모델을 제외한 기본 설정의 저장·검증, 버전 충돌 보호 및 차단 기본값을 구현한다. 모델 선택은 실제 목록과 텍스트 생성 지원을 확인할 AI-1B가 준비될 때까지 미선택·비활성으로 유지한다. 비용 집계와 고객 서비스 차단 기능은 구현하지 않으며 실제 고객 AI는 활성화하지 않는다. TEST DB 합성 데이터만 사용하고 AI-1A·HOS 미검증 사항을 유지한다.

구현 및 검증 (2026-12-10): 최고관리자 메뉴 `AI 도우미 → 기본 설정`과 조회 전용 요약·수정 모달을 추가하고 별도 `/api/admin/ai/settings`에 기존 ADM 신뢰·OWNER 보안 재인증, 동일 출처 및 검증된 진입 경로를 적용했다. 기존 `system_settings`의 `ai_assistant_v1_` 필드와 버전 행을 별도 사용하며 변경 행과 감사 기록을 단일 트랜잭션으로 저장한다. API 키·계정·결제 설정 행은 변경하지 않는다. 최초 스위치 OFF, 모델 미선택, 횟수 5/10, 양쪽 글자 수 500, 출력 500 토큰, 시간 제한 30초, 보관 30일 및 비용 미설정이다. 숫자 범위와 타입, 지원되지 않은 모델, null 비용과 0원을 서버에서 구분한다. 별도 `getAiRuntimeSettings`는 API 키 OFF·미등록·오류를 차단하고 AI-1B와 비용 집행 기능이 없으므로 실제 주문·통역 가용성을 항상 false로 반환한다. 비용 설정은 원화 기록만 하며 달러 요금·환율·예산 집행은 구현하지 않았다.

TEST DB·기존 서버 대상 확인 후 `tests/ai-settings.integration.mjs`: 기존 실제 HTTP에서 합성 OWNER 조회 200과 비소유 관리자 403, 격리 HTTP 브리지에서 기본값·잘못된 숫자와 미지원 모델 거부·비용 null/0 구분·원화 한도 저장·두 OWNER 동시 PUT 200/409·감사와 기존 OpenAI 설정 불변을 확인했다. 별도 합성 키와 테스트 프로세스 전용 마스터 키로 전체 OpenAI OFF일 때 API 준비 false, ON일 때 준비 true이나 고객 주문/통역 가용성은 여전히 false를 확인했다. 합성 모델 목록은 순수 검증 테스트에서만 사용했고 외부 API 호출은 없다. 최종 태그 `AI2A9b324685dc`, 직원 708~710을 포함해 702~710의 합성 직원·OWNER·세션·신뢰·감사 및 AI/OpenAI 설정 잔존 0건을 별도 TEST DB 연결로 확인했다.

관련 단위·ADM 메뉴·경로 테스트 13건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 PC·스마트폰 UI 및 실제 Caddy HTTPS 쓰기는 검증하지 않았다. AI-1B가 없어 실제 사용 가능 모델 조회·텍스트 생성 능력 검증·모델 선택과 새로고침은 미구현이며, 모델 두 필드는 독립적으로 존재하지만 실제 서버는 현재 null 외 모든 값을 거부한다. 실제 비용 계산·예약·차단, 통역 횟수 집계, 채팅 저장/삭제는 미구현이다. AI-2A는 의존성과 실화면 검증 때문에 IN_PROGRESS를 유지하며 AI-2B를 시작하지 않는다. 기존 AI-1A·1A-1·HOS 미검증 기록을 유지한다.

### AI-1B — OpenAI 서버 공통 호출 및 관리자 연결 테스트

IN_PROGRESS (2026-12-10): Responses 및 모델 목록 공식 API와 기존 암호화/OWNER/AI 설정 구조를 확인한다. 서버 전용 공식 주소·OFF 차단·시간 제한·무재시도·표준 오류/사용량을 구현하고, 관리자 수동 연결 테스트는 키 세대 및 DB 직렬화로 지연 응답과 중복 요청을 보호한다. 실제 OpenAI 네트워크 호출 및 실제 키 없이 격리 모의 응답과 TEST DB로 확인하며 고객 AI 가용성은 false로 유지한다. AI-2A-1은 시작하지 않는다.

구현 및 검증 (2026-12-10): 공식 SDK 없이 Node 서버 `fetch`로 고정 `https://api.openai.com/v1/models` 및 `/v1/responses`를 사용하고 리다이렉트와 자동 재시도를 차단했다. 일반 모델 조회·생성은 기존 활성 키 조회를 사용하며 키 없음/OFF·마스터 키/복호화 오류를 구분한다. 생성 호출은 서버 AI 설정에서 모델·출력 토큰·시간 제한을 가져오고 `store: false`, 취소 신호, 입력/캐시/출력/추론/전체 토큰 및 요청/응답 ID와 성공·오류를 반환한다. 현재 승인된 텍스트 모델은 없으므로 실서버 생성은 모델 미선택/미승인으로 차단된다. 테스트 전용 로더에서만 가상 모델 정책을 주입해 가상 Responses 요청과 사용량을 확인했다. 목록은 텍스트 능력을 UNKNOWN으로 두고 일부 비텍스트 모델명은 참고용 범주 힌트만 제공한다. 실제 모델이나 외부 요청은 사용하지 않았다.

기존 API 관리에 수동 연결 테스트 및 결과 표시를 추가했다. `/api/admin/security/openai/test`는 OWNER 재인증·검증된 HTTPS·동일 출처를 검사한다. OFF 예외는 OWNER 전용 모델 조회로 한정된다. DB advisory lock과 별도 10초 시도 제한, 키 변경마다 증가하는 `keyGeneration`을 사용하고 관리자 정보 변경과 독립된 결과 행을 둔다. 키 변경·삭제는 결과를 무효화하고 테스트가 끝날 때 세대를 잠금 후 재확인한다. 일반 설정 revision은 테스트 결과로 변경하지 않는다. 최초 소스의 분할 암호문 읽기는 단일 SELECT이며 합성 키를 읽은 뒤 A→B→A 교체를 커밋하고 지연 응답이 무효화되는 TEST DB 실험을 통과했다. SELECT 실행 중 개별 조각 읽기를 제어한 실험은 수행하지 않았으므로 단일 SELECT의 동시 읽기 일관성은 소스 확인에 한정한다.

합성 최고관리자와 TEST DB를 사용한 격리 HTTP·모의 응답에서 OFF 일반 호출 차단 및 관리자 테스트 허용, 중복 실행·연속 호출 차단, 다른 관리자의 참고정보 동시 수정 보존, A→B→A 지연 결과 차단, 키 삭제 후 결과 제거, 잘못된 마스터 키에서 외부 호출 차단을 확인했다. 기존 인증·암호화·AI-2A 회귀도 통과하고 고객 가용성 false를 유지했다. 기존 서버의 합성 OWNER GET/비소유 거부는 실제 HTTP로 확인했으나 신규 테스트 POST의 HTTPS 인그레스는 브리지에서 모의했다. 최종 태그 `AI1A3a787abab5`, 직원 723~725 및 회귀 직원 711~725의 설정·OWNER·세션·신뢰·감사 행은 별도 TEST DB 조회에서 잔존 0건이다. 단위·기존 보안/메뉴/경로 테스트 26건과 별도 모의 Responses 테스트 1건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과.

실제 OpenAI 연결과 답변 생성, 실제 브라우저·Caddy HTTPS, 분할 암호문 SELECT 실행 중 동시 변경은 미검증이며 AI-1B는 IN_PROGRESS다. AI-2A-1에서 목록 및 텍스트 능력 근거를 검증하기 전에는 모델을 승인하지 않는다. 비용 계산·예산 예약·한도 집행 및 고객별 이용 횟수 차단을 구현·검증하기 전 고객 서비스를 공개하지 않는다. 기존 AI-1A·1A-1·AI-2A 및 HOS 미검증 상태는 유지한다.

### AI-2A-1 — 모델 선택 및 공통 호출 연동

IN_PROGRESS (2026-12-10): 공식 모델·가격 문서를 확인해 저비용 텍스트 모델의 명시적 승인표를 작성한다. 기존 수동 모델 조회의 잠금·키 세대를 재사용해 접근 가능한 승인 모델만 저장하고, AI 설정 선택과 생성 호출에서 같은 정책을 서버에서 검증한다. 실패·키 교체 시 선택값을 보존하고 목록은 무효화한다. 합성 키·모의 전송과 TEST DB로 확인하며 고객 가용성 false와 AI-1B 미검증을 유지한다.

구현 및 검증 (2026-12-10): AI-1B의 OWNER 수동 목록 조회와 AI-2A의 수정 모달·설정 버전을 재사용하여 주문/통역 모델을 독립 선택한다. 공식 Responses 텍스트 지원과 Standard 요금을 확인한 `gpt-6-luna`(입력/캐시/출력 $0.10/$0.01/$0.50), `gpt-5.6-luna`($0.20/$0.02/$1.20)만 저비용으로 명시 승인했다. 단위는 100만 토큰, 입력 272K 이하이며 지역 처리·캐시 쓰기 추가 요금은 별도다. 출처는 각각 https://developers.openai.com/api/docs/models/gpt-6-luna 및 https://developers.openai.com/api/docs/models/gpt-5.6-luna 이며 가격은 정확한 십진 문자열로 유지한다. 공통 호출은 Standard `service_tier=default`를 명시하고 미승인·가격 미확인·목록 미확인 모델을 서버에서 차단한다. 고객 AI 가용성과 예산 집행 준비 상태는 계속 false다.

목록은 기존 `system_settings`의 `api_openai_v1_models` 한 행에 승인 모델 ID·확인 일시·키 세대를 저장한다. 새 테이블이나 마이그레이션은 없다. 키 교체·삭제 및 조회 실패는 목록을 무효화하지만 선택 설정은 보존하며, 지연 응답은 키 세대 잠금으로 차단한다. 설정 저장은 revision과 키·목록 행 잠금을 사용하고, 기존에 선택된 사용 불가 모델은 자동 교체하지 않는다. API OFF여도 OWNER 수동 조회만 허용한다.

TEST DB 합성 OWNER·HTTP 브리지와 모의 모델/Responses 응답에서 서로 다른 모델 및 같은 모델 저장, 미승인·고가·임베딩 거부, OFF 호출 차단, 양 기능별 서버 선택, 중복 및 요청 제한, A→B→A 지연 응답 차단, 키 삭제·조회 실패 무효화, 선택값 보존, 두 OWNER 충돌 및 기존 키·계정 정보 독립성을 확인했다. 기존 실제 TEST 서버에서는 OWNER GET 및 비소유자 거부를 확인했으며 변경 POST의 HTTPS는 모의했다. 합성 직원 729~737의 직원·OWNER·세션·신뢰·감사·설정 잔존 0건을 별도 TEST DB 연결로 확인했다. 관련 단위/경로 테스트 24건과 TEST DB 통합 회귀, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 키·OpenAI API 호출은 사용하지 않았다.

실제 PC·스마트폰 브라우저 및 Caddy HTTPS, 실제 키를 사용한 모델 목록과 연결·생성은 미검증이다. 기존 브라우저 초기화 문제를 반복하지 않았으며 이전 단계 미검증 사항과 AI-1B·AI-2A 상태를 유지한다. 실제 유료 테스트 전 호출 시도 및 비용 보호가 필요하고 고객 공개 전 예산 집행과 이용 횟수 차단을 구현해야 한다. AI-2A-1은 구현과 모의 검증을 완료했으나 실환경 검증은 남아 있다. AI-2B는 시작하지 않는다.

### AI-2A-2a — 모델 관리 DB 스키마 검토 및 TEST DB 적용 준비

IN_PROGRESS (2026-12-10): MariaDB 호환성, 가격 이력 및 외래키·제약, SQL과 Drizzle 정합성을 검토한다. TEST DB 계정의 실제 생성 권한을 재확인하고, 없으면 권한을 변경하거나 다른 계정을 탐색하지 않고 관리자용 적용·복구 절차를 제공한다. DB 적용과 실제 저장 검증 전에는 완료하지 않는다. 기존 모델 정책과 다른 단계의 상태는 유지한다.

검토 결과 (2026-12-10): 직접 연결한 DB는 `TDK_POS_TEST`, MariaDB 10.11.18, 계정 `tdk_pos@%`이며 TEST DB 권한은 SELECT/INSERT/UPDATE/DELETE뿐이다. CREATE·ALTER·GRANT를 실행하지 않았다. 예상과 달리 이전 SQL 초안에 해당하는 `ai_models`, `ai_model_prices`, `ai_model_discovery_snapshots`, `ai_model_discoveries`, `ai_model_safety_policy` 다섯 테이블이 이미 존재하고 각각 0행이었다. `SHOW CREATE TABLE` 기준 모두 InnoDB/utf8mb4_unicode_ci이고 모델 ID는 ascii_bin이다. 이번에 테이블을 생성한 것은 아니다.

기존 초안에는 현재 가격 포인터의 같은 모델 참조, 승인 상태·승인 시각·통화·단위, 미확인 가격 NULL, 가격 제약 및 발견 스냅샷 외래키가 부족했다. 신규 설치 SQL과 Drizzle 선언을 보강하고 기존 빈 초안에만 적용할 TEST 전용 ALTER 스크립트를 별도로 작성했다. 두 SQL은 아직 실제 DB에서 실행하지 않았으므로 구문·제약 적용과 실제 스키마 일치는 미검증이다. TEST DBA용 적용 전 확인, 파일 선택, 부분 적용 복구 절차는 `db-migrations/20261210_ai_model_management_TEST_guide.md`에 기록했다. 서버 가격 승인 트랜잭션의 동시성 및 적용 기간 중복 방지, 기존 모델 이관은 AI-2A-2b에서 구현·검증해야 한다.

DB에 합성 데이터를 쓰지 않았고 기존 AI 설정·API 정보는 변경하지 않았다. 테이블 업그레이드와 저장·롤백·동시성·삭제 제한의 실제 DB 검증은 미완료로 남긴다. AI-2A-2a는 IN_PROGRESS이며 AI-2A-2b는 시작하지 않는다.

검사 결과: 가격 정책 단위 테스트 3건, TypeScript, 변경 TypeScript·테스트 파일 ESLint 및 추적 파일 git diff --check 통과(LF/CRLF 경고 있음). Drizzle 메타데이터에서 모델 ID의 ascii_bin 타입, 외래키와 CHECK 선언을 확인했다. SQL/마이그레이션은 신규 파일이므로 git diff --check의 추적 파일 검사에 포함되지 않는다. 실제 DB와 보강된 스키마는 아직 일치하지 않으며 새 코드의 DB 적용을 완료한 것으로 간주하지 않는다.

추가 확인 (2026-12-10): 이후 TEST DB에서 다섯 테이블의 SHOW CREATE TABLE을 다시 조회한 결과 보강된 열·인덱스·외래키·CHECK가 존재함을 확인했다. `db-migrations/20261210_ai_model_management_verify_test.sql`을 단일 TEST DB 연결에서 실행하여 합성 모델의 최초 OFF, NULL과 실제 0 구분, DECIMAL 소수 9자리, 서로 다른 가격 버전 및 현재 가격 참조를 확인한 뒤 ROLLBACK했다. 해당 합성 모델과 가격 잔존은 각각 0건이다. InnoDB AUTO_INCREMENT 값은 롤백되어도 증가할 수 있다. 전체 Drizzle 정합성의 자동 대조, 잘못된 참조·중복·삭제 제한, Drizzle 저장, 두 연결 동시성 및 기존 설정 불변의 별도 검증은 남아 있어 AI-2A-2a는 계속 IN_PROGRESS이며 AI-2A-2b를 시작하지 않는다.

PASS (2026-12-10): 사용자가 적용한 TEST DB 구조에 대해 `tests/ai-model-storage.integration.mjs`로 다섯 테이블의 Drizzle 열 수·타입·NULL·기본값, 기본키·인덱스·외래키 대상·CHECK 이름, InnoDB 및 모델 ID ascii_bin을 대조했다. Drizzle 합성 모델 두 개와 가격의 독립 저장, 기본 OFF·미확인 NULL·0·DECIMAL 소수 9자리, 동일 모델 ID와 가격 버전 중복 거부, 다른 모델 가격 및 없는 모델·목록 참조 거부, 모델 및 현재 가격 삭제 제한, 가격·상한 CHECK를 확인했다. 가격 포인터를 변경한 후 SAVEPOINT 롤백으로 기존 포인터·이력 유지와 최종 전체 롤백을 확인했다. 두 독립 연결에서 모델 행 잠금 중 가격 생성과 revision 증가 후 대기 중인 구버전 조건 갱신이 0행이 되는 것을 확인했다. 이는 DB 잠금 실험이며 AI-2A-2b API의 승인 트랜잭션·HTTP 409 검증을 대체하지 않는다.

합성 모델과 가격은 롤백 또는 해당 테스트 고유 ID에 한정한 삭제 후 두 연결에서 잔존 0건이며, 기존 AI 설정 및 OpenAI 설정의 값·변경자·변경 시각 해시가 실행 전후 동일했다. InnoDB AUTO_INCREMENT 값은 증가할 수 있다. 관련 정책 단위 테스트 3건, 통합 검증, TypeScript, 테스트 파일 ESLint 및 추적 파일 git diff --check 통과. AI-2A-2a 저장 기반의 선행 검증을 완료했으며 AI-2A-2b 구현은 시작하지 않았다. 기존 AI·HOS 단계의 다른 미검증 상태는 유지한다.

### AI-2A-2b — 모델 관리 서버 API 및 가격 이력

IN_PROGRESS (2026-12-10): AI-2A-2a PASS와 TEST DB 실제 스키마·저장·기존 설정 불변을 확인한다. OWNER 재인증·HTTPS·동일 출처를 유지하는 관리 API와 revision 기반 가격 이력 트랜잭션, 기존 고정 목록의 비파괴 초기화 방식을 구현한다. 모의 및 TEST DB 합성 인증·동시성으로 확인하고 화면, 동적 호출과 고객 서비스는 건드리지 않는다.

검증 (2026-12-10): `tests/ai-model-storage.integration.mjs`를 TDK_POS_TEST에서 재실행해 선행 스키마·저장·설정 불변 확인을 통과했다. `node --experimental-transform-types tests/ai-model-management.integration.mjs`로 합성 OWNER 두 명 및 일반 직원의 HTTP 인증·재인증·동일 출처, 신규 OFF·중복 거부, 독립 기능 설정, 가격 검증·이력·실패 롤백을 확인했다. 두 OWNER의 실제 DB 동시 가격 요청은 200과 409로 나뉘고 승인 가격은 하나였다. 기존 두 모델 초기화는 실제 TEST DB 트랜잭션에서 두 번 실행하여 모델·가격 중복과 기존 행 변경이 없음을 확인한 후 롤백했다. 지속 저장된 초기 데이터 이관은 수행하지 않았다. 테스트 고유 모델·가격·직원·발견 기록·감사 기록의 정리 후 직접 조회는 모두 0건이며 기존 AI 및 API 설정 해시가 동일했다. 초기 두 실행은 Node의 TypeScript 실행 옵션 부재로 로딩 전에 실패하고 합성 계정을 정리했다.

정책 및 기존 OpenAI 호출 모의 단위 테스트 10건, TypeScript 검사, 모델 관리 관련 ESLint 및 추적 파일 `git diff --check` 통과. 기존 호출 정책을 변경하거나 실제 OpenAI API를 호출하지 않았다. 안전 상한 미설정 시 정책 적합성은 false이며 실제 호출 연결은 여전히 비활성이다. 기존 두 모델의 접근 가능 여부는 확인하거나 추정하지 않았다. 화면·동적 공급자 연결과 고객 서비스 활성화는 범위 밖이다. 지속 저장 이관 및 운영 반영은 별도로 수행하지 않았으므로 AI-2A-2b 상태는 IN_PROGRESS로 유지한다. 기존 AI·HOS 미검증 항목은 그대로 둔다.

### HOS — 주문내역 하단 홈 버튼

IN_PROGRESS (2026-12-11): 기존 주문내역 뒤로가기와 미전송 주문·취소 처리 정책을 확인하고 같은 이동 함수를 하단 홈에 연결한다. 다섯 버튼의 모바일 배치와 기존 버튼·금액 표시를 검증하며 AI 및 기존 HOS 단계의 미검증 상태는 유지한다.

PASS (2026-12-11): 주문 작업 하단의 주문추가 왼쪽에 집 아이콘과 홈을 추가하고 기존 `requestLeaveDetail`을 재사용했다. 미전송 장바구니는 기존 확인창을 거치고, 취소 초안은 기존처럼 테이블에 유지한다. 실제 앱 스타일과 모의 응답을 사용하는 격리 Chrome 컴포넌트 시험에서 320px·390px 화면의 다섯 버튼 균등 배치와 가로 넘침 없음, 홈 및 기존 상단 뒤로가기 반복 이동, 주문추가·주문취소·고객·인원 버튼, 미전송 장바구니 확인과 무저장 이동, 취소 초안 보존 및 기존 전체 취소 확인 흐름을 확인했다. 주문 수량·인원·할인 표시 단위 테스트 13건, TypeScript 및 변경 파일 ESLint 통과. 실제 스마트폰·실제 매장 서버 화면은 미검증이며 기존 HOS·AI 미검증 상태는 그대로 유지한다. DB·서버 재시작·배포는 수행하지 않았다.

### HOS — 주문내역 테이블 번호 baseline 정렬

PASS (2026-12-11): 주문내역 헤더의 테이블 번호 영역에만 `items-baseline`을 적용했다. No.와 숫자의 기존 글자 크기(12px/24px), 색상, 굵기, 간격, 뒤로가기·헤더 높이 및 우측 인원 위치는 유지했다. 실제 앱 CSS를 적용한 격리 Chrome 렌더링을 화면 이미지로 확인하고 한 자리·두 자리·세 자리 번호에서 baseline 정렬 속성을 확인했다. 기존 헤더 뒤로가기, 홈, 하단 버튼·장바구니와 주문취소 검증도 통과했다. TypeScript, 변경 파일 ESLint, 추적 파일 `git diff --check` 통과. 실제 스마트폰·매장 서버 검증은 미실시다. 기존 HOS 및 AI 단계의 미검증 항목은 유지한다.

### HOS — 주문내역 구분선 단순화

IN_PROGRESS (2026-12-11): 주문 항목 사이 반복 구분선을 제거하고 최종 주문금액 위의 기준선 하나만 남긴다. 취소 모드의 중간 합계 구분선도 제거하며 주문·할인 계산과 데이터는 변경하지 않는다.

PASS (2026-12-11): [HosHome.tsx]의 주문내역 목록에서 항목 간 `divide-y`를 제거해 메뉴 블록마다 반복되던 선을 없앴다. 취소 모드 상품합계 블록의 추가 `border-t`도 제거했으며, 최종 주문금액 위의 `border-t` 하나를 목록과 합계를 나누는 메인 선으로 유지했다. 메뉴명·옵션·수량·금액, 할인 표시 JSX/색상 및 취소선은 수정하지 않았다. 앱 Tailwind 스타일을 적용한 390px 격리 Chrome 렌더링에서 목록과 최종 금액 사이 단일 라인을 화면으로 확인했고 기존 HOS 브라우저 회귀 흐름 통과. TypeScript, 변경 파일 ESLint 및 추적 파일 `git diff --check` 통과. 렌더링 데이터는 합성 단일 메뉴이며 실제 매장 할인 데이터·PC/모바일 기기 화면은 검증하지 않았다. AI·기존 HOS 미검증 항목은 유지한다.

### AI-2A-2c — ADM 모델 관리 화면 및 수정 팝업

PASS (2026-12-11): 기존 모델 관리 GET/POST 계약과 OWNER 인증을 재사용해 조회 중심 화면, 등록·수정 및 가격 승인·이력 모달을 구현했다. 신규 발견 모델 수처럼 API가 제공하지 않는 정보는 미지원으로 표시했다. AI 호출·기본 설정 연동·가격 자동 조회는 시작하지 않았다.

구현 및 검증 (2026-12-11): AI 도우미 하위에 기본 설정/모델 관리 메뉴를 추가하고 `/tdkadm/ai/models` 화면을 만들었다. 페이지 진입은 기존 `getOwnerSecurityState` 및 `OwnerSecurityPrompt`를 재사용한다. 기존 `/api/admin/ai/models` GET/POST 계약으로 목록·상세 이력·등록·수정·가격 승인·기본 모델 수동 초기화를 연결했다. 등록은 신규 ID만 입력하고 새 모델 스위치는 API 기본값 OFF다. 수정 ID는 읽기 전용이며 revision 409에서 초안을 덮지 않고 사용자가 최신 조회를 선택한다. 가격 모달은 USD/1M 정확 십진 문자열, 캐시 미지원/실제 0 구분, 날짜·출처·조건, 기존 가격 비교와 새 버전 승인을 제공한다. 과거 이력은 조회 전용이며 버전·가격·기간·출처·승인 관리자 ID를 표시한다. 공식 가격은 새 탭으로 이동한다. 신규 발견 수는 API에서 제공하지 않아 미지원으로 표시하고, 가격/모델 페이지 조회나 기본 초기화의 자동 실행은 없다. 실제 사용 가능 여부와 차단 사유를 승인 상태와 나누어 보여주며 상한 미설정은 명시한다.

메뉴 및 가격 정책 단위 테스트 8건, 관리자 모델 합성 HTTP/TEST DB 통합 검증, TypeScript, 신규·수정 파일 ESLint 및 `git diff --check` 통과. 통합 테스트 합성 모델·가격·직원·검색·감사 행은 정리 후 모두 0건이다. 별도 TEST DB 조회에서 정상 초기 모델 2건과 승인 가격 2건(버전 71/72)이 테스트 전후 동일한 해시로 유지되며 안전 정책 행은 없음을 확인했다. 실제 브라우저/PC·스마트폰 UI 상호작용은 이 실행에서 인증된 ADM 브라우저를 사용할 수 없어 미검증이다. 기존 Chrome 초기화 시도를 반복하지 않았다. 공통 호출 정책, AI 기본 설정 코드, DB 스키마 및 API 키는 이 변경에서 건드리지 않았다. AI-2A-2b-1의 커밋 후 재실행 검증 미완료 상태와 기존 AI/HOS 미검증 항목은 그대로 유지한다. AI-2A-2d 이후 단계는 시작하지 않는다.

### AI-2A-2b-1 — 기존 모델 초기 데이터 지속 저장 검증

IN_PROGRESS (2026-12-10): TEST DB 연결과 기존 설정·모델 상태를 먼저 확인한다. 기존 OWNER 재인증 경로와 이관 함수를 사용해 초기 데이터를 커밋하고, 독립 연결에서 저장값과 반복 실행의 불변성을 검증한다. 미확인 접근 상태와 안전 정책, 기존 설정 및 공통 호출 정책을 유지한다.

사전 확인 (2026-12-10): `tests/ai-model-seed-inspect.mjs`의 별도 연결에서 `SELECT DATABASE()`가 `TDK_POS_TEST`임을 확인했다. 대상 두 모델과 가격은 각각 0건, 안전 상한 행은 없고 활성 OWNER는 1명이다. system_settings 전체 140행의 값·메타데이터 해시는 `ecefd7af4596950a9f1db9fa5bdfa01e8323b0e11c810cea0beddeef8bbf8055`이며 원문이나 비밀값은 출력하지 않았다. 기존 `seedReviewed`는 실제 OWNER ID를 생성·승인 및 감사 기록에 넣고 API는 기기 신뢰·로그인과 5분 이내 보안 재인증을 요구한다. 인증된 실제 OWNER 세션 및 현재 소스와 TEST DB에 연결된 ADM 서버 경로를 아직 확보하지 못해 직접 호출하거나 합성 관리자를 실제 작업자로 기록하지 않았으며 초기 데이터 커밋은 미실행이다. 단위 테스트 5건, TypeScript, 점검 스크립트 ESLint 및 추적 파일 diff 검사를 통과했다. 실제 커밋과 독립 연결 재조회·반복 실행 이후에만 완료 처리한다.

부분 검증 (2026-12-11): 사용자가 로컬 ADM의 TEST DB 확인 및 인증 후 `seedReviewed`를 실행해 HTTP 200을 받았다. 독립 연결에서 대상 모델과 가격이 각각 0건에서 2건으로 증가한 실제 커밋을 확인했다. `gpt-6-luna`의 승인 가격 버전은 71, 입력/캐시/출력 USD 0.10/0.01/0.50이고 `gpt-5.6-luna`는 버전 72, USD 0.20/0.02/1.20이다. 두 가격은 기존 출처·2026-12-10 확인일·Standard 입력 272K 이하 및 지역 처리·캐시 쓰기 추가 요금 제외 조건을 유지한다. 현재 포인터는 같은 모델의 APPROVED 가격을 가리키며 bounded_rates_verified는 0이다. system_settings 전체 140행 해시는 사전 확인과 동일하다. 관리 정책 조회에서 안전 상한 미설정, 두 모델의 접근 미확인 또는 불가, 주문·통역 정책 적합성 및 callable false를 확인했다. 실제 접근 여부를 조회하지 않았고 초기 데이터는 보존했다.

사용자 요청에 따라 두 번째 인증 초기화는 나중으로 보류했다. 따라서 커밋 후 실제 재실행의 무변경·중복 방지는 아직 미검증이며 AI-2A-2b 및 AI-2A-2b-1을 완료 처리하지 않는다. 재실행 전 기준 모델 해시는 `543bf9232f559302a55f6a85ae6f3f05a6b1bdd742ec6084a140b60d8b5a3caf`, 가격 해시는 `ff9e83897bac33990fbdff528f3eefbc52601e302a80f848c22e3fc8469ca862`이다. 이번 추가 검증은 합성 데이터를 생성하지 않았고 빌드·서버 재시작·배포를 수행하지 않았다. 기존 AI·HOS 및 실제 브라우저·Caddy HTTPS·OpenAI 연결 등의 미검증 상태를 유지한다.

### AI-2A-2 — ADM 모델 목록·가격 조회 및 사용 승인 관리

IN_PROGRESS (2026-12-10): 기존 승인·조회·인증·DB 제약과 공식 가격 데이터의 안정성을 먼저 확인한다. 전용 저장 구조 및 안전한 이전 방식을 설계하고, 목록·가격·승인 관리와 호출 직전 검증을 구현한다. 각 단계는 합성 데이터와 모의 응답으로 검증하며 고객 서비스 false, 기존 미검증 사항 및 운영 DB 금지를 유지한다. 공식 가격 자동 조회가 안전하지 않으면 미완료로 기록한다.

부분 구현 및 검증 (2026-12-10): 기존 `system_settings.setting_value`는 varchar(255)이고 기존 조회 캐시는 두 코드 승인 모델만 보유한다. TEST DB 계정의 권한은 SELECT/INSERT/UPDATE/DELETE만 있어 테이블 생성 권한이 없다. 권한 변경이나 DDL 실행은 하지 않았다. 모델·승인 가격 이력·키 세대별 발견 스냅샷·단가 상한용 Drizzle 스키마와 미적용 SQL 초안을 준비했다. 미확인·0달러·캐시 미지원 구분, 9자리 십진 가격, 조건 변경/인상/인하 비교, 확인되지 않은 상한·접근·권한·종료 모델 차단의 순수 정책 함수를 추가했으나 실제 호출 경로에는 아직 연결하지 않았다.

공식 가격표는 Standard 외에도 서비스 등급, 긴 문맥, 캐시 쓰기 등 별도 요금이 포함되어 단순 HTML 숫자 추출을 신뢰할 수 없다. 안전한 기계 판독 데이터 및 조건 확인이 아직 구현되지 않았으므로 자동 조회는 미완료다. 단위 테스트 3건, TypeScript 및 변경 파일 ESLint를 통과했다. TEST DB에 합성 데이터를 생성하지 않았고 실제 API를 호출하지 않았다. 메뉴·모달·관리 API, 수동 가격 저장, 가격 이력 트랜잭션, 동적 승인 연결 및 기존 모델 이관은 아직 미구현이다. 실제 DB 동시성·보안·브라우저·Caddy 검증도 미완료이며 본 단계는 IN_PROGRESS다. AI-1B·AI-2A와 HOS 등의 기존 미검증 상태는 유지한다.

### HOS — Next.js 개발 도구 PointerCapture 오류

IN_PROGRESS (2026-12-11): 오류 스택의 `draggable.tsx`는 앱의 HOS 코드가 아니라 설치된 Next.js 16.3.5 `next-devtools` 소스맵의 `dev-tools-indicator/draggable.tsx`로 확인했다. 기존 `cancel()`은 활성 캡처인지 확인하지 않고 `releasePointerCapture`를 호출했고, 포인터 ID가 `pointerdown`에서 고정되지 않았으며 `pointercancel`·`lostpointercapture`와 unmount 리스너 정리가 없었다. 이에 특정 비활성 ID를 후속 포인터 종료가 해제하거나 Fast Refresh/unmount 뒤 남은 전역 리스너가 정리하면서 `NotFoundError`가 발생할 수 있다. 실제 사용자 세션에서 예외 직전 어떤 이벤트 순서가 발생했는지는 로그가 없어 확정하지 않는다.

`scripts/patch-next-devtools-pointer-lifecycle.mjs`를 추가하고 `postinstall`에 연결해 Next 개발 도구 번들과 소스맵에 제한적 패치를 적용한다. 포인터별 상태 추적, primary pointer만 허용, pointerup/cancel/lost capture 식별 및 종료, `hasPointerCapture` 확인 후 해제, NotFoundError만 제한 처리, unmount cleanup을 반영했다. 반복 적용 및 패치 산출물 검증 테스트 2건, TypeScript, 변경 파일 ESLint가 통과했다. Next devtools 드래그 함수는 Next 전역 오류 표시기 전용이며 HOS의 주문내역 하단 홈 버튼과 직접 호출 관계가 없다. HOS `HosTableCanvas`는 별도 포인터 캡처를 사용하고 수동 `releasePointerCapture` 호출은 없어 이 오류 스택의 직접 원인으로 확인되지 않았다.

브라우저/PC 마우스, 실제 스마트폰 터치, 탐색 중 드래그/unmount 및 Fast Refresh 뒤 콘솔 재발 검증은 미실시다. 기존 실행 서버를 재시작하지 않았고, 패치가 실제 브라우저 번들에 반영된 상태도 확인하지 않았다. 따라서 런타임 회귀 검증은 미완료로 유지한다. 기존 HOS 및 AI 단계의 미검증 항목도 변경하지 않는다.

### AI-2A-2d — AI 기본 설정 및 OpenAI 공통 호출의 동적 정책 연결

IN_PROGRESS (2026-12-11): 기존 호출·모델 정책, 관리자 설정 경로, 키 세대별 모델 발견 저장소 및 TEST DB를 먼저 확인한다. AI-2A-2c의 인증 구조와 모델 관리 기능을 재사용하고, 가격 상한/선택 가능 모델/호출 직전 동적 정책을 서버에서 fail-closed로 연결한다. 고객 주문 도우미와 통역의 실제 가용성은 false로 고정하며, OpenAI 외부 호출은 하지 않는다.

단계:

1. PASS — Next.js Route Handler·Server/Client 경계 문서와 AI 구현을 확인하고 TEST DB에서 초기 모델 2건 및 승인 가격 버전 71·72를 읽기 전용 조회했다. 단가 상한 행은 없다. 두 가격의 `bounded_rates_verified=0`, 현재 API 접근 미확인, 모델 정책 적합성 false 및 callable false를 확인했다. API 키·계정 메타데이터는 사전 비교 대상으로 유지하며 두 번째 초기 이관은 실행하지 않는다.
2. PASS — Three exact decimal safety caps (input, cached input, output) are stored without new tables: the existing ai_model_safety_policy row stores input/output and revision metadata, while system_settings stores the cached-input string under ai_model_cached_input_cap_v1. An actual TEST DB transaction test confirmed normalization, audit, invalid-input rejection, and two-writer stale-revision 409; all synthetic rows were removed.
3. PASS — AI settings read/write now use registered managed-model eligibility per purpose, with current key-generation discovery checks. Existing saved model IDs remain visible and preserved when unavailable; new selections are rejected unless all policy checks pass. TEST DB HTTP integration confirmed the two seed models remain ineligible with API access unconfirmed and caps unset.
4. PASS — The provider removed the static model allowlist and rechecks settings, enabled key generation, latest discovered access, approvals, current price version/conditions, shutdown state, and all caps under row locks. It starts the fixed HTTPS Responses request before releasing those locks and returns an immutable exact-decimal price-version snapshot. Mocked transport tests cover allowed, policy-blocked, and runtime-disabled requests.
5. PASS (source-level) — ADM safety-cap fields, revision conflict handling, last editor/time, registered model options with independent ORDER/TRANSLATION eligibility reasons, and unregistered discovery registration links were added. The existing explicit probe button remains user initiated. Actual browser interaction was not run.
6. PASS (TEST DB scope) — A synthetic owner HTTP integration verified settings owner/re-auth authorization, employee denial, model option policy reasons, invalid model rejection, cost null/zero, conflict handling, and runtime false. A separate DB transaction test verified exact cap storage and concurrent revision conflict. Both cleaned their synthetic rows. The earlier model-management HTTP integration remains the evidence for its route guard and price-version transactions.

7. UNVERIFIED — No live OpenAI request or key was used. Customer order/translation availability and budget readiness remain false. No production DB, schema migration, actual browser/PC/mobile, or Caddy HTTPS validation was performed. TEST DB read-only before/after hashes matched; initial models and price versions 71/72 are unchanged, and no safety-cap row remains. AI-2A-2b and 2b-1 follow-up statuses are unchanged. AI-2A-2e and later stages were not started.

### PRINT-1A-1 — QR 라벨 출력 규격 및 출력 형식 변경

IN_PROGRESS (2026-12-11): 기존 ADM QR 관리의 A4 인쇄 및 PNG/ZIP 내보내기는 보존하면서, 50×50mm QR 전용 라벨 규격과 선택형 테이블 번호 출력을 구현한다. 기본 형식은 QR만 45×45mm, 선택 형식은 40×40mm QR과 No.10 테스트 표기다. 형식별 위치 보정값을 독립 저장하고, 용지 경계를 넘는 배치는 거부한다. 테스트 QR은 실제 QR 주문 토큰과 무관한 고정 테스트 URI를 사용한다. 기존 QR 발급·재발급, AI/HOS, 운영 DB, 배포 및 서버 재시작은 범위에서 제외한다.

단계:

1. PASS (source 확인) — 기존 A4 인쇄, PNG/ZIP 내보내기와 라벨 프린터 설정 부재를 확인했다.
2. PASS (source/type/API manifest) — 관리자 권한, 동일 출처·HTTPS 검사, 저장 revision 잠금과 stale 요청 409 처리를 구현했다. TypeScript 및 API manifest 검사를 통과했다.
3. PASS (source/unit) — 공유 라벨 artwork, 50×50mm 인쇄 및 형식별 레이아웃을 구현했다. 출력 모델/QR 단위 테스트 4개를 통과했다.
4. IN_PROGRESS — API 경로/host 정책 회귀 테스트 32개, TypeScript, 변경 파일 ESLint와 git diff --check를 통과했다. 실제 TEST DB 쓰기·독립 연결 확인, 브라우저 미리보기/인쇄 및 Xprinter 출력은 미검증이다.

구현/검증 결과 (2026-12-11): PRINT 설정 페이지에 QR 라벨 형식 선택, 형식별 독립 X/Y 보정, 미리보기 및 테스트 인쇄를 추가했다. `qr_label_print_v1` system_settings 값에 QR_ONLY/TABLE_NO, 양쪽 보정값, revision을 저장하며, 실제 수정 시 관리자 ID/시각과 감사 로그를 같은 트랜잭션에서 기록한다. stale revision은 409, 잘못된 범위는 400으로 거부한다. 공유 `QrLabelArtwork`가 미리보기와 인쇄에 동일 적용되고 이후 테이블 라벨 출력에서도 재사용할 수 있다. A4 및 PNG/ZIP 컴포넌트와 발급 API는 수정하지 않았다.

1. PASS (source 확인) — A4 기존 페이지 규격 및 PNG/ZIP 경로를 확인했고 QR 라벨 프린터 설정은 기존에 없음을 확인했다.
2. PASS (source/type/API manifest) — 관리자 QR 권한, 동일 출처 및 검증된 HTTPS/로컬 개발 HTTPS 쓰기 조건, revision 잠금/충돌, 감사 기록을 구현했다. API manifest 테스트와 TypeScript 검사를 통과했다.
3. PASS (source/unit) — 50×50mm, QR_ONLY 45mm, TABLE_NO 40mm+No.10, 흑백·Quiet Zone 4 모듈, 기본 0 보정 및 형식별 보정 보존을 구현했다. QR 모델/출력 단위 테스트 4개 통과.
4. IN_PROGRESS — API 경로/host 정책 회귀 테스트 32개, TypeScript, 변경 파일 ESLint, `git diff --check` 통과. `.env.local`의 DB_NAME은 TDK_POS_TEST로 설정돼 있으나 이번 단계에서는 DB 연결/쓰기와 독립 연결 지속성 확인을 하지 않았다. 실제 브라우저 미리보기·인쇄 대화상자 및 Xprinter 437B 출력도 미검증이다.

실제 TEST DB 쓰기, ADM HTTP 권한 요청, 브라우저 인쇄 및 프린터 검증은 남아 있다. 운영 DB 접근, DB 데이터 변경, 서버 재시작, 배포, 커밋 및 푸시는 수행하지 않았다.

### ADM-QR-UI-1 — QR 발행·관리 화면 단순화 및 메뉴 재구성

IN_PROGRESS (2026-12-11): 기존 `/api/admin/qr-codes` API, QR 일괄 발행 및 테이블 교체 준비 확인을 거쳐 화면에서 기능만 재배치한다. 기본 수량은 1개로 설정한다. 선택 테이블 교체는 등록된 테이블 데이터만 쓰며 일반 QR 선택 상태와 별도 유지한다. A4 인쇄와 PNG/ZIP 저장 로직, 연결 변경, 테스트창, 폐기 확인은 재사용하고 서버/API/DB 동작은 변경하지 않는다. 라벨 프린터는 PRINT-1B/1C 기능이 실제 준비되지 않았으므로 준비 중으로 비활성화한다.

단계:

1. PASS (source 확인) — 기존 발행, PREPARE_TABLES, 연결 변경, A4, 개별/ZIP PNG, 개발 테스트창, 활성화 및 폐기 함수의 API 호출을 확인했다.
2. PASS (source/type) — 기본 수량 1개, 발행 모드 선택, 등록 테이블 데이터 선택, 검색 아이콘/검색 초기화, 단일 조회 조건, 현재 목록 선택 및 선택 상태 초기화를 구현했다.
3. PASS (source/type) — 인쇄/A4 및 PNG 팝업, 준비 중 라벨 인쇄, 카드별 더보기와 연결 변경 팝업을 추가했다. 기존 QR 서버 API와 실제 기능 처리는 수정하지 않았다.
4. IN_PROGRESS — 관리자 메뉴 5개 및 API manifest/host 정책 6개 테스트(총 11개), TypeScript, 변경 파일 ESLint, git diff --check 통과. 실제 ADM 브라우저/PC·모바일 화면 및 HTTP 기능 회귀는 미검증이다.

구현/검증 결과 (2026-12-11): QR 화면 기본 상단은 QR 발행, 인쇄, PNG 파일 저장, 더보기, 검색, 새로고침으로 단순화했다. 발행 팝업은 일반 발행(기본), 선택 테이블 준비, 전체 테이블 준비를 제공하며 기본 수량은 1개다. 검색/조회 조건/새로고침 시 현재 선택을 초기화해 숨겨진 QR이 저장 대상으로 남지 않게 했다. PNG ZIP 요청은 현재 조회 조건과 선택 상태를 기준으로 하며 선택이 없으면 실행되지 않는다. 개별 메뉴의 연결 변경, PNG, 테스트창, 교체 QR 활성화, 사용 기록, 폐기를 기존 함수에 연결했다. 폐기 확인과 교체 활성화 확인은 기존 window.confirm을 유지했다. 상단에는 일괄 폐기 API가 없어서 새로 만들지 않았다.

A4 인쇄는 기존 `window.print()`와 현재 조회 목록 흐름을 유지했다. 인쇄 선택창에 기존 A4 인쇄와 비활성화된 라벨 프린터 준비 중 항목을 표시한다. PNG 팝업에서는 투명/흰색 배경, 선택 개수, 최대 500개 안내를 제공하고 기존 개별 PNG/ZIP 다운로드 함수를 재사용한다. 라벨 프린터 구현, 서버/API/DB 동작은 변경하지 않았다.

회귀 단위 테스트 11개, TypeScript, QrCodeManager ESLint, `git diff --check`가 통과했다. TEST DB는 접속하거나 변경하지 않았다. 실제 QR 발급·교체·연결·폐기 HTTP 호출, 브라우저 UI 및 PC/모바일 시각 검증은 수행하지 않았으며, 기존 QR 및 테이블 연결 상태를 수정하지 않았다. 기존 PRINT/AI/HOS 기록과 미검증 상태를 유지한다.

### PRINT-1B — 실제 QR 개별 라벨 인쇄 및 인쇄 메뉴 연동

IN_PROGRESS (2026-12-11): 기존 선택 QR, 공통 QrLabelArtwork, qr_label_print_v1 설정 및 QR PNG 생성기를 재사용한다. 선택 QR 하나만 현재 인쇄 가능 상태로 다시 확인해 50×50mm 한 장 인쇄를 제공한다. TABLE_NO에서는 현재 테이블 또는 교체 준비 대상의 실제 번호만 표시하고 번호를 확인할 수 없는 QR 인쇄를 막는다. 기존 QR 토큰·연결·상태는 변경하지 않는다. TEST DB 저장 확인도 함께 수행하되 기존 설정이 있으면 덮어쓰지 않는다.

단계:

1. IN_PROGRESS — 기존 QR 선택/상태, 인쇄 설정·공통 artwork, 이미지/PNG 인증 API와 A4 인쇄 경로를 확인한다.
2. PENDING — 비활성 라벨 인쇄 메뉴를 선택 QR 1개 전용 미리보기 및 실제 브라우저 인쇄로 연결하고 일괄 인쇄는 막는다.
3. PENDING — 현재 연결 또는 준비 대상 번호, 폐기 상태, 출력 설정 및 PNG 생성기를 재사용하는 안전한 읽기 경로를 추가한다.
4. PENDING — TEST DB 설정 저장·독립 연결·stale revision 검증, 테스트, TypeScript, 변경 파일 ESLint, git diff --check 및 가능한 브라우저 인쇄 검증을 기록한다.

구현/검증 결과 (2026-12-11): 기존 인쇄 메뉴의 라벨 프린터 항목을 QR 한 개 선택 시 활성화되도록 연결했다. 선택 0개는 비활성화하고, 2개 이상은 다음 단계에서 일괄 인쇄가 지원된다는 안내와 함께 비활성화한다. A4 다중 인쇄는 기존 경로를 유지한다. 별도 관리자 인증 GET `/api/admin/qr-codes/[qrCodeId]/label`은 선택 QR의 현재 관리번호·연결/준비 테이블·상태와 PNG data URL만 반환한다. QR 토큰 문자열은 응답 필드나 로그에 넣지 않고, 폐기 상태는 409로 차단한다. 출력 직전에도 설정과 QR 상태를 재조회하여 폐기·설정 변경을 반영한다. 요청은 읽기만 수행하며 QR 발행·폐기·활성화·테이블 변경을 하지 않는다.

`QrLabelArtwork`, `renderAdminQrPng`, `qr_label_print_v1` 조회를 재사용한다. QR_ONLY는 50×50mm 페이지의 45×45mm QR, TABLE_NO는 40×40mm QR과 실제 연결 테이블 또는 교체 준비 대상 번호를 쓴다. 번호를 확인할 수 없으면 인쇄를 차단한다. 형식별 X/Y 보정치를 적용하고 배율 100%·여백 없음 안내를 표시한다. 미리보기 이미지 디코딩 후 브라우저 `window.print()`를 호출하며 A4 `@page` 규칙을 라벨 인쇄 중 비활성화한다. 브라우저에서 프린터 자동 선택이나 출력 성공 판정은 하지 않는다.

PRINT-1A-2 지속 저장 확인: 사전 독립 연결 조회에서 `TDK_POS_TEST` 및 애플리케이션 pool의 대상 DB가 일치했고 `qr_label_print_v1` 행은 없었다. 기존 값을 덮지 않고 기본 QR_ONLY/0 revision/두 형식 오프셋 0의 설정 행을 서비스 트랜잭션으로 한 차례 커밋했다. 이후 별도 DB 연결 및 앱 서비스 양쪽에서 같은 JSON을 읽었다. 잘못된 오프셋은 저장 전에 거부되었고 revision 충돌 서비스 예외 후 값이 그대로임을 재조회했다. 초기값 생성 경로가 동등 설정 insert이므로 관리자 변경 감사 행과 updatedBy는 생성되지 않았다. 기존 사용자 설정을 변경하거나 복원하지 않았다. DB 동시 변경 2관리자 HTTP 409 및 실제 HTTP 인증 요청은 수행하지 않았다.

검증: QR 라벨 모델/레이아웃 단위 테스트 6/6, API route manifest 및 호출·host 정책 테스트 6/6, TypeScript `tsc --noEmit`, 대상 변경 파일 ESLint, `git diff --check` 통과. 실제 브라우저 인쇄 미리보기와 페이지 수, 50×50mm 출력, Xprinter 437B 실물 인쇄·스캔은 미검증이다. 선택/미선택·폐기 HTTP 동작, 인쇄 취소 후 QR/테이블 불변은 소스 및 유닛 수준 확인만 했고 실제 ADM 브라우저 시나리오는 미검증으로 남긴다. PNG/ZIP/A4 소스 경로는 변경하지 않았다.

### PRINT-1C — 선택 QR 일괄 라벨 인쇄

IN_PROGRESS (2026-12-11): 기존 QR 관리 화면의 인쇄 팝업에서 선택 개수에 따라 같은 라벨 출력 모달을 재사용한다. QR 한 개는 기존 개별 인쇄와 같은 50×50mm 페이지를 출력하고, 여러 개는 한 번의 브라우저 `window.print()` 요청으로 QR별 한 페이지를 연속 출력한다. 인쇄 대상은 화면에서 선택한 QR만 사용한다. 라벨 출력 메뉴는 1~25개 선택 시 활성화하며 0개 및 26개 이상은 차단하고 제한 사유를 표시한다.

각 작업 시작 및 인쇄 직전에 전체 선택 ID와 현재 인쇄 설정을 다시 검증한다. 인증된 관리자 전용 GET `/api/admin/qr-codes/labels?ids=...`가 선택 QR 전체를 조회해 폐기·누락·유효하지 않은 상태·테이블 번호 미확인·QR 이미지 생성 실패 중 하나라도 있으면 전체 작업을 중단한다. QR 토큰을 응답 속성이나 로그에 직접 기록하지 않으며 인쇄 전용 조회는 QR/테이블 상태를 바꾸지 않는다. 미리보기 이후 상태, 연결 또는 설정이 달라지면 최신 내용을 표시하고 재확인 후 다시 인쇄하도록 한다.

출력 순서는 실제 테이블 번호 오름차순이며 교체 준비 QR은 준비 대상 번호를 사용한다. 동률은 관리번호순, 테이블 미지정 QR은 마지막에 관리번호순으로 둔다. 화면에는 관리번호와 현재/교체 예정 테이블을 함께 표시한다. 혼합 상태와 동일 테이블에 복수 QR이 있으면 별도로 안내한다. `QrLabelArtwork`와 형식별 단가/보정 설정을 재사용한다. 인쇄용 이미지 전체의 로드가 끝난 후 한 번만 인쇄창을 열며, 50×50mm 페이지마다 페이지 나눔을 적용하고 마지막 페이지 뒤에는 추가 나눔을 두지 않는다.

일괄 인쇄 상한은 25장이다. 800×800 RGBA 이미지가 디코딩된 상태에서 장당 약 2.56MB, 25장 기준 약 64MB이므로 일반 브라우저에서 전체 라벨 이미지를 동시에 준비하는 메모리를 제한하는 보수적 상한으로 선택했다. 선택 배열 중복도 클라이언트와 서버에서 거부한다.

검증 (2026-12-11): QR 출력 규격·순서·변경 스냅샷·다중 페이지 CSS 단위 테스트 9/9 통과. API manifest 및 호출 경로/host 정책 테스트 6/6 통과. `tsc --noEmit`, 변경 파일 ESLint, `git diff --check` 통과. TEST DB 접근이나 QR 데이터 변경은 수행하지 않았다. 12개 데이터 순서는 단위 테스트의 숫자 정렬 규칙으로 확인했으며, 실제 브라우저의 12페이지 생성/페이지 수 및 0개·1개·다수 선택 UI, 실제 관리자 인증 HTTP 응답, 409 응답, 프린터 드라이버 출력은 미검증이다. PRINT-1A-2 및 PRINT-1B의 브라우저/실물 프린터 미검증 상태는 유지한다.

### PRINT-1D-1 — 공통 직접 인쇄 기반 및 Windows 로컬 에이전트

IN_PROGRESS: 에이전트 코드·모의 검증은 완료했지만 설치 프린터의 50×50mm 용지 보고가 없어 실물 출력 및 스풀러 접수 검증은 미완료다.

구현 및 검증 (2026-12-11): 기존 `QrCodeManager`, 개별/일괄 라벨 모달, 공통 `QrLabelArtwork`/`QrLabelPrintDocument`, 라벨 설정·데이터·작업 모듈과 API를 확인했다. 브라우저 인쇄 및 QR 조회/정렬/변경 감지 경로는 유지했다. 기존 `tdk-device-agent`는 영수증·문서 출력과 현금함 제어용 localhost 서비스이므로 이를 수정하거나 중복 확장하지 않고, 독립 실행하는 C#/.NET 10 Windows 콘솔 프로그램 `tdk-print-agent`를 추가했다.

프린터 열거/드라이버 조회, 드라이버 기반 `PrintDocument` 출력기, 공통 작업 종류·데이터·상태 구조, 중복 작업 ID 방지, 제한 검증, 고정 TEST 라벨 SVG 미리보기 및 사용자가 `PRINT`를 입력해야만 실행되는 단일 라벨 테스트 경로를 구현했다. 현재 출력 구현은 TEST_LABEL만 허용한다. 작업 결과는 Windows 드라이버 호출 반환과 스풀러 작업 관찰을 별도로 기록하고 물리적 종이 출력 상태는 항상 UNKNOWN이다. 외부/localhost HTTP 수신, TDKON 통신, 자동 실행, 서비스 등록, 프린터 설정 변경은 없다.

검증: Release 빌드 경고/오류 0, 모의 프린터 테스트 17 assertion 통과, `status` 및 데이터 없는 고정 SVG 미리보기 실행 통과. 설치 프린터 읽기 전용 조회에서 `Xprinter XP-TT437B` (드라이버 동일, USB005, 300×300 DPI 보고)를 확인했다. 드라이버 목록에는 50×50mm 용지가 없고 `USER` 105.66×63.50mm, 2×4, 4×4, 4×6 용지만 보고되어 실제 인쇄 테스트는 하지 않았다. 스풀러 RawStatus 0은 오류 플래그 없음만 뜻하며 준비 완료를 뜻하지 않는다. 미설치 프린터 조회는 안전하게 거부했다. 실제 용지 규격/출력, 실제 스풀러 작업 접수, 종이 출력, QR 인쇄 페이지 수는 미검증이며 PRINT-1A-2/1B/1C의 기존 미검증 상태를 유지한다.

후속 제안: PRINT-1D-2에서 서버가 작업을 보관하고 에이전트가 외부 포트를 열지 않은 채 인증된 HTTPS outbound polling으로 작업을 가져오는 경로, 영속 중복 방지/기기 등록/작업 재시도와 결과 보고를 설계한다. 자동 실행은 에이전트 안정화 및 기기 보안 검토 후 사용자 세션의 작업 스케줄러 방식부터 검토한다. 해당 후속 단계는 이번 작업에서 시작하지 않았다.

### AI-2A-2e — OpenAI 공식 가격 확인 및 변경 비교 (구현 완료, 실제 HTTP/브라우저 미검증 유지)

IN_PROGRESS (2026-12-11): OpenAI API 가격 페이지의 공식 Markdown 문서 `https://developers.openai.com/api/docs/pricing.md`와 두 모델의 공식 문서를 확인했다. 일반 모델 목록 API는 token pricing을 제공하지 않는다. 문서의 `Standard pricing data` 표는 짧은 문맥과 긴 문맥, 여러 서비스 등급을 명시하므로 자동 비교 범위를 Standard/short-context(입력 272K 이하)/USD per 1M tokens로 한정했다. `openai.com/api/pricing/`은 현재 Business 가격으로 이동하므로 사용하지 않는다. 공식 모델 문서와 가격표의 272K 초과 단가 배수 및 별도 cache-write 조건도 확인했다.

ADM 기존 모델 관리 화면에 사용자 동작형 공식 가격 조회를 추가했다. 서버 요청은 고정 공식 HTTPS URL만 사용하며 redirect 거부, 8초 timeout, 512KB 응답 제한, 고정 Markdown header/section/model ID/decimal 검증을 적용한다. 표 형식 변경, 중복 모델 행, 누락 행, `-` 캐시 단가, HTTP 실패는 구분된 미확인/실패 결과로 처리한다. 표준 short-context 입력·캐시 입력·출력만 정확한 decimal 문자열로 비교하고 금액 차이와 백분율은 BigInt로 계산한다. 모델별 공식 문서와 가격표 링크, 현 승인 버전, 승인 단가와 조건을 표시한다. 비교값은 DB에 저장되지 않고, 관리자가 선택해도 승인 폼에 복사만 하며 bounded-rates 확인 checkbox는 다시 직접 선택해야 기존 `approvePrice` revision/transaction 절차가 진행된다. 자동 승인·주기 조회·기존 가격 자동 변경은 없다.

공식 문서의 Standard short-context 가격은 GPT-6 Luna 입력/캐시/출력 USD 0.10/0.01/0.50, GPT-5.6 Luna 0.20/0.02/1.20으로 확인됐다. 소스의 기존 검토 catalog와 값이 일치한다. TEST DB의 현재 저장값/버전 71·72를 이번 작업에서 다시 조회하지 않았고, DB 쓰기나 가격 승인도 하지 않았다. 기존 API key, 모델 가격 이력, 공통 OpenAI provider 및 고객 AI 가용성은 변경하지 않았다.

검증: 새 공식 Markdown parser/fetch 모의 테스트, 기존 정확 decimal/model price 정책 및 openai-text-policy 테스트 15건 통과; TypeScript, 변경 파일 ESLint, `git diff --check` 통과. Parser 테스트는 USD 형식, context boundary, duplicate/missing rows, dash 캐시 단가, 문서 형식 변경을 확인했다. HTTP lookup 모의 테스트는 고정 URL, redirect 거부, no-store, 비신뢰 ID 거부, 비정상 응답·oversize·형식 오류를 확인했다. 기존 `openai-provider.test.mjs`는 Node 22 built-in type stripping이 provider의 기존 TypeScript parameter property를 지원하지 않아 실행되지 않았다. provider 소스는 변경하지 않았다.

미검증: 실제 TEST DB 독립 조회/HTTP ADM 세션, 실제 공식 사이트를 애플리케이션 server fetch로 호출하는 동작, 브라우저 시각 검증, Caddy HTTPS 및 재인증 회귀. 이번 검증은 웹 도구로 공개 공식 문서만 읽었고 OpenAI API/실제 키/유료 요청은 사용하지 않았다. 데이터베이스 스키마 변경도 없다. 다음에는 인증된 TEST DB ADM에서 버튼의 HTTP 성공/실패, 공식 값 비교, 승인 폼 확인, stale revision 409 및 전후 버전/이력 불변을 확인한다.

### AI-2A-2e 재개 — 지속 가격 검토 및 공통 호출 차단 (2026-12-11)

중단 전까지 구현돼 있던 공식 Markdown 조회·표 파서·화면 비교·수동 승인 폼을 유지하고, 누락됐던 변경 대기 상태의 서버 저장을 추가했다. 공식 Standard/short-context 값과 현재 승인 가격 또는 적용 조건이 다르면 모델별 `DRAFT` 가격 버전을 추가하고 `price_review_required=1` 및 revision을 하나의 트랜잭션에서 기록한다. 현재 승인 가격 포인터와 과거 승인 버전은 유지한다. 동일한 가격·조건·확인일을 반복 조회하면 기존 DRAFT를 재사용한다. 가격 출처 URL만 달라진 경우에는 새 가격으로 처리하지 않는다. 변경 확인 및 기록 관리자/시각은 `AI_MODEL_PRICE_REVIEW_REQUIRED` 감사 로그에 저장된다.

기존 `getManagedCallPolicyInTransaction`은 `price_review_required` 상태를 `PRICE_UNCONFIRMED`로 반환하고 `openai-provider.ts`는 `allowed`가 false이면 Responses 요청을 시작하지 않는다. provider 정책 코드는 변경하지 않았다. DRAFT는 가격 양식에서 읽히지만 안전 조건 확인 checkbox는 기본 해제다. 명시 승인 시 일치하는 DRAFT 행 자체를 승인 버전으로 승격하고 기존 승인 버전은 `RETIRED`로 닫는다. 수동으로 다른 검증 가격을 승인하면 미승인 DRAFT를 이력으로 종료한다. 현재 가격·적용 조건이 승인 가격과 같으면 불필요한 버전을 생성하지 않는다. 모델 revision/현재 가격 포인터 충돌은 409로 staging/승인을 거부한다. 기존 테이블의 `DRAFT`, `price_review_required`, revision 및 감사 로그만 사용해 migration/스키마 변경은 없다.

실제 TEST DB 검증 (2026-12-11): 독립 DB 연결과 앱 풀 모두 `TDK_POS_TEST`를 확인했다. 고유 합성 모델 및 최초 승인 가격만 사용해 공식 가격 변경 DRAFT를 실제 커밋하고 독립 연결에서 읽었다. 이전 승인 포인터 유지, DRAFT 요율 문자열, 관리자 감사 ID·시각, 재조회 중복 방지, 대기 중 공통 정책의 `PRICE_UNCONFIRMED`/`allowed=false`, 오래된 revision 거부, DRAFT 승인 승격 및 기존 승인 버전 보존, 동일 승인 가격 재요청 시 버전·revision 불변을 통과했다. 모든 합성 모델·가격·감사 행을 FK 순서에 맞춰 정리하고 독립 연결에서 잔존 0건을 확인했다. 첫 정리 시도는 synthetic 테스트 cleanup에서 현재 가격 FK 순서 오류로 롤백됐으며, 정확한 합성 ID만 FK-safe 순서로 복구했고 재실행 정리도 통과했다. 최종 독립 조회에서 기존 GPT-6 Luna / GPT-5.6 Luna의 현재 가격 버전 71/72, 승인상태, USD 0.10/0.01/0.50 및 0.20/0.02/1.20 값, `price_review_required=0`, revision 0을 확인했다. 합성 model/price/audit 잔존은 모두 0이다. 기존 AI 기본 설정, API credential, 가격 상한, 고객 서비스 상태를 변경하지 않았다.

검증 PASS: 공식 가격 조회/파서 및 기존 정책 테스트 15/15, 모의 fetch 기반 기존 OpenAI provider 테스트 4/4, TEST DB 합성 모델 영속성 통합 테스트, `tsc --noEmit`, 변경 파일 ESLint, `git diff --check`. 통합 테스트용 TypeScript loader는 Node 22 strip-only 모드에서 기존 parameter property를 지원하지 않아 추가했다. 첫 실행은 cleanup FK 순서 문제를 드러냈고, 수정 후 전체 통합 시나리오 및 cleanup을 재실행해 통과했다. Provider 테스트의 fetch 호출은 모두 테스트 더블에 의해 처리돼 외부 OpenAI 요청은 없었다.

미검증 유지: 인증된 실제 ADM HTTP/서로 다른 최고관리자 재인증, Caddy HTTPS, 실제 브라우저 화면, 애플리케이션에서 공식 Markdown을 실시간 fetch 하는 동작, 두 관리자의 동시 요청을 실제 HTTP로 경합시킨 검증, 실제 OpenAI API 연결. OpenAI API key 및 유료 API 호출은 사용하지 않았다. 고객 AI 가용성과 runtime availability는 false/비활성 상태 그대로이며 AI-2A-2f 이후 단계는 시작하지 않았다.

재개 후 검증 (2026-12-12): 저장소의 기존 구현과 이력은 정상 유지되어 있어 가격 조회·비교·승인 기능을 다시 작성하지 않았다. 화면의 공식 조회 안내가 실제 동작과 달리 "읽기 전용이며 버전을 만들지 않는다"고 표시되어, 자동 승인 없이 DRAFT와 호출 차단을 저장한다는 정확한 안내로 수정했다. 공식 Markdown 엄격 파서/모의 fetch, 정확 decimal·가격정책, 설정 기본값/관리 입력 단위 테스트 17/17, 기존 모의 provider 및 텍스트 정책 테스트 6/6, 가격 검토 지속성 TEST DB 통합 테스트, `tsc --noEmit`, 변경 AI 파일 ESLint, 전체 `git diff --check`를 재실행했다. 첫 단위 테스트 시도는 저장소 로더 없이 실행해 `server-only`와 Node strip-only 제약으로 실패했으나, 프로젝트 TypeScript 테스트 로더로 다시 실행해 통과했다. 첫 `npx` 정적 검사 시도는 PowerShell 실행 정책으로 차단되어 로컬 `.cmd` 검사기를 사용했다.

TEST DB 가격 검토 통합 시나리오에서 승인 포인터 보존, 가격 조건을 포함한 DRAFT 지속 저장, 동일 조회 중복 방지, 대기 상태 공통 호출 차단, 오래된 revision 거부, 명시 승인 시 DRAFT 승격/과거 승인 가격 보존, 동일 승인 가격 no-op을 다시 통과했다. 관리자 HTTP bridge 통합 테스트에서 비인증·일반 관리자·재인증 누락 거부, OWNER 쓰기, 출처·revision 검증도 통과했다. 양쪽 테스트의 합성 모델·가격·감사·직원 행은 정리하고 별도 DB 연결에서 잔존 0건을 확인했다. 읽기 전용 기준 조회에서 `gpt-6-luna`/`gpt-5.6-luna`만 존재하고 현재 승인 가격 버전 71/72, 모델 및 가격 해시는 기존 기록과 동일했다. 두 모델의 기존 선택/사용 스위치 및 revision도 유지됐다. 안전 상한 정책 행은 없고 두 모델 모두 `callable=false`, 주문·번역 정책 적합성 false로 확인돼 고객 호출은 허용되지 않는다. API credential 및 설정은 쓰거나 변경하지 않았다.

이번 재개는 검증 및 실제 결과 기록만 수행했다. 공식 사이트에 대한 애플리케이션 실시간 HTTP 요청, ADM 브라우저/HTTPS/Caddy, 서로 다른 관리자 간 실제 HTTP 경합, 실제 OpenAI API는 여전히 미검증이다. 운영 DB 사용, 마이그레이션/스키마 변경, 서버 재시작, 배포, 커밋/푸시를 하지 않았고 AI-2A-2f 이후 단계도 시작하지 않았다.

AI-2A-2e 재확인 (2026-12-12): 기존 구현을 유지하고 제품 코드는 수정하지 않았다. 공식 파서·fetch 모의·decimal·설정·호출 정책 단위 18건, 모의 provider 2건, TEST DB 가격 DRAFT 지속성 및 관리자 HTTP bridge 통합 테스트가 통과했다. 두 통합 테스트의 합성 행은 정리 후 독립 연결에서 잔존 0건을 확인했다. 최초 DB 연결은 샌드박스 네트워크 EACCES로 실패해 TEST 전용 가드가 있는 테스트를 허용된 연결로 재실행했다. provider 및 정책 조회의 첫 시도는 Node strip-only 제약으로 실패했으며 TypeScript transform 모드에서 통과했다. TypeScript, AI-2A-2e 관련 파일 ESLint 및 git diff --check 통과. 최종 독립 TEST 조회에서 두 초기 모델, 승인 가격 71/72 및 모델·가격·설정 해시가 기존 기록과 일치했고 안전 상한 행 없음, 두 모델 callable/주문·번역 적합성 false를 확인했다.

제한: 자동 파서는 표 제목·열·272K 경계·금액을 검사하지만 공식 문서의 모든 적용 조건이나 100만 토큰 단위의 변경을 검증하지 않는다. 비교 조건은 공식 문서에서 동적으로 추출한 값이 아니라 코드의 고정 조건이다. 따라서 조건만 바뀌거나 단위가 바뀐 경우 이를 신뢰성 있게 감지한다고 주장할 수 없으며, 자동 조회 결과는 관리자의 공식 문서 직접 확인이 필요하다. 이 결함 때문에 AI-2A-2e 전체 요구사항 완료로 판정하지 않는다. 실제 브라우저/Caddy HTTPS, 서버 재시작 후 실행 검증 및 실제 관리자 재인증은 이번에 수행하지 않았다. 이전 단계의 미검증 상태를 유지하며 운영 DB, 스키마 변경, 서버 재시작, 배포 및 커밋/푸시는 하지 않았다.

### AI-2A-2e-1 — 가격 단위 및 적용 조건 검증 (IN_PROGRESS, 2026-12-12)

1. PASS — 공식 문서와 기존 파서·승인·호출 정책의 신뢰 경계를 확인했다. 실시간 공개 Markdown은 `Prices per 1M tokens.`와 `$`를 사용하나 통화명 USD를 명시하지 않는다. 272K 경계, 긴 문맥 및 캐시 쓰기 열, 지역 처리·FedRAMP·Private Inference 추가 조건이 있다. 기존 route는 문서 조건 대신 고정 조건을 사용한다.
2. IN_PROGRESS — 파서에서 표 직전 명시적 USD/1M 단위, 유일한 선언 및 Standard를 확인하고 불일치/누락/모호함은 `OFFICIAL_PRICE_UNIT_UNCONFIRMED`로 조회 실패·형식 실패와 구분한다. whitespace 정규화와 통화·단위 변경 테스트를 추가했다. 실제 공개 문서는 USD 명시가 없으므로 새 검사에서 가격 채택을 거부했다. 이 변경은 단위만 다루며 모든 조건 검증이나 관리 화면 보완을 완료한 것이 아니다.
3. BLOCKED — 기존 `price_review_required`는 차단 플래그이나 사유·단위 검증 근거·공식 조건 지문·관리자 확인 범위를 표현하지 않는다. 기존 DRAFT는 DB에서 USD/1M만 허용해 미확인/다른 단위를 사실처럼 저장할 수 없고, 기존 수동 승인 경로는 검증 근거 없이 다른 조건을 제출해 대기를 해제할 수 있다. 조회 단위 오류는 현재 DB에 차단 상태로 기록되지 않으므로 기존 승인 모델이 다른 조건을 만족할 때 차단된다고 보장할 수 없다. 기존 필드를 의미 불명인 문자열로 재해석하거나 가짜 가격을 저장하지 않았다. 최소 변경 후보: 모델별 검토 사유/상태와 공식 자료 지문·범위·확인 시각, 관리자 확인 기록을 별도 구조화 저장하고 승인 가격 버전 및 revision에 결합하는 필드 또는 제한된 테이블. 단위 미확인에는 가격 없는 검토 상태를 허용하고 승인 시 서버가 확인 근거·최신 revision 및 실제 요청 비용 조건을 검증해야 한다. 구체 스키마는 변경하지 않았다.
4. IN_PROGRESS — 단위·파서·모의 조회 및 기존 가격 정책 테스트 16건, 모의 provider 2건, 기존 TEST DB 합성 가격 검토 통합 테스트가 통과했다. 이번 합성 테스트의 모델·가격·감사 행은 별도 연결에서 각각 0건이었다. 독립 TEST 조회에서 기존 초기 모델 2개, 승인 가격 71/72, 모델·가격·설정 해시가 기존 기록과 같고 두 모델 callable 및 주문·번역 적합성이 false, 안전 상한 행이 없음을 확인했다. TypeScript, 수정 파일 ESLint 및 git diff --check 통과. 합성 테스트는 기존 DRAFT/차단/승인 회귀를 검증했으며 새 단위 오류의 지속 차단은 검증하지 못했다.

미완료: 관련 조건 원문 또는 지문 범위 정의 및 변경 감지, 조건 미확인/단위 오류의 지속 차단, 관리자의 실제 비용 조건 확인과 승인, 승인 우회 방지, 관리 화면 보완 및 요구된 전체 조건별 통합 테스트. 실제 브라우저·HTTPS 및 서버 재시작 후 검증도 미수행이다. 기존 AI-2A-2e 미완료 상태와 AI-2A-2f IN_PROGRESS를 유지한다. 운영 DB, 스키마, 실 API 키·유료 호출, 고객 서비스 활성화, 서버 재시작, 배포, 커밋/푸시는 수행하지 않았다.

### AI-2A-2e-2 — 가격 검토 DB 및 호출 차단 (IN_PROGRESS, 2026-12-12)

1. PASS — 공식 가격 Markdown의 1M 및 달러 기호, OpenAI 도움말의 API 크레딧 USD 구매 제한을 확인했다. 후자는 현재 가격표 전체의 통화를 명시하는 직접 근거가 아니므로 기존 통화 미확인 처리를 유지한다. 기존 TEST DB 모델·가격·설정 해시 및 호출 불가 상태를 기준 조회했다.
2. BLOCKED — `20261212_ai_model_price_reviews_PROPOSED_TEST.sql`에 모델·기준 가격·사유·출처·지문/범위·자동/수동 조건·관리자 근거·승인 가격·revision을 담는 테이블 초안을 준비했다. 현 계정의 `TDK_POS_TEST` 권한은 SELECT/INSERT/UPDATE/DELETE뿐이며 CREATE가 없다. 따라서 적용·DDL 구문 및 FK 검증을 수행하지 못했다. 이 파일은 미검증 제안이며 실행 지시가 아니다. TEST 전용 DDL이 가능한 별도 관리자 실행 환경이 필요하다. 운영 DB의 권한은 사용하지 않았다.
3. TODO — 검토 저장·호출 차단·재인증 승인 및 화면 연결은 미구현이다. 특히 단위 미확인 오류는 아직 지속 차단을 만들지 않으며 기존 수동 승인 우회도 남는다. 초안 테이블을 적용하는 것만으로 해결되지 않는다.
4. IN_PROGRESS — 기존 가격 파서/조회/정책 단위 16건과 모의 provider 2건, TypeScript, 관련 AI 파일 ESLint, git diff --check가 통과했다. git diff --check는 추적되지 않은 SQL 초안을 검사하지 않는다. 이번에는 합성 데이터를 생성하지 않아 정리할 이번 작업 데이터가 없다. 전후 독립 TEST 조회에서 두 초기 모델과 가격 71/72 및 모델·가격·설정 해시가 일치했고 두 모델 callable/주문·번역 적합성 false다. 신규 스키마 및 통합 테스트는 미수행이다.

이번 작업은 SQL 제안과 기록만 추가했고 애플리케이션 코드 및 DB는 변경하지 않았다. 가격 조건 지문·관리자 확인·승인 우회 방지·서버 공통 차단·실제 관리자/브라우저/HTTPS 검증은 미완료다. AI-2A-2e/2e-1 미완료 및 AI-2A-2f IN_PROGRESS를 유지한다. 실제 OpenAI API 키·유료 호출, 운영 DB, 고객 서비스 활성화, 서버 재시작, 배포, 커밋 및 푸시는 수행하지 않았다.

재개 (2026-12-12, IN_PROGRESS): 사용자가 TEST DB에 SQL을 실행했다고 알려주어 독립 연결의 `SHOW CREATE TABLE`로 테이블·FK·제약과 0행을 확인했다. 기존 계획의 DDL 권한 BLOCKED는 해소되었으며 관리자 실행 이외에 추가 DDL은 하지 않았다. Drizzle 테이블 매핑을 추가했다. 공식 가격 조회에서 단위/형식 확인 실패 시 검토 행과 모델 차단 플래그를 같은 트랜잭션에 기록하고 네트워크 실패는 기존 상태를 변경하지 않는다. 확인 근거 없는 기존 가격 및 미해결 검토가 있는 가격을 공통 호출 정책에서 차단하고 미해결 상태에서 기존 수동 승인 API를 거부한다. 화면에 검토 사유·출처·확인 필요 내용을 표시한다. 조회에 성공해도 과금 조건을 아직 확정할 수 없어 임시로 조건 미확인 검토를 저장하고 가격 비교/채택을 중단한다.

합성 TEST DB 통합 테스트는 독립 연결에서 통화 미확인 검토·차단 플래그·가짜 가격 없음·반복 중복 방지·revision 충돌·수동 승인 거부 및 모델/가격/검토/감사 잔존 각각 0건을 확인했다. 기존 파서/정책 단위 16건, 모의 provider 2건, TypeScript 및 변경 파일 ESLint 통과. 모의 provider는 새 DB 검토 행과 통합한 전송 차단 테스트가 아니다. 초기 모델 2개와 가격 71/72 및 모델·가격·설정 해시는 이전 기록과 같고 호출 정책 적합성은 false다.

미완료: 확인 가능한 공식 조건 범위와 정규화 지문, 가격 변동 비교 복원, 사유별 구분, 관리자의 근거 확인 및 최신 검토 승인·원자적 차단 해제, 정상 승인 후 호출 정책·상한 재검사, 모든 호출 조건 충족 모델의 실제 정책/모의 전송 차단 및 실제 ADM/HTTPS 검증. 현 구현은 새 승인 경로가 없어 검토를 해제할 수 없고 정상 가격 조회 결과도 비교 화면에 전달하지 않는다. `AI-2A-2e-2` 완료나 안전한 운영 배포로 간주하지 않는다. 실제 API 키·유료 호출 및 운영 DB는 사용하지 않았다. AI-2A-2f는 IN_PROGRESS다.

### AI-2A-2e-2c — 관리자 가격 조건 확인 및 승인 (IN_PROGRESS, 2026-12-12)

1. PASS — 기존 검토/차단 코드와 TEST DB 기준 상태를 확인했다. 초기 모델·가격·설정 해시는 기존 기록과 같다.
2. IN_PROGRESS — 기존 엄격 파서는 유지하고 별도의 검토 전용 옵션에서 `Prices per 1M tokens` 및 `$` 금액을 미확정 후보로만 표시한다. 비교 화면에 현재 승인 금액·공식 표 수치·숫자 차이/변동률·조회 시각 및 통화 미확정/관리자 확인 필요를 표시한다. 금액은 승인 입력에 복사하지 않는다. 고정 공식 URL의 공개 Markdown을 읽기 전용으로 조회해 두 기존 모델의 후보 숫자를 확인했으나 DB에 해당 모델 검토 기록을 만들지 않았다. 해당 모델 표 행과 flagship 구역 공통 설명을 공백 정규화하여 SHA-256 지문으로 저장한다. 다른 모델 표 행은 제외하며 공통 설명의 범위가 충분한지는 자동 보장하지 않아 관리 확인이 필요하다. 지문/범위가 최신 검토와 다르면 새 PENDING을 기록한다.
3. TODO — 관리자 근거 입력·검증과 최신 검토 승인, 차단 해제 트랜잭션은 미구현이다. 기존 수동 승인 우회 차단은 유지한다. 실제 provider 비용 조건과 USD 근거가 불명확한 상태에서 체크박스만으로 승인하지 않으며 새 검토는 여전히 해제할 수 없다.
4. IN_PROGRESS — 파서/조회/가격정책 단위 18건 및 기존 모의 provider 2건 통과. 합성 TEST DB 지문 A→B→A, 동일 지문 중복 방지, 검토 플래그·수동 승인 거부 통과 및 모델/가격/검토/감사 각각 0건 정리. 별도 롤백 전용 TEST DB provider 테스트에서 다른 호출 조건을 충족하는 합성 모델에 직접 삽입한 승인 검토 fixture로 모의 전송과 가격 snapshot을 확인하고, 실제 서비스 함수로 PENDING 생성 후 전송 횟수 증가가 없음을 확인했다. 독립 조회의 합성 모델/가격/검토/직원/감사/발견/snapshot은 모두 0건. 이는 관리자 승인 경로의 검증이 아니다. 기존 관리자 HTTP bridge 합성 회귀 및 정리 통과. TypeScript, 변경 파일 ESLint, git diff --check 통과(미추적 파일은 git diff --check 대상 아님).

실제 TEST DB의 초기 모델 2개, 승인 가격 71/72, 모델·가격·설정 해시는 작업 전과 일치하며 호출 적합성은 false다. 관리자 확인 기록 저장, 정상 승인·원자적 롤백, 가격 변경 시 버전 생성, 승인 후 정책 재검사는 미검증이며 AI-2A-2e/2e-1/2e-2/2e-2c를 완료 처리하지 않는다. 실제 브라우저·Caddy HTTPS, 실제 API 키 및 유료 호출은 미수행이다. 추가 DB 스키마 변경, 운영 DB 접근, 고객 서비스 활성화, 서버 재시작, 배포, 커밋 및 푸시는 하지 않았다. AI-2A-2f는 IN_PROGRESS다.

### AI-2A-2e-2d — 관리자 확인 및 최종 승인 (IN_PROGRESS, 2026-12-12)

1. PASS — 기존 검토 테이블, API 인증·가격 승인·잠금 순서 및 TEST DB 기준 해시를 확인했다.
2. PASS (서비스/합성 DB 범위) — 기존 가격 검토 화면에 관리자 확인 내용 입력을 추가하고 `saveReviewEvidence`를 기존 최고관리자/재인증 및 동일 출처 정책 아래 연결했다. 서버가 모델/검토 revision, 최신 PENDING ID, 현재 가격 포인터, 저장된 공식 자료 지문·범위, 공식 도메인 URL, USD/1M/Standard, 직접 입력한 금액 및 근거 텍스트를 검사한다. 관리자 진술과 직원 ID·시각을 기존 검토 행에 저장하고 이미 저장된 진술 덮어쓰기는 거부한다. 이 저장은 공식 검증이나 승인이 아니며 PENDING 및 차단을 유지한다. 실제 관리자 화면/HTTPS는 미검증이다.
3. BLOCKED — 공식 자료의 USD 명시 및 요청별 캐시 쓰기·지역 처리 등 실제 비용 조건 전체가 현재 서버의 고정 범위 지문과 별도 근거 입력만으로 독립적으로 검증되지 않는다. 검토 기록에 저장된 지문으로 공식 숫자를 복구할 수도 없다. 관리자 진술을 자동 검증 사실로 취급하거나 임의 금액을 승인하지 않았다. 최신 문서 재조회 및 신뢰 가능한 통화·금액·요청별 과금 근거, 조건 범위와 여러 PENDING의 해결 정책을 먼저 확정하고 승인 트랜잭션에 결합해야 한다. 기존 테이블로 안전하게 표현 가능한지 추가 분석이 필요하며 스키마는 변경하지 않았다. 최종 승인·가격 버전 생성·차단 해제는 미구현이다.
4. IN_PROGRESS — 합성 TEST DB에서 근거 저장, 누락/지문 불일치/오래된 revision 거부, PENDING·차단 유지와 독립 정리 0건을 확인했다. 롤백 전용 합성 TEST DB provider 테스트에서 근거 저장 후에도 외부 모의 전송 횟수가 증가하지 않았다. 기존 모의 전송 가능 사례의 승인 행은 테스트에서 직접 삽입한 fixture이며 실제 관리자 승인 검증이 아니다. 기존 관리자 HTTP bridge 회귀, 단위 18건, TypeScript, 변경 파일 ESLint 및 추적되지 않은 변경 파일 공백/충돌 표식 검사 통과. 사용자 인증 HTTP를 통한 새 근거 저장, 최종 승인·원자적 롤백 및 승인 후 provider는 미검증이다.

TEST DB에서 초기 모델 2개, 가격 71/72 및 모델·가격·설정 해시가 기존과 같고 두 모델의 호출 적합성은 false다. 합성 모델·가격·검토·직원·감사 등의 잔존은 독립 연결에서 0건이다. 실제 브라우저·Caddy HTTPS, 실제 API 키/유료 호출은 미수행이며 운영 DB·고객 서비스·안전 상한 설정·추가 스키마·서버 재시작·배포·커밋/푸시는 변경하지 않았다. AI-2A-2e-2d는 IN_PROGRESS, AI-2A-2f는 IN_PROGRESS를 유지한다.

### AI-2A-2e-3 — 관리자 수동 가격 관리 전환 (IN_PROGRESS, 2026-12-12)

사용자 결정으로 AI-2A-2e~2e-2d의 공식 가격 자동 조회·자동 조건 검증 추가 개발을 중단하고 관리자 수동 확인으로 대체한다. 과거 이력과 미검증 기록은 보존하며 자동 검증을 완료 처리하지 않는다. AI-2A-2f는 IN_PROGRESS 유지.

1. PASS — 기존 정책, 화면, provider 및 TEST DB 기준 모델·가격·설정 해시 확인.
2. PASS (구현·합성 검증 범위) — ADM에서 자동 조회 버튼과 비교 영역을 숨기고 공식 가격표 별도 탭 링크를 유지했다. 자동 조회 API는 410을 반환하고 기존 파서/조회 코드는 보존한다. 관리자 수동 가격 입력·정확 decimal 차액/변동률·조건 메모·확인 일자 및 관리자/출처 표시를 연결했다. 승인 API는 최고관리자/재인증 및 동일 출처 검사를 유지하고 USD/1M·Standard 단문맥·캐시 단가 확인 및 추가 과금 없음의 관리자가 명시한 범위만 허용한다. 캐시 미지원/불명확한 추가 과금은 승인하지 않는다. 관리자가 확인한 가격은 자동 검증으로 표시하지 않는다.

모델→현재 가격→검토 잠금 후 revision·현재 가격 포인터 및 모든 대기 검토 revision을 대조한다. 기존 자동 검토는 해당 자동 사유임이 확인된 경우에만 `SUPERSEDED`로 보존하고 승인 가격에 연결한다. 다른 미해결 사유는 거부한다. 동일 단가·적용 범위는 기존 가격 버전을 유지하고 최신 확인 일자·출처·메모·관리자 ID는 감사 이력에 추가하며, 금액 또는 적용 조건이 바뀌면 기존 승인 가격을 종료하고 신규 버전을 만든다. 가격, 검토, 차단 플래그 및 감사 기록은 동일 트랜잭션이다. 공통 호출 정책은 해당 가격의 관리자 수동 승인 감사 기록과 미해결 검토 없음을 요구하며 기존 키 접근·모델/용도 승인·가격 상한·종료·runtime 검사를 유지한다. 초기 가격에 수동 확인 이력을 자동 생성하지 않았다.

3. PASS (TEST DB/모의 전송) — 합성 모델 단위·통합에서 미확인/음수·캐시 미지원/추가 과금 거부, 미해결 검토 승인 없는 해제 방지, 동일 가격/메모 변경 버전 보존, 신규 가격 이력 생성, 오래된 revision/재전송 거부, 미해결 별도 사유 차단을 확인했다. 감사 행 FK 오류를 유발해 승인 트랜잭션의 가격·검토·모델 변경이 함께 롤백됨을 독립 연결로 확인했다. 합성 TEST DB provider에서 검토 대기 중 전송 차단, 실제 수동 승인 서비스 호출 뒤 모의 전송 및 승인 가격 snapshot, 안전 상한 초과 시 재차단을 확인했다. 모의 전송은 실제 runtime 활성화가 아니며 실제 runtime은 false다. 합성 관리자 HTTP bridge에서 최고관리자/재인증/동일 출처, 수동 승인, 자동 조회 410 및 revision 경합을 확인했다. 실제 관리자 브라우저나 Caddy HTTPS는 아니다.

검증: 가격/설정 관련 단위 20건, 공식 링크/자동 버튼 비활성 소스 테스트 1건, 기존 모의 provider 2건, 합성 TEST DB 수동 승인·provider·관리 HTTP 및 기존 가격 이력 회귀 통과. 합성 모델·가격·검토·직원·감사·발견 행은 독립 연결에서 잔존 0건을 확인했다. TypeScript, 변경 파일 ESLint, 미추적 파일 별도 공백/충돌 표식 검사 및 git diff --check 통과. 기존 초기 모델 두 개와 가격 71/72, 모델·가격·설정 해시는 작업 전과 일치하고 두 모델의 호출 적합성은 false다. 추가 DB 스키마 변경, 운영 DB, 실 API 키/유료 호출, 고객 서비스 활성화, 서버 재시작, 배포 및 커밋/푸시는 하지 않았다.

미검증: 실제 브라우저·Caddy HTTPS, 실제 관리자 세션 및 실제 유료 호출. 금액과 조건은 관리자의 직접 확인을 신뢰하며 서버가 공식 문서를 자동 검증하지 않는다. 승인 가능한 요청 범위는 현재 Standard/단문맥/캐시 가격 확인/추가 과금 없음으로 제한하며 캐시 미지원이나 불명확한 추가 요금은 지원하지 않는다. 과거 자동 검증 단계의 미완료 이력은 사용자 정책 변경으로 대체 상태를 유지하고 AI-2A-2f는 IN_PROGRESS다.

### AI-2A-2e-4 — 자동 가격 검증 코드 제거 (IN_PROGRESS, 2026-12-12)

사용자 결정으로 자동 가격 조회·파싱·조건 검증 기능을 폐기하고 수동 승인과 기존 가격/검토/감사 이력은 보존한다. 과거 단계 기록은 삭제하지 않으며 폐기된 자동 검증 요구사항을 후속 단계에서 다시 구현하지 않는다. AI-2A-2f는 IN_PROGRESS 유지.

1. PASS — 소스 의존성과 TEST DB 기준 해시를 확인했다. 검토 테이블은 현재 0행이나 모델·가격·직원 FK 및 수동 승인/미해결 차단에서 사용 중이다.
2. PASS — 자동 가격 Markdown 조회·파싱·통화/단위 검증·지문 생성, 자동 검토/DRAFT 생성, 자동 확인 근거 저장 서비스와 `lookupOfficialPrices`/`saveReviewEvidence` API action을 제거했다. 자동 전용 파일 `ai-official-pricing.ts`, `ai-official-price-lookup.ts`, 해당 단위 테스트 2개 및 자동 검토 전용 통합 테스트 2개를 삭제했다. 공통 정확 decimal 차액/변동률은 `ai-model-policy.ts`로 옮기고 테스트를 유지했다. 공식 가격표 링크, 수동 승인·관리자 확인·가격 이력·기존 검토 이력/차단 및 모델 목록 조회는 유지한다. 이전 API action 이름은 제거를 확인하는 부정 테스트 2곳에만 남는다. 자동 확인 패키지를 별도로 추가한 이력이 없어 패키지 삭제는 없다.
3. PASS (TEST DB/모의 검증) — 사용자 수동 정책으로 API 문서를 갱신하고 기존 모델 흐름 테스트를 수동 승인으로 변경했다. 단위 테스트 9건, 기존 모의 provider 2건, 합성 TEST DB 수동 승인/변경·이력·충돌·감사 FK 실패 롤백, 실제 수동 승인 서비스 전후 provider 모의 전송과 안전 상한 초과 차단, 모델 선택/기능별 승인 흐름 및 최고관리자 HTTP bridge 회귀 통과. 첫 provider 테스트는 테스트의 현재 가격 포인터 누락으로 실패했으며 수정 후 재실행해 통과했고 실패 실행의 합성 모델/가격/검토/직원/감사 잔존도 0건을 확인했다. 나머지 테스트도 독립 연결에서 합성 데이터 잔존 0건을 확인했다. TypeScript, 변경 파일 ESLint, 미추적 파일 공백/충돌 표식 검사 및 git diff --check 통과. 실제 브라우저·Caddy HTTPS는 미검증이다.

DB 정리 판단: TEST DB `ai_model_price_reviews`는 작업 전 0행이며 `model_id`→`ai_models`, `(model_id,base_price_version)` 및 `(model_id,approved_price_version)`→`ai_model_prices`, `confirmed_by_staff_id`→`staff` FK가 있다. 다른 테이블에서 이 검토 테이블을 참조하는 FK는 확인되지 않았다. 수동 승인에서 PENDING 검토를 잠그고 revision을 확인해 이력을 `SUPERSEDED`로 보존하며 공통 정책도 미해결 검토를 차단하므로 테이블과 상태/버전/관리자/시각/사유 필드는 유지한다. `document_fingerprint`, `document_scope`는 자동 검증용이지만 기존 DB의 승인 CHECK와 Drizzle 테이블 조회 정의에 포함되고 과거 공식 확인 이력일 수 있다. TEST의 0행만으로 운영 이력을 단정할 수 없어 현재 안전하게 삭제 가능한 컬럼이나 즉시 실행할 DROP SQL은 확정하지 않았다. 후속 정리 시 실제 대상 DB의 보존/백업·기록 수와 CHECK/FK 및 응용 매핑을 함께 검토한 별도 마이그레이션이 필요하다. 이번에는 DB 스키마/기존 마이그레이션을 변경하지 않았다.

최종 독립 TEST 조회에서 초기 모델 2개 및 승인 가격 71/72, 모델·가격·설정 해시가 작업 전과 일치하고 두 모델의 실제 호출 적합성은 false다. 실 API 키/유료 호출, 운영 DB, 고객 서비스 활성화, 서버 재시작, 배포 및 커밋/푸시는 하지 않았다. AI-2A-2f 전체 통합 검증은 IN_PROGRESS다.

### AI-2A-2f — 전체 통합 검증 (IN_PROGRESS, 2026-12-12)

기준/종료 독립 TEST DB 조회: 초기 모델 2건, 승인 가격 71/72, 모델·가격·전체 설정 해시가 서로 일치하고 상한 행은 없다. 두 모델의 실제 호출 적합성은 false다. 실제 인증 세션을 확보하지 않아 커밋된 초기 모델의 인증 seedReviewed 반복 실행은 미검증이며 AI-2A-2b 및 2b-1의 미완료 기록을 유지한다.

공식 공개 Markdown의 애플리케이션 HTTPS 조회는 처음 `OFFICIAL_PRICE_FORMAT_UNSUPPORTED`로 안전 실패했다. Standard 구역에 별도 4열 표가 추가되어 기존 파서가 이를 11열 표의 행으로 처리한 결함을 수정했다. 정확한 4열 제목을 경계로 사용하며 해당 표를 단문맥 가격에 사용하지 않는다. 재조회에서 두 모델의 Standard 입력/캐시/출력은 각각 0.10/0.01/0.50 및 0.20/0.02/1.20 USD/100만 토큰으로 승인값과 일치했다. 단문맥 272K 이하와 별도 캐시 쓰기 조건을 확인했다. DB에 공식 가격 DRAFT나 승인 작업은 하지 않았다. 파서/조회 단위 테스트 11건 통과.

합성 가격 테스트에서 더 최신 DRAFT가 있는데 이전 DRAFT 승인 가능성과, 미승인 DRAFT를 RETIRED로 바꾸는 기존 코드가 DB `ai_price_approval` 제약을 위반하는 결함을 발견했다. 최신 DRAFT만 일치 승인하고 오래된 DRAFT와 같은 가격의 승인을 충돌로 거부하며, 미승인 DRAFT는 그대로 보존한다. 최초 확장 테스트는 제약 오류로 실패하고 트랜잭션 롤백 및 합성 데이터 정리를 확인했다. 수정 후 동일 TEST DB 테스트에서 오래된 DRAFT 거부, 최신 결과 재확인, 승인, 가격 이력, 정책 차단, 중복 방지를 확인했다. 합성 감사 행은 정리 트랜잭션에서 삭제했고 모델/가격 잔존 0건을 독립 확인했다. 감사 행의 별도 잔존 조회는 미실행이다. 과거 2e 기록의 미승인 DRAFT RETIRED 설명은 이 수정으로 대체된다.

provider 트랜잭션 콜백이 외부 요청 Promise를 직접 반환해 응답 완료까지 잠금을 유지하는 결함을 수정했다. 모의 지연 전송 테스트에서 전송 시작 후 응답을 풀기 전에 모의 트랜잭션이 끝나는 것을 확인했다. 이는 실제 DB 동시성·잠금 대기 실험이 아니다. 정책 적합 모델 revision 0을 누락값으로 취급하는 조건도 null 검사로 수정했다. 정책 변경과 전송 시작의 실제 DB 경합 A~F, 커밋 실패 시 전송과 가격 스냅샷 일관성 및 revision 0의 provider 실제 통합 동작은 미검증이다.

검증: 기존 AI 단위 테스트 25/25, provider 모의 호출 2/2, 파서 11/11, 위 TEST DB 통합 테스트, TypeScript와 변경 파일 ESLint 통과. 실제 인증 HTTP/409, API 키 A→B→A 지연 응답, 등록부터 선택·provider까지 전체 흐름, PC/모바일 브라우저 및 실제 Caddy HTTPS는 이번에 검증하지 않았다. 기존 모의 HTTP 결과를 실제 Caddy로 취급하지 않는다. 실제 OpenAI API 키·유료 호출을 사용하지 않았고 운영 DB, 서버 재시작, 스키마, 배포, 커밋 및 푸시는 수행하지 않았다.

AI-2A-2f는 미검증 항목과 provider 경합 검증이 남아 IN_PROGRESS다. AI-2B 착수 판단은 이 결과만으로 확정하지 않는다. 고객 서비스 운영 활성화는 비용/예산 집행 및 위 안전 검증이 미완료여서 불가하다. 다음 작업은 합성 키와 독립 TEST DB 연결로 provider 실제 동시성 및 commit 실패를 재현하고, 정상 최고관리자가 직접 재인증한 세션으로 seedReviewed 반복 검사와 실제 ADM 화면/HTTPS를 확인하는 것이다.

### TDKHOS 빈 장바구니 최소화 (IN_PROGRESS, 2026-12-12)

빈 장바구니의 표시 높이를 19px로 줄이고 핸들만 표시하며, 품목이 있으면 57.6px의 품목 수·금액·비우기 바를 복원한다. 기존 품목 수 기준으로 추가·삭제·전체 비우기·주문 후 초기화에 반응하고, 접힘 상태에서 별도의 44px 터치 영역을 제공한다. 기존 안전 영역·접힘 상태·주문 처리 로직은 유지한다. HOS 메뉴 스크롤·수량 및 QR 장바구니 단위 회귀 21건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 브라우저와 현장에서 빈 상태 전환, 터치, 안전 영역, 스크롤과 주문 후 상태는 미검증이므로 IN_PROGRESS를 유지한다. DB·API는 변경하지 않았다.

### TDKKDS 단순조리 완료 카운트 (IN_PROGRESS, 2026-12-12)

1. PASS — 단순조리 개별 버튼은 일반 `REQUEST_COMPLETION`을 거치지 않고 `SIMPLE_COMPLETE`를 즉시 전송했으므로 포장 여부와 무관하게 카운트가 없었다. 독립 찌개첨가는 기존 로컬 3초 카운트 후 `ADDON_COMPLETE`를 사용한다. ADM KDS 조리완료 카운트 설정은 `system_settings.kds_completion_countdown_seconds`, 기본 5초, 범위 1~30초이고 `/api/kitchen` 폴링으로 클라이언트에 전달된다. 0초·미사용 설정은 지원하지 않는다. POS와 QR 승인 주문은 KDS 동기화 후 공통 task 버튼·서버 상태 검증을 사용한다.
2. IN_PROGRESS — 기존 로컬 카운트 UI·취소·폴링 버전 비교·화면 이탈 타이머 정리를 단순조리에 재사용하고 시작 시 기존 설정값을 고정한다. 종료 전 완료 API를 보내지 않고 종료 후 기존 SIMPLE 또는 독립 첨가 ADDON 완료를 호출한다. 상태 버전·주문 취소·중복의 서버 검증과 기존 완료 후 취소 동작을 유지한다. 단순조리가 아닌 독립 첨가의 기존 3초 정책은 변경하지 않았다. ADM의 단순조리 설명에서 즉시 완료 문구를 변경했다. 카운트는 각 단말 로컬 상태이며 다른 단말에는 진행 상황이 공유되지 않는다.
3. IN_PROGRESS — 실제 클라이언트 콜백 추출 모의 시계에서 7초와 2초, 시간 도중 설정 변경 snapshot, 반복 시작 방지·재클릭 취소·같은 버전 폴링 유지·상태 변경 시 전송 방지·서로 다른 4개 합성 작업 독립 처리를 확인했다. POS/QR 및 식사/포장 표시는 합성 fixture일 뿐 실제 주문 경로를 검증한 것은 아니다. 관련 KDS 시작·테이블 취소·대표 표시 40건과 조리 설정 5건 통과, TypeScript·변경 파일 ESLint·git diff --check 통과. 초기 회귀 실행은 추출 테스트에 새 함수가 누락되고 React 서버 조건이 렌더 테스트와 충돌해 실패했으며 테스트 환경을 수정해 재실행했다. 실제 DB, 두 단말 경합, 브라우저, 현장 주문·취소·폴링과 시간 설정 변경은 미검증이다. DB·API 계약 변경은 없다. 현장 확인 전까지 IN_PROGRESS이며 기존 MENU-UI-1 상태는 변경하지 않았다.

### MENU-UI-1 — ADM 메뉴 등록·수정 팝업 (IN_PROGRESS, 2026-12-12)

옵션 사용 토글 보완 (2026-12-12): 등록·수정 공통 옵션 설정에 기존 POS·QR·KDS와 동일한 `MenuSwitch`를 사용했다. 기존 옵션 상태 변경과 버튼 배열 보정 로직을 그대로 유지했다. QR 장바구니·홍보 문구 단위 테스트 14건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 브라우저의 ON/OFF 조작, 저장 후 재열기, PC·모바일 모양과 레이아웃은 미검증이며 이 단계는 IN_PROGRESS를 유지한다.

1. PASS — ADM에서 사용하는 기존 공통 등록·수정 컴포넌트와 QR, KDS, 옵션, 구성 메뉴, 이미지 및 저장 처리 경로를 확인했다.
2. IN_PROGRESS — 기존 입력 상태와 저장·검증 로직을 유지하고 왼쪽 기본 정보·QR 설정·포함 구성 메뉴, 오른쪽 KDS 조리·옵션 설정으로 재배치했다. 1100px 상한, 작은 화면의 1열, 박스별 토글, 스크롤 영역 외부 하단 버튼 및 안전 영역, 오류 알림과 스크롤, 배경 스크롤 잠금을 적용했다. PC·모바일 실제 화면 크기와 가상 키보드 동작은 미검증이다.
3. IN_PROGRESS — 기존 QR 홍보 문구·장바구니·구성 관련 및 이미지 단위 회귀 24건, KDS 정책 17건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 실제 브라우저가 없어 등록·수정 표시, 입력·저장·취소, 재열기, 옵션 복사, 단일 스크롤 및 화면 잘림을 실측하지 않았다. 메뉴 DB·API·스키마 및 실제 정상 메뉴는 변경하지 않았고, DB 테스트는 실행하지 않았다. 스크린샷도 없다. QR 외국어·AI 메뉴 정보 개발 및 서버 재시작·배포·커밋/푸시는 하지 않았다.

### LANG-3A-3 — 메뉴 번역 TEST DB 통합 검증 (PASS, 2026-12-13)

1. PASS — TDK_POS_TEST / MariaDB 10.11.18에서 사용자 생성 menu_localization_sources 및 menu_localization_entries의 20개 컬럼, 타입·NULL·기본값·PK·고유 인덱스·FK 삭제 규칙·CHECK·utf8mb4_unicode_ci를 Drizzle 정의와 비교했다. TEST/운영 SQL의 DB 대상만 다르고 DDL은 동일하다. 운영 SQL은 신규 테이블 생성만 하며 실제 실행하지 않았다. 운영 적용 전 기존 테이블·백업·DB 버전·권한 확인은 별도로 필요하다.
2. PASS — 기존 스크립트를 확장해 합성 메뉴·분류·옵션·원산지에 4개 언어와 다국어·여러 줄 문장을 저장·조회했다. 원문 우선순위·생략·NULL/공백·10,000자 제한·명시 삭제, 현재/갱신 필요/미번역/원문 없음/기존 번역 미확인, 언어 독립, 수동·기존 번역 보호를 확인했다. 가격·옵션 가격·이미지·판매 여부·정렬 변경은 해당 원문 해시를 바꾸지 않았고 각 원문 변경은 갱신 필요가 됐다. 독립 연결의 행 잠금 아래 동일 revision 저장 두 건 중 한 건만 성공하고 한 건은 충돌해 승자 값이 보존됐다. DB CHECK/FK/UNIQUE와 애플리케이션 대상·언어·길이 검사를 구분해 확인했다.
3. PASS — 독립 연결에서 합성 메뉴·직원·감사·번역 등 잔존 0건. 실행 전후 메뉴 41건, 분류 6건, 옵션 그룹 18건·옵션 130건, 기존 영어 번역 35건, QR 설명 18건, languages 4건, 메뉴 이미지 175건, 신규 테이블 0건, 영업시간 설정 9건과 AI 안내 0건 등의 해시가 동일했다. 기준 SHA-256: 메뉴 7921446ee2155f10484b2f92e048270741519552acc47d17d8845053bbb9b01c, 기존 번역 e593a002646c7e035f695ba0181b4bd14297f3910e5feec10774699c8ecf3a1b, QR 설명 902072f0af9dde89c14ef5ed82360ea569954aad1d28b60feacb82f6971531c3, languages 39d0732eb2022aaac6926fc38b095758b10fd7c40f654b32eef3065037523209. 관련 단위·회귀 30건, TypeScript, ESLint, git diff --check 및 미추적 파일 공백 검사 통과. 별도 품절 필드와 실제 ADM/QR 브라우저 검증은 이번 범위에서 확인하지 않았다. LANG-3A 저장 기반은 PASS이며 LANG-3B는 별도 지시 후 착수 가능하다. LANG-1/2 및 공휴일의 기존 브라우저·현장 미검증은 유지한다.

### LANG-3A — 메뉴 번역 저장 구조 (PASS, 2026-12-13)

1. PASS (읽기 전용 조사) — TDK_POS_TEST는 MariaDB 10.11.18이다. 메뉴·분류·옵션은 기존 ID를 사용하며, QR 설명·원산지는 메뉴/언어별 테이블에 있다. 기존 menu_translations는 languages FK에 연결되며 영어 35건이 존재하고, languages에는 zh-TW가 없다. 기존 QR 카탈로그는 한국어 설명·원산지만 조회한다. 기존 번역의 원문 해시는 확인할 수 없다.
2. PASS — 기존 한국어 설명과 독립적인 선택적 한국어 번역 원문, ID별 4개 언어 필드 및 원문 해시·수동 수정 표시를 위한 Drizzle 구조와 TEST/운영 수동 SQL을 준비했다. 기존 설명·원산지·menu_translations는 조회 시 재사용하고 원문 일치 미확인으로 분류하며, 기존 번역과 수동 수정 번역의 자동 덮어쓰기를 막는다. 원문 우선순위와 생략·명시 삭제, 필드별 해시 및 revision 충돌을 처리하는 내부 관리 서비스만 작성했다. 공개 QR API 및 ADM 화면은 변경하지 않았다. LANG-3B는 관리자 입력·번역 확인 및 언어별 QR 표시를 담당하며, 중요 정보의 오래된 번역 노출 정책을 확정해야 한다.
3. PASS — 사용자 적용 TEST SQL과 실제 스키마 비교, 합성 데이터·독립 연결 revision 경합, 다국어·보존·정리 및 관련 자동·정적 검증을 LANG-3A-3에서 완료했다. 실제 ADM 인증 API·브라우저는 LANG-3B 이후 범위이며 운영 DB는 접근하지 않았다. LANG-1/2 및 공휴일 현장 미검증은 유지한다.

SIGNAGE-1 후속: 공통 영업시간을 재사용하여 요일·공휴일·날짜별 예외, 브레이크 전후, 마감 전후, 조기 마감·연장·임시휴무·재개를 디지털 사이니지에 자동 반영한다. 수동 제어 유지 여부와 안내 시각·문구는 추후 정하고, 미결제 주문이나 이용 회차를 자동 종료하지 않는다. 이번 단계에서는 구현하지 않는다.

### LANG-2C — TDKQRS 고정 문구 통합 검증 (IN_PROGRESS, 2026-12-13)

1. IN_PROGRESS — LANG-1 언어 감지·스크립트 우선순위·저장값 우선은 기존 단위 테스트에서 확인했다. LANG-2A/B 사전을 유지하고 공통 키는 191개다. 5개 언어 빈 값·변수·직접 JSX·정적 키 검사는 통과했으나 조건식과 서버·관리자 자유 입력의 의미까지 누락 0건이라고 보장하지 않는다. 가변 메뉴명·분류·옵션·안내·휴무 사유는 후속 단계 대상이다.
2. IN_PROGRESS — 장바구니 금액 및 추가 메뉴의 외국어 표시가 한국어 단위로 고정된 문제와 영어 상품 수량 표기를 수정했다. 주문 제출·인증 API의 세션 실패 401을 QR 재스캔 안내로 구분하고 인증 시도 만료와 재사용 불가를 기존 코드에 맞게 분리했다. 주문 상태와 인원은 말줄임 대신 줄바꿈하도록 했다. 기존 금액 계산, 요청 조건, 주문·인증 정책 및 저장 키는 유지한다. 조리 단계 테스트의 기존 한국어 리터럴 검사를 5개 언어 단계 구분 검사로 갱신했다.
3. IN_PROGRESS — 언어·장바구니·모의 인증/할인 API·주문내역·조리·영업시간 회귀 111건, TypeScript, 변경 파일 ESLint, git diff --check 및 미추적 파일 공백/충돌 검사 통과. 소스상 고객 AI runtime 및 예산 enforcement는 false이나 실제 실행 상태는 미확인이다. Chrome과 3000번 서버는 존재하지만 실행 서버의 DB 대상을 확인하지 못했고 TEST 인증 세션도 없어 브라우저 주문·5개 언어 화면·모바일 폭·스크린샷·스마트폰 현장 검증을 수행하지 않았다. 사용자가 TEST 서버와 테이블 QR에서 언어 전환·새로고침·이동·장바구니·승인·오류를 확인해야 한다. LANG-1/2는 IN_PROGRESS이며 LANG-3A는 이번 작업에서 시작하지 않았다.

### LANG-2C 추가 — ADM / QRS 공휴일 영업시간 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 조사) — 요일별 값은 system_settings의 7개 키에 저장하며 별도 날짜 예외와 한국천문연구원 공휴일 캐시가 존재한다. 캐시는 isHoliday=Y로 수집한 날짜만 보관하며, 데이터가 없는 날짜는 공휴일로 추정하지 않는다. 공휴일이 일요일과 겹치는 경우는 적용하고 단순 일요일 기록은 제외한다. 기존 캐시가 누락·오래된 경우 대체·임시공휴일도 누락될 수 있다.
2. IN_PROGRESS — 기존 설정 테이블에 독립 키를 사용하고 별도 저장 전에는 일요일 값을 사용한다. ADM의 요일 아래 공휴일 입력과 QR 공휴일 행을 추가했다. 기존 날짜별 휴무·시간 및 관리자가 지정한 기간별 규칙이 우선하고 공휴일 기본값, 일반 요일 순서다. 고객 표시, QR 주문 가능 시간과 오늘 특별 설정은 같은 공휴일 규칙을 사용한다. 저장 API는 선택 필드를 추가했으며 구형 요청의 공휴일 설정을 보존한다. DB 스키마와 운영 DB는 변경하지 않았고 마이그레이션이 필요 없다.
3. IN_PROGRESS — 합성 공휴일·일요일·대체일·날짜 예외·영업/브레이크 경계·주문 정책 연동, 공휴일 5개 언어, 기존 회귀 52건, TypeScript, 변경 파일 ESLint, git diff --check 통과. TDK_POS_TEST에서 합성 설정을 별도 키로 트랜잭션 저장·조회 후 롤백하고 독립 연결에서 잔존 0건을 확인했다. 공휴일 캐시 46건, 새 공휴일 설정 0건을 읽기 전용 확인했다. 실제 ADM 인증을 통한 저장·재조회, PC·모바일 브라우저 및 캐시 최신성과 동기화 상태는 미검증이다. KASI 데이터 동기화는 기존 관리자 설정에 의존하며 신규 외부 호출이나 API 키 발급은 없다. 전체 LANG-2C 및 기존 미검증 항목은 IN_PROGRESS 유지.

### LANG-2A — TDKQRS 공통 프로그램 번역 기반 (IN_PROGRESS, 2026-12-13)

1. IN_PROGRESS — LANG-1의 기존 언어 제공자와 ko/en/ja/zh-CN/zh-TW 설정을 재사용한다. 주문 화면, 장바구니, 하단 메뉴, 주문내역·조리 상태, 영업시간, QR 접근 안내와 인증번호 안내에 공통 번역을 부분 적용하고 기존 번체 메뉴의 영어 대체를 개선했다. 수량·시간 등의 변수와 KRW 금액을 사용하고 영업시간은 서울 시간대를 유지한다. 메뉴명·관리자 작성 안내 등 가변 데이터는 번역하지 않는다.
2. IN_PROGRESS — 공통 사전 161개 키(각 5개 언어)의 빈 값·변수 일치와 QR 언어·장바구니·조리·인증·할인 요청 등 회귀 37건을 확인했다. 사전 검사는 화면 전체 누락을 보장하지 않는다. 대기 주문 제출 버튼, 옵션 검증과 방문 인원 오류, 공유 결과·실패 및 일부 서버 오류 등 한국어 고정 문구가 남아 있으므로 전체 번역과 언어별 누락 개수 산정은 미완료다. DB·API·주문·인증 정책은 변경하지 않았다.
3. IN_PROGRESS — TypeScript, 변경 파일 ESLint, git diff --check 및 신규 파일 공백·충돌 표식 검사 통과. 실제 브라우저, 언어 변경 후 모든 오류 상태, 모바일 길이·겹침·장바구니 조작 및 스크린샷은 미검증이다. LANG-3 가변 메뉴 데이터 및 LANG-4/5는 시작하지 않는다.

### LANG-2B — TDKQRS 잔여 고정 문구 번역 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 조사) — 기존 LANG-2A 사전 161개를 재사용하고 28개 키를 추가해 총 189개다. 대기 주문 등록·수정, 필수 옵션·방문 인원 확인, QR 공유·복사, 기본 인증 안내, 영업 예외 및 접근성 문구를 연결했다. 직원 승인 상태와 주문 전송 로직은 그대로 유지한다. 기본 인증 안내가 아닌 관리자 입력 문구, 메뉴명·옵션명·공지·휴무 사유 등 가변 데이터는 보존한다.
2. IN_PROGRESS — 인증번호는 기존 오류 코드별 문구를 사용하고 QR 링크 조회의 401은 재스캔 안내로 구분한다. 서버 오류 유형을 안전하게 식별할 수 없는 경우 일반 오류를 표시한다. 연령 안내는 ‘숫자 세 이상/이하’ 형식만 실제 설정값을 유지하며 번역하고 그 외 자유 입력은 원문이다. 예상 할인 요청 조건, 금액 계산, QR 언어 저장 및 장바구니 UI는 변경하지 않았다. API 계약·DB·외부 번역 호출 변경은 없다.
3. IN_PROGRESS — 5개 언어의 빈 값·변수 및 직접 렌더링된 한국어 JSX와 정적 번역 키를 검사한다. 정적 검사는 조건식이나 서버·관리자 데이터의 모든 의미를 판정하지 못하므로 전체 고정 문구 누락 0건을 보장하지 않는다. QR 회귀·영업시간 포함 47건, TypeScript, 변경 파일 ESLint, git diff --check 및 미추적 파일 공백·충돌 검사 통과. 실제 브라우저의 5개 언어 주문·인증·공유·오류, 모바일 줄바꿈·겹침 및 runtime 실제 상태는 미검증이다. LANG-2 전체는 IN_PROGRESS이며 LANG-2C는 시작하지 않았다.

후속 계획: LANG-1 언어 감지, LANG-2A 공통 기반, LANG-2B 잔여 문구, LANG-2C 프로그램 통합 검증, LANG-3A 메뉴 번역 저장·원문 구조, LANG-3B ADM 입력 및 QR 표시, LANG-4 AI 안내 정보 현지화, LANG-5A GPT 설명 생성·번역, LANG-5B 일괄 번역·갱신 관리, LANG-6 통합 검증, WEBTOON 다국어 콘텐츠, 이후 다국어 AI 메뉴도우미 순서로 진행한다.

LANG-3/5 계획: 기존 한국어 고객 설명은 유지하고 선택적인 외국어 번역용 한국어 설명을 별도로 검토한다. 별도 설명이 있으면 이를, 없으면 기존 고객 설명을 번역 원문으로 사용한다. GPT 현지화 및 한국어 초안은 관리자가 확인·수정하며 확인되지 않은 재료·알레르기·서비스는 추가하지 않는다. 언어별 결과 저장·검토·수정, 신규·전체·미번역·변경 원문 번역과 갱신 필요 표시를 계획하고 가격·이미지·품절·판매 변경만으로 재번역하지 않는다. 기존 언어별 설명·원산지 구조를 우선 활용하며 스키마 필요성은 LANG-3A에서 결정한다.

LANG-4 계획: 매장 정보·음식 안내·이용 안내·FAQ에 필요한 경우에만 선택적 외국어 번역용 한국어 설명을 제공하고, 없으면 기존 원문을 현지화한다. 간소화된 입력 화면을 유지하며 entry_id·revision 기반 원문 연결과 갱신 상태를 검토한다. 이 단계에서는 입력창·DB·번역 API를 구현하지 않는다.

### TDKQRS 예상 할인 조회 HTTP 401 수정 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 분석) — 할인 API는 table 모드에서 `resolveQrOrderRequest(request, false)`가 실패하면 401이며 entrance 모드는 해당 인증이 필요 없다. 최근 요약 헤드 변경으로 테이블 장바구니가 접혀도 조회하도록 바뀌었지만 세션 확인 상태를 기다리지 않았다. 실제 오류 요청의 쿠키/서버 로그는 확보하지 못해 토큰 부재·만료 등 개별 원인은 확정하지 않는다.
2. PASS (구현) — 인증된 주문 상태 응답에서 현재 테이블·QR 세션·회차를 확인한 뒤 비어 있지 않은 장바구니만 250ms 디바운스 조회한다. 세션 초기화/실패/회차 충돌 시 차단하고 401은 같은 세션·회차에서 반복하지 않으며 QR 재스캔 안내를 표시한다. 이전 요청은 abort 및 키 검사로 반영하지 않는다. 접기·펼치기만으로 재조회하지 않고 공개 입구 조회는 유지한다. 확인되지 않은 할인은 사용하지 않으며 예상 조회 실패는 기본 상품합계로 표시한다. 예상 밖 오류는 기록한다.
3. IN_PROGRESS — API 계약은 하위 호환으로 확장했다. 주문 상태 GET에 인증된 tableId/qrSessionId를 추가하고, 할인 POST의 선택적 context가 있을 때 세션·회차를 읽기 전용 트랜잭션에서 비교해 달라지면 409를 반환한다. 기존 요청 및 인증·가격 계산은 유지한다. 관련 단위·모의 API·장바구니·언어 회귀 31건, TypeScript, ESLint, git diff --check, 신규 파일 공백/충돌 검사 통과. TDK_POS_TEST 읽기 전용 실제 할인 계산과 모의 QR 세션의 성공·불일치 409를 확인했다. 실제 QR 인증 쿠키와 PC/모바일 브라우저에서의 401·만료·재스캔·UI/네트워크 요청은 미검증이다. DB 스키마 변경, 운영 DB 접근 및 실제 OpenAI 호출은 없다. LANG-2는 시작하지 않는다.

### TDKQRS 장바구니 상품 추가 시 요약 헤드 복원 (IN_PROGRESS, 2026-12-13)

1. PASS — 이전 변경에서 테이블 주문 모드의 접힌 헤드를 상품과 무관하게 숨기고 높이를 17.28px로 고정해 요약이 사라졌다.
2. PASS (코드·자동 검사) — 빈 접힘은 핸들, 상품이 있으면 기존 57.6px 요약 헤드, 펼침은 전체 패널을 표시한다. 기존 수량·합계와 할인 예상 계산을 사용하며 테이블 장바구니가 접혀 있어도 상품 변경 시 기존 할인 예상 API를 조회하고 펼칠 때 재조회한다. 조회 중/실패 시 기존 금액으로 대체한다. 하단 메뉴는 패널 내부에서 접힘 시 inert로 유지하고 안전 영역 및 목록 하단 공간은 요약 높이에 맞춘다.
3. IN_PROGRESS — 장바구니·메뉴바·언어·할인 예상 관련 테스트 22건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 PC/스마트폰의 수량·금액 표시, 터치·스크롤 및 할인가 갱신은 미검증이다. 요청에 언급된 1 Issue의 스크린샷이나 오류 내용이 이 대화에 제공되지 않아 관련성은 확인하지 못했다. DB/API 계약·주문 및 인증은 변경하지 않았고 LANG-2는 시작하지 않았다.

### TDKQRS 장바구니 하단 메뉴바 접기·펼치기 — LANG-2 이전 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 확인) — 주문하기 아이콘 메뉴바는 장바구니와 별도로 하단 고정돼 있었고, 메뉴 목록에도 메뉴바 높이를 예약했다. 주문내역은 같은 컴포넌트를 별도 고정 메뉴로 사용한다.
2. PASS (구현) — 주문하기 메뉴바를 장바구니 맨 아래의 일반 흐름으로 옮겨 패널과 함께 이동하고 접힌 동안 inert로 조작을 차단한다. 접힘 시 파란 핸들만 남기고 하단 메뉴용 높이를 예약하지 않으며 홈 인디케이터 안전 영역은 반영한다. 빈 장바구니도 펼치면 홈·언어선택을 사용할 수 있고 전송은 기존 조건대로 비활성이다. 주문내역의 고정 메뉴·갱신과 기존 저장·주문·인증은 변경하지 않았다.
3. IN_PROGRESS — 메뉴 구조·비활성화 및 QR 장바구니·언어·선풍기 관련 자동 테스트 21건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 PC/스마트폰의 접힘·펼침 애니메이션, 안전 영역, 빈 공간, 터치 차단과 주문·언어 버튼은 미검증이다. LANG-2 번역은 시작하지 않았다.

### TDKQRS 하단 메뉴바 및 주문내역 갱신 — LANG-2 이전 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 확인) — 기존 장바구니는 테이블 ID별 브라우저 저장소를 사용하고, 주문내역은 기존 테이블 세션 API를 5초마다 조회한다. 기존 선풍기는 테이블 할당과 Home Assistant 상태 조회·제어를 사용한다.
2. PASS (구현) — 주문하기에는 홈·언어선택·주문전송, 주문내역에는 선풍기·언어선택·주문하기를 공통 바에 배치했다. 홈 이동 전 장바구니를 저장하며 저장 실패 시 품목이 있으면 이동을 막는다. 주문이 없는 테이블의 주문내역 자동 되돌림을 제거했다. 기존 주문전송 검증과 인증을 재사용하고 장바구니 핸들·펼침과 화면 하단 안전 영역을 유지하도록 바 위에 배치했다. 선풍기 색상은 확인된 상태만 반영하며 수량 배지는 추가하지 않았다.
3. IN_PROGRESS — 주문내역은 기존 5초 폴링과 1초 조리 표시 갱신을 유지하고, 숨김 시 진행 중 요청 중단 및 복귀/온라인 이벤트가 조회 중이면 종료 직후 재조회하도록 보완했다. 인증 만료·결제 완료 처리 및 일반 실패 시 기존 정보 유지는 기존 정책 그대로다. 관련 자동 테스트 33건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 테스트 대상 변경 파일은 모두 추적 파일이다. 실제 PC·모바일 브라우저의 레이아웃·안전 영역·장바구니 보존·주문전송·선풍기 실동작·스크롤·탭 복귀·동시 회차 변경은 미검증이며 스크린샷도 없다. DB/API 계약 및 기존 AI·LANG-1 미완료 상태는 유지한다.

후속 웹툰 계획 (TODO): 주문내역 아래 대표 이미지·제목과 별도 세로 스크롤 열람 화면을 제공하고 그림과 언어별 말풍선 텍스트·위치를 분리한다. 이미지 관리·번역·ADM 및 DB/API는 별도 단계에서 설계하며 현재 빈 영역을 만들지 않는다.

### TDKQRS 주문하기 테이블 번호 표시 — LANG-2 이전 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 확인) — 테이블 주문 화면은 기존 인증된 `/api/qr/table-orders`의 tableNo를 사용하며 내부 tableId를 표시하지 않는다. 입구 QR은 테이블 주문 모드가 아니다.
2. PASS (구현) — 유효한 번호가 있을 때 기존 양쪽 동일 너비 그리드의 오른쪽에 No.와 번호를 기준선 정렬해 표시한다. 테이블 주문 화면에서는 번호가 우측의 사용자 지정 텍스트 또는 숨김 설정보다 우선하며 ADM 미리보기에도 동일하게 적용된다. 번호가 없으면 No.를 표시하지 않는다. 주문내역 등 다른 화면의 기존 우측 설정은 유지한다.
3. IN_PROGRESS — 기존 QR 타이틀·언어·내비게이션 테스트 14건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 한·두 자리 실기기 배치, 제목의 실제 중앙 정렬 및 입구 QR 미표시, 스마트폰 겹침은 브라우저 미검증이다. DB/API, 주문·인증 및 LANG-2 번역은 변경하지 않았다.

### TDKQRS 안내문 높이 자동 조절 — LANG-2 이전 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 확인) — 안내문은 실제 소스에서 AI 메뉴도우미 위쪽에 있으며 빈 목록의 컨테이너는 이미 조건부로 제거된다. 목록에 표시 불가능한 항목이 있으면 영역 및 버튼 최소 높이가 남을 수 있었다. 일반 목록·sticky 분류 및 스냅은 기존 흐름을 사용한다. 실제 현장에서 관찰된 빈 공간의 원인은 브라우저 검증 전까지 확정하지 않는다.
2. PASS (코드·단위 검증) — 제목 및 본문 텍스트/이미지가 실제 표시되는 안내문만 렌더링하고, 빈 항목만 있으면 영역 자체를 만들지 않는다. 제목의 줄바꿈을 유지하고 버튼 최소 높이를 제거해 내용에 따라 확장한다. 비활성 안내문 제외는 기존 조회 정책을 사용한다. 주문·장바구니·언어·DB 및 API는 변경하지 않았다.
3. IN_PROGRESS — 안내문 데이터, QR 언어·장바구니·분류 내비게이션 관련 자동 테스트 23건과 TypeScript, 변경 코드 ESLint, git diff --check 통과. 실제 PC·모바일 화면에서 빈 공간 해소, 긴 내용 겹침, sticky·스크롤 및 상태 전환은 미검증이다. LANG-2 번역은 시작하지 않았다.

### LANG-1 — 다국어 공통 기반 및 최초 QR 접속 언어 자동 선택 (IN_PROGRESS, 2026-12-13)

1. PASS (소스 분석) — QR 메뉴와 주문내역의 기존 공통 provider, 언어 설정 및 localStorage를 재사용했다. 기존 코드는 브라우저 선호 언어를 감지했지만 모든 중국어를 간체로 처리하고 미지원 언어는 한국어로 선택했으며 번체 선택은 막혀 있었다.
2. PASS (자동 검사 범위) — ko/en/ja/zh-CN/zh-TW를 사용하고 zh-Hans/zh-Hant 및 지역 태그를 정규화한다. 명시 문자 체계 우선, 언어 목록 순서, 수동 선택 우선, 유효한 미지원 언어의 영어 대체 및 언어 정보 부재 시 한국어를 적용한다. 기존 저장 키를 사용하며 초기화 전에는 자식을 렌더링하지 않아 서버·클라이언트 초기 불일치와 한국어 화면 노출을 줄인다. 번체 선택은 가능하지만 미번역 메뉴 공통 문구는 영어 대체이고 다른 화면에는 한국어가 남아 있다. localStorage 접근 실패 시 자동 감지하며 재방문 저장은 보장되지 않는다.
3. IN_PROGRESS — 언어 정규화·우선순위 및 기존 장바구니·QR 인증/내비게이션 관련 자동 테스트 26건, TypeScript 및 변경 파일 ESLint, git diff --check 통과. 실제 브라우저에서 최초 깜빡임·hydration·수동 선택 저장/화면 이동, 입구·테이블 QR 및 장바구니·인증·주문 상태 유지와 두 기기 독립성은 미검증이다. 앱 상태/API/DB 계약은 변경하지 않았다. AI-2A-2f 및 AI-2B는 IN_PROGRESS를 유지한다.

LANG-2 문구 조사: 메뉴의 기본 버튼 등은 ko/en/ja/zh-CN 사전이 부분 제공되며 zh-TW 사전은 아직 없다. 주문내역·승인 대기·인원·인증/만료·오류·조리 상태 및 언어 선택 안내에는 소스와 서버 메시지의 한국어가 남아 있다. QR 안내문은 translations JSON을 사용한다. 메뉴 설명과 원산지는 언어별 저장 구조가 있으나 현재 관리자 입력 및 QR 카탈로그는 ko 중심이며, 메뉴명·옵션명도 기존 카탈로그 원본을 표시한다. LANG-2에서 고객에게 실제로 보이는 고정 문구와 서버 오류를 화면별로 번역하고, LANG-3에서 메뉴 데이터 언어 연결을 별도 검토한다.

현지화 원칙: 프로그램 문구는 상태 코드와 분리하여 짧고 명확하게 작성한다. 음식·이용 안내는 한국 음식에 익숙하지 않은 고객이 이해하도록 현지화하되 원문에 없는 재료·서비스·가격·조건·매운맛이나 매장 정책을 추가하지 않는다. 알레르기 미확인을 없음으로 번역하지 않으며 가격·영업시간·판매 상태는 최신 구조화 정보를 우선한다. AI 안내는 entry_id/revision에 연결해 원문 변경 후 번역 갱신 필요성을 후속 설계한다.

후속 단계: LANG-2 QR 고정 문구, LANG-3 메뉴·음식, LANG-4 AI 안내 현지화, LANG-5 ADM 자동 번역 관리, LANG-6 QR 다국어 통합 검증은 TODO다. 실제 AI 상담 및 번역 API는 이번 단계 범위가 아니다.

### AI-2B-3 — AI 안내 정보 최종 통합 검증 (IN_PROGRESS, 2026-12-13)

1. PASS (소스·모의 범위) — AI-2B-1 저장/API와 AI-2B-2의 AI 안내 정보 네 화면, 일반 ADM 세션 및 기존 보안 메뉴 OWNER 재인증을 확인했다. 기존 사용 불가/만료 세션·기기 신뢰 검사는 공통 인증에 있고 실제 사용자 세션은 미검증이다.
2. PASS (TEST DB 서비스 범위) — 간소화 초안 생성 함수를 실제 서비스에 연결해 STORE·FOOD·GUIDE·FAQ 합성 등록/수정, 다중 줄, FAQ 숨은 분류·메뉴·순서, 음식 알레르기 및 상세, 작성·수정자, ON 상태, 오래된 revision 거부를 트랜잭션 롤백으로 확인했다. 합성 안내·직원·감사 잔존은 별도 연결에서 각각 0건이다. 시작과 종료의 기존 안내 0건, 모델 2건, 가격 71·72, AI 설정 12건 해시가 동일하다. 실제 UI HTTP 호출 시험은 아니다.
3. IN_PROGRESS — 관련 단위·모의 권한 회귀 18건, TypeScript, 변경 테스트 ESLint, git diff --check 및 미추적 테스트 공백·충돌 표식 검사를 통과했다. 초기 시험은 테스트 로더의 확장자 해석 오류로 DB 연결 전에 실패했으며 로더 보완 후 통과했다. 실제 일반 ADM 로그인·등록/수정·재접속, PC/모바일 및 Caddy HTTPS는 미검증이다. 사용자는 TEST DB 대상이 확인된 ADM에서 네 화면의 입력·저장·재접속과 ON/OFF 및 보안 메뉴 제한을 직접 확인해야 한다. 필수 실제 확인이 남아 AI-2B 전체는 IN_PROGRESS다.

후속 개발 참고: QR 언어 선택은 ko/en/ja/zh-CN이며 en·ja·zh-CN 일부 번역, zh-TW는 준비 중이다. QR 고정 문구는 `QrMenuClient.tsx`에 있고 안내문 번역 JSON 및 메뉴 설명·원산지 언어별 구조가 존재한다. 현재 카탈로그는 메뉴 설명과 원산지를 ko로 조회하므로 외국어 전체 지원으로 간주하지 않는다. AI 안내 데이터는 entry_id·revision·enabled와 메뉴 연결을 제공하지만 번역 원문 연결 및 갱신 정책은 아직 없다. 후속 설계 시 원문 revision 기반 갱신 필요성을 판단하고, 고객 상담은 현재 판매/QR 상태를 재확인하며 가격·영업시간은 자유 문구보다 최신 구조화 데이터를 우선해야 한다. 자유 문구에는 오래된 정보가 남을 수 있다. 실제 화면 확인 전 AI-2B 완료를 전제로 외국어 구현을 시작하지 않는다. 이번에는 번역·상담 구현, 실제 OpenAI 호출, runtime 활성화 및 DB 스키마 변경이 없다. AI-2A-2f와 키 세대·가격 상한 경합 및 실제 HTTPS 미검증 상태는 그대로 유지한다.

저장 한계: 화면은 요청 진행 중 중복 클릭을 막고 성공 응답 후 기존 ID를 사용한다. 그러나 신규 STORE·GUIDE·FAQ 저장이 서버에서 성공한 뒤 응답만 유실되면 재시도가 중복 생성될 수 있다. 음식은 메뉴별 중복 검사가 있지만 나머지는 별도 항목을 허용하므로 내용만으로 임의 차단할 수 없다. 안전한 재시도에는 요청 식별자 등의 계약·저장 설계가 필요하며 이번 단계에서 변경하지 않았다.

### AI-2B-2 — ADM 매장 지식 관리 화면 (IN_PROGRESS, 2026-12-12)

화면 간소화 후속 (2026-12-12, IN_PROGRESS): ① 기존 입력 및 서버 검증·데이터 보존 방식 확인 ② 네 화면의 직접 편집과 기존 상세 필드 보존 구현 ③ 관련 자동 검사 및 가능한 범위의 실제 화면 확인. 기존 다중 기록과 AI-2A 미검증 상태는 유지한다.

화면 간소화 구현 및 검증 (2026-12-12): 기존 정보를 합치지 않고 매장·이용 안내는 항목별 메모, 음식은 메뉴별 메모, FAQ는 질문·답변을 직접 편집한다. 기존 항목의 분류·제목(FAQ 질문 제외)·순서·메뉴 연결·음식 상세 및 알레르기와 ON/OFF를 유지하고 신규는 내부 기본값과 OFF를 사용한다. 기존 음식 상세는 조회 전용으로 보여준다. 저장 중 중복 요청을 막고 실패·충돌 시 입력을 유지한다. DB/API와 ADM 및 보안 권한 정책은 변경하지 않았다. 관련 단위·모의 API·권한 회귀 24건, TypeScript, 변경 코드 ESLint, git diff --check, 미추적 파일 공백·충돌 표식 검사 통과. 이 후속 변경에서는 DB를 수정하거나 실제 OpenAI를 호출하지 않았다. 실제 로그인·저장 및 PC/모바일 브라우저와 스크린샷은 미검증이므로 IN_PROGRESS다. AI-2A-2f 및 기존 미검증 상태는 유지한다.

후속 변경 (2026-12-12, IN_PROGRESS): 사용자 결정으로 상위 메뉴와 페이지 제목을 ‘AI 안내 정보’로 변경하고 하위 메뉴와 기존 주소를 유지했다. 안내 정보 페이지의 OWNER 및 재인증 검사와 해당 API의 OWNER 검사를 제거하고 기존 활성 직원·ADM 권한·세션 만료·기기 신뢰를 확인하는 `getCurrentAdminStaff`를 사용한다. 동일 출처/검증 ingress, 서버 검증·revision·인증된 작성자·감사 트랜잭션과 다른 보안 메뉴의 OWNER 재인증은 유지했다. 스키마와 API 데이터 계약은 변경하지 않았다. 기존 공통 ADM 레이아웃의 OWNER 보안 암호 미설정 초기 설정 차단은 그대로여서 해당 특수 상태에서 페이지 접근은 별도 확인이 필요하다.

검증: 안내 모델·서비스·모의 API 8건, 메뉴·UI 7건, 관리자 권한·소유자·설정·API manifest 16건 통과. TEST DB 롤백 통합에서 네 종류의 합성 안내 등록·수정과 충돌을 확인하고 별도 연결에서 합성 안내·직원·감사 잔존 0건을 확인했다. 이후 모델 2건과 가격 71/72, AI 설정 12건의 해시가 이전 기록과 일치했다. TypeScript, 변경 코드 ESLint, `git diff --check` 통과. 일반 직원 및 비활성·만료 세션의 실제 로그인 HTTP와 PC/모바일 브라우저는 미검증이며 API 인증 결과는 모의다. OpenAI 호출은 없었고 고객 runtime 코드는 변경하지 않았다. AI-2A-2f는 IN_PROGRESS 및 기존 DB 경합 미검증 상태를 유지한다.

1. PASS — 기존 지식 API, 메뉴·영업시간 데이터 및 최고관리자 재인증 정책을 확인했다. 매장 안내 메뉴는 보안 관리자에게만 표시하고 기존 보안 메뉴는 유지한다.
2. IN_PROGRESS — 매장 정보·음식 안내·이용 안내·FAQ 관리 경로와 공통 반응형 등록/수정 창을 기존 API에 연결했다. 매장 정보·영업시간은 조회 전용이며 메뉴 ID·가격·판매/QR 상태를 기존 메뉴에서 읽는다. 기존 API 계약을 유지하면서 메뉴 분류명만 조회 응답에 추가했다. 검색·분류/상태 필터·순서·OFF·알레르기 확인·revision 충돌과 입력 보존을 구현했다. 실제 브라우저 배치와 저장 UI는 미검증이다. 한국어 원문만 관리하며 외국어 번역은 AI-2B 이후 단계다.
3. IN_PROGRESS — 신규 초안/메뉴 단위 및 기존 내비게이션 7건, AI 지식 검증·모의 API/서비스 8건, 기존 정책·API 경로 12건 통과. TEST DB에서는 기존 안내를 수정하지 않고 롤백 전용 합성 STORE·FOOD·GUIDE·FAQ의 저장·수정, 중복/충돌과 메뉴 분류 조회를 확인했고 안내·합성 직원·감사 잔존은 독립 연결에서 0건이다. 작업 전후 기존 지식·모델·가격·AI 설정 해시가 일치하고 초기 모델·가격 71/72는 유지됐다. TypeScript·변경 파일 ESLint·git diff --check·미추적 파일 공백 및 충돌 표식 검사 통과. 실제 관리자 인증·PC/모바일 브라우저, 재인증·충돌 화면 조작, HTTPS는 미검증이므로 본 단계는 IN_PROGRESS다. 고객 runtime false, AI-2A-2f IN_PROGRESS 및 기존 실행 차단을 유지한다. AI-2B-3과 번역은 시작하지 않았다.

### AI-2B-1 — 매장 지식 데이터 및 관리자 API 기반 (IN_PROGRESS, 2026-12-12)

후속 확인: 사용자 SQL 실행 후 `TDK_POS_TEST`의 MariaDB 10.11.18에서 `SHOW CREATE TABLE`로 `ai_knowledge_entries`의 열·인덱스·3개 FK·2개 CHECK가 제안 SQL과 일치하고 기존 행이 0건임을 확인했다. phpMyAdmin의 정적 분석 경고가 있었으나 서버의 `#1050`은 기존 테이블 재생성 거부이며 제약은 실제 생성됐다. 롤백 전용 DB 통합 테스트 최초 실행은 시험 로더에 `pool` export가 없어 서비스 로딩 전에 실패했다. 테스트 로더를 수정해 재실행한 결과 합성 FAQ 및 음식 안내 등록·수정·revision 충돌·중복 거부가 통과했고 별도 연결에서 합성 안내·직원·감사 잔존이 0건이었다. 실제 관리자 HTTP와 브라우저 및 독립 트랜잭션 경합은 미검증이며, 아래 최초 DB 적용 실패 기록은 이 후속 결과로 갱신된다. AI-2B-1은 실제 환경 미검증으로 IN_PROGRESS를 유지한다.

사용자 결정으로 AI-2A 잔여 경합·실제 인증/HTTPS 검증을 고객 AI 활성화 전 필수 항목으로 보류하고, provider와 독립된 AI-2B 첫 단계를 먼저 진행한다. AI-2A-2f는 IN_PROGRESS, 고객 runtime은 false를 유지하며 기존 경합 스크립트 실행 차단을 보존한다. 기존 계획에는 AI-2B 하위 단계가 없어 사용자 제안의 AI-2B-1을 사용한다.

1. PASS — 기존 매장명·주소·전화는 `store-info`, 영업시간·휴무는 기존 QR 영업시간, 메뉴명·가격·판매 및 QR 상태는 `menus`가 원본이다. AI 상담 안내는 관리자 작성 자료이며 실제 주문 규칙을 바꾸지 않는다.
2. IN_PROGRESS — `ai_knowledge_entries` 한 테이블로 STORE·FOOD·GUIDE·FAQ, 선택 메뉴 연결, 사용 여부·순서·revision 및 작성/수정자를 설계했다. FOOD는 기존 메뉴에 연결하고 메뉴 가격을 복제하지 않으며 알레르기 미확인과 확인을 구분한다. 비활성화는 데이터 보존 방식이다. 관리자 API는 기존 최고관리자 재인증과 동일 출처/안전 ingress를 검사하고 revision 충돌 및 감사 기록을 트랜잭션에서 처리한다. 기존 매장 정보·시간·메뉴를 관리자 조회에 결합하며 고객용 API·AI 호출·자동 예시 등록은 없다. 자유 문구의 시간·가격 중복은 자동 판단하지 못하므로 관리자가 확인해야 하며 향후 고객 조회 시 메뉴 현재 판매/QR 상태를 재검사해야 한다.
3. BLOCKED — TEST 전용 마이그레이션을 작성하고 실제 대상 `TDK_POS_TEST`, 기존 테이블 부재 및 모델·가격·설정 해시를 확인했다. 적용 시 DB 계정에 CREATE 권한이 없어 서버가 거부했으며, 별도 조회로 테이블 0건과 기존 모델 2개·가격 71/72·AI 설정 12건 및 각 해시가 변경 전과 같음을 확인했다. 관리자에게 TEST 전용 SQL과 적용 후 롤백 통합 테스트 절차를 제공한다. 실제 MariaDB 저장·동시성·FK·감사 및 브라우저 검증은 미실행이다. 신규 검증·권한·모의 서비스 테스트 8건, 기존 메뉴/AI 정책 회귀 11건, API manifest 6건, TypeScript 및 변경 파일 ESLint 통과. 고객 runtime false와 AI-2A 잔여 경합 보류를 유지했다. 실제 OpenAI 호출·운영 DB 접근·서버 재시작은 없다. 다음 단계는 DB 적용 및 AI-2B-1 통합 검증 후 AI-2B-2 ADM 화면이다.

### AI-2A-2f-4 — 실제 화면 및 AI 안전 정책 최종 검증 (IN_PROGRESS, 2026-12-12)

사용자 직접 실행 스크립트 후속 (2026-12-12, IN_PROGRESS): 사용자는 별도 격리 DB 요구를 철회하고 기존 `TDK_POS_TEST`에서 사용자 직접 실행에 한해 제한적 쓰기를 허용했다. Codex의 DB 쓰기는 금지된다. `scripts/ai-2a-db-race-preflight.mjs --preflight`는 실제 DB명 확인 및 읽기 전용 트랜잭션에서 설정·모델·가격 등의 해시와 건수만 출력하며 키 원문을 출력하지 않는다. 해시는 복구 백업이 아니다. runtime은 소스상 false만 확인하며 쓰기 권한은 미확인이고 잠금 중복 확인도 시점 조회만 한다. Codex는 사전 검사 포함 실제 DB 연결을 실행하지 않았다.

API 키 원상 복구와 외부 변경·강제 종료 시 안전한 revision/감사 처리, 실제 세 경합은 아직 구현·검증하지 못했다. 따라서 `--run`은 DB 연결 전 무조건 차단하고 네 세부 시나리오를 SKIPPED, 전체 미완료로 표시한다. 자동 복구 또는 사용자 확인 후 실행이 가능한 완성 스크립트로 간주하지 않는다. DB명 차단·해시 변경 감지·안전 조건·연결 전 실행 차단 모의 테스트 4건, 문법 검사, TypeScript, 변경 파일 ESLint 통과. 실제 DB 경합과 실제 인증/브라우저 검증은 미실행이며 AI-2A-2f는 IN_PROGRESS다. 사전 검사는 프로젝트 디렉터리에서 `node scripts/ai-2a-db-race-preflight.mjs --preflight`로 가능하지만 실제 쓰기 시험 명령은 아직 제공할 수 없다. 기존 설정 해시 변경의 실제 요청 주체는 미확정 상태를 유지한다.

후속 읽기 전용 조사 (2026-12-12): 이전 AI 흐름 시험의 선행조건에서 `ai_assistant_v1_%` 행이 0건이었고 직후 독립 읽기 결과 12건이다. 이 가운데 meta revision 1과 11개 필드는 adminHistoryEnabled·entranceEnabled·tableEnabled·orderEnabled·translationEnabled가 기본 false에서 true로, order/translation/total DailyWon은 기본 null에서 50000으로, MonthlyWon은 기본 null에서 100000으로 기록됐다. 기존 모델 선택 키는 저장되어 있지 않아 기본 null이다. 다른 일반 설정의 키별 과거 snapshot은 없으므로 일반 설정의 추가 변경 여부와 과거 행별 해시·원문은 확정할 수 없다. `system_settings`에는 생성 시각이 없고 필드의 DB 표시 수정 시각은 2026-12-12 15:19:50, meta는 06:19:49다. JDBC/Node 날짜 출력과 DB DATETIME·명시적 Date 저장 방식이 서로 달라 시간대 변환을 감안해야 하며 이 차이만으로 별도 변경을 추정하지 않는다.

같은 DB 표시 시각의 `AI_SETTINGS_UPDATE` 성공 감사 3633, 직원 1이 확인됐다. 현재 `saveAiSettings`는 변경된 필드만 저장하고 revision 증가 및 해당 감사를 같은 트랜잭션에서 기록한다. API PUT은 실제 인증된 actor ID를 전달한다. 결과는 이 저장 경로와 강하게 부합하지만 감사에 요청 ID·클라이언트·변경 전후 값이 없어 사람이 ADM에서 저장했는지, 다른 프로세스가 서비스를 호출했는지는 확정할 수 없다. 읽기 GET과 provider runtime 조회는 SELECT만 수행하고 기본값은 메모리에서 채운다. 조사 범위의 마이그레이션/초기화에서 해당 키의 자동 쓰기는 발견하지 못했다. 직전 합성 흐름은 격리 트랜잭션에 생성한 합성 직원 ID로 쓰고 전체 롤백하며, HTTP 브리지 역시 합성 직원 소유 설정만 정리한다. 확인된 직원 1 감사와 값을 해당 시험의 쓰기로 단정할 근거는 없다. 기존 설정은 변경·복원하지 않았다.

후속 조사 전후 읽기 전용 트랜잭션에서 설정 153건·해시 `4beec8aff1eaefcee5fd87e62a0b5aa767f17ce8341f6e0244bcc76b1492b1d6`, 모델 해시 `543bf9232f559302a55f6a85ae6f3f05a6b1bdd742ec6084a140b60d8b5a3caf`, 가격 해시 `ff9e83897bac33990fbdff528f3eefbc52601e302a80f848c22e3fc8469ca862`가 일치했다. 두 모델·가격 71/72와 승인 revision 0은 유지되고 API 키 설정·발견 snapshot·안전 상한 행은 없다. 런타임 가용성은 기존 false 코드 상태다. 실제 DB 전후 비교는 이번 조사 범위에 한정한다.

격리 환경 조사: 기존 테스트는 공유 `TDK_POS_TEST`를 강제하고, 프로젝트 Compose에는 별도 격리 DB 서비스가 없으며 현재 호스트의 docker 명령도 사용할 수 없다. 공유 DB와 분리된 MariaDB 및 독립 연결을 확인하지 못했으므로 합성 데이터 생성과 키 A/B 지연 응답·실제 상한 인하/provider·동시 관리자 상한 쓰기 시험을 시작하지 않았다. 해당 세 항목은 미검증이고 기존 mock 결과만 유지한다. 새로운 DB/컨테이너/권한은 임의 생성하지 않았다. 공유 DB에 대해서는 읽기 전용 트랜잭션만 사용했다.

현장 체크: TEST DB가 연결된 기존 HTTPS ADM임을 먼저 확인한 뒤 최고관리자가 직접 로그인 및 보안 재인증한다. 보안 → API 관리 아래 AI 기본 설정·AI 모델 관리의 PC 2열/스마트폰 1열, 기존 모델·가격, 등록 팝업과 검색·직접 입력 표시 및 runtime 비활성 안내를 저장 없이 확인한다. 저장·실제 키 회전·상한 경합은 격리 TEST 구성과 별도 검증이 필요하다. 실제 최고관리자 세션·Caddy HTTPS·브라우저 및 세 DB 경합은 미검증이므로 AI-2A-2f와 본 항목은 IN_PROGRESS이며 AI-2B 착수 판단도 보류한다.

정책 폐기: UI-1에서 초기 2개 모델 필수·자동 등록 및 seedReviewed action/서비스가 제거된 것을 소스와 HTTP 400 검사로 확인했다. 이전 seedReviewed 반복 HTTP 요구는 사용자 결정으로 폐기되었으며 실제 검증 성공으로 취급하지 않는다. AI-2A-2f 및 UI-1은 현장 검증이 남아 IN_PROGRESS다.

이번 자동·합성 검증: 메뉴·모델 가격·설정·키 암호화·provider 등 단위 20건과 모의 provider 5건 통과. 합성 관리자 HTTP 브리지의 비로그인·일반 직원·재인증 누락·동일 출처, 등록 OFF·수동 가격·모델 및 가격 충돌 통과. 별도 TEST DB 롤백 흐름에서 합성 모델·가격·상한·동적 선택·모의 provider·가격 snapshot과 용도별 차단을 확인했다. 합성 모델 독립 DB 행 잠금·승인 가격 A/B 및 커밋 후 전송 경계와 커밋 실패 시 모의 전송 금지, 가격 승인 충돌 시험도 통과했다. provider 경합 시험의 키·선택·runtime·상한은 모의이므로 실제 상한 경합 결과가 아니다. 각 시험이 생성한 합성 모델·가격·검토·직원·발견·snapshot·감사는 해당 시험의 독립 연결에서 0건이었다. TypeScript, 관련 AI 파일 ESLint, git diff --check 및 검사 대상 미추적 파일 공백·충돌 표식 검사 통과.

기존 모델 2건과 가격 71/72, 모델 해시 `543bf9232f559302a55f6a85ae6f3f05a6b1bdd742ec6084a140b60d8b5a3caf`, 가격 해시 `ff9e83897bac33990fbdff528f3eefbc52601e302a80f848c22e3fc8469ca862`는 작업 전후 동일하다. 전체 설정은 141건 해시 `b2bc8de0f548026b4042573f696fa13129083c6142a33ca9bca8082d37233bbd`에서 153건 해시 `4beec8aff1eaefcee5fd87e62a0b5aa767f17ce8341f6e0244bcc76b1492b1d6`로 달라졌다. 조사한 추가 AI 설정은 합성 시험 직원이 아닌 직원 ID 1로 기록돼 있으며 변경 경로·원인은 확정하지 못했다. 시험의 합성 설정은 롤백 또는 소유자 한정 정리되었고 새 설정은 임의 복원하거나 삭제하지 않았다. 추가 DB 쓰기 검증은 중단했다. API 키 설정·발견 snapshot·상한 행은 종료 시 0건이며 runtime의 주문·통역 가용성은 코드상 false다. 설정 해시 불변은 미확인이다.

실제 최고관리자 재인증·PC/스마트폰 브라우저·Caddy HTTPS는 인증 세션과 TEST 연결이 확인된 HTTPS 경로가 없어 미검증이다. 실제 API 키 A/B의 안전한 격리 및 B 확인 후 지연 A 응답 검증, 실제 DB 상한 인하/provider 경합 및 동시 관리자 상한 경합은 기존 공유 설정을 임시 변경하지 않는 격리 환경이 없어 미검증이다. 과거 A→B→A 합성 테스트와 모의 상한 테스트는 실제 DB 상한 경합을 대체하지 않는다. 사용자 현장 확인: TEST DB 연결이 확인된 기존 HTTPS ADM에서 최고관리자가 직접 로그인·보안 재인증하고 PC/휴대폰의 보안 메뉴 및 설정/모델 화면을 확인한다. 세션·비밀번호를 전달받지 않으며 운영 경로에서는 변경 요청을 하지 않는다. 잔여 DB 경합은 별도 격리된 TEST 구성에서 합성 키·모델·관리자와 모의 전송으로 검증해야 한다. 필수 검증과 예산 집행이 남아 AI-2A-2f COMPLETE 및 AI-2B 착수 가능으로 판단하지 않는다. 실제 OpenAI API, 운영 DB, 배포 및 서버 재시작은 사용하지 않았다.

### AI-2A-UI-1 — ADM AI 메뉴 및 화면 간소화 (IN_PROGRESS, 2026-12-12)

1. PASS — AI 메뉴를 기존 URL을 유지한 채 보안의 API 관리 아래로 이동하고 권한 필터·페이지 제목과 메뉴 활성 판정을 확인했다.
2. IN_PROGRESS — 기본 설정 조회 및 수정 창에 반응형 카드와 일간·월간 비용 표를 적용하고 모든 기존 필드를 유지했다. 모델 등록 창에서 현재 세대 발견 목록 검색·등록 구분·직접 입력 및 관리자 목록 조회를 제공한다. 초기 모델 seed action·서비스·고정 카탈로그와 전용 테스트를 삭제했고 기존 등록 모델은 변경하지 않았다. 검색 목록과 텍스트 지원·가격·호출 승인은 독립이다. 실제 브라우저의 배치와 가로 넘침 검증은 아직 하지 못했다.
3. IN_PROGRESS — 메뉴·가격·설정 단위 12건 및 provider 모의 5건 통과. TEST DB 합성 관리자 HTTP 브리지에서 등록·중복·OFF·권한·수동 가격·revision 충돌·폐기 action 400 및 다른 계열 합성 모델 발견 목록을 확인하고 모델·가격·직원·발견·snapshot·감사 잔존 0건을 확인했다. 별도 롤백 시험에서 합성 등록부터 수동 승인·상한·기능별 승인·동적 선택·모의 provider·스냅샷을 확인했고 합성 모델·가격·검토·직원·감사·발견·snapshot은 독립 조회 0건이었다. 두 DB 시험의 동시 실행 시 한 시험이 다른 시험의 임시 설정을 감지해 선행조건에서 중단됐고, 순차 실행으로 재검증했다. TypeScript·변경 파일 ESLint·git diff --check·미추적 파일 별도 공백/충돌 표식 검사 통과.

정책 변경에 따라 AI-2A-2b, 2b-1, 2f-1에 남은 실제 `seedReviewed` 반복 HTTP 검증 요구사항은 폐기한다. 미검증을 통과로 처리하지 않는다. TEST DB의 기존 모델 2건 및 가격 71/72와 모델·가격 해시는 작업 전후 동일했다. 전체 설정 해시는 시작 `c4b66604007395887ea1f27455af67886f5581083b0f75235903a9b61ac3d415`, 종료 `b2bc8de0f548026b4042573f696fa13129083c6142a33ca9bca8082d37233bbd`로 달라 원인은 미확정이다. 시험은 자기 소유 AI 설정만 삭제하고 정상 설정을 복원·변경하지 않았다. 공유 환경에서 설정 해시 불변을 주장할 수 없으며 추가 확인이 필요하다. 고객 runtime false 구현은 유지했다.

실제 최고관리자 세션, PC·스마트폰 브라우저 및 Caddy HTTPS, 실제 키 세대 변경 잔여 사례와 B 확인 후 지연 A 응답, 실제 DB 가격 상한 인하와 provider 경합 및 동시 상한 변경은 여전히 미검증이다. 자동 가격 조회 재개발·운영 DB·실제 키·유료 호출·고객 서비스 활성화·DB 스키마 변경·배포·서버 재시작·커밋/푸시는 하지 않았다. AI-2A-2f는 IN_PROGRESS이며 2f-4와 AI-2B는 시작하지 않았다.

### AI-2A-2f-2 — DB 동시성 및 가격 snapshot (IN_PROGRESS, 2026-12-12)

AI-2A-2f-3 추가 검증: TEST DB의 합성 모델과 독립 연결에서 provider 승인 트랜잭션이 실제 커밋된 직후 테스트 래퍼로 반환을 잠시 보류했다. 이때 별도 연결에서 모델 OFF를 커밋하고 새로운 호출이 차단됨을 확인한 뒤 보류를 풀자 이미 승인된 호출만 모의 전송됐다. 실제 OpenAI 전송은 없다. 키·설정·runtime·상한은 시험용 모의이며, 실제 DB 공유 가격 상한 경합 두 건은 여전히 미검증이므로 이 단계는 IN_PROGRESS다.

1. PASS — TEST DB 기준 해시 및 provider 잠금 순서를 확인했다. `seedReviewed`의 실제 인증 HTTP 반복은 이전 기록대로 미검증이다.
2. PASS (모의 및 TEST 연결 오류) — 기존 provider가 트랜잭션 콜백 안에서 전송을 시작하므로 커밋 실패에도 모의 전송 1회가 발생하는 결함을 먼저 재현했다. provider는 정책/가격 검사를 트랜잭션에서 끝내고 성공적으로 커밋된 뒤 전송하도록 수정했다. 커밋이 호출 승인 시점이며 그 뒤 정책 변경은 이후 승인에 적용된다. 따라서 이미 승인된 요청은 커밋과 전송 시작 사이 정책이 바뀌어도 전송될 수 있다는 경계가 있다. 모의 테스트에서 조회/커밋 실패 시 전송 0회와 snapshot null, 커밋 후 변경이 다음 승인에 적용됨을 확인했다.
3. IN_PROGRESS — 실제 TEST DB의 독립 잠금 연결, 관찰 연결 및 앱 풀에서 고유 합성 모델을 사용했다. 독립 연결의 직접 SQL로 행을 잠그고 전체 OFF, 주문 OFF, 통역 OFF를 먼저 커밋하면 provider가 대기 후 모의 전송 없이 차단되며 반대 용도는 독립 동작했다. 이는 관리자 수정 서비스의 호출 경로가 아닌 잠금·provider 검사다. 첫 모의 응답을 지연하는 동안 독립 연결에서 정상 수동 가격 승인 B가 커밋됐고, 첫 호출은 A, 다음 호출은 B의 입력/캐시/출력/조건 snapshot을 유지했다. 첫 호출의 전송 시작 후 전체 OFF를 커밋하면 이후 호출은 차단되고 첫 호출은 완료됐다. 가격 조회 오류는 실제 TEST DB의 없는 테이블 오류를 시험 전용 경로에서 주입했고, 커밋 실패는 해당 시험 트랜잭션 자신의 연결 ID만 종료해 유도했으며 두 경우 전송 0회였다. 이 provider 시험에서 모델·가격·수동 승인·감사/검토 정책은 실제 DB이지만 키 접근·선택 설정·runtime·가격 상한은 전역 정상 설정을 건드리지 않는 시험 전용 모의다.

별도 독립 연결에서 모델 행을 선점한 상태로 가격 승인과 모델 OFF를 경합시켜 OFF 커밋 후 오래된 가격 승인 충돌을 확인했다. 같은 가격 revision에 대한 두 합성 관리자 승인, 같은 모델 revision에 대한 두 합성 관리자 수정은 각각 하나 성공·하나 충돌했고 가격 이력/감사 및 선택 플래그가 일관됐다. 기존 합성 가격 승인 테스트에서 감사 FK 오류 시 롤백을 재확인했다. 가격 상한 초과 재검사는 모의 상한으로만 수행했다. 실제 공유 DB 가격 상한 인하와 provider 경합, 두 관리자의 실제 상한 변경 경합은 기존 공유 상한/설정을 건드리지 않는 조건에서 수행하지 못했다. 커밋과 전송 사이 정책 변경에 대한 실제 독립 DB 경합도 미검증이며 모의 단위 테스트만 수행했다. 독립 관리자 HTTP 경합은 이번 범위가 아니다.
4. PASS (실행한 범위) — 모의 provider 테스트 5건, 독립 DB 행 잠금/관리자 revision 및 DB 연동 provider 테스트, 기존 수동 가격 롤백 테스트 통과. TypeScript, 변경 파일 ESLint, 미추적 파일 별도 공백/충돌 표식 검사, git diff --check 통과. 모든 테스트의 합성 모델·가격·검토·직원·감사 행은 독립 연결에서 0건을 확인했다. 초기 모델 2개·가격 71/72 및 모델·가격·설정 해시가 사전과 동일하고 안전 상한은 미설정, 고객 호출 적합성은 false다. 실제 키/유료 호출, 운영 DB, 공유 설정 변경, 스키마 변경, 서버 재시작, 배포 및 커밋/푸시는 하지 않았다. AI-2A-2f-2는 위 상한 경합 및 커밋/전송 사이 실제 경합이 남아 IN_PROGRESS이며 AI-2A-2f도 IN_PROGRESS다.

### AI-2A-2f-3 — API 키 세대 및 관리자 인증 HTTP (IN_PROGRESS, 2026-12-12)

기존 TEST DB 합성 OWNER HTTP 브리지 검사를 재실행하고 동시 모델 수정 200/409, 모델 수정 후 오래된 가격 승인 409, 이전 가격 버전 승인 409를 추가했다. 기존 검사에서 동시 수동 가격 승인 200/409, 비로그인·일반 직원 거부, 재인증 누락, 타 출처 차단을 다시 확인했다. 최종 모델 revision과 가격 버전·가격 2건을 확인하고 생성 모델·가격·직원·발견·snapshot·감사 잔존은 독립 연결에서 각각 0건이었다. 브리지의 검증 HTTPS 헤더는 모의이고 실제 사용자 세션이나 실제 Caddy HTTPS가 아니다. 보안 재인증 만료, API 키·안전 상한·AI 기본 설정의 전체 HTTP 권한 조합 및 안전 상한 HTTP 409는 이번에 새로 실행하지 않았다.

기존 2026-12-10 기록의 합성 키 A→B→A와 지연 응답 거부, OFF·삭제 및 민감 정보 보호 결과는 과거 TEST DB/HTTP 브리지 검증으로만 재사용한다. 해당 기존 스크립트는 공유 AI 설정을 활성화하는 구간을 포함해 이번에 실행하지 않았다. B 접근 확인 이후 지연된 A 응답이 B 결과를 덮지 않는 실제 DB 별도 시나리오와 현재 코드에 대한 전체 A→B→A 재검증은 미완료다. 정상 공유 설정을 임시 변경 후 복원하는 방식은 사용하지 않았다. 격리된 설정 저장소가 필요하다.

provider의 커밋/전송 경계 실제 DB 검증은 위 2f-2 추가 기록과 같으며, 이 경계가 미검증이라는 아래 과거 기록을 대체한다. 실제 DB 가격 상한 인하와 provider 경합 및 관리자 간 상한 경합은 공유 설정 보호 조건을 충족하는 별도 격리 환경이 없어 미검증이다. 합성 모델 시험에서 제품 코드 변경이나 신규 결함은 없었다. 모의 provider 5건, 키 암호화·관리·provider 8건, TypeScript 및 변경 테스트 ESLint 통과. 전체 추적 파일 git diff --check와 미추적 테스트의 공백·충돌 표식 별도 검사 통과. 작업 전후 모델·가격·전체 설정 해시는 각각 `543bf9232f559302a55f6a85ae6f3f05a6b1bdd742ec6084a140b60d8b5a3caf`, `ff9e83897bac33990fbdff528f3eefbc52601e302a80f848c22e3fc8469ca862`, `c4b66604007395887ea1f27455af67886f5581083b0f75235903a9b61ac3d415`로 동일하며 초기 모델 2건·가격 71/72와 호출 불가 상태를 확인했다. runtime의 두 가용성은 소스상 false로 유지된다. 실제 관리자 세션, seedReviewed 반복 HTTP, 브라우저/Caddy HTTPS는 미검증이다. AI-2A-2f 및 2f-3은 IN_PROGRESS를 유지하며 2f-4는 시작하지 않았다.

### AI-2A-2f-1 — 초기 모델 반복 등록 및 모델 관리 순차 통합 (IN_PROGRESS, 2026-12-12)

재검증 (2026-12-12, IN_PROGRESS): 기존 자동 가격 검증 폐기 정책을 유지했다. TEST DB 작업 전후 초기 모델 2개·승인 가격 71/72, 모델·가격·전체 설정 해시는 아래 기존 값과 일치했고 안전 상한 행 없음, 두 모델 호출 적합성 false를 확인했다. 기존 흐름 테스트에 누락돼 있던 승인 가격 유효기간 경과 사례를 추가해 실제 TEST DB 트랜잭션과 모의 provider에서 전송 횟수 증가 없이 차단됨을 확인했다. 제품 코드는 수정하지 않았다.

합성 순차 흐름 PASS: 신규 모델 기본 OFF, 합성 접근 snapshot, 관리자 수동 승인, 상한 설정/초과, 전체·주문·통역 승인 및 동적 선택, 공통 provider 모의 전송과 가격 snapshot, 미승인·유효기간 경과·접근 미확인·지원 종료·용도별/전체 OFF 차단과 선택 ID 유지를 확인했다. 실제 모델 목록 응답은 별도 합성 키 모의 provider 단위 테스트로 검증했으며 동일 합성 DB 흐름에서는 discovery 행을 직접 생성했다. 두 검증을 실제 외부 API 호출로 해석하지 않는다. 관리자 HTTP bridge 테스트는 합성 관리자 세션이며 실제 사용자 재인증이 아니다. 수동 가격 승인 TEST DB 회귀와 모의 provider 검증, 단위 테스트 9건, provider 모의 테스트 6건, TypeScript, 변경 테스트 ESLint, git diff --check 및 미추적 파일 공백/충돌 표식 검사 통과. 합성 모델·가격·검토·직원·감사·발견·snapshot은 독립 연결에서 각각 0건이다.

미검증: 커밋된 초기 모델에 대한 실제 최고관리자 재인증 세션의 `seedReviewed` 반복 HTTP 실행. 기존 화면은 두 기본 모델이 모두 있으면 해당 버튼을 비활성화한다. 실제 인증 세션을 확보하지 못한 경우 이 항목과 AI-2A-2b/2b-1 미완료 기록을 유지한다. 실제 브라우저/Caddy HTTPS 및 독립 DB 동시성은 이번 순차 검증 범위가 아니며 AI-2A-2f는 IN_PROGRESS를 유지한다. 운영 DB, 실제 API 키/유료 호출, 고객 runtime 활성화, 서버 재시작, 스키마 변경, 배포 및 커밋/푸시는 수행하지 않았다.

기준 독립 조회: `TDK_POS_TEST`, 기존 두 모델 및 승인 버전 71/72, 모델 해시 `543bf9232f559302a55f6a85ae6f3f05a6b1bdd742ec6084a140b60d8b5a3caf`, 가격 해시 `ff9e83897bac33990fbdff528f3eefbc52601e302a80f848c22e3fc8469ca862`, 전체 시스템 설정 해시 `c4b66604007395887ea1f27455af67886f5581083b0f75235903a9b61ac3d415`, 안전 상한 행 없음. 실제 관리자 재인증을 통한 커밋된 초기 모델의 seedReviewed 재실행은 아직 결과를 기다리며 기존 AI-2A-2b/2b-1 미완료 상태를 유지한다.

`tests/ai-model-flow.integration.mjs`와 전용 로더를 추가했다. 공용 AI/키/상한 설정과 상한 행이 없는지 사전 확인하고, 실제 서비스의 등록·중복 거부·승인·동적 선택·정책 함수 및 provider를 TEST DB의 한 롤백 전용 트랜잭션에 연결한다. 합성 직원·모델·가격·접근 snapshot·설정·상한·감사는 트랜잭션 내부에서만 생성한다. provider의 키와 runtime 준비 상태 및 외부 전송은 테스트 로더/함수로만 모의하며 실제 runtime은 따로 false로 확인한다. 진짜 키와 외부 API는 사용하지 않는다.

실제 TEST DB 서비스/모의 전송 순차 흐름 PASS: 신규 합성 모델 및 실제 등록 ID 중복 거부, 기본 OFF/접근 미확인, 캐시 0 승인 가격, 접근 확인 전 승인 거부, 합성 키 세대 발견 후 양 기능 승인, 상한 미설정/초과 차단, 상한 충족 후 주문·통역 적합, 동적 선택과 미등록 모델 선택 거부, 양 기능 동일 모델 저장, provider 모의 전송 및 가격 스냅샷, 변경 DRAFT 차단, 승인 뒤 새 가격·상한 재검사 및 전후 스냅샷, 키 세대 불일치, 가격 포인터 미확인, 접근 미확인, 지원 종료, 기능별 OFF와 전체 OFF 차단, 선택 ID 유지 및 자동 전환 없음. 롤백 후 독립 연결에서 모델·가격·직원·감사·발견·snapshot 각각 0건. 테스트 전용 runtime 모의를 제품 runtime 활성화로 간주하지 않는다. 합성 정보는 저장 단계에서 서비스 함수를 직접 호출했으며 실제 관리자 인증 HTTP 테스트가 아니다.

provider 모의 회귀 2/2, TypeScript, 신규 테스트 파일 ESLint 통과. 이전 AI-2A-2f 합성 감사 행은 정확한 개별 모델 ID가 실행 기록에 남아 있지 않아 별도 잔존 조회를 하지 않았다. 가격 미확인과 실제 0은 서비스 정책/DB 사용으로 확인했고, 기존 안전 상한·설정은 롤백 외 변경하지 않았다. 실제 인증 반복 초기화, 이전 미식별 감사 행, 실제 관리자 HTTP 및 후속 동시성·키 세대·브라우저 검증은 미검증이다. AI-2A-2f와 본 단계는 IN_PROGRESS다.

### LANG-3B-1 — ADM 외국어 번역용 한국어 원문 (IN_PROGRESS, 2026-12-13)

1. 기존 ADM 메뉴 등록·수정 팝업에는 한국어 상세 설명이 없고 별도 ‘메뉴설명’ 화면에서 관리한다. 팝업에 선택 원문 입력을 추가하고, 별도 설명 화면의 기존 QR 상세설명 바로 아래에도 동일 입력을 추가했다. 기존 고객 설명 및 공개 QR API는 유지한다.
2. 기존 관리자 메뉴 POST/PATCH와 메뉴설명 PUT의 트랜잭션에서 LANG-3A 원문 저장을 재사용한다. 수정 시 revision을 검증해 충돌은 409와 함께 롤백하며 입력을 유지한다. 필드 생략은 보존, 빈값은 명시 삭제 및 기존 고객 설명 fallback이다. 기존 번역 결과는 변경하지 않는다. 관리자 메뉴 GET의 선택적 localization 조회는 기존 인증과 권한을 따르며 이전 요청은 호환된다. 마이그레이션이 없는 DB에서는 원문 편집을 비활성화하고 기존 설명 편집은 유지한다.
3. TDK_POS_TEST 실제 DB 서비스 통합 검증 PASS: 합성 데이터로 저장·fallback·번역 보존·revision 경합과 메뉴 변경 및 원문 변경의 트랜잭션 롤백을 확인했다. 독립 연결에서 합성 메뉴·직원·원문·번역·감사 등 잔존 0건, 전후 보호 데이터 해시 동일(메뉴 41건, 기존 영어 번역 35건). 실제 인증을 가진 관리자 HTTP/API 및 ADM PC·모바일 브라우저는 TEST 세션과 확인된 서버가 없어 미검증이다. 모의 인증 경계 테스트는 실제 인증 검증을 대체하지 않는다.
4. 기존 원문·설명·스키마 회귀 13건과 관리자 설명 API 모의 테스트 4건 통과. TypeScript와 변경 파일 ESLint, git diff --check 통과. 스키마와 마이그레이션 변경 및 외부 AI 요청 없음. 운영 코드 배포 전 기존 운영 마이그레이션이 필요하며 이번에는 운영 DB에 접근하지 않았다. LANG-3A PASS 및 기존 LANG-1/2·공휴일·AI 미검증 상태 유지, LANG-3B-2는 미착수이며 실제 관리자 API·브라우저 확인 후 착수를 판단한다.
### LANG-3B-2 — QR 메뉴 번역 연결 (IN_PROGRESS, 2026-12-13)

1. 서버에서 메뉴·분류·옵션·원산지 번역을 일괄 조회해 현재 원문 해시가 일치하는 표시 문구만 공개한다. 언어별 문자열은 주문 기준 데이터와 분리하고, 미번역·오래된 데이터는 한국어로 fallback한다. 구조화 원산지는 재료와 원산지 전체가 검증된 경우에만 표시한다. 기존 영어 번역과 외국어 원산지는 원문 일치를 증명할 기록이 없어 표시하지 않고 보존한다. 중국어 간체·번체는 독립적이다.
2. QR 목록·상세·장바구니와 확인 가능한 주문내역 이름을 연결했다. 과거 주문명은 현재 메뉴 ID와 원문이 일치할 때만 번역한다. ID를 확인할 수 없는 주문 옵션과 집계 옵션은 당시 문자열을 유지한다. 공개 API에 관리용 원문·해시·revision은 포함하지 않는다. 기존 POS 메뉴 구조와 계산은 변경하지 않았다.
3. LANG-3B-1 팝업의 물음표는 작성 과정에서 문자열 자체가 손실된 것으로 확인하여 UTF-8 한글로 복구했다. 두 입력창은 유지했다. 실제 TEST DB 합성 번역·4개 언어·구조화 원산지·stale fallback 검증 PASS, 합성 데이터 잔존 0건. 메뉴 41건, 기존 번역 35건 및 AI 모델·가격·시스템 설정 포함 보호 데이터 전후 해시 동일. 관련 자동 테스트 30건, TypeScript와 ESLint 통과.
4. 실제 TEST 서버·관리자 세션과 QR 인증을 확인하지 못해 ADM·QR PC/모바일 브라우저, 실제 HTTP 및 화면 배치는 미검증이다. 성능 비교도 미실시했다. 운영 DB는 접근하지 않았고 운영 배포 전 기존 마이그레이션이 필요하다. 실제 OpenAI·번역 API는 호출하지 않았다. LANG-1/2 및 LANG-3B-1 미검증은 유지하며 LANG-4는 시작하지 않는다.
5. TODO — LANG-7은 모든 다국어·자동 번역 개발 이후 ADM 중복 입력 위치 통합, 번역 결과 확인·직접 수정, 메뉴·분류·옵션·원산지 관리, AI 생성·일괄 번역, 갱신 상태 및 수동 번역 보호, PC·모바일 사용성 정리를 수행한다. 세부 화면은 그때 확정한다.

### LANG-4 — AI 안내 정보 다국어 원문 및 번역 저장 (IN_PROGRESS, 2026-12-13)

1. 기존 `ai_knowledge_entries`와 별도로 필드별 `ai_knowledge_localization_sources`, 언어·필드별 `ai_knowledge_localization_entries`를 설계했다. STORE·FOOD·GUIDE는 content, FAQ는 title/content 선택 입력을 기존 화면과 API에 연결한다. 음식 상세 문자열은 내부 필드별 서비스가 다루며 알레르기 상태 등 제어값은 번역하지 않는다. 메뉴 번역의 SHA-256·정규화·상태 및 언어 코드를 재사용한다.
2. 원문 생략은 보존, 빈 입력은 기존 한국어 fallback이다. 원문과 기존 정보·감사 기록은 같은 트랜잭션에서 저장하고 부모 및 필드 revision을 검사한다. 번역 저장은 원문 해시와 번역 revision을 검사하고 수동 수정 번역의 자동 덮어쓰기를 막는다. 삭제는 revision을 유지하는 빈 tombstone과 감사 기록으로 처리한다. OFF 지식은 향후 고객용 내부 조회에서 제외하고 한국어는 기존 한국어를 사용한다. 고객 AI runtime과 외부 API는 연결하지 않았다.
3. TEST/운영 SQL을 별도 작성했다. TEST 계정의 CREATE 권한이 없어 사용자가 TEST SQL을 직접 적용했다. 이후 `TDK_POS_TEST` 연결 및 두 테이블의 컬럼·타입·NULL·기본값·기본키·CHECK 이름·엔진·collation·주요 외래키를 확인하고 합성 STORE·FOOD·GUIDE·FAQ의 네 언어 저장, 수동 보호, 원문 삭제·fallback, 오래된 번역 차단, revision 충돌과 독립 연결 동시 저장을 검증했다. 운영 SQL은 실행하지 않았다.
4. 기존 및 신규 TEST DB 서비스 검증에서 충돌 시 부분 저장 롤백과 합성 데이터·감사 잔존 0건, 메뉴·안내·번역·AI 모델·가격·시스템 설정 등 보호 데이터 전후 해시 일치를 확인했다. 모의 테스트로 FAQ 독립성·감사 실패 롤백도 확인했다. 관련 자동 테스트 23건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 실제 관리자 인증·ADM 브라우저와 CHECK 표현식의 완전한 대조는 미검증이다. 기존 LANG-1/2/3 및 AI 미검증 상태를 유지한다.
5. LANG-5에서는 확인된 사실만 번역하고 재료·원산지·알레르기·영업시간 등 운영 정보를 임의로 생성하지 않는다. LANG-5A는 TEST DB 검증 및 권한·화면 미검증을 해결한 뒤 판단한다.

### LANG-4 — TEST DB 적용 후 저장 기반 검증 (저장 기반 PASS / 전체 IN_PROGRESS, 2026-12-13)

1. 관리자의 TEST SQL 적용 후 실제 연결 `TDK_POS_TEST`, MariaDB 10.11.18 및 두 신규 테이블을 확인했다. 컬럼·타입·NULL·기본값·기본키·CHECK 이름·문자셋·collation·외래키 삭제 정책을 Drizzle 및 TEST SQL과 대조했다. TEST/운영 SQL은 대상 DB명 외 동일하며 기존 데이터 삭제문이 없다. 운영 적용은 백업·선행 `ai_knowledge_entries` 및 관리자 권한 확인 후 별도 수행해야 하며 운영 DB는 확인·실행하지 않았다.
2. 합성 STORE·FOOD·GUIDE·FAQ와 영어·일본어·중국어 간체·번체의 저장·재조회, FAQ 질문과 답변, 음식 상세 및 알레르기 상태 보존, 별도 원문 fallback, 미번역·원문 없음·현재·stale·수동 보호, 잘못된 언어 차단, ON/OFF와 신규 등록·원문 revision 실패의 롤백을 실제 DB에서 확인했다. 이전 원문 해시의 늦은 번역은 거부되고 기존 번역을 유지한다. 합성 데이터 정리 시 FK cascade를 확인했으며 제품의 별도 삭제 API는 새로 만들지 않았다.
3. 실제 독립 연결의 부모 행 잠금에 원문 변경 두 건, 번역 저장 두 건, 원문 변경과 이전 원문 기준 번역 저장을 각각 대기시킨 뒤 해제했다. 동일 revision의 두 원문 및 두 번역은 각각 한 건만 성공했고 원문·번역 경합 후 이전 번역이 CURRENT로 표시되지 않았다. 감사 저장 실패 롤백은 모의 테스트로만 확인했다.
4. 검증 중 FAQ 답변이 질문 변경의 영향을 받는데도 기존 해시가 답변만 반영하는 결함을 발견해 유효 질문과 답변을 함께 해시하도록 수정했다. 질문 변경 시 답변 번역은 보존되지만 stale이 되고 오래된 해시로 저장할 수 없다. 기존 방식으로 저장된 FAQ 답변 번역은 재검토가 필요하다. 이번 TEST DB에 기존 다국어 안내 번역은 0건이었다.
5. 전후 보호 데이터(직원·감사·메뉴·AI 설정 포함) 해시 동일, 독립 연결 합성 안내·메뉴·직원·번역·감사 잔존 0건, 종료 시 기존 메뉴 41건·기존 영어 번역 35건. 관련 자동 테스트 24건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 관리자 HTTP 인증 및 ADM PC·모바일 브라우저와 CHECK 표현식 완전 대조는 미검증이므로 LANG-4 전체는 IN_PROGRESS다.
6. LANG-5A 구현은 별도 지시에서 판단한다. 실제 유료 GPT 호출 전 AI-2A의 키 세대 및 상한 DB 경합, 관리자 보안 재인증, 실제 runtime·예산 enforcement 등 남은 안전 검증을 완료해야 한다. 이번 작업에서 외부 API 호출·운영 DB 접근·runtime 변경은 없다.

### LANG-5A-1 — 관리자용 GPT 호출 안전성 및 비용 제한 (IN_PROGRESS, 2026-12-14)

1. 기존 provider는 ORDER·TRANSLATION만 구분하며 후자는 고객 통역 설정을 공유한다. 관리자용 생성·번역을 독립적으로 허용하는 목적·권한·모델·예산 경계는 없다. 서버에서 목적을 고정하고 일반 안내 편집 권한과 유료 실행 권한을 분리하는 별도 안전 설계가 필요하다. 최고관리자 보안 설정은 기존 `requireOwnerSecurityAccess`와 5분 재인증을 유지한다. 이번에 허용되지 않은 런타임 목적이 통역 정책으로 분기되던 부분만 차단했다.
2. 키는 AES-256-GCM으로 저장되고 세대 검사는 정책 트랜잭션에서 수행한다. 승인 가격·조건·수동 승인·안전 상한은 잠금과 revision 및 정확한 십진 단가 비교를 사용한다. 모델 ID와 표시명은 별도다. 승인 시점 이후 정책 변경은 다음 호출에 적용된다. 실제 API 키 A/B 회전 및 공유 가격 상한·관리자 간 경합은 복구 조건이 충족되지 않아 미검증이며 기존 실행 차단을 해제하지 않았다. 합성 모의 provider와 정책·암호화·원문 보호 및 관리자 HTTP 경계 모의 테스트 34건 통과, TypeScript 및 변경 파일 ESLint 통과.
3. 입력·캐시·출력 단가 snapshot과 nullable 사용량은 반환하지만 호출 비용·환율·집행 원장, 예상/최대 비용 계산, 비용 예약, 동시 예산 제한, 요청 중복 식별 및 불명확한 전송의 정산·복구는 구현되지 않았다. 모의 응답의 사용량이 누락돼도 성공과 null usage를 반환하므로 0원으로 간주할 수 없다. 전송 후 타임아웃·응답 유실 비용은 불명확하며 자동 재호출 근거가 아니다. 실제 유료 호출은 금지 상태를 유지한다.
4. TEST DB에 저장된 `orderEnabled`와 `translationEnabled`는 모두 true다. 별도로 고객 ORDER·TRANSLATION 가용성과 budgetEnforcementReady는 소스상 false이며 실제 실행 중 서버 상태 및 실제 budget enforcement 검증은 미확인이다. 관리자 HTTP 실제 세션·HTTPS·재인증은 미검증이며 모의 접근 제어 결과와 구분한다. 관리자용 번역의 향후 권한은 기존 안내 수정과 분리된 명시적 권한을 권장하며 실제 비용·재인증 정책은 별도 확정이 필요하다.
5. `TDK_POS_TEST` MariaDB 10.11.18의 읽기 전용 검증 전후 모델 2건·가격 71/72와 설정·직원·감사·지식·메뉴·번역 등 보호 데이터 해시가 일치했다. 합성 DB 쓰기를 하지 않아 정리 대상은 없으며 실제 키·설정은 열람 결과로 출력하거나 변경하지 않았다. 운영 DB·외부 API 호출·스키마 변경 없음. 실제 DB 키·상한 경합, 동시 예산 예약, 요청 중복, 비용 확정 및 불명확 결과 복구는 BLOCKED/미구현으로 유지한다.
6. LANG-5A-2 한국어 설명 초안, 5A-3 네 언어 번역 저장, 5A-4 관리자 확인·수정은 이후 별도 지시로 안전 기반을 먼저 보완하며 코드 개발 여부를 판단한다. 5A-5 실제 소량 호출은 예산·중복·권한·가격·실제 안전 검증 및 별도 사용자 승인 전 금지한다. LANG-5B 일괄 작업, LANG-6/7과 후속 계획은 유지한다.

### LANG-5A-1A — 관리자·고객 AI 경계 (IN_PROGRESS, 2026-12-14)

1. 기존 고객 `ORDER`·`TRANSLATION`을 유지하고 `ADMIN_DESCRIPTION_GENERATION`·`ADMIN_TRANSLATION`을 명시적으로 분류했다. 전체 예산과 관리자/고객 영역은 분류 기반만 제공하며 아직 집행하지 않는다. 관리자 서버 전용 두 진입점은 서버에서 목적을 고정하고 인증 없는 접근 및 모든 직원의 유료 실행을 기본 거부한다. 임의 목적이나 사용자 제공 역할·설정으로 권한을 얻을 수 없으며 해당 경계에는 provider 전송 경로가 없다. 기존 provider는 관리자 목적 및 미등록 목적을 계속 차단한다.
2. 기존 `system_settings`를 읽는 별도 관리자 활성화·설명 모델·번역 모델 키를 정의했다. 없는 경우 OFF·모델 null이고 고객 모델 fallback이 없으며 두 모델을 동일하게 선택할 수도 있다. 비용·권한 정책 미완성이므로 관리자 설정 변경 API와 실제 승인·실행을 만들지 않았다. 모델 설정 값은 형식 검증만 하며 향후 실제 승인 시 기존 키 세대·모델·가격·상한 공통 정책을 트랜잭션으로 적용해야 한다. 일반 ADM 편집과 최고관리자 재인증은 변경하지 않았다.
3. `TDK_POS_TEST` MariaDB 10.11.18에서 관리자 설정 키 0건과 실제 읽기 서비스의 기본 OFF·모델 null을 확인했다. 기존 주문·통역 설정은 각각 true, 모델 2개와 가격 71/72 유지, 시스템 설정·직원·모델·가격·감사·메뉴·번역 등 보호 해시 전후 동일이다. DB는 읽기 전용이고 합성 DB 데이터는 만들지 않았다. 고객 가용성 및 budgetEnforcementReady는 소스상 false이며 실행 서버의 실제 상태는 미확인이다.
4. 기존 34건 포함 관련 자동 테스트 38건, TypeScript, 변경 파일 ESLint 통과. 관리자 설명·번역 각각 고정 목적과 기본 거부, 위조 인자 무시, 고객/관리자 예산 영역 분류, 기존 provider의 관리자 목적·미등록 목적 차단 및 고객 runtime 가용성을 가정해도 budgetEnforcementReady false 시 전송 차단을 모의 테스트로 검증했다. 실제 관리자 HTTP·재인증·실행 서버 및 공유 DB의 키·상한 경합은 미검증이다. 유료 provider, 실제 OpenAI·번역 API, 스키마 변경·설정 변경은 없었다. LANG-5A-1과 1A는 IN_PROGRESS이며 비용 예약·중복 방지·정산 전 유료 전송은 금지다.
5. 사용자 확정 방향: LANG-5A-2부터 ADM 상위 ‘외국어 관리’에서 메뉴·AI 안내의 원문, 설명 생성, 번역 및 상태를 통합 관리한다. 기존 입력창과 DB 구조는 LANG-7까지 유지하고 실제 화면은 이번 단계에서 개발하지 않는다.
6. 후속 순서: 5A-1B 전체·관리자·고객 예산과 원자적 비용 예약, 5A-1C 중복 호출 방지·사용량 정산·불명확 결과 복구, 5A-1D 실제 DB 경합·인증 및 공통 안전 통합 검증, 5A-2 통합 메뉴·설명 생성, 5A-3 번역, 5A-4 직접 수정, 5A-5 별도 승인 소량 호출, 5B 일괄 번역, 6 통합 검증, 7 중복 UI 정리, WEBTOON·다국어 AI·SIGNAGE 순. 1B는 별도 지시로 설계 착수할 수 있으며 비용·안전 완료 전 유료 전송은 금지다.

### LANG-5A-1B — 비용 예약과 동시 예산 제한 (IN_PROGRESS, 2026-12-14)

1. 기존 단가는 USD/100만 토큰·최대 소수 9자리이며 기존 원화 예산 설정에 안전한 환율·정산 기능이 없다. 신규 예약의 독립 단위는 USD 나노달러(10억분의 1달러)이며 정수 연산으로 입력·출력 상한의 합을 올림한다. 캐시 할인은 가정하지 않고 272K 경계 미만과 확인된 단문맥 과금 조건만 다룬다. Asia/Seoul 월별 기간을 사용하고 이전 예약을 자동 만료하지 않는다. 기존 원화 값과 자동 환산하거나 운영 예산을 만들지 않는다.
2. `ai_budget_periods`와 `ai_cost_reservations`에 전체·관리자·고객 기간 한도, 확정·예약 잔액, 요청 ID·가격 버전·단가·토큰 상한·상태를 분리한다. 기존 고객 목적은 키 세대·모델·승인 가격·단가 상한을 기존 정책으로 확인하고 전체→영역→예약 순서로 잠근다. 예산 미설정·0·한도 초과·집계 불일치 및 부적합 단위는 거부한다. 동일 ID 재처리는 조건을 비교하며 NOT_SENT만 해제한다. 전송 불명확 예약을 자동 해제하지 않는다. 관리자 예약은 유료 실행 권한과 공통 정책이 아직 없으므로 현재 기본 거부다.
3. TEST/운영 SQL은 DB명 외 동일하며 기존 설정을 변경하거나 예산을 자동 등록하지 않는다. TEST DB 계정의 CREATE 거부 후 사용자가 SQL을 직접 적용했다. `TDK_POS_TEST` MariaDB 10.11.18에서 실제 컬럼·타입·NULL·기본키·인덱스·CHECK 이름·외래키·문자셋 대조와 합성 예산을 이용한 관리자 간·고객 간·관리자/고객 전체 예산 독립 연결 경합, 동일 요청 동시 예약, 조건 충돌, 불명확 상태 해제 거부, 동시 중복 해제 및 해제·신규 예약 경합 후 집계 일치를 검증했다. 관리자 권한·키·가격 승인 컨텍스트는 시험 전용 모의이며 실제 승인 및 가격 정책과 결합한 DB 경합은 미검증이다.
4. 합성 예산·예약·모델·가격·직원 잔존 0건 및 보호 데이터 해시 전후 일치를 확인했다. 관련 자동 테스트 25건(비용·기간·예산·중복/해제 및 중간 실패 롤백 모의·기존 목적/상한·provider 모의), TypeScript, 변경 파일 ESLint 통과. 기존 모델 2개·가격 71/72와 설정·메뉴·직원·감사 등은 보존됐다. CHECK 표현식 완전 대조, 실제 DB 경합 중 예외 주입 롤백, 신뢰 가능한 전체 입력 토큰 상한 산정, 관리자 유료 권한 및 새로운 월 예산의 승인·초기화 경로는 미완료이므로 단계는 IN_PROGRESS다.
5. 예약은 전송 승인과 다르며 실제 provider에 연결하지 않았다. budgetEnforcementReady와 고객 가용성은 소스상 false로 유지한다. 1C 요청 전송 중복·실제 사용량 정산·불명확 결과 복구 및 1D 실제 키/상한/보안 통합 검증은 시작하지 않는다. 향후 ADM 화면은 전체·영역 한도, 요청 한도, 확정·예약·미확정 비용과 잔여 금액을 구분한다. 운영 DB 접근 및 실제 API 호출은 없었다.

### LANG-5A-1B-VERIFY — TEST DB 예약 경합 검증 (IN_PROGRESS, 2026-12-14)

1. 실제 `TDK_POS_TEST` MariaDB 10.11.18, 계정 `tdk_pos`, 격리 수준 REPEATABLE-READ에서 두 테이블과 InnoDB, 컬럼·타입·NULL·주요 기본값·키·인덱스·CHECK 이름·외래키·문자셋을 Drizzle과 대조했다. TEST/PRODUCTION SQL은 DB 선택문 외 동일하며 운영 DB는 확인하지 않았다. CHECK의 영역·기간·음수 거부는 실제 DB에서 확인했으나 모든 CHECK 표현식 및 모든 기본값의 완전 대조는 미완료다.
2. 독립 잠금 연결과 앱 연결로 관리자 간, 고객 간, 관리자·고객 전체 예산 경합, 동일 ID 동시 예약·동시 해제 및 해제와 신규 예약 경합을 각각 3회 반복해 통과했다. 관리자와 고객 개별 한도, 전체 한도를 각각 경합 원인으로 분리했다. ID에 다른 목적·주체·금액·모델·가격·기간은 충돌했다. 삽입 직후와 첫 예산 갱신 직후, 해제 갱신 중 테스트 전용 실패를 주입해 실제 트랜잭션 롤백을 확인했다. 전송 불명 상태는 합성 행으로만 재현했다. 실제 정책·권한·가격 승인은 모의 경계이며 실제 승인 합성 가격은 DRAFT다.
3. 실제 DB에서 Number 안전 범위를 넘는 나노달러의 정확한 저장·조회와 음수 CHECK를 확인했다. 비용 계산과 서울 월 경계는 단위 테스트다. 동시성의 일부 기간별 집계와 중복 방지를 확인했으나 모든 한계값, 모든 기간·영역 해제, 모든 CHECK 표현식, 실제 잠금 시간 초과·교착 및 모든 장애 유형은 미검증이다. 따라서 실제 DB 전체 검증 상태는 IN_PROGRESS다. 공유 예산 변경 경로와 새 월 승인·초기화는 아직 없다.
4. 세 번 모두 합성 모델·직원·예약 잔존 0 및 예산·가격·감사 등을 포함한 보호 테이블 전후 해시 일치. 읽기 전용 재확인에서 모델 2개와 가격 71·72, 메뉴 41건과 영어 번역 35건 보존. 관련 단위·모의 테스트 25건, TypeScript, 테스트 파일 ESLint, git diff --check 통과. 실제 키, 공유 설정 및 운영 예산은 변경하지 않았고 OpenAI 요청은 없었다. 고객 ORDER/TRANSLATION의 DB 설정은 true이며 소스 가용성과 budgetEnforcementReady는 false다. 실행 중 서버 runtime은 미확인이다.
5. LANG-5A-1과 1B 전체는 IN_PROGRESS를 유지한다. 신뢰 가능한 입력 토큰 상한, 출력 상한 강제, 관리자 유료 권한·승인, 새 월 예산, 실제 provider 중복·정산·불명확 전송 복구, 실제 인증·키/상한 경합 및 runtime 검증은 남는다. 유료 호출을 승인한 것이 아니며 1C 구현은 별도 지시와 안전 조건 확인 후 진행한다.
6. 후속 순서는 1C 중복 호출 방지·정산, 1D 안전 통합 검증, **1E OpenAI 비용 조회·자체 비용 비교**, 5A-2 외국어 관리, 5A-3 번역, 5A-4 조회·수정, 5A-5 별도 승인 후 소량 호출, 5B 일괄 번역, 6 통합 검증, 7 중복 UI 정리, WEBTOON·다국어 AI 메뉴도우미·SIGNAGE-1이다. 1E는 별도 지시 후 비용 조회 권한과 프로젝트·통화·기간 및 집계 지연을 검토하고 내부 확정·예약·미확정 비용과 외부 집계를 별도 비교한다. 실패를 0으로 처리하거나 중복 합산·자동 예약 해제·확정 비용 덮어쓰기를 하지 않는다. 수동/자동 동기화 및 경고·차단 기준은 사용자 확정 전이며 이번에 개발하지 않았다.

### LANG-5A-1C — 중복 전송 및 비용 정산 (IN_PROGRESS, 2026-12-14)

기존 예약은 전체·영역 예산 잠금 및 예약/해제만 제공한다. 가격 snapshot에 캐시 단가가 없고 요청 fingerprint, 전송 실행권, 사용량, 응답 식별자, 정산 금액과 영속 상태가 없으므로 기존 행만으로 안전한 중복 전송 방지·정산을 구현할 수 없다. 현재 provider의 요청 함수는 fetch 한 번이며 코드에 자체 재시도 루프나 SDK는 없다. 네트워크 오류가 전송되지 않았다는 증거는 아니며 provider 자체 idempotency 보장은 확인하지 않았다.

가격 snapshot을 인자로 받는 독립 계산 함수와 단위 테스트를 추가했다. 일반 입력과 캐시 입력을 분리하고 추론 토큰은 출력에 포함해 중복 계산하지 않는다. 토큰 정합성·가격·추가 과금 조건을 검증하고 USD 나노달러를 정수로 올림한다. 누락된 캐시 사용량이나 필요한 단가, 추가 과금 조건 미확인은 거부한다. 이 함수는 기존 provider나 비용 예약 경로에 연결되지 않았고 승인 가격 검증, 실제 요금 확정 또는 DB 정산을 수행하지 않는다. 관련 테스트 10건, TypeScript 및 변경 파일 ESLint 통과.

미구현: 요청별 fingerprint 및 권한 범위, 불변 단가 snapshot, 영속 전송 실행권과 UNKNOWN 상태, 사용량·응답 ID 저장 및 중복 제약, 전체·개별 예산의 원자적 정산, 응답 유실 복구, 실제 TEST DB 경합·롤백과 합성 데이터 검증. 기존 예약 상태와의 호환을 포함한 최소 스키마 및 TEST/PRODUCTION SQL도 아직 작성·적용하지 않았다. 따라서 실제 정산과 중복 전송 방지를 보장하지 않으며 LANG-5A-1B 및 전체 LANG-5A-1 역시 IN_PROGRESS다. LANG-5A-1D는 위 구현 후 별도 지시로 검증하고, 1E 비용 비교와 외국어 통합 관리 계획은 위 기록대로 유지한다. 실제 유료 provider 연결, OpenAI 호출, DB 변경, 공유 설정 변경은 없으며 budgetEnforcementReady 및 소스상 고객 가용성은 기존 false다. 실제 실행 서버 runtime은 확인하지 않았다.

### LANG-5A-1C-2 — 영속 전송 실행권 (IN_PROGRESS, 2026-12-14)

기존 예약의 전체 컬럼 조회가 미적용 마이그레이션 때문에 깨지지 않도록 1:1 `ai_dispatch_requests`를 별도 준비했다. 예약 ID FK/PK, 주체별 idempotency 해시 유일키, 요청 fingerprint, 상태, 캐시 단가·상태, NULL 사용량·응답 ID·모델·수신 시각·정산 금액·시각·불명확 원인을 저장한다. 과거 예약은 신규 행이 없으므로 자동 실행권을 얻지 않는다. 기존 입력·출력 가격과 버전은 예약에 유지하고 캐시 가격은 승인 컨텍스트에서 별도 snapshot한다. 실제 사용량 저장 및 정산은 1C-3이다.

서버 내부에서 정규화된 요청 digest와 주체·목적·모델·가격 버전·토큰 상한으로 fingerprint를 구성한다. 서버가 주체를 실제 인증하고 provider 전체 요청 및 권한 범위를 digest에 포함해야 한다. 해당 인증 연결은 아직 없고 공개 API도 없다. 신규 예약과 요청 행은 같은 트랜잭션에서 생성하며 기존 예약의 무단 소급 생성은 없다. 실행권은 예약→요청 행을 잠근 뒤 RESERVED/NOT_SENT에서 요청 DISPATCHING과 예약 UNKNOWN을 동시에 기록하며 재획득·자동 만료가 없다. 예약 해제는 기존 전체 예산→영역→예약 잠금 및 NOT_SENT 검사로 실행권 획득과 상호 배타적이다. 실행권은 실제 유료 호출 승인이 아니다.

TEST/PRODUCTION SQL은 DB 선택문만 다르다. `TDK_POS_TEST`에 CREATE 시도 결과 `ER_TABLEACCESS_DENIED_ERROR` 1142 / 42000으로 신규 테이블은 미적용이며 권한을 변경하지 않았다. 관리자가 TEST SQL을 직접 적용한 후 `AI_DISPATCH_INTEGRATION=1`로 기존 통합 테스트를 실행하여 실제 독립 연결 획득·해제 경합과 장애 롤백을 확인해야 한다. 신규 테이블 적용 전 기존 합성 예약 DB 회귀는 통과했고 합성 잔존 0 및 보호 해시 일치다. 실행권 테스트는 아직 직렬화 모의이며 실제 DB 동시성은 미검증이다.

관련 단위·모의 테스트 28건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 모델 2개·가격 71/72 보존, 기존 설정 변경 및 실제 OpenAI 호출 없음. 관리자 유료 권한 기본 거부와 소스상 고객 가용성·budgetEnforcementReady false를 유지한다. 실제 runtime은 미확인이다. 1C-2 및 1C 전체·1 전체는 IN_PROGRESS. 다음 단계는 1C-3 실제 비용 정산, 1C-4 모의 provider/복구, 1C-5 실제 DB 통합이며 아직 시작하지 않는다. 1D 미검증 안전 항목, 1E 비용 비교 및 외국어 통합 관리 계획을 유지한다.

1C-2 후속 (2026-12-14): 사용자가 DB 권한을 부여한 후 `TDK_POS_TEST`에만 TEST SQL을 적용했다. MariaDB 10.11.18 REPEATABLE-READ에서 새 테이블의 컬럼·타입·NULL·인덱스 유일성·FK·CHECK 이름·문자셋·InnoDB 및 상태 기본값을 Drizzle과 대조했다. 독립 잠금 연결과 앱 풀에서 같은 요청의 두 실행권 경합, 반복 획득 차단, 실행권과 예약 해제 경합, 첫 상태 변경 직후 장애 롤백을 실제 DB로 4회 통과했다. 마지막 실행에서는 동일 idempotency 키의 다른 예약 롤백과 주체·fingerprint 충돌도 검증했다. 정책·가격·키 및 관리자 경계는 합성 모의이고 실제 관리자 인증이나 provider 전송은 아니다. 매 실행 합성 데이터 잔존 0, 신규 테이블을 포함한 보호 테이블 해시 전후 일치이며 기존 모델 2개·가격 71/72는 변경하지 않았다. 운영 SQL과 운영 DB는 사용하지 않았다.

실행권의 실제 DB 저장 및 위 경합은 검증됐으나 실제 인증 주체·완전한 provider 요청 digest와의 연결은 아직 없고, 정산·복구 및 실제 실행 runtime도 미완료이므로 1C-2는 IN_PROGRESS를 유지한다. 1C-3 정산과 이후 개발은 시작하지 않았다. budgetEnforcementReady 및 소스상 고객 가용성은 계속 false다.

운영 DB 적용 시도 (2026-12-14): 사용자 명시 요청에 따라 TEST 경합 결과를 확인한 후 `TDK_POS`와 TEST의 기존 예약 테이블 구조 및 적용 SQL의 일치를 읽기 전용으로 확인했다. 운영 DB의 `ai_dispatch_requests` CREATE는 접속 계정 `tdk_pos`@`192.168.0.54`의 권한 거부 1142 / 42000으로 실패했다. 재확인 결과 대상 테이블은 없고 기존 예약·예산·모델·가격 및 시스템 설정의 개수와 해시가 시도 전과 같다. 운영 스키마는 변경되지 않았고 권한을 수정하지 않았다. 운영 SQL 직접 적용 또는 계정의 해당 DB CREATE 권한 확인이 필요하며 운영 적용은 미완료다.

### LANG-5A-1C-2-VERIFY — 실행권 TEST DB 재검증 및 운영 적용 (IN_PROGRESS, 2026-12-14)

실제 `TDK_POS_TEST` MariaDB 10.11.18, REPEATABLE-READ에서 독립 잠금 연결과 앱 풀의 실행권 경합·해제 경합·롤백을 3회 재검증했다. 신규 요청과 예약의 연결, fingerprint·주체 충돌, 중복 idempotency 제약, 실행권 반복 획득 차단, 기존 행 없는 과거 예약의 실행권 거부, 실제 첫 번째와 두 번째 상태 갱신 직후 주입 오류 롤백 및 기존 예약 회귀가 통과했다. 각 실행의 합성 행 잔존 0과 신규 요청 테이블을 포함한 보호 데이터 해시 일치를 확인했다. 실제 관리자 인증·키·가격 정책은 모의 경계다. 실행권 DB 검증은 수행 범위 PASS이며 모든 기본값·CHECK 표현식과 실제 인증 연결은 미검증이다.

사용자는 향후 TEST에서 검증된 비파괴적 신규 테이블·컬럼·인덱스의 운영 적용과 읽기 전용 스키마 확인을 허용했으나 운영 합성 시험, 운영 데이터 수정·삭제, 기존 구조 삭제는 금지했다. 운영 적용 전 백업 또는 안전한 복구 수단 확인도 필수다. 기존 백업 예제 설정은 발견했으나 현재 운영 DB의 백업이나 복구 가능성은 확인되지 않아 운영 SQL 적용을 보류하고 사용자에게 백업 위치·생성 시각을 문의했다. 이전 운영 CREATE 1142는 과거 시도의 결과이며 이번에는 운영 SQL을 실행하지 않았다. 운영 적용 상태는 별도 IN_PROGRESS다. 실제 OpenAI 호출·유료 실행·공유 설정 변경은 없고 budgetEnforcementReady와 소스상 고객 가용성 false, 실제 서버 runtime은 미확인이다.

단위·모의 테스트 29건, TypeScript, 변경 테스트 ESLint, git diff --check 통과. 1C 및 1 전체는 IN_PROGRESS이며 1C-3 이후는 시작하지 않았다. DB-MIGRATION-1은 후속 계획만 수립한다: 배포 과정과 기존 기능 조사, SQL 이력·중복/미적용 감지, Drizzle 스키마 비교, 운영 백업·복구 확인, 검증된 비파괴 SQL 적용, 불일치·실패 시 배포 차단 및 부분 적용 복구; 위험 변경은 별도 승인. 외국어 통합 관리, LANG-1D/1E 및 기존 후속 계획은 유지한다.

추가 회귀 검사에서 예약 해제 시 연결된 요청 상태가 RESERVED로 남는 불일치를 발견해 해제 트랜잭션에서 요청도 RELEASED로 변경하도록 수정했다. 실행권을 획득했거나 요청 상태가 불일치하면 해제하지 않으며, 마이그레이션 전 요청 테이블이 없는 경우에만 기존 예약 해제를 유지한다. 수정 후 TEST 독립 연결 경합 및 실제 상태·롤백 테스트 3회, 기존 보호 데이터 해시 일치·합성 잔존 0을 재확인했다. 기존에 해제된 과거 요청 행을 임의로 변환하지 않았으며 조회·실행권 검사는 예약 상태를 우선한다.

### LANG-5A-1C-3 — 비용 정산 (IN_PROGRESS, 2026-12-14)

사용자가 TEST 검증된 신규 빈 테이블·호환 선택 컬럼의 운영 적용을 허용했고 자동 백업 시스템 설정을 확인했다. 이를 최신 백업 성공·복구 검증의 증거로 간주하지 않는다. 위험 변경은 별도 승인과 실제 복구 확인이 필요하다. 기존 실행권 테이블 운영 SQL 재시도는 TDK_POS의 `CREATE TABLE ai_dispatch_requests`에서 1142 / 42000, `CREATE command denied to user 'tdk_pos'@'192.168.0.54'`로 거부돼 미적용이며 운영 보호 데이터 해시는 일치했다. 권한 조사는 하지 않았다.

기존 예약·실행권·비용 계산을 재사용하는 서버 내부 정산을 추가했다. 기존 불변 입력·출력 단가, 캐시 단가 및 승인 당시 추가 과금 검증 표시와 합성 usage로 나노달러를 계산한다. 전체→영역→예약→요청을 잠그고 예약 감소와 사용 비용 증가, 사용량·응답·정산 상태를 원자적으로 기록한다. 동일 결과 중복은 추가 집계 없이 반환하고 다른 결과는 충돌한다. 누락·모델 불일치·가격 조건 불명은 UNKNOWN과 예약을 유지한다. 확정 비용이 예약을 초과하면 전액 기록하고 미해결 초과가 있는 동안 신규 예약을 전역 차단한다. 공개 API나 provider 전송 경로에는 연결하지 않았다. 신뢰할 수 있는 provider 응답 출처 검증 및 실제 인증 연결은 후속 작업이다.

TEST에는 예약 상태 SETTLED 추가와 사용량·정산 fingerprint·초과·승인 근거용 nullable 필드를 적용했다. 변경 전후 TEST 모델·가격 71/72·설정·직원·감사·메뉴 및 번역 보호 해시는 일치했다. 합성 TEST 실DB에서 동일 요청 동시 정산·결과 충돌, 누락 사용량 후 정산, 예약보다 작은 금액, 정확히 같은 금액, 예약 초과 전액 기록 및 차단, 관리자 정산과 고객 신규 예약 경합, 예약 해제 차단과 네 단계 장애 주입 롤백을 확인했다. 반복 경합 3회와 추가 혼합 경합 1회에서 합성 잔존 0·보호 해시 일치. 관리자 권한·가격·키는 모의이며 실제 provider가 아니다. 정산과 신규 예약의 모든 영역 조합, 모든 월 경계 및 커밋 불명확성은 아직 검증하지 않았다.

TEST/PRODUCTION SQL을 준비했으나 운영은 선행 실행권 테이블이 없고 권한이 거부돼 정산 SQL도 적용하지 않았다. 예약 status ENUM 변경의 운영 메타데이터 잠금·호환성은 별도 평가가 필요하다. 실제 정산 DB 적용을 완료했다고 보지 않는다. 관련 기존 단위·모의 29건, TypeScript, 변경 파일 ESLint와 git diff --check 통과. 1C-3 및 1C·1은 IN_PROGRESS, 소스상 고객 가용성 및 budgetEnforcementReady false, 실제 runtime 미확인. OpenAI 요청·운영 데이터 변경·배포 없음. 1C-4 이후 및 DB-MIGRATION-1은 시작하지 않았다.

운영 스키마 적용 후속 (2026-12-14): 사용자가 중복 DB 권한 문제를 해결하고 두 SQL의 운영 적용을 지시했다. 새 연결에서 MariaDB 10.11.18의 실제 TDK_POS를 확인했고 TEST와 운영의 예약 테이블 기존 구조 및 TEST/PRODUCTION SQL을 대조했다. `20261214_ai_dispatch_requests_PRODUCTION.sql`의 신규 테이블 생성 후 `20261214_ai_cost_settlement_PRODUCTION.sql`의 상태 ENUM 확장 및 nullable 정산 컬럼 추가를 순서대로 적용했다. 사용자 데이터 정렬과 기존 enum 순서를 보존했고 세션에 `alter_algorithm=INSTANT`, `lock_wait_timeout=5`를 적용해 테이블 복사로 전환하지 않도록 했다. 두 ALTER는 강제한 INSTANT 조건에서 성공했다. 앞선 TEST 임시 테이블 사전 시험은 CREATE TEMPORARY 권한 부족 1044로 불가능했으므로 사용하지 않았다.

운영·TEST의 두 대상 테이블 SHOW CREATE 정의는 일치하고 새 운영 실행권 테이블은 0행이다. 운영 모델·가격·예산·예약·시스템 설정·직원·감사·메뉴·AI 안내의 적용 전후 개수와 해시가 일치했다. 운영 모델·가격은 각각 0건이며 TEST의 모델 2개·가격 71/72와 별개다. 운영에서 합성 데이터나 실제 AI 호출은 없었고 AI 활성화 및 배포도 하지 않았다. 스키마 적용과 실제 인증·provider·정산의 전체 안전 검증은 별개이므로 1C-3 및 1C·1의 IN_PROGRESS와 미검증 항목은 유지한다.

### LANG-5A-1C-3B — 요금 유형 및 마이그레이션 점검 (IN_PROGRESS, 2026-12-14)

기존 SQL 104개를 열거하고 정적 CREATE/ALTER 대상 객체의 TEST·운영 존재 여부를 읽기 전용으로 조사해 `migration-inventory-20261214.md`에 기록했다. 이 목록은 객체 존재에 한정한 예비 분류이며 동적 SQL·컬럼·후속 마이그레이션·CHECK의 적용 증거가 아니므로 전체 적용 여부를 완료 판정하지 않는다. 우선 지정된 AI 안내, 메뉴 번역, AI 안내 번역, 예산, 예약 및 실행권의 8개 테이블은 양 DB에 존재하고 SHOW CREATE 정의가 일치한다. 정적으로 추출된 다른 객체 중 양 DB에 없는 객체는 확인되지 않았지만 미추출 변경과 실제 컬럼별 검증은 남아 있다. 안전성이 완전히 확인된 별도 미적용 운영 SQL은 아직 특정하지 못해 이번에 운영 SQL을 실행하지 않았다.

합성 TEST DB에서 관리자·고객 정산과 신규 예약의 네 영역 조합을 독립 연결로 3회 검증하고 12월 예약을 다음 해 1월 기준으로 정산해 1월 집계가 바뀌지 않음을 확인했다. 실제 DB 정산 커밋 뒤 시험 래퍼가 응답을 잃은 상황에서 독립 연결로 정산된 상태를 확인하고 재시도해 추가 정산이 없음을 3회 확인했다. 실제 네트워크 장애나 커밋 실패는 재현하지 않았다. 각 시험의 합성 잔존 0, 보호 해시 일치. 관리자 인증·모델 접근·가격 정책은 모의 경계다. 기존 provider 모의 포함 단위·회귀 29건, TypeScript, 변경 테스트 ESLint, git diff --check 통과.

현재 모델은 `currentPriceVersion` 하나와 `serviceTier=default` 수동 승인만 사용한다. 모델별 STANDARD/BATCH 별도 가격 승인, 요금 유형 불변 snapshot 및 fingerprint, Batch 예약·정산은 아직 구현·검증하지 않았다. 기존 데이터의 임의 재분류나 반값 자동 승인, Batch 실제 호출을 하지 않았다. 따라서 이 단계와 전체 마이그레이션 점검은 IN_PROGRESS이며 신규 TEST/운영 Batch SQL도 만들거나 적용하지 않았다.

향후 LANG-5B 외국어 관리에서 전체·선택·미번역·원문 변경 대상을 4개 언어로 STANDARD 즉시 번역 또는 BATCH 비동기 번역으로 선택하고 요청 수·토큰·예상 비용·예산과 작업·부분 실패·결과 수집 및 재시작 상태를 관리한다. 기존 번역 및 관리자 직접 수정본과 원문 revision을 보호한다. 실제 Batch API·작업 관리·UI는 이번에 개발하지 않는다. 1E에서는 공식 Usage/Costs API가 요금 유형별 집계를 제공하는지 확인하고 자체/외부 금액을 중복 합산하지 않는다. DB-MIGRATION-1, 1D 안전 경합, 1C-4 provider 모의, 외국어 통합 관리 및 후속 계획은 유지한다. 실제 AI 호출·활성화·운영 데이터 변경은 없었으며 budgetEnforcementReady false, 실행 중 서버 runtime 미확인이다.

### LANG-5A-1C-3B-2 — Standard·Batch 가격 저장 (IN_PROGRESS, 2026-12-14)

기존 Standard는 `ai_models.current_price_version`과 `ai_model_prices`, 기존 수동 승인 및 `STANDARD_SHORT_NO_SURCHARGES` 감사 근거를 그대로 사용한다. 기존 71/72의 데이터·승인·참조를 갱신하지 않았다. Batch는 별도 `ai_batch_prices`와 `ai_batch_current_prices`를 사용해 이력과 현재 버전을 분리한다. 가격 ID는 요금 유형과 함께 해석하며 복합 FK가 다른 모델이나 Standard 테이블을 가리키지 않도록 한다. 서버는 DRAFT 등록과 OWNER 재인증·동일 출처 경계의 명시적 Batch 승인, Batch 지원 및 추가 과금 확인, revision 충돌과 적용 시각 검증을 제공하고 가격과 현재 참조 및 감사 기록을 한 트랜잭션에서 변경한다. 기존 Standard 승인 경로에 명시적 BATCH가 전달되면 거부한다. 잘못된 요금 유형을 Standard로 자동 변환하지 않는다.

Batch 현재 가격 조회는 NO_PRICE·UNAPPROVED·APPROVED를 구분하지만 실행 경로가 없으며 항상 executable false와 공통 안전 정책 미검사 상태를 반환한다. 승인된 Batch 가격이 공통 단가 상한·키 세대·모델 활성화 검사를 우회해 실행 가능해지는 경로는 없다. 현재 Batch DRAFT는 캐시 단가 PRICED가 필요한 보수적 구현이므로 캐시 미지원과 미확인을 별도 저장·조회하는 요구사항은 미구현이다. 또한 실제 관리자 HTTP 재인증과 UI는 미검증이며 가격 관리 UI는 후속 작업이다. Standard와 Batch 예약·fingerprint·정산 연결은 1C-3B-3/4에서 별도 개발한다.

TEST DB MariaDB 10.11.18에 두 신규 테이블과 FK를 적용하고 Drizzle과 컬럼·타입·NULL·주요 기본값·PK·고유 인덱스·FK·CHECK 이름·문자셋·엔진을 대조했다. 합성 모델의 Standard 단독, Batch 단독, 양쪽 독립 승인 및 현재 가격, 다른 모델 FK 거부, 같은 Batch revision 경쟁과 Standard/Batch 동시 승인, 감사 실패 시 롤백을 독립 연결로 3회 검증했다. 실제 사용자 인증은 모의이고 실제 가격·OpenAI 호출은 없다. 각 시험 합성 모델·가격·참조·직원·감사 잔존 0 및 보호 해시 일치, 초기 모델 2개·가격 71/72 보존이다. 관련 기존 회귀·모의 테스트 19건, TypeScript 및 변경 파일 ESLint 통과.

추가 모의 HTTP 경계 2건에서 비로그인·비OWNER·재인증 누락 및 교차 출처의 Batch 쓰기 차단과 기존 Standard 승인 경로의 명시적 BATCH 거부를 확인했다. 실제 세션·브라우저 검증은 아니다.

운영에 동일한 두 빈 테이블을 적용하고 TEST와 SHOW CREATE가 일치함을 확인했다. 선행 staff 테이블의 무관한 컬럼 순서는 달랐지만 실제 참조 `staff_id` 타입·NULL·PK는 같았다. 잠금 대기 5초 제한, 운영 보호 모델·가격·설정·직원·감사·메뉴·예산·예약 해시 일치. 운영 모델·가격 데이터 자동 생성은 없고 새 테이블 0건이다. 사용자 승인된 자동 백업 설정은 최신 복구 검증을 뜻하지 않는다. 사용량 정산 및 실제 호출·UI는 이번 범위 밖이다. 기존 104개 SQL 상세 조사는 DB-MIGRATION-1으로 이관한다. 현재 미구현 캐시 상태와 실제 인증 검증이 남아 1C-3B-2 및 상위 단계는 IN_PROGRESS다. 1C-3B-3 예약, 1C-3B-4 정산, 1C-4/5, 1D/1E, 5A-2, LANG-5B 및 DB-MIGRATION-1 순서를 유지한다. budgetEnforcementReady와 소스상 고객 가용성 false, 실행 서버 runtime 미확인이다.

### LANG-5A-1C-4 — Standard 모의 실행 및 복구 (IN_PROGRESS, 2026-12-14)

사용자는 Batch API 개발을 제외하기로 결정했다. 위 1C-3B-2의 Batch 가격 코드·관리 API 및 이미 TEST/운영에 생성된 두 테이블은 존재하므로 이 작업에서 삭제·복원하거나 이용하지 않았다. 1C-3B-2~4의 추가 개발은 제외하고 향후 필요 시 별도 판단한다. LANG-5B 일괄 번역은 Standard API를 이용한 순차 또는 제한된 병렬 처리, 진행·비용·실패 재처리, 원문 revision 및 관리자 수정을 보호하는 방향으로 유지한다.

서버 내부 `executeStandardMock`은 TEST 환경에서만 모의 정책과 provider를 받아 기존 예약→영속 실행권→응답 근거→정산을 호출한다. 공개 API나 실제 provider에 연결하지 않았으며 운영 NODE_ENV에서 실행 거부한다. 실행권 전 정책을 다시 확인한다. 기존 `ai_dispatch_requests`에 응답 ID·모델·usage·수신 시각 및 무결성 지문을 RESPONSE_RECEIVED로 우선 저장하고, 정산 전 실패 시 그 근거로 재시도한다. 생성 결과 원문은 DB에 저장하지 않으므로 새 인스턴스에서 결과 원문은 복구하지 못한다. 사용량 누락·전송 오류는 UNKNOWN 또는 재획득 불가능한 DISPATCHING으로 남아 예약을 유지하고 자동 재전송하지 않는다. 기존 정산은 보존된 응답 근거와 다른 usage/ID를 거부하도록 보완했다.

시험은 provider 및 DB 의존성을 격리한 모의 검증이다. 관리자·고객 정상 처리, 동일 요청 경합·재실행, 정책 실패, timeout·응답 유실·저장 실패, 사용량 누락·모델 불일치, 정산 실패 후 재시도, 커밋 응답 유실 모의, 예약 초과 결과, 생성 결과 오류와 비용 분리, RELEASED/DISPATCHING 재처리 및 증거 충돌을 확인했다. 새 인스턴스는 모의 영속 저장소를 공유한 테스트이며 실제 서버 재시작이나 네트워크 장애가 아니다. 신규 DB 스키마 변경·실제 DB 쓰기·합성 데이터 생성은 없고 기존 가격 71/72도 변경하지 않았다. 실제 독립 DB 연결을 통한 전체 흐름·복구는 1C-5, 실제 인증·키·가격·출처·토큰 및 runtime 검증은 1D에 남는다.

개발 순서는 1C-4, 1C-5 실제 DB 통합, 1D 안전 검증, 1E 비용 비교, 5A-2 관리·설명, 5A-3 번역, 5A-4 수정, 5A-5 별도 승인 소량 호출, Standard 기반 5B 일괄 번역, 6 검증, 7 ADM 정리다. WEBTOON·다국어 AI 메뉴도우미·SIGNAGE-1·DB-MIGRATION-1과 이전 미검증 사항은 유지한다. 실제 OpenAI·Batch·Usage·Costs 호출과 유료 실행은 없었고 budgetEnforcementReady 및 소스상 고객 가용성 false, 실행 서버 runtime은 미확인이다. 1C-4 및 상위 단계는 실제 DB 통합과 안전 검증 전 IN_PROGRESS다.

1C-4 검사: 공통 실행·응답 근거·기존 예약/가격/권한 단위 및 모의 28건과 기존 provider 모의 8건, TypeScript, 변경 파일 ESLint, git diff --check, UTF-8·공백·충돌 표식 검사가 통과했다. 이 결과는 실제 DB 전체 흐름이나 실제 관리자 인증 검증이 아니다.

### LANG-5A-1C-5 — 실제 TEST DB 실행·복구 검증 (수행 범위 PASS, 2026-12-14)

`TDK_POS_TEST` MariaDB 10.11.18, REPEATABLE-READ에서 예산·예약·실행권 컬럼/타입/NULL을 Drizzle과 대조하고 기존 공통 실행 서비스, 응답 근거, 예산 및 정산을 실제 DB에 연결했다. 고객 ORDER와 관리자 ADMIN_TRANSLATION 각각 합성 승인 가격·모의 provider로 전체 예약→실행권→응답 근거→정산을 확인했다. 인증·키·가격 승인 정책은 테스트 전용 모의이며 실제 관리자 인증이나 provider 출처 검증이 아니다. 같은 요청 두 서비스의 독립 DB 연결을 직접 확인하고 글로벌 예산 잠금에서 경합시켜 3회 모두 예약 1건·모의 provider 1회·정산 1회를 확인했다.

실행권 직후 중단, 응답 유실, 근거 저장 실패, 입력/출력/전체 usage 누락, 잘못된 캐시·추론 수, 응답 모델 불일치, 추가 과금 미확인 시 재전송 없이 예약과 미확정 비용을 보존했다. 사용량·응답 ID·무결성 지문을 실제 DB에서 확인했고 중복 또는 다른 근거의 덮어쓰기는 거부됐다. 정산의 전체 예산, 개별 예산, 예약, 요청 갱신 직후 각각 장애를 주입해 실제 롤백과 저장된 근거 보존을 확인했다. 새 연결 풀 및 별도 테스트 프로세스에서 기존 근거로만 정산을 복구했고 provider 재호출은 0회였다. 정산과 해제 경합에서 정산만 성공했고, 실제 DB 커밋 후 모의 반환 유실 시 재처리는 기존 SETTLED 비용을 반환했다. 이는 실제 네트워크 장애나 실제 서버 재시작 시험이 아니다. 예약 초과 합성 사용량은 전액 정산 및 후속 예약 차단을 확인했다.

이번 TEST 합성 모델·가격·직원·예산·예약·실행권/사용량·감사 잔존 0, 기존 Batch 포함 보호 테이블 전후 개수·해시 일치다. 초기 모델 2개와 가격 71/72 및 기존 주문·통역 설정 true를 읽기 전용으로 확인했다. 신규 DB 스키마 변경·운영 DB 접근·실제 API 키 및 OpenAI 호출은 없었다. 관련 단위/모의 33건, TypeScript, 변경 테스트 ESLint, git diff --check, UTF-8·공백·충돌 검사는 통과했다. 1C-4 모의 흐름과 1C-5의 위 TEST DB 통합 범위는 PASS이나 전체 1C·1은 실제 인증·키·가격·토큰·runtime 안전 검증 전 IN_PROGRESS다. 1D는 인증/재인증 HTTP, 키·가격·상한 경합, 토큰·예산 및 실제 runtime 차단을 별도 세부 단계로 분리해 진행할 수 있으며 이번에는 시작하지 않았다.

관리자 번역 결과 원문은 현재 저장하지 않으므로 비용 정산 복구와 번역 결과 복구는 별개다. 향후 관리자 설명/번역에서만 원문 hash·revision과 직접 수정 보호, 중복 저장 방지, 보존 기간·정리 정책을 갖춘 안전한 임시 결과 저장 및 장애 복구를 검토한다. 고객 대화 원문의 보존 여부를 자동으로 결정하지 않고 결과 저장 실패 시 자동 provider 재호출을 금지한다. Batch 제외 및 Standard 기반 일괄 번역, DB-MIGRATION-1, 1E 및 기타 후속 계획은 유지한다.
# LANG-5A-1D-1 — 관리자 인증 및 유료 AI 권한 경계 (IN_PROGRESS)

- 실제 ADM 세션·신뢰 기기·직원 상태와 별도의 `ai_admin_paid_permissions` 기본 거부를 연결했다. 직원별 권한 변경은 기존 AI 모델 관리 API의 최고관리자 재인증 및 동일 출처 검사를 거치며 revision 충돌과 감사 기록을 트랜잭션으로 처리한다. 권한이 있어도 현재 실행 문맥은 실제 예약 및 전송을 허용하지 않는다. 전송 직전 세션·권한·설정의 재확인은 후속 실제 실행 연결의 필수 조건이다.
- 관리자 목적 및 ADMIN 예산 영역은 서버 진입점에서 고정하며 관리자 설정 OFF/오류, 모델 미설정·비활성은 거부한다. 일반 번역 관리 권한이나 기존 API 키·가격 보안 정책은 변경하지 않았다. 운영 직원에게 권한을 부여하지 않았다.
- 기존 ADM 세션 만료 비교에서 DB의 현지 `CURRENT_TIMESTAMP`를 UTC 애플리케이션 시각과 비교하던 문제를 발견해 같은 DB 시계로 8시간을 비교하도록 수정했다. TEST DB는 UTC+9였으며 합성 세션 7시간 허용·9시간 거부를 확인했다.
- TEST의 실제 로그인·재인증 route와 DB를 로컬 HTTP 브리지로 검증했다. 정상·실패 로그인, 다른 세션과 만료 재인증, 일반 직원 거부, 권한 부여·회수와 revision 충돌, 직원 비활성/ADM 해제와 세션 무효화, 설정 OFF·모델 미설정·비활성, 요청 주체와 목적 위조 차단을 확인했다. 설정 디코더, 로그인 시도 제한, HTTPS 수신 표시는 격리 모의이므로 실제 미들웨어·Caddy HTTPS와 구분한다. 합성 데이터 및 합성 감사 기록 잔존 0건, 각 HTTP 시험 전후 보호 데이터 해시 일치.
- TEST 및 운영에 빈 `ai_admin_paid_permissions` 테이블을 추가했다. 운영 메타데이터 잠금 대기는 5초로 제한했고 TEST/운영 SHOW CREATE 일치, 운영 권한 0건 및 운영 보호 데이터 해시 일치를 확인했다. TEST 초기 모델 2건과 가격 71·72 및 설정 등은 전체 작업 전후 일치했다. 단, 전체 작업 전후 TEST 감사 기록이 기존 직원의 ADM 로그인 기록 1건 증가(610→611)해 전체 감사 해시는 다르며 해당 기록은 보존했다. 시험별 합성 감사 정리 결과와 구분한다.
- 관련 단위·회귀 32건 통과, TypeScript·변경 파일 ESLint·git diff --check 통과. 실제 OpenAI/Batch/Usage/Costs 호출 0건, 고객 runtime 및 budgetEnforcementReady 소스 안전 차단 유지. 저장된 고객 설정값과 실제 가용성은 별개다.
- 남은 검증: 실제 브라우저·Caddy HTTPS 및 미들웨어, 실제 설정 저장소와 인증 제한기를 포함한 전체 HTTP 경로, 요청 ID의 직원 간 접근·권한 경합, 실제 실행 직전 원자적 재검사. 인증된 문맥은 공통 실행 서비스에 권한으로 연결되지 않으며 provider 전송도 비활성이다. 따라서 1D-1은 IN_PROGRESS, LANG-5A-1D 및 LANG-5A-1도 IN_PROGRESS다. 1D-2 이후 작업은 시작하지 않았다. 기존 Batch 구조와 후속 계획을 유지한다.

### LANG-5A-1D-1A — 최고관리자 전용 AI 실행 권한 (정책 변경 범위 PASS)

- 사용자 확정: ADM 유료 AI 실행은 최고관리자 전용이다. 직원별 부여·회수 및 직원관리 UI 계획은 제외한다. 기존 일반 번역 조회·수동 수정 및 고객 AI 정책은 유지한다. 앞선 1D-1의 직원별 권한 정책 기록은 당시 이력이며 이 결정으로 대체된다.
- 실제 ADM 세션과 신뢰 기기를 확인한 뒤 기존 `admin_security_owners` 지정 여부를 서버에서 조회한다. 과거 직원별 권한은 실행 판단에 쓰지 않으며 관련 부여·회수 API와 전용 서비스 코드를 제거했다. 개별 AI 요청에 새 재인증은 요구하지 않고 중요 설정의 기존 최고관리자 재인증을 유지한다. 관리자 설정 OFF/미설정·모델 미설정/비활성은 계속 거부하며 인증 문맥은 아직 실제 비용 예약이나 provider 전송을 허용하지 않는다.
- TEST 및 운영의 기존 권한 테이블은 읽기 전용으로 각각 0건을 확인했고 스키마·기존 SQL·데이터는 보존한다. 최종 정리 여부는 DB-MIGRATION-1에서 검토한다. 이번 단계에 신규 스키마나 운영 쓰기는 없다.
- 격리된 TEST DB·로컬 HTTP에서 별도 권한 없는 최고관리자, 과거 권한을 가진 일반 직원의 거부, 제거된 부여·회수 API, 정상/실패 로그인과 재인증, 만료·무효 세션, 비활성 직원, 최고관리자 해제, 설정 OFF·모델 미설정/비활성, 위조 입력 및 기존 7시간/9시간 세션 경계를 확인했다. 설정 디코더·요청 제한·HTTPS 수신은 모의이며 실제 미들웨어와 Caddy HTTPS 검증은 아니다. 합성 직원·권한·세션·감사·모델 잔존 0건, TEST 보호 데이터 전후 해시 일치. 고객 목적·예산 분리 및 공통 모의 실행 회귀를 포함한 단위 테스트 32건과 TypeScript·변경 파일 ESLint 통과.
- git diff --check 및 변경 파일 UTF-8·공백·충돌 표식 검사 통과. 실제 OpenAI/Batch/Usage/Costs 호출과 비용 발생 없음. 고객 runtime 가용성과 budgetEnforcementReady는 소스상 false이며 실제 운영 runtime은 미검증이다. 1D-1의 남은 전송 직전 권한 재확인·권한 변경과 실행권 경합·직원 간 요청 ID 접근·실제 설정/인증 제한기·브라우저 및 Caddy HTTPS 검증은 유지한다. 1D-1, 1D 전체와 1 전체는 IN_PROGRESS. 다음 단계는 1D-2의 권한·키 세대·모델 승인·가격 상한 경합이며 이번에는 시작하지 않았다. 이후 1D-3, 1D-4, 1E 및 5A-2 순서와 Batch 제외 정책을 유지한다.

### LANG-5A-1D-2 — 실행권 정책 재검사 (IN_PROGRESS)

- 기존 키 변경·삭제 서비스는 `api_openai_v1_meta` 행을 잠그고 키 교체/삭제 때 generation을 증가시킨다. 고객 비용 문맥의 generation 읽기를 잠금 읽기로 보완했다. 기존 모델 정책은 모델·승인 가격·검토·공유 상한 및 키 접근 정보를 잠그고 검사한다. 모델/가격 승인과 상한 변경은 각각 관련 행 잠금을 사용한다. 관리자 비용 문맥은 아직 기본 거부이며 실제 고객 및 관리자 provider 호출은 꺼져 있다.
- 실행권 획득 트랜잭션에서 비용 정책 문맥을 다시 읽은 다음 예약 및 요청을 잠그고 모델·revision·키 generation·가격 버전·정확한 입출력/캐시 단가·출력 상한을 예약 snapshot과 비교하도록 보완했다. 불일치 시 예약을 NOT_SENT로 보존하며 자동 해제하지 않는다. 실제 세션에 묶인 최종 인증이 아직 없으므로 실행권 함수 자체는 test 외 환경에서 `DISPATCH_AUTHORIZATION_NOT_READY`로 차단한다. test용 경로는 운영 전송 권한이 아니다.
- TEST DB MariaDB 10.11.18 REPEATABLE-READ에서 독립 연결의 합성 모델 revision 경합을 정책 변경 우선 3회, 실행권 우선 3회 검증했다. 전자는 실행권 거부 및 NOT_SENT 예약 보존, 후자는 DISPATCHING/UNKNOWN과 예약 가격 snapshot 보존. 정책 문맥은 합성 모델만 실제 행 잠금을 사용한 모의이며 실제 키·가격 승인·상한·관리자 인증 경합 시험이 아니다. 전후 보호 데이터 해시 일치 및 합성 데이터 잔존 0건. 최초 합성 가격 승인시각 누락 실패는 정리됐고, 후속 시험 프로세스의 예상 거부를 즉시 처리하지 못해 중단된 합성 태그는 식별 후 해당 데이터만 정리해 잔존 0건을 확인했다.
- 미완료: 실제 세션·최고관리자 및 신뢰 기기의 전송 직전 트랜잭션 재확인, 실제 관리자 설정/모델과 키·가격·공유 상한 서비스 경합 양방향, 고객 세션 및 직원별 요청 소유권의 인증된 진입점, 인증된 정산 조회·복구 분리. 특히 현재 관리자 비용 문맥을 실제 실행권과 연결하지 않았고, 테스트 정책 콜백은 인증으로 취급할 수 없다. 고객 정책의 설정→키→모델 잠금과 기존 모델 승인 측 모델→키 잠금은 교착 가능성이 있어 실제 경합 분석과 오류 처리 검증이 필요하다. 실행권 커밋 이후 외부 전송과 정책 변경의 경합도 미해결이며 provider 전송 차단을 유지한다.
- TEST 외 DB 접근 및 신규 스키마 변경 없음, 운영 키·가격·예산 변경 없음. 실제 OpenAI/Batch/Usage/Costs 전송 0, budgetEnforcementReady 및 고객 가용성 소스상 false. 1D-1·1D-2·1D 전체와 1 전체는 IN_PROGRESS이며 1D-3 이후는 시작하지 않았다. Batch 제외, DB-MIGRATION-1 및 후속 개발 계획은 유지한다.
- 변경 후 관련 단위·모의 테스트 19건 및 TEST DB 공통 모의 실행·정산 회귀 통과(인증·가격 정책은 모의, 합성 잔존 0·보호 해시 일치). TypeScript·변경 파일 ESLint·git diff --check·UTF-8/공백/충돌 표식 검사 통과. 미확인 추가 과금은 provider 실행 후 UNKNOWN 대신 실행권 획득 전 차단하도록 회귀 기대를 갱신했다.

### LANG-5A-1D-SIMPLE — 매장 운영에 필요한 AI 안전 연결 (IN_PROGRESS)

사용자 결정: AI는 매장 운영에 필요한 키 관리, 관리자/고객 모델 및 승인 가격, 관리자·고객 기능 ON/OFF, 고객 기능별 이용 횟수, 전체/관리자/고객 월 예산, 자체 비용과 OpenAI 집계 비교에 집중한다. 실제 금액과 이용 횟수의 운영 기본값은 임의로 정하지 않는다. 유료 관리자 기능은 기존 최고관리자 인증을 사용하고 고객은 기존 QR 인증을 사용한다. 검증된 예약·실행권·가격 스냅샷·정산·미확정 보호·복구는 재사용한다. Batch, 직원별 AI 권한, 새 승인 단계·관리 화면 및 불필요한 테이블은 추가하지 않는다.

개발 순서는 ① 기존 안전장치 연결 및 필수 검증 ② 실제 비용 조회·비교(1E) ③ ADM 외국어 통합 관리 ④ AI 설명 생성·자동 번역 및 별도 승인 후 소량 호출 ⑤ 번역본 조회·수정과 Standard 기반 일괄 번역 ⑥ 다국어 웹툰 ⑦ 고객 메뉴도우미·통역 ⑧ 전체 통합 검증이다. 실제 소량 호출 전 브라우저·Caddy HTTPS·미들웨어·runtime 안전 검증을 선행한다. SIGNAGE-1 및 DB-MIGRATION-1과 기존 Batch/미사용 직원별 권한 테이블은 보존한다. 과거 단계별 기록은 검증 이력으로 남기며 위 순서가 향후 계획이다.

이번 변경: 고객 비용 문맥이 키를 먼저 잠근 뒤 모델을 잠그던 순서를 기존 모델 정책의 모델→가격/상한→키 순서로 맞췄다. 최초 키 generation은 잠금 없는 힌트이며 모델 정책이 키 잠금을 획득한 뒤 같은 트랜잭션에서 활성·등록 여부와 generation을 다시 확인한다. 오래된 힌트는 안전하게 거부될 수 있다. 같은 잠금 순서를 지키는 모델 승인과의 역순은 제거했지만 실제 변경 서비스 전체와 독립 DB 연결의 교착 부재는 아직 검증하지 않았다. 실행권·예약 스냅샷 비교와 운영 test 외 실행권 차단은 유지한다.

검증: 고객 문맥 잠금 순서 및 키 세대 변경/삭제 거부 모의, 기존 관리자 권한·예약·실행권·예산·월 경계·모의 provider 단위/회귀 24건 통과. TEST DB 독립 연결의 합성 모델 변경과 실행권 경합은 변경 우선 3회·실행권 우선 3회 통과했다. 이 DB 경합의 정책 문맥은 합성이며 실제 키·상한 서비스 경합은 아니다. 시험 전후 보호 데이터 해시 일치, 합성 직원·모델·가격·예약·실행권·감사 잔존 0건. TypeScript와 변경 파일 ESLint 통과. 운영 DB 접근·스키마 변경·실제 API 호출 없음.

필수 미완료: 실제 관리자 세션/최고관리자와 고객 QR 주체를 비용 예약·실행권에 안전하게 연결하고 전송 직전 변경 경합 및 타인 요청/정산 접근을 검증해야 한다. 관리자 비용 문맥은 여전히 기본 거부다. 실제 전체 입력 토큰 상한·출력 제한, 신규 월 예산 생성/승인과 전체·개별 한도, 변경 서비스의 실제 교착/경합, 실행권 커밋과 외부 전송 사이의 최종 승인 시점 및 정책 변경 처리를 확인해야 한다. 브라우저·HTTPS·실제 runtime은 미검증이다. 실제 provider와 test 외 실행권, budgetEnforcementReady 및 고객 가용성 차단을 유지한다. 선택적 개선은 향후 필요 시 판단하며 필수 항목을 완료로 처리하지 않는다. 1D-SIMPLE 및 상위 1단계는 IN_PROGRESS, 2단계 실제 비용 조회는 이번에 시작하지 않았다.

### LANG-5A-1D-ADMIN — 관리자용 AI 실행 연결 (IN_PROGRESS)

개발 순서는 ① 관리자 AI 실행·필수 안전 ② 자체/OpenAI 비용 조회·비교 ③ ADM 외국어 통합 관리 ④ 설명 생성·4개 언어 번역 ⑤ 번역본 수정·Standard 일괄 번역 ⑥ 다국어 웹툰 ⑦ 고객 AI 안전·횟수 제한 ⑧ 고객 메뉴도우미·통역 ⑨ 전체 통합 검증이다. 실제 소량 호출 전 브라우저·HTTPS·인증·runtime 검증과 별도 사용자 승인을 유지하며 SIGNAGE-1과 DB-MIGRATION-1을 보존한다. 고객 AI 개발은 이번에 진행하지 않는다.

기존 관리자 비용 문맥의 무조건 거부를 실제 인증 검사로 교체했다. ADM 로그인 세션/신뢰 기기를 기존 인증 서비스로 확인하고 같은 트랜잭션에서 세션 유효기간·상태·직원 상태·최고관리자 지정·신뢰 토큰 및 등록 직원 상태를 잠금 재검사한다. 각 관리자 설정 키를 잠금 읽고 OFF/미설정은 거부하며, 관리자 모델에 기존 모델 활성·수동 가격 승인·키 generation·공유 상한 검사를 연결했다. 고객 목적 승인 플래그를 관리자 용도로 대체 사용하지 않는다. 기존 예약 및 test 전용 실행권이 이 비용 문맥 함수를 사용한다. 관리자 출력 상한 500은 현재 서버 내부의 보수적 임시 상한이며 실제 provider 요청에서 강제·검증되기 전 실제 실행 권한이 아니다.

TEST DB 로컬 HTTP에서 실제 합성 ADM 세션과 실제 비용 문맥을 사용해 최고관리자의 설정 미존재/OFF 거부, 일반 직원·다른 직원 ID·최고관리자 해제·비활성 직원·로그아웃 및 만료 세션 거부를 검증했다. 실제 관리자 설정은 변경하지 않았다. 별도 관리자 UI 인증 경계 시험의 설정 디코더, 인증 제한기 및 HTTPS 수신은 모의다. 합성 직원·세션·신뢰 토큰·모델·감사 잔존 0건, 보호 테이블 전후 hash 일치. 실제 관리자 설정 ON, 키·가격·상한을 사용한 예약→모의 provider→정산 전체는 미검증이며 단위 비용 문맥의 정상/거부 시험은 정책과 DB가 모의다. 기존 1C-5 전체 흐름은 합성 인증/정책만 사용한 과거 검증으로 유지한다.

관련 단위/모의 26건, TypeScript 및 변경 파일 ESLint 통과. 신규 DB 구조·운영 DB 접근·실제 OpenAI 호출 없음. 기존 모델 2개와 가격 71·72는 보호 테이블 해시로 보존을 확인했다. test 외 영속 실행권 차단, 실제 provider 전송 차단, budgetEnforcementReady 및 고객 가용성 false를 유지한다.

필수 미완료: 전체 직렬화된 요청의 신뢰 가능한 입력 토큰 상한과 provider의 출력 상한 실제 강제, 인증된 주체로부터 요청 ID/subject를 생성하는 관리자 실행 진입점과 기존 요청·정산 소유권 검증, 실제 설정 ON·합성 키/가격/예산을 격리한 TEST DB 전체 흐름 및 정책 변경 경합, 신규 월 예산 정책 검증, 모든 관련 변경 경로의 잠금 순서·교착 및 실행권 커밋 이후 외부 전송 경계 검증. 따라서 관리자 전체 실행은 완료되지 않았고 1D-ADMIN과 상위 단계는 IN_PROGRESS다. 실제 비용 조회 단계는 시작하지 않았다.

### LANG-5A-1D-ADMIN-2 — 관리자 AI 전체 실행 연결 (IN_PROGRESS)

운영에서 활성화되지 않는 test 전용 관리자 실행 진입점을 추가했다. 실제 ADM 세션과 최고관리자 지정에서 직원 및 주체를 도출하고 주체별 요청 식별자를 생성하여 기존 예약·실행권·모의 provider·근거·정산 흐름을 호출한다. 모의 provider에는 예약 출력 상한을 전달한다. 입력 바이트 크기 제한과 출력 500은 합성 시험 전용이며 실제 provider 토큰 수의 안전 상한으로 인증하지 않았다. 기존 운영 실행권 및 실제 provider 차단을 유지한다.

공유 설정·키·가격 상한을 변경하지 않도록 TEST DB 연결별 임시 설정/상한 테이블을 사용했다. 사용자가 TEST 임시 테이블 권한을 부여한 뒤 실제 합성 최고관리자 로그인→관리자 비용 문맥·합성 승인 가격→전체/관리자 예산 예약→실행권→모의 provider→실제 사용량 정산을 검증했다. 정산 20,000 나노달러, 동일 요청 재실행 시 모의 provider 총 1회, 가격 스냅샷 유지, 일반 직원 거부, 합성 모델 비활성 및 합성 예산 초과 거부를 확인했다. 키 메타·암호문과 가격 상한은 연결별 임시 저장이며 키 복호화는 미검증, 예산 월은 합성이다. 최초 권한 거부 시험과 성공 시험 모두 합성 데이터 정리 및 보호 데이터 hash 일치다. 기존 로컬 HTTP 인증/OFF 시험도 통과했다.

관리자 진입점의 인증 거부·테스트 환경 외 차단 및 기존 안전 회귀를 포함한 단위/모의 27건과 TypeScript·변경 파일 ESLint 통과. 수정된 출력 상한 전달의 TEST DB 공통 실행·정산 회귀도 통과했으나 인증·가격 정책은 모의이며 합성 잔존 0·보호 해시 일치다. 설정 OFF·키 비활성 추가 경합 시험의 실행은 자동 승인 검토가 공유 TEST 설정/키 갱신 위험을 이유로 거부하여 수행하지 않았다. 실제 키 복호화·토큰 제한, 신규 월 처리, 정책 변경과 실행권 경합, 타인 정산 접근 및 외부 전송 경계는 미완료다. 실행권과 실제 유료 전송 차단, budgetEnforcementReady 및 고객 AI 가용성 false를 유지하며 실제 비용 조회 및 고객 기능 개발은 시작하지 않았다.

### LANG-5A-1D-ADMIN-3 — 관리자 AI 필수 안전 검증 (IN_PROGRESS)

이전 자동 승인 검토에서 거부된 공유 설정 UPDATE 방식은 재실행하지 않았다. 사용자가 승인한 TEST DB 연결별 TEMPORARY 테이블을 만들고 각 시험 상태를 최초 INSERT하는 방식으로 관리자 OFF, 합성 키 비활성·삭제 및 키 generation과 검색 목록 불일치, 합성 DRAFT 가격, 새 월 예산 미설정을 각각 실제 관리자 비용 문맥과 모델 정책으로 검증했다. 여섯 시험 모두 예약과 모의 provider 호출 0건, 합성 데이터 잔존 0 및 보호 데이터 전후 hash 일치다. 이는 각 상태의 차단 검증이며 변경 서비스 또는 기존 예약과의 동시 경합을 증명하지 않는다.

합성 API 키는 임의의 시험용 암호화 키로 암호화·복호화 왕복 성공을 확인했고 원문 및 복호화 값을 출력하지 않았다. 실제 API 키 저장소의 복호화와 실 키는 사용하지 않았다. 신규 월에 GLOBAL/ADMIN 예산 행이 없으면 `BUDGET_UNCONFIGURED`로 안전하게 차단된다. 이는 월별 예산의 자동 이월 또는 신규 월 관리 기능이 완성됐다는 뜻은 아니다.

독립 TEST DB 연결이 합성 모델 비활성 트랜잭션을 보유한 동안 실제 관리자 모델 정책 호출이 대기하고 변경 커밋 후 거부되는 경우 1회를 검증했다. 시험 행을 직접 변경한 경우이며 실제 모델 변경 서비스, 키·가격·최고관리자 변경 경합 및 반대 순서는 미검증이다. 실제 TEST DB에서 다른 직원 ID로 타인의 정산된 실행 정보를 읽으려는 시도를 거부했다. 정산 서비스 자체는 내부 subject/fingerprint 기반이므로 실제 인증된 클라이언트 진입점에서의 타인 정산 접근 검증은 남는다.

관련 단위/모의 30건, TypeScript, 변경 테스트 ESLint, git diff --check 통과. TEST 외 DB 접근·영속 스키마 변경·실제 OpenAI 호출은 없다. 전체 직렬화 요청의 실제 provider 토큰 상한 및 출력 상한 강제는 아직 구현/검증되지 않았고 모의 바이트 및 500 상한은 운영 정책이 아니다. 전송 실행권과 외부 HTTP 사이 경계 및 실제 키/가격/권한 변경 경합도 미완료다. 기존 미확정 예약 보존과 기존 잠금 순서는 유지한다. TEST 외 실행권·실제 provider 전송·budgetEnforcementReady·고객 AI 가용성 차단을 유지하며 1D-ADMIN-3은 IN_PROGRESS, 실제 비용 조회 단계는 시작하지 않았다.

### LANG-5A-1D-ADMIN-4 — 실제 입력·출력 토큰 제한 (IN_PROGRESS)

OpenAI 공식 토큰 계산 안내는 Responses 입력 토큰 계산 API가 메시지 형식·역할·경계 등 전체 요청 토큰을 포함하고 로컬 텍스트 토크나이저는 이러한 구조의 토큰을 놓칠 수 있다고 명시한다. 공식 모델 문서상 초기 `gpt-6-luna`, `gpt-5.6-luna`는 Responses 및 최대 출력 128,000 토큰을 지원한다. Responses의 `max_output_tokens`는 비가시·추론 토큰을 포함한다. 이는 해당 모델 접근 또는 현재 승인 가격을 보증하지 않는다. 공식 참조: https://developers.openai.com/api/docs/guides/token-counting , https://developers.openai.com/api/docs/models/gpt-6-luna , https://developers.openai.com/api/docs/models/gpt-5.6-luna .

실제 토큰 계산 API를 호출하지 않았고 현재 전체 구조 토큰을 포함하는 신뢰 가능한 로컬 상한과 관리자 운영 출력 설정이 없어 실제 관리자 비용 예약/전송에 이를 연결하지 않았다. 모의 바이트 계산과 500은 운영 토큰 근거로 사용하지 않으며 운영 실행권 및 provider 차단을 유지한다. 캐시 할인 가정 없는 기존 예약 단가 및 사용량 기반 정산은 유지한다. TEST 외 실행권 차단, budgetEnforcementReady·고객 가용성 false도 유지한다.

공식 두 Luna 모델 문서에는 캐시 쓰기 1.25배 요금이 명시되어 있다. 현재 최대 예약 계산은 일반 입력 단가만 사용하므로 해당 쓰기 요금이 실제 요청에 적용되는 조건과 사용량 정산 가능성을 확인하지 않고 안전한 최대 비용이라고 간주하지 않는다. 기존 승인 가격을 임의 변경하지 않았으며 실제 호출 전 필수 검증으로 남긴다.

모의 실행 경로에서 예약 전에 전체 payload를 검증·개인 복사·동결해 원본 객체가 예약 대기 중 바뀌어도 fingerprint와 provider 입력이 달라지지 않도록 보완했다. 모의 provider 결과가 incomplete이거나 완료 여부가 없으면 결과를 반환하지 않되 유효 사용량은 기존 방식으로 정산한다. 정산 실패 시 기존 RESPONSE_RECEIVED 복구 정책을 유지한다. 이는 실제 provider 응답의 미완료 처리와 토큰 산정이 완성됐다는 의미가 아니다.

한국어·영어·일본어·중국어 간체/번체의 모의 payload가 지시문·추가 안내까지 fingerprint에 반영되는 시험, 변경 중 입력의 동결, 잘린/미확인 모의 결과 폐기 및 비용 정산을 검증했다. TEST DB 합성 사용량으로 잘린 모의 응답이 반환되지 않고 114,000 나노달러가 정산됨을 확인했다. 인증·가격 정책과 provider는 모의이며 실제 토큰 수 검증이 아니다. 보호 데이터 해시 일치 및 합성 데이터 0. 실제 정책 변경 경합·인증된 정산 조회·외부 전송 경계 및 runtime 검증은 ADMIN-3 미완료 상태를 유지한다. ADMIN-4는 IN_PROGRESS이다.

### LANG-5A-1D-ADMIN-4A — 관리자 토큰 및 캐시 과금 기준 (IN_PROGRESS)

사용자 확정 개발 기준은 두 관리자 목적 모두 입력 최대 4,096·출력 최대 2,048이다. 기존 관리자 비용 문맥의 500을 2,048로 변경했다. 관리자 설정 모델에 초기 상수를 두었으며 향후 변경 UI/저장은 구현하지 않았다. OpenAI 공식 도움말은 Responses 입력 토큰 계산 API가 무료이며 일반 추론 할당량을 소비하지 않는다고 설명한다. 별도 요청 제한 수치는 확인하지 못했다. 실제 토큰 계산 API와 생성 API는 호출하지 않았다. 공식 참조 https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens , https://developers.openai.com/api/docs/guides/token-counting .

test 전용으로 두 Luna 모델의 텍스트 모델·지시문·입력을 동결하고 공식 입력 토큰 계산 형식의 모의 응답을 확인해 4,096 초과·형식 오류를 거부하며 동일 요청의 `max_output_tokens:2048`을 fingerprint에 포함해 기존 예약 및 모의 전송에 전달하는 구조를 연결했다. 다른 모델, 도구 및 추가 필드는 거부한다. 계산 값은 모의 콜백이므로 실제 공급자의 신뢰 가능한 토큰 계산이나 실제 provider 요청 구현이 아니다. TEST DB 합성 모델의 기존 예약 및 모의 provider에도 2,048 동일 적용·중복 방지를 확인했다. 설정/상한은 연결별 임시 테이블, provider와 입력 토큰은 모의다. 기존 승인 가격 71·72 보존, 합성 데이터 0건 및 보호 데이터 hash 일치다.

공식 캐싱 안내 기준 GPT-6 Luna와 GPT-5.6 Luna의 기본 30분 캐시 쓰기 1.25배, 12시간 쓰기 2.5배를 두 모델에 한정해 계산하는 순수 비용 함수를 추가했다. 일반 입력·캐시 읽기·30분/12시간 쓰기는 서로 겹치지 않으며 추론은 출력에 포함하고 마지막에 나노달러로 올림한다. 기본 30분 예약 예제는 일반·캐시 읽기·쓰기 단가 중 가장 높은 단가를 사용한다. 미확인 모델·단가·쓰기 사용량은 거부한다. 공식 참조 https://developers.openai.com/api/docs/guides/prompt-caching .

중요 제한: 기존 승인 가격/예약 snapshot에는 캐시 쓰기 승인 단가·조건이 없고 기존 응답 근거에는 쓰기량이 영속 저장되지 않는다. 따라서 신규 계산 함수를 실제 기존 비용 예약·정산에 연결하거나 쓰기량을 0으로 가정하지 않았다. 실제 공식 토큰 계산 호출, 요청·키·요금 근거의 신뢰 가능한 묶음, 캐시 쓰기 사용량과 승인 단가의 영속 보존·정산, 출력 제한 도달 실제 응답 처리와 기존 정책 변경 경합·인증 정산 조회·외부 전송·runtime 안전 검증이 남는다. 추가 스키마가 필요한지 및 최소 변경안은 별도 확인이 필요하다. 실제 유료 전송·운영 실행권·budgetEnforcementReady·고객 AI 가용성 차단을 유지한다. 본 단계는 IN_PROGRESS이며 ADMIN-3 미완료 항목도 유지한다.

관련 단위/모의 24건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 실제 공식 토큰 계산 API 또는 생성 API 호출과 비용 발생은 없다.

### LANG-5A-1D-ADMIN-4B — 캐시 과금·기존 비용 모듈 (IN_PROGRESS)

공식 Responses 캐시 사양은 `prompt_cache_options.ttl`의 기본 30분과 12시간 설정을 구분하고 개별 breakpoint가 TTL을 덮어쓸 수 있다. 지원 모델 응답의 `usage.input_tokens_details`는 캐시 읽기, 쓰기 합계와 30분·12시간 쓰기 분리값을 제공하며 서로 중복하지 않는다. 두 초기 Luna 모델의 기본 30분 쓰기는 일반 입력의 1.25배, 12시간은 2.5배다. 참조 https://developers.openai.com/api/docs/guides/prompt-caching . 모의 토큰 사전 검사에서 텍스트 전용 요청에 30분을 명시하고 중첩 설정을 동결해 12시간 breakpoint를 받지 않도록 했다. 이는 실제 provider 전송 구현이 아니다.

기존 `ai_cost_reservations`에는 승인된 쓰기 단가/조건 snapshot이 없고 `ai_dispatch_requests`에는 쓰기 토큰이 없어 실제 예약과 복구 정산을 안전하게 완성할 수 없다. 기존 공통 예약에 관리자 캐시 쓰기 단가 근거가 없는 실제 Luna 모델 예약 차단을 연결했고, 기존 응답 근거와 정산에도 해당 관리자 모델의 쓰기 근거 미보유 시 UNKNOWN 보존을 연결했다. 이미 SETTLED인 기존 내역은 중복 조회 시 그대로 보존한다. 테스트 외 관리자 예약도 승인 근거가 준비될 때까지 차단한다. 합성 테스트 모델의 기존 검증은 유지하며 실제 provider와 운영 실행권은 차단된 상태다.

필요 최소 확장안: `ai_model_prices`에 관리자가 승인한 30분 쓰기 단가·조건을 NULL 허용으로 추가하고 `ai_cost_reservations`에 예약 당시 쓰기 단가·조건 snapshot, `ai_dispatch_requests`에 실제 쓰기량 및 12시간 여부/분리 근거를 NULL 허용으로 보존한다. 9자리 입력 단가에 1.25를 곱하면 소수 11자리가 필요하므로 쓰기 단가 정밀도는 이를 보존해야 한다. 승인 서비스·fingerprint·중복 비교·원자 정산·별도 프로세스 복구와 구 버전 NULL 처리까지 같은 변경에서 검증해야 한다. 71·72 및 과거 행은 임의 보정하지 않는다. 이번에는 이 확장 전체와 운영 적용 안전성을 검증하지 못해 DB 스키마/데이터를 변경하지 않았다.

TEST DB 합성 관리자 기존 예약→모의 provider→정산 회귀와 데이터 정리·보호 해시 일치; 실제 Luna 가격/사용량 근거를 통한 신규 정산과 복구는 미검증이다. 예약 거부 및 근거 미확인 UNKNOWN 단위 검증을 포함한 관련 단위/모의 29건, TypeScript·변경 파일 ESLint 통과. 실제 공식 토큰 계산·생성 요청 없음. 토큰 계산 콜백은 테스트 환경에서만 신뢰하며 실제 서버 인증/공식 API 출처 연결은 미완료다. 기존 정책 변경 경합·인증 정산 조회·외부 전송·runtime 안전 검증 및 ADMIN-4A의 미완료 항목을 유지한다. 본 단계는 IN_PROGRESS다.


### LANG-5A-1D-ADMIN-4C — 캐시 쓰기 비용 예약·정산 (IN_PROGRESS)

가격과 예약 테이블에 30분 캐시 쓰기 승인 단가와 조건, 응답 근거에 30분 및 12시간 쓰기 토큰을 NULL 허용으로 추가했다. 승인 단가와 조건은 예약 당시 스냅샷으로 보존하고, 최대 입력 단가로 예약하며, 읽기·쓰기·일반 입력·출력을 중복 없이 정산한다. 쓰기 근거 누락과 12시간 쓰기는 UNKNOWN으로 보호한다. 이전 NULL과 71·72는 임의 변경하지 않았다.

TEST와 운영 MariaDB 10.11.18에서 세 ALTER 모두 INSTANT, LOCK=NONE 및 잠금 대기 5초로 완료했다. 기존 열 데이터 해시 전후 일치, 새 값 NULL, TEST·운영 열 구조 일치. TEST에서 실제 가격 승인·예약·모의 provider·정산 및 별도 연결의 근거 기반 복구 정산을 확인했다. 보호 데이터 해시 일치, 합성 잔존 0건. 관련 단위·모의 41건, TypeScript, ESLint, git diff --check 통과. 실제 OpenAI 호출 없음. 실제 토큰 계산 신뢰 경계, 정책 경합, 인증 정산 조회, 전송 경계 및 runtime 안전 검증은 미완료다.

### LANG-5A-1D-FINAL — 실제 API 연결 및 공통 모듈 (IN_PROGRESS)

공식 입력 토큰 계산과 Responses 요청 형식 및 캐시 사용량 변환을 TEST 전용 관리자 실행·예약·근거·정산 흐름에 모의 HTTP로 연결했다. 실제 HTTP 전송은 고정 차단되어 있고 운영 실행 경로 및 실제 키와 연결되지 않았다. 불완전 응답은 결과를 반환하지 않으며 사용량 누락은 미확정으로 보호한다. 관련 단위·모의 24건, TypeScript 및 ESLint 통과. TEST DB 합성 인증·임시 설정·모의 응답으로 정산과 중복 호출 방지 확인, 합성 잔존 0건 및 보호 해시 일치. 실제 API 호출 없음. 실제 토큰 계산 신뢰 경계, 실제 정책 경합, 인증 정산 조회, 전송 경계, 브라우저·HTTPS·runtime 검증은 미완료다.

### LANG-5B — ADM AI 설정 및 비용 관리 (IN_PROGRESS)

기존 최고관리자 AI 설정 화면과 고객 설정 저장·revision을 유지하고 API 키 관리 연결 및 관리자 공통 설정·선택 모델 조회를 추가했다. 실제 실행은 차단 상태로 명시한다. 서울 기준 이번 달의 실제 USD 예산 테이블에서 전체·관리자·고객 정산액, 예약/미확정 잔액, 설정 한도와 발송 시도 수를 구분하여 읽는다. 기존 원화 설정은 실제 USD 예약 한도와 별개임을 명시한다. TEST DB 읽기 전용 조회 통과, 외부 호출 0건. OpenAI Costs의 프로젝트 범위 요청 및 모의 응답 검증을 추가했으나 관리자 API 키 보관·실제 서버 조회·프로젝트 일치 확인은 구현하지 않았으므로 조회 전으로 표시한다. 환율 근거가 없어 원화 환산은 제공하지 않는다.

미완료: 관리자 설명·번역 독립 ON/OFF 및 설정 저장, 실제 USD 월간 예산 설정, 고객별 이용 횟수 저장, OpenAI 관리자 키 관리·실제 조회 및 내부 집계와 동일 범위 비교. 현재 고객 횟수는 기존 입구·테이블별 설정이며 개인별 차감이 아니다. 실제 브라우저 및 HTTPS 권한 시험은 미검증이다. 기존 실행 차단 및 고객 가용성 false, 이전 AI 안전 미완료 사항을 유지한다. 관련 단위 테스트 8건, TypeScript, 변경 파일 ESLint, git diff --check 통과.


### LANG-5B-1 — ADM AI 설정 및 비용 관리 (IN_PROGRESS)

기존 AI 설정 저장소와 revision을 재사용하여 고객별 메뉴도우미·통역 횟수와 표시 환율을 NULL 허용 설정으로 추가했다. 기존 입구·테이블별 제한 및 값은 보존하며 고객별 차감은 연결하지 않았다. 관리자 설명·번역 개별 ON/OFF를 추가하고 기존 관리자 공통 OFF 및 비용 문맥 검사에 연결했다. 설정이 없는 기존 상태는 기존 공통 설정을 상속한다. 실제 운영 설정은 변경하지 않았다.

기존 USD 예산 기간 테이블의 전체·관리자·고객 월 한도를 기존 예약 서비스가 읽는 값으로 편집하도록 연결했다. 순서대로 행을 잠그고 revision을 확인하며 정산액과 예약액의 합보다 작은 한도를 거부하고 기존 요청별 상한과 내역을 보존한다. 설정 화면의 기존 원화 한도 입력은 숨겼으며 저장 값은 보존한다. 관리자가 지정한 정수 원/USD 환율은 USD 정산액·예산을 변경하지 않고 예상 원화 표시만 계산한다. 환율 미설정 시 USD만 표시한다.

관련 설정·권한 문맥·예산 검증·Costs 모의 모델 단위 시험 10건, TypeScript 및 변경 파일 ESLint 통과. 설정 저장 및 예산 수정의 실제 TEST DB 통합 시험과 실제 브라우저·HTTPS 검증은 미실시. 기존 관리자 모델 선택 변경, 별도의 OpenAI 비용 조회용 관리자 키 등록·변경·삭제, 실제 Costs 서버 조회 및 실패 시 마지막 정상 결과 보존·동일 프로젝트 비교는 미완료다. OpenAI 실제 조회는 실행하지 않았으며 기존 조회 전 상태를 유지한다. 운영 실행권과 유료 호출, budgetEnforcementReady 및 고객 AI 가용성 차단 유지. 후속 외국어 통합 관리 착수는 가능하나 본 단계는 완료가 아니다.


### LANG-5B-1 후속 — 관리자 모델과 비용 조회 키 (IN_PROGRESS)

관리자 설명 생성과 번역 모델 선택을 기존 AI 설정 화면·revision 저장에 연결했다. 변경할 모델은 현재 API 키 세대와 관리자 목적의 기존 모델·가격 정책을 서버에서 확인하며 기존 선택값은 보존한다. 비용 조회 전용 관리자 키와 프로젝트 ID는 생성 API 키와 별도의 system_settings 항목에 기존 AES-GCM 암호화 방식으로 저장·교체·삭제하며, 최고관리자 재인증 및 동일 출처 보안 검사를 사용한다. 키 원문은 응답이나 로그에 포함하지 않는다.

TDK_POS_TEST 연결별 임시 테이블에서 설정·관리자 ON/OFF·고객 제한·환율 저장과 재조회, USD 예산 저장, 합성 키 암호화·삭제 및 revision 충돌을 확인했다. 실제 설정·예산·모델·가격·감사 테이블 전후 해시 일치, 임시 테이블은 연결 종료 시 제거. 실제 OpenAI 요청 0건. Costs HTTP 모의 응답 및 프로젝트·기간·통화 검증과 인증정보 API의 모의 권한 검사를 포함해 관련 단위·모의 13건 통과. TypeScript 및 변경 파일 ESLint 통과.

실제 OpenAI 비용 조회 호출은 별도 승인 전 차단되어 화면 버튼도 비활성이다. Costs 모의 transport는 화면과 운영 조회 경로에 연결되지 않았고, 실패 전 마지막 정상 조회 기록 보존과 같은 프로젝트·기간의 내부 정산 비교는 미완료다. 기존 예약에는 OpenAI 프로젝트 귀속 정보가 없으므로 임의로 동일 프로젝트 비용이라고 판단하지 않는다. 관리자 모델 선택 변경의 실제 TEST DB 정책 통합 및 브라우저·HTTPS 권한 검증은 미실시다. 실제 유료 실행권·budgetEnforcementReady·고객 가용성 차단은 그대로 유지한다. 독립적인 외국어 관리 개발은 가능하지만 이 단계는 완료가 아니다.


### LANG-5B-2 — OpenAI 비용 조회 화면 연결 (IN_PROGRESS)

기존 AI 비용 화면의 조회 버튼을 최고관리자·재인증·동일 출처 서버 경로에 연결했다. 실제 외부 조회는 승인 전 계속 차단하며 TEST 전용 합성 키와 모의 HTTP만 허용한다. 동일 프로젝트와 서울 월 기준으로 마지막 성공 금액·시각과 최신 시도 상태를 기존 system_settings에 저장한다. 실패 시 이전 성공 결과를 유지하고, 프로젝트 또는 월이 달라지면 이전 결과를 표시하지 않는다. 동시 요청의 최신 시도 및 키 revision을 확인하여 오래된 결과가 새 결과를 덮어쓰지 않도록 한다. 정산액은 변경하지 않으며 기존 내부 예약에 프로젝트 귀속 근거가 없어 차이는 비교 불가로 표시한다.

TDK_POS_TEST 연결별 임시 테이블에서 합성 설정·예산·키 저장 및 모의 조회 성공, 실패 후 마지막 성공 보존, 프로젝트 변경 후 숨김, revision 충돌을 확인했다. 실제 보호 테이블 해시 일치, 임시 테이블은 연결 종료 시 제거, 실제 외부 API 0건. 모의 라우트 권한 및 기간·통화·프로젝트 검증 등 관련 단위·모의 14건, TypeScript 및 변경 파일 ESLint 통과. 실제 ADM 브라우저·HTTPS, 공식 API의 실제 날짜 버킷·페이지 형식 및 운영 조회는 미검증이다. 실제 OpenAI 호출 경로는 별도 사용자 승인 전 계속 차단하며 운영 AI 유료 실행권과 고객 AI 가용성 및 budgetEnforcementReady false를 유지한다. 고객별 횟수 차감은 고객 AI 단계에서 연결한다. 독립적인 외국어 통합 관리 개발은 가능하다.


### LANG-6A — ADM 외국어 통합 관리 (IN_PROGRESS)

ADM에 외국어 관리와 메뉴 및 음식·매장 정보·이용 안내·자주 묻는 질문을 추가했다. 기존 한국어 관리 화면과 데이터를 유지하고 기존 메뉴·분류·옵션·원산지 및 안내 정보 원문을 조회한다. 메뉴 상세 설명과 안내 정보는 별도 외국인용 한국어 원문을 저장하며 빈 원문은 기존 한국어 원문으로 fallback한다. FAQ 질문과 답변을 별도 관리한다. 네 언어는 기존 원문 해시와 수동 번역 저장 구조를 재사용하며 미번역·완료·원문 변경 및 이전 출처 미확인 상태를 표시한다. 기존 QR은 원문 해시가 일치하는 번역만 사용한다. 메뉴 번역의 수동 수정 충돌을 기존 값 비교로 방지하고 안내 정보 원문·번역 revision 검사를 유지한다.

TDK_POS_TEST에서 합성 메뉴·분류·옵션·원산지의 네 언어 저장과 QR 반영, 수동 번역 충돌, 합성 안내 네 종류의 외국인용 원문·네 언어 저장 및 revision 충돌을 검증했다. 두 시험 모두 합성 잔존 0건, 보호 데이터 해시 일치. 관리자 인증 및 동일 출처 검사는 모의 라우트 시험, 관련 단위·모의 16건 통과. TypeScript와 변경 파일 ESLint, git diff --check 통과. 신규 스키마와 실제 OpenAI 호출 없음. 실제 ADM·QR 브라우저, 모바일, 실제 관리자 인증·HTTPS 및 새 관리 API 전체의 실제 HTTP 흐름은 미검증이다. 기존 AI 운영 차단과 LANG-5B-2 미완료 상태를 유지한다.


### LANG-6A-REORG — ADM 안내 정보 관리 통합 (IN_PROGRESS)

기존 메뉴설명의 QR 간단·상세설명과 원산지는 qr_menu_descriptions, 외국인용 한국어 설명은 menu_localization_sources, AI 음식 안내는 ai_knowledge_entries에 저장되어 용도가 서로 다르다. 메뉴 수정 팝업과 메뉴설명의 외국인용 설명은 같은 menu_localization_sources를 사용한다. 기존 데이터를 이동·통합하거나 덮어쓰지 않았다.

안내 정보 관리 메뉴를 추가하고 메뉴 및 음식 화면에 기존 메뉴 검색·목록·QR 설명·원산지 편집과 QR 미리보기, 해당 메뉴의 AI 음식 안내를 연결했다. 한국어 및 네 외국어 탭에서 기존 번역 API를 사용한다. 매장 정보·이용 안내·FAQ는 기존 한국어·외국인용 원문 편집 및 사용 토글에 네 언어 번역 탭을 연결하고 FAQ 질문·답변을 구분한다. 메뉴 수정 팝업과 기존 메뉴설명 화면의 중복 외국인용 설명 입력은 제거하고 통합 메뉴에서 편집한다. 메뉴 저장 시 번역용 설명 필드를 보내지 않아 기존 데이터가 유지된다.

미완료: 기존 외국어 관리의 분류·옵션·구조화 원산지 번역 전체가 새 메뉴별 화면에 아직 연결되지 않았다. 기존 FOOD 검증과 DB 제약은 메뉴 ID를 필수로 하므로 메뉴에 속하지 않는 공통 음식 안내는 안전하게 생성·수정할 수 없다. 기존 안내 API에는 삭제 경로가 없어 삭제 기능도 확인·구현되지 않았다. 위 기능이 완전히 대체되지 않았으므로 기존 메뉴설명·AI 안내 정보·외국어 관리 메뉴는 제거하지 않았다. 실제 브라우저·모바일·QR·인증 HTTPS 흐름은 미검증이다. 자동·일괄 AI 번역은 구현하지 않았다.

관련 단위·모의 26건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 이전 LANG-6A TEST DB 합성 번역·QR 반영 및 보호 데이터 검증을 재사용했으며 이번 작업의 TEST DB 쓰기 및 운영 DB 변경, 실제 OpenAI 호출은 없다. 운영 AI와 고객 AI 차단 유지.


LANG-6A-REORG 추가: 선택 메뉴에 연결된 분류·옵션 그룹·옵션 및 구조화 원산지 번역을 네 언어 탭에 추가했다. 기존 MENU·CATEGORY·GROUP·OPTION·ORIGIN 번역 저장소와 메뉴-옵션 관계를 그대로 사용한다. 실제 TDK_POS_TEST를 읽기 전용으로 조회하여 기존 메뉴·분류·옵션 수와 메뉴-옵션 그룹 연결의 API 반환을 확인했다. 인증은 모의이며 실제 화면 확인은 아니다. 기존 통합 메뉴의 공통 음식 안내 및 안내 삭제 미완료는 그대로이며, 이전 메뉴는 대체 검증 전까지 보존한다. 언어별 미저장 번역 입력은 탭 변경 시 유지하고 항목 변경이나 한국어 저장 시 미저장 번역을 경고한다.


추가 검증: QR 서술형 원산지가 NULL이고 구조화 원산지가 있는 메뉴에서 다른 설명만 저장할 때 구조화 내용을 서술형 열에 자동 복사하지 않도록 보완했다. TEST DB 연결별 임시 테이블과 모의 인증을 이용한 실제 저장 경로에서 기존 NULL 보존과 원산지 직접 수정 모두 통과했고 실제 메뉴·설명·원산지 테이블 해시가 일치했다. 관련 단위·모의 검사는 추가 원산지 시험을 포함하여 27건 통과했다. 이번 TEST 쓰기는 연결별 임시 테이블만 사용했다.


### LANG-6A-REORG-FINAL — 안내 정보 메뉴 정리 (구현 완료 / 현장 검증 대기)

ADM 탐색에서 기존 메뉴설명, AI 안내 정보, 외국어 관리 메뉴를 제거하고 안내 정보 관리의 메뉴 및 음식·매장 정보·이용 안내·자주 묻는 질문으로 통일했다. 기존 페이지·공통 컴포넌트·API는 삭제하지 않았다. 메뉴에 연결되지 않은 분류·옵션은 메뉴 및 음식의 별도 항목에서 편집할 수 있다. 공통 음식 안내는 기존 이용 안내에서 관리하고, 삭제 기능이나 데이터 변환 없이 ON/OFF를 사용한다. 기존 FOOD와 메뉴 연결, 한국어와 번역 저장소는 보존한다.

기존 일반 ADM 직원의 외국어 편집 권한은 유지하고 메뉴 한국어 QR 설명은 기존 메뉴 관리 권한을 검사한다. 기존 메뉴 저장은 외국인용 원문 필드를 생략하므로 기존 설명과 번역 행을 초기화하지 않는다. QR 미리보기와 원문 해시·revision 및 수동 번역 보호를 재사용한다. TDK_POS_TEST 읽기 전용 API에서 메뉴·분류·옵션 연결을 확인했고, 별도 롤백 합성 트랜잭션으로 매장·음식·이용·FAQ의 저장·조회·ON/OFF를 확인했다. 시험 직원·안내·감사 잔존 0건. 기존 합성 원산지 보존 및 QR 번역 회귀 결과도 유지한다. 새 연동 API의 실제 최고관리자 세션 및 전체 ADM·QR 브라우저·모바일·HTTPS는 미검증이다. 관련 단위·모의 시험 29건, TypeScript 및 변경 파일 ESLint 통과.

다음 우선순위는 ADM 최상위 독립 메뉴의 웹툰 관리다. 이후 안내 정보와 웹툰 자동 번역은 기존 공통 AI 번역 모듈을 사용한다. 이번 작업에서 웹툰 또는 실제 AI 호출은 개발·실행하지 않았다. LANG-5B-2 및 기존 AI 안전 미검증 항목은 그대로 유지한다.


### LANG-6A-REORG-2 — QR 번역과 AI 안내 분리 (구현 완료 / 현장 검증 대기)

ADM 메뉴를 메뉴 → 메뉴 관리·메뉴설명과 AI 안내 정보 → 매장 정보·음식 안내·이용 안내·자주 묻는 질문으로 재편했다. 기존 안내 정보 관리 및 외국어 관리 화면 주소는 각 새 화면으로 연결하며 중복 외국어 메뉴를 추가하지 않았다. 일반 ADM 직원의 기존 메뉴 번역 접근은 보존하고 QR 한국어 운영 정보는 기존 메뉴 관리 권한을 유지한다.

메뉴설명은 기존 QR 미리보기, 한글·네 외국어 탭, 메뉴·분류·옵션·원산지 번역 및 외국인용 한국어 설명을 재사용하며 AI 음식 안내 입력과 번역을 분리했다. AI 안내는 한국어 등록·수정과 ON/OFF만 표시하고 공통 음식 안내는 이용 안내에서 관리한다. 기존 AI 안내의 외국인용 원문과 번역본은 삭제하지 않고 한국어 저장 요청에도 포함하지 않는다. AI 안내 사전 번역은 화면과 향후 자동 번역 범위에서 제외하며, 향후 고객 AI가 한국어 정보를 참고해 고객 언어로 응답하도록 계획한다. 사전 번역 대상은 QR 메뉴 정보와 향후 웹툰 제목·자막·말풍선이다. 기존 번역 내부 모듈과 QR 다국어 문구는 보존한다.

TDK_POS_TEST 합성 AI 안내의 한국어 수정 후 기존 번역 원문·번역본 보존과 네 종류·네 언어 서비스 회귀를 확인했다. 합성 데이터·감사 잔존 0, 보호 해시 일치. 합성 QR 메뉴 네 언어 저장·원문 변경 감지·기존 데이터 보존 회귀도 통과했고 합성 잔존 0, 보호 데이터 변경 없음. 관련 단위·모의 31건, TypeScript 및 변경 파일 ESLint 통과. 실제 ADM·QR 브라우저, 모바일 및 실제 HTTPS 세션은 미검증이다. 운영 DB·스키마 변경 및 실제 OpenAI 호출 없음, 기존 운영 AI·고객 AI 차단 유지. 다음 작업은 ADM 최상위 독립 메뉴의 웹툰 관리이며 이번에는 시작하지 않았다. LANG-5B-2와 기존 AI 안전 미검증 상태는 그대로 유지한다.

### LANG-6A-REORG-3 — 외국인용 공통 번역 원문 (IN_PROGRESS)

메뉴설명에 외국인용 원문 탭을 추가하고 한국어 간단·상세설명 복사와 독립 저장을 연결했다. 네 언어는 각 설명의 공통 원문을 사용하며 미입력 시 각각 국내 QR 설명으로 대체한다. 기존 상세 원문을 그대로 보존하고 짧은 원문은 별도 NULL 허용 컬럼에 저장한다. 번역별 원문 해시와 revision을 재사용해 간단 원문 변경 시 해당 번역만 원문 변경 처리하고 수동 번역 및 한국어 QR 내용을 보존한다. 원문과 번역의 저장은 기존 충돌 검사를 유지하도록 개별 요청으로 처리한다.

사용자 승인으로 TDK_POS_TEST MariaDB 10.11.18에만 `menu_localization_sources.foreign_korean_short_description TEXT NULL`을 INSTANT·5초 잠금 대기로 추가했다. 기존 원문 행 0건, 이전 컬럼 데이터 해시 일치. 운영 DB에는 적용하지 않았다. 기존 운영 스키마에서 컬럼이 없으면 간단 원문 입력을 비활성화하고 기존 QR 간단설명을 사용한다. Drizzle의 기존 전체 선택이 미적용 DB에서도 동작하도록 새 컬럼은 호환성 검사 후 별도 SQL로 접근한다. 운영 반영 전 별도 운영 스키마 적용 및 확인이 필요하다.

TEST DB 합성 메뉴의 원문 저장·재조회, 4개 언어 번역, 간단 원문만 변경 시 상세 상태 보존, QR 번역 필터, 한국어 fallback, revision 충돌 및 국내 설명 보존을 확인했다. 기존 메뉴 번역 DB 통합 회귀도 통과했고 독립 연결에서 합성 데이터·감사 잔존 0, 보호 데이터 해시 일치. 관련 단위·모의 14건, TypeScript·변경 파일 ESLint 및 git diff --check 통과. 실제 ADM·QR 브라우저, 모바일 및 운영 DB 스키마 적용은 미검증이다. 실제 OpenAI 호출, 운영 AI 활성화, 배포 및 서버 재시작은 하지 않았다. 웹툰 개발은 시작하지 않았다.

### LANG-6A-REORG-4 — AI 안내 정보 게시판 (IN_PROGRESS)

1. 기존 종류·메뉴·알레르기 데이터와 권한을 분석하고 빈 분류 및 정렬을 저장하는 최소 구조를 확정한다. 2. 기존 안내를 보존하는 게시판 및 분류 저장을 구현한다. 3. TEST 검증 및 기존 권한·데이터 회귀를 확인한다. 4. 실제 검증 범위와 미완료 사항을 기록한다.

기존 STORE·FOOD·GUIDE·FAQ 행을 한 목록에서 최근 수정순으로 조회하며 분류와 제목·내용을 함께 검색한다. 신규 글은 메뉴 ID가 없는 기존 GUIDE 형태로 OFF를 기본으로 저장한다. 기존 글 수정은 종류, 메뉴 ID, 알레르기 상세, 번역 원문·번역본을 건드리지 않고 제목·내용·분류·사용 여부만 revision 검사 후 저장한다. FAQ 질문과 답변은 기존 제목·내용을 유지한다. 기존 주소는 단일 게시판으로 연결하며 ADM의 AI 안내 정보는 독립 메뉴로 변경했다. 로그인 및 동일 출처 검사를 유지한다.

빈 분류와 순서를 영속 저장하기 위해 ai_knowledge_categories 테이블 하나를 추가했다. 같은 이름은 DB 고유 제약으로 방지하고 분류명 변경은 해당 기존 행의 분류와 revision만 트랜잭션에서 변경한다. 분류 삭제 기능은 만들지 않았다. 기존 분류가 신규 등록된 경우 기존 글을 수정할 때 자동 등록한다. 기존 항목과 한국어·번역 데이터는 이관하거나 삭제하지 않았다.

TDK_POS_TEST 및 TDK_POS의 MariaDB 10.11.18에 신규 테이블만 생성하고 기존 안내 데이터 해시를 비교했다. 적용 당시 두 DB의 기존 안내 행은 각각 0건이었으며 기존 데이터 해시는 일치했다. 두 DB의 새 컬럼과 인덱스 일치. TEST 합성 데이터로 등록·조회·ON/OFF·분류 중복 및 변경·순서·revision 충돌·메뉴 없는 글과 기존 음식의 메뉴·알레르기 및 FAQ 보존, 기존 AI 안내 조회 호환을 확인했다. 합성 항목·직원·감사 잔존 0, 보호 데이터 해시 일치. 관련 단위·모의 20건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 실제 ADM 브라우저와 모바일 화면, 향후 고객 AI 응답 연결은 미검증이다. 실제 OpenAI 호출, AI 가용성 변경, 배포 및 서버 재시작은 하지 않았다. 웹툰 개발은 이번 작업에서 시작하지 않았다.

### LANG-6A-REORG-5 — QR 번역 조회 및 내부 항목 제외 (IN_PROGRESS)

1. 번역 저장·해시·QR 조회와 실행 환경, 내부 옵션 용도를 확인한다. 2. 필요한 범위를 수정하고 운영 DB 컬럼의 안전한 적용을 검증한다. 3. 합성 데이터 및 관련 회귀 검사를 수행하고 실제 검증 범위를 기록한다.

TEST와 운영 DB의 `menu_localization_entries`에 실제 저장된 행은 모두 0건이며, 기존 `menu_translations`의 영어 35건에도 설명은 0건이고 기존 `qr_menu_descriptions`의 외국어 행도 0건이다. 로컬 3000번 QR 메뉴 API는 no-store로 응답했지만 번역 항목이 0개였다. 로컬 API의 메뉴 33건은 TEST DB의 QR 표시 가능 메뉴 33건과 일치하나 서버 연결 DB와 사용자 저장 사례의 실제 경로는 이것만으로 확정하지 않았다. 따라서 신고된 개별 저장이 누락된 정확한 이유는 실제 인증 화면 재현 전까지 미확인이다. 코드에서 주문내역이 카탈로그를 최초 한 번만 조회하는 별도 갱신 결함을 발견해 언어 변경·화면 복귀·45초 주기로 재조회하게 했고 주문 화면도 언어 변경 시 재조회하며 늦은 응답의 덮어쓰기를 방지한다.

운영 `TDK_POS`의 `menu_localization_sources.foreign_korean_short_description` 누락을 확인하고 사용자 승인에 따라 MariaDB 10.11.18에서 5초 잠금 대기와 INSTANT/LOCK=NONE으로 NULL 허용 컬럼을 추가했다. TEST와 운영 스키마 일치, 기존 원문·번역·QR 설명 데이터의 건수와 해시 일치. 기존 데이터 수정·삭제 없음.

공통 번역 대상 목록에서 QR 추가메뉴 내부 그룹, SPACER/DIVIDER 및 그룹 안의 `QR 메뉴 추가` 연결 레코드를 제외한다. 연결된 실제 메뉴는 메뉴명 번역 대상으로 유지한다. 일반 옵션 그룹의 실제 고객 표시 항목은 동일한 이름이라도 유지한다. 아직 미번역 집계·자동 번역·일괄 번역은 구현되어 있지 않으며, 향후 공통 대상 목록을 재사용해야 한다. QR 여백·구분선 데이터와 배치 로직은 변경하지 않았다.

TEST DB의 합성 데이터와 실제 저장 서비스·관리자 API(인증 모의)·QR API 핸들러(카탈로그 모의)를 연결해 네 언어의 간단·상세 번역, 한국어 fallback, 독립 원문 변경 감지 및 내부 항목 제외, 실제 옵션과 연결 메뉴명 번역을 확인했다. TEST 실제 메뉴 관계 읽기 전용 검증, 관련 단위·모의 33건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. 합성 데이터 잔존 0, 보호 데이터 해시 일치. 실제 ADM/QR 브라우저 저장·표시, 실제 사용자 사례의 DB 연결 및 원인, 모바일 배치는 미검증이며 배포 후 확인이 필요하다. 실제 OpenAI 호출, AI 활성화, 서버 재시작 및 배포는 하지 않았다.

### LANG-6A-REORG-6 — 메뉴 번역 항목별 편집 (IN_PROGRESS)

1. 기존 저장·서식·분류 및 옵션 경로를 확인한다. 2. 메뉴 설명을 항목별 편집으로 전환하고 공통 분류·옵션 번역을 관리 화면에 연결한다. 3. 서식, 미저장 입력 보호 및 기존 QR 조회를 검증하고 결과를 기록한다.

기존 항목별 탭과 분류·옵션 관리 연결을 확인하고, 고객에게 표시되는 옵션 설명도 번역 대상에 포함했다. 기존 재료별 원산지 행을 메뉴 원산지의 번역 원문으로 사용할 수 있게 저장과 QR 조회의 해시 기준을 일치시켰으며 기존 개별 재료 번역 대체 경로를 유지했다. 번역 저장 중 입력 변경·메뉴 전환을 막고 페이지 이탈 시 미저장 내용을 경고한다. 기존 공통 저장 API와 충돌 검사를 사용하며 DB 구조 변경은 하지 않았다.

관련 단위·모의 검사 26건, TypeScript, 변경 파일 ESLint 및 git diff --check 통과. TDK_POS_TEST 합성 데이터 통합 검사에서 네 언어, 원문 변경, QR 조회와 내부 옵션 제외를 확인했고 보호 데이터 해시 일치 및 합성 데이터 잔존 0을 확인했다. 이 통합 검사는 관리자 인증과 QR 카탈로그를 모의하며, 이번에 추가한 옵션 설명 목록과 재료별 원산지 원문 경로의 실제 브라우저·DB 회귀는 별도로 확인하지 못했다. 실제 ADM·QR 브라우저, 모바일 배치와 실제 사용자 권한 세션은 미검증이므로 단계는 IN_PROGRESS로 유지한다. 실제 OpenAI 호출, AI 활성화, 운영 DB 변경, 배포, 서버 재시작, 커밋 및 푸시는 하지 않았다.

### OPTION-1 — 공통 옵션 독립 관리 및 메뉴 연결 (IN_PROGRESS)

1. IN_PROGRESS: 기존 옵션·번역·주문 스냅샷 및 연결 구조와 TEST DB 상태를 확인한다.
2. TODO: 기존 ID와 데이터를 보존하는 공통 옵션 관리·메뉴 연결 및 재실행 가능한 이전 방안을 구현한다.
3. TODO: 합성 데이터로 TEST DB 이전·재실행과 주문 보호, POS·HOS·KDS·QR 연동을 검증한다.
4. TODO: 검사 결과 및 운영 적용 상태, 미검증 사항을 기록한다. 운영 데이터 이전은 결과 보고 후 별도 승인한다.

분석 및 읽기 전용 TEST 조사: 기존 `modifier_groups`·`modifier_options`를 `menu_modifier_groups`로 연결하고 기본 선택값은 메뉴별 연결에 저장한다. TEST는 그룹 18개(추가메뉴 내부 그룹 5개), 연결 20개, 둘 이상의 메뉴에 연결된 그룹 1개, 옵션 130개, QR 설명이 있는 옵션 32개, 그룹·옵션 번역 0개, 대기 중인 테이블 QR 주문 1개다. 이는 조사 시점의 수치다. 운영 DB는 조회하거나 변경하지 않았다.

기존 `qr_description`은 고객 QR에 표시·번역되는 필드이므로 주방 전용 필드로 재해석하면 안 된다. 주문 선택명은 `qr_order_item_options`와 `order_item_options`에 기록되나 QR 승인 시 현재 옵션·메뉴 연결을 재검증하여 재구성한다. 현재 주문 스키마에는 독립된 주방 조리 설명 스냅샷이 없고, 주문 전송의 카탈로그 조회는 저장 트랜잭션 밖에서 이뤄진다. 기존 대기 주문 승인과 동시 수정의 원자성까지 보장하는 설계·구현이 선행돼야 한다.

동일 후보의 제목·순서·기본값·고객 설명·조리 설명·번역 및 원문 해시가 다르면 병합하지 않는 읽기 전용 비교 모델과 테스트를 추가했다. 단위 테스트 3건, 변경 파일 ESLint 및 git diff --check 통과. 이 모델은 아직 이전 작업에 연결하지 않았고 실제 옵션 통합이나 DB 스키마 변경은 수행하지 않았다. 옵션 관리 화면, 공통 연결, 안전한 이전, 주문 스냅샷과 POS·HOS·KDS·QR 통합 검증은 TODO다. 운영 적용·기존 데이터 이전·배포·서버 재시작·커밋·푸시는 하지 않았다.

### OPTION-2 — 공통 옵션 구현 및 주문 보호 (IN_PROGRESS)

1. IN_PROGRESS: 주문 전송·승인 경로에 스냅샷을 안전하게 저장하고 TEST에서 검증한다.
2. TODO: 옵션 관리 및 번역, 공유 옵션 연결과 메뉴별 기본값을 구현한다.
3. TODO: 이전 안전성 및 POS·HOS·KDS·QR 통합을 TEST 합성 데이터로 검증한다.
4. TODO: 운영 적용 상태 및 미검증 내용을 기록한다. 실제 대기 주문은 변경하지 않는다.

QR 테이블 주문 승인과 대기 주문 승인에서 이미 주문에 저장된 옵션명을 POS 주문 옵션에 전달하도록 수정했다. 옵션명이 저장되지 않은 과거 항목은 현재 이름을 조용히 채우지 않고 직원 확인 오류를 반환한다. 메뉴·옵션 연결과 가격 등 기존 재검증은 그대로이므로 연결이 제거되거나 옵션이 비활성화된 주문을 스냅샷만으로 승인하는 기능은 아직 구현되지 않았다. 옵션 제목·주방 설명은 기존 주문에 스냅샷이 없어 보호 기능이 미완성이며 전송·옵션 수정 동시성도 미검증이다.

TDK_POS_TEST에서 합성 메뉴·옵션의 이름을 변경한 후 승인용 POS 주문에 원래 이름이 저장되는 것을 하나의 트랜잭션으로 확인하고 롤백했다. 합성 메뉴 잔존 0, 기존 실제 대기 주문은 수정하지 않았다. 관련 단위 테스트 5건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 이번 TEST DB 스키마 변경 및 데이터 이전, 운영 DB 변경은 없다.

남은 작업: 스냅샷 구조 및 동시성 보호, 그룹·옵션 공통 관리/복제/번역과 메뉴 연결 및 기본값, 주방 설명 별도 저장·POS/HOS/KDS 표시, 안전한 이전 및 합성 데이터 통합·브라우저 검증. 전체 작업은 IN_PROGRESS이며 추가 진행 전 단계 완료로 표시하지 않는다. 실제 OpenAI 호출, AI 활성화, 배포, 서버 재시작, 커밋 및 푸시는 하지 않았다.

### OPTION-3 — 주문 옵션 스냅샷 보호 (IN_PROGRESS)

1. IN_PROGRESS: 저장 형식과 기존 주문 호환성을 구현하고 TEST DB에서 비파괴 스키마를 검증한다.
2. TODO: 주문 전송의 원자적 검증 및 승인 시 저장 스냅샷 사용을 연결한다.
3. TODO: POS·HOS·KDS·QR 및 옵션 변경·연결 해제·동시성 회귀를 합성 데이터로 검증한다.
4. TODO: TEST·운영 적용 현황과 미검증 사항을 기록한다.

TDK_POS_TEST에만 `modifier_options.kitchen_description`, `qr_order_item_options.option_snapshot_json`, `order_item_options.option_snapshot_json`을 NULL 허용으로 추가했다. MariaDB 10.11.18, 각 ALTER는 ALGORITHM=INSTANT/LOCK=NONE 및 5초 잠금 대기 제한을 사용했다. 변경 전후 기존 열의 건수·해시 일치, 스크립트 재실행 시 중복 추가 없음. 운영 DB에는 적용하지 않았다. 해당 컬럼을 사용하는 코드이므로 운영 스키마 적용 전 배포하면 안 된다.

선택 옵션의 그룹 ID, 옵션 ID, 제목, 문구, 고객 QR 설명, 별도 주방 설명, 금액과 그룹 선택 제약을 서버가 잠금 조회하고 스냅샷으로 저장하는 코드를 QR 테이블 주문 및 대기 주문 등록에 연결했다. QR 테이블 주문 승인에서는 완전한 스냅샷이 있으면 현재 연결·활성 상태 대신 저장된 옵션을 사용하고 POS 주문에 스냅샷을 전달한다. 대기 주문 수량만 수정할 때 같은 옵션 스냅샷을 유지하며 고객 조회에서 주방 스냅샷을 제거한다. KDS 주문 표시에는 저장된 주방 설명을 추가했다. 과거 미완전 스냅샷은 기존 검증 경로를 유지한다.

TEST DB 합성 옵션의 서버 캡처, 변경 감지, 비활성화·연결 해제 후 승인 계산 및 POS 옵션 스냅샷 저장을 트랜잭션 안에서 검증하고 롤백했으며 합성 메뉴 잔존 0이다. 고객 대기 주문 응답의 내부 주방 정보 제거 단위 테스트를 통과했다. 실제 QR 전송·승인 HTTP 전체 경로, POS·HOS·KDS·QR 브라우저와 독립 연결 동시성은 검증하지 않았다.

미완료: 고객이 선택한 시점의 옵션 구성과 전송 시점 사이 변경을 식별할 revision이 없으며, 미선택 그룹이나 옵션이 없는 주문에 대한 완전 스냅샷 표식도 없다. 대기 주문 수량 수정은 현재 카탈로그 검증을 먼저 하므로 옵션 연결이 없어진 경우 보존된 스냅샷이 있어도 실패할 수 있다. 과거 주문의 제목·조리 지시는 저장되지 않았으므로 복원하지 않았다. 전체 주문 경로 동시성 및 주문 수정·과거 주문 호환성의 완전한 보호를 아직 확인하지 못했으므로 OPTION-3은 IN_PROGRESS다. 실제 주문 데이터 일괄 수정·운영 DB 변경·배포·재시작·커밋·푸시는 하지 않았다.

### OPTION-3-FINAL — 옵션 변경 감지와 주문 보존 (IN_PROGRESS)

1. IN_PROGRESS: 기존 스냅샷·장바구니·승인 경로를 확인하고 선택 시점 버전과 빈 옵션 주문을 구현한다.
2. TODO: 수량 수정의 기존 스냅샷 보존 및 변경 옵션 재검증을 구현한다.
3. TODO: TEST 합성 주문, 독립 연결 동시성, 관련 테스트와 정적 검사를 수행한다.
4. TODO: 승인된 세 컬럼의 운영 적용 사전 확인 및 안전한 적용 결과를 기록한다.

메뉴별 옵션 구성의 HMAC 식별값을 고객 카탈로그에 제공하고 선택 시 장바구니에 보존한다. 주방 설명 원문은 고객에게 반환하지 않으며 기존 서버 ingress 비밀값에서 용도별 키를 파생한다. 새 주문 저장 트랜잭션에서 메뉴·옵션을 잠그고 식별값을 재검증하며 불일치 시 다국어 안내와 재조회로 처리한다. 제목·선택 문구·QR 설명·주방 설명·가격·선택 항목·활성 상태·기본값·연결 변경을 TEST 합성 데이터로 확인했다. 개발 환경에 ingress 비밀값이 없을 때는 프로세스 임시 키를 쓰므로 재시작 후 기존 장바구니는 다시 선택해야 한다.

옵션 없는 신규 주문과 불완전한 과거 주문 구분을 위해 `qr_order_items.option_snapshot_version`, `qr_wait_order_items.option_snapshot_version` NULL 허용 TINYINT를 TEST에 INSTANT/LOCK=NONE으로 추가하고 기존 열의 해시 일치와 재실행 안전성을 확인했다. 새 주문은 버전 1을 저장하고, 저장 당시 옵션이 없는 주문은 이후 새 옵션이 연결되어도 승인 계산에서 원래 빈 상태를 유지한다. 대기 주문 수량만 변경할 때 저장된 옵션 ID·이름·금액·스냅샷을 유지하는 경로를 추가했다. 옵션 변경은 현재 옵션을 잠금 검증하여 새 스냅샷을 저장한다. 직원 매운맛 변경과 주문 복사도 스냅샷을 갱신 또는 보존한다.

TDK_POS_TEST 합성 데이터와 로컬 실제 HTTP에서 주방 설명 변경 후 이전 버전 거부, 고객 주방 데이터 비노출, 신규 옵션 선택 시 스냅샷 갱신, 옵션 비활성화·연결 해제 후 수량 수정 및 연결 해제 옵션의 신규 주문 거부를 확인했다. 옵션 없는 주문의 버전과 후속 옵션 연결 후 승인 계산도 합성 데이터로 확인했다. 독립 DB 연결 두 개로 옵션 수정·연결 해제가 주문 스냅샷 잠금에서 대기하고, 변경 후 기존 버전이 거부되는 것을 확인했다. 서비스 수준 합성 승인에서는 POS 주문의 옵션명·주방 스냅샷을 확인했다. HTTP POS 승인 시도는 TEST의 당일 시작 준비금 미등록으로 기존 428 검증에 막혀 실제 승인·KDS·고객 주문내역 전체 HTTP 및 HOS/브라우저 연속 흐름은 미검증이다. 테스트 중 합성 신뢰 토큰 정리의 열 이름 오류가 발생했으나 특정 합성 식별자만 재확인해 정리했고 합성 메뉴·직원·대기 주문·이벤트·감사 잔존 0을 확인했다. 기존 실제 대기 주문과 영업 설정은 변경하지 않았다.

사용자가 승인한 운영 컬럼 세 개 `modifier_options.kitchen_description`, `qr_order_item_options.option_snapshot_json`, `order_item_options.option_snapshot_json`만 TEST·운영 동일 MariaDB 10.11.18/InnoDB 및 기존 스키마 호환성 확인 후 5초 잠금 대기, INSTANT/LOCK=NONE으로 운영에 추가했다. 기존 데이터 건수와 해시 일치, 신규 컬럼 NULL, 후속 스키마 재확인 일치. 위 추가 버전 표시 컬럼 두 개는 TEST에만 있으며 운영 적용은 승인 범위에 포함되지 않아 미적용이다. 따라서 현재 코드를 운영에 배포하기 전 별도의 운영 컬럼 적용이 필요하다. 실제 OpenAI 호출, AI 활성화, NAS 배포, 운영 서버 재시작, 커밋 및 푸시는 하지 않았다.

관련 단위·모의 39건, 독립 연결 동시성 및 실제 QR 대기 HTTP 합성 검증, TypeScript, 변경 파일 ESLint, git diff --check 통과. POS 승인 전체 HTTP 및 실제 HOS·KDS·QR 브라우저 연동은 위 사유로 미검증이므로 OPTION-3-FINAL은 IN_PROGRESS를 유지한다.

### ADM 옵션 삭제 (IN_PROGRESS)

1. PASS: 주문 참조와 동시 연결 보호를 확인하고 삭제 상태를 설계한다.
2. PASS: 연결 없는 옵션의 논리 삭제, 서버 검증 및 확인 화면을 구현한다.
3. IN_PROGRESS: TEST DB 및 실제 화면에서 삭제·주문 보존을 검증한다.

2026-12-15: TDK_POS_TEST modifier_groups에 NULL 허용 deleted_at을 INSTANT/LOCK=NONE으로 추가했다. 기존 18행의 기존 열 해시와 건수 일치, 기존 데이터 변경 없음. 운영 DB에는 추가하지 않았으며 운영 적용 전 코드 배포는 불가하다. 옵션 그룹과 선택지 및 번역 행은 유지하고 그룹만 논리 삭제하여 과거 옵션 ID 참조와 조리 데이터를 보존한다. 삭제 시 그룹 행 잠금과 메뉴 연결 확인을 같은 트랜잭션에서 수행하며 메뉴 연결 저장도 그룹을 잠그고 삭제 여부를 확인한다. 관리 목록과 번역 대상에서 삭제 옵션을 제외하고 직접 번역 요청도 거부한다. 메뉴 선택은 관리 목록을 사용하고 신규 주문은 사용 중인 그룹만 조회한다.

### OPTION-DELETE-FINAL (PASS)

1. PASS: 복제 버튼만 제거하고 기존 로직을 보존한다.
2. PASS: TEST·운영 스키마와 서버를 확인하고 승인된 컬럼만 비파괴 적용한다.
3. PASS: TEST 합성 데이터 및 브라우저로 삭제와 주문 데이터 보존을 확인한다.
4. PASS: 정적 검사와 결과 및 미검증 사항을 기록한다.

2026-12-15: 옵션 상세의 복제 버튼을 제거하고 기존 복제 처리와 API는 유지했다. TEST와 운영은 동일 MariaDB 10.11.18/InnoDB이며 modifier_groups 기존 컬럼 정의가 일치함을 확인했다. 승인받은 deleted_at DATETIME NULL 한 컬럼을 운영에 5초 잠금 대기, INSTANT/LOCK=NONE으로 추가했다. 기존 17행의 기존 열 해시·건수 일치, 신규 컬럼 NULL, TEST와 전체 컬럼 정의 일치. 재실행 시 중복 추가 없이 확인했다. 기존 메뉴·옵션 데이터나 연결은 변경하지 않았다.

TEST DB와 별도 개발 서버의 실제 Chrome에서 복제 버튼 부재, 연결된 옵션 삭제 차단, 미연결 옵션의 확인창 관리명·메뉴 수·취소·삭제, 목록 제거 및 갱신을 확인했다. 두 독립 DB 연결에서 삭제와 재연결 경쟁을 양쪽 순서로 확인했으며 삭제 옵션 목록·번역 제외와 재연결 거부도 통과했다. 합성 대기 주문 스냅샷 및 승인 주문의 KDS 옵션 조회 결과는 삭제 전후 일치했고 조리 설명이 보존됐다. 실제 KDS 화면 전체 연속 흐름은 검증하지 않았다. 합성 데이터와 분리 서버·임시 복사본을 정리했다. 최초 브라우저 시험은 페이지 hydration 전에 한 번 클릭한 시험 코드 때문에 시간 초과했고, 준비될 때까지 클릭을 재시도하도록 고친 후 통과했다. 기존 3000 서버는 변경하거나 재시작하지 않았다.

공통 옵션 등록·수정·복제·번역 복사 회귀, 주문 스냅샷 및 동시성 통합 테스트, TypeScript, 관련 ESLint, git diff --check 통과. 실제 OpenAI 호출, NAS 배포, 운영 서버 재시작, 커밋·푸시는 하지 않았다.

TEST DB 합성 데이터로 사용 OFF 메뉴 연결 차단, 이름 없는 미연결 옵션 삭제, 선택지 ID·주방 설명 보존, 삭제 후 재연결 차단을 확인하고 롤백했다. 두 독립 연결에서 삭제와 메뉴 연결을 양쪽 순서로 실행해 잠금 대기 후 한쪽이 거부되는 것을 확인하고 합성 데이터를 정리했다. 공통 옵션 등록·수정·복제 및 번역 복사 회귀, 주문 옵션 스냅샷 통합 테스트, 관련 단위 테스트 7건, TypeScript, 관련 ESLint, git diff --check 통과. 실제 브라우저에서 삭제 확인창과 목록 갱신, 삭제 전후 실제 대기·승인 주문 및 KDS 전체 흐름은 검증하지 않았다. 기존 주문 옵션 행과 스냅샷은 삭제하지 않지만 해당 전체 흐름 검증 전 완료로 표시하지 않는다. 운영 데이터 정리·운영 DB 변경·배포는 하지 않았다.

### OPTION-4 — ADM 공통 옵션 관리 및 메뉴 연결 (IN_PROGRESS)

OPTION-4-FINAL (IN_PROGRESS): 운영 관리 컬럼 두 개 적용 완료, 실제 브라우저 및 TEST 주문 검증 일부 완료. 기존 3000 개발 서버의 hydration 실패 근본 원인과 POS 승인 이후 전체 흐름은 미해결이다.

2026-12-15 OPTION-4-FINAL 결과: TEST와 운영은 같은 MariaDB 10.11.18/InnoDB이며 modifier_groups 기존 컬럼 정의가 일치함을 확인했다. 승인된 management_name VARCHAR(150) NULL, default_option_id BIGINT UNSIGNED NULL 두 컬럼을 운영에 각각 INSTANT/LOCK=NONE 및 5초 잠금 대기로 추가하고 기존 17행의 원래 컬럼 해시와 건수 보존, 추가값 NULL, TEST와 전체 컬럼 정의 일치를 확인했다. 재실행 시 중복 적용하지 않음을 확인했다. 주문 표시·스냅샷 컬럼과 운영 옵션 데이터·메뉴 연결은 수정하지 않았다.

브라우저: 기존 3000 개발 서버는 스크립트 HTTP 200에도 목록 버튼에 React 이벤트가 연결되지 않았고 동일 현상이 재현됐다. 정확한 원인은 미확정이다. 같은 소스와 TEST DB를 사용하는 별도 로컬 개발 서버에서는 실제 Chrome으로 목록·검색·기존 옵션 원문/선택지/QR·주방 설명·기본값 수정, 4개 언어 번역 저장, 복제, 신규 등록 및 사용 중지, 연결 메뉴 목록과 메뉴 팝업 옵션 OFF/ON·복제 옵션 선택·기본값 변경·저장 및 DB 재조회가 통과했다. 이 검증 중 기본 설정 저장 후 번역 패널이 이전 원문 해시를 보유하여 409가 나는 실제 오류를 발견해, 옵션 해시가 바뀌면 패널을 다시 불러오도록 수정한 뒤 재검증했다. 라면·사이드 분류별 독립 브라우저 저장과 메뉴 팝업 재진입은 미검증이다.

주문: TEST 합성 QR 대기 주문 HTTP의 오래된 옵션 거부, 고객 주방 정보 비노출, 옵션 변경·연결 해제 이후 수량 및 기존 스냅샷 보존 통과. 공통 옵션 복제 가격·번역·원본 충돌, 주문 스냅샷과 독립 DB 연결 동시성 테스트 통과. TEST 시작 준비금은 날짜별 공용 영업 상태이며 기존 대기 주문이 존재해 임시 등록을 안전하게 격리할 수 없었다. 기존 검사 우회나 영업 설정 변경은 하지 않았고 실제 POS 승인 HTTP, 승인 후 HOS·KDS·QR 전체 연속 흐름은 미검증이다. 각 합성 테스트는 자체 식별자의 메뉴·옵션·직원·주문·감사 잔존을 확인했고 분리 서버와 임시 소스·환경 복사본을 삭제했다. TypeScript, 관련 ESLint, git diff --check 통과. 운영 배포·서버 재시작·커밋·푸시는 하지 않았으며 전체 통합 검증이 끝나기 전 배포 적합성을 확정하지 않는다.

1. IN_PROGRESS: 승인된 주문 표시 컬럼 운영 적용을 확인하고 기존 옵션·메뉴 연결과 권한을 분석한다.
2. TODO: 기존 ID를 유지하는 공통 옵션 관리·번역 및 메뉴별 연결과 기본값을 구현한다.
3. TODO: TEST 합성 데이터로 공유·복제·기본값·주문 보호를 검증하고 정리한다.
4. TODO: 통합 검증 및 DB 적용 상태와 남은 사항을 기록한다.

2026-12-15 추가 확인 (IN_PROGRESS): 기존 ADM 공통 옵션 화면·API와 메뉴 연결의 TEST 합성 HTTP 등록·복제·공유·메뉴별 기본값·수정·연결 중 비활성화 방지 및 4개 언어 번역을 확인했다. 옵션 복제 시 추가 금액과 번역의 원문 해시·상태가 누락되는 문제를 수정했고, 원본 변경 충돌과 복제 데이터 보존을 TEST 트랜잭션 롤백 테스트로 확인했다. 기존 주문 스냅샷·독립 연결 동시성·QR 대기 주문 HTTP와 주방 정보 비노출 검증, 관련 단위 테스트 12건, TypeScript, 관련 ESLint 및 git diff --check 통과. 합성 HTTP 데이터 정리 검증 통과.

운영 주문 표시 컬럼 2개는 이미 존재하며 TEST와 정의가 일치했다. 별도로 공통 옵션 관리에 필요한 modifier_groups.management_name 및 default_option_id는 TEST에 존재하고 운영에는 없으므로 현재 코드를 운영에 배포할 수 없다. 두 관리 컬럼의 운영 적용은 이 기록 시점에 수행하지 않았다. 운영 옵션 데이터 일괄 변경·연결 이전도 수행하지 않았다. Chrome 실제 브라우저에서는 옵션 목록은 표시되나 React 이벤트 연결이 되지 않아 편집 화면 진입 검증 실패; 스크립트 응답은 HTTP 200이고 콘솔 예외는 관찰되지 않아 원인 미확정. POS 실제 승인 HTTP는 TEST 당일 시작 준비금 미등록으로 기존 검증에 차단되어 HOS·KDS·QR 전체 브라우저 흐름은 미검증이다. 실제 대기 주문과 영업 설정은 변경하지 않았다.

### ADM 옵션 외국어 번역 화면 간소화 (IN_PROGRESS)

1. PASS: 기존 언어별 번역 로드·저장 API 및 충돌 검사를 분석한다.
2. PASS: 네 언어별 박스와 언어 단위 저장 UI를 구현한다.
3. PASS: 언어별 저장 API 충돌 처리 및 기존 QR 표시 회귀를 검증한다.
4. PASS: 정적 검사와 결과를 기록한다.

언어별 단일 박스 안에 제목, 실제 선택 수량의 문구, 한국어 QR 설명이 있는 항목의 설명 번역을 배치한다. 네 언어 박스는 모바일 1열, 중간 화면 이상 2열이다. 기존 `/api/admin/localization`의 원문 해시와 expectedText 충돌 검사를 각 번역 저장에 재사용한다. 저장은 한 언어의 항목을 순서대로 처리하고 실패하면 성공으로 표시하지 않으며, 다른 언어 초안은 별도 상태로 보존한다. 테이블 변경 및 AI 자동 번역 연결은 없다.

변경 결과: 기존 반복형 TranslationPanel 렌더링을 옵션 관리 전용 언어별 편집기로 교체했다. 언어 박스는 영어·일본어·중국어 간체·번체 순서의 반응형 2열 배치이며 좁은 화면은 1열이다. 각 박스는 제목, 실제 선택 수량의 번역, 한국어 고객 QR 설명이 입력된 선택지의 설명 번역을 표시하고 상태는 미번역·원문 변경·기존 번역 확인 필요만 주황색으로 표시한다. 항목별 저장 대신 언어별 버튼 하나를 두었고 성공 메시지는 3초 후 지운다. 기존 localization GET/POST API의 원문 해시와 expectedText 충돌 검사를 재사용한다. 한 언어 내 항목을 순차 저장하므로 중간 오류는 성공 메시지 대신 저장된 항목 수와 오류를 표시하며, 재시도할 수 있도록 성공분의 기준 상태를 갱신하고 입력 초안은 유지한다. 다른 언어 데이터와 기존 QR 번역 행은 삭제하거나 수정하지 않는다.

검증: 기존 localization API 경계 및 상태 단위 테스트 10건, TypeScript, 관련 ESLint, git diff --check 통과. 기존 API 통합 테스트는 원문 해시 충돌 검사를 포함한다. 실제 옵션별 4언어 브라우저 상호작용/DB 재조회는 별도 실행하지 않았다. DB 변경 없음, AI 호출 없음.

### QR-LABEL-1 — 40×40mm 라벨 프린터 출력 규격 (COMPLETE; 실물 출력은 사용자 확인)

2026-12-15: 라벨 용지 페이지와 인쇄 미리보기를 40×40mm로 변경하고 QR 영역을 35×35mm로 설정했다. QR 이미지의 기존 정사각 비율 및 생성 시 Quiet Zone(여백 4모듈)은 유지한다. 인쇄용 `@page` 여백 0, html/body의 margin·padding 0 및 border-box를 적용하고, 배치별 40mm 페이지와 마지막 페이지의 후행 나눔 제거를 반영했다. 출력 순서·선택 수량과 QR별 1페이지 구성, A4 인쇄 경로, QR URL·식별자·API·DB는 유지했다. 인쇄 안내에는 Xprinter XP-TT437B, 40×40mm, 100%, 여백 없음을 표시한다.

검증: QR 라벨 모델 테스트 9/9, TypeScript `tsc --noEmit`, 대상 파일 ESLint, `git diff --check` 통과. Chrome headless PDF로 같은 출력 CSS 및 QR별 페이지 구조를 확인해 1·3·10개 입력이 각각 1·3·10페이지가 됨을 확인했다. Chrome PDF `MediaBox`는 39.878×39.878mm로 보고됐으며, CSS `@page` 선언은 40×40mm다(브라우저 PDF 변환 단위 반올림). QR 이미지 크기 35×35mm, 흰색 Quiet Zone(4모듈), 정사각 비율/`object-fit:contain`을 source 및 생성 테스트에서 확인했다. A4 인쇄 경로와 `window.print()` 단일 호출 흐름은 변경하지 않았다. 실제 XP-TT437B 인쇄 및 스캔, 드라이버에서의 페이지 크기/여백 설정은 사용자가 확인한다. 운영 배포·서버 재시작은 하지 않았다. `git diff --check`는 통과했으며, 작업 트리에 있던 무관한 변경 파일들에 대해 LF/CRLF 주의 메시지만 출력됐다.

### QR-LABEL-2 — 라벨 QR 크기 직접 설정 (PASS)

1. PASS: QR 라벨 UI, 미리보기/인쇄 공통 artwork, `@page` 모델 및 단위 테스트를 확인한다. Next.js 16 Client Component 지침을 읽고 `useSyncExternalStore`로 SSR 기본값과 브라우저 저장값을 동기화한다.
2. PASS: 20–40mm 정수 입력, ±1mm 버튼, 기본 38mm 및 localStorage 저장/복원을 추가하고 동일 크기를 미리보기·인쇄 문서에 연결했다. 페이지/용지 크기 40×40mm, 선택 순서, A4, DB/API는 유지한다. QR 출력 형식은 QR코드만으로 고정한다.
3. PASS: QR 크기·복원 단위 테스트 11/11, Chrome PDF 1·3·10페이지/40mm 크기 검증, TypeScript `tsc --noEmit`, 대상 파일 ESLint, `git diff --check` 통과.
4. PASS: 결과 및 검증 제한을 기록한다. Chrome PDF `MediaBox`는 39.878×39.878mm로 출력됐고 CSS `@page`는 40×40mm다(Chrome PDF 단위 반올림). 출력물은 QR 크기별 CSS 20/38/40mm를 유지한다. Chrome PDF 페이지 수는 1·3·10 선택과 일치하며 후행 빈 페이지가 없다. 입력/복원 정책은 모델 테스트로 확인했다. 실제 ADM 조작·XP-TT437B 인쇄/스캔은 사용자가 검증한다. 운영 배포/서버 재시작 및 DB/API 변경은 없다.

### WEBTOON-1 — Webtoon management and customer reading (IN_PROGRESS)

1. PASS: Reviewed ADM permissions/navigation, QR order history/language/scroll state, image storage and access, translation source hashes, and TEST DB-only migration policy.
2. PASS: Added additive webtoon/settings/assets tables, admin CRUD/reorder/visibility APIs, QR/public read APIs, and per-request image visibility checks with no-store responses. Applied migration only to TDK_POS_TEST and verified a rollback-only database round trip.
3. PASS: Added admin list/detail screens, reorder controls, independent QR/public toggles, representative/panel image upload, relative caption overlays, manual locale fields, preview, public URL copy, and QR code.
4. PASS: Added the QR order history webtoon section with 1/2-column settings, fullscreen reader with collapsed home/language controls, and `/webtoon` plus `/webtoon/{slug}` public pages.
5. PARTIAL: Webtoon model/navigation tests 11/11, the API host-policy subtest, TEST DB migration round trip, TypeScript, targeted ESLint, and `git diff --check` passed. The full API-manifest suite still reports unrelated route inventory and direct `.json()` calls in other existing UI files. Actual Chrome ADM/QR/public flows were not run.
6. PASS: Recorded verification limits and the proposed production SQL path. No production DB change, deployment, server restart, commit, or push. The later shared AI translation integration remains future work.

Implementation files include `src/db/schema.ts`, `db-migrations/20261216_webtoons_TEST.sql`, `db-migrations/20261216_webtoons_PROPOSED_PRODUCTION.sql`, `src/lib/webtoon-*`, `src/lib/webtoons.ts`, `/api/admin/webtoons`, `/api/qr/webtoons`, `/api/webtoons`, `src/app/admin/(protected)/webtoons`, `src/app/qrorder/QrWebtoonSection.tsx`, and `src/app/webtoon`. Only TDK_POS_TEST was migrated; the production proposal file was not applied. Chrome desktop/mobile interaction and the visibility-off network revocation flow remain unverified.

### WEBTOON-1-FIX (IN_PROGRESS)

1. PASS: TEST DB read-only inspection found webtoon 3, 11 image records and 11 matching files with matching byte sizes. Existing records and files were preserved.
2. PASS: The running development server returned HTTP 500 for `/api/webtoons/images/01467451-6f79-4cf8-a8bb-55ff723ddd2b`; temporary diagnostics captured `canAccessWebtoonImage is not a function` in the running Turbopack module. The image handler now evaluates the same access conditions directly; anonymous requests return HTTP 404 with `private, no-store`.
3. IN_PROGRESS: Admin image error messages, upload failure handling, Korean labels and image aspect ratio updated in `WebtoonAdminDetail.tsx` and `WebtoonAdminImage.tsx`. Real Chrome with a temporary TEST admin session rendered the existing private thumbnail at 1086×1448. Full detail page test timed out with a blank page and development server reported an earlier `host-access.ts` parse error even though current source is corrected; no server restart was performed.
4. BLOCKED: Browser upload, reload, whole-reader, QR/public ON and public OFF tests are not yet verified. Test data and public flags of the existing webtoon were not changed. Docker compose currently has no persistent volume or explicit `WEBTOON_IMAGE_STORAGE_PATH` for webtoon files; deployed storage configuration requires separate review before deployment.
5. IN_PROGRESS: Model/host tests 16/16, TypeScript and targeted ESLint passed. Record final `git diff --check` after edits. Temporary admin identity used by the Chrome test was cleaned up by its `finally` block.

### WEBTOON-2A (IN_PROGRESS)

1. PASS: Reviewed navigation, list, creation/edit and ordering/visibility APIs. Existing webtoon 3 and its 11 image files remain present; no existing visibility or ordering settings were changed.
2. IN_PROGRESS: Implemented compact list, pointer drag, independent switches and return after successful edit. The existing registration API still creates an OFF draft immediately upon clicking registration. Previous QR list title/column settings controls were removed from the list and need an accessible location consistent with the requested screen design.
3. BLOCKED: TEST Chrome confirmed list heading, 80×50 private thumbnail, two switches, and edit URL navigation. React hydration did not complete in the running development server; an isolated temporary webtoon switch click did not respond. Drag, persisted switches, create and save-return remain unverified. API returned 200 for the existing webtoon and temporary test rows were removed. Model/navigation tests 11/11, TypeScript and targeted ESLint passed. Server restart was not performed per request. No production DB change, deployment, commit or push.

### WEBTOON-2B (IN_PROGRESS)

1. PASS: Reviewed content/translation storage and upload flow. Scene captions are stored within the existing JSON, with translations keyed by scene ID; existing overlay data is retained. No DB schema change.
2. IN_PROGRESS: Added compact scene caption editor, Korean/foreign batch parsing with validation and overwrite confirmation, image crop dialog, multiple-image input, unsaved-change confirmation, preview captions, and a separate new editor which creates the draft only upon Save. Existing image upload paths and access checks are retained. Unsaved new input stays in the browser; if a draft upload fails, a guarded cleanup is attempted. Save-result ambiguity on connection failure is reported and requires manual review. Full UI workflows have not been verified in Chrome.
3. BLOCKED: Restored the customer list title/column controls, retaining translations. Existing TEST Chrome confirmed 2A list, private thumbnail and edit URL, but hydration/switch interaction timed out. A separate TEST server was started without restarting the current server; Chrome Page.navigate repeatedly timed out. It was stopped and its isolated copy removed. Drag/reorder, switches, image crop/upload, caption import, new cancellation, save-return, reader and settings interactions still need real Chrome verification. Existing webtoon records and 11 image files were not modified by the fixtures.
4. IN_PROGRESS: Caption import/model/navigation unit tests 14/14, TEST API round-trip for scene caption/old overlay/translation source hash/private image/admin access, TypeScript, targeted ESLint and `git diff --check` passed (LF/CRLF warnings only). No production DB change, deployment, existing server restart, commit or push. Review 2B before production use; no DB migration was required.

### WEBTOON-2C (IN_PROGRESS)

1. PASS: Reviewed earlier plans, QR history navigation, existing QR webtoon API/list/reader and language provider. Prior 2A/2B browser checks remain incomplete.
2. IN_PROGRESS: Added history-only fan/webtoon/language/order navigation and an independent fixed list with home and language controls. The history section and independent list share the same cards, QR-only API, order and column settings; order history remains mounted. QR order entry mode retains its original navigation. Reader behavior was not changed. Files: `src/app/qrorder/QrBottomNavigation.tsx`, `src/app/qrorder/QrWebtoonSection.tsx`, `src/lib/qr-copy.ts`.
3. BLOCKED: TEST DB temporary fixtures verified independent QR/public flags, order, five locales and Korean fallback; fixtures were removed. Related tests 14/14, TypeScript, targeted ESLint and `git diff --check` passed (line ending warnings only). TEST Chrome on `/qrorder` timed out before initialization, with a 403 dev-font request and aborted request; no screenshot was produced. Actual menu clicks, empty screen, 1/2-column rendering, mobile layout, home/reader return and order/cart/session continuity are unverified. Existing server was not restarted. Prior 2A/2B incomplete checks remain incomplete. No DB schema change, production DB change, deployment, commit, push, 2D or 2E work.

### WEBTOON-2D (IN_PROGRESS)

1. PASS: Reviewed scene caption, existing overlay JSON, translation resolution, admin image controls and QR reader/list return behavior. Geometry is an optional field in the existing scene JSON; no DB schema change or existing data migration.
2. IN_PROGRESS: Added image-relative caption editor for existing and new scenes, four resize handles, font size/weight/color and an overflow warning. Korean and translated scene captions use the same geometry; legacy overlay data remains separate. Reader renders the caption only within the image and hides it when no position is configured. Admin indicates unconfigured positions.
3. BLOCKED: Updated QR reader's collapsed handle and home/list/language menu, reusing QR locale provider and list, with abortable language requests and unchanged image URLs. TEST DB temporary fixture round-trip confirmed geometry, old overlay, five caption locales, missing-translation fallback and QR/public gating; fixtures were removed. Model/import/geometry/copy tests 16/16, TypeScript and targeted ESLint passed. TEST Chrome again timed out before QR initialization, reporting a dev-font 403 and aborted request; no screenshot or interactive browser verification is available. Popup drag/resize, fitted text for long translations, visual positioning at mobile sizes, handle gestures, menu navigation, scroll/session/cart preservation and full 2A/2B/2C workflows remain unverified. Existing server was not restarted; no production DB change, deployment, commit, push or 2E work.

### WEBTOON-2D-1 (IN_PROGRESS)

1. PASS: Reviewed WEBTOON plans, current scene JSON/translation/overlay model, image upload and reader, Next.js 16 CSS/client-component guidance, and migration/build procedures.
2. IN_PROGRESS: Added conservative browser Canvas detection for a single enclosed light bubble, auto-proposals when new/replacement body images are selected, explicit keep-or-redetect choice for configured positions, manual detection in the editor, and previous-scene geometry import. Ambiguous/multiple/no detections leave a manual placement path. Existing caption boxes and legacy overlays are preserved. Synthetic raster tests pass; actual shop artwork and UI interaction are unverified.
3. IN_PROGRESS: Kept compact scene rows and full-width white vertical reader. Added per-toon 0–100px/5px scene spacing (default 0) to the existing `webtoons` row. Applied additive `scene_gap_px INT UNSIGNED NOT NULL DEFAULT 0` only to `TDK_POS_TEST` with `ALGORITHM=INSTANT, LOCK=NONE`. Before/after count, revision and content fingerprint matched: 1 existing webtoon, 12 assets, all existing gaps 0. TEST DB translation/QR-public/order fixture and API save/validation checks pass. Existing QR order, auth and image permission code was not changed.
4. IN_PROGRESS: Read-only MariaDB 10.11.18 comparison found 138 TEST vs 135 production tables; the only TEST-only tables are `webtoon_display_settings`, `webtoons`, and `webtoon_assets`. All common table DDL matched except existing differences in `managed_devices.device_type` (TEST admits ADM/HOS; production POS/KDS only) and the `qr_sessions` FK name; `staff` differed only in AUTO_INCREMENT counter. Six views exist on both DBs, but `SHOW CREATE VIEW` is denied. No migration ledger was found in prior inventory. The three WEBTOON tables and new column remain absent from production; the production WEBTOON migration is explicitly still approval-gated, so no production SQL was applied. No other missing table/column/index/constraint migration was identified from this structural comparison.
5. BLOCKED: Unit tests 19/19, WEBTOON TEST DB integration, temporary TEST admin API round-trip including gap bounds, TypeScript, targeted ESLint and `git diff --check` passed (repository line-ending warnings only). Isolated production build compiled and TypeScript passed, then stopped while collecting API config because `KDS_PROXY_SHARED_SECRET` is absent from `.env.local` (`QR_OPTION_REVISION_SECRET_MISSING`). No dummy secret or auth bypass was used. The unrelated existing dynamic filesystem tracing warnings remain. Chrome/mobile interaction and real shop artwork were not retried because WEBTOON-2D already recorded repeated React initialization/font 403 failures; no screenshot is available. Existing port-3000 server remained running and returned HTTP 200 after build attempts. No deployment, server restart, production DB write, commit or push.

### WEBTOON-2D-3 (IMPLEMENTED; BROWSER VISUAL CHECK PENDING)

1. PASS: Reviewed the existing rectangle caption JSON, editor, shared fitted-caption component, customer reader, Canvas bubble detector, model validation, and WEBTOON plans.
2. PASS: Added optional 8-point relative coordinates to the existing scene caption JSON. Legacy rectangles remain unchanged in storage and are shown with midpoint handles when opened. API save/read verification round-tripped all eight points. No DB schema or bulk data change was needed.
3. PASS: ADM editor now shows a connected 8-point outline with independently draggable points and whole-area movement. Invalid/crossing/degenerate shapes are constrained. Auto detect, previous-scene import, font size, bold, color, cancel, and apply remain available.
4. PASS: ADM and customer reader share `WebtoonFittedCaption` and polygon-aware line layout. Safe width is calculated across each line's vertical band; text wraps at locale-aware word/grapheme boundaries and shrinks to fit. The selected reader locale is passed into the shared renderer; existing Korean fallback remains in translation resolution.
5. PASS: Canvas detection now proposes inset eight-point shapes for a single enclosed bubble, including ellipse-like outlines. Ambiguous/no-bubble cases still return no proposal. Synthetic rectangle/ellipse cases pass; detection on actual customer artwork was not visually reviewed.
6. PASS: 21 focused tests, `npx.cmd tsc --noEmit`, changed-file ESLint, TEST DB API save/read integration, and `git diff --check` passed. The diff check emitted existing LF-to-CRLF working-copy warnings. Browser screenshot/visual verification remains unverified because prior WEBTOON browser sessions repeatedly hit the existing React initialization/font-load error; no retry or server restart was made. No production DB, build, deployment, commit, or push was performed.

Files directly changed for this task: `src/app/admin/(protected)/webtoons/WebtoonCaptionEditor.tsx`, `src/app/webtoon/WebtoonFittedCaption.tsx`, `src/app/webtoon/WebtoonReader.tsx`, `src/lib/webtoon-caption-polygon.ts`, `src/lib/webtoon-caption-layout.ts`, `src/lib/webtoon-model.ts`, `src/lib/webtoon-bubble-detection.ts`, their focused tests, and `tests/webtoon-2b-api.integration.mjs`.

### WEBTOON-2D-3A (IMPLEMENTED; CHROME VISUAL CHECK BLOCKED)

1. PASS: Confirmed Korean caption plumbing: `WebtoonSceneCaptions` passes `panel.captionKo ?? ""` to the editor, and the editor passes it to the same fitted-caption component used by the customer reader. The regression was in layout coordinates, not missing caption data.
2. PASS: Root cause reproduced with a wide ellipse. The layout helper measured line positions/heights in CSS pixels but sampled polygon Y coordinates normalized to 0–100 as if they were pixels. This collapsed line-band samples toward the polygon bottom and made valid rows look too narrow, shrinking a readable Korean caption from the 24px limit to about 12px and triggering the generic warning.
3. PASS: Converted each line band's top, height, and inset from pixels to normalized polygon coordinates before calculating safe row widths. Text remains placed row-by-row inside polygon spans, centered, and is never placed in a rectangle then clipped. The wide-ellipse Korean regression now stays at/near the requested maximum font size.
4. PASS: ADM now reports auto-detection failure separately from insufficient caption area and layout exceptions. Empty captions are marked as empty without a warning. The shared renderer recalculates after resize and font loading; existing 4-point rectangles still derive equivalent 8-point geometry.
5. PASS: Added one synthetic wide-ellipse regression with actual Korean caption text and one same-polygon test for Korean, English, Japanese, simplified Chinese, and traditional Chinese. Existing 8-point geometry, legacy-rectangle, detection, translation, and model tests also pass.
6. PASS: 23 focused tests, `npx.cmd tsc --noEmit`, changed-file ESLint, TEST DB API save/read integration, and `git diff --check` passed. Chrome was attempted against the existing TEST dev server using a temporary TEST webtoon. The editor route loaded, but the preview selector timed out while Chrome reported `403 /__nextjs_font/geist-latin.woff2` and `net::ERR_ABORTED`; per task limits, it was not retried. No screenshot was produced, so actual ADM/customer visual parity remains unverified. Browser verification was an opt-in branch in the existing API integration test (`WEBTOON_BROWSER_VERIFY=1`) and is not run by default. No DB schema change, production DB change, server restart, deployment, commit, or push was performed.

Files changed for 2D-3A: `src/lib/webtoon-caption-layout.ts`, `src/lib/webtoon-caption-polygon.test.mjs`, `src/app/webtoon/WebtoonFittedCaption.tsx`, `src/app/admin/(protected)/webtoons/WebtoonCaptionEditor.tsx`, and `tests/webtoon-2b-api.integration.mjs`.

### WEBTOON-CAPTION-FONT-STEP (PASS)

1. PASS: Added adjacent −/+ buttons and kept direct number input. Button and input heights are 36px to match the editor controls. Buttons change the value by one; the number input uses `step=1` for keyboard arrow changes.
2. PASS: Direct input accepts whole numbers only. Existing 1–16 range and numeric saved value remain unchanged; previously saved fractional values are rounded for the editor UI and saved as integers only when applied. Bold, color, polygon geometry, and fitted preview are unchanged.
3. PASS: Added font-control unit tests for ±1 changes, min/max boundaries, integer input, decimal rejection, and normalization. 25 related tests, `npx.cmd tsc --noEmit`, changed-file ESLint, and `git diff --check` passed. The diff check showed the workspace's existing LF-to-CRLF warnings and no whitespace errors. No DB schema change or browser/production operation was performed.

Files changed: `src/app/admin/(protected)/webtoons/WebtoonCaptionEditor.tsx`, `src/lib/webtoon-caption-font-size.ts`, `src/lib/webtoon-caption-font-size.test.mjs`, and `PLANS.md`.

### ADM-SIDEBAR-SCROLL (IMPLEMENTED; BROWSER VERIFICATION BLOCKED)

1. PASS: Desktop ADM shell now fills the viewport while keeping its existing header outside the scroll regions. The sidebar and main content each own a vertical scroller; workspace overflow is contained so the document does not gain a duplicate scrollbar.
2. PASS: Sidebar has vertical-only auto overflow, thin scrollbar styling, and contained scroll chaining. Main content also scrolls vertically without affecting the sidebar. Route changes preserve the mounted sidebar's scroll offset; after navigation, the active link scrolls into view only when it lies outside the sidebar viewport. Existing group state, access checks, active styles, menu width, and typography remain unchanged.
3. PASS: Mobile shell remains document-scroll based, the header is sticky, and the existing fixed drawer retains its own touch-scroll region. CSS and existing navigation behavior were checked; mobile physical-device behavior remains unverified.
4. PASS: TypeScript and changed TS/JS ESLint passed; the configured ESLint ignores `admin.module.css` because no CSS parser/config is installed. Existing admin-navigation unit tests passed (6/6). `git diff --check` exited 0 with the workspace's pre-existing LF-to-CRLF warnings. The Chrome integration test was prepared but could not start because the TEST DB connection was denied (`EACCES 192.168.0.83:3306`) before Chrome launched. Browser scroll independence, reduced-height behavior, and header position are therefore unverified. No DB/API code change, deployment, or server restart was performed.

Files changed: `src/app/admin/admin.module.css`, `src/app/admin/AdminSidebar.tsx`, `tests/webtoon-2a-browser.mjs`, and `PLANS.md`.

### QR-WEBTOON-CARD-TITLE (PASS)

1. PASS: Moved the webtoon title above the 16:10 thumbnail in the QR order-history cards and the standalone public list. Removed the former title below the image, so it is shown only once.
2. PASS: Both titles are centered, bold at the existing inherited size, use 8px vertical padding, and wrap long localized titles. Each title and image remains inside the original button/link tap target. The QR history and independent list share the same card renderer; locale/title lookup, configured columns, image ratio, reader, admin editor, DB, and APIs are unchanged.
3. PASS: `npx.cmd tsc --noEmit`, ESLint on both changed TSX files, and `git diff --check` passed. Diff check emitted existing workspace LF-to-CRLF warnings only. No browser test was run for this visual-only adjustment; no DB or API change.

Files changed: `src/app/qrorder/QrWebtoonSection.tsx`, `src/app/webtoon/WebtoonPublicList.tsx`, and `PLANS.md`.

### WEBTOON-BULK-TITLE-CAPTIONS (PASS)

1. PASS: Korean and foreign parsers now require one title paragraph plus one paragraph per registered scene. Foreign paragraphs each require exactly four non-empty lines in the existing English, Japanese, simplified Chinese, traditional Chinese order.
2. PASS: After full validation, Korean apply updates `titleKo` and scene `captionKo`; foreign apply updates the existing title translation map and scene caption translation map. Existing confirmation before overwriting content and dialog cancel behavior remain. Invalid data never calls `onChange`; changes persist only through the existing webtoon Save action.
3. PASS: Updated popup instructions for title-first grouping and the foreign language order. Added four parser tests for title/scene grouping, zero/mismatched scene counts, language ordering, and malformed paragraphs.
4. PASS: Related import tests 4/4, TypeScript, changed-file ESLint, and `git diff --check` passed. Diff check reported existing workspace LF-to-CRLF warnings only. No DB/API changes or AI translation functionality.

Files changed: `src/app/admin/(protected)/webtoons/WebtoonSceneCaptions.tsx`, `src/lib/webtoon-caption-import.ts`, `src/lib/webtoon-caption-import.test.mjs`, and `PLANS.md`.

### WEBTOON-READER-START-HEADER (PASS)

1. PASS: The QR order-history screen passes its already-loaded store name setting to the reader. The reader now renders store name, localized title from the existing detail response, and the existing representative image before the scene sequence. The image sits in a 16:9 frame with `object-contain` so the source image is not cropped or distorted. Existing scene gap pixels are applied between the cover and first scene as well as between scenes. No DB or API changes were made.
2. PASS: The header and cover share the existing vertical content scroller with all scenes, so the header is not fixed. Each newly mounted reader sets its content scroll to zero. Language refresh updates the existing reader without remounting the scroller, preserving its current scroll offset; the existing locale-aware detail request and caption renderer remain in place.
3. PASS: Node webtoon model regression tests passed (8/8 with `--experimental-strip-types`), TypeScript `tsc --noEmit`, changed-file ESLint, and `git diff --check`. Diff check exited 0; Git emitted the workspace's existing LF-to-CRLF warnings. No live Chrome browser was used, so the visual sequence, real image layout, and in-browser locale scroll behavior remain unverified.

Files changed for this task: `src/app/webtoon/WebtoonReader.tsx`, `src/app/qrorder/QrWebtoonSection.tsx`, `src/app/qrorder/QrOrderHistory.tsx`, and `PLANS.md`.

### RELEASE-BUILD-QR-CART-EVENTS (PASS)

1. Cause confirmed: `/api/qr/cart-events` imports `qr-menu-catalog`, which imports `qr-option-revision`. The latter threw `QR_OPTION_REVISION_SECRET_MISSING` during module evaluation whenever `NODE_ENV=production`, preventing Next.js from collecting route configuration when the build environment did not provide `KDS_PROXY_SHARED_SECRET`. The production secret requirement is now checked lazily when a revision is actually computed, so the production request path still fails closed if the required secret is absent.
2. Turbopack's two menu image storage diagnostics were non-fatal warnings caused by dynamic storage-root `path.join` calls. Added the existing `turbopackIgnore` annotation pattern to those calls to avoid tracing the whole project into the route output; storage paths and runtime behavior are unchanged.
3. PASS: `npm run build` completed, including the embedded TypeScript pass and static page generation. Standalone `npx.cmd tsc --noEmit`, ESLint for both changed files, and targeted `git diff --check` passed. The first reproduced build failed exactly at the eager secret guard; the build after the fix succeeded without the earlier route error. No runtime DB/API request, staging, commit, or deployment was performed.

Files changed for this fix: `src/lib/qr-option-revision.ts`, `src/lib/menu-image-storage.ts`, and `PLANS.md`.

### DB-MIGRATION-FINAL (IN_PROGRESS: production schema applied; runtime verification pending)

1. **Source and migration review:** `src/db/schema.ts` declares 98 MariaDB tables. The webtoon create endpoint inserts directly into `webtoons`; image upload writes a file and then inserts into `webtoon_assets`. Reviewed the WEBTOON-1 production proposal and the separate `scene_gap_px` production proposal. Both are additive; the first also inserts a singleton display-settings default. No image or webtoon row is present in production because all three webtoon tables are absent.
2. **Direct DB audit:** Read-only `SELECT DATABASE(), VERSION()` confirmed TEST is `TDK_POS_TEST` and production is `TDK_POS`, both MariaDB 10.11.18. TEST has all 98 declared tables; production has 95 and lacks exactly `webtoon_display_settings`, `webtoons`, and `webtoon_assets`. `scene_gap_px` exists in TEST (`INT UNSIGNED NOT NULL DEFAULT 0`); it cannot exist in production while `webtoons` is absent. Across the 95 shared tables, columns match apart from the previously known TEST-only `managed_devices.device_type` ADM/HOS enum and `adm_enabled`/`hos_enabled` columns. Index signatures, constraint semantics, engines, and collations matched for the shared tables. The `managed_devices` difference was not changed. Production app DB grants include CREATE/ALTER/INDEX/REFERENCES and normal DML for `TDK_POS`.
3. **Registration failure:** The production schema cannot satisfy the webtoon POST's required `webtoons` INSERT/select, so the missing table is the confirmed schema-level cause. Production application logs were not available; therefore an observed runtime errno/HTTP trace is not claimed. The API previously hid all non-duplicate failures behind the same response. It now logs only the database error code and gives a safe, specific message for missing schema/DB privileges. Image-upload errors no longer echo raw filesystem or DB exception text.
4. **Image storage finding and source correction:** The production Compose file had no webtoon storage mount or `WEBTOON_IMAGE_STORAGE_PATH`. The library default pointed below `/app/.pos-runtime/webtoons`, while the runtime container runs as `node` and only explicitly grants write access under `/app/storage`; the screenshot confirms `EACCES` at `mkdir('/app/.pos-runtime')`. Production code now defaults to `/app/storage/webtoons` when `NODE_ENV=production`; Compose also sets that path and bind-mounts `./storage/webtoons`. `DEPLOYMENT.md` requires the host folder to exist and be writable by UID/GID 1000. NAS directory existence/ownership and live read/write remain unverified; no container was recreated.
5. **TEST verification:** `tests/webtoon-2b-api.integration.mjs` passed against `TDK_POS_TEST`: temporary webtoon create, representative image upload, update/readback of captions, translation, eight-point caption box and `scene_gap_px`, private-image denial/admin-image access, and cleanup. No production API write was sent. This validates the current TEST DB and source path; it does not prove production NAS file permissions.
6. **Production DDL applied:** User confirmed a recent verified `TDK_POS` backup exists and directed table creation. Immediately before DDL, rechecked `SELECT DATABASE() = TDK_POS`, MariaDB 10.11.18, absence of all three target tables, and `staff.staff_id` FK compatibility. Applied all six statements from `20261216_webtoons_PROPOSED_PRODUCTION.sql` and `20261217_webtoon_scene_gap_PROPOSED_PRODUCTION.sql` in order. The backup path, checksum, and restore evidence were not supplied in this session; record this evidence gap rather than claiming independent backup verification.
7. **Post-DDL verification:** Direct metadata reads confirmed all three tables are InnoDB with `utf8mb4_unicode_ci`, expected columns/defaults, primary/unique/secondary indexes, checks, and foreign keys. `webtoons.scene_gap_px` is `INT UNSIGNED NOT NULL DEFAULT 0`. The expected `webtoon_display_settings` default row exists with `setting_id=1`, `columns=1`, `revision=0`; `webtoons` and `webtoon_assets` each have 0 rows. No existing production webtoon or image data was changed. No production API insert was attempted.
8. **Remaining/runtime boundary:** The schema-only create failure should now be removed without a program rebuild. Registration through the running production API is not verified here. The API diagnostics, production image storage fallback, and Compose mount are local source changes only; the running container still needs an authorized release/recreate to receive them. Before image upload, ensure NAS `storage/webtoons` exists and is writable by the container's `node` user. On the follow-up deployment request, read-only SSH preflight to `192.168.0.83` failed with `Permission denied (publickey,password,keyboard-interactive)`; no NAS files, directories, containers, or services were changed. A deployable SSH authentication method is needed to continue. No commit or push was done.
9. **Checks:** TEST webtoon integration passed; `tsc --noEmit`, ESLint for the three changed routes/library files, local `npm run build`, Compose YAML/path assertion, and targeted `git diff --check` passed. Git emitted only LF-to-CRLF notices.

### DEPLOY-NPM-CI-DIAGNOSTICS (IN_PROGRESS)

The NAS excerpt identifies the Docker `RUN npm ci` layer but omits npm's underlying error, so the remote failure cause is not confirmed. Local `npm ci --dry-run --offline` passed and ran the project's `postinstall` script successfully; local Node/npm/Next versions are Node 22.17.0, npm 10.9.2, and Next 16.3.5. Docker is not installed in this workspace, so the NAS Linux install layer cannot be reproduced here.

Updated the Docker install command to skip the nonessential npm audit/funding requests, retry transient fetch failures five times with a 120-second timeout, and print lifecycle script output in the build log. This preserves normal dependency installation and lifecycle scripts. Validate the changed command with an offline dry run and `git diff --check`; do not redeploy until the NAS's detailed `npm error` output confirms whether this resolves the failure. Existing container was not replaced; no deployment was run.

Follow-up: the repeated deployment summary still shows only the failed Docker layer and omits npm's original error. Inspection found the Auto deploy path uses BuildKit's default TTY progress, which collapses command output in the captured failure summary. Updated `deploy/simple-nas-release.sh` to use `docker compose build --progress plain` in both build-argument branches, so the next authorized run exposes the full failing `npm ci` output. Local package/lock dry-run and postinstall passed; the actual NAS install cause remains unknown until that output is reviewed. Deployment remains unrun.

### DEPLOY-SUDO-ERROR-DIAGNOSTIC (PASS)

The latest NAS output fails before Docker build: `sudo` times out waiting for its hidden password prompt. The helper previously converted any `sudo docker compose config --quiet` failure into the inaccurate message "Docker Compose configuration is invalid." Updated the sudo wrapper to report authentication timeout explicitly, without bypassing sudo or passing a password through stdin. Extended the isolated NAS release test to simulate sudo authentication timeout and verify Docker is not called. Shell syntax checks and `deploy/test-simple-nas-release.sh` passed. No NAS command or deployment was run; the existing container remains untouched.

### RELEASE-PREP-FILE-CHANGE-DIAGNOSTIC (IN_PROGRESS)

The latest release preflight's local checks and TEST QR integration checks passed, then its before/after Git status comparison stopped before staging/commit. The console summary did not identify the paths, and the current worktree has no transient path beyond the three known local edits, so the specific status change cannot be inferred afterward. Updated `prepare-release.ps1` to include the exact added/removed status rows in future mismatch reports. No release-preparation script or deployment was run from this session; no commit/push occurred.

### DOCKER-NPM-CI-POSTINSTALL-SCRIPT (FIXED)

The NAS BuildKit log identified the exact cause: Docker copied only `package.json` and `package-lock.json`, then ran `npm ci`; the declared `postinstall` calls `scripts/patch-next-devtools-pointer-lifecycle.mjs`, which was not copied into `/app` until the later `COPY . .` layer. Added an explicit `COPY` for that script before `npm ci`. This preserves the postinstall patch and its normal dependency checks. Corrected Compose progress option placement to the global form `docker compose --progress plain build ...`, and updated the isolated shell test assertions. NAS reports its Compose version accepts this option position.

Verification: NAS log confirms the previous existing container was not replaced. The shell release helper syntax and isolated success/failure/authentication tests pass; targeted `git diff --check` passes. Docker is unavailable in the local environment, so a full image build has not yet been run. No NAS build, deployment, commit, or push was performed by this session.

### WEBTOON-IMAGE-REPLACE-ICON (PASS)

Replaced the scene image-replacement hatch character with a shared inline SVG photo-plus button in both new and existing webtoon editors. No shared icon package is installed, so the implementation follows the existing inline SVG pattern. The photo icon is 20px; both replacement and delete controls use matching 40px touch targets and vertical alignment, with no added border or background. The replacement button retains the existing file picker callback and exposes the `이미지 변경` tooltip. The red X delete action, scene order, captions, translations, and image storage behavior are unchanged; the top-level add-image button is untouched.

Verification: TypeScript `tsc --noEmit` passed; ESLint passed for the two editor components and shared icon component. Scoped `git diff --check` passed. No database, API, storage logic, build, or deployment changes.

### ADM-MOUSE-WHEEL-SCROLL (BLOCKED: authenticated reproduction required)

Source review: the committed ADM shell already gives `.sidebar` and `.main` separate `overflow-y:auto` scrollports. The current worktree also contains the earlier follow-up CSS adjustment (`grid-template-rows:minmax(0,1fr)` and `height:auto` on both scroll children), but that adjustment is still uncommitted; this repository cannot establish whether it is present on the user's running server. No ADM `wheel` listener, `onWheel`, or wheel `preventDefault` was found. The QR content manager's popup has its own outer and inner vertical scrollers; its `preventDefault` calls are limited to drag-over/drop. It does not lock the document. Therefore the prior CSS fixture's successful scroll does not identify the reported live failure.

One concrete shared-layout lock defect was found and fixed: if the mobile menu is open and the viewport crosses to the desktop breakpoint, CSS hides the drawer/overlay but the React drawer state previously stayed open and left `body.style.overflow='hidden'`. The drawer now closes on that media-query transition, and its effect cleanup restores the prior body overflow and removes both listeners. This addresses the confirmed stale mobile-drawer lock case; it does not prove that it caused the reported desktop `.main`/sidebar wheel failure.

Browser evidence: the available local ADM route `/tdkadm/qr/order-title` redirects to `/tdkadm/login` (HTTP 307), so there is no authenticated local ADM page to inspect. Chrome is running but no DevTools endpoint is listening on ports 9222/9223. Thus no real wheel event, event target, computed style, `scrollHeight/clientHeight/scrollTop`, modal sequence, or touchpad/mobile gesture was measured. The earlier fixture test is not counted as a browser verification of the live ADM page. Do not report the overall issue as resolved until the authenticated screen is measured.

Checks for the source correction: `npx.cmd tsc --noEmit`, ESLint on `AdminWorkspaceShell.tsx`, and scoped `git diff --check` passed (Git emitted only existing LF-to-CRLF notices). No database/API, deployment, server restart, commit, or push was performed. Remaining work: reproduce wheel behavior in an authenticated ADM Chrome session, compare scroll-bar drag with wheel input on sidebar/main and the QR popup, then modify only the confirmed blocking cause.

#### ADM 휠 오류 실제 입력 계측 (BLOCKED)

1. IN_PROGRESS — 워크트리의 공통 레이아웃에 이전 그리드 행 변경과 모바일 메뉴 잠금 해제 코드가 있다. 로컬 `127.0.0.1:3000`의 정적 자산 `src_app_admin_admin_module_138oj5e.css`와 `src_06rijaj._.js`는 각각 변경된 CSS와 드로어 종료 핸들러를 포함하며, 두 요청 모두 HTTP 200 및 `no-cache, must-revalidate`를 반환했다. 이는 로컬에서 해당 파일을 제공한다는 근거다. 장애 탭의 접속 주소, 실행 빌드, 실제 로드된 리소스 및 캐시는 미확인이다.
2. PASS — 소스에서 안내문 목록의 이벤트 취소는 드래그 오버 및 드롭으로 제한된다. ADM 사이드바의 `scrollIntoView`는 현재 링크가 메뉴 범위 밖에 있을 때 경로 변경 이후 한 차례 실행한다. `react-easy-crop`의 기본 휠 확대는 사진 자르기 컨테이너에 등록되며 컴포넌트가 이를 해제한다. 이 이벤트 경로가 보고된 장애에서 실행되는지는 미확인이다.
3. PASS — `docs/adm-scroll-diagnostics.js`와 실행 안내 `docs/adm-scroll-diagnostics.md`를 추가했다. 읽기 전용 계측은 신뢰된 휠과 키 입력, 전파, 취소 상태, 실제 포인터 아래 요소, 스크롤 영역 높이, 입력 직전·다음 프레임·450ms 뒤의 스크롤 위치와 자산 정보를 JSON으로 제공한다. 모의 DOM에서 캡처, 이벤트 취소, 샘플 시점 및 리스너 정리를 확인했다. 스크립트 문법, ESLint, TypeScript와 diff 공백 검사 통과.
4. BLOCKED — 로컬 ADM 설정 두 경로는 미인증 요청에 로그인으로 HTTP 307을 반환한다. 기존 브라우저에서 로컬 9222/9223 연결을 확인하지 못했다. 별도 Chrome 프로필은 디버거 포트를 열었으나 CDP 페이지 세션이 두 차례 런타임 명령에 응답하지 않았다. 인증된 화면에서 수집된 실제 휠 이벤트, 스크롤 위치, 팝업·드래그·모바일 비교값은 없다.
5. TODO — 사용자의 실제 입력 기록 또는 인증된 TEST Chrome에서 장애를 재현한 뒤 실행 자산과 이벤트 경로를 확인하고 해당 원인만 수정한다. 이번 단계의 변경은 계측 도구, 안내 및 기록으로 제한했다.

#### ADM 휠 오류 상위 레이어 조사 (BLOCKED)

1. PASS — 공통 및 QR 설정의 생성 조건을 추적했다. `AdminWorkspaceShell.tsx`의 메뉴와 배경은 `drawerOpen`일 때만 렌더링되며, `admin.module.css` 기본 규칙은 모바일 요소를 `display: none`으로 숨긴다. 종료 배경은 `AdminExitButton.tsx`의 종료 안내 상태에서 렌더링된다. `QrContentAreaManager.tsx`의 등록·편집 배경과 고정 컨테이너는 같은 `draft` 조건으로 렌더링되고, 닫기·취소·저장 성공 시 그 상태를 비운다. 매장웹툰 선택은 그 팝업 안의 검색 및 기본 select를 사용한다. 안내문 목록의 HTML 드래그 핸들은 별도 DOM 오버레이를 생성하지 않는다.
2. PASS — QR 설정의 사진 편집 레이어는 `QrTitleManagementClient.tsx`의 `cropSource` 조건에서 열리며, 타이틀 미리보기의 영업시간/기존 안내 시트는 `QrStoreTitle.tsx`의 선택 상태에서만 배경을 만들고 열린 동안 문서를 잠근다. QR 라벨의 인쇄 포털에는 화면에서 인쇄 콘텐츠를 화면 밖에 두는 규칙이 있다. 공통의 투명 직원 스위치 input은 1×1px로 제한된다. 일반 레이아웃과 QR 설정에서 닫힌 전체 화면 차단 요소를 상시 렌더링하는 소스는 찾지 못했다. 실행 중 상태가 남는지와 외부 레이어가 끼는지는 미확인이다.
3. PASS — `docs/adm-scroll-diagnostics.js`를 보완했다. `elementFromPoint`와 `elementsFromPoint` 순서, 열린 Shadow DOM 내부의 별도 결과, 각 레이어의 사각형과 계산 스타일, 가상 요소 스타일, 본문·메뉴 영역과 실제 이벤트 경로 관계, 후보 오버레이의 렌더링 상태, 스크롤 전후를 나란히 기록한다. `docs/adm-scroll-diagnostics.md`에 빠른 실행과 복사 방법을 추가했다. 문법, 모의 DOM의 투명 레이어·전파·스크롤 계측 및 정리, TypeScript, 변경 JS ESLint, 변경 범위 공백 검사를 통과했다.
4. BLOCKED — 로컬 ADM은 로그인으로 HTTP 307을 반환하며, 기존 Chrome 디버깅 포트에 연결할 수 없었다. 별도 헤드리스 Chrome은 GPU 프로세스 초기화 실패로 검사 페이지를 실행하기 전에 종료됐다. 인증된 화면에서 실제 레이어 대상, 물리 휠 전후의 스크롤 위치, 팝업·드래그·모바일·가로 스크롤 및 버튼 동작은 미검증이다. 기존 CSS 수정과 메뉴 잠금 해제는 각각 다른 경로를 다뤘으며 현재 증상이 남는 이유나 상위 레이어의 인과관계는 아직 확정할 수 없다.
5. TODO — 실제 휠 기록에서 차단 요소와 호출 경로를 확인한다. TEST 화면에서 해당 레이어만 일시 비활성화한 전후를 비교해 원인이 확인되면 제품 코드를 수정한다. 이번 변경은 진단 스크립트와 문서에 한정했다.

#### ADM 초기 공통 레이아웃 스크롤 조사 (BLOCKED: 실제 장애 탭 대조 필요)

1. PASS — `011de6d4`(2026-10-03)의 보호 레이아웃이 `.shell > header + .workspace > aside + main`을 직접 렌더링했다. `.shell`은 `min-height:100vh`인 세로 Flex, `.workspace`는 높이 제한 없이 행을 자동 배치하는 Grid였다. 좌측·우측 모두 세로 overflow 지정이 없어 문서가 스크롤했다. 최초 CSS와 DOM을 적용한 Chrome 비교 화면에서 양쪽 모두 휠 입력 `180`을 문서가 소비했다. 별도 Shell로 옮긴 `4d3645b5`의 핵심 높이·overflow 규칙은 같다.
2. PASS — `6952e91e`(10-17)는 좌측에 `max-height:calc(100dvh - 64px)`, `overflow-y:auto`, `overscroll-behavior:contain`을 도입했다. 짧은 좌측 메뉴는 `586/586px`에서 더 움직일 범위가 없고 문서로도 휠을 넘기지 않아 멈췄다. 긴 메뉴는 `586/1364px`에서 좌측만 `0→180`, 오른쪽은 계속 문서 스크롤이었다. 이때 추가된 모바일 드로어는 데스크톱 폭에서 `display:none`이어도 문서 잠금이 남아 있을 경우 본문 휠을 막을 수 있었다. 이 조건도 별도 비교군에서 재현했으며 드로어가 없고 문서 잠금이 없는 현재 재현과 구분한다. `d9aa496d`(12-16)가 좌우에 각각 `overflow-y:auto`와 `contain`을 적용했고, 현재 워크트리의 이전 변경은 명시 Grid 행과 드로어 닫기 처리를 추가했다.
3. PASS — 최초와 현재의 공통 레이어 및 이벤트를 추적했다. 최초 공통 헤더는 정상 흐름의 64px Flex 요소이고 상시 전체 화면 배경이 없다. 초기 root에 로드된 `public/pos-touch-probe.js`는 `/pos?touchDebug=1` 조건 밖에서 즉시 종료한다. 현재 ADM 전체 초기 진입의 전역 휠 취소 핸들러는 찾지 못했다. POS 카테고리와 PIN 목록의 가로 스크롤은 각 컨테이너에 연결된다. `AdminSidebar.tsx`의 `scrollIntoView`는 경로 변경 후 활성 항목이 벗어났을 때 실행되며 반복 휠에 연결되지 않는다. Chrome 재현에서 실제 대상은 본문이나 메뉴에 속했고, 휠은 취소되지 않았으며, 다음 프레임부터 그대로 0이어서 위치 초기화나 투명 레이어 없이도 멈춤을 재현했다.

현재 일반 ADM 계층은 `RootLayout → html → body → AdminLayout(래퍼 없음) → ProtectedAdminLayout(인증 후 Shell) → .shell → header + .workspace → aside.sidebar + main.main → 페이지 .content`다. 일부 QR/메뉴 경로는 해당 페이지가 같은 Shell을 직접 사용한다.

| 요소와 소스 | 현재 데스크톱의 선언과 역할 |
| --- | --- |
| `html`, `body` · `src/app/layout.tsx:30`, `globals.css:143` | `html`은 `h-full`, `body`는 `min-h-full flex flex-col`이고 확정 `height`는 없다. 팝업 없는 재현에서 둘 다 overflow visible이었다. 브라우저의 문서 스크롤 요소는 `html`이다. |
| `.shell` · `src/app/admin/admin.module.css:1` | 위치 고정 없이 세로 Flex, `height:100dvh`, `min-height:0`, `flex:1`(Chrome에서 `1 1 0%`), `overflow:hidden`. 고정 높이 선언에도 재현에서 셸의 사용 높이는 1510px이었다. |
| 헤더 · `admin.module.css:13`, 모바일 `:1199` | 데스크톱은 `flex:0 0 64px`이며 본문 밖에 있다. 모바일에서만 sticky, `top:0`, `z-index:20`이다. 데스크톱 본문을 덮는 고정 레이어는 아니다. |
| `.workspace` · `admin.module.css:164` | `flex:1`, `min-height:0`, `overflow:hidden`인 2열 Grid. 현재 행은 `minmax(0,1fr)`이지만 이 행은 실제 셸의 남은 높이를 받는다. 자체 세로 스크롤 역할은 없다. |
| `aside.sidebar`, `main.main` · `admin.module.css:173`, `:254` | `height:auto`, `min-height:0`, `overflow-y:auto`, `overflow-x:hidden`, `overscroll-behavior:contain`으로 각각 독립 스크롤을 맡도록 설계됐다. 현재 재현에서는 둘 다 콘텐츠만큼 늘어 내부 스크롤 범위가 없었다. |
| `.content` 및 공통 기본값 · `admin.module.css:267` | 본문은 폭과 여백을 정하며 자체 세로 스크롤을 설정하지 않는다. 정상 데스크톱 영역의 pointer events와 touch action은 기본 auto이고, 셸·작업 영역·두 스크롤 영역에 기본 흐름을 바꿀 위치 지정이나 z-index는 없다. 모바일에서는 셸·작업 영역·본문 overflow가 visible로 돌아가고 문서가 스크롤하며, 드로어가 열릴 때만 별도 영역이 생긴다. |

4. PASS — `docs/adm-scroll-history-probe.mjs`는 현재 checkout을 바꾸지 않고 Git CSS와 루트 유틸리티를 읽어 독립 HTML을 생성한다. 기본 문서, CSS 없는 초기 DOM, 역사별 CSS, 드로어, 문서 잠금, 높이 변경 및 스크롤 전달 대조군을 포함한다. 격리 Chrome에서 계산 스타일을 읽고 CDP로 기본 브라우저 휠을 입력했다. 1024×650px에서 현재 셸 1510px, 본문 `clientHeight/scrollHeight = 1446/1446`, 짧은 사이드바 `1446/1446`. 두 영역에서 휠은 대상에 도달하고 `defaultPrevented=false`였지만 입력 전·다음 프레임·입력 이후 문서/메뉴/본문 위치는 모두 0이었다. `contain`만 `auto`로 대조하면 셸 높이와 내부 범위는 그대로이고 문서가 양쪽 포인터에서 `0→180`으로 이동했다. 따라서 내부 범위 부재와 상위 스크롤 전달 제한이 함께 멈춤을 만든다.
5. PASS — 제품 CSS에는 손대지 않고 독립 대조군에서 데스크톱 `.shell`의 `flex:none`만 적용했다. 기존 `height:100dvh`가 유지돼 셸 650px, 본문 `586/1446`, 긴 좌측 메뉴 `586/1364`가 되었고, 휠마다 해당 영역만 `0→180`이었다. 명시 Grid 행만 변경해도 상위 셸이 콘텐츠 크기로 늘어나는 문제는 해결되지 않는다. 제품 대조에서 같은 수치를 확보하면 수정 범위는 ADM 데스크톱 셸 높이 규칙 한 곳이 적절하다. 실제 수정 후에는 두 독립 영역, 헤더, 좁거나 높은 창, 모바일의 문서·드로어, 팝업과 가로 스크롤을 확인한다.
6. BLOCKED — 현재 로컬 ADM은 미인증 요청을 로그인으로 HTTP 307 리다이렉트한다. 로컬 CSS와 JS는 HTTP 200으로 각각 Grid 수정과 드로어 종료 코드를 제공하지만 장애 탭에서 로드한 자산·빌드·캐시는 확인하지 못했다. 실제 인증 화면에서 물리 휠, 스크롤바 및 Page Down 비교는 미검증이다. 최초 커밋에서는 동일 장애를 재현하지 못해 사용자가 처음 겪은 증상과 현재 CSS 결함을 동일 원인으로 확정하지 않는다. `docs/adm-scroll-diagnostics.js`는 구버전의 `#admin-main` 계층도 읽으며, 셸 높이와 Flex basis까지 보고한다. 팝업 없이 일반 ADM 본문과 좌측에 한 번씩 휠을 돌린 한 건의 JSON이면 현재 재현과 대조할 수 있다. 제품·DB·API 변경, 버전 전환, 서버 재시작, 배포, 커밋 및 푸시는 수행하지 않았다.
7. PASS — 재현 생성기와 콘솔 계측기의 문법 및 ESLint, 구버전 DOM 대상 계측 모의 검사, `git diff --check` 및 추가 문서·스크립트 공백 검사 통과. `tdk-pos`에서 `node docs/adm-scroll-history-probe.mjs`로 독립 HTML을 생성할 수 있다.

### QR-AUTH-TV-2 (IN_PROGRESS)

1. Review the shared TV code singleton, customer attempt lifecycle, mode toggle, QR client countdown, TEST-only TV-code endpoint, and existing auth integration tests.
2. Extend the shared code only when creating a genuinely new valid customer attempt while another unexpired PENDING attempt uses the same issuance. Duplicate request IDs and polling must not extend either deadline; the 120-second attempt TTL remains a hard cap.
3. Clear the shared display state promptly when a transition leaves no valid PENDING attempt for that issuance. Keep the code visible while any eligible pending attempt remains. Preserve the TEST-only code display behavior.
4. Expose an authenticated, caller-scoped attempt status and refresh the open customer auth dialog so existing pending customers receive the extended shared deadline without losing entered digits.
5. Add focused regression coverage, verify only against TDK_POS_TEST, and run requested tests, TypeScript, changed-file ESLint, and `git diff --check`. Record actual results; do not access or mutate production auth state or deploy/restart.

Implementation notes:

- `issueTvQrAuthCodeInTransaction` now reuses and renews the configured shared deadline only when a different, newly created valid customer attempt finds an active PENDING attempt for the same issuance. Existing idempotent requests return the current deadline without changing the shared state. Per-attempt `expires_at` remains the original 120-second cap.
- TV status reads return a customer code only while a matching unexpired PENDING attempt exists. Successful verification, third invalid entry, explicit cancellation, and request expiry clear the singleton immediately when no other valid pending attempt remains. TV polling continues to use the existing one-second state-version polling and stale-response fence.
- The TEST admin issue path uses a reserved TEST-only issuance UUID in the existing column; the TV can still display its test code without a customer attempt. No schema change was made.
- Added an authenticated attempt-status query to the existing QR auth route. The open customer dialog polls it once per second without touching QR last-active state or clearing entered digits, and clamps its local timer to the fixed request expiry.
- Lock order is mode setting → TV singleton → attempt for issue, verify, and cancellation transitions. Existing auth limits, mode guards, order checks, and the attempt TTL remain intact.

Verification:

- PASS: `/api/qr/order-auth` route unit tests (4/4), including session-scoped attempt status and expired shared-code status.
- PASS: TV auth-code policy tests (5/5), TypeScript `tsc --noEmit`, changed-file ESLint, integration fixture syntax check, and scoped `git diff --check`.
- BLOCKED: The TEST DB integration script connected only to `TDK_POS_TEST` but stopped at its safety precondition because the singleton already contains a saved issuance; it made no DB changes. The HTTP integration fixture now covers shared extension, duplicate no-extension, preserving code for another pending customer, clearing after the last verification/cancel, and fresh issuance after all prior attempts end, but could not be run without disturbing that existing TEST state.
- No browser session was used. Production DB, deployment, server restart, commit, and push were not accessed or performed.

Files changed: `src/lib/tdktv-qr-auth-code.ts`, `src/app/api/qr/order-auth/route.ts`, `src/app/api/qr/order-auth/verify/route.ts`, `src/app/qr/QrMenuClient.tsx`, `src/app/api/qr/order-auth/route.test.mjs`, `tests/qr-tv7d-http.integration.mjs`, and `PLANS.md`.

### QR-ORDER-HISTORY-TABLE-NUMBER

The order history header now passes its existing table number to `QrStoreTitle` and reuses the order screen's `TableNumber` rendering in the same right-hand grid position. The fallback header also shows the number in the right grid when present; a missing table number creates no label. Sharing-dialog text and other instructions remain unchanged. No API or session changes.

Verification: TypeScript `tsc --noEmit`, ESLint for both changed TSX files, and `git diff --check` passed. No actual browser or mobile visual verification was performed.

### QR-UI-SECTION-DIVIDER (IN_PROGRESS)

1. Inspect existing QR history, menu category and webtoon boundaries, keeping functional and item separators intact.
2. Reuse a common section divider with the requested soft shadow and render exactly one divider at each applicable boundary.
3. Run TypeScript, changed-file ESLint and git diff --check; record visual verification limits and QR design principles.

Implementation: Added `QrSectionDivider` with a pale upper line, `0 2px 6px rgba(0, 0, 0, 0.18)` shadow and the existing pale 1px lower line in a 16px area. Replaced history order separators and the final history divider, reused it between menu categories, and show a webtoon boundary only when webtoon cards exist and no final order divider already supplies that boundary. Pending request boundaries also use the common component. Item lines, cooking progress, cart and summary controls retain their existing styling. The existing option-editor divider remains scoped to that functional UI.

QR design principles: Use the common section divider between independent content areas. Do not introduce separate dashed lines or new section divider designs. Distinguish functional status lines from content boundaries. Apply the same principles to future QR customer screens.

Verification: TypeScript `tsc --noEmit`, ESLint on the four changed TSX files and `git diff --check` passed. The browser and smartphone layouts, shadow appearance, horizontal overflow, single/multiple order presentation, and before/after screenshots were not verified in a live browser. No DB/API, deployment, server restart, commit or push was performed.

### QR-UI-ORDER-HISTORY-DIVIDER

The existing shared `QrSectionDivider` now supports viewport-width rendering for order history. Each pending request and each confirmed order round has one divider after its contents, including the last order; the separate pending-to-confirmed divider was removed. Webtoon boundary logic reuses the final order divider when present. The shared color and 0 2px 6px / 18% shadow remain unchanged. QR design principle: use this shared component for independent content boundaries; do not add separate dashed or new section divider designs.

Verification: TypeScript, changed-file ESLint and `git diff --check` passed. Actual browser/mobile rendering, order counts, horizontal overflow and screenshots remain unverified; no deployment, server restart, commit or push.

### QR-ORDER-HISTORY-CONTENT-SETTINGS (IN_PROGRESS)

1. PASS: Reviewed existing title, notice, webtoon and AI display paths. The `order` and `order_history` title fields and photos already use separate keys, while their ADM editors share one page. QR notices use the common `qr_notices` table, and QR webtoons use an authenticated API with QR visibility filtering. `system_settings.setting_value` is limited to 255 characters and cannot safely hold arbitrary multilingual ordered content. The existing AI button is explicitly suppressed in the order-history header.
2. PASS (QR-UI-2): Added isolated storage and protected APIs for four screen/position areas; the existing common `qr_notices`, title settings and rendered webtoon list were not migrated or duplicated. TEST and approved additive production schema are applied and verified.
3. PASS (QR-UI-3): Renamed the ADM title pages, added the QR Home history top/AI/bottom management layout, and implemented the reusable multilingual text/webtoon manager using the QR-UI-2 APIs. Existing common notices remain untouched.
4. PASS for implementation and automated/TEST service checks; actual authenticated Chrome/mobile verification is unavailable in this workspace. Connect QR history sections and shared webtoon cards, preserve the existing reader and scroll behavior, and verify 50px spacing, missing content and language fallbacks.
5. PASS for QR-UI-2 backend validation: TEST schema/transaction and localized QR-query checks, TypeScript, changed-file ESLint and `git diff --check` passed. Actual authenticated ADM/QR browser integration remains for the later UI phases.

The initial investigation did not modify data or schema. Subsequent implementation and verification are recorded in the QR-UI-2 section below. No deployment, server restart, commit or push was performed.

### QR-UI-1 (IN_PROGRESS)

1. Reuse the existing per-screen title and photo storage and split ADM navigation while preserving the shared business-hours and notice management routes.
2. Save a history-only AI display preference in `system_settings`, default OFF, without connecting it to customer AI runtime in this phase.
3. Verify permission, per-screen independence, settings persistence on TDK_POS_TEST when possible, TypeScript, ESLint, diff and new files.
4. Follow-up sequence: QR-UI-2 notice storage/API; QR-UI-3 ADM notice and webtoon editor; QR-UI-4 QR history rendering and integration. These phases are outside QR-UI-1.

QR-UI-1 result: QR navigation now exposes 주문내역 설정 at the existing `/tdkadm/qr/title` and 주문하기 설정 at `/tdkadm/qr/order-title`, each rendering its existing screen-scoped editor, photos and settings. Shared business hours and the existing separate notice management route remain in place. The title editor contains Korean source fields and existing fixed-program translations; it does not currently provide independent five-language title text fields, and none were removed or added in this phase.

History AI display is stored as `qr_order_history_ai_display` in existing `system_settings`, with missing value defaulting to OFF. The existing menu-manager-protected screen API accepts an optional boolean only for history and saves it with title fields in a transaction. Existing clients omitting it do not overwrite it. It is not connected to customer rendering or AI runtime. If settings fail to load, the editor is withheld to prevent saving fallback defaults over existing data. No schema migration is required.

Validation: 14 admin-navigation and QR title-model tests passed; TypeScript and changed-file ESLint passed. TEST DB `SELECT DATABASE()` verified TDK_POS_TEST; ON and OFF values were written/read inside a transaction, rolled back, and the preexisting value was verified preserved. This directly checks the existing storage mechanism, not authenticated HTTP save/reload. `git diff --check` passed; newly created TSX files were also scanned for conflict markers and trailing whitespace. Live authenticated ADM, mobile rendering, saved per-screen photos/title settings and AI preference through HTTP, and customer regression remain unverified. No production DB changes, deployment, server restart, commit or push. QR-UI-2, QR-UI-3 and QR-UI-4 remain future work as listed above.

### QR-UI-2 (PASS: storage and API basis)

1. PASS: Reviewed existing `qr_notices`, title settings, manager authentication, webtoon visibility and image access. The existing common notice data and APIs were left intact.
2. PASS: Added one additive `qr_content_items` table for the four screen/position areas. It stores one JSON translation map for `ko`, `en`, `ja`, `zh-CN`, `zh-TW`, text/webtoon type, optional linked webtoon ID, OFF-by-default visibility, sort order, per-item revision and staff audit fields. Text uses LONGTEXT-backed JSON and has no legacy 255-character setting limit.
3. PASS: Added menu-manager-protected list/create/update/delete/order APIs plus a webtoon-choice API. New items default OFF; updates preserve omitted translations and distinguish blank translations; each update/delete checks revision. Reorder validates the exact ID/revision set for one area and commits all rows in one transaction. A notice item never deletes its linked webtoon; deleting the source webtoon removes only its own FK-linked notice entries.
4. PASS: Added a QR-session-protected read endpoint/service for one requested area. It returns active localized text with Korean fallback and current webtoon title/image metadata from a single join. Webtoon entries require valid existing body data and QR display ON; external-public status is independent. Image URLs use the existing QR-session-protected image route. This endpoint is not connected to customer rendering in this phase.
5. PASS: Added `20261216_qr_content_items_TEST.sql` and `20261216_qr_content_items_PROPOSED_PRODUCTION.sql`. Applied the TEST migration after asserting `SELECT DATABASE() = TDK_POS_TEST`; temporary DB round-trip fixtures rolled back. Production preflight verified MariaDB 10.11.18, `TDK_POS`, InnoDB and FK key compatibility. Under the previously approved additive-migration scope and the user's confirmation of a recent verified backup, applied the new table only. Read-only post-check confirmed expected columns, enum types, defaults, indexes, checks, foreign keys, InnoDB/collation, and 0 rows. No notice, webtoon, order, title, or operational rows were inserted or changed. Backup path/checksum was not independently re-verified in this task.
6. PASS: Pure model and customer route tests passed 7/7. TEST DB schema/transaction integration passed; localized customer query integration passed for all five languages, OFF filtering, QR ON with external-public OFF, QR OFF with external-public ON exclusion, live webtoon title/image metadata, and Korean fallback. Synthetic fixtures were removed and cleanup was asserted.
7. PASS: TypeScript, ESLint on changed source/test files, and `git diff --check` passed. New test/migration files are UTF-8 and were checked for conflict markers/trailing whitespace. Live authenticated ADM/customer browser verification was not performed. Production application code was not deployed; production DB schema is ready for a later release.
8. Scope boundary: QR-UI-3 ADM screens and QR-UI-4 customer rendering remain TODO. No existing shared notice conversion, AI activation, actual customer display, deployment, server restart, commit or push was performed.

Files added/changed: `src/db/schema.ts`, `src/lib/qr-content-model.ts`, `src/lib/qr-content-model.test.mjs`, `src/lib/qr-content.ts`, `src/app/api/admin/qr-content/route.ts`, `src/app/api/admin/qr-content/[itemId]/route.ts`, `src/app/api/admin/qr-content/webtoons/route.ts`, `src/app/api/qr/content/route.ts`, `src/app/api/qr/content/route.test.mjs`, `db-migrations/20261216_qr_content_items_TEST.sql`, `db-migrations/20261216_qr_content_items_PROPOSED_PRODUCTION.sql`, `tests/qr-content-db.integration.mjs`, `tests/qr-content-service.integration.mjs`, `tests/qr-content-production-migrate.mjs`, and `PLANS.md`.

### QR-UI-3 (PASS: ADM management screens)

1. PASS: Reviewed QR-UI-2 item/revision APIs, title settings and the existing navigation. Kept the original page routes, content API paths, DB keys, permissions, photos, title fields, business-hours route and customer-facing labels.
2. PASS: Renamed `/tdkadm/qr/title` to QR 홈 설정 and `/tdkadm/qr/order-title` to QR 주문 설정 in the ADM menu and page heading. Renamed the existing separate time/authorization screen to QR 주문 운영 설정 to avoid two different pages sharing the QR 주문 설정 label; its route and settings are unchanged.
3. PASS: QR 홈 order is now title settings, top content, AI display, bottom content. The QR 주문 page retains its title/photo editor without unused notice controls. The AI switch saves immediately using the existing `system_settings` key and defaults to the stored value/OFF; the title save no longer sends the AI value, preventing unrelated overwrites. The API route accepts an AI-only update and rejects that field for the order screen.
4. PASS: Added a shared responsive top/bottom manager using QR-UI-2 APIs. It edits five locale text fields, searches/selects existing webtoons with thumbnail and QR ON/OFF status, preserves external/public flags, supports edit/delete/link release, per-item switches, desktop drag and mobile up/down order controls, and revision-based rollback/error messages. Deleting a webtoon link only removes its QR content item; the source is retained.
5. PASS: Navigation, QR content model/read route and standalone AI-save route tests passed (16/16 total). The TDK_POS_TEST storage round-trip passed with temporary text/webtoon rows rolled back and existing notice/webtoon counts preserved. TypeScript and changed-file ESLint passed without warnings. No schema migration or customer display change was made; no TEST content changes remain.
6. BLOCKED (environment): Actual authenticated TEST ADM CRUD/browser persistence and mobile visual checks could not be performed because no browser/Chrome-control tool or authenticated TEST browser session was available in this workspace. No screenshot is claimed. The QR-UI-2 API and TEST DB integration coverage remain recorded in the preceding section; they do not substitute for this task's browser verification.
7. PASS: Scoped `git diff --check` and UTF-8/conflict-marker/trailing-whitespace checks passed. No deployment, server restart, commit or push. QR-UI-4 customer rendering and existing notice conversion were then pending and are implemented in the following section; authenticated browser checks remain unverified.

Files added/changed for QR-UI-3: `src/app/admin/qr/title/QrContentAreaManager.tsx`, `src/app/admin/qr/title/QrHistoryAiDisplayControl.tsx`, `src/app/api/admin/qr-title/screens/[screenId]/route.test.mjs`, `src/app/admin/qr/title/QrTitleManagementClient.tsx`, `src/app/admin/qr/title/QrTitleSettingsPage.tsx`, `src/app/admin/qr/order-settings/page.tsx`, `src/app/admin/qr/order-settings/QrOrderSettingsEditor.tsx`, `src/app/api/admin/qr-title/screens/[screenId]/route.ts`, `src/lib/admin-navigation.ts`, `src/lib/admin-navigation.test.mjs`, and `PLANS.md`.

### QR-UI-4 (PASS: implementation and automated/TEST service checks; browser verification unavailable)

1. PASS: Reviewed the existing order-history title composition, protected `/api/qr/content` and webtoon APIs, five-locale fallback, shared reader/list, legacy notices, AI runtime policy and per-order `QrSectionDivider` placement. The content APIs require the existing QR session and linked webtoons are independently QR-gated; external-public OFF does not suppress valid QR content.
2. PASS: QR home fetches only the `order_history` top and bottom content areas from the existing protected API, once per selected locale. Requests are not part of the 45-second order/catalog refresh. A failed content request returns an empty area while order history remains available. Empty or all-OFF areas render no wrapper/spacing. Language changes render only matching-locale data while requests refresh, preserving order, authentication, cart and visit state.
3. PASS: Top text and linked webtoon titles render immediately below the existing title box in sort order; only titles are shown for top links. Bottom content follows the existing order-history flow with one 50px gap before the first available item; mixed text/webtoon order is retained, and the gap disappears when empty. Webtoon cards share `QrWebtoonCard` between the bottom area and independent list, with title above image, 16:10 contained image and full-card tap. A linked title/card dispatches to the existing authenticated detail API and reader. The reader's home/list/language controls remain mounted; the old automatic history webtoon list is hidden to prevent duplicate rendering while its independent list remains reachable. No new divider was added; existing per-order dividers remain.
4. PASS: Removed the unused legacy shared-notice lookup from `/qrorder`; its original rows and management API remain unchanged and `/qrorder/order` continues to use those notices. Added the QR-home assistant visibility gate: ADM preference AND existing runtime order availability AND `budgetEnforcementReady` must all be true. Current runtime returns unavailable/false, so the home button stays hidden even if its display preference is ON. This does not enable AI or call OpenAI. QR order screen title/button labels and its notice behavior were not changed.
5. PASS: QR-home visibility policy, QR content model/read route and navigation tests passed (14/14); `npx.cmd tsc --noEmit`, changed-file ESLint, and scoped `git diff --check` passed. New files passed UTF-8, conflict-marker and trailing-whitespace scans. The TEST DB service integration passed all five locales, OFF filtering, QR/public independence, Korean fallback and live webtoon title/image metadata; its UUID fixtures were removed and cleanup assertions passed. No schema migration was needed or applied, and no persistent TEST fixture remains.
6. BLOCKED (environment): Authenticated ADM/QR Chrome and mobile visual/interaction checks were not possible. Playwright/Puppeteer packages and a Chrome DevTools endpoint are unavailable. `http://127.0.0.1:3000/qrorder` returned HTTP 200, but this is not a browser rendering or authenticated QR verification. The first default integration invocation was blocked by the network sandbox; a subsequent approved TEST run completed with the project's TS loader. No screenshot is claimed. Order/cart/session continuity, rendered spacing/card appearance, title/card clicks and actual reader return remain unverified in a browser. Earlier QR-UI-1 and QR-UI-3 authenticated browser limitations remain as recorded above.
7. Scope: No DB schema/API contract, production data, QR order functionality, QR order screen design, POS/HOS/KDS/PRINT feature, deployment, server restart, commit or push was changed. Existing uncommitted work outside the QR-home files was left untouched.

Files added/changed: `src/app/qr/QrStoreTitle.tsx`, `src/app/qrorder/QrOrderHistory.tsx`, `src/app/qrorder/QrWebtoonSection.tsx`, `src/app/qrorder/QrHomeContent.tsx`, `src/app/qrorder/QrWebtoonCard.tsx`, `src/app/qrorder/page.tsx`, `src/lib/qr-home-ai-visibility.ts`, `src/lib/qr-home-ai-visibility.test.mjs`, and `PLANS.md`.

### QR-UI-5 (PASS: implementation, automated checks, and TDK_POS_TEST content integration; authenticated browser check unavailable)

1. PASS: Inspected the QR order title editor, shared QR home content manager and protected content API, table-order route, legacy notice lookup, locale/cart persistence, reader events, and AI runtime settings. The existing content schema and `/api/qr/content` already support the `order/top` area and five-language fallback.
2. PASS: QR order settings now render the existing title/photo editor, the shared `QrContentAreaManager` for `order/top`, then the assistant display control. The QR home manager remains isolated on `order_history`; only the home settings page exposes `order_history/bottom`. Existing title/photo values and shared business-hours settings remain unchanged.
3. PASS: Added the independent `qr_order_menu_ai_display` system setting through the existing title-screen API and the same ADM switch. Missing preference defaults ON to preserve the former QR-order placeholder visibility policy; the stored QR-home preference is unchanged. Customer display requires this preference, global customer order AI, table QR type, runtime order availability, and budget enforcement readiness. Current runtime reports both availability and budget readiness false, so no order AI button appears. No OpenAI call or AI activation was made.
4. PASS: Table-order mode fetches only protected `order/top` content for the selected locale. It renders localized text and title-only webtoon links below the existing title and above categories. Empty and OFF items produce no content wrapper. `/qrorder/order` no longer fetches or displays legacy shared notices, and its title preview also omits those notices. `/qr` and `/qr/wait` still use the legacy notices; source rows and management API were retained.
5. PASS: Linked titles dispatch to the existing protected webtoon detail API and reader. The invisible reader/list host is mounted only on table-order screens and defers list loading until requested; no thumbnails or webtoon cards are rendered in the order layout. Reader Home routes to `/qrorder` per the established policy. Existing table cart localStorage key, customer language provider, QR cookies/session, visitor data, menu state, category layout, bottom navigation, and order submission logic were not changed; the route's existing cart persistence reloads saved items when returning.
6. PASS: Focused API/model tests passed (9/9); `npx.cmd tsc --noEmit`, ESLint for changed source/tests, and scoped `git diff --check` passed. The TDK_POS_TEST customer-content integration passed for `order/top` and history areas, all five locales, OFF filtering, QR/public independence, and webtoon locale metadata; its synthetic rows/webtoons were removed in `finally` and cleanup assertions passed. No browser automation/authenticated TEST browser was available, so ADM CRUD visuals, actual order-screen spacing, tap-through/return, and cart continuity were not browser-verified. No screenshot is claimed.
7. PASS: No DB schema/API contract change, production data write, deployment, server restart, commit, or push. QR-UI-6 remains the next phase for whole-screen design unification and field integration checks.

Files changed for QR-UI-5: `src/app/admin/qr/title/QrHistoryAiDisplayControl.tsx`, `src/app/admin/qr/title/QrTitleSettingsPage.tsx`, `src/app/api/admin/qr-title/screens/[screenId]/route.ts`, `src/app/api/admin/qr-title/screens/[screenId]/route.test.mjs`, `src/app/qr/QrMenuClient.tsx`, `src/app/qr/QrStoreTitle.tsx`, `src/app/qrorder/QrWebtoonSection.tsx`, `src/app/qrorder/order/page.tsx`, `src/lib/qr-home-ai-visibility.ts`, `src/lib/qr-home-ai-visibility.test.mjs`, `src/lib/qr-title-settings.ts`, `tests/qr-content-service.integration.mjs`, and `PLANS.md`.

### ADM common layout desktop wheel scroll fix

1. PASS: Applied the previously Chrome-verified desktop-only shell sizing correction in `src/app/admin/admin.module.css`: at `min-width: 768px`, `.shell` uses `flex: none` while retaining `height: 100dvh`. Existing mobile sizing, independent sidebar/main scrollports, `overscroll-behavior`, Grid row, and mobile drawer/body-lock rules remain unchanged.
2. PASS: Regenerated the isolated fixture with `node docs/adm-scroll-history-probe.mjs` and drove trusted browser wheel input in isolated Chrome against the same 1024×650 viewport. Before the fix, shell measured 1510px and main/sidebar each had no internal range (1446/1446); wheel advanced 0px. After the fix, shell measured 650px; main was 586/1446 and moved 0→180px with document/sidebar fixed at 0; sidebar was 586/1364 and moved 0→180px with document/main fixed at 0. Wheel was not defaultPrevented. Short sidebar remained 586/586 with no unnecessary scroll. With body overflow locked, the main still independently advanced 0→180px.
3. PASS: The 390×650 mobile fixture retained its content-height document scrolling (`shell 1460px`, main `1404/1404`, document 0→180px); desktop-only media scoping leaves the prior mobile layout policy intact. This fixture did not exercise real touch input.
4. BLOCKED: No authenticated TEST ADM session was available, so QR Home/Order settings, notice dialogs, webtoon manager, drag interactions, actual physical mouse, real device touch, header visuals, and in-product button/input regression were not tested. The isolated fixture verifies browser layout and browser-generated trusted wheel events, not the user's deployed tab or its loaded asset version. Final confirmation in the actual ADM remains necessary.
5. PASS: `docs/adm-scroll-history-probe.mjs` and `docs/adm-scroll-diagnostics.js` remain read-only diagnostics; no DB/API, QR/webtoon feature, deployment, server restart, commit, or push was performed.

### ADM 좌측 사이드 메뉴 독립 스크롤 확인

1. PASS: 현재 소스에는 이전 Chrome 검증의 데스크톱 `.shell { flex: none }` 규칙이 `min-width: 768px`에 적용되어 있다. `.workspace`는 한 개의 `minmax(0, 1fr)` 행으로 높이를 제한하고, 데스크톱 `.sidebar`는 `min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain`을 사용한다. 메뉴 펼침 상태는 React 상태로 유지되며, 활성 메뉴가 뷰포트 밖일 때만 `scrollIntoView({ block: "nearest" })`를 호출한다.
2. PASS (isolated Chrome fixture): 현재 제품 CSS로 1024×650 픽스처의 30개 메뉴 항목을 확인했다. 사이드바는 `clientHeight/scrollHeight=586/1364`, 최하단 위치 `scrollTop=778`이었다. 신뢰된 브라우저 휠 입력 10회로 최하단에 도달했고, 반대 방향 10회로 `scrollTop=0`으로 돌아왔다. wheel은 취소되지 않았으며 본문과 문서 위치는 고정됐다. 본문 휠은 본문만 `scrollTop=860`까지 이동했고 사이드바는 0을 유지했다. 헤더 상단 위치는 0px였다. 짧은 메뉴 케이스는 `586/586`으로 자체 스크롤이 발생하지 않았다.
3. BLOCKED: 실제 인증 ADM 화면은 로컬 `http://127.0.0.1:3000/tdkadm/qr/title` 요청이 `/tdkadm/login`으로 HTTP 307 리다이렉트되어 접근할 수 없었다. 이 픽스처는 운영에 배포된 자산 버전이나 실제 메뉴 그룹을 확인하지 않는다. 따라서 운영 적용 여부, 실제 모든 하위 그룹 펼침, 상·하단 메뉴 선택 및 메뉴 이동 후 위치 유지, 실제 스크롤바 조작, 모바일 터치, 팝업·드래그 회귀는 미검증이다. 배포나 서버 재시작은 하지 않았다.
4. PASS: TypeScript 검사, CSS 파싱, 기존 재현 생성기 문법 및 생성, scoped `git diff --check` 통과. ESLint는 CSS에 매칭 설정이 없어 검사 대상에서 제외됐다는 경고를 반환했다. DB/API와 메뉴 구조·권한은 변경하지 않았다.

### ADM 매장웹툰 편집 모드 선택 버튼

1. PASS: 신규 등록기와 기존 웹툰의 장면 편집기에서 실제 `tab` 상태(`ko`/`foreign`)를 기준으로 선택된 탭만 파란색 배경·흰색 글자로 표시한다. 비선택 탭은 흰색 바탕과 기존 테두리·글자 상속을 유지하고, 포커스는 별도 `focus-visible` 외곽선으로 표시한다. 다른 도구 버튼의 표시 조건과 배치는 바꾸지 않았다.
2. PASS: `CAPTION_LANGUAGE_LABELS`를 기존 언어 코드 목록에 대응시켰다. `en`, `ja`, `zh-CN`, `zh-TW`의 표시 문구는 각각 영어, 일본어, 중국어 간체, 중국어 번체이며 옵션의 내부 value는 기존 코드다. 등록·장면 편집 및 상세 번역 선택 목록은 9rem 너비로 표시한다.
3. PASS: `webtoon-caption-import.test.mjs` 5/5, `tsc --noEmit`, ESLint on the three changed TSX files and the caption language helper/test, and scoped `git diff --check` passed. No authenticated ADM browser was available, so selected/unselected screenshots, mobile width, hover/focus rendering, and end-to-end save/preview remain visually unverified. No DB/API or translation storage change.

### ADM-SCROLL-1 — 공통 레이아웃 구조 재확인 및 SCROLL-2 route 목록

1. PASS (source): `src/app/layout.tsx` sets `html.h-full` and `body.min-h-full.flex.flex-col`; `src/app/admin/layout.tsx` passes through. Authenticated routes under `(protected)` receive one `AdminWorkspaceShell` from `(protected)/layout.tsx`. Legacy/direct page routes listed below render that same shell once from their own page wrappers. No nested shell was found. The desktop CSS in the current worktree retains `.shell {height:100dvh; flex:none}` at `min-width:768px`, header `flex:0 0 64px`, a single `minmax(0,1fr)` workspace row, and independent `.sidebar`/`.main` `overflow-y:auto` ports with `min-height:0`. No global html/body overflow lock or ADM wheel-cancel handler was found. The mobile breakpoint intentionally returns to document scrolling and hides the desktop sidebar.
2. PASS (local development asset only): `http://127.0.0.1:3000/tdkadm/login` serves the current hashed `admin.module.css` (HTTP 200); inspected CSS contains the desktop shell `flex:none`, bounded workspace row, and sidebar/main vertical scroll rules. The protected webtoon route returns HTTP 307 to login without a session. This does not identify the asset/version loaded by the customer's browser or prove an operating deployment contains the worktree changes.
3. PASS (isolated Chrome, not authenticated ADM): At 1024×650 using the actual current CSS and ADM shell/editor nesting, shell=650px, main=`586/4074px`, sidebar=`586/1100px`. Trusted wheel on a long textarea moved its own scrollTop `0→694`, then the parent main `0→180`; wheel on the image area moved main `0→3488` (bottom) and back to 0. The document and opposite scrollport stayed at 0; captured wheel events were not defaultPrevented. The fixture verifies the current source structure only, not the customer's page or loaded bundle.
4. INCONCLUSIVE (customer report): No source-level root overflow or event interception remains evident, and the controlled Chrome fixture does not reproduce a document scrollbar. The reported live behavior therefore remains unexplained. No speculative CSS or root overflow change was made; actual authenticated DOM/asset measurements are needed before a safe product correction.
5. BLOCKED: Local protected route requests redirect to `/tdkadm/login`; no authenticated TEST ADM session or production asset inspection is available. Per-route live scroll, browser document scroll, mobile/touch, popup, drag, and scrollbar behavior remain unverified. No deploy, server restart, DB/API change, commit, or push.

#### ADM-SCROLL-2 route coverage inventory

The earlier prose called this a 48-page inventory, but its table contained 46 route rows. A fresh filesystem walk found 56 page.tsx routes: 54 authenticated management routes that render the shared shell, one login route, and one legacy route that redirects to the canonical business-hours page. Eight functional routes and two special routes were missing from the old table; the refreshed inventory below includes all routes. Dynamic routes represent a route pattern, not every possible record.

Route/component source audit: all 54 management pages use one AdminWorkspaceShell, either through (protected)/layout.tsx or a direct page wrapper. The nested security layout is a gate and does not add another shell. The route/component scan found no page-level viewport-height root, extra page-wide vertical scroll owner, or ADM wheel cancellation that conflicts with the shared desktop scrollports. Existing nested scrolls found are bounded lists, text editors, tables, or modal content. The webtoon editor has no own height/overflow restriction; its nested main inherits the shared outer [data-admin-main] scrollport. No route-specific product defect was confirmed from source alone.

| Screen / route label | Route | Layout type | Sidebar scroll | Main scroll | Document scroll | Modified | Result |
|---|---|---|---|---|---|---|---|
| /tdkadm | `/tdkadm` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/ai/models | `/tdkadm/ai/models` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/ai/settings | `/tdkadm/ai/settings` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/business-closings | `/tdkadm/business-closings` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/business-hours | `/tdkadm/business-hours` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/customers | `/tdkadm/customers` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/fans | `/tdkadm/fans` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/hos/person-settings | `/tdkadm/hos/person-settings` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/hos/table-layout | `/tdkadm/hos/table-layout` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/information/[section] | `/tdkadm/information/[section]` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/information/menu | `/tdkadm/information/menu` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/item-sales | `/tdkadm/item-sales` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/legacy-sales | `/tdkadm/legacy-sales` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/localization/[section] | `/tdkadm/localization/[section]` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/login | `/tdkadm/login` | Login page (no ADM shell) | N/A | STATIC ONLY | STATIC ONLY | none | STATIC ONLY |
| /tdkadm/menus | `/tdkadm/menus` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/menus/addons | `/tdkadm/menus/addons` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/menus/categories | `/tdkadm/menus/categories` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/menus/descriptions | `/tdkadm/menus/descriptions` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/menus/images | `/tdkadm/menus/images` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/menus/options | `/tdkadm/menus/options` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/menus/promotions | `/tdkadm/menus/promotions` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr-codes | `/tdkadm/qr-codes` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr-codes/[qrCodeId]/history | `/tdkadm/qr-codes/[qrCodeId]/history` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr/auth-guide | `/tdkadm/qr/auth-guide` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr/business-hours | `/tdkadm/qr/business-hours` | Permanent redirect to /tdkadm/business-hours | N/A | N/A | N/A | none | N/A |
| /tdkadm/qr/notices | `/tdkadm/qr/notices` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr/order-settings | `/tdkadm/qr/order-settings` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr/order-title | `/tdkadm/qr/order-title` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/qr/title | `/tdkadm/qr/title` | Page wrapper -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/sales-report | `/tdkadm/sales-report` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/security/api | `/tdkadm/security/api` | ProtectedAdminLayout -> AdminWorkspaceShell (security gate) | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/security/devices | `/tdkadm/security/devices` | ProtectedAdminLayout -> AdminWorkspaceShell (security gate) | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/security/owners | `/tdkadm/security/owners` | ProtectedAdminLayout -> AdminWorkspaceShell (security gate) | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/security/staff | `/tdkadm/security/staff` | ProtectedAdminLayout -> AdminWorkspaceShell (security gate) | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/discounts | `/tdkadm/settings/discounts` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/other-payments | `/tdkadm/settings/other-payments` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/pos | `/tdkadm/settings/pos` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/pos/business-closing | `/tdkadm/settings/pos/business-closing` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/pos/kds | `/tdkadm/settings/pos/kds` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/printing | `/tdkadm/settings/printing` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/printing/nameplate | `/tdkadm/settings/printing/nameplate` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/store | `/tdkadm/settings/store` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/settings/takeout | `/tdkadm/settings/takeout` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/staff | `/tdkadm/staff` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/store-guide | `/tdkadm/store-guide` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/store-guide/[section] | `/tdkadm/store-guide/[section]` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/tables | `/tdkadm/tables` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/tv | `/tdkadm/tv` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/tv/events | `/tdkadm/tv/events` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/tv/images | `/tdkadm/tv/images` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/tv/notice | `/tdkadm/tv/notice` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/tv/playback | `/tdkadm/tv/playback` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/webtoons | `/tdkadm/webtoons` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/webtoons/[webtoonId] | `/tdkadm/webtoons/[webtoonId]` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |
| /tdkadm/webtoons/new | `/tdkadm/webtoons/new` | ProtectedAdminLayout -> AdminWorkspaceShell | STATIC ONLY | STATIC ONLY | STATIC ONLY | none | BLOCKED |

Status is not inferred from source CSS: STATIC ONLY means only route/layout code was inspected; BLOCKED means live scrolling needs an authenticated browser; N/A is a redirect or absent region. None of the authenticated route rows is marked PASS without live input.

### ADM 매장웹툰 편집 본문 스크롤 조사 (실제 ADM 원인 미확정)

1. PASS (source structure): 신규 등록 route와 상세 수정 route는 각각 `webtoons/new/page.tsx` 및 `webtoons/[webtoonId]/page.tsx`이고, 별도 route layout은 없다. 둘 다 `src/app/admin/(protected)/layout.tsx`의 `ProtectedAdminLayout → AdminWorkspaceShell` 아래에서 렌더링된다. 편집기 안쪽에는 콘텐츠용 `<main>`이 하나 더 있지만 높이·overflow 제한이나 wheel 핸들러는 없다. 실제 데스크톱 스크롤 포트는 셸의 바깥 `.main`이다.
2. PASS (isolated Chrome structure fixture): 현재 ADM CSS와 동일한 중첩 main 구조, 긴 장면/textarea 콘텐츠를 1024×650으로 재현했다. 셸은 650px, 본문 포트 `clientHeight/scrollHeight=586/4074`, 좌측 메뉴 `586/1100`이었다. 이미지 영역에서 신뢰된 Chrome wheel 입력으로 본문이 최하단 `scrollTop=3488`까지 이동하고, 역방향 입력으로 0에 복귀했다. textarea 위 입력은 textarea 자체 `scrollTop=0→694` 후 본문 `scrollTop=0→180`으로 이어졌다. 모든 기록 이벤트는 `defaultPrevented=false`; 좌측 메뉴와 문서는 움직이지 않았다.
3. INCONCLUSIVE: 현재 소스에서는 문제를 차단하는 높이·overflow 규칙 또는 wheel 취소 코드를 찾지 못했고, 동일 구조 픽스처에서도 장애가 재현되지 않았다. 따라서 실제 장애의 정확한 원인은 아직 확정되지 않았으며, 근거가 없는 제품 CSS 변경은 하지 않았다. 로컬 `http://127.0.0.1:3000/tdkadm/webtoons/new`는 `/tdkadm/login`으로 HTTP 307 리다이렉트되어 인증된 실제 편집 화면을 계측할 수 없었다. 운영/TEST 배포 자산의 이전 Flex 수정 포함 여부도 확인 불가다.
4. BLOCKED: 실제 기본/외국어 탭과 언어 전환, 모든 실제 장면, 저장/미리보기, 터치패드/기기 터치, 화면 내 여백·textarea 끝 지점별 실제 ADM 동작은 인증된 브라우저에서 미검증이다. 추가 조사는 해당 화면에서 스크롤 포트와 wheel 전후 위치를 계측해 실제 장애를 재현하는 것부터 이어간다.
5. PASS: DB/API, 편집 상태 및 공통 셸 코드는 수정하지 않았다. 운영 배포, 서버 재시작, commit, push도 하지 않았다.


### ADM-SCROLL-2 - Full route source audit (2026-12-17)

- Inventory: refreshed the route table from the actual admin page files. The earlier table had 46 rows despite its prose saying 48. The source contains 56 page routes: 54 authenticated management routes using AdminWorkspaceShell, one login route, and one legacy redirect. Eight functional routes plus the two special routes were absent from the earlier table. All 56 are now listed.
- Source findings: protected pages receive the shell once; direct legacy page wrappers also render the shell once. The security nested layout gates access but adds no second shell. Route-level scans found no additional ADM-wide viewport-height root, global wheel cancellation, or page-wide vertical scroll owner that would conflict with the shared desktop scrollports. Existing nested scroll containers are scoped to lists, editors, tables, or modal content. The webtoon editor inherits the outer main scrollport and adds no height/overflow constraint. No new source defect was proven, so no product CSS or component was changed.
- Runtime check: local development login returned HTTP 200; the protected webtoon editor returned HTTP 307 to login. The served local admin CSS asset returned HTTP 200 and contains the desktop flex:none rule plus overflow-y:auto scrollports. This verifies the local development asset only; it does not identify the customer's TEST/production bundle or cache.
- Browser coverage: zero authenticated route pages were available for live input. The 54 shell routes are marked BLOCKED, login is STATIC ONLY, and the legacy redirect is N/A in the table. Accordingly, per-route wheel movement, document scrollTop, last-content reachability, modals, mobile touch, and webtoon editor modes are not marked PASS. The existing isolated Chrome fixture is historical evidence, not a substitute for this route survey.
- Validation: TypeScript tsc --noEmit PASS; admin navigation/access/security owner regression tests 14/14 PASS; AdminWorkspaceShell.tsx and AdminSidebar.tsx ESLint PASS; admin.module.css PostCSS parse PASS; existing diagnostics scripts node --check PASS; git diff --check PASS (only line-ending advisory warnings). A broader ESLint run over all src/app/admin reports three existing errors outside this task in AdminDashboard.tsx, CustomerList.tsx, and OriginDescriptionEditor.tsx, plus one unused-variable warning in CustomerManagement.tsx. Those files were not changed.
- Safety: no database, API, product source, server, deployment, commit, or push was changed. Actual live browser validation remains required before declaring ADM-SCROLL-2 complete.


### ADM-UI - Move QR settings mobile preview to the bottom (2026-12-17)

- Updated the shared QR title settings composition used by QR Home and QR Order. Title/background photo controls remain first, followed by top notice and the AI helper display switch; QR Home additionally shows bottom notice before the existing mobile preview. QR Order has no bottom notice, so its preview follows the AI switch and all available settings.
- Kept the live preview inside QrTitleManagementClient, after the settings sections supplied through its children slot. The same client instance still owns title/photo state, so changing the preview position does not reset inputs or disconnect live updates. The existing save button stays with the title settings.
- Preserved the prior settings-load error behavior: the error and notice managers remain available, and the preview remains absent when title settings cannot load. No database, API, customer QR, or ordering logic changed.
- Validation: TypeScript PASS; ESLint on QrTitleSettingsPage.tsx and QrTitleManagementClient.tsx PASS; QR title model/label tests 10/10 PASS; tracked-file git diff --check PASS; untracked page whitespace check PASS.
- Browser verification: local unauthenticated QR Home/Order settings access redirects to ADM login; PC/mobile visual placement, save interaction, and live preview refresh were not verified in an authenticated browser. No deployment, server restart, commit, or push.


### MENU-CATEGORY-2 메뉴분류 외국어 등록 — PASS (2026-12-18)

- ① 기존 분류 번역 저장 구조와 고객 QR 사용 위치 점검 ② 분류별 등록 팝업을 기존 불러오기·저장 흐름에 연결 ③ 격리 TEST의 인증 ADM, 고객 QR과 데이터 보존 검증.
- TEST와 운영의 읽기 전용 스키마 조회에서 `menu_localization_entries.category_id`, `menu_categories` 외래키, `uq_mle_category(category_id,field_code,locale_code)`를 확인했다. 기존 `/api/admin/localization`의 `CATEGORY/name` 계약과 QR 카탈로그 `C:<분류 ID>:name`을 재사용한다. 신규 SQL 또는 API 변경이 필요 없다.
- `MenuCategoryManagementClient.tsx`에 분류별 외국어 등록 버튼을 배치하고 분류 페이지의 종전 하단 번역 편집기를 대체했다. 기존 메뉴설명 불러오기·전체 저장 UI를 `MenuTranslationEditor.tsx`로 공유하고 공통 번역 입력창은 분류명에서 단일 줄바꿈을 보존한다. 붙여넣기 적용은 초안에만 반영하며 기존 번역 덮어쓰기 확인, 저장 전후 조회, 실패 언어별 재시도를 유지한다. 색상 컴포넌트, QR 타이틀 및 스크롤 코드는 유지했다.
- 인증된 TEST Chrome PC와 모바일 에뮬레이션에서 팝업 스크롤, 기존 번역 조회, 형식 오류 시 초안 유지, 덮어쓰기 확인·취소, 단일 줄바꿈 보존, 적용 전 DB 상태, 직접 수정, 전체 저장과 새로고침 후 값을 검증했다. 일본어 쓰기 한 건에 503을 모의했고 다른 세 언어의 저장 성공 및 일본어만 재시도한 결과를 DB에서 확인했다. 다른 분류의 번역은 유지됐다.
- 실제 TEST QR 스캔으로 주문 화면에 들어가 한국어와 네 외국어를 같은 화면에서 전환했다. 분류 탭과 목록 그룹 이름, 미등록 번역의 한국어 대체, 분류 선택·가로 스크롤·Sticky, QR 카탈로그 분류 순서·연결·색상을 확인했다. 36px 색상 버튼, 팔레트 11색, HEX 저장과 합성 분류 추가·이름 저장·미사용·순서 변경이 통과했다. 메뉴설명 불러오기와 저장 버튼, 인증된 POS·HOS 카탈로그 한국어 분류명도 확인했다.
- 관련 단위 테스트 30건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과. 합성 직원·세션·테이블·QR·메뉴·분류·번역을 정리했고 기존 분류·메뉴 관계·분류 번역이 검증 전후 일치했다. 실제 모바일 기기, POS·HOS·KDS 화면 렌더링 및 운영 고객 화면은 미검증이다. 운영 스키마에 기존 구조가 있어 이번 기능 전용 마이그레이션은 필요하지 않다. 운영 DB 변경·운영 배포·기존 서버 재시작·커밋·푸시는 없었다.

### MENU-CATEGORY-1 메뉴분류 색상 선택 UI — PASS (2026-12-18)

- ① 기존 분류 카드·팔레트·저장 API와 ADM 스크롤 확인 ② 색상 버튼과 한 번에 하나만 열리는 팝오버 연결 ③ 격리 TEST의 선택·취소·저장·스크롤 및 정적 검사.
- `MenuCategoryManagementClient.tsx`의 분류명 오른쪽에 36px 저장 색상 버튼을 배치하고 항상 펼쳐져 있던 색상 영역을 제거했다. `MenuCategoryColorPopover.tsx`가 기존 11색, 사용자 지정 색상 선택기, HEX 입력·검증, 기본색, 미리보기를 제공한다. 브라우저 최상위 팝오버 레이어를 사용하고 버튼과 현재 화면 크기에 맞춰 위 또는 아래로 배치한다.
- 편집값은 열린 팝오버 안에서 관리하고 닫기·외부 클릭·Escape·분류 변경 시 폐기한다. 기존 색상 PATCH와 저장 안내를 재사용하며 저장 확인 후에만 카드 색상을 바꾼다. API, DB, QR Sticky와 기존 외국어 등록 코드는 유지했다.
- 인증된 격리 TEST Chrome 1280×700에서 같은 조건의 카드 높이가 297px에서 100px로 줄었다. 팝오버를 열어도 두 카드의 높이가 유지됐고 좌측 메뉴와 우측 본문 휠 스크롤이 정상 작동했다. 화면 하단에서 팝오버가 버튼 위로 열렸으며 390×844 모바일 에뮬레이션에서 터치로 열고 화면 경계 안에 배치되는 것을 확인했다.
- 팔레트 11색·선택 표시·미리보기, HEX 오류 차단·정상 HEX, 기본색 저장, 저장 오류 모의 응답 표시와 재시도, 외부 클릭·닫기·Escape·다른 분류 전환, 새로고침 후 저장색 유지 통과. 합성 분류 추가·이름 저장·사용/미사용·순서 변경과 연결 메뉴 수, QR 카탈로그의 색상, 인증된 POS·HOS 카탈로그의 분류명과 색상을 확인했다. 기존 분류 행과 메뉴 연결 값은 검증 전후 동일했다.
- 관련 단위 테스트 21건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과. 합성 데이터와 격리 환경을 정리했다. 모바일 실기기, POS·HOS 화면 렌더링 및 QR Sticky 실화면 회귀는 이번 시험에서 실행하지 않았다. 운영 DB·배포·기존 서버·Git 이력은 변경하지 않았다.

### 메뉴설명 외국어 전체 번역 저장 — PASS (2026-12-18)

- ① 기존 언어별 저장과 빈 입력·충돌 정책 점검 ② 네 탭의 전체 저장 및 부분 실패·재시도 처리 ③ 격리 TEST ADM과 관련 검사로 저장·재조회·회귀 확인.
- `MenuDescriptionTranslations.tsx`에서 메뉴명·간단설명·상세설명·원산지마다 외국어 입력창 아래 오른쪽에 전체 번역 저장 버튼 하나를 배치했다. `TranslationPanel.tsx`의 입력창·원산지 편집기·저장 상태 표시를 공유하고 기존 불러오기 버튼과 미저장 메뉴 전환 보호를 유지한다.
- `localization-client.ts`가 기존 `/api/admin/localization`의 언어별 POST를 en → ja → zh-CN → zh-TW 순서로 사용한다. 시작 시 메뉴·항목·입력 스냅샷을 고정하고 수정한 언어만 저장한다. 초안 변경이 없을 때에는 기존의 오래되거나 미확인된 번역을 확인해 저장하는 동작을 유지한다. 빈 입력은 전송하지 않는다. 원문 해시·이전 번역값이 충돌하면 기존 데이터와 입력 초안을 유지한다. 각 쓰기 결과를 GET 재조회로 확인하고, 부분 실패는 언어별 원인을 표시한다. 응답 유실 후 재시도할 때 이미 반영된 값은 재조회에서 확인해 다시 전송하지 않는다.
- 정상 인증된 격리 TEST Chrome의 PC 화면 및 390×844 모바일 에뮬레이션에서 네 탭의 버튼·불러오기·16개 번역 저장 및 새로고침을 확인했다. 브라우저에서 일본어 요청 1건에 HTTP 503을 모의해 나머지 3건의 실제 DB 저장, 부분 실패 표기 및 일본어만 재시도하는 동작을 확인했다. 중복 클릭, 저장 중 메뉴 차단과 탭 이동, 한 언어만 수정할 때 나머지 번역 보존, 빈 입력과 기존 값 보존, 한국어 및 다른 메뉴 보존도 통과했다.
- 관련 단위 테스트 31건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과. 기존 QR 카탈로그가 네 항목의 외국어 번역을 반환했고 고객 QR에서 한국어와 네 외국어 메뉴명을 확인했다. 합성 TEST 데이터 정리. 모바일 실기기 및 운영 화면은 미검증이며 API 계약·DB 스키마 변경, 운영 배포, 기존 서버 재시작, 유료 AI 호출, 커밋·푸시는 없었다.

### 메뉴설명 외국어 번역 일괄 불러오기 — PASS (2026-12-18)

- ① 네 탭의 초안·저장·글자 수 제한 확인 ② 공통 파싱과 붙여넣기 팝업 적용 ③ 정적 검사 및 격리 TEST ADM에서 저장·재조회·메뉴 전환 검증. 기존 한국어와 개별 번역 API·DB는 유지한다.
- `MenuDescriptionManagementClient.tsx`의 기존 네 탭에 `MenuDescriptionTranslations.tsx`를 연결했다. 버튼은 제목불러오기, 간단설명불러오기, 상세설명불러오기, 원산지불러오기다. `menu-translation-text.ts`가 CRLF/LF와 연속 빈 줄을 처리하고 영어·일본어·중국어 간체·중국어 번체 네 영역만 적용한다. 설명의 일반 줄바꿈을 유지하고 메뉴명 한 줄 제한 및 기존 저장 길이 기준을 검사한다.
- `TranslationPanel.tsx`에서 현재 탭 초안에만 적용하고 원산지 입력기에 바로 반영한다. 기존 번역이 있고 값이 달라지는 경우 팝업에서 확인받는다. 같은 값은 기존 원산지 서식과 초안을 유지한다. `menu-localization.ts`는 같은 저장 길이 검사를 재사용한다. 적용 자체는 DB 쓰기와 AI 호출 없이 기존 미저장 감지에 연결한다.
- Chrome PC 1280×900 및 모바일 에뮬레이션 390×844에서 인증된 ADM을 검증했다. 네 탭·네 언어 매핑, 팝업 취소, 형식·길이 오류, 덮어쓰기 취소/확인, 같은 데이터 적용, 탭 이동, 미저장 상태의 메뉴 변경 보호와 기존 상태 표시를 확인했다. 첫 적용 뒤 DB 번역 행은 0건이었고 기존 저장 버튼으로 16건을 저장한 뒤 새로고침에서 재조회했다. 기존 API가 네 필드의 번역을 반환했고 TEST 고객 QR 메뉴에서 한국어와 네 외국어 메뉴명 표시를 확인했다. 한국어 원문과 두 번째 합성 메뉴는 변경되지 않았다.
- `menu-translation-text.test.mjs` 외 관련 테스트 26건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과. 임시 TEST 데이터와 격리 서버를 정리했다. 모바일 실기기는 미검증이다. 운영 배포·기존 서버 재시작·커밋·푸시는 하지 않았다.

### QR 홈 안내문 2건 및 AI 도우미 미표시 조사 — TEST PASS (2026-12-17)

- ① 대상 원본·연결·설정의 DB와 고객 조회 조건 확인 ② 격리 TEST의 정상 인증으로 ADM 저장·재조회 및 고객 브라우저 검증 ③ 확인된 결함만 수정하고 회귀 및 합성 데이터 정리. 운영 DB와 AI 정책은 읽기 전용으로 조사한다.
- 상단 TEST: `20여년 김치찌개 하나로 지켜온 맛의 비결` 원본 1번(텍스트·이미지)과 상단 링크 193번이 존재한다. 링크는 OFF, 정렬 0, 원본 참조 정상이며 ADM과 저장된 값이 일치했다. 인증 고객 API 200에서 항목은 제외됐다. 표시 조건은 링크 스위치이며 원본의 별도 ON/OFF는 연결 콘텐츠 표시 조건에 사용하지 않는다.
- 하단 TEST: `라면사리 맛있게 먹으려면~`은 웹툰 유형으로 링크 60번에서 웹툰 3번을 참조한다. 링크와 웹툰의 QR 표시가 ON, 정렬 0, 장면 11개이며 대표 이미지 HTTP 200을 확인했다. 인증 고객 API 200에서 웹툰이 반환되고 390×844 Chrome에서 제목·대표 이미지 로드 및 스크롤 접근을 확인했다. 빈 주문내역의 첫 viewport에서 카드의 상단은 327.5px이었다. 비인증 고객 API는 기존과 같이 401이다.
- AI: TEST의 ADM/API/DB 표시 설정은 ON이고 미리보기에는 도우미가 보였다. 고객 화면에서는 `getAiRuntimeSettings()`의 `orderAvailable=false`, `budgetEnforcementReady=false`로 숨겨졌다. TEST 주문용 활성 모델 2개에 현재 승인 단가가 있으나 주문 기본 모델, 고객별 주문 횟수 제한, 키 메타데이터·저장 청크, 2026-12 GLOBAL/CUSTOMER 예산·요청 상한 행은 미등록이다. 기존 원화 주문 월 한도 100,000원은 비용 예약의 GLOBAL/CUSTOMER 월 예산 설정과 별개다. QR 홈의 고객 가용성 게이트는 비용 예약·정산 및 고객 이용 제한을 안전하게 연결한 후 검증할 항목이다. 유료 provider 요청은 실행하지 않았다.
- 운영 읽기 전용: 상단 원본은 있으나 QR 홈 연결이 0건이고 `qr_content_items`의 ENUM은 text/webtoon, `notice_id` 없음. 현재 서비스 쿼리의 참조 조인은 읽기 전용 조회에서 `ER_BAD_FIELD_ERROR`로 재현됐다. 비슷한 제목의 웹툰은 있으나 홈 연결이 없고 QR 홈 AI 표시 저장행과 주문용 모델·승인 단가, 이번 달 고객·전체 예산도 없다. 해당 운영 배포의 인증된 HTTP 및 렌더링은 실행하지 않았다. 기존 제안 마이그레이션을 운영에 적용하려면 백업·승인과 스키마 대조가 선행돼야 한다.
- 격리 TEST PASS: 실제 ADM 신뢰·PIN 로그인 및 고객 QR 스캔, 합성 상·하단 링크의 OFF/ON 즉시 저장·ADM 새로고침 유지·고객 새로고침 반영, 글자/이미지와 웹툰 혼합, 다섯 언어, 관리자 미리보기와 고객 글자 속성, QR 주문 상단, 기존 원본·연결 해시 일치. 기존 하단 항목이 있어 전체 재정렬은 실행하지 않았다. 변경은 `tests/qr-notice-final2-http.integration.mjs`와 이 기록이며 제품 코드 수정이 필요한 TEST 결함은 재현되지 않았다.
- 기존 3000 서버 비교: `127.0.0.1` 브라우저의 ADM과 고객 QR에서 React 초기화 대기가 실패했다. 같은 고객 세션으로 직접 요청한 콘텐츠 API는 200이고 하단 웹툰도 반환됐지만, 브라우저에서 콘텐츠 API와 다른 QR API 요청이 시작되지 않았다. 브라우저 Origin을 포함한 Next 개발 폰트는 3000의 `127.0.0.1`에서 403, `localhost`에서 200이었다. Next 개발 서버의 출처 허용 목록과 일치해 테스트 기본 주소를 `localhost`로 바꿨다. 3017은 127.0.0.1로 바인딩돼 같은 출처로 폰트 200이며, 실제 하단 카드 진입 후 웹툰 장면 이미지 로드까지 통과했다.
- 기존 서버 `http://localhost:3000`에서 정상 ADM 로그인·저장·새로고침, 고객 QR의 합성 상·하단 ON/OFF, 기존 하단 웹툰 이미지, 5개 언어를 모두 재검증했다. 관련 단위 테스트 22건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과. 합성 데이터·감사 이벤트와 임시 저장소를 정리했고 기존 안내문·연결 해시가 일치했다. 기존 서버는 재시작하지 않았으며 격리 서버·복사본만 정리했다. 실제 고객의 접속 주소, 운영 인증 브라우저와 모바일 실기기는 미검증이다.

### QR Home customer content refresh and AI display diagnosis (2026-12-17)

- Confirmed the QR Home bottom link in `TDK_POS_TEST`: active `order_history` / `bottom` webtoon content row, linked webtoon has QR display enabled and a thumbnail. A read-only call to `listCustomerQrContent("order_history", "bottom", "ko")` returned that same item with its title and thumbnail URL. External-public status is not used as a QR visibility gate; QR display is the relevant policy.
- Root cause in the customer client: top and bottom content were fetched only once on mount or locale change. Any transient API/auth/network error was converted silently to an empty list, and the page did not retry on focus, visibility restore, or later settings changes. Updated the fetch lifecycle to refresh on mount, every 45 seconds, browser focus, and visibility restore. Each request is abortable; a failed refresh retains the last successful area rather than erasing it. API remains `no-store` and retains its QR-session authorization check.
- Fixed the existing QR content service integration test to isolate its uniquely inserted TEST rows. Previously it asserted the first returned item in a database that already contains valid content, so it failed against unrelated existing rows. The test now filters results to the test-created content IDs and cleans up its own synthetic rows.
- AI helper finding: the ADM preference is stored as ON in TEST, but customer rendering intentionally also requires runtime `orderAvailable` and `budgetEnforcementReady`. `getAiRuntimeSettings()` currently hardcodes both false until provider integration and budget enforcement are implemented. The helper therefore remains hidden even with the display preference ON. This was not bypassed or enabled; paid-call and budget safeguards remain intact.
- Validation: read-only TEST DB service check PASS; QR content integration PASS (all five locales, active filtering, QR/public independence); AI visibility tests 2/2 PASS; TypeScript `tsc --noEmit` PASS; ESLint on changed component/test and AI visibility test PASS; scoped `git diff --check` PASS.
- Browser verification: no authenticated QR customer browser/session was available, so actual rendered cards, click-through, ON/OFF changes, ordering, mobile scroll, and the customer API HTTP response were not verified in a live browser. No production DB access/change, OpenAI call, deployment, server restart, commit, or push.


### QR Home and QR Order integrated mobile preview (2026-12-17)

- Unified customer-facing AI helper wording in the QR copy catalog across Korean, English, Japanese, Simplified Chinese, and Traditional Chinese. Kept translation keys, API fields, system-setting keys, and runtime checks unchanged.
- Moved the QR content managers and AI display switch into the same client composition as the 390 × 800 mobile preview. The preview now uses the current local title/photo settings, its own screen's top-content list, and (QR Home only) the bottom-content list. Saved create/edit/delete, active toggle, reorder, and AI switch state updates flow into the preview without a page reload. QR Order remains limited to its own top content and has no bottom-content section.
- Reused `QrStoreTitle` for title, photos, left/right text, footer, and AI area; reused `QrWebtoonCard` for bottom linked-webtoon cards. Top notices are centered; top webtoon links show only the title. The bottom preview preserves the customer 50px separation and title-above-image card layout. The preview viewport retains 390 × 800 and scrolls internally. When AI display is OFF, `QrStoreTitle` omits the entire AI section so it leaves no reserved gap. Admin preview follows the stored display preference regardless of runtime AI readiness; customer-side AI safety gating was not changed.
- Added `qr-content-preview-model` to map active content in saved order, suppress QR-disabled webtoon links, and retain the canonical Korean text/title fallback in this preview. Added unit coverage for order, active state, QR visibility, and empty content.
- Validation: TypeScript PASS; ESLint on changed files PASS; combined QR content preview/model (including five-locale AI naming), QR content model, QR title model, AI gate, and customer content API tests 19/19 PASS; TDK_POS_TEST QR content DB transaction test PASS (synthetic changes rolled back); QR content service integration PASS (five locales, active filtering, QR/public independence, live linked webtoon); scoped `git diff --check` PASS.
- Browser verification: authenticated ADM browser interaction and visual inspection of both previews were unavailable. Real UI checks for saved content actions, AI toggle reflection, 390 × 800 clipping/scroll, and screen-to-screen isolation remain unverified. No schema/API change, paid AI call, production change, deployment, server restart, commit, or push.


### QR order visual separation (2026-12-17)

- Changed both pending-request and accepted/current-round order title strips to `#DFE8F2`; retained existing radius, padding, text colors, and white order-detail surface.
- Updated the shared `QrSectionDivider` to a 15px `#F4F6F8` area, top line `#C5CDD6` with a soft `0 2px 6px rgba(0, 0, 0, 0.15)` shadow, and bottom line `#DFE4EA`. All existing divider consumers use the same component, including order boundaries and QR menu category separation.
- No DB/API or order rendering logic changed. Browser visual review on one/multiple orders and mobile was unavailable; static validation recorded after implementation.


### QR cooking progress line emphasis (2026-12-17)

- In the shared `QrCookingProgressLine`, fixed every progress track to a 6px-high box and vertically centered the stroke. The current blue stage is 6px; previous and upcoming gray stages are 2px. During the table-boil timer, elapsed red segments are 6px and remaining gray segments are 2px. Segment ratios, rounded track ends, labels, status logic, and order layout remain unchanged; the reserved track height prevents text position from shifting as stages change.
- Updated the display regression test to assert active/inactive thickness and the shared fixed-height centerline.
- Validation: QR cooking progress display and status-logic tests, TypeScript, changed-file ESLint, and scoped `git diff --check` PASS. No DB/API or cooking workflow changes.
- Browser verification: blue/red state appearance and mobile visual stability were not checked in an authenticated customer browser; CSS geometry and source-level regression assertions were checked. No production deployment or server restart.


### QR order history option text removal (2026-12-17)

- Removed selected-option labels from both pending QR request rows and accepted/POS order-history rows. The menu, quantity, amount, discounts, and cooking progress remain; the existing centered three-column row layout now has no option-only block or spacing.
- Kept option labels in the bottom order summary and retained all option data, lookup, price, and cooking logic. Cart/QR ordering and POS/HOS/KDS screens were not changed.
- Added display regression tests covering both history row paths, consistent item alignment, and retained summary option labels.
- Validation: QR order-history option display tests, TypeScript, changed-file ESLint, and scoped `git diff --check` PASS. No DB/API change, deployment, or server restart.
- Browser verification: actual customer mobile rendering with option and non-option items was unavailable; browser visual regression remains unverified.

### QR 주문내역 타이틀 고정 복구 (2026-12-17)

- 원인 확인: `QrStoreTitle`의 주문내역 타이틀 박스에는 현재 `position: sticky`가 없었다. 또한 주문내역 패널/타이틀을 감싼 부모가 주문 목록 직후 닫히고, 하단 안내문과 웹툰은 그 바깥의 `main` 형제 요소로 렌더링됐다. 따라서 sticky만 추가해도 주문 목록 끝에서 고정이 풀리는 구조였다. 현재 Git 기준 소스에도 sticky 클래스가 없어 이전 구현이 언제 제거됐는지는 저장소 변경만으로 특정하지 못했다.
- 수정: 주문내역 전용 타이틀 박스에만 `sticky top-0`을 적용했다. 주문내역 페이지의 전체 너비 부모를 타이틀부터 하단 안내문·웹툰까지 이어지게 하고, 기존 폭 제한 및 패널 드래그 입력은 주문내역 부분에 유지했다. 주문집계 패널과 하단 메뉴는 기존 위치·동작을 유지한다. DB/API 및 주문 상태 로직은 변경하지 않았다.
- 회귀 테스트 원칙: QR 공통 레이아웃, 문서 스크롤, 안내문/웹툰 배치 변경 시 아래 항목을 함께 확인한다: 최초 위치에서 타이틀 표시, 타이틀이 viewport 상단에 닿은 뒤 고정, 주문이 없거나 여러 건인 경우 고정, 하단 안내문 및 여러 웹툰 끝까지 고정, 위로 스크롤할 때 원래 흐름으로 복귀, 집계 패널 열기/닫기 및 모바일 스크롤 유지.
- 검증: `qr-order-panel-geometry.test.mjs` 6/6 PASS, TypeScript PASS, 두 변경 TSX 파일 ESLint PASS, scoped `git diff --check` PASS. 이 기하 테스트는 패널 위치 계산을 검증하며 실제 sticky 렌더링 검증을 대체하지 않는다.
- 실제 인증된 TEST 고객 브라우저에 접근할 수 없어 화면 최초/상단 고정/웹툰 끝까지 유지/복귀, 주문 0건·다건 및 모바일 검증은 미검증이다. 운영 배포·서버 재시작은 하지 않았다.

### QR 주문집계창 접힘 높이 축소 (2026-12-17)

- 접힌 상태의 표시 높이와 드래그 스냅 기준을 68px에서 40px로 맞췄다. 접힌 헤더는 12px 상단 라운드, 위쪽 중앙의 36×3px 손잡이와 한 줄 정보/금액 표시로 구성했다. 버튼 전체 터치, 위로 밀기, 닫기/펼치기 애니메이션은 유지한다.
- 펼친 상태의 68px 헤더, 모서리, 본문 및 요약 금액/인원/품목 계산은 바꾸지 않았다. 하단 고정 메뉴와 QR 주문내역 타이틀 sticky 구조도 수정하지 않았다.
- 요약 패널 모델/표시 및 주문내역 패널 기하 테스트 10/10 PASS, TypeScript PASS, 변경 파일 ESLint PASS. 실제 모바일 브라우저의 물리 높이, 터치 반복, 하단 메뉴 겹침 및 sticky 회귀는 인증된 TEST 화면에 접근할 수 없어 미검증이다. DB/API, 배포, 서버 재시작은 하지 않았다.

### QR 매장웹툰 목록 간소화 (2026-12-17)

- 목록 제목의 기본값 `웹툰 이야기`를 QR 다국어 사전의 `매장웹툰` 명칭으로 표시하고, 기존 ADM 사용자 지정 제목은 유지한다. 제목 왼쪽에 QR 하단 메뉴와 같은 펼친 책 SVG를 두고 1px 연회색 밑줄을 적용했다.
- 공통 웹툰 카드는 흰 배경, 테두리/그림자/라운드 제거, 제목 중앙 정렬 및 제목 아래 8px 간격, 원본 비율을 보존하는 16:10 `object-contain` 이미지로 정리했다. 목록은 1열 세로 배치와 24px 행 간격을 사용한다. 전체 버튼을 눌러 본문으로 이동한다. QR 홈 하단 안내문 웹툰도 이 카드를 재사용하고 별도 목록 제목은 추가하지 않는다.
- 고객 표시용 제목/열 배치만 조정했으며 DB/API 및 저장 데이터는 변경하지 않았다. 기존 ADM 제목 설정은 유지되고 고객 목록은 요청에 따라 한 열로 표시한다.
- 새 카드/목록 표시 회귀 테스트 3/3 PASS, TypeScript PASS, 변경 파일 ESLint PASS, scoped `git diff --check` PASS. 실제 모바일 브라우저의 긴 제목 줄바꿈 및 이미지 크기 시각 확인은 수행하지 못해 미검증이다. 운영 배포·서버 재시작은 하지 않았다.

### QR 매장웹툰 화면 전환 및 하단 메뉴 복구 (2026-12-17)

- 원인: QR 홈 sticky 변경에서 주문내역 영역을 높이기 위해 `QrWebtoonSection`이 `z-20` 조상 stacking context 안으로 이동했다. 웹툰 목록은 `z-60`, 리더는 `z-90`이어도 조상의 `z-20` 경계를 벗어나지 못해 바깥 QR 주문집계(`z-40`)와 하단 메뉴(`z-50`)보다 아래에 표시됐다. 기존 독립 fixed 화면이 자손 stacking context 안에 들어간 것이 홈 UI 잔류의 원인이다.
- 복구: 목록과 QR 웹툰 리더를 `document.body` Portal로 렌더링해 홈 stacking context 밖에서 각각 `z-80`/`z-90`으로 전환한다. 목록/본문에서 흰 화면 전체가 홈 제목·집계창·선풍기·하단 메뉴를 가리며, 홈 복귀 시 기존 화면 상태를 복원한다. 목록과 리더는 공통 4칸 메뉴 `홈 → 웹툰목록 → 언어선택 → 주문하기`를 사용한다. 리더 메뉴는 기존 손잡이·위로 밀기·숨김 애니메이션을 유지한다. 언어 설정과 QR 주문 경로를 재사용했고 공개 웹툰 화면 메뉴는 변경하지 않았다.
- QR 홈 하단 웹툰 클릭은 리더 Portal로, 홈 하단 매장웹툰 버튼은 목록 Portal로 이동한다. 목록/본문의 홈 및 목록 전환, 주문 이동과 콘텐츠 스크롤을 유지한다. DB/API/주문 인증은 변경하지 않았다.
- QR 하단 메뉴 및 웹툰 화면 전환 회귀 테스트 6/6 PASS, TypeScript PASS, 변경 파일 ESLint PASS, scoped `git diff --check` PASS.
- 실제 TEST 브라우저 검증은 미실시: 로컬 3000 포트의 테스트 서버가 실행 중이지 않았고 인증 브라우저 세션이 없었다. 홈/목록/본문 전환, 실제 layering, 반복 언어 변경, 주문 이동, sticky 및 긴 웹툰 하단 동작은 미검증이다. 운영 배포·서버 재시작은 하지 않았다.

### QR 고객 인증 조기 만료 조사 (2026-12-17)

1. PASS — 소스, 로컬 TEST 서버의 실제 DB 및 응답, 브라우저의 쿠키 보유 여부를 확인했다.
2. PASS — TEST HTTP에서 일반 QR·초대·ADM 테스트 재사용 조건과 모의 시각을 검증했다. 실제 화면 검증과 장기 실측은 아래 미검증 범위로 남겼다.
3. PASS — 제보 환경은 TEST 1번 테이블의 ADM ‘테스트창 열기’로 확인됐다. 이 진입점의 별도 30분 인증과 기존 쿠키 재사용을 실제 TEST API로 재현했다. 제보 순간과 일치하는 요청 기록은 발생 시각 미상으로 특정하지 못했다.
4. BLOCKED — 현재 실행 중인 TEST 화면에서 React 본문과 자동 폴링이 시작되지 않아 실제 화면을 열어 둔 상태의 15·30·60분 비교를 검증하지 못했다.

| 항목 | 현재 소스와 TEST에서 확인한 기준 |
| --- | --- |
| 일반 고객 최초 스캔 및 승인 전 | 최초 QR 토큰 DB 생성 시각부터 360분. 스캔 응답의 테이블 인증 쿠키는 `Max-Age=21600`, `Path=/`, `HttpOnly`, `SameSite=Lax`다. HTTPS 조건에서 `Secure`를 붙인다. 같은 유효 세션 재스캔은 쿠키를 재발급하지 않는다. |
| 첫 QR 주문 승인 후 | 회차의 첫 승인 주문을 `accepted_at` 순으로 선택하지만 만료 덧셈은 해당 QR 토큰의 `created_at`에 360분을 더한다. POS 선주문 회차는 유효 초대의 발급자 또는 가장 이른 활성 QR 토큰 생성 시각이 대체 기준이다. POS 식사 회차 자체는 별도의 OPEN/CLOSED 상태로 관리된다. |
| 초대 링크·신규 초대 고객 | 회차의 종료 시각까지. 새 초대 쿠키는 초대와 회차의 남은 시간 중 짧은 값으로, 최대 360분이다. 해당 회차가 이미 330분 넘게 진행됐다면 30분 미만도 가능하다. 기존 동일 테이블 토큰을 재사용하는 가입은 쿠키를 재발급하지 않는다. |
| ADM 개발 테스트 세션 | 30분, 회차에 연결된 경우 남은 회차 시간 이내. 개발 모드와 실제 `TDK_POS_TEST`에서만 인정한다. 일반 실물 QR은 TEST에서도 일반 360분 경로를 사용한다. |
| 브라우저 저장소 | 테이블 자격 증명은 HttpOnly 쿠키에 있다. localStorage는 장바구니·언어·주문전송 인증 시도의 ID/만료/검증 상태 등을 보존한다. sessionStorage는 주문 화면 이벤트 식별 등에 사용한다. 주문전송용 인증 시도는 2분이며 별개의 흐름이다. 방문 추적용 쿠키도 테이블 권한과 별개다. |
| 미사용 및 갱신 | 주문내역은 보이는 동안 5초 간격과 창 활성화·네트워크 복구 시 조회한다. 숨김 시 요청을 중단한다. 성공 조회는 DB 활동 시각만 갱신하며 쿠키 및 만료 기한을 연장하지 않는다. 마지막 활동 시각을 기준으로 한 유휴 만료는 없다. |

**같은 안내가 나오는 경로**

- `QrOrderHistory.tsx:557`은 `401`과 `409`를 함께 처리하고 `AUTH_EXPIRED`만 별도 만료 문구로 표시한다. 주문 조회의 `SESSION_CONFLICT`는 미연결 QR로 여러 OPEN 회차를 찾았을 때, `VISIT_ENDED`는 응답 직전 조회 중인 회차의 OPEN 상태를 잃었을 때 발생한다. 두 경우에 화면 데이터가 비워지고 같은 재스캔 문구가 선택된다. Git blame에서 이 화면 분기는 2026-11-21부터 확인되며 최근 웹툰 전환 변경에서 추가된 코드가 아니다.
- 쿠키 없음·손상·교체·호스트/브라우저 컨텍스트 차이, 일치하는 활성 DB 토큰 없음, 직원 토큰 취소, 테이블 비활성, 연결 회차 종료·취소, 미연결 QR 링크 변경·비활성, 일부 결제 종료는 `401 AUTH_REQUIRED` 경로다. 쿠키를 이미 잃으면 서버는 원래 쿠키가 기한을 넘겼는지 구분할 수 없다. 결제 증거가 있는 종료 회차는 `200 PAYMENT_COMPLETED`로 구분한다. 결제의 미연결 QR에는 이 회차 결제 분류가 적용되지 않을 수 있다.
- 와이파이 단절·요청 중단·응답 지연·파싱 실패·일반 5xx는 주문내역 갱신에서 별도 조회 오류 경로를 사용한다. QR 주문 페이지의 초기 인증 조회 예외는 별도로 고객 미확인 상태로 표시될 수 있다. 정상 새로고침, 동일 호스트 화면 이동·언어 변경·웹툰 요청, 탭 숨김/복귀, 정상 POS 추가 주문·수정과 개발 HMR에는 테이블 쿠키를 지우는 경로가 없다. POS 전체 취소나 회차 종료는 별개다.

**재현 및 환경**

- TEST 1번 테이블은 24시간 조회에서 열린 식사 회차 1건, 관련 종료·QR 강제 취소 기록 0건이었다. 생성 11:09:32의 미연결 QR 행은 활동 시각을 KST로 환산하면 11:39:28로, 생성 후 29분 56초다. 생성 09:55:16 행도 29분 45초에 마지막 활동이 기록됐다. DB에 개발용 접두사가 해시로 저장되므로 이 두 행을 브라우저의 제보 세션으로 식별하지는 않았다. `last_active_at`에는 Drizzle이 JS Date를 UTC 문자열로 넣고, `created_at`은 DB 기본값 KST로 기록되어 raw 차이가 약 9시간 난다. 현재 만료 비교는 같은 DB의 `created_at`과 `CURRENT_TIMESTAMP`를 사용하므로 이 활동시각 차이가 만료를 앞당기지는 않는다.
- 실제 `POST /api/admin/qr-codes/test-session`은 신규 인증에 `Max-Age=1800`을 반환했다. 생성 15분 경과를 모의한 기존 개발 쿠키로 테스트 버튼을 다시 열면 응답의 `expiresInSeconds=1800`에도 `Set-Cookie`가 없고, 원래 발급 기준 31분과 60분에는 `401 AUTH_EXPIRED`가 나왔다. 모의 0·5·10·15·29분의 요청은 `200`이었다. 브라우저가 30분 만료 쿠키를 더 이상 보내지 않으면 동일 주문내역 API는 `401 AUTH_REQUIRED`로 분류한다. 사용자가 재개 시점부터 30분을 기대해도 원래 발급 시각의 잔여분만 사용할 수 있는 경로다.
- `SELECT DATABASE()`와 로컬 HTTP 진단에서 `TDK_POS_TEST`를 확인했다. DB 현재 시각은 KST(+09:00), 로컬 실행 프로세스와 DB epoch 차이는 0~1초였다. 만료 SQL은 DB의 `CURRENT_TIMESTAMP`로 비교하고 브라우저 쿠키에는 상대 `Max-Age`를 사용한다. 운영 예시는 `TDK_POS`이며 일반 TTL은 공통 소스 상수다. 실제 운영 배포 버전, DB/프록시 시각과 브라우저 쿠키 전달 상태는 미확인이다.
- 실제 TEST HTTP에서 같은 정상 쿠키로 단일 열린 회차 `200`, 합성 회차 2개 `409 SESSION_CONFLICT`, 충돌 해소 후 재스캔 없이 `200`을 확인했다. 충돌 중 QR DB 상태는 ACTIVE였고 응답에 쿠키 삭제·갱신 헤더는 없었다. 운영 제보와 같은 상황인지는 미확정이다. 조사 시작 시 TEST의 기존 중복 OPEN 테이블은 0건이었다.
- 시간 모의 검증은 합성 QR 토큰의 DB 생성 시각만 조작했다. 정상 스캔 자격은 미연결 및 승인 직후 연결 상태 모두 0·5·10·15·30·60·359분에서 `200`, 361분에서 `401 AUTH_EXPIRED`였다. 승인 시각을 고정해도 스캔 시각으로 만료됐다. 개발 테스트 쿠키는 29분에 `200`, 31분에 `401 AUTH_EXPIRED`였고 유효한 일반 쿠키가 함께 있으면 `200`으로 넘어갔다.
- TEST에서 최초 스캔 경과 345분의 같은 테이블을 다시 스캔하면 리다이렉트만 반환했고, 신규 일행 초대 고객은 `Max-Age=899`초로 입장해 주문을 조회했다. 새로 입장한 시각과 무관하게 회차 만료가 가까우면 30분 미만인 경우를 실제 HTTP에서 확인했다.
- 격리 Chrome에서 TEST 승인 회차의 직접 요청은 최초, 5분(실측 300초), 10분(600초), 같은 창의 탭 숨김→복귀 직후에 같은 일반 쿠키로 `200`이었다. 새로고침과 오프라인 후 복귀에 일반 쿠키가 유지된 별도 케이스도 확인했다. 로컬 QR 홈 HTML과 스크립트 응답은 `200`이었으나 React 본문이 렌더링되지 않고 자동 주문내역 요청이 시작되지 않아 브라우저 직접 조회를 10분까지 수행했다. 실제 화면 기준 15·30·60분, 자동 폴링, 재스캔 문구·웹툰 이동·물리적 모바일 잠금은 미검증이다. 정책 단위 테스트 6건 통과.
- 합성 발급·회차·초대 검증은 이번 조사에서 만든 TEST 행을 정리했다. 1번 테이블의 기존 기록은 읽기 전용으로 조회했다.

**후속 수정 범위**

- ADM 테스트 재사용 응답에서 고정 1,800초 대신 계산한 실제 남은 시간을 제공하고, 개발용으로 제한된 표시에 만료 기준을 안내한다. 개발 테스트 만료와 고객 QR 정책을 나눠 다루고, 쿠키가 사라진 뒤에는 인증 판단에 영향을 주지 않는 방식으로 테스트 종료를 안내할 수 있는지 검토한다.
- 주문내역 화면에서 명시적 인증 실패, `SESSION_CONFLICT`, `VISIT_ENDED`, 결제 완료를 각각 처리하고 다음 기존 조회에서 자동 복구되는지 검증한다. 회차 충돌 시 어느 회차인지 불명확한 주문을 새로 표시하지 않는다. 로그에는 응답 코드, 회차 종료 이유와 쿠키 유무만 사용한다.
- 승인 기준 6시간이 확정 정책이면 일반 쿠키, 회차 기한, 미연결 스캔, 초대 및 POS 선주문 대체 기준을 함께 검토한다. 이번 조사에서는 인증 정책·제품 소스·운영 데이터·스키마 변경, 배포, 서버 재시작을 수행하지 않았다.

### QR 홈·QR 주문 이미지/타이틀/흰색 배경 스크롤 연동 (2026-12-17)

- 소스 확인 결과, 홈 화면은 사진이 있는 경우에도 시작 스냅을 중간 상태로 지정했고 사진 높이가 짧은 화면에서 고정 메뉴 위로 제한되어 이미지 하단과 타이틀 시작 위치가 달라질 수 있었다. 흰색 배경 위치도 크기 변경 때만 계산되어 스크롤 중 타이틀 위치를 따라가지 않았다.
- QR 주문 화면은 사진 아래 여백을 기존 겹침값만큼 줄인 뒤 초기 스크롤을 적용하고 있어, 요청된 사진 하단과 타이틀 상단의 0px 정렬을 시작 상태로 만들지 않았다. 이 화면의 흰색 배경은 타이틀 중앙 기준으로 한 번만 계산되어 스크롤/타이틀 이동 시 갱신되지 않았고, 주문 타이틀에도 기존 sticky가 적용되지 않았다.
- 두 화면에 공통 계산 함수 `qrTitleBackdropLocalTop(B, T, H, contentTop)`를 추가했다. 실제 화면 좌표에서 배경 경계를 `min(B, T + H/2)`로 계산해 콘텐츠 좌표로 변환하며, 좌표가 콘텐츠 시작보다 위일 때 필요한 음수 위치도 허용한다. QR 홈은 초기 타이틀 상단을 사진 하단으로 맞추고 스크롤·크기 변경 때 배경 위치를 재계산한다. QR 주문 모드도 시작 여백을 사진 높이와 같게 하고 초기 스크롤을 0으로 맞췄으며 타이틀 sticky와 카테고리 바의 타이틀 아래 고정을 적용했다. 일반 QR 메뉴 화면 분기는 기존 초기 겹침 동작을 유지한다.
- 양 화면에서 사진은 고정 상태로 두고, 터치 아래 당김에는 최대 72px의 점진 저항과 220ms 복귀 전환을 적용했다. 홈은 기존 패널 드래그 흐름, 주문 화면은 QR 주문 콘텐츠에 한정한 터치 처리로 구현했으며 주문/장바구니·인증·API는 변경하지 않았다.
- 수정 파일: `src/app/qr/QrMenuClient.tsx`, `src/app/qr/QrStoreTitle.tsx`, `src/app/qrorder/QrOrderHistory.tsx`, `src/lib/qr-title-model.ts`, `src/lib/qr-order-panel-geometry.ts` 및 두 모델 테스트.
- 검증: QR 타이틀 모델 및 패널 geometry 단위 테스트 16/16 PASS, TypeScript PASS, 변경 파일 ESLint PASS, scoped `git diff --check` PASS.
- 브라우저 검증은 미완료: 이 세션에서 인증된 TDK_POS_TEST 화면에 연결할 수 있는 Chrome 세션이 없었고, 실제 터치 입력/화면 좌표를 측정하지 못했다. 따라서 브라우저에서 이미지 경계, 50% 단계 전환, sticky, 탄성 복귀, QR 홈·주문 화면 회귀 동작은 미검증이며 실제 화면 정상 동작으로 확정하지 않는다. 운영 배포, 서버 재시작, 커밋 및 푸시는 하지 않았다.

#### 회귀 방지 기준

- 매장 이미지 하단을 `B`, 타이틀 화면 상단을 `T`, 실제 타이틀 높이를 `H`로 두며 고정 전 배경 경계는 화면 좌표 `min(B, T + H/2)`를 사용한다.
- 초기에는 이미지 하단과 타이틀 상단 간격을 0px로 유지한다. 50% 이전에는 배경 경계를 B에 두고, 50% 이후에는 타이틀 중앙을 따라간다. 타이틀이 화면 상단에 닿으면 sticky를 유지하고 콘텐츠만 계속 스크롤한다.
- 하단 탄성은 터치 중에만 허용하며 해제 시 200–250ms 안에 이미지 하단 기준 위치로 복귀한다. 향후 QR 공통 레이아웃/스크롤 변경 때 QR 홈과 QR 주문을 별도로 회귀 확인한다.
### QR 화면 최초 시작 위치 변경 (2026-12-17)

- QR 홈과 QR 주문하기의 고정 매장 이미지 높이를 `B`로 두고 최초 타이틀 상단을 `B/3` 위치에 놓도록 했다. 따라서 너비 400px, 이미지 높이 300px일 때 초기 스크롤은 200px이며 타이틀 상단은 화면 상단에서 100px가 된다. 이미지 크기/비율이나 기존 최대 하단 스냅 위치는 바꾸지 않았다.
- QR 홈에서는 사진이 있는 경우 첫 렌더의 위치를 기존 중간/하단 스냅 계산과 분리해 적용했다. 이후 사진/화면 크기 변경 시 현재 보이는 위치를 비율에 맞춰 보정하며, 주문 갱신·조리 상태 변경은 시작 위치 effect를 다시 실행하지 않는다.
- QR 주문하기도 최초 위치만 같은 비율로 설정하고, 기존 브라우저 뒤로가기 위치 복원을 존중한다. 최초 위치 적용은 layout effect에서 즉시 스크롤해 시작 위치 이동 애니메이션과 첫 페인트 깜빡임을 줄였다. 흰 배경 계산은 스크롤 적용 직후 동기 갱신해 타이틀 중앙과 맞춘다.
- 최대 정상 하단 위치, sticky 상단 동작, 콘텐츠 스크롤 및 탄성 복귀 계산은 유지했다. DB/API/주문 로직은 변경하지 않았다.
- 수정: `src/app/qr/QrMenuClient.tsx`, `src/app/qrorder/QrOrderHistory.tsx`, `src/lib/qr-title-model.ts`, `src/lib/qr-title-model.test.mjs`.
- 검증: 타이틀 및 패널 geometry 테스트 17/17 PASS, TypeScript PASS, 변경 파일 ESLint PASS. 브라우저 실측은 미검증이다. 현재 세션에 인증 TEST Chrome이 연결되지 않았고 로컬 TEST/Chrome 디버그 포트(3000, 9222, 9223)도 수신 중이지 않아 모바일 최초 위치, 스냅 경계 및 실제 복귀 동작을 눈으로 확인하지 못했다. 운영 배포/서버 재시작은 하지 않았다.
### QR-NOTICE-1 안내문 관리 (2026-12-17) — IN_PROGRESS

- 기존 `qr_notices.translations_json`은 언어별 제목 및 전체 블록을 저장하고 텍스트와 이미지 블록에 UUID가 있다. 현재 언어 목록은 ko/en/zh/ja이며 번체와 블록별 원문 변경 이력은 표현하지 않는다. 관리자 PATCH는 현재 JSON을 읽고 다시 쓰며 동시 수정 충돌 검사가 없다.
- 목록의 표시/순서 조작과 상태·날짜를 제거하고 제목/본문 검색과 한 줄 수정·삭제 UI를 적용했다. DB의 기존 표시 및 순서 값은 유지했다.
- BLOCKED: 블록 ID 기반 네 언어 편집, 부분 번역, 원문 변경 표시, 충돌 방지 및 TEST DB 검증은 아직 구현하지 못했다. 기존 JSON의 `zh`와 간체/번체 호환 및 고객 표시 보존을 다룬 뒤 추가해야 한다. 외국어 등록 버튼도 아직 제공하지 않는다.
- TypeScript, 변경 파일 ESLint, 해당 파일 git diff --check 통과. 실제 브라우저 및 TEST DB 검증 미실시. 운영 DB·배포·서버 재시작·커밋·푸시 미실시.

### QR-NOTICE-1B 외국어 등록 (2026-12-17) — IN_PROGRESS

- 기존 `qr_notices.translations_json`의 한국어 객체에 수동 번역을 블록 UUID와 언어(en, ja, zh-CN, zh-TW)별로 저장한다. 원문 문자열을 함께 보관해 수정 여부를 표시한다. 기존 언어별 전체 블록 및 `zh` 자료는 유지하며 중국어 문자 체계를 추측해 복제하지 않는다. 이미지 및 배치는 한국어 원본을 그대로 사용한다.
- 관리자 API에서 인증 후 원본과 revision을 조회하고, SHA-256 revision 확인과 DB 원본 JSON의 원자적 비교로 다른 변경을 덮어쓰지 않도록 했다. 한국어 편집 시 수동 번역 메타데이터를 보존한다. 고객 화면 표시 코드는 변경하지 않았다. 목록에 외국어 등록을 추가하고 이전 작업의 깨진 한글 목록 문구를 복구했다.
- 단위 테스트 7/7, TypeScript, 변경 파일 ESLint 및 scoped git diff --check 통과. TDK_POS_TEST에서 SELECT DATABASE() 확인 후 합성 안내문을 트랜잭션 안에 생성하여 다국어 JSON 저장, 간체·번체 독립 및 오래된 JSON으로 저장 시 충돌을 확인하고 롤백했다.
- 미검증: 인증된 실제 ADM 브라우저 입력·재접속, 이미지 추가와 실제 관리 API의 동시 요청 회귀. 실제 관리 API에서 사용하는 ORM SQL은 TEST DB에서 동일한 SQL의 동작만 확인했다. QR-NOTICE-1 완료로 확정하지 않는다. DB 스키마 변경, 운영 DB 변경, 배포 및 재시작은 하지 않았다.

### QR-NOTICE-2 안내문 연결 — IN_PROGRESS (2026-12-17)

- QR-NOTICE-1B는 실제 ADM 브라우저와 API 동시 요청 검증이 남아 있으며 완료 확정하지 않았다.
- TDK_POS_TEST에서 SELECT DATABASE()로 대상 확인 후 조회한 콘텐츠는 홈 하단 웹툰 ON 1건, 주문 상단 웹툰 OFF 1건, 직접 작성 text 0건, 원본 안내문 1건이었다. 실제 운영 데이터의 직접 작성 여부는 확인하지 않았다.
- 현재 `qr_content_items.content_type` ENUM은 text/webtoon만 허용하며 `ck_qr_content_items_target`도 두 가지 유형만 허용한다. 원본 ID 참조와 삭제 제한을 안전하게 적용하려면 관련 제약 및 외래키를 고려한 마이그레이션과 기존 조회 코드 호환이 필요하다. 관리 API의 revision/정렬 트랜잭션은 재사용 가능하다.
- 향후 QR-NOTICE-3 전환 시 기존 자동 안내문은 유지하되 신규 링크는 고객 조회에서 제외하고, 전환 시 기존 직접 작성 text를 안전하게 이전한 뒤 중복 표시 여부를 검증해야 한다.
- 미완료: 연결 편집기, ID 저장 구조, 원본 삭제 보호, TEST DB 변경 및 기능 검증. 이번 기록은 조사 결과이며 QR-NOTICE-2 구현 완료가 아니다. 운영 DB, 기존 데이터 및 서버는 변경하지 않았다.

### QR-NOTICE-2A (2026-12-17) — IN_PROGRESS

- TEST DB MariaDB 10.11.18의 콘텐츠 ENUM 및 CHECK를 확인했다. notice_id, notice 유형, 위치 CHECK, 원본 삭제 RESTRICT 외래키 및 인덱스를 추가하는 TEST/운영 제안 SQL과 관리자 API를 작성 중이다. DDL은 암묵 커밋되므로 TEST 전후 기존 행 해시를 비교하고 재실행을 검증한다.
- 단계: ① TEST 구조 변경과 기존 행 보존 ② 관리자 조회·연결·충돌 및 삭제 보호 ③ TEST 통합·정적 검사 ④ 운영 적용 여부 판단. 고객 조회는 새 유형을 QR-NOTICE-3까지 무시한다.

- TEST DB 적용: `20261217_qr_notice_links_TEST.sql`. 최초 실행에서 MariaDB가 외래키 IF NOT EXISTS 구문을 거부해 컬럼·ENUM·CHECK·인덱스까지만 적용되었다. 구문을 수정하여 외래키를 적용했고 수정 SQL을 두 차례 재실행했다. 수정 후 재실행 전후 기존 콘텐츠와 원본 안내문의 주요 필드 해시는 일치했다. 최초 부분 적용 직전의 독립 해시는 보관되지 않았다.
- 구조: 기존 테이블의 content_type에 notice를 추가하고 nullable notice_id, 인덱스, 원본 RESTRICT FK 및 세 허용 위치에 대한 CHECK를 적용했다. 기존 text/webtoon 행 변환은 없다.
- 관리자 API에서 안내문 제목 검색, notice 생성·대상 변경·조회·기존 revision/순서/ON-OFF/삭제를 지원하도록 확장했다. 연결된 원본 삭제는 FK로 차단하며 오류에 연결 위치를 반환한다. 기존 고객 조회는 notice를 무시한다.
- TEST DB 통합 검사: SELECT DATABASE 확인, 재실행 2회, 주요 필드 해시 일치, 합성 원본의 세 위치 연결, 대상 변경, 원본 수정 조회, revision 조건, 참조 중 삭제와 미존재 원본 및 주문 하단 연결 차단, 해제 후 원본 삭제를 트랜잭션에서 확인하고 롤백했다. TypeScript, 관련 단위 테스트 11/11, 변경 파일 ESLint 및 scoped git diff --check 통과.
- 미검증: 실제 인증 관리 API HTTP 요청, 두 연결의 동시 삭제·등록 경쟁, 웹툰 혼합 정렬/ON-OFF의 API 전체 회귀, 기존 text 합성 DB 회귀, 최초 부분 적용 전 해시, 운영 DB의 실제 데이터와 DB 버전. FK에 의한 동시 참조 무결성은 DB 제약으로 설정됐지만 동시 요청 시험은 수행하지 않았다. 따라서 QR-NOTICE-2A는 IN_PROGRESS이며 완결 판정하지 않는다.
- 운영용 SQL은 제안 파일로만 작성했다. 운영 DB 적용, 배포, 재시작, 커밋 및 푸시는 하지 않았다. QR-NOTICE-2B와 3은 미착수다.

### QR 인증 만료 화면 초기 위치 — 2026-12-17

- ① 격리 TEST에서 정상·만료 DOM과 문서 스크롤 범위 측정 ② 확인된 원인에 한해 주문내역 초기화 수정 ③ 만료 조회·새로고침·탭 복귀·재스캔과 정적 검사. 인증 정책·API·DB 스키마는 유지한다.
- 원인 재현: 수정 전 430×844에서 매장 이미지가 모두 보이는 상태(스크롤 0px)로 정상 세션을 만료시키자 주문내역 API가 401 `AUTH_EXPIRED`를 반환하고 타이틀이 이미지 하단에 남았다. 실측은 이미지 중심 161.25px, 타이틀 중심 357.62px, 흰 배경 357.61px. 스크롤 컨테이너 `HTML`에서 목표 196.37px, 최대 323px(1167−844)이어서 공간은 충분했다. 접근 상태만 바뀔 때 기존 초기화가 호출되지 않았다. 수정 전 격리 Chrome의 만료 상태 첫 진입·F5는 1px 기준을 이미 통과해 신고된 새로고침 증상은 같은 환경에서 재현되지 않았다.
- 변경: `QrOrderHistory.tsx`가 만료·재스캔 필요 화면으로 처음 바뀔 때 기존 화면 활성화 로직으로 정렬한다. 같은 안내 상태의 폴링은 사용자가 옮긴 스크롤 위치를 유지한다. 기존 위치 공식과 스크롤 공간, 타이틀 디자인, 인증 정책, 주문 API 및 DB 스키마는 유지한다. `tests/qr-center-scroll-browser.integration.mjs`에 TEST 만료·F5·탭 복귀·재스캔 검증을 추가했다.
- PASS — 브라우저 좌표: 정상(빈 주문내역), 만료 상태로 재진입, 만료 상태 F5, 쿠키가 없는 재스캔 안내, QR 재스캔 후 정상 복귀에서 이미지 중심·타이틀 중심·흰 배경 상단이 360px에서 135.00·135.00·135.00px, 390px에서 146.25·146.50·146.50px, 430px에서 161.25·161.62·161.61px이었다. 430px에서 실시간 만료 전환과 Chrome 탭 복귀도 같은 좌표였다. 높이 844px에서 정상 및 만료의 목표·실제·최대 스크롤은 각각 360px에서 170·170·270px, 390px에서 181.25·181·293px, 430px에서 196.37·196·323px이었다.
- PASS — 정상 스캔·TV 인증으로 TEST 주문 1건을 전송한 뒤 대기 주문과 초기 좌표(430px, 최대 오차 0.37px)를 확인했다. 정상·만료 상태의 반복 폴링과 단순 포커스, 정상 상태의 언어 변경에서 스크롤 유지 확인. Sticky, 타이틀 테두리·그림자, 주문 카테고리 및 장바구니, 웹툰 목록 홈 복귀도 확인했다. 관련 단위 테스트 28건, TypeScript, 변경 파일 ESLint 및 `git diff --check` 통과.
- TEST에서 정상 발급한 합성 세션의 생성 시각을 과거로 옮겨 기존 만료 판정을 사용했다. 합성 TEST 주문·테이블·QR 코드·계정·세션을 정리했다. 운영 DB 변경·배포·기존 서버 재시작·커밋·푸시는 없었다.
- 미검증: 실제 30분이 경과한 ADM 테스트 QR, 물리 모바일의 앱 복귀 및 탄성 동작. Chrome에서의 F5 검증은 Chrome DevTools `Page.reload`로 수행했다.

### QR 주문내역 진입·복귀 초기 위치 — 2026-12-17

- 원인 확인: 수정 전 격리 Chrome에서 주문하기 장바구니의 홈 버튼으로 복귀하면 문서 스크롤이 0으로 돌아가고, 430px 너비에서 이미지 중심 161.25px과 타이틀 중심 357.62px이 어긋났다. 주문 전송 성공도 같은 기본 Next.js 문서 스크롤 처리로 진입했다. 이 처리가 마운트에서 한 번만 실행하던 주문내역 초기 스크롤과 충돌했다. 웹툰 목록 홈 버튼은 별도로 과거 위치를 복원하고 있었다.
- 수정: `QrOrderHistory.tsx`에서 `/qrorder` 진입, 브라우저 숨김 후 다시 표시, BFCache 복귀와 웹툰 홈 선택 시 다음 프레임에 기존 중심 계산으로 정렬한다. 화면을 벗어나면 대기 중인 작업을 취소한다. `QrMenuClient.tsx`의 주문 성공과 두 홈 복귀 경로는 Next.js 기본 스크롤을 끈다. `QrWebtoonSection.tsx`는 주문내역에 연결된 홈 복귀에서 주문내역의 정렬을 호출한다. 기존 중심 계산·Sticky·타이틀 디자인·인증·주문 API는 유지한다.
- PASS — 실제 Chrome 모바일 에뮬레이션 및 격리 TEST HTTP. 최초 390×844는 이미지 중심 146.25px, 타이틀 중심 146.50px, 흰 배경 상단 146.50px이었다. 430×820에서 주문하기 일반 복귀, 반복 이동, 브라우저 뒤로가기, 웹툰 목록 홈, 실제 Chrome 탭 전환 복귀, TEST 주문 전송 직후 모두 각각 161.25px·161.6172px·161.6094px이었다. 최초 중심 오차는 0.25px, 복귀 오차는 최대 0.37px이었다.
- PASS — 정상 QR 스캔과 TV 인증을 거쳐 합성 TEST 테이블에서 주문 1건을 전송하고 DB의 대기 주문 및 복귀 좌표를 확인했다. 대기 중 자동 조회와 언어 변경, 단순 `focus`에서 스크롤이 유지됐다. 주문내역 Sticky와 그림자·레이어, 주문하기 카테고리 고정과 메뉴 스크롤, 장바구니 열기·닫기도 확인했다.
- 테스트: `tests/qr-center-scroll-browser.integration.mjs --submit-test-order`, 브라우저 도우미 `tests/promotion-admin-browser.mjs`, 관련 단위 테스트 25건, TypeScript, 변경 파일 ESLint, `git diff --check` 통과. 테스트 주문과 합성 세션·테이블·계정을 정리하고 TV 인증 테스트 상태를 복구했다. 격리 서버와 복사본을 정리했고 기존 서버 HTTP 200을 확인했다. 운영 DB 변경·배포·기존 서버 재시작·커밋·푸시는 없었다.
- 미검증: 물리 모바일의 앱 복귀·주소창 리사이즈·탄성 제스처, 실제 KDS 조리 상태 전환, 별도 문서의 BFCache 복원, 웹툰 본문에서 직접 홈 복귀는 실행하지 않았다.

### QR 홈·주문 타이틀 중심 및 스크롤 — IN_PROGRESS

- ① 실제 이미지·타이틀·배경 좌표 및 기존 스냅·sticky 원인 조사 ② 실측 중심 기준 및 화면별 sticky·레이어 수정 ③ TEST 모바일 DOM 좌표와 상·하 스크롤·기존 기능 검증. 운영 배포·서버 재시작·DB/API 변경 금지.
- 원인: 기존 최초 스크롤은 실제 타이틀 높이를 고려하지 않고 사진 높이의 2/3을 사용했다. 주문 화면은 타이틀을 sticky로 유지하면서 카테고리도 타이틀 높이 아래에 고정해 타이틀이 사라지지 않았다. 배경은 사진 하단과 타이틀 중심 중 작은 값을 사용해 중심 관계가 항상 성립하지 않았다. 홈은 개발 모드 이펙트 정리에서 스크롤 공간을 일시적으로 줄여 계산값 181.25px이 108px로 잘리는 현상을 재현했다.
- 변경: `qr-title-model.ts`의 공통 함수가 이미지·타이틀의 실제 화면 좌표와 현재 문서 스크롤로 중심 정렬 위치를 계산하고 배경은 타이틀 중심을 기준으로 한다. `QrMenuClient.tsx`는 QR 주문 타이틀을 일반 흐름에 두고 카테고리만 top 0 sticky로 유지한다. `QrOrderHistory.tsx`는 홈 타이틀 sticky와 스냅·탄성을 유지하며 최초 중심 정렬, 크기 변경 시 정렬 및 갱신 중 위치 보존을 처리한다. `QrStoreTitle.tsx`에서 홈·주문 타이틀에 내부 경계를 표시하고 기존 그림자를 유지했다. 배경은 타이틀 뒤 레이어에 둔다. DB/API 및 주문 처리 변경 없음.
- 390×844 격리 Chrome 실측: 홈과 주문 모두 이미지 top 0·height 292.5·중심 146.25px, 타이틀 top 111.5·height 70·중심 146.5px, 흰 배경 top 146.5px으로 최대 오차 0.25px. 35px 위로 스크롤 시 타이틀·배경 중심은 각각 111.5px. 홈 sticky top 0. 주문의 문서 스크롤 1000→1180에서 타이틀 하단 -637.5px, 카테고리 top 0→0, 메뉴 top -580.5→-760.5px; 카테고리 배경은 불투명 흰색이고 메뉴 위에 위치했다. 430px 너비 변경 후 두 화면의 중심 오차는 0.37px 이하였다. 타이틀 둥근 경계·그림자·앞쪽 레이어는 DOM과 화면 캡처로 확인했다.
- PASS: 카테고리 선택, 장바구니 열기·닫기, 언어 전환과 자동 갱신 중 스크롤 유지, 역방향 복귀. 타이틀·기하·집계 단위 테스트 20건, TypeScript, 변경 파일 ESLint, git diff --check 통과. TEST 합성 QR 직원·테이블·세션을 정리했고 격리 서버 및 복사본도 삭제했다. 기존 서버는 재시작하지 않았다.
- 미검증: 실제 모바일 기기의 탄성 당김·스냅백과 주소창 변화, 주문이 여러 건인 QR 홈과 주문집계 슬라이딩, 실제 주문 전송·QR 홈 복귀 전체 흐름은 수행하지 않았다. 따라서 전체 최종 완료로 판정하지 않는다. 운영 DB 변경·배포·커밋·푸시는 하지 않았다.

### TDK 웹툰 타이틀 스크롤 축소 — IN_PROGRESS

- ① 공통 타이틀 및 각 화면 스크롤 컨테이너 확인 ② 0~40px 위치 기반 연속 축소 적용 ③ 모바일 브라우저에서 위치별 크기·스크롤 복원·기존 메뉴와 정적 검사 확인. QR 홈 및 인증·DB·API는 변경하지 않는다.
- 구현: `WebtoonBrandHeader.tsx`에서 가장 가까운 웹툰 스크롤 영역을 찾고, 공개 목록은 문서 스크롤을 사용한다. passive scroll과 requestAnimationFrame으로 위치를 0~40px 범위로 제한해 높이 44→32px, 아이콘 20→14px, 브랜드 14→12px, 상호 12→10px 및 간격을 연속 계산한다. sticky와 safe-area는 유지하며 언마운트 시 이벤트·예약 프레임·기존 scroll anchoring 설정을 복원한다.
- 실제 오류 수정: 최초 브라우저 시험에서 타이틀 높이 변화에 대한 브라우저 scroll anchoring이 20px 스크롤을 16px로 변경해 높이 피드백이 발생했다. 해당 스크롤 영역의 anchoring을 타이틀이 있는 동안만 해제한 뒤 재검증했다.
- PASS: 격리 TEST 서버·합성 웹툰·320px Chrome에서 공개 목록·공개 본문·QR 목록·QR 본문 각각의 0/20/40/150/100/20/0px 위치와 44/38/32/32/32/38/44px 높이, 아이콘·양쪽 글자 크기, sticky 좌표·배경·가로 겹침 여부를 확인했다. 실제 합성 이미지 로딩, 공개 목록 5개 언어, QR 하단 메뉴 및 홈 복귀도 확인했다. 관련 단위 테스트 11건, TypeScript, ESLint 통과. 합성 TEST DB 데이터 및 별도 서버·복사본 정리.
- 미검증: 실제 모바일 기기와 노치 safe area, 실제 매장 이미지·다국어 자막, 빠른 물리적 터치 스크롤, 기존 QR 홈·주문 화면의 전체 회귀는 별도 확인하지 않았다. 제품 변경 파일은 공통 타이틀 한 개이며 브라우저 테스트와 계획을 갱신했다. 운영 배포·기존 서버 재시작·커밋·푸시는 하지 않았다.

### TDK 웹툰 공통 상단 타이틀 — IN_PROGRESS

- ① 목록·QR 본문·공개 화면의 스크롤 구조 및 기존 다국어·메뉴 분석 ② 공통 브랜드 타이틀 적용 및 기존 개별 카드·스크롤 보존 ③ 관련 테스트·정적 검사 및 가능한 실제 모바일 브라우저 확인. DB·인증·QR 홈 구조·배포는 변경하지 않는다.
- 구현: `WebtoonBrandHeader.tsx`를 공통화하고 QR 웹툰 목록, QR 본문 및 외부 목록·본문의 실제 스크롤 영역에 sticky top 0으로 삽입했다. 44px 본문과 safe-area 상단 여백, 기존 책 아이콘·5개 언어 브랜드·고정 한국어 상호를 사용한다. 기존 본문 상호는 제거했고 각 웹툰 제목, 사용자 지정 목록 제목, 카드, 장면, 자막 및 메뉴는 보존했다. QR 홈에 놓이는 개별 카드에는 추가하지 않았다.
- 검증 PASS: 관련 단위 테스트 11건, TypeScript, 관련 파일 ESLint 및 git diff --check. 합성 이미지·웹툰·QR 테이블과 별도 TEST 서버의 320px Chrome에서 외부 목록 및 QR 목록의 스크롤, 외부·QR 본문 장면 스크롤 중 고정과 초기 이미지 겹침 방지, 외부 목록 5개 언어 전환과 양쪽 제목 겹침 없음, QR 웹툰 본문 하단 메뉴와 홈 복귀를 확인했다. 최초 QR 본문 시험에서 뒤에 열린 목록의 헤더를 잘못 검사한 테스트 선택자를 수정하고 재검증했다. 합성 DB 데이터와 격리 서버·복사본을 정리했다.
- 미검증: 실물 모바일 기기·노치 안전영역, 실제 매장 콘텐츠의 다국어 자막, QR 홈 타이틀 탄성 스크롤 및 다수 실제 웹툰의 전체 흐름은 확인하지 않았다. 관련 영역은 수정하지 않았다. 운영 DB 변경·배포·기존 서버 재시작·커밋·푸시는 수행하지 않았다.

### QR-NOTICE-FINAL-2 미검증 원인 및 실제 검증 — IN_PROGRESS

- 추가 검증 진행: 기존 3000 서버의 hydration 장애와 분리된 3017 TEST 서버를 비교하고, 정상 동작하는 경우 남은 인증 브라우저·모바일 검증을 진행한다. 3000 서버는 재시작하지 않는다.
- 추가 실제 검증 PASS: 같은 작업 소스의 별도 복사본과 독립 Next 빌드 디렉터리를 사용하는 3017 TEST 서버에서 인증된 Chrome(390×844) hydration이 완료됐다. 합성 안내문 등록·본문 수정·삭제, 외국어 입력·저장·편집기 재진입 및 재조회, QR 홈 설정의 상단/하단 안내문·웹툰 혼합 미리보기, 표시 OFF/ON의 미리보기 즉시 반영을 확인했다. 고객 QR 홈과 주문 상단에서 문단·실제 합성 이미지 표시 및 다섯 언어의 화면 내 전환을 확인했고, CSS 로드 후 홈 안내문의 크기·굵기·정렬 계산값이 ADM 미리보기와 일치했다. TEST QR 스캔 및 HTTP 회귀도 통과했다. 합성 데이터는 정리했고 기존 안내문·콘텐츠 해시가 일치했다.
- 환경 원인 범위: 3000에서는 같은 인증 화면의 스크립트 HTTP 200 이후 hydration이 완료되지 않았지만, 분리된 현재 소스·동일 TEST DB의 3017에서는 상호작용이 정상이다. 기존 3000 실행 환경/상태와 관련된 차이로 좁혀졌으나 구체적인 근본 원인은 확정하지 못했다. 같은 폴더에서 두 번째 서버는 Next 중복 잠금으로 거부되어, 임시 소스 복사본에서 별도 서버를 실행했다. 복사본의 Turbopack 루트만 workspace로 지정하여 의존성 junction을 허용했다. 기존 서버는 유지했다. 분리 저장소에 기존 운영 이미지 파일을 복사하지 않았으므로 기존 타이틀 사진과 합성 웹툰의 미제작 이미지 404는 화면 회귀 판정에 사용하지 않았다. 별도 서버와 복사본을 정리했고 원본 의존성 보존을 확인했다.
- 브라우저 시험 자체의 초기 실패는 언어 대신 선풍기 버튼 선택, 페이지 body 생성 전 조회, CSS 로딩 전 비교로 확인하고 대기 및 선택자를 고쳐 최종 재검증했다. 제품 코드 수정은 없고 `tests/qr-notice-final2-http.integration.mjs`, PLANS.md만 이번에 변경했다. 테스트 스크립트 ESLint·git diff --check 통과. 실제 모바일 기기, 주문이 여러 건인 화면, 실제 웹툰 이미지·진입/복귀, 타이틀 탄성 스크롤·스냅백, 주문집계 전체 회귀, QR 주문 ADM 미리보기 비교와 기존 행을 포함한 드래그 정렬은 미검증이다. 운영 스키마 및 백업은 아래 이전 FINAL-2 읽기 전용 결과이며 이번 추가 단계에서 운영 변경은 없다. 전체 완료는 BLOCKED다.
- ① 서버·DB·브라우저 및 정상 인증 경로 진단 ② 가능한 TEST HTTP와 브라우저 검증 및 식별 가능한 합성 데이터 정리 ③ 운영 SQL·백업 상태 대조와 실제 실행 결과 기록. 운영 DB 변경·기존 서버 재시작·배포는 하지 않는다.
- 환경 조사: 3000 서버 `/api/db-test` HTTP 200, DB `TDK_POS_TEST`·MariaDB 10.11.18; 3017은 ECONNREFUSED. Chrome 및 저장소의 모바일 에뮬레이션 도구 사용 가능. 이전에는 인증 세션 준비와 실제 검증 절차가 실행되지 않았다. 이번에는 합성 직원 자격으로 실제 `/api/admin-center/trust`와 `/api/admin-center/login`을 통해 세션을 발급받았으며 인증 정책을 변경하거나 운영 세션을 사용하지 않았다.
- 실제 TEST HTTP PASS: 원본 생성·조회·수정·삭제, 네 외국어 제목과 문단 저장 및 재조회, 문단/이미지 순서 변경과 번역 ID 유지, 오래된 revision 409, 원문 변경 후 해당 번역만 원문 대체, 세 위치 링크 생성·ON/OFF·조회·해제, 링크 revision 409, 연결 원본 삭제 409. 합성 PNG를 실제 업로드하여 문단 사이에 삽입하고 고객 이미지 HTTP 200 및 원본 삭제 후 404 확인. 정상 합성 QR 스캔으로 발급받은 고객 세션으로 세 위치 × 5개 언어의 고객 콘텐츠, 번역 누락 및 글자 속성을 검증했다. 합성 웹툰과 안내문의 하단 혼합 순서도 고객 HTTP에서 확인했다.
- 혼합 순서 변경은 하단에 기존 TEST 콘텐츠가 있어 전체 정렬 API가 기존 행의 revision을 변경할 수 있으므로 실행하지 않았다. 고객 실제 웹툰 이미지·렌더링은 미검증이다. 합성 계정·신뢰·세션·감사·테이블·QR·안내문·이미지·웹툰·링크를 정리했으며 기존 qr_notices와 qr_content_items의 전후 해시 일치. 인증 시도 정보나 세션 비밀은 기록하지 않았다.
- Chrome 모바일 에뮬레이션: 실제 인증된 `/tdkadm/qr/notices`에서 합성 안내문 목록과 편집·삭제·외국어 버튼의 서버 HTML을 확인했다. 첫 시도는 HTML 직후 이벤트 연결을 검사한 테스트 절차 오류였다. 준비 대기 후 재실행에서도 30초간 hydration이 완료되지 않아 편집·입력·고객 화면·미리보기 및 스크롤은 미검증이다. 페이지 readyState는 complete, Next 스크립트 자원은 관찰된 것 모두 HTTP 200, `/__nextjs_font/geist-latin.woff2`는 403·`net::ERR_ABORTED`; 이 폰트 응답이 hydration 실패의 원인인지는 입증되지 않았다. 동일 현상은 이 기록 이전의 다른 ADM 개발 서버 검증에서도 나타났으며 공통 실행 환경 원인은 미확정이다. 제품 인증이나 공통 스크롤을 변경하지 않았다. 실제 모바일 기기는 접근할 수 없어 미검증이다.
- 운영 DB 읽기 전용 재조회: `TDK_POS`의 qr_content_items는 text/webtoon enum, notice_id·해당 인덱스·FK 없음; qr_notices의 참조 키는 BIGINT UNSIGNED이고 양 테이블 InnoDB, 콘텐츠 0건·원본 1건이다. 기존 인덱스와 제약은 조회했다. 제안 SQL은 TEST와 같은 FK 구문을 사용하지만 ENUM MODIFY가 재실행되며 CHECK의 문자열 존재 검사만으로 부분 적용 상태의 동등성을 증명하지 못한다. 이전 TEST 재실행 통과는 이전 기록의 결과이며 임의의 운영 부분 적용에 대한 보장은 아니다. 백업 위치·체크섬·복구 시험 증거 미확보, 운영 SQL 미실행.
- 변경: `tests/qr-notice-final2-http.integration.mjs` 및 PLANS.md. 관련 스크립트 ESLint와 git diff --check 통과. 제품 코드 변경 없음. 남은 조치: TEST 환경의 hydration 문제를 별도 진단하고 정상 React 이벤트가 동작하는 인증 브라우저에서 입력·재접속·드래그·고객 모바일 전환·미리보기·스크롤을 검증한다. 실제 기기 검증에는 모바일 기기가 필요하다. 운영 적용 전 검증된 백업 및 복구 증거와 SQL 재실행·잠금 검토가 필요하다. 최종 판정은 일부 미검증으로 BLOCKED.

### QR-NOTICE-FINAL 최종 검증 (2026-12-17) — IN_PROGRESS

- ① 기존 코드·변경 이력과 원본 편집기 확인 ② 인증된 TEST HTTP·브라우저 및 고객 모바일 검증 가능성 확인 ③ 관련 오류만 수정·재검증 ④ 운영 SQL과 읽기 전용 사전 조건 및 백업 증거 확인. 운영 마이그레이션과 배포·서버 재시작은 수행하지 않는다.
- 코드 확인 및 수정: 목록은 한 줄과 검색·외국어·수정·삭제 버튼으로 구성되고 연결·번역 구조는 기존 소스에 존재한다. 원본 편집기 내 별도 고객 미리보기 패널이 남아 있어 `QrNoticeManagementClient.tsx`에서 제거했다. 기존 이미지 편집 및 고객 공통 블록 렌더러는 유지했다. 실제 브라우저 재검증은 미실시다.
- 미리보기 오류 수정: 본문 없는 QR 웹툰은 고객 조회에서 제외되나 미리보기에는 표시되는 코드상 불일치를 확인했다. `qr-content.ts`의 선택 목록에 고객 표시 가능 여부를 전달하고 `qr-content-preview-model.ts`에서 적용했다. 관련 모델 및 TEST DB 서비스 테스트에서 본문 유무를 검증했다. 실제 브라우저 비교는 미검증이다.
- 이번 검증: 안내문·미리보기 모델 단위 테스트 11건, TypeScript, 변경 파일 ESLint, git diff --check 통과. TEST DB 고객 콘텐츠 서비스 회귀를 재실행해 5개 언어 및 ON/OFF, 웹툰 본문 유무를 확인했고 합성 데이터는 테스트 종료 시 정리했다. TEST 서버 `/api/db-test`에서 TDK_POS_TEST를 확인했고 비인증 관리 API 403 및 고객 콘텐츠 API 401을 확인했다. 인증된 브라우저 세션은 확보하지 못해 생성·저장·수정·삭제 HTTP와 실제 화면 검증은 수행하지 않았다. 이전 단계 TEST DB 연결 제약·롤백 결과는 QR-NOTICE-3 기록 참조.
- 운영 읽기 전용 점검: `tests/qr-notice-production-readonly.mjs`로 실제 DB 이름과 MariaDB 10.11.18, 두 InnoDB 테이블, 기존 인덱스·제약 및 건수(콘텐츠 0, 원본 1)를 확인했다. 운영 `content_type`은 text/webtoon이고 notice_id·notice 인덱스·FK가 없어 안내문 링크 SQL은 미적용이다. 참조 원본 ID는 BIGINT UNSIGNED다. TEST와 제안 SQL의 DDL 본문은 동일하며 이전 TEST 이력에서 FK 구문 및 재실행이 통과했다. 단 재실행 시 ENUM MODIFY는 매번 실행되고 CHECK의 기존 적용 판정은 notice_id 문자열 포함 여부만 검사하므로 임의의 부분 적용 상태까지 안전하다고 확정할 수 없다. 잠금 영향 및 실제 적용 전 전체 스키마와 제약 정의를 다시 검증해야 한다.
- 백업 경로·체크섬·복구 시험 증거는 확보하지 못했다. 운영 SQL은 실행하지 않았다. 인증된 ADM 브라우저의 원본·번역·연결 CRUD, 이미지·순서·충돌 및 실제 모바일 5개 언어, 혼합 콘텐츠, 미리보기 일치·스크롤·웹툰 회귀, 실제 기기는 미검증이다. 변경 파일은 원본 편집기, 콘텐츠 서비스·미리보기 모델과 관련 테스트, 운영 읽기 전용 점검 스크립트 및 PLANS.md다. 전체 완료·운영 적용 준비 판정은 BLOCKED다.

### QR-NOTICE-3 고객 화면 통합 (2026-12-17) — IN_PROGRESS

- ① 기존 고객·관리자 연결 경로와 레거시 표시 조사 ② 원본 표시 속성과 고객·미리보기 일치 보완 ③ TEST 및 정적 검사 ④ 인증 브라우저 검증과 운영 적용 조건 확인. 실제 확인하지 못한 항목은 BLOCKED로 기록한다.
- 운영 DB는 기존 제안 SQL의 적용 상태와 검증된 백업 및 승인 조건, TEST 통과를 확인하기 전 변경하지 않는다. 기존 직접 작성 text와 다른 화면의 자동 표시는 보존한다.
- 구현 상태 IN_PROGRESS: 고객 조회는 위치별 활성 연결만 조회하고 원본 ON/OFF는 무시한다. 한국어 블록 ID를 기준으로 현재 원문과 일치하는 수동 번역을 사용하며 누락·변경된 문단은 원문으로 대체한다. 고객 홈 상·하단, 주문 상단, 설정 미리보기에 연결 경로가 있으며 기존 text는 유지된다. 원본 블록에 선택형 글자 크기와 정렬을 추가하고 기존 블록의 기본 표시와 호환했다. QR 일반 메뉴 및 대기 화면의 기존 자동 안내문 경로는 유지한다.
- 검증 PASS: 관련 단위 테스트 30건, TypeScript, 관련 파일 ESLint, git diff --check. TEST DB 연결 마이그레이션 2회 및 기존 데이터 해시 보존, 3개 위치·FK·CHECK·롤백, 고객 콘텐츠 서비스의 5개 언어·표시 스위치 및 원본 OFF 연결 확인. 기존 콘텐츠 DB 회귀는 새 qr_notices FK를 예상하지 못해 최초 실패했고 테스트 기대값 보완 후 통과했다. 합성 DB 행은 롤백 또는 테스트 정리했다.
- BLOCKED/미검증: 인증된 실제 ADM 브라우저와 TEST HTTP의 번역 저장·재조회, 연결 CRUD·혼합 순서·팝업·스크롤·재접속, 실제 모바일의 5개 언어 전환·이미지·웹툰·주문 유무·미리보기 일치 및 레이아웃 회귀. 운영 제안 SQL과 실제 스키마의 최신 대조, 운영 데이터 건수·해시 및 검증된 백업 증거도 확보되지 않았다. 따라서 QR-NOTICE-1/2A/2B/3 전체 완료 및 운영 적용으로 판정하지 않는다. 운영 DB 적용·배포·서버 재시작·커밋·푸시 없음.

### QR-NOTICE-2B ADM 연결 화면 (2026-12-17) — IN_PROGRESS

- `QrContentAreaManager`에서 직접 작성 버튼 및 다국어 입력란을 안내문 연결 검색·선택으로 변경했다. 기존 관리자 안내문 목록 API를 인증 상태로 조회하며 세 영역에서 공통 사용한다. 안내문 제목, 독립 ON/OFF, 기존 드래그·모바일 순서 변경, 수정·연결 삭제를 사용한다. 기존 직접 작성 데이터는 자동 변환하지 않으며 수정 진입 시 보존 안내를 표시한다.
- TEST DB에서 두 연결로 삭제 우선/삽입 우선의 동시 경합을 검증해 참조 무결성 유지 확인 후 합성 행만 정리했다. 기존 QR 콘텐츠 서비스 통합 테스트로 직접 작성 및 웹툰의 5개 언어 조회, OFF 필터, QR/외부 공개 독립성과 웹툰 변경 반영을 확인했다. 단위 테스트 11/11, TypeScript 및 변경 파일 ESLint 통과.
- 운영 DB는 읽기 전용으로 `SELECT DATABASE() = TDK_POS`, MariaDB 10.11.18, 콘텐츠 0건 및 원본 안내문 1건을 확인했다. 운영 기존 행 주요 해시, 백업 증거 및 인증된 TEST 관리 HTTP·실제 브라우저 검증이 확보되지 않았고 2A 완료 기준이 충족되지 않아 운영 마이그레이션은 적용하지 않았다. 최초 TEST 부분 적용 전 해시 미보유 사실은 기존 기록 유지.
- 미검증: 인증된 실제 관리자 HTTP의 연결 등록/변경/삭제·혼합 정렬·revision 충돌, TEST ADM 브라우저의 팝업·드래그·스크롤·재진입, 운영 DB 해시·외래키 실제 구조, 이미지/번역의 실제 관리 API 회귀. QR-NOTICE-2A 및 2B 완료로 판정하지 않는다. QR-NOTICE-3 고객 표시 및 미리보기는 시작하지 않았다.
- 추가 확인: 운영 TDK_POS의 콘텐츠 주요 필드 0건과 안내문 주요 필드 1건을 합친 SHA-256 기준값은 `fc4d3de7b61125e63e4b1f405ba6af2aafd4104bc6d80a1c13d983d35a47e255`이다. 읽기 전용 조회이며 운영 마이그레이션은 미적용이다.

### QR-PRINT-FIX — 운영 QR 라벨 이미지 누락 조사 (2026-12-18, BLOCKED)

1. PASS: 현재 작업 트리의 QR 선택 → labels API → PNG 생성 → 미리보기·인쇄 DOM 및 CSS 경로를 분석했다.
2. BLOCKED: 인증된 TEST/운영 화면, API 응답, 데이터와 실행 중 배포 버전을 비교하고 운영 증상을 재현한다.
3. BLOCKED: 확인된 원인에 한해 수정하고 TEST 미리보기·PDF 및 회귀를 검증한다.
4. BLOCKED: 운영 배포 후 실제 환경 및 라벨 프린터 출력·스캔을 검증한다. 이번 요청에서는 운영 배포가 금지되어 있다.

증상은 사용자가 보고한 운영 미리보기 및 종이 출력에서 QR이 사라지는 현상이다. 소스에서는 qrcode 1.5.4가 기존 식별자의 고정 공개 URL로 1000px PNG를 서버에서 생성하고 labels API가 data URL로 반환한다. 동일 artwork를 화면과 body 포털 인쇄 DOM에 사용하며 이미지 onLoad를 기다린 뒤 재조회 및 100ms 후 window.print를 실행한다. 인쇄용 CSS는 별도 창이 아닌 현재 문서에 적용된다. 현재 소스에는 이미지 오류를 별도 표시하는 경로가 없다. 이것이 운영 장애의 원인이라는 증거는 없다.

TEST와 운영의 실행 코드·DB 식별자 분포·API·이미지 디코딩·CSP·브라우저 콘솔은 인증된 세션과 실행 환경이 없어 비교하지 못했다. 로컬 3000 포트는 연결 거부, Docker 명령은 사용할 수 없었다. 운영 공개 ADM 경로는 인증 없이 HTTP 307로 로그인에 이동하며 해당 응답에는 CSP 헤더가 없었다. 이는 인증 후 응답의 CSP나 실제 배포 버전을 증명하지 않는다. 작업 트리 HEAD는 782150f3b4eee7699e50ce3ffbc3460192579d96이며 운영 빌드와 같다고 판단할 수 없다. 운영 DB 조회·변경, 토큰 변경, 배포·재시작은 하지 않았다.

요청서의 45×50mm/35mm와 현재 소스 및 QR-LABEL-1/2 기록은 다르다: 현 소스는 40×40mm 용지, 선택 인쇄 기본 QR 38mm(20–40mm 설정 가능), 설정 artwork 기본 QR 35mm다. 사양을 임의 변경하지 않았다. 관련 기존 QR 생성·라벨 모델 단위 테스트 16/16, TypeScript, 관련 ESLint 통과. TEST와 운영 실제 미리보기·PDF·QR 디코딩·스캔 및 실물 출력은 미검증이다. 근본 원인 미확인으로 코드 수정 및 해결 완료 판정은 하지 않는다. 운영 적용 필요 여부는 원인과 수정 검증 후 판단한다.

### QR-PRINT-FIX-2 — 인쇄용 QR 렌더링 후속 조사 (IN_PROGRESS)

1. PASS: 운영 사용자가 팝업 QR 패턴은 정상이나 40mm QR의 인쇄 미리보기 및 용지는 백지임을 보고했다. 현재 인쇄 DOM·스타일 및 이미지 로딩을 독립 Chrome 환경에서 검증했다.
2. PASS: 별도로 재현한 이미지 로딩 실패 시 오류 안내 누락을 최소 수정하고 실패·지연·단일/다중 인쇄를 합성 데이터로 검증했다. 이 결함이 운영 백지의 근본 원인인지는 미확인이다.
3. BLOCKED: 실제 TEST 및 운영 인증 화면, PDF QR 시각 확인·디코딩 및 실제 인쇄 검증은 수행하지 못했다. 운영 DB·배포·재시작과 식별자 변경은 하지 않았다.

경로 재확인: labels API의 기존 식별자 기반 PNG data URL을 팝업과 body 포털의 별도 img에 전달하며, 인쇄용 이미지의 onLoad를 기다리고 인쇄 직전 API를 재조회한 후 100ms 지연해 현재 창의 window.print를 호출한다. iframe·새 창·canvas 복제는 없다. 인쇄 CSS는 포털을 노출하고 나머지 body를 숨긴다. 수정 전 합성 손상 PNG에서 인쇄는 비활성화됐지만 오류 메시지가 없음을 Chrome에서 재현했다. 정상 팝업이 보이더라도 운영의 인쇄 img 실패나 CSS 충돌이 실제 원인인지는 운영 인쇄 DOM 및 계산 스타일을 관찰하지 않아 미확인이다.

`QrLabelArtwork.tsx`, `QrLabelPrintDocument.tsx`, `QrCodeLabelPrintModal.tsx`에 인쇄 이미지 오류 전파, 실제 naturalWidth/naturalHeight 확인, 이미지 준비 15초 시간 제한 및 안내를 추가했다. 현재 인쇄 이미지 추적은 layout effect에서 갱신해 오래된 이미지 이벤트를 무시한다. 실패 시 인쇄를 차단한다. API·DB·URL·식별자·테이블 연결과 40×40mm 용지 및 기존 QR 크기 정책은 바꾸지 않았다.

검증: 수정 전 손상 이미지에서 오류 안내가 없는 테스트 실패를 확인했고 수정 후 같은 테스트는 통과했다. 실제 React 인쇄 컴포넌트와 합성 API/PNG 및 Next Image 대신 일반 img를 사용한 격리 Chrome에서 1초 API 지연 중 인쇄 차단, 단일 인쇄 직전 재확인 대기, 2장 인쇄용 이미지 로드와 팝업 src 일치, 인쇄 media 계산 스타일과 40mm 정사각 크기, 화면 캡처의 검은 픽셀, 2페이지 PDF의 이미지 포함 및 print 호출 시 DOM 유지를 확인했다. PDF 이미지 포함은 PDF의 가시성 또는 디코딩을 증명하지 않는다. 실제 인쇄 미리보기 대화상자, PDF 시각 확인·디코딩 및 실제 프린터는 미검증이다. 관련 단위 테스트 16건, TypeScript 및 대상 ESLint 통과.

TEST DB는 설정 파일의 DB명이 TDK_POS_TEST인 것을 확인하고 읽기 전용 SELECT DATABASE() 연결에 성공했다. 별도 포트 Next 개발 서버는 기존 개발 프로세스가 실행 중이라는 잠금으로 시작되지 않았고 기존 프로세스를 변경하지 않았다. 운영 사용자가 제공한 증상 외에는 운영 인증 화면, API/CSP, 콘솔, 배포 버전 및 TEST/운영 실제 코드 차이를 확인하지 못했다. 본 수정은 운영에 배포되지 않았고 운영 장애 해결 여부는 확인되지 않았다. 운영 원인 확인 후 필요한 수정 및 배포 여부를 결정하고 실제 환경에서 재검증해야 한다.

### QR-PRINT-FIX-3 — 인쇄 CSS 및 PDF 렌더링 조사 (IN_PROGRESS)

1. PASS: 현재 인쇄 경로와 전역 CSS를 조사하고 인쇄 모드 CSS 충돌을 Chrome에서 재현했다. 운영에서는 버튼·Ctrl+P·Microsoft Print to PDF·Xprinter 모두 백지라는 사용자 관찰을 반영했다.
2. PASS: 재현된 CSS 충돌을 라벨 인쇄 작업 DOM에만 적용되는 우선순위 규칙으로 수정하고 Chrome print media와 실제 Next Image 및 PDF 뷰어에서 검증했다. 디코딩은 환경상 미검증이다.
3. BLOCKED: 인증된 TEST ADM 및 운영 배포 코드·인쇄 DOM 확인, 운영 실물 출력은 미검증이다. 운영 데이터 변경·배포·재시작은 하지 않았다.

원인 및 조건: QR 팝업과 body 직계 포털의 인쇄용 img는 동일한 서버 생성 PNG data URL을 사용한다. 기존 인쇄 CSS는 body의 다른 직계 요소를 display:none 처리하고 QR 포털을 보이도록 복원했다. 그러나 POS `CustomerBalanceDialog.module.css`의 `body *:not(.dialog):not(.dialog *) { visibility:hidden!important }`가 동시에 로드되면 해당 선택자가 기존 QR의 `.qr-label-print-root *`보다 우선한다. 실제 .next CSS 및 원본 POS CSS를 포함한 격리 Chrome에서 수정 전 인쇄 이미지 computed visibility=hidden을 재현했다. 이는 확인된 충돌이며, 운영에서 해당 CSS의 로드·동일 빌드 여부를 확인하지 못해 운영 백지의 확정 원인으로 단정하지 않는다.

수정: `src/lib/qr-label-print-model.ts`의 다중 라벨 출력 CSS에만 `html body > .qr-label-print-root.qr-label-print-job` 및 그 자손의 visibility 복원 규칙을 추가해 POS 규칙보다 높은 선택자 우선순위를 부여했다. QR 데이터, API, 포털 구조, 40×40mm 용지와 크기 설정을 유지하고 독립 창·iframe을 추가하지 않았다. 이전 FIX-2 이미지 실패 처리는 보존했다. A4 인쇄 및 POS CSS는 수정하지 않았다.

검증: `tests/qr-label-print-browser.integration.mjs`는 합성 QR 및 API, 실제 Next Image, 기존 POS 인쇄 스타일과 사용 가능한 .next CSS를 사용한다. 수정 전 print media에서 이미지 visibility hidden으로 실패했고 수정 후 visible, opacity 1, 조상 display 및 페이지 내 40mm 정사각형을 확인했다. 이미지 오류·지연, 단일 인쇄 요청과 2장 출력, print 시 DOM 유지가 통과했다. Chrome PDF 뷰어에서 2페이지 각각에 QR 패턴이 표시되는 것을 시각적으로 확인했고 뷰어 화면 픽셀 검사를 통과했다. 뷰어 캡처는 `.codex-backups/qr-print-fix3-pdf-view.png`이며 합성 QR만 포함한다. Chrome 내장 QR 디코더가 없어 PDF QR 디코딩과 실제 스캔은 미검증이다. 인증된 TEST ADM, 실제 인쇄 미리보기 대화상자 및 프린터 출력도 미검증이다. QR 관련 단위 테스트 16건, TypeScript, 대상 ESLint, git diff --check 통과.

운영 적용: 운영 실행 코드 버전·인증 후 CSP·DOM과 CSS는 확인하지 못했다. 변경 사항은 운영에 배포되지 않았다. 운영 배포가 필요하며 별도 승인 후 실제 CSS 로딩, 미리보기·PDF 및 Xprinter 출력과 스캔을 재확인해야 한다. 운영 DB, QR 식별자, 토큰, 테이블 연결은 변경하지 않았다.

### QR-PRINT-ALIGN-1 — 라벨 위치 보정 (IN_PROGRESS)

1. PASS: 기존 미리보기·인쇄 보정 경로와 크기·저장 방식을 확인했다.
2. PASS: 브라우저별 가로·세로 0.5mm 위치 조절, 초기화 및 잘림 경고와 확인을 추가했다.
3. PASS: 합성 QR 격리 Chrome의 경계값·인쇄 DOM·PDF 위치, CSS 충돌 회귀와 정적 검사를 검증했다. 인증된 TEST·운영 및 실물 장비 검증은 아래와 같이 미수행이다.

목적은 Xprinter에서 QR이 치우칠 때 드라이버 설정 변경 없이 라벨 팝업에서 위치를 조정하는 것이다. `QrCodeLabelPrintModal.tsx`에 가로·세로 -3~+3mm/0.5mm 슬라이더, 값과 방향 안내, 위치 초기화를 추가하고 `QrLabelArtwork.tsx`의 기존 translate(mm)를 미리보기 및 각 인쇄 페이지에 한 번씩 전달한다. 미리보기의 QR은 라벨 중앙 기준으로 이동하고 경계를 벗어나면 잘린 모습으로 나타난다. 조정값은 각기 독립된 localStorage 키에 저장되며 잘못된 값은 0으로 읽는다. 저장소를 사용할 수 없으면 현재 창에서 유지하고 안내한다. DB·서버 설정·API는 변경하지 않았다.

`qr-label-print-model.ts`의 경계 계산은 각 축별 `QR 크기 + 2 × |보정값| ≤ 40mm`이며 경계에 정확히 맞는 경우를 허용한다. 벗어나면 경고를 표시하고 인쇄 버튼에서 확인을 요청하며 취소하면 인쇄하지 않는다. 크기나 보정값을 자동 변경하지 않는다. 기존 QR 생성·주소·식별자·테이블 연결, QR 이미지 준비 및 시간 제한, FIX-3 인쇄 CSS와 40×40mm/20~40mm 크기 정책은 유지한다.

검증: 모델 및 QR 생성 단위 테스트 17건, TypeScript, 대상 ESLint, git diff --check 통과. 실제 Next Image와 합성 API/QR을 사용하는 격리 Chrome에서 2개 라벨 각각의 중앙·좌우 ±1mm·상하 ±1mm·(-1,+0.5)mm 좌표 및 미리보기 이동값을 비교했고, Chrome PDF 두 페이지의 이미지 변환 좌표에서도 (-1,+0.5)mm 이동을 각각 확인했다. 경계 38mm/-1mm 및 40mm/0mm 허용, 40mm/-1mm와 35mm/±3mm 경고, 확인 취소/계속, 초기화, 재진입 복원·범위 밖 값의 0 처리, 360px 에뮬레이션 가로 스크롤 없음, 인쇄 CSS 충돌 및 이미지 오류/지연 회귀를 확인했다. PDF 및 프린트 픽셀에 QR이 나타났으나 디코더 부재로 실제 QR 디코딩은 미검증이다.

미검증: 인증된 TEST ADM과 운영 화면, 모바일 실기기, Xprinter 출력·스캔, POS 잔액 화면의 실제 인쇄. 테스트 PDF는 합성 데이터만 사용한다. 운영 배포·서버 재시작·운영 DB 수정·QR 재발급은 하지 않았다. 운영 반영에는 별도 배포와 실제 용지·스캔 재검증이 필요하다.

### QR-NOTICE-FIX-1 — 안내 콘텐츠 조회·저장 오류 조사 (IN_PROGRESS)

1. PASS: 세 영역의 공통 조회·저장 경로와 TEST/운영 스키마를 읽기 전용으로 비교했다.
2. PASS: 조회 오류의 빈 목록 오인과 진단 로그를 보완하고 TEST 인증 API·DB 및 고객 표시 회귀를 검증했다. 실제 운영 스키마 수정은 별도 승인 전 금지다.
3. BLOCKED: 운영 마이그레이션·배포 및 인증된 실제 운영/TEST 브라우저 확인은 미수행이다. 운영 DB 변경·배포·재시작은 하지 않았다.

사용자 증상은 상단·하단·주문 안내 콘텐츠의 목록 및 저장 실패다. 관리자 초기 로딩은 `QrTitleSettingsPage`에서 `listQrContentItems`를 호출하며, 저장·재조회는 `/api/admin/qr-content` 및 개별 항목 API를 사용한다. 현재 소스 공통 조회는 `qr_content_items.notice_id`와 `qr_notices`를 조인한다. 운영 `TDK_POS` 읽기 전용 조회에서 notice_id 없음, content_type이 text/webtoon만 허용됨, notice 인덱스·FK 없음, 콘텐츠 연결 0건·안내문 1건·웹툰 1건을 확인했다. 동일 형태의 읽기 전용 조인은 운영에서 `ER_BAD_FIELD_ERROR`, TEST에서는 성공했다. TEST에는 nullable unsigned bigint notice_id, notice enum, 인덱스와 FK가 있고 연결 3건·안내문 1건·웹툰 1건이다. 이 DB 불일치는 현재 소스가 운영 DB를 사용한다면 세 영역 조회 및 notice 저장을 실패시키는 확인된 원인이다. 운영 실행 빌드·실제 인증 API 응답·서버 로그를 확인하지 못해 운영 500 발생 코드와 배포 버전은 단정하지 않는다.

변경: `QrContentAreaManager.tsx`는 초기 조회 실패를 정상 빈 목록과 구분하고 안내 및 새로고침을 표시하며, 데이터 확인 전 등록과 빈 미리보기 전파를 막는다. `QrTitleSettingsPage.tsx`, 관리자 qr-content API와 `qr-content-errors.ts`는 SQL·파라미터·사용자 콘텐츠 없이 작업명과 제한된 오류 코드만 서버에 기록한다. 사용자 응답에는 DB 내부 정보가 노출되지 않는다. API 인증과 데이터 모델은 유지한다. 운영 DB 구조 변경은 없으므로 이 코드만으로 운영 저장이 복구되지는 않는다.

TEST 검증: 분리 복사한 개발 서버(3017)와 실제 TDK_POS_TEST에서 정상 관리자 기기 등록·로그인을 이용해 안내문 원본, 세 영역 연결·활성화·목록 조회·연결 해제, 웹툰 연결, 고객 QR 5개 언어·이미지·번역 변경 폴백을 HTTP로 확인했다. TEST에 기존 데이터가 있어 혼합 순서 변경은 건너뛰었고 혼합 조회 순서는 검증했다. 각 실행의 합성 직원·세션·토큰·연결·안내문·이미지·테이블·QR은 정리됐고 기존 안내문 및 연결 전체 행 해시가 일치했다. TEST 마이그레이션을 2회 실행하고 합성 거래 롤백, 세 영역·FK·CHECK 및 기존 콘텐츠·안내문·웹툰 전체 행 해시 보존을 확인했다. 별도 합성 컴포넌트 Chrome 테스트는 조회 실패 시 빈 목록을 표시하지 않고 등록을 막는 점과 정상 빈 목록을 구분했다. 관련 단위 15건, TypeScript, 대상 ESLint, git diff --check 통과.

인증된 TEST 브라우저는 격리 서버에서 처음 DevTools Page.navigate 시간 초과, 이후 `/tdkadm/qr/notices` HTTP 500, 재진단 시 페이지 요청 시간 초과로 완료하지 못했다. 각 테스트의 기존 DB 행 해시는 보존됐으나 격리 환경 페이지 오류 원인은 미확정이다. 중복 연결 동시 저장, 혼합 순서 변경, 실제 관리자 전체 화면/운영 API·브라우저 검증도 미완료다.

운영 반영 준비: 기존 `db-migrations/20261217_qr_notice_links_PROPOSED_PRODUCTION.sql`은 notice_id, enum, CHECK, 인덱스, FK 변경 제안이다. 적용 전 최신 스키마·행 건수와 참조 상태를 재확인하고, 복원 가능한 검증된 백업과 복구 절차·잠금/중단 계획을 확보한 뒤 별도 운영 DB 변경 승인이 필요하다. MariaDB ALTER는 자동 커밋될 수 있으므로 중간 실패 시 전체 롤백을 가정하지 않고 각 단계 상태 확인과 백업 복구 계획이 필요하다. 운영 코드 배포 여부는 실제 버전 대조 후 결정하며 배포도 별도 승인 대상이다. 승인 없는 운영 ALTER/데이터 변경·배포·재시작 없음.

### QR-NOTICE-PROD-MIGRATION — 운영 DB 변경 사전 준비 (IN_PROGRESS)

1. PASS: 운영·TEST의 스키마, 데이터 보존 기준값 및 기존 SQL을 읽기 전용으로 점검했다.
2. BLOCKED: TEST에서 기존 적용 상태의 기능 및 이전 재적용 결과는 확인했으나, 운영 이전 구조의 별도 격리 DB와 복원된 백업은 확인하지 못했다.
3. BLOCKED: 복구 검증과 별도 명시적 운영 DB 승인 전에는 운영 DDL·쓰기, 배포 및 운영 저장 검증을 수행하지 않는다.

2026-12-18 읽기 전용 `TDK_POS` 재확인: MariaDB 10.11.18, 콘텐츠·안내문·웹툰 InnoDB/utf8mb4_unicode_ci, 콘텐츠 연결 0건, 안내문 1건, 웹툰 1건, 고아 웹툰 연결 0건이다. qr_content_items에 notice_id·관련 인덱스/FK가 없고 content_type은 text/webtoon이다. 안내문 키는 BIGINT UNSIGNED이며 기존 콘텐츠 행이 없어 정렬·활성화 연결 값도 없다. SELECT 조인은 `ER_BAD_FIELD_ERROR`다. 일관된 읽기 전용 스냅샷의 전체 행 SHA-256: items `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945`, notices `77d65a11c53b16acc95997dec8d8c7e8a06b229d0641f526ed68f6bbb6e92a7b`, webtoons `51731f7baa28e2dc58d96a9abdd4af5e4553b5979c04d9868cbfd9ddcdd1e581`. 기준값은 변경될 수 있어 적용 전 재조회해야 한다. 운영 DDL 미적용이므로 적용 후 비교값은 없다.

기존 후보 `20261217_qr_notice_links_PROPOSED_PRODUCTION.sql` SHA-256 `644f538eceefa6ddd63baf29dab4e2295c95d74dec9aa823c7c88ebff8652c69`; TEST SQL과 주석만 다르고 실행문은 같다. notice_id·ENUM·CHECK·인덱스·FK 추가/변경이며 기존 행 삭제는 없다. 재실행 시 MODIFY가 발생하고 CHECK의 문자열 및 FK의 이름만 확인하므로 임의 부분 적용 상태의 동등성은 미보장이다. DDL은 암묵적 커밋되며 일괄 롤백을 가정하지 않는다. [사전 검토 및 중단·복구 계획](docs/qr-notice-prod-migration-plan.md)을 작성했다.

최신 백업 존재·체크섬·격리 복원 기록은 확인하지 못했다. NAS의 백업 복원 검증 표식을 읽기 전용 SSH로 확인하려 했으나 비대화식 인증이 거부됐다. 로컬 Docker/MariaDB는 없고 TEST DB 계정은 전역 스키마 생성 및 TEST DROP 권한이 없어 안전하게 정리할 수 있는 별도 이전 구조 DB를 만들지 않았다. 기존 TEST는 이미 마이그레이션 상태이며 이전 FIX-1의 TEST SQL 2회 재적용·전체 행 해시 보존 결과만 있다. 이번에 TEST DDL을 반복하지 않았다.

이번 재검증: 격리 TEST 서버에서 실제 관리자 인증, 세 영역 연결/조회/해제, 웹툰 연결 및 고객 QR 5개 언어 API 통과, 합성 데이터 정리 및 기존 안내문·연결 해시 일치. 기존 데이터가 있어 혼합 순서 변경은 미검증이다. 오류 화면 격리 Chrome, 단위 테스트 15건, TypeScript, 대상 ESLint 및 git diff --check 통과. 이전 인증 TEST 관리자 브라우저는 HTTP 500/시간 초과로 미완료다. 운영 실행 이미지 버전·인증 API·관리자 화면, 운영 적용 후 저장/출력, QR 주문 전체 회귀는 미검증이다.

별도 운영 DB 변경 승인이 없고 백업 복원 검증도 없으므로 운영 DDL·운영 쓰기·배포·재시작은 수행하지 않았다. 운영 반영 전 구체적 SQL, 잠금 및 부분 실패 복구 계획과 최신 데이터 기준을 재확인하고 복구 가능한 백업 및 격리 최초 적용 검증을 확보해야 한다.

### QR-NOTICE-PROD-APPLY — 운영 DB 스키마 반영 (2026-12-18)

1. PASS: 사용자는 notice_id·notice 유형·인덱스·FK와 최소 관련 스키마의 운영 DB 변경을 명시적으로 승인했다. 운영 배포·재시작·기존 데이터 삭제는 승인하지 않았다.
2. PASS: 사용자가 백업 완료 및 정기 백업 사실을 확인하고, 파일 확인을 생략하라고 추가로 지시했다. NAS 비대화식 SSH는 인증 거부, 공유 목록은 접근 거부여서 백업 파일·시각·체크섬·실제 격리 복원은 독립 확인하지 못했다. 기존 TEST의 재적용 검증 및 기능 결과는 있었으나 이전 구조의 격리 최초 적용은 수행하지 못했다.
3. PASS: 운영 DB `TDK_POS`와 서버 버전, InnoDB, 변경 전 스키마·참조·고아 여부 및 행 수·해시를 확인한 뒤 SHA-256 `644f538eceefa6ddd63baf29dab4e2295c95d74dec9aa823c7c88ebff8652c69`의 `db-migrations/20261217_qr_notice_links_PROPOSED_PRODUCTION.sql` 12개 구문을 순차 실행했다. 각 구문 성공, 메타데이터 잠금 대기 5초 제한. 실행 관리 코드는 `scripts/qr-notice-prod-apply.mjs`이며 별도 읽기 전용 사전 점검도 통과했다.
4. PASS: notice_id BIGINT UNSIGNED NULL, content_type text/webtoon/notice, `idx_qr_content_items_notice`, `fk_qr_content_items_notice` 및 DELETE RESTRICT와 수정된 CHECK를 확인했다. 기존 인덱스·FK가 유지됐고 운영 조인은 ER_BAD_FIELD_ERROR 없이 성공했다. 변경 전후 콘텐츠 0건·안내문 1건·웹툰 1건과 각 전체 행 해시가 모두 일치했다. 운영 연결 행이 없으므로 변경 전후 정렬·활성화 비교 대상은 없다.
5. PASS: 현재 로컬 소스의 실제 `listQrContentItems`로 운영 DB의 홈 상단·홈 하단·주문 상단을 읽어 각각 0건, 관리자 안내문 1건과 웹툰 선택 1건을 확인했다. 이는 운영 실행 이미지나 인증된 API의 검증은 아니다.
6. BLOCKED: 운영의 비인증 관리자 API는 세 영역과 안내문 목록에서 403, 관리자 페이지는 로그인 307이다. 인증된 운영 API·ADM 조회/저장·새로고침, 고객 표시와 실행 코드 버전은 미검증이다. 운영 연결 생성·수정·삭제, 코드 배포·서버 재시작은 하지 않았다. 배포 필요 여부는 운영 실행 버전을 확인해야 결정할 수 있다.

### QR-ORDER-SCROLL-ALIGN — 주문 화면 스크롤 위치 (IN_PROGRESS)

1. PASS: 주문 화면과 홈의 DOM, 초기 정렬·배경·스크롤 범위와 기존 TEST를 분석했다.
2. PASS: 주문 화면에서 실제 사진 높이를 기준으로 중심 및 최대 하향 경계를 계산하고 별도 탄성 이동을 제거했다. 홈 주문내역 구현은 변경하지 않았다.
3. BLOCKED: 합성 응답의 실제 컴포넌트 좌표 검증과 정적 검사는 통과했지만 인증된 TEST 화면과 삼성 인터넷 실기기 검증은 미완료다.

삼성 인터넷에서 사용자는 주문하기 박스가 사진 중앙보다 아래에 있고 흰 영역이 연결되지 않는다고 보고했다. 기존 주문 화면은 사진 높이와 박스 높이로 중앙 스크롤을 계산하지만 문서 navigation이 back_forward이면 초기 정렬을 생략했다. 또한 스크롤 0에서 별도 touchmove가 콘텐츠 전체를 최대 72px 아래로 이동시켜 사진 하단을 넘길 수 있었다. 이것이 삼성 인터넷 실제 최초 위치 오류의 확정 원인인지는 실기기 재현이 없어 미확정이다.

`QrMenuClient.tsx`의 주문 화면은 이미지의 실제 표시 높이를 CSS 변수로 설정해 스크롤 0에서 이미지 하단과 박스 상단을 맞춘다. 기존 흰 배경의 박스 중앙 기준 및 일반 흐름을 재사용하고, 터치 시 별도 transform·preventDefault를 제거해 배경과 박스가 함께 움직이도록 했다. 문서 overscroll-behavior-y는 주문 화면에서만 none이다. 최초 진입과 BFCache 복귀는 실측 중심으로 정렬하며, 첫 animation frame 전에 사용자가 터치·휠·포인터·키를 사용하면 예정된 재정렬을 취소한다. 높이만 변하는 viewport 이벤트와 일반 focus는 강제 중앙 정렬을 하지 않는다. 주문내역 홈의 Sticky·탄성 구현, 주문 API·인증·장바구니·DB는 변경하지 않았다.

합성 API/이미지와 실제 `QrMenuClient`, `QrStoreTitle` 및 빌드 CSS를 사용한 격리 Chrome에서 360/390/430×844 최초 중심 오차 각각 0/0.25/0.367px, 배경과 박스 중앙 오차 0.008px 이하, 흰 배경 불투명, 35px 상향 시 박스·배경 동일 이동, 0 스크롤에서 이미지 하단과 박스 상단 오차 0px, 하향 터치 시 경계 초과 없음, 카테고리 top 0 Sticky와 박스 화면 밖 이동을 확인했다. 844×390 가로 화면 중심 오차 0px, 높이 변경·focus 후 스크롤 유지, back_forward 및 BFCache 이벤트 중심 정렬도 합성 환경에서 확인했다. 관련 단위 테스트 17건, TypeScript, 대상 ESLint, git diff --check 통과.

인증된 실제 TEST QR은 격리 서버에서 합성 테이블·세션 생성 및 인증 상태 조회까지 성공했으나 Chrome Page.navigate 시간 초과 및 별도 `/qrorder` 사전 요청 60초 시간 초과로 좌표 검증을 수행하지 못했다. 합성 TEST QR 데이터는 정리됐다. 합성 응답 검증은 실제 TEST 화면을 대체하지 않는다. 실제 삼성 인터넷·모바일 기기, 운영 QR, 주문 전송·장바구니와 카테고리 클릭·QR 홈 Sticky 및 인증 만료 후 전체 경로는 이번 작업에서 미검증이다. 운영 DB·배포·기존 서버·인증 정책은 변경하지 않았다. 운영 반영 전 실제 TEST 및 삼성 인터넷 검증이 필요하다.

### QR-CONTENT-VISIBILITY-FIX — 고객 안내 콘텐츠와 AI 표시 진단

1. PASS — 화면별 연결·권한 경로, 운영/TEST 저장값과 AI 서비스 가용성을 읽기 전용 확인하고 주문 화면의 실제 가림을 재현했다.
2. PASS — 공통 상단 안내 영역의 위치 지정과 배경 위 레이어만 수정했다. 실제 AI 가용성을 QR 관리자 설정에 표시하고 기존 고객 노출 조건을 유지했다. 합성 Chrome의 수정 전 실패 및 수정 후 통과를 확인했다.
3. BLOCKED — 인증 TEST API 및 5개 언어 응답, 합성 모바일 DOM·스크롤 및 대상 정적 검사 통과. 실제 인증 관리자/고객 브라우저 개발 환경 오류와 전체 API 매니페스트 기존 실패로 통합 완료 판정은 보류한다.

사용자 증상: ADM의 안내 콘텐츠 및 AI 표시 ON 상태에서 고객 주문하기와 주문내역에 두 기능이 보이지 않는다. `/qrorder`는 QR 홈과 주문내역을 겸하는 동일 화면이고, `/qrorder/order`는 주문하기다. ADM QR 홈 설정은 `order_history/top`, `order_history/bottom`, 주문 설정은 `order/top`에 독립적으로 연결한다. 새 영역이나 콘텐츠 복제는 필요하지 않다.

안내 콘텐츠 DB/서비스 확인(2026-12-19): TEST는 홈 상단 notice ID 193, 홈 하단 webtoon ID 60, 주문 상단 webtoon ID 85가 모두 ON이다. 운영은 홈 상단 webtoon ID 2 및 notice ID 1, 주문 상단 webtoon ID 3 및 notice ID 4가 모두 ON이며 하단은 0건이다. 운영 웹툰 제목은 `라면사리 맛있게 먹는 방법~`, TEST는 `라면사리 맛있게 먹으려면~`이다. 두 DB 모두 `notice_id` BIGINT UNSIGNED, text/webtoon/notice ENUM, notice 인덱스 및 원본 FK가 존재하고 실제 관리자·고객 콘텐츠 서비스 조회가 성공했다. 5개 언어에서 같은 활성 연결 순서를 반환했고, 웹툰 제목은 현지화되며 안내문 제목은 한국어 fallback이다. 두 DB에서 원본 웹툰 QR 사용 상태는 ON이다. 연결 notice는 영역의 사용 상태와 유효한 원본 블록을 기준으로 표시되며 원본의 기존 자동 표시용 is_active는 별개다. 운영 실행 이미지, 실제 운영 인증 HTTP와 사용자 브라우저는 미검증이다.

주문하기 수정 전: 인증 여부와 별개로 합성 응답으로 공급한 상단 웹툰의 버튼 DOM이 존재하고 초기 위치는 정상이나, `QrMenuClient`의 absolute z-0 불투명 흰 배경이 위치 지정 없는 `QrHomeContent` 상단 영역을 덮어 Chrome 캡처에서 글자 픽셀이 검출되지 않았다. 홈/주문내역은 `QrOrderHistory`의 별도 relative z-10 콘텐츠 컨테이너가 이미 배경 위에 있어서 동일 가림을 단정할 수 없다. 고객 API는 QR 세션을 검사하고 no-store이며 화면·위치·ON·원본 데이터 조건을 적용한다. 홈은 주기·포커스·가시성 변경에 재조회하고 주문은 진입 및 언어 변경에 조회한다.

수정: `QrHomeContent.tsx` 상단 section에 `relative z-[1]`을 추가해 백드롭 위, 타이틀 및 Sticky 카테고리 아래에서 정상 페인트되도록 했다. 스크롤 위치 공식·고정 배경·장바구니·주문 API·인증·콘텐츠 저장 구조는 그대로 사용한다. 수정 후 합성 Chrome의 웹툰 제목 픽셀, 360/390/430×844 초기 중심 오차 0/0.25/0.367px, 타이틀 중심과 흰 배경 시작점 오차 0.008px 이하, 흰색 불투명 배경, 상향 35px, 스크롤 0 경계, 터치, Sticky 및 가로 화면/BFCache 정렬 통과.

AI 별도 진단: TEST의 홈 및 주문 표시 설정은 저장값 1/1이며 실제 getter도 true/true, 주문 AI·테이블 AI 사용 true, 승인된 주문 모델 2개가 있으나 기본 주문 모델 null, API 키 메타 없음/apiReady=false, 요청 기본 한도 테이블 10·고객 별도 한도 null, 주문 일/월 설정 50,000/100,000원, 현재 월 GLOBAL/CUSTOMER 예산 행 없음. 운영의 표시 설정 행은 모두 없어서 getter 기준 홈 false·주문 true(기본값), 주문 및 테이블 AI false, 기본 모델 null, API 키 메타/관리 모델/현재 월 예산 행 없음, 기본 테이블 한도 10 및 비용 설정 null이다. 두 DB의 실제 `getAiRuntimeSettings()`는 orderAvailable=false, budgetEnforcementReady=false를 반환했다. 현재 구현은 고객 주문 AI 가용성 및 예산 집행을 의도적으로 차단하며 실제 도우미 버튼도 준비 안내만 제공한다. QR 주문의 표시 조건은 표시 설정·주문 AI·테이블 AI·서비스·예산, 홈은 표시 설정·서비스·예산이다. 주문 가능 정책과 세션 인증은 기존대로 별도 적용된다. 고객 기능 활성화 우회 및 유료 호출은 하지 않았다.

ADM 안내 개선: `QrTitleSettingsPage.tsx`가 실제 런타임을 조회하고 각 QR 화면의 현재 차단 사유를 `QrTitleManagementClient.tsx` 및 `QrHistoryAiDisplayControl.tsx`의 표시 스위치 아래에 전달한다. 서비스 미준비일 때 API 키 미준비와 주문 기본 모델 미설정도 표시한다. AI 표시 설정/미리보기·고객 조건은 기존대로 동작한다. API 키, 기본 모델, 가격·비용·예산 설정 및 실제 고객 AI 서비스 구현은 별도 준비가 필요하다.

검사: 관련 단위 37건, TypeScript, 대상 ESLint, git diff --check 통과. 인증된 격리 TEST HTTP에서 관리자 계정 신뢰·PIN 로그인, 합성 notice 생성·4개 번역 저장·revision 충돌·ON 및 재조회, QR 정상 스캔, 3개 영역 5개 언어 및 이미지/본문/정렬·웹툰 조회, 양 화면 ADM AI 표시값 true와 DB 일치까지 성공했다. 브라우저 및 나머지 정리 검증 결과는 아래에 추가한다.

추가 회귀: 합성 API/실제 QrOrderHistory Chrome에서 상단 웹툰 글자 렌더링, AI 가용·비가용·표시 OFF 세 분기 통과. 주문 화면에서도 AI 표시 true/false 및 스크롤 정렬 분기를 확인했다. 주문내역/패널/호스트 관련 추가 36건은 통과했다. 전체 API 매니페스트 검사 3건은 기존 비용·지식·공통옵션 경로의 목록 불일치 및 기존 AI 비용 UI 직접 응답 파싱으로 실패했다. 이번 변경은 API 경로나 해당 파일을 수정하지 않았다.

첫 인증 브라우저 시도는 ADM `/tdkadm/qr/order-title`에서 Next.js 개발 프록시 `Failed to proxy ... socket hang up`으로 HTTP 500 및 DOM 대기 시간 초과가 발생했다. 두 번째 시도에도 ADM DOM 대기 시간 초과가 발생했고, 별도로 `/qrorder`, `/qrorder/order`의 DevTools Page.navigate 시간 초과를 기록했다. 두 시도 모두 합성 데이터 정리 및 기존 안내문·연결 전체 행 해시 일치를 확인했다. 기존 인증/라우팅을 우회하지 않았다. 합성 ADM Chrome에서는 AI ON/OFF 응답 및 가용성 안내 표시/숨김이 통과했다.

최종 인증 TEST API 단독 재검사 PASS: 실제 `/api/qr/order-auth`는 allowed=true, authEnabled=true, authUnavailable=false, NO_REPRESENTATIVE를 반환했다. 정상 QR 세션에서도 AI 런타임은 차단 상태다. 두 표시 설정을 인증 관리자 PUT으로 OFF/ON 저장하고 실제 DB 및 GET 일치를 확인한 후 원래 값·갱신 담당자·시각을 복원했다. 안내문 원본 수정 시 번역 fallback, 세 영역 OFF 후 고객 API에서 제외, 연결 해제 및 삭제 후 미표시, 이미지 삭제, 합성 계정/테이블/세션/연결 정리와 기존 전체 행 해시 보존을 최종 확인했다. TEST에 기존 연결이 있어 혼합 순서 변경은 미수행이다.

최종 읽기 전용 재조회에서 TEST의 연결 3건과 AI 표시값 1/1이 복구돼 있었다. 연결 안내문 원본의 legacy is_active는 TEST 0, 운영 1이었다. TEST의 연결 notice도 실제 고객 조회에 반환되어 기존 연결별 사용 정책을 확인했다. 최종 TypeScript 및 변경 파일 ESLint 통과.

판정: 주문하기의 확인된 안내문 CSS 오류는 수정 및 합성 렌더링 회귀 통과. 홈/주문내역은 원본 및 연결 조회·합성 렌더링이 정상이나 운영 사용자 증상과 실제 인증 화면은 미확정이다. AI 안전 차단 유지 및 관리자 사유 표시 구현 완료, 실제 고객 AI 활성화는 별도 개발·설정 사항이다. 인증 TEST HTTP 검증 완료, 실제 인증 브라우저 및 삼성 인터넷 실기기·주문 회차/합계 실제 주문 회귀는 미완료다. 운영 DB의 QR-NOTICE 스키마 추가 적용은 필요하지 않으며 수정 코드의 운영 배포 및 화면 재검증은 별도다. 운영 DB 쓰기·배포·서버 재시작·유료 AI 호출·커밋/푸시는 하지 않았다. 격리 검증 복사본은 `.codex-backups/qr-notice-fix-test-visibility20261219`에 남겨 복구 가능한 체크포인트로 사용한다.

### PROMOTION-ADM-LAYOUT — 행사 관리 화면 개선

1. PASS — 기존 목록·등록/수정, 기간·할인 미리보기·사용 전환 API와 할인 계산 규칙을 확인했다. 할인·관리·POS/QR 회귀 단위 26건 통과.
2. PASS — 1,100px 이내 목록·등록 영역과 네 그룹, 토글, 상시 처리, 자동 미리보기 및 좁은 화면 배치를 UI 범위에서 개선했다. 실제 컴포넌트와 합성 API의 Chrome 검사 및 TypeScript·대상 ESLint 통과.
3. BLOCKED — 실제 인증 TEST 행사 API·POS/HOS/QR 주요 할인 및 합성 PC/모바일 UI 통과. 인증 ADM 실화면 및 전체 주문 회귀의 기존 결제 취소 기대값 불일치로 전체 통합 완료는 보류한다.

기존 구조: `PromotionsClient.tsx`는 `POST/PATCH /api/admin/promotions`, 두 필드 enabled/revision 전환 및 `POST /api/admin/promotions/preview`를 사용한다. 미리보기 API는 현재 메뉴 가격, 입력 규칙, KST 기간·수량 한도를 검증하고 기존 `calculatePromotion`을 호출해 행사 적용 시 가상 결제금액과 현재 행사 상태를 반환한다. 양 날짜 null은 상시, 하나만 있는 시작·종료 지정도 허용한다. API·DB·할인 엔진·POS/HOS/QR 주문 경로를 그대로 사용한다.

UI 변경: `PromotionsClient.tsx`와 새 범위 한정 `promotions.module.css`에서 최대 너비 1,100px, 목록 8열 및 우측 관리 버튼, 기존 ADM 녹색 슬라이딩 토글 형태, 상태 색상/문구, 기본 정보·할인 조건·행사 기간·할인 미리보기 4개 그룹과 우측 하단 닫기/등록·저장 버튼을 구현했다. 등록 기본 상시, 기간 선택 시 기존 KST 날짜 입력 활성화, 상시 선택은 저장 payload 양쪽 null이다. 동일 편집 중 기간 모드에 돌아오면 작성 중 날짜를 복구한다. 다른 행사 유형 및 한쪽 날짜만 있는 기존 데이터를 유지한다. 미리보기는 입력 변경 250ms 후 기존 API로 계산하고 이전 요청을 취소하며 요청별 결과를 검사해 늦은 응답이 새 계산을 덮지 않도록 했다. API 오류는 미리보기 안에 표시하고 재시도를 지원한다.

합성 Chrome 실사용 컴포넌트: 1,440/1,024/768/430/390/360px에서 실제 영역 너비 1,100/689/433/406/366/336px, 페이지·문서 가로 넘침 없음, 수량 104px·일시 260px 확인. 데스크톱 표와 좁은 컨테이너의 카드형 목록, 6종 상태, 네 그룹, 2+1/정액/정률/행사가 계산, 지연 응답 무시, 등록·수정·사용 토글/중지/재개, 상시/기간 전환·임시 날짜 복원·한쪽 날짜 기존 데이터 및 입력값 확인. 1,440/390 화면 캡처 시각 검토 완료. 실제 브라우저 검증과 별도로 실제 TEST API 검증 진행 중이다.

인증 TEST HTTP PASS: `tests/promotion-admin-http.integration.mjs --api-only`에서 실제 TEST DB와 관리 권한, 상시 신규 등록·기간 지정 수정·상시 복귀, 네 할인 유형 및 수량별 미리보기, 사용 중지/재개, 중복 기간 차단·revision 충돌·메뉴 가격/사용 상태, 행사용 원본 이벤트와 버전 보존 및 합성 데이터 삭제 확인. `tests/promotion-orders.integration.mjs --pos-preview-only`는 실제 POS 수량 0~6 미리보기, 정상/무료 품목 및 누적 주문, HOS 주문/회차 할인·권한·결제/취소, 일행/합석과 이동/복사 회귀 및 합성 데이터 정리 통과.

첫 인증 ADM 브라우저는 격리 Next.js 개발 서버가 `/admin/menus/promotions`를 컴파일하던 중 프록시 socket hang up과 DevTools Page.navigate 시간 초과가 발생했다. API 요청 및 합성 데이터 정리는 통과했다. 앱의 원래 인증·경로를 사용하여 최신 복사본의 별도 개발 번들러로 재시도 중이다.

Webpack 격리 복사본 재시도는 기존 `instrumentation.ts` → DB/mysql2 의존성에서 `Module not found: Can't resolve 'string_decoder'`가 발생하여 TEST 서버 준비 단계에서 실패했다. 제품 서버 설정·의존성·인증 정책을 변경하지 않았다. 최종 합성 Chrome 목록은 모바일에서 조건/기간을 한 행에 배치한 상태로 다시 통과했다.

QR 제출까지 포함한 기존 전체 주문 회귀 첫 실행은 POS/HOS 및 QR 미리보기·HOS 확정 주문 할인까지 통과한 뒤 QR 실제 제출이 `OPTION_CHANGED` 409로 실패했다. 현재 고객 `QrMenuClient`가 카탈로그 `optionRevision`을 전송하고 `captureQrOrderOptions`가 이를 필수 검증하는 반면 기존 통합 테스트의 주문 fixture가 누락한 것이 확인되었다. `tests/promotion-orders.integration.mjs`의 테스트 요청만 실제 `/api/qr/menu-catalog`에서 해당 메뉴 리비전을 조회해 전송하도록 보완했고 제품 코드와 안전 정책은 유지했다. 첫 실행 합성 TEST 데이터 정리 통과, 전체 재검증 중이다.

전체 재검증: 실제 QR 주문 제출 및 동일 요청 재전송, HOS 승인과 확정 할인, QR 입구·테이블 미리보기, POS/HOS 할인·회차/일행 할인, 결제/매출/영수증 및 현금·카드·이체·복합결제, 쿠폰 주문/결제 경합 사례가 통과했다. 이후 이체 5,000원+17,000원 전액 결제 후 1,000원 품목을 취소하는 기존 테스트(`promotion-orders.integration.mjs` 1745행 전후)가 기대 200과 실제 409의 차이로 중단됐다. 현 `order-cancellation-payment-guard.ts`는 취소 후 21,000원 주문에 기존 결제 22,000원이 남는 상황을 차단한다. 기존 결제 보호 정책에 해당하며 이번 UI의 서버 경로 변경은 없다. 결제 보호와 해당 기대값은 별도 검토 대상으로 기록하고 이번 UI 변경 범위에서 유지했다. 재검증 합성 TEST 데이터 정리 통과.

변경 파일: `PromotionsClient.tsx`, `promotions.module.css`, `tests/promotion-admin-layout-browser.mjs`, `tests/promotion-admin-isolated.cjs`, `tests/promotion-admin-browser.mjs`, `tests/promotion-admin-http.integration.mjs`, `tests/promotion-orders.integration.mjs`, `PLANS.md`. 기존 작업 변경은 보존했다. 최종 관련 단위 26건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 스크린샷은 `.codex-backups/promotion-adm-{list,layout}-{1440,390}.png`, 최신 격리 검증 소스는 `.codex-backups/promotion-layout-test-webpack20261219`에 남겼다. 합성 Chrome에서 실제 컴포넌트와 CSS를 확인했으며 운영/실기기 및 정상 인증 ADM 페이지는 개발 환경 문제로 미검증이다. 운영 DB·스키마·API·서버 및 배포·공통 CSS·할인 계산 로직은 변경하지 않았다. 커밋/푸시는 하지 않았다.

### PROMOTION-NAME-LOCALIZATION — 행사 이름 다국어 등록 및 QR 표시

1. PASS — 기존 행사 DB·버전·할인 누적·QR 표시 경로, 메뉴 번역 일괄 입력 및 TEST 스키마를 확인했다.
2. PASS — 기존 한국어 및 할인 revision/이벤트 보존, 표시 전용 JSON/독립 revision 저장과 TEST additive migration, 기존 API 확장을 검증했다.
3. PASS — ADM 4개 외국어 입력·일괄 붙여넣기·확인 및 기존 QR 화면 언어별 이름 표시를 실제 컴포넌트 합성 Chrome에서 검증했다.
4. BLOCKED — TEST 실제 DB/API 저장·조회·동시성·할인 누적·HOS 승인, 합성 브라우저 및 정적 검사는 통과. 인증 ADM 실화면의 격리 Next.js 개발 프록시 오류로 전체 실화면 판정은 보류한다.

설계: 기존 메뉴 번역 일괄 parser와 QR 지원 언어를 재사용한다. 메뉴 번역 원본 테이블은 메뉴/분류 전용이며 기존 안내문·웹툰의 JSON 저장 방식을 활용해 promotions에 외국어 이름 JSON과 독립 revision을 추가한다. 할인 엔진의 누적 키는 행사 ID·규칙 revision·가격이므로 번역 전용 저장 시 규칙 revision 및 기존 promotion_versions/promotion_events snapshot을 변경하지 않는다. QR 응답에 현재 한국어 이름이 일치하는 표시 메타데이터만 포함하여 이전 한국어 snapshot의 의미를 보존한다. 한국어 원문 변경 후 예전 snapshot은 원래 이름을 fallback으로 사용한다. 운영 DB는 변경하지 않는다.

TEST DB: MariaDB 10.11.18, `promotions` 1건·`promotion_versions` 2건·`promotion_events` 6건을 읽기 전용 확인했다. `20261219_promotion_name_localization_TEST.sql`의 additive ALTER (ALGORITHM=INSTANT, LOCK=NONE) 적용 및 재실행 성공. nullable LONGTEXT `name_translations_json`/JSON_VALID CHECK와 unsigned INT `name_translations_revision` DEFAULT 0을 확인했다. 적용 전후 및 합성 테스트 정리 후 기존 3개 테이블의 기존 전체 열 해시가 모두 일치했다. 기준 SHA-256은 promotions `a246ca5369f364e4db6ce77a8520b64759026943d75e2837c584f7c088c99f34`, versions `c51829b25a052ac577e4c41af0ce62c4007afd014579b8bdf37a8d6ed44a0c96`, events `e32959f2effa1202796127bed545cd1da5cd207931e09a02d41859aefca843a1`이다. MariaDB/mysql2가 JSON을 객체로 반환하는 경우를 첫 HTTP 테스트에서 발견해 문자열 및 객체 반환을 모두 처리하도록 보완했다.

API: 기존 관리자 POST/GET/PATCH 응답에 `nameTranslations` 및 `nameTranslationsRevision`을 추가했다. 기존 요청에서 이름 map 자체가 생략되면 기존 번역을 유지하고, 명시적 빈 map/null 및 언어별 빈 값은 삭제한다. 제공한 객체는 전체 외국어 입력의 교체이며 누락된 언어는 비어 있는 값이다. 수정 시 독립 revision 검사로 오래된 번역 저장을 409로 차단한다. 기존 2필드 enabled/revision 전환은 번역을 보존한다. 한 언어 최대 150자·한 줄, 4개 지정 locale만 허용한다. 번역 변경과 규칙 저장은 동일 트랜잭션이며 번역만 수정 시 기존 규칙 revision을 그대로 사용한다. `promotion-engine.ts`, `promotion-store.ts`, 주문/승인/결제 POST/PATCH 및 공통 번역 편집기를 변경하지 않았다.

ADM: 기존 최대 1,100px 화면과 4개 그룹을 유지하고 기본 정보에 한국어 필수 이름, 외국어 선택 4개(320px 기준) 및 기존 메뉴 일괄 parser 재사용 버튼을 추가했다. 630px 이하 콘텐츠에서 1열, 그 외 2열. 정확히 4개 언어 / 1줄, 빈 줄 구분, 오류 및 기존 값 덮어쓰기 확인, 적용은 편집 상태에만 반영하고 기존 등록/저장으로 DB 저장. 외국어 입력 변경에 할인 미리보기 요청이 종속되지 않는다. Chrome에서 360/390/430/768/1024/1440px 가로 넘침 및 숫자/기간 기존 너비와 외국어 280~350px, 잘못된 3개/5개/누락 입력·덮어쓰기·저장/재편집 테스트 통과. 네 할인 유형과 상시/기간·토글·미리보기 지연 응답 회귀도 통과.

QR: `/api/qr/promotion-preview` 규칙 및 할인 항목, `/api/qr/table-orders` GET의 대기·확정 할인 항목에 선택적 `nameTranslations`만 추가한다. ID/현재 한국어 이름이 일치하는 표시 메타데이터를 한 번에 읽고 조회 오류 시 기존 한국어로 대체한다. 카트의 품목별/미배정 할인, 주문내역 대기/확정 회차의 품목별/미배정 및 하단 주문 집계에 현재 locale 해석을 적용했다. 실제 메뉴 목록·상세에는 기존 행사 이름 출력 영역을 찾지 못했으므로 별도 표시 영역 추가 없음. POS·HOS는 기존 한국어 name을 계속 사용하며 KDS 코드에서 별도 행사명 출력 경로를 찾지 못했다. 합성 QR 실제 컴포넌트 Chrome에서 5개 언어 실시간 전환, 한국어-only 대체, 기존 스크롤·Sticky 및 AI 분기 통과.

TEST 실제 인증 HTTP 최초 통합 성공: 한국어-only 및 5개 언어 등록, 수정·삭제, 기존 요청 및 ON/OFF 보존, 잘못된 locale·길이·여러 줄 입력 400, 오래된 번역 revision 409, 재조회 유지, 입구/테이블 미리보기와 대기·확정 QR 내역의 외국어 데이터, POS/HOS 한국어 name 및 과거 한국어 snapshot fallback. POS 2개 주문 뒤 번역만 수정하고 1개 추가 주문의 총 3,000원·할인 1,000원·결제 2,000원 유지. 번역만 저장 전후 규칙 revision 및 버전/이벤트 전체 동일. 첫 실행의 JSON 반환 형식 오류 수정 후 통과했고 합성 행을 삭제했다. HOS 실제 승인까지 확대해 재검증 중이다.

운영 제안: `db-migrations/20261219_promotion_name_localization_PROPOSED_PRODUCTION.sql`은 TEST SQL과 같은 2개 컬럼 추가문이다. 별도 승인 후 운영 DB 선택·버전/컬럼·백업·행/버전/이벤트 해시 및 잠금 가능 상태를 확인하고 DDL 적용, JSON CHECK/기본값/기존 행 해시 검증 후 코드 배포한다. 운영 ADM·QR 인증 화면 및 5개 언어 전환·직원 이름/누적 할인 확인이 필요하다. 코드 복구 시 새 nullable 표시 컬럼을 유지할 수 있으며 기존 할인 규칙/이벤트 또는 번역 데이터의 삭제·역마이그레이션은 별도 검토한다. 운영 DB 및 배포는 미수행이다.

최종 통합: HOS 실제 QR 승인 후 QR 주문내역에 다국어 메타데이터가 반환되고, POS 3개+QR 승인 3개 누적 6,000원·할인 2,000원·결제 4,000원 및 HOS 할인 2,000원을 확인했다. 별도 기존 관리자 API 회귀에서 등록/수정/기간/상태/중복/버전/4종 할인과 과거 이벤트 보존 통과. 정상 인증 ADM 브라우저 재시도는 `/tdkadm/menus/promotions`의 격리 Next.js 컴파일 중 프록시 socket hang up과 HTTP 500, 목록 DOM 대기 시간 초과로 미완료다. 그 환경에서 인증/라우팅을 우회하거나 제품 코드의 개발 설정을 변경하지 않았다. 모든 합성 TEST 계정·메뉴·테이블·행사·이벤트 정리 후 읽기 전용 최종 조회에서 기존 행사/버전/이벤트 1/2/6건 및 최초 SHA-256 3개 모두 동일 확인. 신규 단위와 기존 할인/번역/QR/직원 표시 단위 총 34건, TypeScript, 변경 파일 ESLint, git diff --check 통과. 실제 장비 및 운영 배포 후 화면은 미검증이다.

변경 파일: `src/app/admin/menus/promotions/{PromotionsClient.tsx,PromotionNameFields.tsx,promotions.module.css}`, `src/db/schema.ts`, `src/lib/{promotion-admin,promotion-name-localization,qr-promotion-names,qr-promotion-preview-model,qr-confirmed-promotion-display}.ts`, `src/app/api/qr/{promotion-preview,table-orders}/route.ts`(조회/미리보기 표시 메타데이터), `src/app/qr/QrMenuClient.tsx`, `src/app/qrorder/QrOrderHistory.tsx`, TEST/운영 제안 SQL, 관련 단위·브라우저·마이그레이션·API 통합 테스트 및 `PLANS.md`. 기존 작업의 변경은 보존했다. 최신 검증 복사본 `.codex-backups/promotion-layout-test-names20261219`, 합성 ADM 캡처 `.codex-backups/promotion-names-layout-{1440,390}.png`. 운영 DB 변경, 서버 재시작·배포 및 OpenAI 번역 호출은 하지 않았다. Git 커밋·푸시는 하지 않았다.

### PROMOTION-NAME-LOCALIZATION-PROD — 운영 DB 마이그레이션

1. PASS — 사용자 승인으로 운영 DB에 동일 TEST 검증 SQL의 두 컬럼만 적용할 수 있다. 읽기 전용 조회에서 `TDK_POS`, MariaDB 10.11.18, InnoDB 3개 대상, 기존 행사 1건·버전 2건·이벤트 18건, 신규 컬럼 미적용을 확인했다. 운영 제안 SQL SHA-256 `54cdbf2c80501ae865bef73603b663deabd47500b2e244ccd1f38e90487abba1` 및 TEST DDL 동일성 확인.
2. PASS — `scripts/promotion-name-prod-apply.mjs --apply`에서 일관된 읽기 전용 스냅샷으로 영향 대상 3개 테이블의 CREATE 정의와 전체 행을 `.codex-backups/promotion-name-production/before-2026-12-19T10-33-33-205Z.json`에 저장했다. 백업 25,680바이트, SHA-256 `4429978754fcd861876fd1e1ac00640d72690b12aaa10aae449ae365bfd09f59`, 파일 재읽기 및 테이블별 행/해시 검증 통과. 백업 이후 기존 데이터 재조회 일치 확인 후 승인된 단일 ALTER를 실행했다. INSTANT/LOCK=NONE 및 metadata lock wait 5초 제한. 대상 테이블 논리 백업이며 별도 전체 운영 DB 복원 시험은 미수행이다.
3. PASS — `name_translations_json` LONGTEXT NULL, `name_translations_revision` unsigned INT NOT NULL DEFAULT 0, JSON_VALID CHECK 적용 확인. 기존 행사 1건에 NULL/0 초기값 확인. 기존 컬럼·인덱스·외래키 및 CHECK 보존, 기존 행사/버전/이벤트 1/2/18건과 SHA-256 `299e5598908d0b1e20322d05f4dd3dfe6ac78a69f4d92ffe418e283343ed0190`, `1a891f776d9575840fb88316eaf5e08b0ccbffef0c9ddeea5f4222f0dde3e460`, `58ada1bcf2809519c1c81479174c4c113f44ef1a0c09df7721519c9faee00379` 적용 전후 일치. 별도 읽기 전용 재조회로 적용 완료 및 동일 해시를 확인했다. 운영 스키마 반영 완료, 코드 배포·서버 재시작 및 인증 운영 ADM/QR 표시 검증은 미수행이다.

### QR-HISTORY-NOTICE-ACCORDION — 주문내역 상단 안내문 접기·펼치기

1. PASS — QR-NOTICE 통합 렌더러, ADM 등록/표시 및 고객 데이터, 주문내역 활성화/스크롤 경로 확인과 수정 전 브라우저 캡처.
2. PASS — 주문내역 상단 전용 아코디언, 공통 본문/웹툰 장면 재사용, 진입/재활성화 초기화 및 자동 갱신 상태 유지.
3. PASS — TEST 고객 API 및 실제 컴포넌트 Chrome 검증, 모바일 360/390/430px와 기존 주문하기/타이틀/AI 회귀, 캡처 및 결과 기록. 운영 반영 없음.
4. BLOCKED — 인증된 실제 QR 페이지 브라우저 검증은 격리 개발 서버 페이지 탐색 시간 초과 및 대체 webpack 컴파일 오류로 미완료.

원인: `QrHomeContent`가 상단 `notice`의 고객 API title을 사용하지 않고 `QrNoticeBlocks`를 바로 호출해 모든 본문/이미지가 최초부터 렌더링되었다. 기존 API는 활성화된 링크만 조회하고 등록 순서 및 5개 언어/한국어 대체 title과 blocks를 전달한다. 기존 주문하기도 동일 공통 컴포넌트를 사용하고 하단은 웹툰 카드 및 본문을 그대로 표시한다. 레거시 `text`에는 별도 title 필드가 없어서 첫 번째 비어 있지 않은 번역 행을 제목으로 사용하며 100자 초과는 생략 표시하고 확장 시 원문 전체를 표시한다.

구현: `QrOrderHistory` 상단 호출에만 제어형 아코디언을 전달한다. 콘텐츠 ID Set으로 독립 상태 관리, 전체 너비 최소 44px 버튼/문서·책 아이콘/위아래 화살표/얇은 구분선/긴 제목 줄바꿈, 접힌 본문은 hidden 및 미마운트 처리한다. `QrNoticeBlocks`의 글자 크기/정렬/강조/이미지 렌더링과 기존 `WebtoonReader`의 장면 JSX를 `WebtoonScenes`로 추출해 그대로 재사용했다. 웹툰을 펼치면 기존 인증 상세 API를 조회해 인라인 표시하며 기존 전체화면 읽기 경로도 제공한다. 실패 시 재시도, 접기/언어 변경 시 요청 취소. ADM 설정, DB/API 및 주문/승인/결제/할인 계산 변경 없음.

초기화: 기존 history activate 경로인 최초 진입/pathname 복귀, 주문 완료 후 재진입, 웹툰 홈, visibility hidden→visible, BFCache pageshow에 연결했다. visible 상태에서 다른 앱으로 이동하는 브라우저는 실제 blur→focus에 별도 접힘 초기화를 적용하며 타이틀 스크롤 보정에는 관여하지 않는다. 단순 focus 갱신, 5초 주문 polling, 45초 안내문 갱신, 스크롤, 언어 전환에서는 ID 상태를 유지하고 OFF/삭제되어 조회되지 않는 항목만 제거한다. 연속 활성화가 타이틀 rAF 진행 중에도 초기화되도록 독립 처리했다.

합성 API를 사용하는 실제 QR 컴포넌트 Chrome: 360/390/430px, 실제 터치 이벤트, 최초 접힘·화살표, 본문 미마운트/높이 0, 여러 항목 독립 토글, 혼합/텍스트/이미지/레거시/웹툰 장면·오버레이와 전체보기 홈 복귀, 긴 제목 줄바꿈·가로 넘침 없음, 글자 크기/굵기/정렬, 5개 언어 변경, OFF/ON, 새로고침·주문하기 이동/복귀·가시성 복귀·blur/focus·BFCache, 자동 갱신 펼침 유지 통과. 기존 QR 주문하기 타이틀 중앙/흰 배경·스티키/터치 및 AI 분기, 카트/주문내역 다국어 행사 이름 및 한국어 대체 회귀 통과. 단위 테스트 50건, TypeScript 및 변경 파일 ESLint, git diff --check 통과. 화면 캡처(390px, 합성 이미지/주문 데이터) `.codex-backups/qr-history-notice-{before,collapsed,expanded}.png`.

인증 브라우저: 기본 격리 TEST에서 실제 관리자 인증, 안내문 등록·번역·재조회·충돌·순서 및 3개 영역 5개 언어 고객 HTTP, OFF/연결 해제/삭제와 기존 데이터 해시 보존 확인. 실제 인증 QR 페이지 `/qrorder`, `/qrorder/order`는 DevTools Page.navigate timeout으로 미완료. 격리 복사본 webpack 개발 모드 재시도는 instrumentation의 `iconv-lite` → `string_decoder` 모듈 해석 오류로 DB 준비 이전에 중단되어 해당 임시 서버만 종료했다. 제품 서버/인증/환경설정에 변경하지 않았다. 신규 TEST fixture는 모두 정리되었다. API-only 실제 TEST 통합 재실행 종료 코드 0. 기존 TEST 콘텐츠가 있는 영역의 혼합 항목 재정렬 테스트는 기존 데이터 순서를 보호하기 위해 SKIP했으며 기존 순서 제공 및 합성 화면 표시 순서는 검증했다. 임시 데이터 정리와 기존 안내문·연결 행 해시 일치를 확인했다. 실물 스마트폰에서의 앱 전환, 실제 주문 전송/결제 전체 회차 테스트와 운영 배포 후 확인은 미검증이다.

변경 파일: `src/app/qrorder/{QrHomeContent,QrOrderHistory}.tsx`, `src/app/webtoon/WebtoonReader.tsx`, `src/lib/qr-copy.ts`, `tests/{qr-order-scroll-component-browser.mjs,qr-notice-final2-http.integration.mjs,qr-notice-fix-isolated.cjs}`, `PLANS.md`. 기존 수정 내용 보존, 운영 DB 변경/배포/서버 재시작 없음.

### QR-HISTORY-NOTICE-FINAL — 주문내역 상단 안내문 최종 검증

1. PASS — 이전 구현/검증 기록 및 격리 서버 장애 조사. 기존 정상 `127.0.0.1:3000/api/db-test` HTTP 200 및 `TDK_POS_TEST` 확인. ADB/Android SDK 및 실물 스마트폰 조작 경로 미확인.
2. PASS — 인증 TEST 실제 페이지에서 상단 안내문/레거시/다국어/ON·OFF/재활성화 및 Chrome 모바일 360/390/430px 검증.
3. PASS — 기존 QR 타이틀·스크롤, 웹툰 목록/상세/ADM 미리보기, 주문하기·실제 TV 인증 전송 회귀 및 정적·단위 테스트. 타이틀 고정 부모 문제만 수정.
4. PASS — 기존 데이터 보존/임시 데이터 정리 확인, 캡처 및 운영 반영 가능 여부와 미검증 사항 기록. 운영 반영 없음.
5. BLOCKED — 실물 스마트폰 및 실제 OS 앱 전환 검증은 물리 기기 연결/제어 경로를 확인하지 못하여 미수행.

기존 서비스 확인: `localhost:3000/api/db-test`가 200 및 `TDK_POS_TEST`를 반환했고 정상적인 임시 관리자 trust/PIN 로그인 및 QR 스캔 세션으로 실제 `/qrorder`, `/qrorder/order` 화면의 안내문 열기·이미지·새로고침 회귀가 통과했다. 다른 후보 포트는 연결되지 않았다. 이전 격리 서버는 인증 API 정상, `/qrorder` 컴파일 단계에서 Page.navigate timeout이 발생했고 webpack 대체 환경은 `iconv-lite` → `string_decoder` 모듈 해석 오류가 확인되었다. 이전 기본 격리 환경 컴파일 지연의 내부 원인은 로그만으로 확정할 수 없다. 현재 정상 서비스에 인증 정책 변경 없이 접속 가능하여 격리 환경을 수정할 필요가 없었다.

실제 RED 확인: 390px에서 최초 매장 이미지 중심 146.25px·타이틀 중심 146.50px·배경 146.50px, 430px 재배치 오차 0.37px였으나 주문내역 스크롤 800px에서 타이틀 top -132.5px로 고정이 풀렸다. `QrStoreTitle`은 sticky top-0이 적용되어 있지만 `QrOrderHistory` 내부 폭/드래그 래퍼가 하단 안내문·웹툰 이전에 닫혀 sticky의 containing block을 끝내는 구조였다. 상단 안내문 접힘으로 주문 목록 부모 높이가 짧아지면서 노출된 기존 구조 문제다. `QrOrderHistory.tsx` 래퍼를 하단 콘텐츠까지 연장하고 하단 영역에 기존 패널 드래그가 적용되지 않도록 제외했다. 폭·타이틀 디자인·스냅·기존 렌더러·API·DB 및 주문 처리 유지. 합성 Chrome 및 실제 TEST에서 재검증 중.

기존 테스트 보완: 실제 스캔은 빈 방문일 때 주문하기를 우선 표시하므로 정상 QR 세션과 리다이렉트의 고객 경로를 사용하여 TEST 브라우저 최초 화면 및 홈 이동을 확인한다. 자동화의 scrollIntoView smooth 상태에서 움직이는 제목 좌표를 터치했던 오류와 웹툰 caption 줄 분리 텍스트를 연속 문자열로 검사했던 오류, DevTools DOM 객체 반환 오류, ADM 미리보기 hydration 대기 문제를 테스트 코드에서 수정했다. 첫 실제 확장 검증 단계 중 5개 언어 및 레거시 대체, 실제 관리자 API OFF/ON, 5초/45초 polling과 일반 스크롤, 브라우저 새로고침·실제 탭 전환, 실제 TV 인증을 통한 주문 전송/주문내역 복귀·접힘이 통과했다. 테스트 주문과 세션·테이블·안내문·웹툰을 정리했고 기존 안내문/연결 및 웹툰/자산 해시 비교는 최신 재실행에서 확인한다.

최신 실제 인증 Chrome 전체 실행 종료 코드 0: 실제 TEST 스캔은 `/qrorder/order`를 응답하나 서비스가 안내한 리다이렉트 origin이 접속 origin과 달랐다. 따라서 HTTP 302에서 실제 발급된 QR 쿠키와 기존 목적 경로를 사용하고 브라우저는 TEST origin 안에서만 이동했다(인증 변경 없음). 360/390/430px 모두 등록된 제목 우선·등록 순서 배열 일치, 44px 이상 제목 실제 터치, 100자 레거시 다중 줄/화살표 중앙 정렬, 빈 줄 제외/zh-TW 미번역 한국어 대체, 본문 미마운트/높이 0, 독립 확장·접힘, 본문 이미지 로드·가로 넘침 없음 및 아래 콘텐츠 이동/타이틀 위치 유지, 하단 웹툰까지 타이틀 sticky 통과. 실제 관리자 API에서 공백 제목·공백 레거시 원문 400, ON/OFF와 다시 ON 시 접힘 확인. 5개 언어 실시간 표시, 5초 주문/45초 안내문 실제 polling 후 펼침 및 scroll 유지, 실제 탭 hidden→visible·새로고침·주문하기/웹툰 홈 이동·앱 복귀 이벤트 시 초기화 통과. 실제 웹툰 목록/썸네일/인라인 및 전체화면 장면, 한국어·영어 자막과 말풍선, 세로 scroll 및 홈, 실제 ADM 동일 Reader 3개 이미지와 자막 미리보기 통과. 기존 주문하기 일반 상단 렌더러, 메뉴 분류 sticky, 장바구니와 AI 미준비 미표시, 기존 TV 인증 흐름으로 합성 TEST 대기 주문 1건 생성·주문내역 복귀 후 접힘 및 주문명 표시 통과. 합성 직원·세션·주문·테이블·QR 코드·웹툰 이미지·안내문을 정리했으며 기존 안내문, 연결, 웹툰 및 자산 전체 행 해시 일치 확인. 기존 콘텐츠 혼합 순서 변경은 기존 TEST 원본 보호를 위해 건너뛰었으며 실제 고객 DOM 등록 순서 비교를 통과했다. 실제 인증 캡처 `.codex-backups/qr-history-final-authenticated-{collapsed,expanded}.png`, `.codex-backups/qr-history-final-adm-webtoon-preview.png`.

고정 기준 부모 수정 후 합성 Chrome 신규 하단 이미지 도달 시 sticky top 0 및 360/390/430px 전체 아코디언 회귀 통과. 실제 TEST의 별도 기존 회귀에서 390px 스크롤 800px의 타이틀 top이 -132.5px → 0px로 복구되었으며 최초/이동/430px 재배치 실측 최대 중심 오차 0.37px, 주문하기 최대 하단·탄성 제한, 타이틀 사라진 뒤 카테고리 top 0/메뉴 스크롤, 분류 선택까지 확인했다. 분류 선택의 smooth scroll 완료 이전 언어 전환 스크롤 값을 측정하는 기존 자동화 경합을 발견하여 분류 스크롤 완료 및 카트 전환 후 측정하도록 보완한 최종 실행 중. 제품 주문하기 코드는 변경하지 않았다.

별도 실제 QR 타이틀 중심·스크롤 회귀 최종 실행 종료 코드 0. 안내문 fixture 제거 후 실제 TEST 390px에서 scroll max 293px 및 history title top 0, 430px 복귀 중심 161.25/161.6172/161.6094px, 주문 화면에서 1000→1180px 스크롤 중 카테고리 top 0 유지, 메뉴 top -540.5→-720.5px, 제목 최대 하단 및 터치 경계, 분류 선택/장바구니 열기·닫기/언어 전환·자동 갱신 scroll 유지, 홈 반복 복귀·브라우저 뒤로·웹툰 홈 및 실제 탭 복귀까지 통과. 캡처 3개 파일 존재 및 육안 확인. 제품 변경은 `src/app/qrorder/QrOrderHistory.tsx` 한 파일(하단 sticky 범위 및 하단 드래그 제외). 관련 테스트 변경 `tests/qr-history-notice-final-browser.mjs`(신규 검증), `tests/qr-notice-final2-http.integration.mjs`, `tests/qr-center-scroll-browser.integration.mjs`, `tests/qr-order-scroll-component-browser.mjs`. 기존 구현의 다른 3개 제품 파일 유지.

최종 정적/단위: 50/50 PASS, TypeScript noEmit PASS, ESLint PASS, 합성 Chrome 아코디언 및 기존 타이틀·스크롤·AI·행사 표시 전체 PASS. 별도 TEST DB 읽기 전용 최종 확인에서 이번 및 관련 검증 prefix의 임시 직원 0·테이블 0·웹툰 0·TV 인증 idle 확인. 정상 테스트 서비스는 재시작하지 않았다. 임시 주문 및 직접 생성한 관계 데이터는 정리했다. 브라우저의 일반 익명 방문/관심도 통계는 기존 TEST 수집 및 보존 정책에 따르며 소유를 확정할 수 없는 통계 행은 삭제하지 않았다.

판정: 실제 TEST 인증 페이지와 모바일 Chrome, 기존 타이틀/웹툰/주문하기 및 정상 TV 인증 주문 전송 회귀까지 모두 통과해 코드 기준 운영 반영 준비 가능. 실물 기기/OS 복귀 미검증 및 기존 TEST 콘텐츠 순서 자체 변경 시험 SKIP을 명시한다(등록 순서 실제 DOM/API 검증 PASS). 운영 DB 변경/배포/서버 재시작 없음. 사용자 별도 승인 시 운영 반영 진행.

### QR-BOTTOM-NAV-CART-WEBTOON — QR 하단 메뉴 통일 및 장바구니 웹툰

1. PASS — 기존 메뉴/표시 조건/장바구니 및 웹툰 복귀 구조 확인. 사용자 확인으로 주문내역 첫 칸 선풍기 유지, 주문하기 장바구니 접힘 시 하단 메뉴 숨김 유지.
2. PASS — 기존 공통 메뉴 4열 통일 및 장바구니 웹툰 연결/복귀 상태 보존. 기존 디자인·다국어·주문 인증 및 할인 로직 유지.
3. PASS — 실제 인증 TEST 모바일 360/390/430px 좌표·높이/5언어, 안전 영역, 웹툰 왕복 및 장바구니 데이터/주문전송/기존 QR 회귀 검증.
4. PASS — 실제 390px 캡처 3개 및 검증·미검증 기록. 운영 DB/배포 없음.

구조: 주문내역은 `QrBottomNavigation` 4열 고정 바(선풍기·웹툰·언어·주문하기), 주문하기/장바구니는 동일 공통 바의 3열 mode=order가 장바구니 패널 안에 있었다. 기존 정책상 접히면 nav 전체 화면 밖/inert, 주문내역 첫 칸은 실제 선풍기 제어이며 사용자의 명시 확인으로 둘 다 유지했다. `QrBottomNavigation.tsx` 공통 grid-cols-4, 장바구니 웹툰을 2열에 배치, 홈/책/언어 SVG 및 `qrText(locale,"webtoons")` 재사용. 기존 inline 책 아이콘·브랜드와 공유 아이콘의 경로 한 곳(마지막 1.5 부호)이 달라 이를 기존 주문내역 아이콘과 정확히 일치시켰다. 기존 72px 터치행+1px 구분선+safe-area, 24px SVG, 11px 글자, 색상/비활성 정책을 유지.

복귀: `QrMenuClient`의 기존 `cartSheetOpen` 상태를 `QrWebtoonSection`에 전달한다. 펼친 장바구니에서 웹툰 목록을 열면 기존 cart history state를 복제한 중첩 entry만 생성해 Portal 목록/리더를 연다. 목록/리더 홈 또는 주문하기 복귀, 브라우저 뒤로/앞으로, Escape는 원래 장바구니 화면을 유지한다. 기존 주문내역 웹툰 홈 초기화 및 주문하기 상단 웹툰 링크의 기존 목적지는 유지. 장바구니 React 상태, 테이블별 localStorage, 방문 인원 override, 옵션·할인 preview·선택 언어와 인증을 동일 마운트에서 유지하며 별도 데이터 저장/주문 요청 없음. DB, API, 할인/승인/결제 로직 변경 없음.

실제 TEST 기본 서비스 200/TDK_POS_TEST 확인. 실제 360/390/430px의 5언어 좌표 및 폰트, 24px 비영(非零) safe-area 비교 PASS: 각 너비에 두 메뉴의 중심 45/135/225/315, 48.75/146.25/243.75/341.25, 53.75/161.25/268.75/376.25px, 높이 73px(안전 영역 모의 24px 추가 시 97px), 아이콘 24px, 글자 11px. 접힌 주문하기는 offscreen/inert 유지. 기존 활성 TEST 2+1 메뉴 3개와 기본 옵션 김치찌개 1개로 장바구니 구성, 실제 목록/본문/홈 및 웹툰 언어 전환·뒤로/앞으로 및 주문하기 버튼 복귀 후 저장 품목/수량/옵션·할인·총액·언어·세션 및 무자동 주문 확인. 최초 테스트는 fixture 방문 인원 source NULL(입력 불가)여서 해당 임시 행만 UNSET으로 지정, 복귀 직후 인증 링크 준비 대기 및 수량 JSON 필드 순서 비교를 테스트에서 보완. 제품 기능은 변경하지 않았다. 기존 실제 TEST 타이틀 고정/스냅·카테고리/장바구니 열고 닫기·언어·스크롤/홈 반복 복귀/웹툰/탭 복귀 회귀 종료 코드 0. 기존 합성 Chrome 안내문 아코디언/웹툰 및 5언어 회귀 PASS. 실제 주문 전송 및 추가 삭제/비우기·드래그 최종 테스트 실행 중.

최종 실제 TEST 인증 Chrome `node tests/qr-notice-final2-http.integration.mjs --bottom-nav-browser` 종료 0. 3개 폭·5개 언어 모두 메뉴의 열 중심, 높이/아이콘/글자/간격, 가로 넘침 없음, 빈 장바구니 전송 비활성 및 홈 복귀, 24px 모의 safe-area 일치 통과. 할인 2+1 도시락김 3개와 기본 옵션 흑돼지김치찌개 1개로 정상 13,000원·할인 1,000원·결제 12,000원, 결제금액과 nav 무중첩을 360/390/430px에서 확인. 실제 웹툰 터치/목록·썸네일·상세 3개 이미지 및 홈 복귀/목록에서 언어 전환 후 복귀/뒤로·앞으로/웹툰 주문하기 버튼을 거쳐 메뉴, 수량, 기존 옵션, 선택한 성인·어린이 수, 할인/총액, 한국어·영어 전환, QR 세션/테이블 유지 및 무자동 제출 확인. 추가 수량 +/-와 복원, 개별 삭제·전체 비우기 및 확인, 장바구니 터치 드래그 닫기와 재열기 통과. 정상 TV 인증을 통해 명시적으로 1건 전송했고 대기 주문 수량·선택 옵션 ID·방문 인원·정상금액 대조 완료. 승인 처리와 결제 실제 E2E는 이번 범위에서 수행하지 않았다(해당 코드 변경 없음).

실제 캡처 390×844 `.codex-backups/qr-bottom-nav-{history,order,cart}-390.png` (캡처 시 TEST 개발 표시기만 숨김). 주문하기는 명시적으로 합의된 접힘/메뉴 숨김 화면. 신규 검사 360/390/430px 모두 4열 확인, 주문내역/장바구니 좌표 45/135/225/315, 48.75/146.25/243.75/341.25, 53.75/161.25/268.75/376.25px. 73px nav·24px 아이콘·11px 글자 및 97px 모의 안전 영역 nav. TEST 인증 fixture 직원/테이블/웹툰/안내문/주문 및 브라우저 방문 쿠키에 정확히 연결된 익명 visitor 정리. 최초·종료 기존 안내문·연결·웹툰·자산 해시 일치, 별도 TEST 읽기 전용 조회 fixture 직원 0/테이블 0/웹툰 0/TV idle. 정상 서비스 재시작 없음.

최종 74건 QR 메뉴·장바구니·언어·안내문·웹툰·타이틀·할인 단위 테스트 및 22건 주문 승인·인증·운영 정책·방문 인원 단위 테스트 PASS(총 96). 기본 TS alias loader에서 상대 경로 확장자 미해석 오류 2개는 기존 `qr-promotion-test-loader.mjs`로 재실행 통과. TypeScript/ESLint/diff --check PASS. 기존 실제 TEST center-scroll 통합 종료 0, 합성 API 실제 컴포넌트 아코디언/스크롤/AI 및 5개 언어 행사 이름/한국어 대체 PASS. 제품 파일 `src/app/qrorder/QrBottomNavigation.tsx`, `src/app/qrorder/QrWebtoonSection.tsx`, `src/app/qr/QrMenuClient.tsx`. 테스트 `src/app/qrorder/qr-bottom-navigation.test.mjs`, `tests/qr-center-scroll-browser.integration.mjs`, `tests/qr-notice-final2-http.integration.mjs`, `tests/qr-bottom-navigation-browser.mjs` 및 PLANS. 실물 스마트폰/기기 safe-area는 Chrome 에뮬레이션 검증과 구분하여 미수행. 운영 DB/배포/커밋·푸시 없음.

### ADM-TRANSLATION-IMPORT-TEMPLATE — 외국어 일괄 불러오기 기본 입력 양식

1. PASS — 메뉴명/간단/상세/원산지 및 분류 공통 편집기, 파싱·덮어쓰기·저장 흐름 확인.
2. PASS — 4개 기본 문구 textarea 값, 재진입 초기화 및 기본 문구 미변경 차단. 기존 파서/다른 사용처 및 저장 방식 유지.
3. PASS — 단위 및 실제 TEST 인증 ADM 브라우저 5개 팝업·유효성·Ctrl+A/다중 줄 브라우저 입력·덮어쓰기/저장/재조회 회귀 검증, 실제 캡처 2장.
4. PASS — 변경 파일·검증/미검증·데이터 보존 결과 기록. 운영 반영 없음.

기존 구조: `MenuDescriptionManagementClient` 네 탭과 `MenuCategoryManagementClient` 분류명 외국어 편집기가 `MenuTranslationEditor.tsx`의 공통 import dialog 및 초안/덮어쓰기/전체 번역 저장 흐름을 사용한다. `menu-translation-text.ts`는 CRLF/LF·빈 줄·길이·메뉴명 단일 행 검사 및 설명/분류명 단일 개행 보존을 제공하고 행사명 importer도 같은 parser를 사용한다.

변경: 공통 `MENU_TRANSLATION_IMPORT_TEMPLATE`를 `영어\n\n일어\n\n중국어간체\n\n중국어번체` 실제 textarea 값으로 매 열기 시 초기화. 열기 후 textarea에 키보드 포커스, 기존 초안과 저장값은 그대로 유지. 공통 parser의 `rejectDefaultLabels` 옵션을 메뉴·분류 편집기에서만 사용해 정확히 네 블록 분리 후 앞뒤 공백 제거된 블록이 기본 언어 문구와 동일하면 `default-template` 반환. `기본 입력 양식을 실제 번역문으로 변경해 주세요.` 오류를 표시하고 overwrite/초안 변경 이전에 종료. 다른 호출처(행사명) 기본 파싱 정책 및 DB/API/팝업 CSS/기존 저장은 유지. 정상 설명문 내부의 단일 개행과 분류명 개행은 유지된다.

실제 TEST 검증: 기존 `localhost:3000/api/db-test` 200 및 TDK_POS_TEST 확인. 일반 ADM trust/PIN 인증 후 비활성 임시 메뉴·분류와 4개 한국어 원문 및 5개 대상 각각 기존 4언어 번역을 생성. `node tests/menu-translation-template-browser.integration.mjs` 최종 실행 종료 0. 메뉴명 제목/간단/상세/원산지/분류명 외국어 불러오기 모두 실제 value·초기 focus 확인, Ctrl+A 키 이벤트로 전체 선택·Backspace 삭제·Chrome CDP Input.insertText 다중 줄 입력, 기본/일부 기본 언어 문구 오류(지정 문구), 빈/3개/5개/누락 블록 오류, 메뉴명 여러 줄 제한, 정상 4개 복사 입력 순서, 기존값 덮어쓰기 확인·취소, 취소 후 재진입 양식, 초안에만 적용 및 DB 기존 값 유지, 기존 전체 저장으로 네 언어 저장, 5개 필드 새로고침 후 재조회, 간단·상세·원산지·분류명 개행 보존 확인. 임시 직원·인증 세션·신뢰 토큰·메뉴·분류 및 번역 정리, 기존 메뉴/분류/QR 원문/외국인용 원문/기존·신규 번역 테이블 전체 행 해시 일치. 단위 테스트 36건(행사 importer 포함), TypeScript noEmit, ESLint, git diff --check PASS.

변경 파일 `src/app/admin/menus/MenuTranslationEditor.tsx`, `src/lib/menu-translation-text.ts`, `src/lib/menu-translation-text.test.mjs`, `tests/menu-translation-template-browser.integration.mjs`, `PLANS.md`. 실제 인증 TEST 1280×900 캡처 `.codex-backups/menu-translation-template-menu.png`, `.codex-backups/menu-translation-template-category.png` (캡처 시 Next 개발 표시기만 숨김). 실제 OS 클립보드 및 실물 모바일 장치 입력은 미수행, 브라우저 키 입력/네이티브 텍스트 삽입으로 검증. 운영 DB 및 운영 배포/기존 서버 재시작·커밋/푸시 없음.

### ADM-TRANSLATION-IMPORT-PLACEHOLDER — 외국어 불러오기 안내 표시 수정

1. PASS — 메뉴·분류 공통 편집기, 행사명 팝업과 기존 동일 형식 검색 완료. QR 홍보 문구는 외국어 불러오기 미구현, 웹툰 자막은 다른 입력 형식.
2. PASS — 공통 문구를 native textarea placeholder로 사용하고 빈 입력 초기화 및 기존 문구 차단 검증 유지.
3. PASS — 단위 36건·TypeScript·ESLint 검사 및 실제 인증 TEST 브라우저에서 모든 6개 팝업 입력/삭제/취소/덮어쓰기 검증, 메뉴·분류 저장·재조회 및 행사명 초안 검증, 캡처 6장.
4. PASS — 결과, 미검증 및 복구 체크포인트 기록. 운영 변경 없음.

구현: `MenuTranslationEditor.tsx`의 열기 동작은 빈 문자열로 초기화하고 기존 `MENU_TRANSLATION_IMPORT_TEMPLATE`(영어, 일어, 중국어간체, 중국어번체 사이 빈 줄 하나)를 textarea placeholder로 지정. `PromotionNameFields.tsx`에서도 동일 상수와 기존 브라우저 포커스 동작을 사용한다. 공통 `MENU_TRANSLATION_IMPORT_TEMPLATE_ERROR` 및 `parseMenuTranslationImport`의 `rejectDefaultLabels` 옵션을 행사명에도 연결해 실제 입력된 순수 기본 문구나 일부 기본 문구를 차단한다. 기존 CSS와 4개 블록 분리, 길이/개행 검사, 덮어쓰기 확인, 적용·취소·저장 구조와 DB/API 유지. `QrTitleLabelEditor`는 기존 한국어 홍보 문구 설정만 구현되어 외국어 일괄 불러오기 대상 없음. 웹툰 자막 불러오기는 장면별 4줄 방식으로 별개.

검증: 정상 `localhost:3000/api/db-test` 200, TDK_POS_TEST 확인. 일반 ADM trust/PIN 인증 후 `node tests/menu-translation-template-browser.integration.mjs` 종료 0. 6개 팝업 각각 빈 value, 정확한 placeholder(빈 줄 포함), `:placeholder-shown`, 회색 계열 색상, 초기 포커스와 브라우저 클릭 후 안내 유지, CDP `Input.insertText` 직접 여러 줄 입력 및 즉시 안내 숨김, Ctrl+A/Backspace 삭제 후 재표시, 빈/3/5·누락 블록 및 전체/일부 기본 문구 차단, 정상 4개 번역 적용, 덮어쓰기 확인·취소, 재실행 초기화 검증. 메뉴명·간단·상세·원산지·분류명은 기존 4개 번역 보존 후 명시적 전체 저장·재조회 및 필요한 한 줄/여러 줄 조건 확인. 행사명은 초안에서 정상 적용·덮어쓰기 및 저장 전 DB 무변경 확인. 임시 메뉴·분류·번역·직원/세션/신뢰 토큰 제거, 기존 메뉴/분류/원문/번역/행사/행사 버전 테이블 전체 행 해시 일치. 관련 단위 테스트 36/36, TypeScript noEmit, ESLint, diff --check PASS.

변경 파일: `src/app/admin/menus/MenuTranslationEditor.tsx`, `src/app/admin/menus/promotions/PromotionNameFields.tsx`, `src/lib/menu-translation-text.ts`, `src/lib/promotion-name-localization.ts`, `src/lib/menu-translation-text.test.mjs`, `src/lib/promotion-name-localization.test.mjs`, `tests/menu-translation-template-browser.integration.mjs`, `PLANS.md`. 실제 TEST 1280×900 캡처 `.codex-backups/menu-translation-placeholder-{menu,category,promotion}-{empty,filled}.png` 6장 육안 확인. 실제 OS 클립보드/실물 스마트폰 입력 및 행사 최종 DB 등록·수정은 이번 브라우저 검증에서 미수행(행사 초안 적용/덮어쓰기/DB 무변경 및 parser 검증 완료). 복구 체크포인트 `.codex-backups/adm-translation-placeholder-checkpoint.patch`. 운영 DB/배포/서버 재시작/커밋·푸시 없음.

### ADM-MENU-TRANSLATION-IMPORT-SAVE — 메뉴 외국어 불러오기 즉시 저장

1. PASS — 기존 공통 편집기, 개별 언어 저장/원문 hash 검증, QR 카탈로그 및 네 항목 확인. QR 홍보 문구 외국어 미구현.
2. PASS — 메뉴 전용 4언어 원자적 저장 API/기존 검증 재사용, 메뉴명 제목·저장/재조회·오류·상태 갱신. 분류 등 기존 처리 유지.
3. PASS — 단위 49건·정적 검사, 실제 인증 TEST ADM 및 QR 브라우저/DB/카탈로그, 원자성·동시 수정·재시도·기존 기능 검증.
4. PASS — 실제 캡처·결과·미검증·복구 체크포인트 기록. 운영 반영 없음.

기존 구조: `MenuDescriptionManagementClient`가 메뉴별 방문한 네 탭의 `MenuTranslationEditor`를 유지하고, 편집기는 일괄 불러오기를 초안에만 적용한 후 기존 전체 번역 저장에서 언어마다 `POST /api/admin/localization`의 `translation` action을 호출했다. `saveLocalizedField`는 각 언어별 DB 트랜잭션과 원문 hash·기존 번역값 비교를 사용한다. `menu_localization_entries`는 원문 snapshot hash로 CURRENT/STALE/LEGACY_UNVERIFIED/UNTRANSLATED를 판단하며 외국인용 원문에는 `menu_localization_sources.revision`이 있다. 메뉴 번역 엔트리에 별도 숫자 revision은 없다. QR 카탈로그는 원문 hash가 일치하는 번역만 제공한다. QR 상단 홍보 문구에는 외국어 불러오기가 현재 미구현이다.

변경: 메뉴명/간단설명/상세설명/원산지 팝업 및 덮어쓰기 확인 헤더에 선택 메뉴의 실제 한국어 이름과 `외국어 불러오기`를 표시하고 본문에 대상 항목 표시. 긴 제목은 전용 CSS에서 줄바꿈 및 높이 자동 조절. 메뉴 일괄 불러오기에서 기존 확인 절차 후 `menu-translation-import` action 한 번으로 네 언어를 현재 메뉴/항목에 저장한다. 기존 인증·same-origin 처리와 저장 유효성 검사, 원문 잠금, expectedText/hash 보호, upsert 로직 재사용. 단일 DB 트랜잭션 내에서 네 언어 고정 순서 검증/저장하고 충돌 시 전체 롤백. 메뉴 네 언어 조회도 동일 source lock/트랜잭션에서 읽어 일관된 결과를 반환한다. POST 전/후 기존 GET으로 서버 상태 확인, 네 언어 모두 CURRENT 및 hash·값 일치 후에만 초안/표시 갱신 및 팝업 닫기. 동일 최신 번역은 POST 생략, 응답 유실 및 재시도 시 동일 완료 결과 재인식, 원문 변경/legacy는 hash 재확인 저장. 저장 잠금으로 중복 클릭·취소/Escape 차단, 실패 시 팝업·입력값과 오류 표시 유지. 다른 탭에 리마운트/갱신 요청 없음. 개별 입력 저장과 분류/행사명 기존 초안 처리, placeholder 유지. DB 스키마 및 기존 단일 저장 API 계약 변경 없음.

검증: `localhost:3000/api/db-test` 200/TDK_POS_TEST. 실제 normal trust/PIN ADM 인증 및 임시 메뉴 2개 (긴 메뉴명 포함), 분류·한국어 원문·기존 번역/legacy 준비. `node tests/menu-translation-template-browser.integration.mjs` 최종 실행 종료 0. 메뉴 네 항목 각각 기존 번역 덮어쓰기 확인·취소, 비어 있는 다른 메뉴에서 적용만으로 저장, 저장 직후 네 언어 CURRENT 및 수동 저장 버튼 비활성, 실제 DB 재조회/새로고침/메뉴 이동, 길이·기본 문구·빈 입력·3/5개 블록 및 여러 줄 조건, placeholder와 제목/긴 이름/대상 표시 확인. 다른 탭의 미저장 간단설명 유지 및 DB 미변경, 개별 전체 저장 정상 동작. 동일 번역 재불러오기 POST 0건·행 해시 동일, 더블 클릭 POST 1건. 네 번째 언어 expectedText/hash 충돌 시 1~3 언어 DB 롤백 및 전체 테이블 해시 일치, malformed/비인증 거부, 동시 서로 다른 2개 batch 200/409 및 한 완전한 네 언어 결과·일관된 GET 확인. 동일 성공 요청의 서버 재실행 DB 메타데이터 해시 동일. 외국인용 간단설명 원문 revision +1과 STALE 확인, 같은 번역 재확인 저장 후 CURRENT/새 hash 확인. 외부 번역 동시 변경 시 실제 팝업 유지·입력 보존·재시도 버튼 활성, DB 해시 동일, 최신 재조회 후 정상 재시도. 분류·행사 기존 불러오기 초안/확인 및 분류 전체 저장 회귀 PASS.

실제 고객 검증: 임시 메뉴만 QR 표시 활성화 후 `/api/qr/menu-catalog` 실제 응답의 네 항목/네 외국어 값 확인. TEST 임시 테이블/QR 코드의 정상 `/tdkqrs/{identifier}` 스캔 인증으로 Chrome 모바일 390×844 QR 주문내역→주문하기 진입. 실제 언어 선택에서 ko/en/ja/zh-CN/zh-TW 각각 카드 메뉴명·간단설명, 메뉴 상세의 메뉴명·상세설명 및 원산지 팝업 원문 비교 PASS. 주문 전송 없음. 임시 메뉴·분류·번역·직원·신뢰/인증 세션·테이블·QR 연결·방문자 정리, 기존 메뉴/분류/원문/번역/행사/버전 테이블 전체 해시 일치. 추가 기존 서비스 `node --experimental-strip-types --experimental-loader ./tests/qr-promotion-test-loader.mjs tests/menu-localization-db.integration.mjs` 종료 0, schema/serviceTests PASS, syntheticRemaining 0, 보호 데이터 changed []. 관련 단위 49/49, TypeScript noEmit, ESLint 및 diff --check PASS.

변경 파일 `src/app/admin/admin.module.css`, `src/app/admin/menus/MenuTranslationEditor.tsx`, `src/app/admin/menus/descriptions/MenuDescriptionManagementClient.tsx`, `src/app/api/admin/localization/route.ts`, `src/lib/menu-localization.ts`, `src/lib/localization-client.ts`, `src/lib/localization-client.test.mjs`, `tests/localization-route.test.mjs`, `tests/menu-translation-template-browser.integration.mjs`, `PLANS.md`. 캡처 `.codex-backups/menu-translation-immediate-{empty,filled,confirm,saved,long-name}.png` (1280×900, 저장 완료는 1280×1050). 실제 OS 클립보드 붙여넣기/실물 스마트폰은 미수행, Chrome 직접 다중 줄 입력 및 실제 인증 모바일 에뮬레이션 검증. 운영 DB 변경, 배포, 운영 서버 재시작, 커밋/푸시 없음. 복구 체크포인트 `.codex-backups/adm-menu-translation-immediate-checkpoint.patch`.

### QR-FIRST-SCAN-INITIAL-POSITION — QR 최초 스캔/재활성화 중심 위치 오류

1. PASS — 기존 초기화·영업 상태·안내문·Git 이력 및 실제 TEST 최초 스캔/지연/복귀 위치 추적, RED 확인.
2. PASS — 확인된 원인에 한해 실제 크기 기반 초기화·재활성화 보완, 기존 스크롤/디자인 유지.
3. PASS — 실제 TEST 모바일 360/390/430, 상태 전환·지연·기존 주문/웹툰 회귀 및 좌표·캡처 검증.
4. PASS — 원인·변경·미검증 및 복구 체크포인트 기록, 운영 반영 없음.

RED: 실제 TEST QR scan API 302 및 정상 고객 세션, 개발 Next 바인딩 0.0.0.0 redirect는 localhost 동일 TEST 경로로만 정규화. 실제 영업 안내 `브레이크타임 · 오후 5:30 영업 시작`에서 API 실응답을 브라우저에서 보류한 상태로 844→730→844px 높이 변경. `QrMenuClient`의 `reserveScrollRange`가 main minHeight를 이전 빈 값으로 복원하고 offsetHeight를 강제 읽어 짧은 로딩 DOM의 문서 스크롤이 최대 0으로 clamp된다. 초기 중심 스크롤은 360/390/430px 각각 170/181/196px 정상 성공했으나 resize 이벤트 뒤 추가 JS scrollTo 없이 0으로 변했고 데이터 도착 뒤에도 유지됨. 타이틀 높이 70/70/70.234375px 그대로. 수정 전 최종 이미지/타이틀/배경 중심 135/305/305, 146.25/327.5/327.5, 161.25/357.6172/357.6094px, 오차 170/181.25/196.3672px. 탭 복귀와 blur→focus에도 order 초기화 이벤트가 없어 RED. `8b591981` 기존 한 프레임 재정렬은 첫 그리기 직후만 수행, `782150f3` 상단 콘텐츠 통합은 타이틀 뒤 콘텐츠를 렌더하며 기존 주문하기 본문 표시 유지. `37fc5c82` 문서 scroll/hero 높이 기반 위치 정책 유지. 안내문 본문은 기존 정책대로 표시되며 타이틀 높이 자체 변경 원인 아님. 화면 상태/trace 기록 및 수정 전 `.codex-backups/qr-first-scan-before-{cold-390,tab-430}.png`.

Git blame 추가 확인: 실제 minHeight 제거/offsetHeight 재측정 코드는 `873b99411`(2026-11-13)에서 도입됐다. 브라우저 history.scrollRestoration은 auto였으나 재현된 0px 변경은 문서 탐색/복원 없이 viewport resize에서 발생했고 JS scrollTo 호출도 없었음. 기존 스캔의 정상 리다이렉트, 첫 레이아웃/초기 frame 호출은 성공. 따라서 인증·브레이크타임·안내문·최근 웹툰/장바구니 자체를 원인으로 판정하지 않는다. 느린 인증/메뉴/안내문 응답과 초기 짧은 DOM, 모바일 주소창 높이 변화가 결합된 조건에서 기존 스크롤 범위 계산의 문제가 노출됐다.

수정: `QrMenuClient.tsx` table order 모드에서 min-height를 실제 중심 계산값과 반응형 viewport 단위 `calc(100vh + measuredScrollPx)`로 직접 유지. 자연 콘텐츠 높이가 더 큰 경우 기존 일반 문서 흐름 사용. 초기 scroll 확보 중 minHeight를 잠시 제거하거나 offsetHeight 강제 읽는 단계 제거. 기존 실제 hero/title DOM 중심 공식, 타이틀 그림자/테두리, 배경 중앙, 최대 하향/카테고리 sticky와 이미지 높이 변경 시 상대 위치 보존 공식 유지. ResizeObserver로 타이틀 실제 크기 변화도 초기 중심일 때 보정하고 사용자 입력 시 초기 예약 frame 취소/스크롤 유지. 단일 재활성화 frame을 기존 pageshow, 숨김→표시, 실제 blur→focus, 인증 만료 최초 전환 및 장바구니 웹툰 복귀에 연결. 일반 polling/재렌더/focus만으로 초기화하지 않는다. `QrOrderHistory.tsx` 기존 activate를 blur→focus에도 연결하고 visibility에서 중복 활성화 방지. `QrWebtoonSection.tsx` 장바구니 웹툰 history popstate 복귀 완료 시 기존 장바구니 상태를 유지하면서 주문 화면 활성화 callback 호출. 새 시간 지연/임의 픽셀/반복 scroll 보정, 안내문 정책, 인증/주문/할인 API 및 DB 스키마 변경 없음.

실제 TEST 브라우저: 정상 로컬 3000 DB identity TDK_POS_TEST. `TDK_QR_TEST_BASE_URL=http://localhost:3000 node tests/qr-center-scroll-browser.integration.mjs --initial-scan` 최종 종료 0. 새 브라우저 쿠키/로컬스토리지에서 QR 스캔의 실제 서버 302 및 발급 쿠키로 페이지 진입, 120ms 네트워크 스로틀 및 실제 메뉴/인증/테이블/안내문 응답 보류, 844→730→844px 높이 변화 재현. 360/390/430px 초기·변화 후·로딩 완료 중심은 각각 135/135/135, 146.25/146.5/146.5, 161.25/161.6172/161.6094px(최대 오차 0/0.25/0.3672px). 수정 전 실패 8건에서 수정 후 실패 0. 재사용 정상 고객 QR 스캔·F5·실제 탭 숨김 복귀·blur/focus 모의·실제 인증 만료 및 동일 QR 재스캔 정상. 로딩 중 실제 휠 스크롤 0px 선택 후 높이 변경/응답 도착 시 0 유지, 일반 focus/5초 polling 900px 유지, 만료 반복 polling도 직접 스크롤 유지. 실제 TEST 영업 중/브레이크타임: 브레이크타임 실시간, 동일 실제 영업시간 설정에서 브라우저 타이틀 시계만 개점 10분 후로 모의하여 영업 중 정상 중심(430px). 저장 언어 ko/en/ja/zh-CN/zh-TW 실제 재로드(390px) 모두 0.25px.

실제 TEST 기존 회귀: `node tests/qr-center-scroll-browser.integration.mjs`(동일 base) 종료 0, 최대 하향 0px에서 타이틀 상단=이미지 하단 292.5px, 그림자/둥근 테두리/흰 배경 및 이동 유지, 하향 pull 경계, 주문 카테고리 sticky top 0 및 1000→1180px 메뉴 scroll, 장바구니/분류 선택/언어·일반 poll, 주문내역 sticky top 0, 430px 재배치 및 홈↔주문 반복/뒤로/웹툰/탭 복귀 중심 PASS. `--auth-expiry` 실제 history 최초·만료 전환/반복 poll/3폭 새로고침·실제 탭·무인증·정상 재스캔 종료 0. 기존 TEST dev redirect의 0.0.0.0은 브라우저가 연결 못 하므로 실제 scan 응답 쿠키 및 동일 localhost 경로만 사용하도록 테스트 수정(제품 QR 인증 정책 변경 없음). `node tests/qr-notice-final2-http.integration.mjs --bottom-nav-browser --initial-position` 종료 0: 실제 ADM 정상 trust/PIN·임시 장문+이미지 안내문 연결 ON/OFF/재ON 및 기존 아코디언/카탈로그 표시, 390px 중심 146.25/146.5/146.5. 360/390/430px 5언어 하단 menu geometry·24px safe-area·빈/비지 않은 장바구니/삭제·비우기·드래그, 옵션·수량·방문인원·행사 할인/총액·인증 유지, 실제 웹툰 본문에서 홈/브라우저 뒤로/주문 버튼으로 장바구니 복귀 중심 동일, 실제 TEST TV 인증·명시 주문 전송 1건 후 주문내역 중심 및 수량/옵션/인원/금액 PASS. 기존 안내문/웹툰 해시 일치 및 임시 주문/TV 인증/콘텐츠/테이블/직원·세션 정리. 혼합 순서 DB 변경 테스트는 기존 콘텐츠 존재로 SKIP(등록 순서 실제 응답 확인). 정확한 독립 테스트 방문 토큰이 확인된 경우 정리. 이전 실행의 일반 익명 방문 통계는 기존 보존 정책에 따라 임의 삭제하지 않았다.

격리 브라우저: `tests/qr-order-scroll-component-browser.mjs --business-states` 종료 0. 360/390/430px × 영업 중/시작 전/브레이크타임/영업 종료/휴무 15개 조건, 짧은/긴/이미지 안내문 및 OFF, AI ON/OFF 모의, 긴 제목 실제 높이 변화로 중심 갱신 및 사용자 직접 스크롤 후 영업 문구/높이 갱신 scroll 유지. 기존 기본 컴포넌트 검사 종료 0(모바일/가로 모드/BFCache/최대 경계/AI/행사 5언어), 이전 요청 당시 3폭 텍스트/이미지/웹툰·5언어·독립 접기/펼치기·ON/OFF/활성화/자동갱신 PASS(당시 `--notice-accordion`; 현 요청에서 전체 화면 검사로 대체). 관련 단위 61/61, TypeScript noEmit, ESLint 및 diff --check PASS.

변경 파일 `src/app/qr/QrMenuClient.tsx`, `src/app/qrorder/QrOrderHistory.tsx`, `src/app/qrorder/QrWebtoonSection.tsx`, `tests/promotion-admin-browser.mjs`, `tests/qr-center-scroll-browser.integration.mjs`, `tests/qr-order-scroll-component-browser.mjs`, `tests/qr-bottom-navigation-browser.mjs`, `tests/qr-notice-final2-http.integration.mjs`, `PLANS.md`. 실제 수정 전후 캡처 `.codex-backups/qr-first-scan-{before,after}-{cold-390,tab-430}.png` 4장. 실물 스마트폰 및 OS 앱 전환/주소창 자체 제어 미수행(Chrome 실제 탭, blur/focus 및 viewport emulation으로 검증), AI 활성/비활성과 나머지 시간 상태는 실시간 운영 환경 변경 없이 격리 컴포넌트/시계 모의 검증. 운영 배포에는 코드 반영 및 삼성 인터넷/iOS Safari 실제 최초 스캔 확인 필요, DB 마이그레이션 없음. 운영 DB/서버 배포/재시작/커밋·푸시 없음. 복구 체크포인트 `.codex-backups/qr-first-scan-checkpoint.patch`.
### QR-TOP-NOTICE-FULLSCREEN — 주문하기/주문내역 상단 안내문 전체 화면 통합

1. PASS — `QrHomeContent`의 주문하기 및 주문내역 데이터 경로, `QrNoticeBlocks`, 웹툰 장면 렌더러, 주문내역 아코디언/재활성화 상태와 ADM 링크 API 확인. 관련 기록과 `e3277b5d`, `8b591981`, `37fc5c82`, `782150f3` 이력 확인.
2. PASS — 공통 `QrHomeContent` 상단 경로를 두 화면에 사용해 제목만 보이도록 변경. 전체 화면 상세를 body portal로 띄우고 기존 블록 및 웹툰 렌더러 재사용. 주문내역의 별도 펼침 상태 및 재활성화 접기 상태 제거.
3. PASS — TEST DB 실제 인증 QR 브라우저에서 주문하기/주문내역 경로 및 360/390/430px 검증. 제목만 표시, 텍스트·이미지·웹툰 장면, X/하단 버튼/뒤로가기 닫기, 배경 inert 및 스크롤 잠금·복구, 주문하기 초기 위치 복귀 확인. 합성 실제 컴포넌트 브라우저에서도 두 경로 3폭 확인.
4. PASS — TypeScript, ESLint, Node 구문 및 diff 검사 통과. 실제 TEST 390px 전/후 캡처 보관. 기존 데이터 해시 보존 및 테스트 fixture 정리 확인. DB/API 스키마 변경, 운영 DB 및 운영 서버 반영 없음.

구현 세부: 상단 행은 ADM 제목(레거시 텍스트는 첫 비어 있지 않은 줄), 기존 콘텐츠 아이콘과 우측 `>`만 표시한다. 본문은 독립적인 `100dvh` 흰색 오버레이, 고정 제목/X 헤더, 별도 세로 스크롤 본문과 본문 끝 닫기 버튼으로 표시한다. `QrNoticeBlocks`로 글자 크기·정렬·강조·이미지 정책을 유지하고 기존 `InlineWebtoon`/`WebtoonScenes`를 재사용한다. 열기 이벤트에서 문서 스크롤 좌표를 저장하고 body 고정 및 배경 형제 요소 inert를 즉시 적용한다. 닫을 때 기존 history marker를 한 번 뒤로 이동하고 body 스타일·inert·정확한 스크롤 좌표와 제목 포커스를 복구한다. 데이터 polling은 모달 상태를 바꾸지 않는다. 이전 주문내역 아코디언 초기화는 더 이상 존재하지 않는다.

실제 TEST 실행: 전체 인증 브라우저 통합 실행은 CLI 이름 변경 전 `node tests/qr-notice-final2-http.integration.mjs --history-accordion-browser`로 종료 코드 0. 해당 모드는 후속 `--fullscreen-notice-browser` 이름으로 바꾸었다. 실제 인증 QR scan 및 링크된 안내문을 사용했다. 주문내역과 주문하기 양쪽에서 전체 화면 DOM/텍스트/이미지 표시와 배경 스크롤 보존을 확인하고 X 및 브라우저 뒤로가기를 검증했다. 주문하기는 360/390/430px 각각에서 오버레이 viewport 크기와 닫은 후 초기 이미지/타이틀 위치 일치 확인. TEST용 사용자·세션·콘텐츠·연결·안내문 임시 데이터를 제거하고 기존 안내문 및 콘텐츠 해시 보존 확인. 혼합 순서 API fixture는 해당 기존 콘텐츠 영역에 데이터가 있어 변경 검증 SKIP.

합성 컴포넌트 실행: `node tests/qr-order-scroll-component-browser.mjs --notice-fullscreen` 종료 코드 0. 주문하기/주문내역 각각 360/390/430px, 제목만, 텍스트+이미지 안내문, 웹툰 장면, 배경 inert, 본문 스크롤 별도, browser back/X/끝 닫기, 스크롤 좌표 복귀 확인.

캡처: 실제 인증 주문하기 화면 390px `.codex-backups/qr-top-notice-before-390.png` 및 `.codex-backups/qr-top-notice-after-390.png`. 전 화면은 상단 이미지·주문 타이틀·메뉴가 그대로 보이며 안내문 제목만 남는다. 후 화면은 불투명한 전체 화면 상세, 제목/X, 스크롤 콘텐츠와 본문 끝 닫기 버튼을 표시한다.

미검증: 실물 스마트폰, iOS Safari/삼성 인터넷, 기기 안전 영역 및 주소창 전이 자체는 직접 확인하지 않았다. 실제 API/인증 브라우저와 모바일 Chrome emulation으로 대신 검증했다. 모든 5개 언어의 링크/콘텐츠 데이터 경로 및 title fallback API 동작은 기존 통합 검증에 포함되었고, 합성 실제 컴포넌트에서도 5개 언어 제목/본문이 각 모달에 표시됨을 확인했다. 최초 전체 실제 인증 브라우저 실행은 종료 코드 0이었다. 그 후 재실행 시 TEST DB `192.168.0.83:3306`이 `ECONNREFUSED`를 반환하고 서비스 `/api/db-test`가 HTTP 500을 반환해 DB 기반 반복 검증은 차단되었다. 이때 새 fixture는 생성되지 않았다. 사용자 요청 범위상 운영 반영 없음.

### ADM-ORIGIN-IMPORT-BOLD — 원산지 외국어 일괄 불러오기 굵은 글씨 변환

1. PASS — 원산지 `OriginDescriptionEditor`의 `parseQrOriginMarkdown` 및 `encodeQrOriginDocument`, 메뉴 번역 즉시 저장 경로와 기존 DB 구조를 확인했다. 햄사리(menu_id 9)는 TEST DB에서 QR 노출 중이며 `menu_localization_entries`에는 원산지 번역 행이 없었다. DB 컬럼은 `menu_id` 기반이고 revision 숫자 컬럼이 없어 원문 hash/기존값 보호를 사용한다.
2. PASS — `parseQrOriginImport`를 기존 원산지 모델에 추가하고 원산지 일괄 불러오기 분기에서만 호출한다. 짝이 맞는 별표 범위를 기존 V1 rich JSON으로 인코딩하며 일반 텍스트, 기존 인코딩, 줄바꿈 및 미완성 별표는 보존한다. 즉시 저장·원자 저장 API 및 한국어 원산지 편집은 변경하지 않았다.
3. PASS — 원산지 모델, 4언어 분리 및 저장 재시도 테스트 24건 통과. ESLint 및 `tsc --noEmit` 통과. 실제 인증 TEST ADM/QR 기존 브라우저 통합 테스트 통과: 임시 데이터의 네 항목·네 외국어, 원산지 일반 텍스트, 저장/재조회, QR 표시, 인증과 오류 흐름을 확인했으며 종료 시 보호 테이블 해시가 일치했다.
4. PARTIAL — 실제 햄사리 화면에 4개국어 Markdown 예시를 저장하고 DB payload 및 고객 화면의 bold 표시를 직접 확인하는 단계는 실행하지 않았다. 현재 브라우저 테스트에서 캡처한 것은 기존 메뉴 번역 UI이며 이번 굵은 글씨 변경의 전후 캡처는 없다. DB/API 스키마 변경 및 운영 반영은 없다.

추가 검증 주의: 실제 인증 브라우저 회귀 테스트는 임시 메뉴 및 번역값을 만든 뒤 원본 데이터 해시 일치까지 확인했다. 햄사리에는 기존 외국어 원산지 레코드가 없어 삭제 복원이 필요한 상태는 아니었으나, 실제 메뉴 값에 대한 별도 변경 검증은 안전한 백업·복원 과정으로 진행하지 않아 미검증으로 남긴다.

### ADM-ORIGIN-CLIPBOARD-FOLLOWUP — 표준 서식 붙여넣기 및 외국어 일괄 불러오기

1. PASS — 기존 모델은 Markdown 변환과 TDKON_ORIGIN_RICH_V1 저장을 지원하고, 원산지 편집기는 HTML clipboard를 읽는다. 다만 일반 텍스트의 `<strong>/<b>`는 변환하지 않고, HTML 굵기 판별이 일부 인라인 CSS 표기에 한정된다. 외국어 불러오기 textarea는 text/plain만 받아 실제 HTML clipboard 서식을 버린다. 기존 테스트에는 실제 ClipboardEvent, 다국어 rich split, 저장 후 재조회 검증이 없다.
2. IN_PROGRESS — 공통 안전 파서와 HTML/text fallback, range 보존형 4언어 분리 구현.
3. TODO — 실제 인증 TEST ADM 브라우저에서 한국어 및 네 외국어 편집기의 synthetic clipboard 붙여넣기, 저장 및 재조회.
4. TODO — 외국어 일괄 불러오기 HTML clipboard 및 Markdown/HTML text 입력, 즉시 저장, DB rich ranges, 고객 QR 렌더링 회귀 검증.
5. TODO — 모델/컴포넌트 테스트, TypeScript, ESLint, diff 검사 및 checkpoint 결과 기록. 운영 DB/운영 배포는 하지 않는다.

### ADM-ORIGIN-CLIPBOARD-FOLLOWUP — completion record

1. PASS — Added a shared safe clipboard parser for formatted HTML and plain text. It keeps plain text and line breaks, maps `<strong>/<b>` and CSS bold weights to ranges, supports paired Markdown markers and literal safe tags, and ignores executable/embedded markup.
2. PASS — Korean and all four foreign origin editors use the parser. Foreign bulk import now accepts HTML clipboard formatting while retaining the established en/ja/zh-CN/zh-TW order, overwrite confirmation, immediate save behavior, and `TDKON_ORIGIN_RICH_V1` storage.
3. PASS — Authenticated TEST ADM browser verification covered synthetic `text/html` + `text/plain` ClipboardEvents, direct editor saves, reloads, exact DB V1 values/ranges, bulk import, cancellation and overwrite behavior.
4. PASS — Customer QR browser verification covered Korean and all four foreign locales. The catalog preserved V1 values and the rendered origin sheet showed the expected bold phrases. Temporary TEST records were removed and protected table hashes matched their pre-test snapshot.
5. PASS — `tsc --noEmit`, changed-file ESLint, origin model tests (12/12), browser test syntax check, and `git diff --check` passed. No schema, migration, production DB, or deployment changes were made.

Manual copy from external ChatGPT/Word applications was not performed. Clipboard browser tests used synthetic events carrying the same HTML/plain MIME types; OS clipboard interoperability remains unverified.

### TDKQRS-CART-LANGUAGE-RETURN — language selection returns from cart

| Step | Work | Files/area | Acceptance | Verification | State |
|---|---|---|---|---|---|
| 1 | Trace cart sheet, language dialog, locale updates, catalog reload, category state and scroll behavior | QrCustomerLanguageProvider, QrMenuClient, QR browser tests | Identify shared state and any initialization/reset path | Source review | PASS |
| 2 | Signal explicit language selection (including current-language reselect) without changing cancel behavior | QrCustomerLanguageProvider | Cart return only follows a completed supported selection | Source review; TEST browser selection/cancel checks | PASS |
| 3 | Capture and restore menu category, horizontal category position, visible menu anchor and scroll position when language is selected from an open cart | QrMenuClient | Cart closes, the same menu position and sticky surfaces remain | Authenticated TEST browser at 360/390/430px (empty cart) | PASS |
| 4 | Verify language cycle, same-language selection, cancel, empty/non-empty cart, options/quantity/amount/people and lower-list return | TEST QR route and browser fixtures | Selected language updates; cancel leaves cart open; all cart state and menu location survive | Actual TEST QR mobile browser | PARTIAL |
| 5 | Run relevant unit/type/lint/browser checks and record limitations | PLANS.md | Only verified stages marked PASS; no production changes | `tsc --noEmit`, changed-file ESLint, actual TEST QR browser integration, temporary fixture cleanup | PASS |

Scope: TEST only. No database schema, migration, API, or production deployment changes are intended.

### TDKQRS-OPTION-DESCRIPTION-LOCALE — QR option description translations

1. PASS — traced TDKADM storage: option translations are in `menu_localization_entries` with `modifier_option_id`, `field_code` (`name` or `description`), `locale_code`, `translated_text`, and a source hash based on `modifier_options.qr_description` for descriptions.
2. PASS — traced QR loading/rendering: `/api/qr/menu-catalog` calls `loadQrMenuTranslations`; the server validates each translation against the current source and returns it under `O:<modifierOptionId>:description`. `QrMenuClient.displayOption` resolves option name and description independently and is used by the spice sheet, option picker, selected-option row, and cart display. Missing translations fall back to the Korean source, and empty descriptions add no parentheses.
3. PASS — read-only TEST DB check: across all option localization rows, TEST contains only four `en` option names and four `en` option descriptions, all for spice group 24/options 145–148. It contains no `ja`, `zh-CN`, or `zh-TW` option translations. No translation rows or source values were changed.
4. PASS — authenticated-free TEST catalog API check: returned the four option descriptions under `O:145:description` through `O:148:description` for `en` and returned their Korean source text. No Chinese description keys were present, matching the database.
5. BLOCKED — the requested actual five-language comparison cannot pass against the current `TDK_POS_TEST` data: the Chinese (and Japanese) option description entries claimed to exist are not in this database. The source lookup/render path already implements the required per-language translation and fallback behavior. Adding hardcoded translations or editing the TEST translation rows would contradict the request to use the registered TDKADM data and not alter translations.

No product source, database, schema, API, or production files were changed for this task. Completion requires the existing TDKADM option translation entries to be present in `TDK_POS_TEST`; once available, the same API and QR browser checks can verify all five languages.

### TDKQRS-PROMOTION-NAME-LOCALE — localized event names in QR

1. PASS — separated the data sources. TDKADM promotion names are stored in `promotions.name` and `promotions.name_translations_json`; menu-specific top labels are `menus.qr_title_label` with their own color. The QR menu list previously rendered only the latter, so it could show Korean text even when the matching promotion already had localized names.
2. PASS — read-only TEST DB check found the active 도시락김 promotion (ID 55, menu ID 18, N_PLUS_M) and its four registered translations: English, Japanese, Simplified Chinese, and Traditional Chinese. Its separate menu label is `2+1행사중`; the promotion name is `2+1할인`.
3. PASS — QR menu catalog now reuses `publicPromotionRules` for currently eligible events and `loadQrPromotionNames`/`withQrPromotionNames` for the registered name translations. The catalog response remains `no-store`. QR menu cards use the localized active event name in the existing top-label position; if there is no active event they retain the existing menu-specific label. Event labels remain red and can wrap without a two-line clamp.
4. PASS — cart and order history already resolve `nameTranslations` through `resolvePromotionName`; these paths and promotion calculation/eligibility logic were not changed. No new promotion label was added to the detail sheet where none existed.
5. PASS — TEST catalog API returned promotion 55 with all four translations. Actual TEST QR browser assertions compared the menu card label to the API's stored value for Korean, English, Japanese, Simplified Chinese, and Traditional Chinese at 360, 390, and 430px. Temporary TEST QR fixtures were cleaned up.
6. PASS — TypeScript, changed-file ESLint, 11 promotion name/admin/preview tests, and the TEST QR browser integration passed. No promotion rows, discount rules, order data, database schema, or production environment were modified.

Potential limit: catalog promotion labels use the existing eligibility helper, which suppresses a menu label when multiple active promotion rules are ambiguous for that menu. The promotion system's active rule and discount calculation behavior remains unchanged.

Implementation/verification notes:

- Cart entry snapshots the selected category, window scroll, category-strip scroll position, and first visible menu row ID/viewport position. Language selection has a separate revision signal, so reselecting the current language still counts; closing/canceling the dialog does not.
- When selection occurs while the table-order cart is open, the normal cart close path is used. The catalog is not refetched on locale changes because its payload already contains translations; avoiding that reload prevents category/menu state reset.
- The menu anchor is restored after the localized layout updates. At the end of the list, the bottom spacer is adjusted before scrolling so translated row height changes do not clamp the prior viewport position. Sticky category state is kept out of the normal category auto-scroll tracking while restoration settles.
- Actual TEST QR browser integration passed. It verified cancel keeps the cart open; same-language and changed-language selections close the dialog/cart; `ko → en → ja → zh-CN → zh-TW → ko`, category/menu anchor, sticky header behavior, and existing QR navigation checks passed at 360, 390, and 430px. Temporary synthetic QR fixtures were cleaned up by the integration script.
- The browser run used an empty cart. Cart item/options/quantity/amount/visitor count preservation and live menu addition remain unverified. `tsc --noEmit` and ESLint on the changed provider, menu client, and browser test passed.
- `tsc --noEmit` and ESLint on the changed provider, menu client, and browser test passed. No DB/API/schema files changed and nothing was deployed to production.
## TDKON AI 모델 선정 및 비용 비교 기능 완성 (2026-12-21)

| Step | Work | Files/area | Acceptance | Verification | State |
| --- | --- | --- | --- | --- | --- |
| 1 | 기존 AI 기본 설정, 모델 관리, 등록·승인 가격, API 연결 검사, 비용 조회 구조와 TEST DB 등록 상태 조사 | AI settings/model APIs, `system_settings`, AI model tables | 기존 기능과 미완성 항목, 적용 가능한 DB 키·가격 정책을 구분 | Source review and read-only TEST DB inspection; `checkpoints/20261221-ai-model-cost-stage-01.md` | PASS |
| 2 | QR AI assistant model and supported reasoning effort selection/save using existing policy and settings storage | AI settings model, service, API, admin settings client | only enabled, eligible models with approved Standard prices are selectable; supported effort values are validated; no assistant auto activation | focused model tests, TypeScript and ESLint passed; TEST settings integration stopped at its existing-data safety guard | IN_PROGRESS |
| 3 | Add live estimate calculator and latest low-cost model TOP 5 comparison with approved price versions clearly distinguished from lookup results | AI settings client and pure comparison/calculation model | input/cached-input/output assumptions, KRW/USD estimates, comparison basis, active-model emphasis, price and model lookup status are explicit; no inferred or zero pricing | calculation, ranking, and official Standard Markdown parser tests passed | PASS |
| 4 | Add a user-triggered short API test for selected model and reasoning effort | secured owner-only API and settings client | one explicit request, bounded prompt/output/timeout, response/latency/usage/cost basis and safe failure shown; API key is never returned or logged | bounded Responses request mock passed; actual authenticated route/API credentials not exercised | IN_PROGRESS |
| 5 | Verify existing model settings, prices and logs remain intact; TEST-only admin browser/API checks and responsive layout | TDK_POS_TEST and admin AI settings | no production writes/deploy; existing approved price versions and models unchanged unless manually acted upon | read-only TEST snapshot matched before/after; integration guard blocked at 12 existing settings; actual browser not verified | BLOCKED |
| 6 | Record implementation and evidence, limitations, and production non-deployment | `PLANS.md` | only verified work is marked PASS; unresolved internet/credential/browser checks remain explicit | diff and checkpoint review | IN_PROGRESS |

Scope: TDK_POS_TEST only. No production DB or deployment work. Keep the existing QR AI runtime disabled; this task stores and tests administrator-selected configuration only.

### Stage 2–4 implementation notes (2026-12-21)

- Added `orderReasoningEffort` to the existing versioned `system_settings` AI key/value scheme. Existing rows decode to the non-activating default `low`; no table or migration was added. Server rejects a changed model/effort pair unless the level is in the documented model capability list. Current TEST models `gpt-6-luna` and `gpt-5.6-luna` support `none`, `low`, `medium`, `high`, `xhigh`, and `max` per their official model documentation.
- The admin page includes the current QR model setting, reasoning effort, approved-price display, estimated question/day/month costs (default 5,000 input + 500 output tokens, 100 questions/day, USD/KRW 1,450, 30 days), and four TOP 5 bases. Estimates use exact integer arithmetic and do not apply cached input discounts by default. Missing prices/usage remain unknown, never zero.
- Latest API model IDs remain user-triggered through the existing `/v1/models` check. A separate OWNER-only button fetches the fixed OpenAI official `.md` pricing source and parses only Standard Short-context token rows. The comparison intersects discovered API IDs with official price rows; unregistered models can appear by ID. Results are reference-only: they do not register models, change approved price versions, change usage flags, or select the cheapest model. Failed model-list probes now preserve the last successful list for display while the current failed status keeps policy selection fail-closed.
- Added an OWNER-triggered one-request Responses API check using the saved model and effort. It has a fixed short prompt, 16-token output cap, 10-second timeout, shared 10-second probe throttle, `store:false`, and returns only response model, elapsed time, token counts, price version, and calculated cost. No key, prompt, or response text is returned or stored. Customer AI and budget-enforced runtime remain disabled.
- Verification: 9 pure settings/cost/ranking/pricing-parser/reasoning tests passed; 5 OpenAI provider tests passed (including the bounded model-test request); `tsc --noEmit` and ESLint on changed product files passed. The attempted existing TEST integration script stopped at its guard because 12 `ai_assistant_v1_*` settings already exist, before creating any temporary staff or changing settings. Read-only TEST model/price/settings hashes matched before and after. The current price policy has no safety caps, so the existing two models are not selectable for runtime use; no cap was invented or applied.
- Remaining verification: authenticated TEST API save path, live official-price endpoint from the user-run server, actual AI call (no API connection/capability verified in this session), and authenticated admin browser/responsive layout. The server is user-run on port 3000 and was not restarted. No production DB, service, or deployment was touched.
## TDKON AI 모델 관리 및 기본 설정 간소화 (2026-12-21)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 간소화 1 | IN_PROGRESS | 현재 모델·가격·호출 정책과 TEST DB 참조 조사, 보안 메뉴 순서 조정 |
| 간소화 2 | BLOCKED | 가격 상한 제거 및 단위·읽기 전용 서버 검증 완료; 인증된 TEST ADM 화면 및 격리 통합 검증 대기 |
| 간소화 3 | IN_PROGRESS | 가격 승인 및 모델 사용 스위치 통합, 목적별 OFF와 승인 이력 보존 |
| 간소화 4 | TODO | 가격 비교 이동 및 기본 설정 간소화 |
| 간소화 5 | TODO | 격리 또는 읽기 전용 TEST 검증, 인증 브라우저 및 회귀 검사 |

조사: 모델 가격 상한은 `policyReasons`뿐 아니라 `canUseManagedModel`을 통해 실제 선택 및 호출 정책에도 적용된다. 수동 가격 확인은 승인 이력과 별개 감사 기록을 확인하며, 기존 미확인 가격을 자동 승인하지 않아야 한다. 목적별 ON/OFF는 호출 정책에 사용되므로 화면만 숨기거나 일괄 ON 처리하면 안 된다. 기존 TEST 설정을 보호하기 위해 통합 테스트의 빈 설정 검사 우회는 금지한다.

간소화 2 결과: 모델 관리 상한 카드·팝업·안내와 전용 POST 동작, 모델 목록 응답의 상한 필드를 제거했다. 선택·호출 정책의 상한 조회와 비교만 제거하고 관리자 수동 가격 확인, 승인 가격, 접근 및 목적별 승인 조건은 유지했다. 상한 DB 데이터와 기존 내부 유틸리티는 보존했으나 실행 경로에서 참조하지 않는다. 예산·예약·정산 코드는 변경하지 않았다. 관련 정책 및 예산·예약·정산 17개 테스트, TypeScript, 변경 파일 ESLint, diff 검사 통과. TEST DB 읽기 전용 검사에서 두 모델과 가격 71·72 및 기존 설정 해시가 변경 전과 동일했고, 두 모델 모두 API_ACCESS_UNCONFIRMED와 PRICE_CONDITIONS_UNCONFIRMED로 차단되며 상한 사유는 없었다. 인증된 관리자 브라우저의 PC·모바일 확인, 기존 공용 설정 보호 조건을 만족하는 격리 DB 통합 검증, 실제 외부 API 호출은 미실행이다. 실제 QR 고객 AI는 기존 비활성 정책을 유지한다.

간소화 3 조사: 기존 가격 승인 함수는 가격 확인과 승인 감사 기록을 같은 트랜잭션에서 같은 가격 버전에 기록하며, 기존 확인 누락 이력을 자동 승인하지 않는다. 주문·통역 권한은 신규 모델 기본 OFF이고 호출 판단에 쓰이므로 모델 사용 ON에 따라 일괄 변경할 수 없다. 기본 설정의 모델 선택 또한 현재 목적별 권한을 요구한다.

간소화 3 진행: 모델 카드에 사용 스위치와 가격 승인 상태를 추가하고 별도 수동 확인 표시를 정리했다. `setEnabled`는 revision 충돌 검증과 감사 기록을 적용하며 기존 목적별 값을 보존한다. 기존 목적별 권한의 안전한 관리 경로가 아직 기본 설정에 없어 모델 수정 화면의 주문·통역 항목은 남아 있다. 가격 승인 서버 조건 통합 및 목적별 관리 이전은 미완료다. 기존 가격 승인 트랜잭션은 수정하지 않았다. 모델 정책·비용 회귀 16개 및 라우트 권한 테스트 3개, TypeScript, ESLint, diff 검사는 통과했다. TEST DB 읽기 전용 스냅샷의 모델·가격·설정 해시가 이전과 동일했다. 격리 DB 및 인증 브라우저 검증, 스위치의 실제 DB 통합 테스트는 미실행이다. 고객 AI 상태와 가격 71·72는 변경하지 않았다.

간소화 3-B: BLOCKED (구현 및 합성 TEST DB 검증 완료, 인증 브라우저·격리 DB 통합 검증 대기) — 기존 `approveManualManagedPrice`의 단일 트랜잭션과 감사 기록을 재사용했다. 승인 가격·적용 기간·확인 출처·동일 모델/버전의 감사 기록·재검토 여부를 공통 승인 상태로 평가해 목록, 선택, 호출 및 연결 테스트에 적용하고 UI가 서버 상태를 사용한다. 미확인 기존 71·72는 REAPPROVAL_REQUIRED이며 API_ACCESS_UNCONFIRMED와 PRICE_UNCONFIRMED로 차단된다. 기존 목적별 권한, 예산·정산 및 DB 스키마는 변경하지 않았다. 합성 모델 승인·동일 가격 재확인·충돌·감사 실패 롤백·이력·정리 검증 통과, 정책 및 비용 관련 테스트 21개와 TypeScript·ESLint·diff 검사 통과. TEST DB 모델·가격·설정 해시는 전후 동일하다. 합성 데이터는 정리했으나 자동 증가 번호는 소모될 수 있다. 기존 감사 기록 전체 해시의 전후 비교, 실제 관리자 브라우저와 별도 격리 DB의 통합 검증 및 유료 호출은 미실행이다. 모델 목록 API 탐색은 별도 API 연결 테스트가 수행하며 선택 모델 유료 테스트의 접근 요건을 우회하지 않는다.

간소화 3-C: BLOCKED (구현 및 연결별 임시 테이블 검증 완료, 인증된 ADM 화면·전체 통합 검증 대기) — 모델 관리 UI의 주문·통역 스위치를 제거했다. 실제 통역 호출 및 모델 설정 경로가 이미 있으므로 기존 기본 설정에서 주문 또는 통역 모델을 명시적으로 지정하고 해당 확인을 체크한 경우에만 기존 내부 권한을 설정 저장과 같은 트랜잭션에서 갱신한다. 확인 없이 OFF는 유지되며 모델 사용·가격·API 접근 검사 실패 시 권한 변경도 롤백된다. 기능 활성 상태와 현재 모델은 자동 변경하지 않는다. 구형 모델 수정 API는 기존 클라이언트 호환을 위해 유지하며 기존 OWNER 인증과 승인 검증이 적용된다. 연결별 임시 테이블 검증에서 권한 OFF 보존, 명시적 승인, 모델 OFF·가격 미승인·API 비활성 롤백, 기존 모델 재지정, 통역 설정, revision 충돌 및 기존 데이터·감사 해시 보존을 확인했다. 권한 라우트 4개, 정책·비용 관련 21개, provider 5개 테스트와 TypeScript·ESLint·diff 검사가 통과했다. TEST 기존 모델·가격 71·72 및 설정 해시는 동일하며 두 모델은 재승인·API 접근 확인이 필요하다. 실제 인증 ADM PC·모바일 화면과 유료 호출은 미실행이다.

간소화 4: BLOCKED (실제 TEST 등록 해제 및 서버 검증 완료, 인증 PC·모바일 화면 검증 대기) — `system_settings`의 모델별 보관 표식과 모델 OFF를 같은 트랜잭션에 기록하고 일반 목록·선택·신규 호출에서 제외한다. 기존 모델 행·가격·비용 데이터는 보존한다. 이력은 별도 등록 해제 모델 영역에서 조회하고 관리자가 수동 복구하면 사용 OFF 상태로 돌아온다. 모델 revision과 OWNER 인증·감사 기록을 사용한다. DB 스키마 변경 없음. 연결별 TEST 임시 테이블에서 등록 해제, 참조 보존, 정책 차단, stale revision, 복구 및 기존 DB 해시 보존 검증 통과. 합성 가격 승인 회귀와 관련 테스트 23개, TypeScript·ESLint·diff 검사 통과. 사용자가 인증된 화면에서 GPT-5.6 Luna 등록 해제를 실행했고, TEST DB 및 서비스 읽기 전용 검증 결과 일반 목록은 GPT-6 Luna만 포함한다. GPT-5.6 Luna는 보관 표식·OFF·가격 72를 유지하고 신규 정책 호출은 MODEL_NOT_REGISTERED로 차단된다. GPT-6 Luna는 ON·가격 71을 유지하고 가격 재승인 및 API 접근 확인이 필요하다. 등록 해제 전부터 있던 설정 155건과 감사 684건의 해시 및 가격·비용 기록 해시가 동일하다. 추가된 보관 표식과 신규 감사 기록이 있으며 GPT-5.6 Luna의 이전 설정 참조 및 예약은 없었다. 기존 모델·가격 저장 데이터는 삭제하지 않았다. 마이그레이션·seed·서버 초기화에서 두 모델의 고정 ID 자동 등록 참조를 찾지 못했다. 사용자 화면의 버튼 동작은 사용자 완료 응답과 DB로 확인했으며 PC·모바일 렌더링 및 진행 중 요청의 실제 정산은 직접 확인하지 못했다.

간소화 5: BLOCKED (구현 및 단위·격리 DB 검증 완료, 인증 ADM 화면 검증 대기) — 모델 관리 상단 버튼과 하단 TOP 5·표를 구성하고 기본 설정에 승인 가격 계산만 남겼다. 공식 모델 목록 문서의 Flagship/More 분류와 공식 Standard 단기 문맥 가격표 교집합을 사용하며 특수·종료 모델, 확인되지 않은 가격을 제외한다. API 계정 목록은 접근 상태로 별도 표시한다. 각 문서의 마지막 성공 시각과 부분 실패를 구분하며 기존 화면 내 성공 결과를 보존한다(화면을 떠나면 초기화). 반올림 전 USD 정수값으로 전체 후보를 다시 정렬하고 등록 모델을 TOP 5 밖에 별도 표시한다. 확인된 공식 단가와 기존 승인 단가가 다르면 가격이나 승인 버전을 바꾸지 않고 관리자 재승인 필요 검토를 기록한다. 임시 TEST 테이블에서 차이 감지·중복 방지·수동 재승인을 확인했다. 공식 공개 문서 직접 조회는 양쪽 HTTP 200, 가격 24행·일반 모델 18개·교집합 18개였으나 API 계정의 접근 가능 여부와 전체 공식 모델 가격을 뜻하지 않는다. 관련 테스트 10개, 가격·비용·권한 회귀 23개, TypeScript·ESLint·diff 검사 통과. 작업 후 TEST 기존 모델·가격·설정·감사·비용 해시는 4단계 완료 시점과 동일하다. 실제 OWNER 인증 화면에서 조회 버튼, PC·모바일 렌더링 및 실패 후 표시 보존은 직접 검증하지 못했으며 사용자 확인을 요청했다. 공개 문서 형식 변경 시 조회가 실패할 수 있고 가격 비교는 추가 요금·세금 및 긴 문맥을 제외한다.

간소화 5-A: BLOCKED (구현·격리 TEST 검증 완료, 인증 화면 및 실제 서버 프로세스 재생성 검증 대기) — 기존 system_settings의 255자 제한을 고려해 공식 모델·가격 마지막 성공 결과와 출처별 시각을 분할 저장하며 별도 스키마 변경은 없다. 최초 진입 GET은 서버 저장값만 읽고 외부 요청은 하지 않는다. OWNER 수동 조회 시 DB 명명 잠금으로 동시 조회를 차단하고 출처별 성공만 교체한다. 전체 실패는 성공 자료와 성공 시각을 유지하면서 시도 상태를 저장한다. 전체 성공 시 공식 단가 변경에 따른 재승인 검토와 저장을 한 트랜잭션에 묶으며 복원 GET은 이를 실행하지 않는다. TEST 연결별 임시 테이블에서 22개 모델 보존, 출처별·전체 실패, 잘못된 값 롤백, 별도 모듈 인스턴스 복원, DB 잠금 경합, 가격 검토 실패 시 전체 롤백 및 기존 DB 해시 보존을 확인했다. 관련 단위 11개·회귀 23개, TypeScript·ESLint·diff 검사 통과. 실제 TEST DB에는 아직 저장된 조회 결과가 없다. 사용자에게 인증 ADM에서 수동 조회 및 새로고침 확인을 요청했으나 응답 대기 중이다. 실제 재로그인·브라우저 재접속·PC/모바일 화면 및 별도 서버 프로세스 재생성 후 복원은 미검증이다. 기존 개발 서버를 재시작하지 않았고 운영 환경에 반영하지 않았다.

간소화 6: BLOCKED (구현 및 격리 검증 완료, 인증 ADM 화면 검증 대기) — AI 기본 설정을 서비스·모델, 예상 비용, 실제 제한, API 테스트, 저장 순서로 재배치하고 기존 통역·관리자·이용 설정을 유지했다. 모델 지원 추론 수준과 서버의 가격·접근·가용성 상태를 표시한다. 재승인 필요한 기존 승인 가격은 참고용으로 예상하고 일·월 계산의 중간 절삭을 제거했다. 기존 원화 일·월 값은 실제 USD 월간 예약 한도와 별개이며 현재 실제 호출에 적용되지 않음을 표시한다. 고객 AI 실행은 서버에서 미준비 상태다. 선택 모델 테스트는 저장된 모델·승인·접근을 요구하며 수동 확인 후에만 실행한다. 모델 목록 API 연결 테스트는 모델 지정 전 API 관리에서 실행할 수 있어 논리적 순환은 없으나 현재 해당 POST 경로는 검증된 HTTPS만 허용하므로 로컬 HTTP TEST에서 직접 실행할 수 없다. 또한 `accessibleForUpdate`는 최근 조회 실패 후에도 기존 legacy 모델 목록에 있으면 실패 snapshot 확인 전에 true를 반환할 수 있다. 본 단계에서 서버 접근 정책은 바꾸지 않았고 화면에서는 최근 실패 시 신규 선택 및 유료 테스트를 차단하지만 직접 API 경로의 서버 fail-closed 수정이 7단계 전 별도 필요하다. 관련 단위·렌더링 테스트 11개, 정책·비용 회귀 23개, 목적별 권한 격리 TEST, TypeScript·ESLint·diff 검사 통과. 기존 TEST 모델·가격·설정·감사·비용 전후 해시가 동일하다. 인증된 ADM PC·모바일 화면, 실제 저장 및 실제 유료 테스트는 미실행이다. 5-A 후속: 현재 TEST DB에서 공식 모델 18개와 가격 24개가 저장된 것을 별도 Node 프로세스로 읽어 확인했으며 브라우저 재접속 및 서버 자체 재시작은 미검증이다.

## TDKON AI 관리 간소화 6-A (2026-12-21)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | PASS | 접근 확인 저장·동시성·전체 호출 경로 및 HTTPS 조사 |
| 2 | PASS | 공통 서버 접근 정책 수정 및 기존 이력 보존 |
| 3 | PASS | 격리 TEST 및 보안·호출·정산 회귀 검증 |
| 4 | BLOCKED | TEST 데이터 보존 확인; 실제 인증 HTTPS 화면 및 계정 검증 대기 |

6-A 결과 — 구현 완료·통합 검증 대기 (2026-12-21): `accessibleForUpdate`가 이전 성공 compatibility 목록을 최신 연결 및 snapshot 검사 전에 허용하던 원인을 제거했다. 현재 키 세대·활성 상태, 최신 연결 성공, 같은 확인 시각의 성공 snapshot과 전체 discovery 소속을 서버에서 확인한다. 목록·설정·권한·예약 및 provider 정책은 이 함수를 통해 적용되며, OWNER 유료 테스트에도 실제 보유 키 세대와 가격 버전 최종 재검증을 추가했다. OK 결과에 모델 목록이 없으면 저장을 거부한다. 기존 성공 목록·discovery는 실패 시 참고 기록으로 보존된다. 비생성 목록 조회는 모델 선택 전에 실행할 수 있다.

동시성 조사: 모델 목록 조회는 DB 명명 잠금 및 재시도 제한으로 직렬화하고, 저장 트랜잭션은 키 세대 행 잠금과 세대 일치를 확인한다. 키 교체 중 지연 응답은 저장되지 않는다. 조직·프로젝트 입력란은 관리 메모이며 실제 provider 요청 설정이나 헤더에 쓰이지 않는다. HTTPS·OWNER·재인증·동일 출처 검사는 변경하지 않았다. 공식 가격 조회 캐시는 계정 접근 검증과 별도이다. 기존 QR·통역 runtime은 준비되지 않아 비활성이며 비용 예약·정산 코드는 변경하지 않았다.

검증: TDK_POS_TEST 연결별 임시 테이블에서 확인 기록 없음, 구 목록만 존재, 최근 실패, snapshot 실패, 시각 불일치, 모델 부재, 키 세대 불일치, 복구 및 직접 설정 저장·목적 권한 차단, 가격·OFF·등록 해제 회귀와 기존 DB 해시 보존을 확인했다. 정책·가격·예약·정산·권한 테스트 24개, provider 모의 테스트 5개, 비용·공식 가격·화면 및 경로 테스트 14개, 공식 조회 캐시 격리 검증, TypeScript와 변경 파일 ESLint, diff 검사를 통과했다. 최초 추가 회귀 실행은 TSX 로더 누락으로 실패했고 기존 TSX 로더를 사용해 재실행하여 통과했다. 이전 TEST DB 읽기 전용 해시와 모델 71·72, 등록 해제 마커가 동일했다. 스키마·상주 TEST 데이터 변경, 유료 외부 호출, 운영 반영 및 개발 서버 재시작은 없다.

미검증: 실제 인증 HTTPS TEST ADM PC/모바일 화면, 실제 계정 목록 재조회, 유료 호출, 실제 QR·통역 실행 및 진행 중 외부 요청의 정산, 병렬 지연 응답의 실제 네트워크 통합 테스트. 소스와 격리 검증만으로 이 항목을 완료로 간주하지 않는다. 6-B는 별도 요청 범위이며 이 단계에서는 진행하지 않았다.

## TDKON AI 관리 간소화 6-B (2026-12-21)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | PASS | 기존 비용 제한·실행 경로·시간대 및 데이터 조사 |
| 2 | BLOCKED | 일간·월간 공통 서버 제한과 안전한 예약·정산 통합 미완료 |
| 3 | IN_PROGRESS | 구 원화 입력 제거 및 월간 사용률 수정; 일간 화면 미완료 |
| 4 | BLOCKED | 기존 예약·정산 회귀 통과; 일간 동시성·기간 경계 미검증 |
| 5 | BLOCKED | TEST 데이터 보존 확인; 인증 화면 미검증 |

6-B 중간 결과 — 부분 구현 (2026-12-21): 기존 원화 일간·월간 설정 6개는 설정 저장·검증과 기존 관리 화면 외에 실제 비용 호출 경로에서 참조되지 않는다. 입력란을 제거하고 이전 클라이언트 호환 및 기존 DB 값 보존을 위해 저장 필드는 유지한다. 기존 월간 비용은 서울 시간 기준 period_key, nanodollar, GLOBAL 및 ADMIN/CUSTOMER 예산·요청당 상한을 사용한다. 예산 미설정은 차단이고 0도 차단이며 서로 구분된다. 진행 중인 예약과 정산은 예약 생성 월에 귀속되며 불확실한 요청은 예약을 유지한다. 월간 사용률 표시에서 예약 누락을 수정했다.

기존 관리자 유료 모델 테스트는 `requestOpenAiModelTest`를 직접 호출하며 비용 예약·정산 경로를 거치지 않는 문제가 있다. 기존 공통 dispatch는 테스트 전용이고 고객 runtime도 비활성 상태다. 미터링 되지 않는 실제 유료 요청이 한도를 우회하지 않도록 관리자 유료 테스트는 서버 및 화면에서 임시 차단한다. 비생성 모델 목록 확인은 유지한다. 비용 예약·정산 코드는 변경하지 않았다.

핵심 미완료: USD 일간 한도 저장과 기간별 집계, 일간·월간 원자적 예약, 자정·월말 이월 미정산 금액의 잠금·귀속, 관리자 유료 테스트 예약·정산 통합, 일간 현황 및 설정 화면, 실제 DB 동시성 및 경계 검증. 기존 한도·권한·예산을 임의로 변경하거나 안전하지 않은 전송을 활성화하지 않았다. 따라서 6-B 완료 및 7단계 진입 준비로 판단하지 않는다.

검증: 유료 테스트가 DB 연결·자격 증명·외부 호출 전에 차단되는 모의 테스트 1개, 기존 비용 예약·정산 회귀 12개, TypeScript 및 변경 파일 ESLint, diff 검사를 통과했다. TEST DB의 모델·가격·설정·감사·비용 해시와 가격 71·72는 이전 6-A 확인값과 동일하다. 실제 인증 ADM PC·모바일 및 실제 유료 호출은 미검증이다. 스키마와 실제 DB는 변경하지 않았고 운영 반영 및 개발 서버 재시작도 하지 않았다.

## TDKON AI 관리 간소화 6-B-2 (2026-12-21)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | PASS | 기존 월간 예약·정산·시간대·직접 호출 및 6-B-1 조사 |
| 2 | IN_PROGRESS | 일일 계산 기반 및 기존 월간 경계 보호; 일일 원자적 예약 미구현 |
| 3 | TODO | 서버 사용 현황과 관리자 저장·권한·이력 구현 |
| 4 | IN_PROGRESS | 기존 월간 다중 연결 회귀 통과; 일일 정책은 미검증 |
| 5 | BLOCKED | 기존 DB 해시 보존 확인; 일일 통합 구현 및 검증 대기 |

6-B-2 중간 결과 — 부분 구현 (2026-12-21): 서울 일일 경계 계산과 나노달러 BigInt 일일 한도 판정 함수를 추가했으나 실제 예약 서비스에 연결하지 않았다. 미설정 시 일일 한도 추가 적용 없음, 0은 차단으로 모델링했으며 기존 월간 미설정·0 차단 정책은 유지한다. 기존 월간 예약은 잠금 대기 중 월이 바뀌면 이전 월에 신규 예약을 생성하지 않도록 `BUDGET_PERIOD_CHANGED`로 안전하게 거절한다. 유료 관리자 테스트 차단은 유지한다.

DB 보호 검사에서 기존 cache-write 컬럼의 ORM 선언 순서가 실제 TEST·PRODUCTION 추가 마이그레이션 순서와 다른 것을 발견해 선언 순서만 수정했다. DB 구조 및 데이터는 수정하지 않았다. 실제 DB 합성 테스트는 기존 관리자 가격 및 응답 증빙 요구사항에 맞게 fixture를 보완했고, 기존 검사·검증 조건은 유지했다. TDK_POS_TEST MariaDB REPEATABLE-READ 독립 연결로 기존 월간 예약 경쟁, 중복·해제, rollback, 정산 경쟁·rollback, 미확정, 초과 정산을 확인했다. 합성 행 정리 후 보호 테이블 해시 일치. 해당 테스트의 모델·권한 context는 모의이며 새 일일 한도 테스트는 아니다.

검증: 일일 자정·윤년·연말 계산, 정수 한도 경계, 기존 정책·예약·정산·유료 테스트 차단 등 24개 테스트 및 provider 모의 5개 통과. TypeScript·변경 파일 ESLint·diff 검사 통과. 실제 유료 호출, 운영 변경, 개발 서버 재시작 없음.

핵심 미완료: 일일 한도 저장·감사, 실제 일간 집계 및 일일/월간 단일 트랜잭션 예약, 기간을 넘는 미확정 예약의 집계, 관리자 현황 데이터, 새 일일 정책의 독립 DB 연결 동시성·정산·기간 경계 검증. 사용자 요구상 핵심 기능 완료 전 6-B-3 진행 불가. 실제 DB 통합 테스트의 1차 스키마 순서 불일치와 2차 관리자 미검증 증빙 문제는 상기 원인 수정 후 재실행하여 통과했다.

## TDKON AI 관리 간소화 6-B-2B (2026-12-21)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | PASS | 월간 원장·DB 시간대·보안 API 조사 |
| 2 | PASS | 일일 한도 저장·revision·감사 및 관리자 API |
| 3 | PASS | 기존 예약·정산 기반 일일 집계와 사용 현황 |
| 4 | PASS | 격리 TEST DB 저장·감사·집계 및 회귀 검증 |
| 5 | PASS | 데이터 보존 및 미적용 상태 확인; 합성 테이블 관리자 삭제 확인 |

6-B-2B 결과 — 구현 완료·통합 검증 대기 (2026-12-21): `system_settings.ai_daily_budget_v1`에 나노달러 문자열 또는 null과 revision을 저장하며 `PUT /api/admin/ai/costs`의 daily 분기로 기존 OWNER·재인증·동일 출처 검증을 적용한다. 한도 변경과 관리자, 변경 전후 금액 감사 기록은 단일 트랜잭션이며 revision 충돌·숫자 검증을 유지한다. 신규 설정의 null은 일일 미설정, 0은 저장 가능한 별도 값이다. 어느 값도 6-B-2C 이전에는 실제 호출을 제한하지 않으며 GET에 `NOT_ENFORCED`로 명시한다. 월간 값과 기존 원화 데이터는 변경하지 않았다.

기존 예약 생성 시각과 서울 시간 날짜에 귀속하여 정산완료 금액, RESERVED 금액과 그 중 미확정 금액을 기존 예약·dispatch 테이블에서 구분한다. 미확정은 예약의 부분집합으로 중복 합산하지 않고 RELEASED를 제외한다. 정산 증빙이 빠진 경우 및 DB 시간대를 신뢰할 수 없는 경우 일일 상태는 `UNAVAILABLE`이며 0으로 대체하지 않고 월간 현황은 유지한다. 기존 월간 잔여액도 문자열 정밀도로 제공한다. DB DATETIME은 생성 당시 DB의 로컬 시간이며 TEST DB는 SYSTEM/KST이다. 과거 DB 시간대가 변경된 기록은 확인할 수 없으므로 과거 일간 귀속에는 이 제약이 있다. 기간을 넘긴 미정산 건의 후속 정책 및 일일 한도 적용은 6-B-2C/2D 대상이다.

격리 TEST DB 합성 테이블에서 미설정·저장·독립 연결 재조회·수정·충돌·서버 입력 검증·감사 전후값·감사 실패 롤백, 일일 시작·종료 경계, 정산 350000000·예약 70000000·그중 미확정 20000000·총 420000000 나노달러, 설정 2000000000 대비 잔여 1580000000, 해제·일자 제외·정산 중복 방지·동시 revision 충돌을 확인했다. 각 실행 전후 보호 테이블 행 해시는 일치했다. 실제 TEST 조회는 일일 미설정·0 사용·NOT_ENFORCED 및 기존 월간 미설정을 확인했다. 일일 API 권한 및 혼합 요청 테스트를 포함한 관련 25개, TypeScript·ESLint·diff 검사 통과. 실제 인증 ADM 화면은 미검증이고 유료 테스트 차단은 유지된다.

테스트용 물리 합성 테이블 7개를 생성한 후 TEST 계정에 DROP 권한이 없어 테이블 삭제에 실패했다. 합성 행은 모두 삭제했고 해당 테이블은 빈 상태이다. `tests/cleanup-daily-test-tables.sql`에 이번 실행의 고정 이름만 나열한 관리자 정리 SQL을 준비했으며 사용자에게 요청했다. 이후 테스트는 DROP 권한 선확인 후에만 합성 테이블을 만들도록 변경했다. 기존 TEST 모델·가격·설정·비용은 유지되었다. 감사 로그는 이전 작업 이후 OWNER_SECURITY_AUTH_SUCCEEDED 1건이 추가됐으며 본 격리 테스트의 전후 해시는 일치한다. 실제 운영 DB·서비스는 변경하지 않았고 서버도 재시작하지 않았다.

6-B-2B 후속: 사용자가 TEST DB 관리자 권한으로 정리 SQL을 실행했고, information_schema 읽기 전용 확인에서 합성 테이블 7개가 모두 삭제된 것을 확인했다.

## TDKON AI 관리 간소화 6-B-2C (2026-12-21)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | PASS | 일일 집계·잠금·격리 수준과 이전 합성 테이블 정리 확인 |
| 2 | PASS | 일일·월간 단일 트랜잭션 예약과 기간 경계 보호 구현 |
| 3 | PASS | 격리 TEST DB 독립 연결 경쟁 및 기존 기능 회귀 |
| 4 | PASS | 데이터 보존·미검증 항목·결과 기록 |

6-B-2C 결과 — 구현 완료·후속 통합 검증 대기 (2026-12-21): 공통 `reserveAiCost`는 기존 GLOBAL → 목적 영역 잠금 후 일일 설정을 잠금 읽기하고, 일일 한도가 설정된 경우 동일 트랜잭션에서 잠금 읽기로 정산·미정산 금액을 다시 집계한다. REPEATABLE READ에서 선행 일반 읽기로 생긴 이전 snapshot을 사용하지 않는다. 일일·월간 조건 중 하나라도 실패하면 예약 전체가 롤백되고, 단일 예약 기록을 두 기간에 사용한다. 일일 미설정은 기존 월간 정책을 유지하며 0은 신규 예약 차단이다. 설정 변경과 예약은 일일 설정 행 잠금으로 직렬화한다.

날짜·월은 잠금 대기 후와 삽입 직전에 다시 확인하고, 일일 한도가 적용되는 경우 DB가 실제 기록한 생성일을 서울 날짜로 변환해 검사한다. 집계 실패·오류 및 확인 불가 시 `DAILY_BUDGET_UNAVAILABLE`, 한도 초과 시 `DAILY_BUDGET_LIMIT`으로 차단한다. 과거 DB 시간대 변경 이력이 불명확하므로 일일 한도의 신뢰 가능한 기준점이 없고 현재 월에 이미 예약 기록이 있으면 `DAILY_COST_ORIGIN_UNCONFIRMED`로 차단한다. 비어 있는 월에서 첫 예약을 승인할 때만 `system_settings.ai_daily_budget_verified_origin_v1`에 기준 월·DB offset을 같은 트랜잭션으로 남긴다. 이후 기준점의 offset이 현재 DB offset과 다르거나 데이터가 손상되면 차단한다. 이 보수적 정책은 기준점 없는 월에 이전 예약이 있으면 당월 일일 제한을 즉시 이용하지 못한다. 월 경계 미정산·역사 시간대 전체 검증은 6-B-2D 대상이다. 관리자 화면 API는 일일 미설정, 공통 예약 경로 적용, 한도 도달과 집계 불가를 구분한다. 공통 예약 경로의 적용 상태이며 비활성 QR·통역 실행이나 관리자 유료 테스트 활성화를 의미하지 않는다.

독립 연결 TEST MariaDB REPEATABLE-READ 합성 시험에서 일일만 초과·월간만 초과·양쪽 초과·미설정, 경쟁 시 1건, 정확히 한도 일치, 중복, 잠금 전 snapshot과 설정 변경 경쟁, 집계 불가, 출처 미확인, 잠금 대기 중 날짜·월 변경, 삽입·예산 갱신 실패 rollback, 정산 후 금액과 해제, 모의 provider 미호출 및 정상 경로를 확인했다. 모델 자격 context와 테스트 시각·설정 키는 격리 목적의 모의이며 실제 승인 자격·유료 API 검증이 아니다. 별도 기존 월간 테스트는 정산 경쟁·rollback·미확정·초과 정산을 통과했다. 합성 설정·기준점·예산·예약·모델·직원·dispatch 행은 정리됐고 보호 대상 해시가 각 실행 전후 일치했다. 별도 합성 테이블은 생성하지 않았다. 6-B-2B의 테이블 7개가 없는 것도 시작 시 읽기 전용 확인했다.

검증: 예약·설정·권한·가격 및 차단 테스트 27개, provider 모의 5개, 연결별 임시 테이블의 모델 권한·일일 설정 회귀, TypeScript·변경 파일 ESLint·diff 검사 통과. 실제 TEST 모델 및 가격 71·72, 설정·감사·비용 해시는 6-B-2B 확인값과 같다. 실제 일일 한도는 미설정이고 DB에 기준점을 만들지 않았다. 관리자 유료 테스트는 계속 차단되며 실제 유료 호출, 운영 DB/서비스 변경, 기존 개발 서버 재시작은 없다. 실제 인증 ADM 화면, 활성 QR·통역 실호출 및 장시간 월 경계·이전 기간 미정산의 종합 검증은 미실시이며 6-B-2D에서 진행한다.
6-B-2C 시간대 제한: 기준점에 저장한 offset과 현재 offset 비교는 중간에 DB 시간대가 바뀐 뒤 원래 값으로 복구된 이력까지 증명하지 못한다. 이러한 외부 설정 이력과 과거 기간의 미정산 비용은 6-B-2D 운영 검증에서 별도로 확인해야 한다.

## TDKON AI 관리 간소화 6-B-2D (2026-12-21)

정책 변경으로 6-B-2D와 예정된 6-B-3·6-B-4는 아래 계획으로 대체한다. 기존 내역은 보존한다.

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | IN_PROGRESS | 기간 귀속·미정산·DB 시간대 및 연결 풀 조사 |
| 2 | TODO | 기간 경계 안전 차단 및 시간대 신뢰·복구 처리 |
| 3 | TODO | 독립 TEST DB 지연 정산·기간 경계 동시성 검증 |
| 4 | TODO | 기존 안전장치 회귀·데이터 보존 및 결과 기록 |

6-B-2D 조사 중: 정산은 예약의 `periodKey`를 이용해 해당 월 원장을 갱신하고, 일일 집계는 예약 생성일을 사용한다. 이전 기간 RESERVED 예약은 일일 한도 적용 시 차단하며 다른 월의 RESERVED 예약은 월간 예약도 차단한다. 연결 풀에는 세션 시간대 초기화가 없고 일일 집계 시 현재 세션의 시간대와 offset을 확인한다. 현재 offset 비교만으로 중간 변경 후 복구된 이력을 증명할 수 없다. 실제 DB 및 경계 동시성은 이번 조사에서 아직 검증하지 않았다.

모의 회귀 10개 통과: 서울 자정·월·연도·윤일 계산, 잠금 대기 중 경계 변경, 예약 및 유료 관리자 테스트 차단. 최초 실행은 TypeScript 및 경로 별칭 로더 누락으로 실패했고 `--experimental-strip-types --loader ./tests/ai-model-management-test-loader.mjs`로 재실행했다. 실제 DB 통합 검증 결과로 간주하지 않는다.

## AI 관리 정책 변경 — 질문 횟수 중심

### 2026-12-22 접근 토큰별 정책으로 변경

최종 연결 결과는 아래 단계의 PASS 및 6-B-S2 최종 검증 기록을 기준으로 한다. 이전 부분 구현 기록은 개발 이력으로 보존한다.

추가 변경: 정확한 사전 입력 토큰 계수 대신 기본 질문 500 유니코드 코드포인트, 최근 대화 5쌍, 전체 입력 200,000 UTF-8 바이트를 사용한다. 기본 출력 토큰은 1,000이며 기존 명시 설정은 보존한다. 응답 설정은 기존 정책 revision·감사에 통합하고 기존 값은 마이그레이션으로 덮어쓰지 않는다. 실제 소유자 검증 대화 이력과 모델별 출력 파라미터는 연결 전까지 임의로 사용하지 않는다.

6-B-S2 입력 제한 보완 (2026-12-22) — 부분 구현: 응답 정책의 질문 길이·대화 쌍·바이트·출력 한도를 추가하고 TEST DB에는 nullable 컬럼만 추가해 기존 값을 보존했다. 고객/직원 요청 조립기는 500 코드포인트를 검사하고 내부에서 소유권이 확인된 것으로 전달된 이력만 최근 5쌍으로 제한한다. 직렬화된 현재 요청의 역할 지시사항과 입력 전체가 바이트 상한을 넘으면 오래된 이력을 먼저 제거하며 필수 데이터만으로 초과하면 차단한다. 현재 공개 요청 준비 경로에는 소유자 검증 이력 저장소가 연결되지 않아 이력을 전달하지 않는다. 실제 provider의 모델·출력 등 추가 필드까지 포함한 전체 크기 확인도 별도로 필요하다.

기본 200,000바이트 근거: TEST DB의 공개 메뉴 33개·활성 지식 0건과 테스트 질문으로 구성한 현재 직렬화 요청은 13,121바이트였다. 이는 단일 시점 표본이며 추후 지식 증가와 모델 컨텍스트 적합성을 보장하지 않는다. 바이트는 토큰 수가 아니다. 관리자 모의 경로에서는 별도 입력 토큰 계수 호출을 제거하고 전체 모의 provider 요청 바이트와 질문 길이를 검사하며 1000 토큰 기본 출력 한도를 모의 요청에 넣는다. 모델의 실제 출력 파라미터·컨텍스트 한도 검증은 미완료다.

TEST DB 응답 설정 additive 마이그레이션, 저장·감사 롤백, 접근별 카운터 경쟁·revision 변경·중복·오류 롤백 및 기존 데이터 해시 확인을 통과했다. 기존 공개 요청 읽기 전용 시험의 해시도 일치했다. 관련 요청·정책 모의 테스트 13개, 관리자/질문/유료 차단 모의 테스트 8개, TypeScript 및 변경 파일 ESLint 통과. 실제 고객·직원 인증/목적별 자격을 카운터 트랜잭션에 결합하는 작업, 검증된 이력 소유권 및 실제 모델 출력 기능 검증은 미완료이므로 6-B-S2 완료와 6-B-S3 진행 가능으로 판단하지 않는다. 실제 유료 호출 및 운영 반영 없이 NOT_ENFORCED를 유지한다.

추가 간소화: 기존 접근 식별자가 유지되는 동안에만 횟수를 유지하고 신규 토큰·쿠키 삭제·다른 브라우저는 신규 고객으로 허용한다. 토큰 간 승계·추적 및 AI 전용 방문 세션은 구현하지 않는다. 초기 무제한·기존 인증·역할 및 공개 데이터 범위는 유지하며 실제 유료 호출과 NOT_ENFORCED 상태는 바꾸지 않는다.

6-B-S2 최종 보완 진행 (2026-12-22) — 부분 구현: `preparePublicAiRequest`는 기존 QR 공개 메뉴 목록에서 장바구니 전용 항목을 제외하고 이름·가격·설명·원산지만 선택하며 활성 AI 지식은 공개 메뉴에 연결되거나 메뉴 연결이 없는 항목의 제목·내용만 포함한다. 고객 질문과 메뉴·지식은 상위 지시사항과 별도 입력으로 구성한다. 직원 요청 준비는 기존 POS/HOS 인증을 먼저 사용하고 직원 역할을 사용하되 현재는 동일한 공개 자료만 제공한다. 인증 자체가 AI 목적 사용 권한을 부여하지 않는다. 기본 입력·출력 한도 10000·1000과 명시값 우선의 순수 설정 모델을 추가했으나 실제 계수·모델별 지원 검증에 연결하지 않았다.

TEST DB 읽기 전용 공개 데이터 투영 검사와 대상 테이블 해시 비교가 통과했다. 고객·직원 역할, 비공개 필드 제외, QR 사전 주문 분기 및 미인증 직원 차단은 모의 테스트로 검증했다. 기존 접근별 카운터의 이전 TEST DB 검증 결과는 그대로 유지한다. 이번 변경으로 새 DB 스키마나 합성 데이터는 추가하지 않았다.

미완료: 실제 고객/직원 인증의 카운터 트랜잭션 결합, 실제 AI 목적 권한 및 모델 자격 재검사, 실사용 전체 입력 토큰의 신뢰 가능한 로컬 계수 또는 보수적 상한, 모델별 출력 제한 확인, 실제 권한별 직원 전용 데이터, 주문내역 권한 및 실제 TEST DB 인증 통합. 기존 계수 함수는 모의 콜백이고 프로젝트에서 모델별 안전한 로컬 계수 근거가 확인되지 않아 실사용 한도 검증으로 취급하지 않는다. 6-B-S2 완료 및 6-B-S3 준비 완료는 아직 판단할 수 없으며 실제 유료 호출 차단과 NOT_ENFORCED를 유지한다.

검사 및 변경: 요청 구성·역할·인증 분기·기본 토큰값·유료 차단 모의 테스트 10개, TypeScript·변경 파일 ESLint·git diff --check 통과. `src/lib/ai-public-request-model.ts`, `src/lib/ai-public-request.ts`, `src/lib/ai-staff-identity.ts`, `src/lib/ai-token-limits-model.ts` 및 관련 테스트를 추가했다. 10000·1000은 설정 해석 모델의 기본값일 뿐 실제 provider 요청 제한으로 집행되지 않는다. 실제 유료 API 및 운영 환경 변경 없음.

추가 정책: 테이블 20회·외부 10회·직원 일일 50회는 각각 보관하는 기본 입력값이고 세 유형 모두 초기 무제한이다. 무제한에서도 접근별 횟수는 기록하며, 무제한 해제 시 기존 누적 횟수로 차단한다. 값과 무제한 여부는 독립 저장하고 기존 카운터는 초기화하지 않는다. 기존 이력의 제한 기본값 및 무제한 직원의 카운터 미생성 설명은 이 정책으로 대체된다. 실제 ADM 배치는 6-B-S4이며 실제 유료 호출은 차단한다.

추가 정책 구현·검증 (2026-12-22): 신규 설정 API의 `tableUnlimited`, `externalUnlimited`, `staffUnlimited`와 각 숫자 20·10·50을 별도로 저장한다. TEST DB의 `ai_assistant_policy`에 두 고객 무제한 컬럼을 추가했으며 기존 직원 일일 값이 NULL이면 DB 원본은 그대로 두고 조회 시 50으로 표시한다. TEST DB에는 실제 신규 정책 행을 저장하지 않았다. 독립 요청/접근별 모의 호출 경로는 고객·직원의 무제한 여부와 관계없이 카운터를 증가하고 제한된 경우에만 초과를 검사한다. 관리자는 별도 접근 카운터를 만들지 않으며 독립 사용량 요청은 기록한다.

독립 연결 TEST DB 합성 시험에서 무제한 고객·직원 누적, 기존 사용량을 반영한 제한 전환과 재무제한, 입력값 보존, 마지막 1회 경쟁·중복, 설정 변경 잠금 대기, SQL 오류 롤백을 확인했다. 정책 SQL 저장·감사 실패 및 이전 NULL 값 보존은 롤백 전용 트랜잭션에서 검증했고, 직원 유한 일일 제한도 모의 시계·롤백 전용 DB 시험으로 확인했다. 합성 정책·카운터·요청을 정리하고 보호 해시 일치를 확인했다. 이 결과는 provider 및 접근 인증이 모의인 테스트 경로의 검증이며 실제 유료 호출 집행이 아니다. 6-B-S2 기존 미완료 항목과 실제 ADM 화면(6-B-S4)은 남아 있고 `NOT_ENFORCED`를 유지한다.

추가 회귀: 정책·역할·고객 인증 분기 모의 8개와 관리자·토큰·유료 호출 차단 회귀 8개, TypeScript·변경 파일 ESLint·git diff --check 통과. 변경 파일은 `src/lib/ai-assistant-policy-model.ts`, `src/lib/ai-assistant-policy.ts`, `src/lib/ai-access-counted-mock.ts`, `db-migrations/20261222_ai_unlimited_policy.sql`, 관련 정책·DB 테스트 및 본 계획이다. 운영 환경 미반영·실제 유료 API 미호출.

기존 전체 일일 및 테이블 이용 회차별 제한은 신규 경로에서 대체한다. 고객은 서버가 검증한 개별 접근 기준으로 테이블 QR 기본 20회, 외부 메뉴 기본 10회이며 직원은 기본 무제한(선택적 서울 일일 제한), 관리자는 인증 후 무제한이다. 기존 설정·카운터 및 이력은 보존한다. 주문 전 이용을 허용하며 기존 주문 세션을 생성하지 않는다. 고객·직원 역할과 필수 데이터 접근 제한을 분리하고, 실제 호출·토큰 계수·ADM 화면과 비용 집계는 후속 단계에 연결한다. 실제 유료 호출은 차단하고 `NOT_ENFORCED`를 유지한다.

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 1 | PASS | 기존 접근 토큰 재사용 및 신규 정책·역할 검증 |
| 2 | PASS | 독립 요청과 접근별 카운터 원자화 및 TEST DB 경쟁 검증 |
| 3 | PASS | 기존 인증·모델 자격·최종 요청 크기 및 출력 제한 연결 |
| 4 | PASS | TEST DB 인증 통합·모의 provider·데이터 보존 및 회귀 검사 |

6-B-S2 최종 검증 — 완료. 고객 요청은 기존 QR 세션이나 외부 방문 쿠키로 확인하며 테이블 주문 승인 전에도 공개 메뉴를 사용한다. 직원 경로는 POS/HOS 인증과 기존 통역 목적 설정 및 모델 권한을 요구한다. 선정 모델 테스트는 HTTPS 동일 출처의 명시적 POST와 OWNER 재인증을 요구하며 기존 주문 모델 자격을 확인한다. 인증, 프로그램 기기 승인, 목적, 모델, 가격 버전과 API 접근을 카운터 트랜잭션에서 다시 확인한다. 그 사이 방문 권한이 철회된 경우 기록 없이 차단함을 TEST DB에서 확인했다.

요청은 완성된 Responses JSON 전체의 UTF-8 바이트를 확인하며 기본 한도 200,000바이트를 적용한다. 역할·현재 질문·공개 메뉴·지식은 유지하고, 들어갈 공간이 부족하면 이전 대화부터 제외한다. 서버가 제공한 이력의 접근 유형과 소유자 ID가 일치할 때만 최신 5쌍을 포함한다. 저장소에 해당 대화의 영속 저장·조회 경로가 없어 첫 질문과 합성 이력으로 검증했으며, 6-B-S3에서 실제 대화 저장 및 소유자 검증 조회를 연결한다.

공식 문서에서 GPT-6 Luna와 GPT-5.6 Luna의 Responses 지원과 `max_output_tokens`에 추론 및 가시 출력 토큰이 함께 포함되는 동작을 확인했다. 두 모델만 해당 어댑터에서 허용한다. 출력 설정 우선순위는 신규 명시값, 기존 목적별 명시값, 기본 1,000 순이다. 공유 TEST DB의 주문·통역 지정 모델이 비어 있어 GPT-6 Luna를 연결별 임시 설정에 지정해 모의 payload를 검증했다. GPT-5.6 Luna는 요청 조립 검사에서 다뤘으며 등록 해제 정책은 기존 모델 자격 검사를 따른다.

TEST DB 통합 검사에서 첫 주문 전 QR, 외부 방문자, POS/HOS 및 OWNER의 실제 인증 함수, 목적 및 모델 거부, 권한 철회, 이력 소유권, 제한 초과 시 미집계, 기존 누적을 반영한 제한 전환, 중복 방지, 커밋 후 provider 실행과 승인 가격 버전·토큰 기록을 확인했다. 연결별 임시 테이블은 연결 종료로 정리했고 보호 대상 26개 테이블의 해시는 전후 일치했다. MariaDB에서 사용할 수 있는 `FOR UPDATE`로 인증 읽기를 잠근 후 재검증했다. 관련 회귀 30개, TypeScript, 변경 파일 ESLint, git diff --check 통과. 신규 DB 스키마 변경 없이 실제 유료 호출 차단 및 `NOT_ENFORCED`를 유지한다.

6-B-S3 진행 가능. 공통 준비 경로에 승인된 실제 provider 및 대화 저장·조회 기능을 연결하고, 승인 후 실제 응답 품질과 다국어 동작을 검증한다. ADM 배치는 6-B-S4에서 진행한다.

정책 전환 부분 구현 (2026-12-22): `ai_assistant_policy`에 신규 설정을 독립 보관하도록 추가하고 기본값은 테이블 20·외부 10·직원 무제한으로 정의했다. 최초 조회는 기본값을 반환하되 저장하지 않는다. OWNER 인증과 기존 동일 출처·HTTPS 정책, revision 충돌·설정/감사 트랜잭션, 기본 역할 복원 확인을 지원하는 별도 API를 추가했다. 고객·직원 기본 역할과 5개 언어용 요청 지시사항 조립 함수를 분리했다. 지시사항은 데이터 접근 보안의 대체가 아니며 실제 AI 요청의 공개 데이터 필터는 아직 연결되지 않았다.

`ai_access_question_counts`는 접근 종류·서버 주체 ID·기간을 PK로 사용하며 `ai_usage_requests.access_type`을 nullable로 추가했다. 신규 테스트 전용 모의 경로는 기존 일일 전체·테이블 이용 회차 카운터를 사용하지 않고 독립 요청 기록과 접근별 카운터를 함께 커밋한다. 관리자와 기본 무제한 직원은 접근 카운터를 읽거나 잠그지 않는다. 직원 유한 제한은 직원 ID와 서울 날짜를 사용한다. 관리자 모의 경로도 새 카운터 경로로 전환했다. 실제 유료 호출은 차단 중이고 `NOT_ENFORCED`다.

QR 접근 조사: 유효한 동일 테이블 QR 토큰을 재스캔하면 `qr_session_id`를 재사용하며 첫 주문 전 session_id는 null일 수 있다. 외부 방문 쿠키는 만료 전 서버 `visitor_id`를 재사용하나 만료·삭제되면 새 방문자로 발급된다. `resolveAiCustomerAccess`는 기존 QR 인증 또는 만료·철회되지 않은 기존 방문 쿠키만 읽으며 호출자가 제출한 접근 종류를 사용하지 않고 세션을 생성하지 않는다. 아직 카운터/호출 경로와 원자적으로 연결되지 않았다. 쿠키 삭제·별도 브라우저를 사용하는 경우 익명 고객을 같은 사람으로 판별하거나 반복 재발급을 완전히 막을 수 없다. QR 초대 등으로 접근 토큰이 교체될 때 동일 방문자 연결도 아직 검증하지 않았다.

실제 TEST DB: 신규 정책·접근 카운터 테이블 및 기존 사용량 테이블의 nullable 접근 유형 컬럼을 추가했다. 합성 데이터로 테이블 20·외부 10의 마지막 1회 경쟁, 중복 방지, 직원·관리자 무제한의 카운터 미생성, SQL 오류 롤백과 접근 카운터 PRIMARY 인덱스를 확인했다. 직원 유한 일일 한도는 단일 연결의 롤백 전용 합성 트랜잭션에서 두 날짜 분리 및 초과 차단을 확인했다. 정책 저장·감사 실패 롤백도 롤백 전용 DB 시험에서 확인했으며 실제 설정값은 저장하지 않았다. 기존 모델·가격·설정·감사·예약·사용량·일일/회차 카운터의 보호 해시가 시험 전후 일치하고 합성 행은 정리됐다. 실제 사용자 인증·토큰 갱신 시나리오와 provider 호출은 모의하지 않은 DB 검증 대상이 아니다.

검증: 신규 정책·역할·라우트·고객 인증 분기 모의 테스트 8개, 관리자 모의 및 유료 차단 테스트 3개, QR 만료·인증 정책과 모델/가격 모의 회귀 18개, 기존 독립 사용량 TEST DB 회귀, TypeScript·변경 파일 ESLint·git diff --check 통과. 다국어 역할 전달은 문자열 시험만 했고 실제 모델 답변 품질은 검증하지 않았다.

미완료: 실제 고객/직원 인증 및 유형·토큰 갱신과 카운터의 단일 트랜잭션 결합, 실제 자격·전체 입력 토큰 검증과 데이터 접근 범위 구성, 신규 API의 실제 고객 호출 연결, 토큰 설정과 ADM 화면, 기존 이력과 신규 비용 통계, 실제 역할 응답 품질, 설정 변경/접근 허용 경쟁 및 성능 측정. 신규 제한과 역할은 실사용 집행 상태가 아니며 6-B-S2 완료 또는 6-B-S3 준비 완료로 간주하지 않는다. 운영 DB 변경·배포·유료 API 호출은 없었다.

비용 예약과 일일·월간 비용 잠금의 자원 및 유지보수 부담을 줄인다. 외부 결제는 OpenAI에서 관리하며 TDKON은 질문 횟수·토큰을 제한하고 실제 사용량 및 비용을 통계로 기록한다. 기존 비용·감사 데이터 및 미완료 요청은 보존한다. 횟수 제한이 준비되기 전에 기존 유료 호출 안전장치를 제거하지 않는다.

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 6-B-S1 | IN_PROGRESS | 실제 호출 흐름과 기존 데이터 조사, 안전한 전환 및 레거시 호환 설계 |
| 6-B-S2 | PASS | 접근별 카운터 및 실제 인증과 요청 준비의 TEST DB 통합 |
| 6-B-S3 | PASS | 실제 provider와 기존 ADM 테스트 연결, 실제 TEST 테이블 통합 시험 및 데이터 보존 |
| 6-B-S4 | PASS | ADM 6개 설정 영역, 승인 가격 버전별 실제 사용량 집계, TEST DB 및 PC·모바일 브라우저 검증 |

6-B-S4 순서: (1) 기존 설정 및 이력의 기록 방식 확인, 실제·모의 호출 구분과 승인 가격 버전별 집계 연결. (2) 기존 ADM 설정 화면의 6개 영역 구성 및 정책 API 연결. (3) TEST DB 합성 자료의 통합·보존 검사와 회귀·반응형 검증 후 결과 기록. 실제 유료 호출 차단 및 NOT_ENFORCED 상태를 유지한다.

### 2026-12-22 6-B-S4 완료 결과

| 항목 | 상태 | 검증 결과 |
| --- | --- | --- |
| 사용 모델 및 추론 수준 | PASS | 기존 저장 API·모델 자격·승인 가격 및 목적 권한 유지, 승인일 표시, 모델 설정 회귀 시험 |
| 질문 제한·응답 제한·역할 | PASS | 기존 정책 API, 영역별 저장, 무제한 입력 보존·0회·유효 범위·동시 변경 충돌·고객/직원 역할 복원 및 최종 Responses 요청 구성 확인 |
| 오늘·이번 달 사용량과 비용 | PASS | 서울 자정·월 경계, 호출 당시 모델 및 가격 버전, 일반·캐시 입력과 출력 토큰의 정확한 합계. 추론 토큰 중복 과금 없음 |
| 미확인 사용량·가격 및 중복 | PASS | NULL 사용량과 계산 불가 가격의 별도 집계, 모의 호출 제외, 기존 예약 요청 ID·멱등 식별자 중복 거부 및 출처 미확인 이력 별도 안내 |
| USD·KRW 및 조회 성능 | PASS | 집계 시 정밀 정수 계산, 표시 시 반올림, 기존 환율 설정 재사용. 월 기간 인덱스 활용, 최초 진입·수동 조회만 수행 |
| 기존 ADM 모델 테스트 및 화면 | PASS | 기존 테스트 API와 차단 정책 유지, 실제 인증된 기존 TEST 서버 PC 2열·모바일 1열, 화면 입력·새로고침·조회 실패 시 기존 결과 유지·저장 실패 시 입력 유지 확인 |
| TEST DB 통합·기존 데이터 보존 | PASS | 실제 테이블의 합성 가격·사용량 및 정책 SQL을 외부 호출 없이 검증하고 롤백 후 11개 테이블 해시 일치. 브라우저 전용 인증 자료 정리 후 13개 테이블 해시 일치. 기존 공통 호출·모델 권한 격리 회귀도 통과 |

기존 AI 모델 관리 메뉴 및 등록·가격 승인 화면을 유지했다. 기본 설정은 사용 모델, 질문 횟수, 응답 제한, 고객/직원 역할, 사용량·비용, 모델 테스트 순으로 구성했다. 비용 제한·예약/정산·OpenAI 비용 조회 UI를 제거했으며 기존 예약/정산 코드와 데이터는 보존했다. 기존 예상 비용 계산기의 참고 환율 입력은 기존 저장 환율에 연결하고, 저장된 환율을 실제 비용 참고 원화 환산에 적용한다. 정책 최대 출력 설정의 기존 명시값과 공통 설정의 우선순위도 보존했으며 질문/역할만 저장할 때 기존 출력 제한을 덮어쓰지 않는다.

기존 독립 요청의 실제/모의 호출 식별 정보가 없어 `db-migrations/20261222_ai_usage_provider_kind.sql`로 nullable `provider_kind` 열 1개를 TEST DB에 추가하고 재실행 및 기존 열의 해시 일치를 확인했다. 앞으로 실제 호출은 REAL, 테스트는 MOCK 기록을 남긴다. 기존 출처 미확인 행의 값을 변경하지 않았으며 확인 가능한 실제 비용 합계와 구분한다. 이전 예약 흐름은 모의 전용 실행 코드로만 연결돼 있고 실제 provider 출처 및 UTC 시각 증거가 없어 이력을 임의로 실제 비용으로 합산하지 않는다. TEST DB 기존 예약 행은 0건이었다. 중복된 기존 요청은 요청 ID 및 멱등 해시로 제외한다. 추가 캐시 쓰기 등의 과금 정보가 부족한 경우 가격 계산 불가로 표시한다. 영구 스키마 변경은 출처 열 추가뿐이며 새 인덱스·집계 테이블 없음.

검증: 단위·회귀 29개, `tests/ai-usage-summary-db.integration.mjs` 실제 TEST DB 통합, `tests/ai-assistant-call-db.integration.mjs` 및 `tests/ai-order-model-permission-isolated.integration.mjs` 회귀, `tests/ai-settings-s4-browser.mjs` 실제 기존 개발 서버 인증 브라우저 PASS. 정책 저장은 실제 테이블에서 테스트 외부 트랜잭션으로 롤백하고, 브라우저 저장 실패 응답은 모의하여 입력 보존을 확인했다. TypeScript·변경 파일 ESLint·git diff --check PASS. 실제 유료 API 및 모델 답변 품질은 미실행. API 키와 모델 미설정, 실제 관리자 유료 테스트 차단, 고객 서비스 미사용, NOT_ENFORCED 유지. 운영 DB·배포·개발 서버 재시작 없음.

6-B-S4 구현 PASS이며 7단계 진행 가능. 유료 테스트 전 사용자 승인, ADM API 키 등록 및 사용 허용, 모델 접근 확인·텍스트 지원 및 Standard 가격 승인·QR 목적 권한·모델과 추론 수준 저장, 서버 허용 플래그의 별도 설정 및 OWNER 재인증이 필요하다. 이번 작업에서 허용 플래그는 적용하지 않았다.

6-B-S3 최종 보완 순서: 공통 호출과 Responses 전송기 연결 → 기존 ADM 테스트 API 및 결과 화면 연결 → 실제 TEST 테이블에서 모의 응답으로 검증 및 보존 확인. 유료 호출은 기본 차단 상태에서 검증한다.

### 2026-12-22 6-B-S3 최종 보완 결과

| 항목 | 상태 | 검증 결과 |
| --- | --- | --- |
| 실제 Responses provider 및 공통 호출 | PASS | 기존 OpenAI HTTP 전송기 재사용, 최종 payload 1회 전송, 커밋 후 호출, 정상·불완전·오류 및 미확인 사용량 처리 |
| 기존 ADM 모델 테스트 | PASS | 기존 OWNER·재인증·동일 출처·HTTPS·모델 자격·시간 제한 유지, 질문과 답변·추론·시간·토큰 및 오류 결과 처리, 실제 POST 모의 응답 시험 |
| 실제 TEST DB 전체 흐름 | PASS | 실제 인증·접근 카운터·독립 요청·대화 테이블에서 커밋된 합성 행을 사용하고 별도 연결로 커밋 확인. 공유 설정·모델 자격 및 관련 감사 자료만 연결별 임시 테이블에 격리 |
| 중복 및 오류 처리 | PASS | 이력 변경 후 재전송, 동시 제출 1회 실행, 다른 소유자 격리, 최신 5쌍, API 오류·미확인 사용량·불완전 응답·저장 실패 후 재호출 방지 |
| 데이터 보존 및 유료 호출 차단 | PASS | 합성 행만 정리하고 27개 보호 대상 테이블의 전후 해시 일치. API 키·모델 미설정, 실제 유료 테스트 허용 환경 변수 미설정 확인 |

기존 프로젝트에는 OpenAI SDK 의존성이 없어 기존 공식 Responses HTTP 전송기와 암호화 자격 정보를 활용했다. SDK 자동 재시도 없이 단일 HTTP 요청을 전송하며, 토큰 사용량과 호출 당시 승인 가격 버전을 기존 독립 요청에 기록한다. 비용 예약·정산은 신규 경로에 추가하지 않았다. 공식 Responses 요청·응답 형식 및 출력 상한에 따른 incomplete 상태는 OpenAI 공식 문서에서 확인했다.

실제 TEST DB 시험은 `tests/ai-assistant-call-real-db.integration.mjs`로 수행했다. 인증·대화 이력·카운터·사용량은 실제 테이블을 사용했다. 공유 API 키·모델·승인 가격을 변경하지 않기 위해 해당 설정·자격 자료만 연결별 임시 테이블에 두었다. 실제 API 호출 대신 합성 응답을 사용했고, 기존 ADM POST에서 키·모델·가격 미설정 차단, 실제 응답 형식 추출 및 관리자 카운터 미증가를 확인했다. 실제 호출 허용 조건은 테스트 프로세스에서만 합성 자격 정보 및 fetch 응답으로 검증했다. 기존 운영 DB·TEST DB 설정·영구 스키마 변경 없이 테스트 자료를 정리했다.

관련 모의 단위·회귀 24개, 신규 실제 TEST DB 통합 및 기존 격리 DB 통합, TypeScript, 변경 파일 ESLint, git diff --check를 통과했다. 실제 유료 호출 및 모델 응답 품질, ADM 브라우저 화면 실동작은 미검증이다. 기존 고객 서비스 차단 및 NOT_ENFORCED 유지. 관리자 유료 테스트는 기본 차단이며 사용자 승인 후 서버의 `AI_ASSISTANT_PAID_TEST_ENABLED=true` 허용, ADM API 키 등록·사용 허용·모델 목록 확인, 모델의 텍스트 지원·Standard 가격 승인·QR AI 목적 권한·모델 및 추론 수준 저장, OWNER 재인증과 클릭 확인이 필요하다. 이번 작업에서는 허용 설정을 변경하거나 개발 서버를 재시작하지 않았다. 6-B-S3 구현 PASS, 실제 유료 검증 미실행, 6-B-S4 진행 가능.
| 7 | 7-A PASS / 7-B 조건부 가능 | 전체 호출 경로 및 TEST DB 최종 검증 완료. 실제 유료 호출 및 답변 품질은 사용자 승인 이후 7-B에서 검증 |

7-A 순서: (1) 1~6단계 이력과 현재 실제 호출 경로·권한·테스트 환경 및 마이그레이션 확인. (2) 발견한 유료 호출 우회 또는 TEST HTTPS 준비 결함만 최소 보완하고 실제 TEST DB·모의 provider·회귀 검증. (3) 관리자 유료 테스트 및 종료 절차, 품질 평가 범위와 운영 반영 준비를 기록한다. 실제 유료 호출, 운영 DB 접근, 기존 서버 재시작 및 실제 환경변수 변경은 하지 않는다.

7-A 최종 결과 (2026-12-22) — PASS. 관리자 실제 호출의 TEST DB 및 서버 런타임 조건, 검증된 HTTPS·동일 출처를 강제하고 이전 직접 모델 테스트 helper를 차단했다. TEST 전용 개발 TLS 프록시 검증 및 긴 정상 응답의 저장·이력 적용 한도를 보완했다. 실제 TEST DB 22개 AI 테이블 및 24개 보호 테이블 해시, 공통 인증·모의 Responses 전송·대화·카운터·중복 방지·MOCK 비용 제외 및 27개 보호 테이블 해시 일치, 긴 답변 롤백, 공개 데이터 투영, 기존 실제 ADM OWNER 설정·차단 상태 조회, 독립 TLS 검증, 관련 단위/회귀·TypeScript·ESLint·git diff --check PASS. S3/S4의 DB 사용량·비용 및 PC/모바일 검증 결과 재사용. API 키·모델·암호화 마스터 키 미설정, 유료 호출 차단 및 NOT_ENFORCED 유지. DB 스키마·기존 데이터 변경, 운영 DB 접근·배포, 기존 서버 재시작·환경변수 변경 및 실제 유료 호출 없음. 7-B는 필요한 사용자 설정 및 승인 이후 조건부 가능하며 실제 ADM HTTPS 기동·키 등록·유료 요청 및 답변 품질은 미검증이다. ADM 단발 질문의 한계와 메뉴/역할/언어/대화 품질 검증 방법, 운영 마이그레이션 및 시작·종료 절차는 `checkpoints/20261222-ai-7a-final-integration.md`에 기록했다.

### TDKADM OpenAI API 관리 결제 정보 제거 (2026-12-22)

| 단계 | 작업 | 상태 |
|---|---|---|
| 1 | 결제 필드 UI·요청 검증·system_settings 저장 및 AI 기능 의존성 확인 | PASS |
| 2 | 등록·수정·조회에서 결제 필드 제거 및 기존 보안·데이터 보존 | PASS |
| 3 | TEST DB 격리 등록·수정, 실제 ADM PC/모바일 확인, 관련 회귀 및 정적 검사 | PASS |

결과: OpenAI 관리 화면의 공통 표시 그룹 및 입력 모델에서 결제 정보 제목, 카드사·별칭·마지막 4자리·메모를 제거했다. 서버가 동일한 관리 필드 목록을 사용하므로 신규·수정 요청에 해당 필드를 요구하지 않으며 기존 `system_settings` 결제 관련 네 행은 조회·쓰기·삭제 대상에서 제외한다. DB 컬럼 또는 스키마 변경 없음. 실제 TDK_POS_TEST 연결 전용 임시 테이블에서 합성 API 키 등록·수정, 기존 결제 행 해시/원본 비교, 암호화·마스킹·ON/OFF·감사 이력·모의 모델 목록 조회 PASS. 기존 인증된 ADM의 API 관리·모델·AI 기본 설정·사용량 조회 정상, Chrome PC/모바일의 상세·팝업·저장 요청 형식과 레이아웃 PASS(브라우저 쓰기는 모의 응답, 실제 저장은 격리 DB에서 검증). 14개 보호 테이블 해시 일치. 관련 단위·회귀 14개, TypeScript, 변경 파일 ESLint, git diff --check PASS. 기존 실제 API 키/암호화 마스터 키·가격·모델·서버 설정 변경 및 재시작, 실제 유료 호출, 운영 접근/배포 없음. 고객·직원 서비스 차단 및 NOT_ENFORCED 유지. 실제 OpenAI 연결과 결제는 미실행. 기존 결제 설정 행은 향후 별도 승인된 정리 대상으로 보존. 체크포인트 `checkpoints/20261222-openai-billing-info-removal.md`.

### 7-B-2 API 암호화 마스터 키 자동 관리

| 단계 | 작업 | 상태 |
|---|---|---|
| 1 | 기존 암호화·관리 API·TEST HTTPS·NAS 배포 구조 조사 | PASS |
| 2 | 서버 초기화·비밀 저장소·ADM 상태와 NAS 영구 볼륨 연결 | PASS |
| 3 | 실제 TEST DB와 인증된 HTTPS ADM 브라우저에서 검증 | PASS |
| 4 | 회귀 검사·백업/복구 절차·체크포인트 기록 | PASS |

기존 ADM은 서버 환경변수만 확인한다. TEST는 별도 비공개 파일을 명시적으로 로드할 때만 기존 키를 전달하며, 운영 Compose는 NAS의 `.env.production`을 전달하지만 키 초기화와 영구 비밀 마운트가 없다. Compose 및 NAS 배포 스크립트의 로컬 사본을 확인했다. 운영 DB·서버에는 접근하지 않았다.

구현 및 로컬 검증: 실제 연결 DB 이름을 확인한 뒤 서버 시작과 함께 마스터 키를 초기화한다. 전용 디렉터리, 파일 접근 권한 및 원자적 게시를 적용했다. 기존 키 및 AES-256-GCM 자료 구조, 일반 API 키와 이전 비용 조회용 암호화 자료, 변경 감사·키 세대를 보존한다. 유실·손상·충돌은 ADM 복구 안내와 함께 쓰기·연결 테스트를 차단한다. 마스터 키에 새 DB 테이블이나 마이그레이션을 추가하지 않았다. 기존 키 호환, 두 프로세스 동시 시작, 프로세스 재시작, 잘못된 DB/파일 손상/경로 실패/기존 키 유실·충돌 등 새 테스트 4건 및 관련 회귀 23건 PASS. TypeScript와 변경 파일 ESLint PASS.

초기 확인에서 `TDK_POS_TEST` 읽기 전용 연결은 PASS였다. 당시 실행 승인이 거절되어 가상 키 실등록·교체, HTTPS ADM 브라우저 검증, TEST 앱 재시작을 보류했고 기존 TEST 비밀 및 DB 데이터를 변경하지 않았다. 운영 적용 조건과 백업·복구 절차는 `docs/openai-api-key-setup.md`에 기록했다. 체크포인트는 `checkpoints/20261222-ai-7b2-master-key.md`이다.

변경 코드 번들 및 오프라인 TEST fixture로 서버 초기화를 실행했다. 빌드 단계에서는 DB 조회·키 파일 생성이 없고 실행 시에만 두 작업이 수행되는 것을 확인했다. Compose 마운트와 빌드 컨텍스트 제외를 정적으로 확인했다. 초기 Next.js 빌드 시도는 완료 전 종료했다. Docker에서의 영구 보존은 확인하지 않았다.

최종 확인 PASS. 비공개 설정 파일을 제외한 현재 소스 사본에서 전체 Next.js TEST 빌드를 통과했다. PID 26600의 실제 연결 DB가 `TDK_POS_TEST`임을 확인한 후 승인된 TEST 앱을 교체했다. 새 앱 PID 13172와 기존 방식의 TLS 프록시 PID 13348에서 `https://192.168.0.54:3000/tdkadm`을 확인했다. 실제 Chrome에서 인증서·OWNER 로그인 및 재인증·마스터 키 준비·저장 버튼을 확인했다. 기존 OpenAI 설정 행이 0건인 경우에만 사용 OFF인 가상 키를 신규 등록하고 같은 앱 PID에서 교체했다. 두 저장의 성공 메시지, 마스킹, DB 암호문 복호화 및 변경 revision을 확인했다. 합성 자료 정리 후 15개 보호 테이블의 전후 해시가 일치했고 기존 마스터 키를 보존했다. 실제 유료 호출, 운영 DB 변경 및 운영 배포는 수행하지 않았다. NAS 전용 비밀 경로 준비와 별도 배포 승인 후 운영 반영이 가능하다.

NAS 배포 보완 PASS (로컬). 운영 비밀 bind mount 원본 누락으로 이미지 빌드 후 컨테이너 교체가 실패했다. 간단 배포와 승인 배포가 Docker 빌드 전에 운영 비밀 디렉터리를 준비하도록 연결했다. 기존 디렉터리와 파일은 유지하고 소유자·권한이 맞지 않으면 빌드·교체 전에 중단한다. 모의 배포에서 신규 생성, 기존 파일 보존, 잘못된 권한 차단 및 SSH 전송을 검증했다. NAS 비대화형 SSH 인증이 거부되어 실제 디렉터리 생성 및 운영 재배포는 미실행이다.

### 7-B 실제 AI 답변 및 사용량 검증

BLOCKED. `http://127.0.0.1:3000/api/db-test`에서 `TDK_POS_TEST` 연결을 확인했다. 유효한 TEST HTTPS ADM은 현재 열려 있지 않다. TEST DB를 읽기 전용으로 조회한 결과 OpenAI 키 메타데이터와 암호문 조각은 각각 0건이다. 사용자 지시에 따라 여기서 검증을 중단했다. `gpt-6-luna` 접근·가격 승인 및 AI 기본 설정 확인, 유료 답변, 모델·추론 수준, 응답 시간·토큰·비용 및 오늘·이번 달 집계 검증은 모두 미실행이다. 운영 API 키 복사, 설정 변경, 유료 호출은 하지 않았다.

TEST 키 저장 경로 복구 PASS. 확인된 HTTP TEST 앱을 기존 HTTPS 구성으로 재시작했다. `https://192.168.0.54:3000/tdkadm/security/api`에서 TLS 인증서, 실제 `TDK_POS_TEST` 연결, Chrome OWNER 재인증, 마스터 키 준비, 저장 버튼 및 동일 출처 저장 요청의 입력 검증 도달을 확인했다. 보호 테이블 15개의 전후 해시가 일치했다. 실제 TEST 키 등록과 유료 응답은 미실행이다.

### 실제 AI 답변 검증 및 QR 고객용 AI 도우미 연결

| 단계 | 작업 | 상태 |
|---|---|---|
| 1-A | TEST HTTPS·키 등록·모델 접근·가격 및 저장 설정 읽기 전용 확인 | PASS |
| 1-B | 사용자 승인 1회 범위에서 기존 TEST ADM의 실제 답변과 사용량·비용 확인 | PASS |
| 2 | 기존 QR 표시 영역에 고객용 AI 도우미 연결 및 TEST 모의 검증 | PASS |
| 3 | 명시 승인된 TEST 고객 실제 호출을 선불 API 잔액으로 허용 | PASS |

사전 확인에서 TEST HTTPS 인증서와 `TDK_POS_TEST` 연결, API 키 등록과 사용 ON을 확인했다. 해당 키의 성공한 모델 조회에 `gpt-6-luna`가 포함됐고, 모델·주문용 사용 및 Standard 가격이 승인된 상태였다. 주문/고객용 모델은 미선택이었고 추론 값은 `low`였다. 고객 역할은 기본값이고 테이블·외부 질문 횟수는 무제한, 질문 최대 500자, 출력 최대 1,000토큰이었다.

2026-12-22 TEST HTTPS ADM의 저장된 모델 테스트를 한 번 실행했다. `gpt-6-luna` / `none` 저장 후 기존 질문·출력 제한과 고객 역할이 동일함을 확인했다. Responses API는 2,869ms에 완료됐으며 입력 46, 캐시 입력 0, 출력 54, 추론 0토큰이다. 매장 공개 데이터를 전송하지 않는 ADM 테스트에서 모델은 매장 위치나 링크를 요청했다. 승인된 Standard 가격 버전 320으로 $0.0000316이 계산됐고 ADM의 오늘과 이번 달에 각각 1건과 동일 비용이 반영됐다. TEST 서버의 관리자 유료 테스트를 OFF로 복원했고 임시 검증 계정의 권한과 세션을 해제했다.

기존 QR 메뉴·주문하기·주문내역의 AI 표시 영역에 대화창을 연결했다. QR 언어를 기존 고객 실행 경로로 전달하며 인증, 공개 메뉴와 활성 지식, 질문·응답 제한, 서버 대화 이력, 중복 요청 방지와 사용량 기록을 재사용한다. TEST의 읽기 전용 확인에서 공개 메뉴 33건, 활성 AI 지식 0건이 조회됐다. 격리된 TEST DB에서 고객 인증, 대화 소유권, 제한, 멱등 처리와 가상 사용량 기록을 확인했다.

Chrome 모바일 360·390·430px에서 5개 언어의 가상 응답, 열기·닫기, 연속 질문, 중복 전송 차단, 제한과 오류 안내, 메뉴 분류·스크롤·장바구니 유지가 통과했다. 기존 QR 타이틀·웹툰·주문내역·장바구니 브라우저 회귀, 단위 테스트 27개, TypeScript 및 변경 파일 ESLint도 통과했다. 실제 TEST QR 세 화면에서 AI가 숨겨지고 서버가 고객 요청을 OpenAI 전송 전에 차단함을 확인했다. 추가 유료 호출, 실제 모바일 기기 검증, 운영 반영은 미실행이다. 고객용 실제 호출과 운영 공개는 기존 가용성·예산 차단 상태에서 보류한다.

2026-12-23 TEST 고객 유료 호출 활성화 승인을 받았다. 기존 서버 설정은 고객 호출과 예산 집행을 비활성화하며 TEST DB에 현재 월별 GLOBAL/CUSTOMER 한도와 일일 한도 설정이 없다. 기존 예약 경로에 이 세 한도를 설정해야 호출을 안전하게 활성화할 수 있다. 사용자가 한도 금액을 정하기 전에는 고객 실제 호출을 켜지 않는다. 모델·고객 접근 제한, 주문 기능과 운영 환경은 변경하지 않았다.

사용자는 TEST OpenAI API가 수동 선불 결제이며 잔액 소진 시 provider에서 호출이 중지된다고 확인하고, 앱의 별도 예산 한도 검사를 생략해 TEST 고객 호출을 허용하도록 추가 승인했다. 이 승인으로 TEST 서버 프로세스에만 `AI_ASSISTANT_PAID_CUSTOMER_TEST_ENABLED=true`를 설정해 재시작했다. 유료 관리자 테스트는 계속 차단된다. 실제 HTTPS에서 DB가 `TDK_POS_TEST`임을 확인하고 QR 홈과 주문하기에 도우미 표시, 대화창 열기·닫기 및 입력 가능 상태를 확인했다. 실제 질문은 전송하지 않았다. 사용자가 스마트폰으로 질문해 실제 응답과 비용을 확인한다. 테스트 종료 시 TEST 앱을 재시작해 위 플래그를 제거하면 고객 실제 호출이 다시 차단된다. TEST 전용이며 운영 미변경이다.

### 디지털 사이니지 이미지 로컬 저장 및 재생 안정화

| 단계 | 작업 | 상태 |
|---|---|---|
| 1 | 기존 TV 이미지 저장·재생·변경 감지 및 QR 갱신 조사 | PASS |
| 2 | 다운로드 검증, 로컬 재생, 오프라인 재실행 연결 | PASS |
| 3 | TEST 브라우저에서 다운로드·재생·복구·QR 회귀 검증 | PASS |

기존 `/tdktv/dp1`~`dp5` 플레이어는 TV별 서버 재생 목록과 이미지 버전을 읽고 일반 HTTP 캐시로 이미지를 표시했다. 미리 불러오기의 `onerror`도 완료로 처리했고, 슬라이드 인덱스나 화면 전환 변경 때마다 재생 목록 요청을 다시 시작했다. TV 영구 저장과 오프라인 문서는 없었다. 영상이 깨진 매장 환경의 직접 원인은 미확인이다. ADM 이미지 저장은 원본 파일명과 별개인 고유 저장 파일명을 발급한다. 기존 QR 인증코드 훅은 실시간 조회와 브라우저 만료 타이머를 사용한다.

TV별 재생 목록과 검증된 이미지 Blob을 IndexedDB에 한 트랜잭션으로 저장한다. 파일의 서버 저장 식별자를 사용하여 순서·표시 시간·이벤트 문구 변경 시 이미지 바이너리를 재사용한다. 새 파일은 다운로드·디코딩한 뒤 교체하고, 실패한 파일에 제한된 재시도와 대기 시간을 적용해 이전 재생 목록과 화면을 보존한다. 폴링은 슬라이드 전환과 독립적으로 10초마다 실행되고 `online` 이벤트에서 다시 연결한다. HTTPS에서는 `/tdktv/` 범위의 서비스 워커가 공개 TV 문서와 정적 자원만 저장한다. QR 인증코드 및 실시간 API 응답은 저장하지 않는다. DB 스키마·ADM 편집·운영 환경 변경 없음.

검증 체크포인트. 실제 `TDK_POS_TEST`의 DP1~DP5 전체에서 Chrome으로 기존 이미지의 로컬 Blob 표시와 HTTPS 오프라인 문서 준비를 확인했다. 실제 TEST 이미지 API에서 현재 버전이 200, 오래된 버전이 캐시 금지 404임을 확인했다. `tests/tdktv-playback-browser.mjs`에서 영문·중문 반복 재생, 설정 변경 시 동일 이미지 무요청, 깨진 교체 이미지의 제한 재시도와 기존 화면 유지, 연결 복구 후 변경 이미지만 받는 동작, QR 코드 갱신 및 오프라인 만료를 확인했다. 브라우저를 종료한 뒤 같은 프로필에서 연결 없이 다시 열어 재생하는 시험은 플레이어 시험 페이지와 전체 TEST 빌드의 실제 Next.js TV 페이지 모두 통과했다. 개발 런타임의 오프라인 재탐색에서는 동일 결과를 확인하지 못했다. TypeScript, 변경 파일 ESLint, 회귀 22건, 전체 TEST 빌드와 `git diff --check` 통과. 실물 TV 브라우저의 HTTPS·저장소 지원, 전원 재시작 및 기기 저장소 정리 정책은 미검증이며 운영 배포는 하지 않았다.

### 7-B-1 TEST API 키 등록 환경 준비 (2026-12-22)

| 단계 | 작업 | 상태 |
|---|---|---|
| 1 | 실제 TEST 서버·DB·암호화 자료·실행 계정·HTTPS 인증서·기존 보안 조건 확인 | PASS |
| 2 | TEST 전용 비밀 환경파일 및 기존 TLS 프록시 실행 준비, 격리된 HTTPS 저장 검증 | PASS |
| 3 | 사용자 승인 후 TEST 앱 재시작 및 실제 HTTPS ADM 브라우저 검증 | BLOCKED |
| 4 | 기존 데이터 보존·차단 상태·회귀 검사 및 결과 기록 | PASS |

실제 실행 환경 확인: `npm run dev`의 `node server.cjs`, HTTP `0.0.0.0:3000`, 실제 DB `TDK_POS_TEST` 확인. 기존 TLS 프록시와 Caddy는 실행 중이지 않으며 LAN IP `192.168.0.54`의 개발 인증서는 검증되었다. Windows 현재 사용자/컴퓨터 루트 저장소에 해당 CA는 미등록. TEST DB 일반 OpenAI 인증정보 및 비용 조회용 암호화 조각과 메타데이터는 모두 0건, 기존 마스터 변수 미설정. 운영 환경 및 실제 고객 API 키에는 접근하지 않는다.

준비 결과: 기존 마스터 키·암호화 자료가 없어 안전한 난수로 마스터 키와 별도 프록시 비밀을 생성했다. Git 제외 및 파일 ACL 보호된 `.env.test-ai.local`(앱 전용), `.env.test-https.local`(TEST·HTTPS 설정)을 신규 준비했고 기존 `.env.local`은 유지했다. 재시작 전 실제 TEST HTTP 서버에서 OWNER 조회의 마스터 미설정 및 안전한 동일 출처 저장 차단을 재현했다. 연결 전용 임시 테이블 및 실제 개발 인증서의 독립 TLS 경로를 이용한 가상 키 등록·복호화·마스킹·미설정/비인가/잘못된 출처 차단·기존 키 유지 PASS. 14개 보호 테이블 해시 일치. 사용자 승인 후 기존 개발 CA를 현재 사용자 신뢰 루트에 등록하고 기존 PID 38244 TEST 앱을 종료, 새 TEST 앱(127.0.0.1:3001) 및 기존 개발 TLS 프록시(192.168.0.54:3000) 실행에 성공했다. 실제 사용자 API 키 등록 및 OpenAI 연결 테스트는 하지 않는다.

실제 HTTPS API 재검증: 인증서·`TDK_POS_TEST`·마스터 키 로딩, 비인가/재인증 만료와 다른 출처·직접 HTTP 거부, 동일 출처의 본문 검증 도달을 확인했다. 실제 Chrome에서 임시 OWNER의 PIN 로그인 API와 Secure/HttpOnly 세션을 확인했고 ADM 로그인·API 관리 페이지는 HTTP 500이었다. Next.js가 `127.0.0.1`을 `localhost`로 정규화하면서 `/tdkadm` 별칭이 외부 rewrite가 되어 내부 HTTP 포트에 TLS 연결을 시도했다. `server.cjs`에서 TEST TLS 모드의 Next.js 호스트명만 `localhost`로 맞췄고, 로컬 Next.js 라우터에서 별칭이 내부 경로로 해석되는 것을 확인했다. 현재 앱은 재시작 승인 대기 중이다.

가상 키 암호화 저장 재검증 및 정리 후 15개 보호 테이블 해시 일치, 관리자 유료 모델 테스트 차단 및 주문·번역 비가용, 정책 `NOT_ENFORCED` 확인. TypeScript, ESLint, 단위·회귀 32건, `git diff --check` PASS. 재시작 후 `tests/ai-7b1-registration-readiness.integration.mjs --live-https`로 OWNER 재인증, API 관리, 두 경고 해제, 저장 버튼 및 AI 설정 화면을 확인한다. 체크포인트 `checkpoints/20261222-ai-7b1-registration.md`.

6-B-S3 진행 계획: 기존 요청·인증 흐름과 provider 응답 처리를 확인하고, 소유자별 대화 저장 및 조회를 추가한 뒤 공통 요청과 연결한다. TEST DB에서 모의 provider와 데이터 보존을 검증한다. 관리자 유료 테스트와 실제 서비스는 사용자 승인 전 차단 상태를 유지한다.

6-B-S3 보완 순서: (1) TEST DB 대상과 기존 대화 테이블 충돌을 확인하고 마이그레이션을 적용·재실행 검증한다. (2) 인증된 소유자의 불변 요청 정보로 중복 판정하고 카운터·사용량·대화 저장을 통합한다. (3) 실제 provider와 관리자 테스트를 기존 차단 상태로 연결한다. (4) 실제 TEST DB와 모의 provider 통합 및 회귀·보존 검사를 수행한다. 각 단계는 검증 후에만 PASS로 기록한다.

6-B-S3 보완 결과: (1) PASS. TDK_POS_TEST의 실제 대화 테이블을 생성하고 같은 SQL을 재실행했으며, 기존 사용량·카운터·예약 해시가 유지됐다. 실제 테이블에 롤백 전용 자료를 넣어 소유자별 저장·조회와 중복 거부를 확인했다. (2) IN_PROGRESS. 테스트 전용 공통 호출에서 이력·메뉴·설정과 독립적인 불변 요청 fingerprint, 완료 답변 반환, 원자적 성공 상태·사용량·대화 저장을 구현했다. TEST DB 격리 설정 및 모의 provider로 인증, 최근 이력, 동일 요청 동시 제출, 이력·설정 변경 뒤 재전송, 다른 질문·소유자 충돌, 저장 실패 뒤 재호출 금지와 보호 데이터 해시를 확인했다. (3) TODO. 실제 provider와 기존 ADM 모델 테스트는 새 경로에 연결되지 않았다. (4) IN_PROGRESS. 실제 대화 테이블 단독 시험과 연결별 임시 테이블을 이용한 전체 모의 흐름은 통과했으나 실제 테이블을 이용한 전체 흐름은 미검증이다. TypeScript, ESLint, 요청 구성 회귀와 카운터 DB 회귀를 통과했다. TEST DB에서 API 키 미설정·비활성, 연결 미확인, 주문/번역 모델 미선택을 확인했으며 설정은 변경하지 않았다. 유료 호출·운영 반영은 없고 NOT_ENFORCED를 유지한다.

6-B-S3 진행 결과: 대화 저장용 additive SQL과 소유자 유형·식별자·대화 ID로 제한하는 최근 이력 조회 및 성공한 동일 소유자 요청에만 저장하는 내부 함수를 추가했다. TEST DB의 연결별 임시 테이블에서 최신 이력, 소유자 간 격리, 중복 요청 저장 거부와 보호 데이터 해시 일치를 확인했다. 마이그레이션은 실제 TEST DB에 적용하지 않았다. TypeScript와 변경 파일 ESLint를 확인했다.

미완료: 이 저장소는 아직 공통 인증·호출 경로에 연결되지 않았고 실제 Responses provider, 답변과 사용량의 통합 처리, 불완전 응답 및 저장 오류 처리, 관리자 모델 테스트 연결, 모의 provider를 이용한 전체 흐름 통합 검증이 필요하다. 특히 현재 중복 판정에 최종 payload의 이력이 포함되므로 저장된 이력 변화 후 동일 요청 재시도를 안전하게 식별하는 설계가 필요하다. 실제 API 호출 차단과 고객 서비스 비활성 상태를 유지한다. 6-B-S3는 IN_PROGRESS이며 실제 유료 테스트 및 6-B-S4 진행 준비 완료로 판단하지 않는다.

6-B-S2 진행: 일일·테이블 이용 회차 카운터, 설정 revision·감사, 요청 기록과의 단일 트랜잭션 및 기존 인증·모델·토큰 검증 연결을 구현하고 TEST DB 동시성을 검증한다. 실제 유료 호출은 계속 차단한다. 고객 이용 회차는 서버가 인증한 QR 세션에 연결된 OPEN DINE_IN 이용 회차만 신뢰하며, 첫 주문 승인 전 유효한 회차가 없는 경우 우회 허용하지 않고 차단하는 방향으로 검토한다.

6-B-S2 부분 구현: 별도 설정 키 `ai_question_limits_v1`과 OWNER 인증·기존 재인증·동일 출처/HTTPS 정책을 사용하는 `GET/PUT /api/admin/ai/question-limits`를 추가했다. null은 미설정, 0은 차단값, 양의 정수는 제한값이며 revision 충돌과 설정·감사의 단일 트랜잭션 처리를 구현했다. 기본 추천값은 저장하지 않았고 API는 현재 `NOT_ENFORCED`를 반환한다. 입력 모델 및 모의 라우트 테스트 4개, TypeScript, ESLint 통과. 실제 DB 저장·revision 경쟁·감사 롤백은 아직 검증하지 않았고 설정 카운터의 실제 집행, 통계, 인증·모델·토큰 검증 연결, DB 스키마와 동시성 시험은 미구현이다. 기존 유료 테스트 차단을 유지하고 기존 데이터와 DB는 변경하지 않았다. 6-B-S2는 IN_PROGRESS이며 6-B-S3 진행 가능으로 판단하지 않는다.

6-B-S2 보완 (2026-12-22) — 부분 구현: TEST DB에 날짜 PK `ai_question_daily_counts`와 이용 회차 PK `ai_question_session_counts`를 추가했다. 테스트 전용 `executeCountedUsageMock`은 독립 요청 삽입, 설정 행 잠금, 일일·이용 회차 카운터 검사 및 증가를 단일 트랜잭션으로 처리하고 커밋 후 모의 provider를 호출한다. 중복 식별자와 요청·이용 회차 불일치를 차단하며 실패·미확인은 횟수를 되돌리지 않는다. 서울 날짜는 DB UTC 기준 +9시간으로 계산하며 잠금 대기 후 날짜가 바뀌면 롤백·재시도한다. 기존 비용 예약·정산은 사용하지 않는다. 실제 자격과 전체 입력 토큰 검사는 아직 연결되지 않았고 검증 콜백은 모의다. 따라서 실제 호출 제한이나 S2 완료로 간주하지 않는다.

ADM 설정 API의 오늘 사용 현황은 일일 PK 카운터를 조회하며 `NOT_ENFORCED`를 유지한다. 고객 이용 회차 현황 함수는 QR 인증 결과의 sessionId와 tableId를 사용하고 OPEN DINE_IN 확인 후 조회한다. 첫 주문 승인 전 유효 회차가 없는 고객은 이 조회에서 SESSION_UNCONFIRMED로 차단한다. 기존 QR 주문 및 세션 생성 정책은 바꾸지 않았다. 이 함수는 아직 실제 AI 호출 경로에 연결되지 않았고 모의 테스트만 수행했다.

실제 TEST DB: 격리된 합성 설정 키와 요청·가상 날짜·회차로 일일·회차 마지막 1회 경쟁, 동시 중복, 설정 행 잠금 경쟁, 미설정·0, 회차 제한 시 일일 카운터 롤백, 미확인 provider 재실행 방지, 모의 인증 실패 및 날짜 변경 롤백·재시도를 확인했다. 일일 카운터 EXPLAIN에서 PRIMARY 사용을 확인했다. 합성 설정 저장·revision 경쟁·감사 실패 롤백도 확인했다. 날짜 변경은 주입된 모의 시계이며 실제 자정 잠금 대기 시험은 아니다. 설정·감사·기존 예약·모델·가격·사용량 등의 보호 해시가 테스트 후 일치했고 합성 행은 정리했다. 감사 실패 주입의 첫 시도는 DB가 긴 문자열을 잘라 저장하여 실패했고 합성 감사 5102가 남았다. 해당 행의 ID·내용을 확인해 삭제한 후 감사 해시가 원래 값과 일치했으며 NOT NULL 위반으로 주입을 바꾸어 재시험에 통과했다. 실제 유료 API 및 운영 DB 변경 없음.

미완료: 실제 고객·직원 인증, 모델 자격·가격 버전·추론 수준·전체 입력/출력 토큰 검증과 원자적 호출 허용 경로의 결합, 실제 세션 검증과 카운터의 단일 트랜잭션 결합, DB 오류 주입, 실제 자정 대기 및 이용 회차 실DB 테스트, 전체 회귀·성능 측정. 관리자 유료 테스트 차단을 유지하고 6-B-S3 준비 완료로 표시하지 않는다. 변경 파일: `db-migrations/20261222_ai_question_counters.sql`, `src/lib/ai-question-counted-mock.ts`, `src/lib/ai-question-limits.ts`, `src/lib/ai-question-session-status.ts`, `src/app/api/admin/ai/question-limits/route.ts`, 관련 `tests/ai-question-*` 및 본 계획.

추가 회귀: 독립 사용량 기록 TEST DB 시험 및 합성 행 정리·보호 해시 비교 통과, 모델 정책·가격 승인·목적별 권한·레거시 예약 관련 모의 테스트 15개 통과. 질문 제한·QR 조회·유료 호출 차단 모의 테스트 7개, 변경 파일 ESLint·TypeScript·git diff --check 통과. 질문 1회당 전체 DB 질의 수나 부하 개선치는 측정하지 않았다.

6-B-S2 최종 보완 진행 (2026-12-22) — 부분 구현: 테스트 전용 `executeQuestionAdminMock`이 기존 OWNER 보안 접근·동일 출처/HTTPS 검사와 `getAdminCostContext`를 이용하고, 불변 provider 요청 전체를 기존 모의 토큰 계수기에 전달한다. 카운터 트랜잭션에서는 같은 DB 연결로 관리자 인증·모델 정책을 재검사하고 모델·가격 버전·revision·키 세대·출력 한도가 바뀌면 호출을 차단한다. 출력 제한은 기존 2048로 요청에 포함한다. 토큰 수는 모의 응답이며 실제 토큰 계수의 안전성을 증명하지 않는다. 기존 관리자 paid probe 및 production transport 차단과 `NOT_ENFORCED`를 유지한다.

모의 관리자 정책 테스트에서 인증·출처 실패, 토큰 초과, 모델 버전 변경, 전체 입력 전달 및 출력 파라미터를 확인했다. 관리자·토큰·레거시 관련 모의 테스트 23개 통과(최초에는 NODE_ENV 미설정으로 1개 실패, test 환경 설정 후 통과). 실제 TEST DB에서는 자격 재검사 훅 실패, 카운터 증가 후 합성 SQL 오류 발생 시 요청 및 두 카운터 롤백, 이전 경쟁 회귀와 합성 행 정리·보호 해시를 확인했다. 자격 재검사는 위 DB 시험에서 모의이며 실제 관리자 인증/모델 자격 함수와 카운터를 결합한 실DB 시험은 하지 않았다. 기존 인증된 QR 회원 정보의 회차는 첫 주문 전 null일 수 있고 검증된 방문자 식별자는 기기별이므로 여러 기기·재스캔을 하나의 주문 전 방문으로 확정하는 기존 근거는 확인되지 않았다. 현재 안전한 차단을 유지하며 공유 기준은 별도 정책 결정이 필요하다.

미완료: 고객·직원 인증과 회차의 단일 트랜잭션 재확인, 실제 모델·API 접근 자격 및 관리자 재인증을 포함한 통합 DB 시험, 신뢰 가능한 실사용 전체 입력 토큰 계수·모델별 출력 지원 검증, 실제 날짜 잠금 대기 시험 및 커밋 불명확·연결 오류 시험, 성능·SQL 횟수 측정. 6-B-S2 완료 및 6-B-S3 준비 완료로 표시하지 않는다. 이번 변경은 `src/lib/ai-question-admin-mock.ts`, `src/lib/ai-question-counted-mock.ts`, `tests/ai-question-admin-mock.test.mjs`, `tests/ai-question-counted-db.integration.mjs`, 본 계획이며 DB 스키마 추가 변경과 운영 반영은 없다.

검사: 변경 파일 ESLint, TypeScript 및 git diff --check 통과. TEST DB 오류 주입 시험의 보호 대상 해시가 전후 일치했고 합성 행을 정리했다. 별도의 실제 유료 provider 호출은 없었다.

추가 정책 변경: 호출 시 비용 계산·저장·가격 추가 조회를 하지 않는다. 자격 확인에서 확보한 승인 가격 버전과 실제 토큰·요청 상태만 기록한다. 6-B-S3는 ADM 조회 시 기간·모델·호출 당시 가격 버전별 DB 토큰 합계를 계산하고, 미확인 가격·사용량을 별도로 표시하는 방식으로 변경한다. 기존 비용 이력과 신규 기록은 중복 합산하지 않는다. 6-B-S4 기본 화면은 오늘 질문·한도·잔여·비용과 이번 달 질문·비용만 표시하며, 최초 진입 및 수동 새로고침 때만 비용을 조회한다. 예상 계산기는 참고용으로 유지한다. 호출 시 비용 계산이나 polling·백그라운드 집계는 도입하지 않는다. 기존 계획의 호출 후 실제 비용 저장 및 기본 화면 토큰 상세 표시 요구보다 이 정책이 우선한다.

조회용 그룹 비용 계산 함수와 단위 테스트를 추가했다. 캐시 입력 중복 차감, 출력 토큰 단일 계산, 큰 정수 및 미확인 가격·과금 조건을 확인했다. 세 테스트와 해당 파일 ESLint 통과. 아직 DB 그룹 쿼리·레거시 통계 통합·화면이나 신규 호출 경로에 연결하지 않았으며 별도 캐시 쓰기 등 추가 과금 조건은 미확인으로 처리해야 한다. 6-B-S1~S4는 미완료다.

6-B-S1 조사 중: `ai-execution.ts`의 공통 예약·정산 흐름은 현재 모의 전용이며 실제 운영 라우트가 없다. 관리자 유료 테스트는 별도 경로로 서버에서 차단되어 있다. `ai_dispatch_requests`는 기존 예약에 외래 키로 연결되므로 비용 예약을 단순 제거하면 기존 중복 방지·사용량 증거를 함께 훼손할 수 있다. 신규 카운터와 사용량 기록은 레거시 호환과 독립적으로 설계해야 한다. 2026-12-21 TEST DB 읽기 전용 집계 결과 비용 예약 행 0건이며 미정산도 0건이다. 이는 당시 TEST DB만의 결과이며 운영 DB 상태를 의미하지 않는다. 조회 외 DB 변경 및 외부 유료 호출은 없었다.

6-B-S1 진행 — 구현 완료·통합 검증 일부 대기: `ai_usage_requests` 추가 마이그레이션을 TEST DB에 적용했다. 요청·범위별 멱등 키를 고유 인덱스로 보호하고 모델·목적·가격 버전·UTC 요청 시각·상태와 토큰 사용량을 한 행에 기록한다. 불명확한 전송은 UNKNOWN으로 유지하며 미확인 토큰은 NULL이다. `executeUsageMock`은 테스트 환경에서만 동작하고 외부 호출 동안 트랜잭션을 유지하지 않는다. 비용 계산·가격 조회·레거시 예약을 사용하지 않는다. 기존 예약·정산은 과거 요청 호환용으로 유지하고 실제 호출 경로는 전환하지 않았다.

공통 옵션 번역 저장 오류 — IN_PROGRESS. 원인은 ADM 저장 버튼의 활성화 조건이 번역 문구의 편집 여부만 비교해 `STALE` 원문 상태를 누락한 것이었다. 옵션 번역 UI는 변경 문구 또는 원문 변경 상태가 있는 필드만 저장 대상으로 삼고, 기존 번역 문구는 유지한다. 같은 언어의 대상 필드들은 `saveLocalizedFields`와 `option-translation-batch`를 통해 단일 트랜잭션으로 저장하므로 충돌 시 전체 롤백되고 원문 변경 표시가 유지된다. TEST DB 합성 그룹/옵션의 영어 제목·선택명·설명에서 stale 표시, 무편집 재확인, 번역 문구 보존, 실패 롤백 및 QR 번역 로더 반영을 확인했다. 합성 자료 정리 뒤 보호 테이블 해시가 모두 기준과 같았다. localization route 테스트 5건, TypeScript, 변경 파일 ESLint 통과. 전체 production build는 `.env.test-ai.local` 접근 거부로 Turbopack이 중단됐고, TEST HTTP listener가 없어 실제 ADM/QR 브라우저 확인은 미실행이다. 이 단계는 실제 TEST 화면 및 빌드 확인 전까지 완료로 표시하지 않는다. 운영 DB·배포 변경 없음.

QR AI 도우미 전체 화면·키보드 UI — IN_PROGRESS. 기존 네이티브 dialog를 QR 뷰포트 전체를 덮는 흰색 화면으로 바꾸고 VisualViewport resize/scroll 및 window resize에 맞춰 높이와 상단 위치를 동기화했다. 헤더·닫기와 입력 영역은 고정하고 대화만 스크롤되며 safe area를 유지한다. 열 때 질문란에 자동 포커스하지 않고, 답변 도착 시 최신 대화를 따라가되 사용자가 위쪽 기록을 읽는 동안에는 스크롤을 강제하지 않는다. 기존 동일 컴포넌트 상태를 재사용해 닫고 다시 열어도 대화가 유지된다. synthetic 응답을 사용하는 Chrome 모바일 에뮬레이션에서 360/390/430px, 다섯 언어, 전체 화면, 입력 포커스 뒤 뷰포트 축소·복원, 대화/메뉴 분류/장바구니 유지 및 스크롤 추종 동작을 확인했다. TypeScript 및 변경 파일 ESLint 통과. 실제 iPhone Safari 및 Android Chrome 키보드는 미검증이며 TEST 서버가 현재 실행되지 않아 실제 TEST QR 접속 검증과 배포 빌드는 하지 않았다. 운영 변경 및 유료 호출 없음.

QR release preflight server reuse — the default preflight tried a free loopback port after port 3000 was unavailable, then Next.js refused to start because the active TEST dev server (PID 14548, port 3001) held the shared `.next/dev` lock. The ephemeral port's database probe consequently returned `ECONNREFUSED`. `scripts/verify-qr-release-development.cjs` now probes and reuses `127.0.0.1:3001` when the default 3000 endpoint is unavailable, and still verifies the response identifies `TDK_POS_TEST`. The standard preflight command passed QR entry, invite join, and cancellation scope against the existing server. `node --check` and ESLint passed. No server was stopped, no Git files were staged, and no production DB or deployment was touched.

독립 연결 TEST DB 경쟁에서 동일 요청 provider 1회, 중복과 식별자 충돌, 확인된 토큰·가격 버전, 미확인·실패·네트워크 미확인 및 재실행 방지를 확인했다. 테스트 합성 행 정리 후 모델·가격·설정·감사·예산·기존 예약·dispatch 해시 일치. 레거시 예약 및 관리자 유료 차단 포함 모의 회귀 12개, 가격 승인·목적 권한·유료 차단 회귀 5개, TypeScript 및 변경 파일 ESLint 통과. 테스트 당시 신규 테이블 추가 이외 기존 데이터 변경 없음. 실제 provider 호출 및 운영 환경 적용 없음. 서버 재시작 실험, 전체 모델 관리/API 접근 실DB 회귀 및 모든 기존 보호 대상 전수 비교는 아직 수행하지 않았다. 신규 함수는 실사용 인증·토큰 검증·질문 횟수 제한과 연결되지 않았으므로 실제 호출 활성화는 금지하며 6-B-S2에서 연결·통합 검증이 필요하다. 변경 파일: `db-migrations/20261221_ai_usage_requests.sql`, `src/lib/ai-usage-mock.ts`, `tests/ai-usage-mock-db.integration.mjs`, `PLANS.md`.

운영 QR AI 미표시 분석: 현재 소스의 getAiRuntimeSettings는 orderAvailable과 budgetEnforcementReady를 false로 고정하며, TEST 전용 분기는 DB_NAME=TDK_POS_TEST, NODE_ENV=development 및 AI_ASSISTANT_PAID_CUSTOMER_TEST_ENABLED=true일 때만 허용한다. 따라서 이 소스가 운영에 배포됐다면 표시와 고객 호출이 차단되고 ADM 설정만으로 해결되지 않는다. 실제 운영 NAS SSH는 인증 거부되어 배포본, 운영 DB 설정·마이그레이션·키 상태와 실제 API 응답은 확인하지 못했다. 소스·DB·설정 변경 및 유료 호출 없이 분석만 수행했다.

운영 QR AI 활성화 — IN_PROGRESS. 운영 TDK_POS/production에 한해 유효한 키·현재 키 세대의 모델 접근 및 승인된 Standard 가격 정책으로 orderAvailable을 판정하고 고객 표시·호출에서 예산 준비 조건을 분리했다. 기존 TEST 유료 허용 조건과 요청 시 자격 재검사를 유지하고 운영 고객 접근 유형별 QR 표시 설정을 확인한다. 가용성 조건 모의 테스트 2건, 표시 조건 테스트 2건, TypeScript와 ESLint 통과. 실 TEST DB AI 통합 검사는 기존 활성 TEST 키가 없어야 한다는 보호 전제에 걸려 시작 전 중단됐고 보호 테이블 27개 해시는 유지됐다. npm build는 .env.test-ai.local 접근 거부로 실패했으며 NAS SSH 인증 거부로 운영 DB·마이그레이션·빌드·배포 및 실 QR 검증은 미실행이다. 운영 완료로 표시하지 않는다.

운영 QR AI 상태 진단 — IN_PROGRESS. OWNER 보안 인증된 AI 설정 API에서 기존 runtime 모델 정책 사유·키/마스터 키 상태 및 QR 홈/주문 표시 설정과 실제 표시 조건을 반환하고 ADM 상태 카드를 추가했다. 키 값은 반환하지 않으며 TEST 분기는 그대로 유지한다. 모델 정책 검사는 고객 설정 OFF에서도 확인하도록 하였고 실패는 미확인으로 표현한다. API 경계 및 가용성 모의 테스트 4건과 TypeScript/ESLint 통과. 일반 Turbopack 빌드는 .env.test-ai.local 접근 거부로 실패했고 추적 제외 설정과 주석은 효과 없어 되돌렸다. webpack 빌드는 성공했으며 추적 결과에서 해당 파일을 찾지 못했다. 기존 AI 비용 API GET의 Next 빌드 타입 오류를 최소 수정했다. 기존 NAS SSH 인증 거부로 운영 설정/마이그레이션/배포 및 실 QR 확인 미실행. 실제 ADM 화면의 차단 상태 전수 검증도 미실행이며 운영 미표시의 실제 원인은 미확인이다.

TDKADM AI 모델 관리 화면 간소화 — UI 반영 완료. 상단 새로고침·등록·최신 모델/가격 조회·공식 가격표 버튼의 높이와 간격을 통일했다. 등록 모델이 2개 이상일 때만 검색·정렬·승인 모델 필터를 표시한다. 모델 카드는 이름/API ID/ON-OFF, 3열 가격, 가격 승인·API 접근·실제 호출 상태와 차단 사유를 모아 표시하고, 조건·비고 설명은 접어서 카드 높이를 줄였다. 모델 수정·가격 확인 및 승인·가격 이력·등록 해제는 유지했다. 저비용 TOP 5는 기본 접힘이며 제목과 현재 선택 모델의 비용 순위만 접힌 상태에서 보이고 기존 조회·그래프·비교 표는 펼쳤을 때 유지된다. 변경 파일은 `src/app/admin/(protected)/ai/models/AiModelManagement.tsx`, `src/app/admin/(protected)/ai/models/AiModelCostComparison.tsx`다. 두 파일 ESLint와 전체 TypeScript 검사 통과. TEST 서버 3000/3001 및 11898이 닫혀 있어 실제 ADM 화면 렌더링과 버튼의 서버 연동 동작은 미검증이며, 빌드/배포 및 유료 API 호출은 하지 않았다. DB와 동작 정책 변경 없음.

TDKON AI 가격 승인 및 비용 관리 간소화 — IN_PROGRESS. 작업 단계: 1) 기존 가격 승인·공식 조회·비용 예약/집행·설정 저장 경로와 DB 제약 조사, 2) 선불 기본값 및 선택 한도를 기존 설정에 추가하고 호출 자격을 분리, 3) 공식 Standard 가격 자동 반영과 기존 가격/사용 기록 보존, 4) 가격 승인 UI를 조회/이력 중심으로 단순화하고 기본 설정 비용 관리 UI 연결, 5) TEST 빌드와 단위·정적 검증. 운영 DB/배포 및 유료 API 호출은 금지한다. 현재 확인상 가격 승인은 `ai-model-management.ts`의 모델 활성화·선택·호출 정책과 `openai-provider.ts`에서 요구되고, `ai_cost_reservations` 경로는 모의 실행 전용 `ai-execution.ts`와 연결되어 있다. 실제 provider는 가격/예산 준비가 없으면 호출을 막지만 비용 설정/사용 기록의 실제 provider 결합은 미완성이다. `ai_model_prices`에는 DRAFT/APPROVED/RETIRED 열거값과 승인 필수 제약이 있어 자동 가격 버전을 같은 구조로 반영할 때 DB 호환성을 추가 확인해야 한다. 아직 구현 및 완료 검증 전이다.

TDKON AI 가격 승인 및 비용 관리 간소화 — SOURCE READY; TEST DB MIGRATION REQUIRED. 기본 설정에 기본 ON 선불 정책과 선택 일/월 USD 한도를 추가했다. 공식 Standard 조회 결과는 승인자 없이 DRAFT 가격 버전 및 기존 가격 이력 구조에 자동 반영되고, 모델 호출 가능성은 가격 승인 상태와 분리했다. 모델 관리 화면의 수동 가격 입력/승인 UI를 제거하고 가격 조회·이력은 유지했다. 실제 요청 장부에 당시 가격 버전 기준 실비용과 한도 예약을 기록하며, 한도 설정 시 한국 시간 일/월 합산, 상한 예약, 알 수 없는 과거 비용의 fail-closed 차단을 적용했다. 한도 없는 선불 정책은 비용 예약 및 한도 검사를 건너뛴다. 추가 TEST/PRODUCTION SQL 마이그레이션은 `db-migrations/20261223_ai_cost_control_TEST.sql` 및 `_PRODUCTION.sql`에 준비했으나 어느 DB에도 적용하지 않았다. 단위 테스트 8/8, 변경 파일 ESLint, `tsc --noEmit`, `npm run build -- --webpack` 통과. 실제 TEST DB/ADM/QR 런타임 검증은 TEST 서버가 없는 상태에서 미실행이며, 새 소스 실행 전 TEST 마이그레이션이 필요하다. 운영 DB와 배포, 실제 API 호출은 변경/실행하지 않았다.

AI 비용 제어 DB 마이그레이션 — PASS (TEST 및 운영). TEST: DB_NAME=TDK_POS_TEST 대상 연결을 확인하고 20261223_ai_cost_control_TEST.sql을 적용했다. `ai_usage_requests.price_version` nullable, `reserved_cost_nano_usd`와 `actual_cost_nano_usd` DECIMAL(30,0) nullable을 확인했다. 운영: NAS SSH는 publickey/password 인증 거부였으나 로컬 DB 계정으로 읽기 전용 대상 확인 후 NAS 호스트 `AS5304T-SON`의 `TDK_POS`에 직접 접속했다. 운영에는 `ai_usage_requests` 및 `ai_access_question_counts`가 없어 20261221 사용량 원장, 20261222 질문 카운터/access_type/provider_kind 선행 DDL을 추가 적용한 다음 20261223 비용 컬럼 DDL을 적용했다. 운영 최종 `price_version` 및 비용 컬럼 모두 nullable, 비용 컬럼 정밀도 30을 확인했고 `ai_models` 1건 및 `ai_model_prices` 0건 행 수가 유지됐다. 코드 배포, 서버 재시작, 실제 AI/API 호출은 수행하지 않았다. TEST/운영 앱 런타임 검증은 새 소스 배포 후 진행한다.

TDKADM AI 모델 등록·사용 간소화 — IN_PROGRESS. 공식 가격 조회가 ai_models.revision을 증가시키지만 비교 UI는 과거 재승인 알림이 있는 경우에만 모델 목록을 갱신해 화면의 오래된 revision으로 수정/사용 변경 시 충돌이 발생할 수 있는 경로를 확인했다. 조회 완료 후 목록 갱신을 요청하도록 수정하고 버전 충돌 메시지를 중립적인 안내로 변경했다. 실제 동시 수정 차단은 유지한다. 변경 파일 ESLint 및 TypeScript 통과. 실제 TEST DB/ADM에서 충돌 재현·동시 수정 및 등록/활성화 검증은 아직 수행하지 않았다. 공식 모델 지원 정보의 안전한 자동 반영, 등록/수정 팝업 간소화, 추론 수준 및 TEST 화면 검증은 미완료다. 운영 DB 및 배포 변경 없음.

TDKADM 모델 간소화 잔여 작업 — IN_PROGRESS. 1) 공식 모델 상세 문서에서 Responses 텍스트 출력과 추론 수준을 개별 확인하고 실패 시 미확인 유지, 2) 기존 등록/조회 및 가격 이력 경로에 안전하게 연결, 3) 등록·수정 화면 단순화, 4) TEST DB와 실제 ADM/QR 검증, 5) 기존 빌드 및 결과 기록. 운영 DB와 유료 호출은 금지한다.
공식 상세 문서 확인: gpt-6-luna 문서는 Responses 지원, 텍스트 출력 및 none/low/medium/high/xhigh/max를 명시한다. 기존 all.md 목록 파서는 이름과 ID만 보유하므로 목록에 있다는 사실을 지원 확인으로 간주할 수 없다. 기존 소스 `npm run build -- --webpack` 종료 코드 0으로 통과. TEST 리스너 3000/3001/11898은 확인되지 않았다. 상세 문서 자동 수집·저장, UI 간소화, 실제 TEST ADM/QR 확인은 미완료이며 운영 반영 준비 완료로 표시하지 않는다.

TDKADM AI 모델 관리 간소화 — IN_PROGRESS. 2026-12-23 확인한 gpt-6-luna 공식 문서 출처·확인일과 텍스트 지원을 등록 및 기존 모델 수정 저장에 반영하고 기존 추론 수준을 화면에 표시했다. API 모델 선택 시 캐시에 있는 공식 표시 이름을 사용하며 지원 상세와 수동 확인은 접힌 영역으로 옮겼다. 기존 가격 조회·충돌 검사 유지. TEST 서버의 비정상 기존 TEST 프로세스를 재시작하여 127.0.0.1:3001에서 `/api/db-test`가 TDK_POS_TEST를 반환함을 확인했다. TEST DB 읽기 전용 조회에서 gpt-6-luna enabled=1, order_enabled=1, text_verified=1 확인. 변경 파일 ESLint, TypeScript 및 webpack 빌드 성공. 실제 관리자 인증 세션과 고객 QR 세션의 화면 조작, 수정 저장, 기본 설정 및 QR 두 화면 검증은 미실행이다. TEST 환경에서 유료 API 호출, 운영 DB 변경과 운영 배포는 없었다. 실제 화면 확인 전 완료 처리하지 않는다.

TEST 서버 AI 실행 조건 — IN_PROGRESS. 1) 실행 프로세스·DB·환경 변수와 상태 카드 판정 경로 확인, 2) TDK_POS_TEST 개발 서버의 고객용 허용 기본값을 기존 서버 실행에 반영하고 운영 및 관리자 유료 테스트 설정은 유지, 3) TEST에서도 실제 모델 정책 상태를 독립 조회해 카드와 서비스 문구를 바로잡기, 4) TEST 서버 재시작과 DB·ADM·QR 표시 검증. 유료 API 호출 및 운영 DB·서버 변경 금지.
TEST 서버 AI 실행 조건 — IN_PROGRESS (ADM 화면 확인 대기). 원인: 기존 로컬 TEST 개발 서버에 AI_ASSISTANT_PAID_CUSTOMER_TEST_ENABLED가 없어서 고객 TEST 조건이 false였고 getAiRuntimeSettings는 운영에서만 모델 정책을 조회해 TEST 상태 카드의 모델 항목이 미확인이었다. server.cjs는 DB_NAME=TDK_POS_TEST와 NODE_ENV=development인 경우 고객 TEST 플래그가 미설정이면 true를 적용하며 명시적 false는 유지한다. 관리자 유료 테스트 변수는 변경하지 않았다. 모델 정책을 환경과 독립해 조회하고 운영 orderAvailable 조건은 보존했으며 TEST 최종 상태 및 서비스 상태 문구를 실제 QR 판정에 맞췄다. 확인된 TEST 프로세스를 재시작하고 시작 로그에서 고객 TEST AI enabled, /api/db-test에서 TDK_POS_TEST를 확인했다. 재시작 후 로컬 Chrome 390px에서 /qrorder와 /qrorder/order에 AI 도우미 버튼이 각각 표시됨을 확인했다. 유료 질문 및 운영 DB/배포 변경 없음. 변경 파일 ESLint, TypeScript 및 QR/설정 단위 테스트 4건 통과. 관리자 실제 인증 세션의 상태 카드 및 승인 대기 문구는 아직 확인하지 못하여 최종 완료로 표시하지 않는다.

TEST 서버 정상화 및 AI 정책 통일 — IN_PROGRESS. 1) HTTPS 3000/내부 3001 로그 및 TEST DB 확인 후 기존 HTTPS 환경으로 서버 복구, 2) ADM/POS/HOS/KDS/QR 3000 접속 점검, 3) 테스트와 운영의 고객 AI 정책·표시·호출 조건 통일 및 관리자 유료 테스트 권한 분리, 4) TEST에서 ON/OFF 및 재시작 검증, 5) 빌드와 결과 기록. 운영 DB와 유료 API 호출 금지. 3000에서 500이 발생한 원인은 직전 내부 서버를 .env.test-https.local 없이 시작해 TEST TLS 프록시의 내부 rewrite가 https://localhost:3001로 전달되면서 HTTP 전용 내부 서버에서 EPROTO wrong version number가 난 것이다.
TEST 서버 정상화 및 AI 정책 통일 — IN_PROGRESS (인증된 ADM ON/OFF 실검증 대기). 내부 3001 서버를 이전에 .env.test-https.local 없이 시작해 Next rewrite가 HTTP 내부 서버에 HTTPS로 접속하며 EPROTO wrong version number 및 3000 ADM 500이 발생했다. 기존 HTTPS 환경 파일로 TEST 내부 서버를 재시작하고 기존 프록시를 유지했다. 신뢰된 로컬 CA 검증을 거친 3000 HTTPS에서 ADM/POS는 정상 로그인 리디렉션, HOS/KDS/QR HTTP 200, DB TDK_POS_TEST를 확인했다. TEST 전용 고객 허용 환경변수와 별도 표시 우회를 제거하고 getAiRuntimeSettings의 모델 정책과 서비스 ON/OFF를 TEST/운영에 공통 적용했다. QR 화면, ADM 상태 및 고객 호출은 같은 runtime 판정을 사용하며 QR 화면 설정과 요청 인증/카운터는 유지한다. 관리자 유료 테스트 권한은 변경하지 않았다. 현재 TEST ON 설정에서 3000 HTTPS의 실제 Chrome QR 홈/주문하기 버튼이 표시됐고 TEST 서버 재시작 후에도 두 페이지 서버 표시값 true, DB TDK_POS_TEST가 유지됐다. 단위 테스트 8건, ESLint, TypeScript, webpack 빌드 통과. 사용자에게 TEST ADM에서 OFF 저장을 요청했으나 응답/인증 세션이 없어 실제 ADM 설정 저장, OFF 시 미표시·호출 차단 및 다시 ON 검증은 미실행이다. 유료 API 호출, 운영 DB 및 배포 변경 없음. 실제 ON/OFF 검증 전 완료 처리하지 않는다.
TEST 서버 접속 확인 — HTTPS 3000 프록시와 TEST 내부 3001이 현재 모두 실행 중이다. 로컬 CA로 검증된 HTTPS에서 ADM 모델 관리가 정상 로그인 경로로 307, DB 검사 TDK_POS_TEST 200, QR 두 화면 200 및 표시값 true를 확인했다. TEST DB의 gpt-6-luna는 enabled=1/order_enabled=1/revision=1로, 사용자가 시도한 OFF 변경은 현재 DB에 반영되지 않았다. 프록시의 해당 메시지는 내부 서버 연결 오류에 대한 일반 안내이며 오류 순간의 정확한 사유는 로그에서 확인되지 않았다. 기존 데이터 및 설정을 변경하지 않았다. 실제 관리자 AI 서비스 OFF/ON 검증은 대기 중이다.

TDKADM 안내정보 및 AI 역할 관리 통합 — IN_PROGRESS. 1) 기존 안내정보 CRUD·고객 공개 전달 및 단일 역할 저장 경로 조사, 2) 고객/직원 역할을 공개 안내정보와 명확히 격리하면서 기존 역할을 중복 없이 보존하는 이전 및 순서 관리 구현, 3) 기존 관리 UI 재사용 및 AI 기본 설정 역할 제거, 4) 용도별 활성 역할을 필수 보안 지침과 분리해 호출에 적용, 5) TEST HTTPS 화면과 모의 호출·빌드 검증. 운영 DB 및 유료 API 호출 금지. 기존 ai_knowledge_entries는 모든 활성 항목을 고객 요청에 전달하므로 역할을 같은 공간에 구분 없이 추가하면 직원 지시 유출 위험이 있다. 별도 용도 경계와 기존 지식 조회의 명시적 필터가 선행되어야 한다.
안내정보 및 AI 역할 통합 진행: 기존 `ai_knowledge_entries` 전체 활성 항목이 고객 공개 데이터에 포함되어 직원 역할과의 격리 필터가 필수임을 확인했다. 직원 일반 질문 체크박스를 숨기고 기존 DB 값은 보존하며, 역할 지시 생성에서 해당 허용값을 사용하지 않도록 조정했다. 역할 정책 단위 테스트 3건과 변경 파일 ESLint 통과. 기존 직원 기본 역할 문구와 새 통역 전용 지시의 정합성 검토, 역할별 항목 저장·안전한 이전·메뉴/UI·AI 요청 연동, TEST 화면 및 전체 빌드는 미완료이며 이 단계 전체를 완료로 처리하지 않는다. DB 및 운영 배포 변경 없음.

안내정보 용도 구분 — IN_PROGRESS. `ai_knowledge_entries.purpose`에 STORE_INFO/CUSTOMER_ROLE/STAFF_ROLE enum을 추가하는 `db-migrations/20261223_ai_knowledge_purpose.sql`을 준비하고 DB_NAME과 SELECT DATABASE()가 일치하는 TDK_POS_TEST에만 적용했다. 적용 전후 안내정보 0건이며, 기존 행의 기본 용도는 STORE_INFO다. 고객 AI 공개 안내 조회, 기존 안내 관리 조회·수정, 분류 이름 변경에 STORE_INFO 경계를 적용했고 TypeScript/ESLint 통과, 3000 HTTPS ADM 로그인 리디렉션과 QR 200 및 TDK_POS_TEST 연결을 확인했다. TEST DB에 별도 저장된 ai_assistant_policy 행이 없어 현재 기본 역할이 사용된다. 역할 기본값/기존 사용자 작성 내용의 손실 없는 이전 및 중복 방지, STAFF_ROLE/CUSTOMER_ROLE 관리 UI·순서·삭제·AI 요청 적용, AI 기본 설정 역할 제거, 모의 호출·실제 인증된 ADM 화면 및 빌드는 미완료다. 운영 DB 변경 및 유료 API 호출 없음. 운영에서는 새 소스 적용 전 용도 컬럼 마이그레이션이 필요하며, 이 SQL에는 아직 역할 이전 절차가 포함되지 않았다.
운영 안내정보 용도 컬럼 마이그레이션 — PASS. 사용자 요청으로 NAS AS5304T-SON의 TDK_POS를 직접 확인한 후 `20261223_ai_knowledge_purpose.sql`을 적용했다. 적용 전 ai_knowledge_entries 0건과 목적 컬럼 미존재를 확인하고 기존 테이블 정의를 `.codex-backups/20261223-ai-knowledge-production/ai_knowledge_entries-before.sql`에 저장했다. 적용 후 purpose ENUM(STORE_INFO,CUSTOMER_ROLE,STAFF_ROLE), NOT NULL, 기본 STORE_INFO 및 기존 행 수 0건을 확인했다. 역할 내용 이전 및 역할 관리 기능은 여전히 미완료이며 서버 재시작이나 운영 배포는 하지 않았다.
안내정보 및 AI 역할 관리 통합 재개 — IN_PROGRESS. 기존 TEST DB를 읽기 전용으로 확인한 결과 ai_assistant_policy 저장 행 0건, ai_knowledge_entries 항목 0건이며 기존 코드의 기본 고객·직원 역할이 사용된다. ai_knowledge_entries의 용도 컬럼과 STORE_INFO 공개 조회 제한은 이미 적용되어 다시 변경하지 않았다. 남은 작업: 기본값을 포함한 기존 역할의 중복 없는 보존 및 직원 통역 역할 활성화, 공통 관리 화면 CRUD/순서/메뉴, 활성 역할 요청 연동, 실제 TEST HTTPS 관리자 화면과 모의 요청 및 빌드 검증. 운영 DB·TEST DB 변경 및 유료 API 호출 없음. 전체 기능은 미완료다.

안내정보 및 AI 역할 관리 통합 — PASS. 3000번 TEST HTTPS ADM의 안내정보에 매장 안내정보, 고객용 AI 역할, 직원용 AI 역할을 추가했다. 공통 화면과 기존 API에서 용도별 조회, 등록, 수정, 삭제, 사용 ON/OFF 및 적용 순서를 검증했다. 동일 ID가 다른 용도로 전달되면 변경을 거부하며 기존 수정 버전과 인증 검사를 유지한다. 기존 안내정보 분류, 음식 상세와 메뉴 연결은 회귀 테스트로 보존을 확인했다. AI 기본 설정에서는 역할 입력 영역을 제거하고 질문·응답 제한 UI는 유지했다.

TDK_POS_TEST에 역할 이전 SQL만 적용했다. 고객 기본 역할 7건, 직원 HOS 양방향 통역 역할 5건이 활성으로 등록됐다. 기존 역할이 저장된 경우에는 고객 원문을 활성 항목으로 보존하고 직원 원문은 비활성 보관한다. 임시 테이블에서 기존 원문 보존과 삭제 후 SQL 재실행 시 항목이 다시 생기지 않음을 확인했다. 실제 TEST DB에서도 재실행 결과가 동일하고 STORE_INFO가 유지됐다. 운영용 SQL은 db-migrations/20261223_ai_knowledge_roles.sql에 준비했다. 운영 적용 시 공개 조회가 STORE_INFO로 제한된 버전과 함께 반영해야 한다.

AI 요청은 저장 직후 다음 요청에서 활성 역할만 순서대로 조회한다. 고객 요청에는 고객 역할·공개 안내·QR 메뉴를 담고 직원 요청에는 직원 통역 역할을 적용한다. 필수 정보 보호·인증·비용·질문 횟수·기록 경로는 보존했다. TEST의 정상 신뢰 등록과 PIN 로그인으로 Chrome에서 세 메뉴를 검증했고, 모의 Responses 전송에서 용도 격리와 즉시 반영을 확인했다. 기존 전체 실행 테스트의 공유 API 키 미등록 전제는 TEST 설정과 맞지 않아 해당 테스트만 실행하지 못했다. 단위 검사 21건, 안내정보 DB 회귀 검사, HTTPS 브라우저와 모의 요청, 변경 범위 ESLint 및 npm run build -- --webpack 성공. 실제 유료 호출, 운영 DB 적용 및 배포는 없었다. 복구 체크포인트는 .codex-backups/20261223-ai-knowledge-roles에 남겼다.
최종 확인에서 tsc --noEmit 종료 코드 0, TEST 기본 역할 12건 활성 및 임시 관리자·분류·항목 잔존 0건을 확인했다.

운영 안내정보 및 역할 마이그레이션 — BLOCKED (현재 실행 중인 이미지의 STORE_INFO 필터 확인 대기). NAS AS5304T-SON의 TDK_POS를 직접 확인했다. 안내정보, 분류 및 현지화 테이블 4개의 구조와 데이터를 .codex-backups/20261223-ai-knowledge-role-data-20261223080618062/backup.json에 백업했으며 각 테이블은 0건이었다. SHA-256은 8ab68d3dbbc01f2f7b0f010d789e0dcf1a0304e9c9a4f940f015af5d70aa3d5d다. ai_assistant_policy는 적용 전에 운영 DB에 없어 보존할 기존 저장 역할은 없었다. purpose 컬럼은 STORE_INFO/CUSTOMER_ROLE/STAFF_ROLE, NOT NULL, 기본 STORE_INFO가 이미 확인되어 20261223_ai_knowledge_purpose.sql을 재실행하지 않았다.

고객용 AI와 통역 서비스가 기본 OFF임을 확인한 후 역할 SQL의 전제인 기존 20261222_ai_assistant_policy.sql, 20261222_ai_unlimited_policy.sql, 20261222_ai_response_limits.sql로 빈 정책 테이블을 준비했다. 질문·응답 제한 및 역할 컬럼과 정책 0건을 확인했다. 운영 모델 1건, 가격 3건, 사용량·질문 카운터 0건 및 사용량 비용 컬럼 3개를 확인했다. 적용한 DDL은 새 빈 정책 테이블에 한정되며 API 키·비용·주문 설정을 변경하지 않았다. 자동 검토의 최초 백업 거부 후 백업 범위를 안내정보 및 역할에 한정했다.

로컬 배포 소스에는 고객용 STORE_INFO 조회 제한이 있지만 NAS 읽기 전용 SSH가 Permission denied (publickey,password,keyboard-interactive)로 실패해 현재 실행 이미지의 필터를 확인할 수 없었다. 이전 버전은 모든 활성 안내정보를 고객 AI에 제공할 수 있어 20261223_ai_knowledge_roles.sql의 활성 역할 등록은 보류했다. 운영 배포 준비 SQL의 스키마 전제는 충족했다. 필터가 포함된 버전을 사용자가 배포하고 해당 이미지 버전이 확인되면 역할 SQL을 적용해 고객용 7건과 HOS 통역 5건, 중복 방지 및 데이터 보존을 검증한다. 운영 빌드, 배포, 재시작 및 유료 호출은 수행하지 않았다.

TDKADM AI 모델 사용 설정 — IN_PROGRESS. 수정창의 gpt-6-luna 자동 표시와 목록·사용 변경의 DB 전용 검사 불일치를 수정한다. TEST/운영 읽기 전용 확인에서 현재 양쪽 모두 공식 출처와 텍스트 확인 저장값이 존재한다. 운영 모델은 ON, QR 용도 허용은 OFF였다. 기존 확인 정보의 서버 공통 적용과 저장, 차단 사유 및 화면을 수정한 뒤 TEST HTTPS와 빌드를 검증한다.

TDKADM AI 모델 사용 승인 및 설정 — PASS. 이전 수정창이 gpt-6-luna에 대한 공식 확인값을 브라우저에서만 채워 보여주는 반면 모델 목록과 사용 ON 요청은 DB 저장값만 확인했다. 서버의 동일한 준비 조건을 목록, 선택, 활성화 및 호출 판정에 사용하도록 통일했다. 기존에 유효한 출처와 확인일은 유지한다. 기존 gpt-6-luna 행의 확인값이 부족하면 확인된 공식 정보를 사용하고, 수정 저장 또는 사용 ON에서 기존 행에 기록한다. 다른 모델은 기존 공식 출처·확인일 조건을 유지한다. 수정창 상세 정보는 기본으로 열리고, 실패 시 API 접근 미확인·텍스트 지원 미확인·지원 종료를 구체적으로 표시한다. QR 용도 허용과 고객 서비스 설정은 계속 AI 기본 설정에서 관리한다.

TDK_POS_TEST와 3000 HTTPS를 확인한 후 정상 신뢰 등록, PIN 및 OWNER 재인증으로 Chrome에서 검증했다. 기존 gpt-6-luna를 잠시 OFF로 두고 확인값과 현재 가격 연결을 비운 시나리오에서 사용 ON으로 전환하자 공식 텍스트 확인값이 저장됐다. 상세 정보 기본 펼침과 수정 저장, OFF 및 재ON, AI 기본 설정의 gpt-6-luna 선택 가능과 선택 상태, 가격 없는 선불 상태에서 QR 홈 및 주문하기 버튼 표시를 확인했다. 미확인 임시 모델의 활성화 실패 사유도 확인했다. 기존 TEST 모델 필드와 가격 연결을 복원했고 변경 버전은 증가시켰다. 임시 계정과 모델을 정리했다. ESLint, tsc --noEmit, 관련 검사 8건, 전체 webpack 빌드 통과. 유료 호출 없음.

운영 DB 읽기 전용 확인에서 gpt-6-luna 공식 텍스트 정보와 모델 사용 ON, QR 용도 OFF를 확인했다. 이 변경에 별도 데이터 마이그레이션은 필요 없다. 사용자가 배포한 뒤 기존 모델을 AI 기본 설정에서 선택하고 필요한 QR 용도 허용을 저장하면 된다. 운영 DB 쓰기, 서버 빌드 및 배포는 하지 않았다. 변경 체크포인트는 .codex-backups/20261223-ai-model-support, HTTPS 검증 스크립트는 .codex-backups/20261223-ai-model-support-https.mjs에 남겼다.

TDKADM AI 모델 관리 토글 통일 — PASS. 기존 StaffToggle을 재사용해 카드 우측 상단의 모델 사용과 등록·수정 팝업의 Responses API 텍스트 생성 지원 확인에 동일한 슬라이더를 적용했다. 상태는 트랙 왼쪽에 표시하며 ON은 초록, OFF는 회색, 흰 원은 상태에 맞춰 이동한다. 공식 지원이 이미 확인된 gpt-6-luna는 ON 읽기 전용을 유지한다. 카드 변경은 기존 setEnabled를 실행하고, 저장 중 중복을 차단하며 실패하면 이전 상태를 복원한다. 팝업은 저장 전까지 초안만 바뀐다. 신규 등록의 수동 확인은 저장 버튼에서 기존 register와 update를 순서대로 실행한다. 후속 저장 실패 시 등록된 모델을 다시 생성하지 않고 남은 저장을 재시도할 수 있다.

3000 HTTPS와 TDK_POS_TEST를 확인하고 정상 OWNER 로그인으로 Chrome 데스크톱·390px 화면의 색상, 크기, 상태 위치 및 슬라이딩을 비교했다. 카드 실제 ON/OFF, 모의 실패의 복원과 중복 요청 1건, 등록 및 수정에서 저장 시에만 DB 반영, 취소 시 기존 값 유지, 공식 확인 토글의 읽기 전용을 검증했다. 임시 테스트 계정과 모델을 제거하고 기존 모델 상태를 복원했다. TypeScript, 수정 파일 ESLint 및 diff 검사 통과. API, DB 구조, 활성화 정책 변경과 운영 배포는 없다. 복구 체크포인트는 .codex-backups/20261223-ai-model-toggle에 기록했다.

TDKADM AI 기본 설정 하단 간소화 — PASS. AI 사용량 및 비용, 비용 관리, 질문 횟수 제한, AI 응답 제한, 예상 사용 비용, AI 모델 테스트 순으로 배치했다. 오늘·이번 달 카드는 사용 횟수와 비용을 강조하고 저장된 환율의 원화 환산, 접힌 토큰 상세 및 새로고침을 제공한다. 선불 결제와 질문 무제한은 AI 모델 관리와 동일한 ON/OFF 토글을 사용한다. 선불 ON에서 한도 입력을 숨기며 입력값을 유지한다. 질문·응답·예상 비용·모델 테스트는 독립적으로 펼칠 수 있고 접힌 제목에 저장 요약을 표시한다. 저장은 기존 인증과 API를 사용하며 각 영역의 변경만 반영한다. 저장 오류와 모델 테스트 차단 사유는 접힌 상태에서도 확인할 수 있다.

3000번 TEST HTTPS와 TDK_POS_TEST를 확인하고 정상 OWNER 인증으로 Chrome 데스크톱과 모바일 360·390·430px 화면을 검증했다. 표시 순서, 카드 배치, 접기·펼치기, 토글 색상, 한도값 유지, 사용량 새로고침, 비용·환율·질문 및 응답 제한의 실제 저장과 새로고침 후 반영을 확인했다. TEST 설정을 복원하고 임시 관리자를 정리했다. TypeScript, 수정 파일 ESLint 및 수정 범위 diff 검사 통과. 기존 AI 실행 정책, 계산, API 및 DB 구조 유지. 유료 호출 0건, 운영 배포 미실행. 복구 체크포인트는 .codex-backups/20261223-ai-settings-layout에 남겼다.

TDKADM AI 기본 설정 전체 간소화 — PASS. 사용량·비용을 최상단에 배치하고 AI 도우미 상태에는 저장된 모델·추론 수준, 테이블·입구 QR 상태 및 최종 가용성을 표시한다. 상세 상태와 사용 모델·서비스 설정부터 모델 테스트까지의 설정은 기본으로 접힌다. 상태 상세를 접어도 차단 사유를 확인할 수 있다. 모델 및 서비스의 체크박스는 기존 슬라이딩 토글로 통일했다. 하단 설정과 계산은 기존 구성 및 저장 경로를 재사용한다.

TDK_POS_TEST에 연결된 3000번 TEST HTTPS에서 정상 OWNER 로그인으로 Chrome 데스크톱 및 360·390·430px 모바일 화면을 검증했다. 섹션 순서, 상태 요약과 상세, 토글 색상, 접기·펼치기 후 수정 중인 값 유지를 확인했다. QR 요청 제한 시간과 서비스 OFF를 실제 저장한 뒤 갱신된 요약, 접힌 상태의 차단 사유 및 새로고침 후 값을 확인했다. 다른 설정의 유지와 테스트 설정 복원, 임시 관리자 제거를 확인했다. 테스트 당시 환율은 미설정이었다. TypeScript, ESLint 및 수정 코드 diff 검사 통과. 실제 유료 호출 0건, 운영 배포 미실행. 복구 체크포인트는 .codex-backups/20261223-ai-settings-full에 남겼다.
