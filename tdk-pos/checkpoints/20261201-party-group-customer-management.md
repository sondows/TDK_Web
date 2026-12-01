# 일행 전용 고객 관리 2단계

2026-12-01

## 모델과 변경 범위

기존 `party_groups`의 `group_id`를 열린 `table_sessions.group_id`가 참조한다. 개별 고객은 `table_sessions.pickup_customer_id`에 저장된다. 일행 전용 고객은 새 nullable `party_groups.party_customer_id`로 저장하고, `customers.customer_id`에 외래 키를 연결했다. 인덱스와 `ON DELETE SET NULL`을 추가했다. 기존 일행의 초기값은 NULL이다.

- `db-migrations/20261201_party_group_customer.sql`, `src/db/schema.ts`, `scripts/apply-party-group-customer-test.mjs`에 마이그레이션·타입·개발 적용 검사를 추가했다.
- `src/app/api/table-sessions/party-groups/[groupId]/route.ts`의 기존 일행 API를 확장했다. GET은 활성 일행과 현재 고객을 조회한다. PATCH는 `sessionIds`, `expectedCustomerId`, `customerId`로 지정·변경·해제를 처리한다. POS 개인 세션·프로그램 권한·현재 구성·활성 고객을 확인한다. 오래된 고객 또는 구성 스냅샷은 409로 거절한다.
- PATCH와 일행 DELETE는 회차를 먼저 잠근 뒤 그룹을 잠그고 구성 변경을 다시 확인한다. 같은 트랜잭션의 `audit_logs`에 직원·이전/신규 고객 ID와 사유를 남긴다. 전체 해제는 열린 회차의 그룹 연결과 대표 고객을 제거하고 그룹을 RELEASED로 전환한다. 그룹 생성·주문 복사 API의 잠금을 맞춰 기존 그룹과 새 그룹이 경합할 때의 덮어쓰기를 방지했다. API 매니페스트도 갱신했다.
- `src/app/api/checkouts/route.ts`의 결제 조회·결제 후 상태 응답에 일행 고객과 관리에 필요한 구성 정보를 추가했다. `src/lib/checkout-display-customer.ts`의 기존 판정을 재사용해 지정 고객, 모든 회차의 동일 ID, 숨김 순으로 표시한다. 일반 회차는 기존 규칙을 사용한다. 해당 이름과 ID는 결제 요청, 매출 귀속, 선불쿠폰, 계산서 버전에 전달하지 않는다.
- `src/app/pos/PartyCustomerControl.tsx`를 `OrderSummaryPanel.tsx`와 `PaymentModal.tsx`에 연결하고 `CustomerSelectDialog.tsx`를 재사용했다. 지정·변경·해제는 테이블 고객 선택과 구분한다. 결제창은 별도 반복 조회 없이 기존 결제 상태 폴링과 저장 직후 갱신을 이용한다.
- 동일 그룹 ID에 테이블을 추가하거나 일부를 제외하면 대표 고객을 유지한다. 일행 결제 완료 후에는 대표 고객이 이전 그룹 기록에 남을 수 있다. 활성 회차가 없으면 조회·수정을 거절하고 새 회차·새 그룹으로 승계하지 않는다.

## 검증

- 공유 `TDK_POS_TEST`의 앱 계정에는 ALTER 권한이 없어 마이그레이션이 적용되지 않았다. 연결 테이블 대안도 CREATE 권한이 없어 적용되지 않아, 최종 코드에는 원래의 그룹 컬럼 설계를 유지했다.
- localhost의 격리된 MariaDB 10.11.18에 공유 개발 DB의 테이블 정의 111개를 만들고 최종 SQL을 적용했다. 공유 DB 행은 복사하지 않았다. 합성 기준 데이터와 테스트 회차를 사용했다. 개발 마이그레이션 검사 스크립트로 컬럼 및 외래 키를 확인했다.
- `tests/visit-coupon.integration.mjs --browser`에서 일행 지정·변경·해제, 동명이인과 고객 미지정, 양쪽 회차의 고객 ID 보존, 다른 POS 세션, 새로고침, 열린 결제창 갱신, 구성 추가·제외, 기존 주문 복사 API를 통한 같은 그룹 확장, 전체 일행 해제, 결제완료 후 새 회차와 새 그룹을 검증했다.
- 미로그인, HOS 세션, POS 권한이 꺼진 직원, 존재하지 않는 고객, 오래된 고객·구성 요청, 끝난 회차 및 해제된 그룹의 요청을 검증했다. 일행 해제와 고객 변경을 동시에 요청한 뒤 고객 연결이 남지 않고 감사 기록이 실제 처리 순서와 일치하는 것을 확인했다.
- 합산 43,000원은 고객 변경 전후 동일했다. 현금 3,000원 부분 결제와 카드 40,000원 완료에서 대표 고객이 결제에 자동 귀속되지 않았고 매출과 영수증 문서가 일치했다. 기존 쿠폰·카드·현금·이체·QR/HOS 승인·완료·매출 검증도 통과했다. 영수증 회귀 테스트는 같은 시각에 기록된 결제수단의 순서 대신 수단별 금액과 소멸액을 비교하도록 수정했다.
- 단위·관련 회귀 70건, API 접근 31건, TypeScript, `git diff --check`, 프로덕션 빌드 141페이지가 통과했다. 변경 파일 ESLint의 유일한 오류는 기존 `PaymentModal.tsx`의 `Date.now()` 관련 `react-hooks/purity`다. 빌드의 메뉴 이미지 경로 추적 경고 2건도 기존 진단이다.

## 반영 순서와 남은 확인

1. 권한 있는 관리자가 공유 `TDK_POS_TEST`에서 SQL을 먼저 적용한다. 개발 스크립트로 컬럼·외래 키를 확인한 뒤 기존 로컬 POS에서 통합 테스트를 다시 실행한다.
2. 운영 적용은 별도 승인 작업으로 진행한다. 승인된 운영 변경 시 백업 후 운영 스키마에 동일 SQL을 먼저 적용하고, 컬럼·외래 키를 확인한 다음 애플리케이션 버전을 배포한다.
3. 이번 작업에서 공유 DB의 행과 스키마, 운영 DB, NAS 및 Git 원격은 변경되지 않았다. 별도 POS는 독립 직원 세션으로 확인했다. 물리 단말·프린터 및 KDS 화면은 직접 조작하지 않았다.
