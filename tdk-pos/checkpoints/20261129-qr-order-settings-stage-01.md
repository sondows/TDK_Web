# QR 주문 설정 1단계 — 2026-11-29

## 구현 결과

- TDKADM의 QR 하위 메뉴에 `QR 주문 설정`을 추가했다. 메뉴와 페이지/API 권한은 기존 QR 관리 설정과 같은 `OWNER`·`MANAGER` 정책을 쓴다.
- 설정 화면에서 수동 설정, 영업시간 연동, 지정 시간 운영을 선택하고, 수동 허용과 주문인증 사용을 각각 독립적으로 설정할 수 있다.
- 수동 허용 기본값은 ON, 주문인증 기본값은 ON이다. 지정 시간 기본값은 11:00~21:00이며, `18:00~02:00` 같은 자정 넘김 설정을 허용하고 시작·종료가 같은 설정은 거부한다.
- 모드를 바꿔도 수동 허용·지정 시간 값은 편집 상태와 저장값으로 유지된다. 영업시간 연동은 기존 `qr_business_hours_*` 등의 영업시간 데이터를 참조하는 모드만 저장하며 별도 복사본을 만들지 않았다.
- 기존 `system_settings`에 `qr_order_time_mode`, `qr_order_manual_enabled`, `qr_order_start_time`, `qr_order_end_time`, `qr_order_auth_enabled`를 저장한다. 5개 값은 관리자 API의 한 DB 트랜잭션으로 갱신한다. 기본값은 DB에 저장값이 없을 때 사용한다.
- 새 관리자 API `GET/PUT /api/admin/qr-order-settings`는 현재 ADM 직원과 메뉴관리 권한을 확인하고, PUT은 동일 출처 확인과 서버 입력 검증을 수행한다.
- `TDK_QR_ORDER_AUTH_ENABLED`의 현재 `src` 요청 경로 사용은 발견되지 않았다. 과거 설정/단계 기록에만 남아 있다. 주문시간 적용과 인증 ON/OFF 연결은 이 단계에서 하지 않았다.
- QR 고객 화면, 주문 API, 인증 발급·검증, TV DP1, HOS 승인과 기존 인증버튼 설정은 변경하지 않았다. 신규 설정을 참조하는 QR 주문 런타임 코드는 없다.

## 주요 파일

- `src/lib/admin-navigation.ts`, `src/lib/admin-navigation.test.mjs`
- `src/app/admin/qr/order-settings/page.tsx`
- `src/app/admin/qr/order-settings/QrOrderSettingsEditor.tsx`
- `src/app/api/admin/qr-order-settings/route.ts`
- `src/lib/qr-order-settings-model.ts`, `src/lib/qr-order-settings-model.test.mjs`
- `src/lib/qr-order-settings.ts`
- `src/lib/api-route-manifest.json`
- `tests/qr-order-settings-db.integration.mjs`, `package.json`
- `PLANS.md`

## 검증

- 설정 모델·관리 메뉴 테스트: 9개 통과
- QR 관련 단위 회귀 테스트: 169개 통과
- API 접근·QR 정책 테스트: 31개 통과
- `TDK_POS_TEST` DB 저장·재조회 테스트 통과. 설정 5개 키의 기존 값을 보관하고 테스트 설정을 저장한 뒤, 재조회·관리자 기록을 확인하고 원래 값을 복원했다. 애플리케이션 DB 풀과 별도 연결 모두 `TDK_POS_TEST`인 경우만 진행하도록 검사한다.
- TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드 통과
- 빌드 경고 2건은 기존 `src/lib/menu-image-storage.ts` 동적 파일 추적 경고다.
- 실제 브라우저 검증은 수행하지 않았다. 로컬에 Playwright/Puppeteer가 없고 연결된 브라우저 자동화 도구가 없다.

## 제한 및 복구

- 개발 DB 외 운영 DB에 접속하거나 쓰지 않았다. 테스트 종료 후 개발 DB 설정값을 복원했다.
- QR 주문 시간 판정, 인증 사용 설정을 주문 처리에 연결, HOS 정책, DB 스키마 변경, Git 스테이징·커밋·푸시, NAS 배포는 하지 않았다.
- 변경 전 스냅샷: `.codex-backups/20261129-qr-order-settings-before.zip`
- 구현 단계 복구 스냅샷: `.codex-backups/20261129-qr-order-settings-stage-03.zip`
- 검증 완료 소스 스냅샷: `.codex-backups/20261129-qr-order-settings-after.zip`
