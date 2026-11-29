# QR 주문 설정 2단계 — 2026-11-29

## 구현

- 1단계 `system_settings`의 `qr_order_time_mode`, `qr_order_manual_enabled`, `qr_order_start_time`, `qr_order_end_time`, `qr_order_auth_enabled`를 그대로 읽는다. 저장값이 없는 경우 기본값은 수동 허용, 11:00~21:00, 인증 ON이다. 파싱이 실패한 저장값이나 DB 조회 오류는 운영자의 수동 차단과 구분하고 신규 주문을 차단한다.
- 공통 서버 정책 `resolveQrOrderingAvailability`는 허용 여부, 운영 방식, 차단 사유와 안내, 적용 시간 범위, 계산 가능한 다음 경계 시각을 반환한다. 수동 모드는 저장된 스위치를 사용한다. 예약 시간은 Asia/Seoul 기준으로 시작을 포함하고 종료를 제외하며 자정 넘김을 허용한다.
- 영업시간 모드는 기존 요일별 시간, 브레이크타임, 날짜 지정 휴무, 임시 영업, 공휴일 규칙, 당일 조기 종료·브레이크타임을 사용한다. 공휴일은 운영자가 저장한 예외 규칙에 따라 처리한다. 자동 공휴일 조회 API는 주문 요청 경로에 필요하지 않다. 자정 이후에는 기존 영업시간 판정이 전날 영업 구간을 이어서 적용한다.
- 고객 메뉴와 장바구니에 현재 차단 사유를 표시하고 주문 전송 버튼을 제어한다. 기존 5초 상태 갱신, 화면 복귀, 브라우저 활성화, 시간 경계와 전송 직전에 재조회한다. 장바구니는 고객이 주문에 성공할 때까지 유지한다.
- 주문 접수와 TV 인증 발급·검증은 DB 쓰기 전에 최신 정책을 확인한다. 운영 시간 차단은 `QR_ORDERING_CLOSED`, 설정 조회·파싱 문제는 `QR_ORDERING_UNAVAILABLE`로 구분한다. 인증 ON에서 최초 주문에 유효한 검증 기록이 필요하며 TV 인증 준비 실패는 `QR_AUTH_UNAVAILABLE`로 차단한다. 인증 OFF에서는 발급·검증 없이 대표 기기를 같은 트랜잭션에서 선점하며 HOS 승인으로 이어진다. 기존 PENDING 주문은 차단 중에도 직원이 처리할 수 있다.
- 고객 상태 조회와 신규 요청은 설정 저장 후 최신 값을 읽는다. 기존 개발용 인증 OFF 환경변수와 예제 값을 제거했다. 운영용 이전 플래그의 소스 참조도 없다. 기존 TV DP1·HOS 인증번호 조회와 화면 표시, QR 고객 진입·조회, 직원 주문 처리 경로를 그대로 사용한다.

## 변경 파일

- 공통 정책과 조회 — `src/lib/qr-ordering.ts`, `src/lib/qr-ordering-policy.ts`, `src/lib/qr-order-settings.ts`, `src/lib/qr-order-settings-model.ts`, `src/lib/qr-business-hours.ts`, `src/lib/qr-title-settings.ts`
- 서버 접수와 인증 — `src/app/api/qr/table-orders/route.ts`, `src/app/api/qr/order-auth/route.ts`, `src/app/api/qr/order-auth/verify/route.ts`, `src/lib/qr-order-auth.ts`, `src/lib/qr-order-auth-attempt-policy.ts`, `.env.development.example`
- 고객과 관리자 화면 — `src/app/qrorder/order/page.tsx`, `src/app/qr/QrMenuClient.tsx`, `src/app/admin/qr/order-settings/QrOrderSettingsEditor.tsx`
- 테스트 — `src/lib/qr-ordering-policy.test.mjs`, `src/lib/qr-order-auth-attempt-policy.test.mjs`, `tests/qr-auth-off-http.integration.mjs`, `tests/qr-ordering-browser.integration.mjs`
- 작업 기록 — `PLANS.md`, 이 문서

## 검증

- QR 관련 단위 및 회귀 172개, 설정·메뉴 9개, API 접근 31개 통과. HOS·KDS·선풍기·QR 탐색 관련 단위 테스트 200개 통과. Windows Node 테스트에서는 기존 경로 별칭을 ESM·CommonJS 테스트 방식에 맞추는 로컬 실행 훅을 사용했다.
- `TDK_POS_TEST` 저장과 복원, QR 발급·스캔 HTTP, 시간 모드와 인증 설정 변경 HTTP 통과. 수동 차단 및 재허용, 예약 시간 안팎, 같은 시작·종료 값 거부, 임시 영업·브레이크타임·휴무, 차단 중 조회, 무인증 최초 주문 차단, 인증 OFF 상태의 동시 선점과 후속 주문을 검증했다. 예약 시간과 영업시간 경계·자정 넘김·예외는 시각을 고정한 단위 테스트에서도 검증했다.
- TV 인증 HTTP 회귀에서 번호 발급·만료·검증, TV·HOS의 동일 번호와 만료 시각, 대표 선점, HOS 승인·거부, PAY와 두 COMPLETE 경로, 새 이용 회차의 재인증을 확인했다.
- 로컬 Chrome에서 주문 차단과 재허용에 따라 장바구니를 유지하며 전송 버튼이 바뀌는 것을 확인했다. 인증 요청 저장에 `QuotaExceededError`가 나도록 한 상태에서 모달, 키패드와 개발 DB 번호 발급을 확인했다. 실제 매장 DP1과 HOS 장비 화면, 선풍기 실기 제어는 현장 검증 대상이다.
- 과거 다중 고객 스크립트는 조회와 복수 고객 동시 주문을 허용하던 이전 정책을 전제로 하며 이번 실행에서 정리 중 외래 키 오류가 발생했다. 이번 실행이 만든 테이블 1개, 연결 QR과 임시 세션·선주문을 확인하고 삭제를 검증했다. 현재 정책의 동시 선점, 자유 조회와 회차 분리 검증은 위 HTTP 테스트에서 통과했다. 개발 설정과 TV 상태를 복원했다. 관리자 발급 검증에 사용한 개발용 일련번호는 기존 테스트의 정책대로 재사용되지 않는다.
- TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드 통과. 기존 메뉴 이미지 파일 추적 경고 2건이 있었다.

## 복구와 배포

- 수정 전 아카이브는 `.codex-backups/20261129-qr-order-settings-stage-02-before.zip`이다. 동일명 `route.ts` 항목의 순서는 주문 접수, 인증 발급, 인증 검증이다. 경로를 보존한 수정 후 아카이브는 `.codex-backups/20261129-qr-order-settings-stage-02-after.zip`이다.
- 실제 적용에는 승인된 소스 배포가 필요하다. 배포 시 기존 TV 인증 스키마와 상태 행을 확인하면 된다. 설정 변경은 배포 후 다음 요청에서 읽는다. 신규 DB 마이그레이션은 없다. 운영 DB, Git 커밋·푸시, NAS 배포와 Docker 재시작은 실행하지 않았다.
