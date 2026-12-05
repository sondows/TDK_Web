# TDKKDS 코드 정리 2단계 — A01·A02 안전 제거

작성일: 2026-12-04. 기준 분석: checkpoints/20261204-kds-code-cleanup-analysis.md의 A01·A02.

## 1. 결과와 변경 범위

| 항목 | 상태 | 실제 변경 |
|---|---|---|
| A01 | PASS | src/lib/kds-order-note.ts — 재확인한 0바이트 파일 1개 삭제 |
| A02 | PASS | src/lib/kds-model.ts — KDS_COMPLETION_COUNTDOWN_MS 선언 1줄만 제거 |
| 관련 단위 회귀 | PASS | 기존 23개 파일: 등록 208, PASS 195, FAIL 0, SKIP 2, TODO 11 |
| 품질 검사 | PASS | TypeScript·변경 파일 ESLint·git diff --check·프로덕션 빌드 |

이번 작업의 소스 diff는 2개 경로, 코드 1줄 삭제다. 이 체크포인트만 새로 추가했다. PLANS.md와 기존 분석 보고서·체크포인트·테스트는 수정하지 않았다. A03·A04 및 B/C/D 후보는 진행하지 않았다.

## 2. A01 삭제 직전 확인

- Get-Item으로 src/lib/kds-order-note.ts가 여전히 0바이트임을 확인했다.
- src·tests·scripts의 import·경로·동적 접근과, 프로젝트 전체의 이름 참조를 검색했다. 실행 코드의 모듈 참조는 없었고 기존 분석 문서의 기록만 존재했다.
- src/lib의 빈 파일로 Next.js route/page 등의 자동 실행 진입점이 아니다. package.json은 private 앱이며 공개 패키지 export 계약도 없었다.
- src/lib/kds-order-note.test.mjs는 그대로 유지했다. 이 파일은 삭제한 빈 파일이 아닌 kds-model.ts의 customerFacingKdsOrderNote를 import한다.
- 실제 요청 마커 처리 함수와 일반 요청 문구 보존 로직은 변경하지 않았다. 관련 테스트 3건이 모두 통과했다.

## 3. A02 삭제 직전 확인과 유지 코드

- 프로젝트 전체 검색에서 KDS_COMPLETION_COUNTDOWN_MS의 코드 참조는 kds-model.ts의 선언 1곳뿐이었다. 그 외 검색 결과는 기존 분석 문서의 기록이었다.
- 내부 함수·테스트·스크립트의 직접/문자열 사용과 model namespace 주입 경로를 확인했다. 이 export를 읽는 동적 접근이나 외부 공개 계약은 확인되지 않았다.
- 제거한 코드는 다음 1줄이다.

~~~ts
export const KDS_COMPLETION_COUNTDOWN_MS = DEFAULT_KDS_COMPLETION_COUNTDOWN_SECONDS * 1000;
~~~

- 수정 후 src·tests·scripts에 삭제된 상수 및 빈 모듈을 참조하는 코드는 0건이다. rg 검색 종료 코드 1은 일치 없음이며 검사 실패로 계산하지 않았다.
- DEFAULT_KDS_COMPLETION_COUNTDOWN_SECONDS = 5, KDS_ADDON_COMPLETION_COUNTDOWN_SECONDS = 3, KDS_POT_COMPLETION_COUNTDOWN_SECONDS = 3을 유지했다.
- kdsCompletionCountdownMs, 시작 취소 시간 계산, ADM 설정, 완료 요청 grace/복구 시간 및 완료 후 경과시간 계산을 유지했다.
- 수정 전 파일에서 해당 선언과 개행만 뺀 예상 바이트와 수정 후 파일이 정확히 일치했다. 줄바꿈·주석·기타 코드의 변경도 없다.

## 4. 단위 테스트 실행 결과

1단계와 같은 파일 선택 규칙으로 각 파일에 node --experimental-strip-types --test <file>를 실행하고 TAP 결과를 집계했다. 실행 전 파일 내용을 확인해 실제 DB·HTTP·Chrome 연결 없이 pure/mock을 사용함을 확인했다. 인증 mock 내 DB_NAME 문자열은 가짜 환경이며 실제 연결을 만들지 않는다.

