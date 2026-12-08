# QR 주문 승인 전 수정 5-C — 실제 승인 API 연동

## 상태

**IN_PROGRESS — 제품 코드 연결과 정적 검증은 완료했으나, 실제 승인 API의 TEST DB 통합 검증은 미완료다.**

## 구현 내용

- POS와 HOS의 승인 요청이 공통 `/api/pos/qr-table-orders` PATCH에 임시 편집 내용을 전달하도록 연결했다.
- 편집값이 원본과 같으면 기존 승인 요청 형식을 유지한다. 수정이 있으면 기준 스냅샷, 방문 인원, 품목별 수량을 `edit`로 보낸다.
- 서버는 승인 트랜잭션에서 대기 주문과 품목·옵션을 잠그고, 회차/인원/주문 합계/품목 ID·수량 기준 스냅샷이 아직 같은지 검사한다.
- 품목 단가는 클라이언트 값 대신 기존 메뉴·옵션 데이터로 다시 산출한다. 수량 0인 품목은 승인 주문에서 제외하며 전체 수량이 0이면 승인을 거절한다.
- 고객의 원본 `qr_orders`와 `qr_order_items`는 보존하고, 최종 승인 POS 주문을 수정된 주문 내역의 기준으로 사용한다.
- 직원이 방문 인원을 수정한 승인만 `STAFF` 출처로 저장한다. 방문 인원 편집이 없는 요청은 기존 QR 인원 반영 정책을 따른다.
- 고객 주문내역 API는 승인 후 최종 POS 주문 상세를 반환해 승인된 수량과 금액을 표시한다.
- POS/HOS draft는 승인·거절 성공 시 초기화하며, 서버의 오래된 기준 충돌 응답도 편집 상태를 정리한다.

## 수정 파일

- `src/app/api/pos/qr-table-orders/route.ts`
- `src/app/api/qr/staff-order-history/route.ts`
- `src/components/QrOrdersWorkspace.tsx`
- `src/app/hos/HosQrPendingOrders.tsx`
- `src/lib/qr-order-approval-edit.ts`
- `src/lib/qr-order-approval-edit.test.mjs`
- `tests/qr-auth-off-http.integration.mjs` — 편집 승인 통합 시나리오 추가
- `PLANS.md`

## 검증 결과

- 관련 단위 테스트 15건 통과: 방문 인원/저장, 주문 목록 모델, HOS 인원, 승인 편집 검증 범위.
- `npx tsc --noEmit` 통과.
- 변경 파일 ESLint 통과.
- `git diff --check` 통과.
- 프로덕션 빌드 통과. `menu-image-storage.ts`의 기존 동적 파일 시스템 추적 경고 2건만 확인했다.
- DB 스키마 변경 없음.
- TEST DB HTTP 통합은 완료되지 않았다. 전체 기존 통합 스크립트는 전역 TV 인증번호의 발급 상태가 이미 존재해, 인증번호를 건드리지 않도록 하는 보호 assertion에서 중단됐다. 설정 복원 및 격리 fixture 정리는 통과했다. 별도 편집 승인 경로를 추가했으나 개발 서버가 `string_decoder`/Node 내장 모듈 번들 문제로 `/api/db-test`에서 500을 반환하여 승인 시나리오 실행에 도달하지 못했다.
- 해당 테스트에서 운영 DB를 사용하거나 기존 TV 인증번호를 변경하지 않았다. 테스트 서버는 중지했고 임시 번들 별칭 및 별도 빌드 디렉터리를 제거했다. 기존 개발 서버 PID 12600은 유지했다.
- Chrome 실제 화면 및 편집 승인 사용성은 미검증이다.

## 남은 작업

1. 기존 전역 TV 인증번호를 변경하지 않는 테스트 런타임에서 `--edited-approval-only` 시나리오를 실행한다.
2. 실제 API에서 승인된 수량·가격·STAFF 방문 인원 및 원본 QR 주문 보존을 확인한다.
3. POS/HOS에서 사용자 직접 UI 확인을 진행한다.
4. 전체 TypeScript·ESLint·빌드/회귀 결과와 남은 동시성 시나리오를 완료한 뒤에만 5-C를 PASS로 바꾼다.

5-D 및 5-E는 시작하지 않았다.
