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