| 테스트 파일 | 등록 | PASS | FAIL | SKIP | TODO |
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

| 범위 | 1단계 | 이번 실행 | 차이 |
|---|---|---|---|
| 파일 수 | 23 | 23 | 0 |
| 총 등록 | 208 | 208 | 0 |
| PASS | 195 | 195 | 0 |
| FAIL | 0 | 0 | 0 |
| SKIP | 2 | 2 | 0 |
| TODO | 11 | 11 | 0 |

A01의 order-note 3건, A02의 model 59건·pot-controls 2건·task-completion-window 2건과 ADDON 3초 관련 2건이 모두 위 범위에 포함된다. SKIP/TODO를 PASS로 합산하거나 제거하지 않았다.

## 5. 품질 검사

- npx.cmd tsc --noEmit --incremental false: 종료 코드 0. 새로운 증분 파일 작성을 피하면서 타입을 검사했다.
- npx.cmd eslint src/lib/kds-model.ts: 종료 코드 0, 경고 0건.
- git diff --check: 통과. 대상 두 경로만 지정한 재확인도 종료 코드 0.
- npm.cmd run build: 종료 코드 0. TypeScript 및 정적 페이지 생성 완료.
- 빌드 경고는 기존 menu-image-storage.ts:18,34의 동적 파일 경로 추적 2건이며 새 빌드 경고는 없었다.
- Git의 LF→CRLF 알림은 줄바꿈 설정 안내다. 실제 model 바이트 비교에서 제거한 한 줄 외 줄바꿈 변경이 없음을 확인했다.
- 빌드 전 .env.local과 상속 환경의 DB_NAME이 TDK_POS_TEST임을 설정 읽기만으로 확인했다. 빌드 출력의 환경 파일도 .env.local이었다. DB 연결·조회·데이터 변경, DB 통합 runner는 실행하지 않았다.

## 6. 기존 미커밋·미추적 변경 보존

- 시작 시 Git 상태를 확인했다. 이미 변경된 KitchenClient, kds-server, grouping, POS 결제, ADM 메뉴 및 테스트·팔레트 신규 파일 등을 덮어쓰지 않았다.
- 허용된 두 소스와 이번 새 체크포인트를 제외한 기존 Git 관리/미추적 비제외 파일 1414개의 경로+내용 SHA-256 집계가 작업 전후와 빌드 후 동일했다.
- 보존 digest: d21b262f16f9c380f5579901c1d792b0c7344f9d39137e0b35762a9288e99e92.
- kds-model.ts는 작업 시작 바이트를 기준으로 상수 선언 1줄만 제거한 예상 결과와 정확히 일치했다. 빈 파일은 삭제됐고 동명 테스트 및 실제 formatter는 보존됐다.
- git reset, 전체 git restore, 커밋·푸시·NAS 배포를 하지 않았다. 운영 DB 접근, 테스트 DB 데이터 변경, 스키마 변경도 하지 않았다.

## 7. 기능 영향·보류·미검증

- 런타임에서 참조되지 않는 빈 파일과 상수만 제거했으며 실행 함수·타이머·상태·API·UI·데이터 구조의 로직 변경은 없다. 기존 195 PASS도 유지됐다.
- A01/A02 보류 항목은 없다.
- DB·Chrome 통합 및 실기기 검증은 이번 범위에서 미실행이다. 요청서에서 해당 통합은 필수로 요구하지 않았으며 정적 확인·단위 테스트·빌드에서 범위 확대를 요구하는 결과는 없었다.
- 빌드 산출물 생성과 별개로 기존 소스·테스트·설정·문서 보존을 내용 해시로 확인했다.

## 8. 다음 정리 후보

A03(테이블 시작 처리의 중복 START 비교식)은 별도 후속 후보로 남긴다. 이번에는 해당 조건과 A04 서버 옵션, B01~B06, C01~C05, D01~D07을 수정하지 않았다. 다음 작업도 현재 참조를 다시 확인하고 별도 지시 범위에서 진행해야 한다.
