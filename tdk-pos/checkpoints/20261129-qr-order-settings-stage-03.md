# QR 주문 설정 3단계 — 2026-11-29

1. **2단계 구현 분석**

   수동 허용, 영업시간 연동, 지정 시간, 발급·검증·접수, 대표 기기 선점, HOS 승인, PAY·COMPLETE는 이미 연결돼 있었다. 이번에는 설정 전환 시 열린 모달과 미사용 인증의 수명, 동시에 들어온 같은 주문 요청을 보완했다.

2. **주문인증 ON/OFF 최종 처리**

   ON의 첫 주문은 유효한 두 자리 인증이 필요하다. OFF의 첫 주문은 바로 대표 후보와 PENDING 주문을 생성한다. 설정이 실제로 바뀌면 만료 전 PENDING·VERIFIED 인증 기록을 차단하고, 표시 중인 활성 번호를 지운다. 소모된 인증 이력과 기존 PENDING 주문은 유지한다.

3. **ADM과 서버의 단일 기준**

   `system_settings.qr_order_auth_enabled`가 결정한다. 값이 없으면 ON이다. 값이 유효하지 않거나 설정 조회가 실패하면 신규 주문을 차단한다. 조회 실패, 인증 준비 실패, 이전 환경변수와 ADM 값 충돌은 모의 오류 테스트로 검증했고, 누락값은 개발 DB와 HTTP에서도 검증했다.

4. **이전 환경변수**

   `TDK_QR_ORDER_AUTH_ENABLED`, `TDK_QR_ORDER_AUTH_TEST_OFF`의 런타임 참조가 없음을 확인했다. 환경변수 때문에 ADM 저장값이 바뀌는 분기는 없다.

5. **고객 화면**

   기존 상태 갱신에서 OFF를 받으면 열린 모달·기존 인증 요청을 정리한다. 장바구니는 유지하고 고객이 주문 전송을 다시 누른다. 정책 경합으로 이전 화면의 요청이 거절되면 상태를 다시 읽는다. 다른 기기에 표시하는 기존 안내 문구를 서버 응답에도 적용했다.

6. **서버 접수·인증**

   인증 발급·검증·접수 트랜잭션에서 인증 상태를 공유 잠금으로 읽고, ADM 저장은 같은 설정을 먼저 배타 잠금한다. 사용하지 않는 인증 기록 정리와 설정 변경은 한 트랜잭션에서 수행한다. 만료, 미인증, 다른 고객이나 이전 이용 회차의 인증 사용을 기존 검증으로 차단한다.

7. **대표 기기 권한**

   두 모드 모두 동일한 테이블 잠금과 대표 후보 생성을 사용한다. 이미 확인된 대표 기기는 후속 주문에서 재인증하지 않는다. 새 회차는 새 대표 후보로 시작한다. 다른 기기에는 `현재 주문 중인 기기에서만 주문을 전송할 수 있습니다.`를 표시한다.

8. **HOS 승인**

   ON/OFF 접수는 HOS 승인 대기로 간다. HOS 승인 확정, 거절 후 후보 해제, 승인과 거절 경합, 시간 차단 후 기존 대기 주문 처리를 개발 DB에서 확인했다.

9. **TV DP1·HOS 응답**

   HTTP에서 같은 번호 및 만료 시각, OFF 전환 후 활성 번호 제거, 재활성화 시 이전 인증 거절을 확인했다. DB 통합에서 기존 인증 유효시간 설정, 기본값, 동시 발급, 만료를 확인했다. 표시 위치·색·테두리·광고 렌더링 코드는 이번 단계에서 수정하지 않았다.

10. **주문 시간과 인증 조합**

    양 모드에서 수동 허용과 중지, 영업시간 허용·브레이크·휴무, 지정 시간 내외를 개발 HTTP로 확인했다. 서울 기준 경계와 자정 넘김은 주문 시간 단위 테스트에 포함했다.

11. **동시성**

    ON의 동시 인증·대표 선점, OFF의 서로 다른 기기 동시 주문, 같은 기기의 같은 요청 ID 재전송, HOS 승인·거절과 COMPLETE 경합이 통과했다. 같은 기기의 동시 전송은 201과 200을 반환했으며 주문 ID는 동일했다.

12. **브라우저**

    로컬 Chrome에서 장바구니 보존, 시간 설정 변경, 열린 인증창에서 ON→OFF, 열린 주문 화면에서 OFF→ON, OFF 직접 접수, 인증 만료와 오입력 후 재시도, 두 자리 입력 후 자동 검증·접수를 확인했다. 저장소에 `QuotaExceededError`를 주입해도 번호가 발급됐다.

13. **기존 QR 기능 회귀**

    QR 입장·전환·현재와 이전 회차 조회, 초대와 토큰 보존, 만료 요청 격리, TV-7C 및 TV-7D의 HOS·POS·PAY·COMPLETE가 통과했다. 초대 스크립트는 현재 상태 응답, 활성 테이블 전환, QR 식별자 허용 문자와 임시 데이터 정리 순서에 맞췄다. 과거 `tests/qr-multicustomer-db.integration.mjs`는 두 고객의 무인증 동시 접수와 이전 조회 제한을 전제한다. 해당 파일은 보존하고 현재 정책에 맞는 HTTP 시나리오에서 동시 선점과 조회를 검증했다. 실패한 이전 실행의 테스트 행만 식별해 정리했고, 개발 DB 설정과 TV 상태를 복원했다.

14. **변경 파일**

    - 설정·정책 — `src/lib/qr-order-settings.ts`, `src/lib/qr-ordering.ts`, `src/lib/qr-table-order-claim-policy.ts`
    - 인증·접수 — `src/app/api/qr/order-auth/route.ts`, `src/app/api/qr/order-auth/verify/route.ts`, `src/app/api/qr/table-orders/route.ts`
    - 고객 화면 — `src/app/qr/QrMenuClient.tsx`
    - 검증 — `src/lib/qr-ordering.test.mjs`, `tests/qr-auth-off-http.integration.mjs`, `tests/qr-ordering-browser.integration.mjs`, `scripts/verify-qr-invite-development.cjs`
    - 기록 — `PLANS.md`, 이 문서

15. **품질 검사**

    QR 174개, ADM 설정·내비게이션 9개, API 접근 31개, HOS·KDS·선풍기·QR 탐색 단위 테스트 200개가 통과했다. TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드가 통과했다. 메뉴 이미지 추적에 기존 빌드 경고 2건이 남아 있다.

16. **운영 배포**

    승인 후 소스 배포와 운영 DB의 기존 TV 인증 스키마 및 상태 행 확인이 필요하다. 새 마이그레이션이나 기능 플래그는 필요하지 않다. 운영 DB 수정, Git 커밋·푸시, NAS 배포와 운영 컨테이너 재시작은 하지 않았다.

17. **현장 장비**

    TV·HOS 인증번호 조회 API와 로컬 Chrome 고객 화면을 검증했다. 실제 TCL TV Bro 광고 중앙 표시, HOS 매장·QR 주문 화면 하단 표시, 만료와 OFF 전환 시 양쪽의 번호 해제는 승인된 운영 배포 후 현장 장비에서 확인한다.

수정 전 소스는 `.codex-backups/20261129-qr-order-settings-stage-03-before.zip`, 초대 스크립트 원본은 `.codex-backups/20261129-qr-order-settings-stage-03-invite-before.zip`, 검증을 마친 소스는 `.codex-backups/20261129-qr-order-settings-stage-03-after.zip`에 보관했다.
