# TDKPOS 뒤로 가기와 선불결제 버튼 동작 체크포인트

## 금액 데이터 흐름

- CashBox 총액은 `state.total`이며 주문의 받을 금액이다. 현재 입력액과는 별개다.
- 키패드 입력액은 `entered = Number(input || 0)`이다. 기존 `pay()`는 `entered || displayRemaining`을 사용하므로 입력액 0에서도 일반 결제를 진행할 수 있지만, 선불 버튼은 요청에 따라 이 기본 대입을 사용하지 않는다.
- `displayRemaining`은 서버 확정 `state.remaining`에서 `stagedCustomerPayment.amount`를 뺀 미결제 잔액이다. 고객결제 예정액이 있으면 예약분을 반영한다.
- `state.prepaidCredit`와 `Payment.prepaidCreditAmount`는 이미 초과결제로 적립된 선불 크레딧 집계이며, 미결제 주문에 사용할 수 있는 금액 상태가 아니다.
- 실제 고객결제(`PAY_CUSTOMER`)는 `OtherPaymentDialog`가 생성한 `stagedCustomerPayment`에서 발생하고 기존 effect가 서버로 제출한다. 현재 소스에는 선불 잔액을 주문 결제에 직접 적용하는 별도 상단 버튼 동작/API가 없다.

## 변경 및 동작

- `src/app/pos/PaymentModal.tsx`에서 선불 버튼의 조건을 `entered`가 안전한 양의 정수이고 `displayRemaining` 이하인 경우로 제한했다. 처리 중 또는 완료 상태에서도 비활성화한다.
- 비활성화는 `disabled` 속성으로 표시하고, `handlePrepaidClick`에서도 조건과 진행 중 요청을 다시 확인한다.
- 조건을 만족하면 기존 선불 버튼에 연결되어 있던 `requestClose` 동작을 유지한다. 왼쪽 뒤로 가기는 `requestClose`와 기존 처리 상태를 그대로 유지하며 선불 금액 조건을 참조하지 않는다.
- CashBox 금액, 결제 수단, 정산, API, DB는 변경하지 않았다.

## 검증

- Chrome `promotion-orders.integration.mjs --browser`: 통과.
- 총액 22,000원, 입력액 0원에서 선불 버튼 비활성화 및 강제 DOM 클릭 이벤트에도 결제창 유지 확인.
- 입력액 1원에서 활성화, `C` 초기화 후 재비활성화, 다시 유효액 입력 후 기존 동작 확인.
- 입력액이 없는 상태에서도 왼쪽 뒤로 가기는 창을 닫고 결제 데이터를 만들지 않는 것을 확인.
- 부분 결제 5,000원 후 유효 입력액에서 선불 버튼으로 나가도 승인된 부분 결제가 보존됨을 확인.
- 쿠폰 상세 상태에서 입력액이 0이면 버튼이 비활성화되고, 기존 뒤로 가기는 계속 작동함을 확인.
- TypeScript, ESLint, 테스트 파일 `node --check`, `git diff --check`: 통과
- 프로덕션 빌드 `npm run build`: 통과. 기존 `menu-image-storage.ts`의 동적 파일시스템 경로 추적 경고 2건이 출력됐다.
- 운영 DB 변경, Git 커밋·푸시, NAS 배포는 하지 않았다.
