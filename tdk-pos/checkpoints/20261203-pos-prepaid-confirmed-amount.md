# TDKPOS 선불결제 버튼 확정 수납 기준 수정

## 변경 내용

- `src/app/pos/PaymentModal.tsx`의 `선불결제` 활성화 조건을 현재 결제 응답의 `payments[].receivedAmount` 합계로 변경했다.
- 합산 대상은 양수의 안전 정수이고, 확정 수납 합계가 1원 이상일 때 활성화한다. 기존 결제 조회 API의 승인 결제내역을 재사용하므로 실패·취소된 내역은 포함되지 않는다.
- 키패드 입력액, 주문 총액, 받을금액, 잔액은 활성화 판단에 사용하지 않는다. 왼쪽 `〈 결제` 버튼의 `requestClose`와 기존 상태 보호는 변경하지 않았다.
- 기존 선불결제 클릭 핸들러도 유지했다. 현재 소스에서 유효 수납 후 선불결제 버튼의 기존 동작은 결제창 복귀이며, 실제 새 결제 처리나 정산 기능을 추가하지 않았다.

## 검증

- 개발 DB `TDK_POS_TEST`와 Chrome 통합 테스트: PASS. 수납 전 입력만 한 1원은 비활성, 현금 1원 승인 후 입력란이 비어도 활성, 승인내역 취소 후 서버 새로고침으로 비활성 복귀를 확인했다.
- 기존 Chrome 주문/부분 결제/현금·카드·이체/완료/영수증 통합 흐름도 PASS했다. 테스트 종료 시 임시 데이터 정리 PASS.
- TypeScript 검사: PASS (프로덕션 빌드 단계에서 실행).
- 변경 파일 ESLint: PASS.
- `node --check tests/promotion-orders.integration.mjs`: PASS.
- `git diff --check`: PASS.
- 프로덕션 빌드: PASS. 기존 `src/lib/menu-image-storage.ts`의 동적 파일 경로 추적 경고 2건은 계속 출력됐다.

## 범위 및 제한

- 변경 파일: `src/app/pos/PaymentModal.tsx`, `tests/promotion-orders.integration.mjs`, `PLANS.md`, 본 체크포인트.
- 결제 API, 정산 계산, DB 구조/운영 데이터는 변경하지 않았다. 커밋·푸시·배포도 하지 않았다.
- 실제 POS 카드 단말 승인과 운영 환경은 검증하지 않았다.

추가 확인: 같은 Chrome 통합 흐름에서 확정 수납 1,000원도 승인 후 활성화되고, 취소 후 비활성화로 복귀하는 것을 확인했다. 이후 1원 경계값도 별도로 승인·취소해 확인했다.
