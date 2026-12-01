# 프로모션 모듈 3단계 진행 기록

## 주문과 행사 이력

- POS 및 HOS 직원 주문은 `POST /api/table-sessions/{sessionId}/orders`에서 회차와 행사 메뉴를 잠그고, 기존 주문·품목을 저장한 뒤 같은 트랜잭션에 행사 이력을 추가한다. POS 주문 복사도 복사한 새 회차에서 행사 계산을 시작한다.
- 테이블 QR 주문은 기존 고객 API에서 대기로 저장한다. `PATCH /api/pos/qr-table-orders`의 HOS·POS 승인과 대기 QR의 직원 확정은 공통 변환 함수에서 확정 주문과 행사 이력을 함께 저장한다. 행사 계산이나 저장에서 오류가 나면 주문 생성과 승인이 함께 롤백된다.
- 누적 범위는 회차 ID, 승인 당시 행사 ID·버전, 실제 판매 단가가 같은 확정 품목이다. 이전 버전, 가격 또는 다른 회차와 별개로 계산한다. 판매 단가가 소수 원인 품목은 정수 원화 엔진의 대상에서 제외한다. 0원 차액의 첫 주문도 버전과 수량 연결을 기록한다. 기존 주문은 당시 규칙 연결 자료가 없으므로 10번 테이블을 포함한 기존 기록은 읽기 전용으로 확인했다.
- 기존 `promotion_events`에 관련 주문·품목 ID, 버전, 적용 시각, 단가, 누적 수량, 할인 수량·누적 금액, 추가 할인과 조정 차액을 담는다. 승인 요청은 기존 QR 상태 잠금을 사용한다. POS 재시도는 회차 잠금과 같은 요청 ID·요청 내용 해시로 판정한다. POS·HOS 화면은 응답을 받기 전까지 같은 장바구니의 ID를 재사용한다. 구형 주문 API 호출의 요청 ID는 선택 항목이다. 기존 테이블과 키를 사용했다.
- 품목 취소와 주문 저장은 회차 잠금을 먼저 잡는다. 저장 당시 규칙으로 유효 수량과 취소 조정 예상액을 읽을 수 있으며, 같은 조건의 다음 주문은 직전 누적 금액의 조정분과 신규 주문의 할인분을 구분한다. 결제·환불 반영 및 취소 시점의 별도 원장 확정은 4단계 작업이다.

## 표시와 접근 범위

- POS 주문 요약에 정상 주문금액, 예상 행사 할인, 행사 적용 예상액을 기존 받을금액과 별도로 표시한다. 안내 문구는 ‘할인 미반영 — 결제 연동 전’이다.
- HOS의 승인 대기 주문에서 ‘예상 행사 할인 확인’을 누르면 동일 회차의 확정 수량을 반영해 이번 승인에 따른 예상 추가 할인을 본다.
- QR 장바구니 미리보기는 `TDK_POS_TEST`를 사용하는 개발 모드의 확인된 로컬 접속과 유효한 테이블 QR 세션을 요구한다. 미리보기는 주문·승인·할인 이력을 생성하지 않는다.

## 개발 DB 검증

10번 테이블의 기존 주문에서 흑돼지김치찌개 10,000원, 도시락김 1,000원 1개·2개·3개가 확인됐다. 원본을 엔진으로 읽기 전용 검산해 정상금액 16,000원, 행사 할인 2,000원, 예상액 14,000원을 확인했다. 같은 수량과 가격을 격리된 테스트 회차에서 재현했다.

| 항목 | 결과 |
|---|---|
| 누적 및 이력 | POS 1개, HOS가 승인한 QR 2개, POS 3개에서 누적 수량 1·3·6개, 적용 할인 차액 0·1,000·1,000원. 정상 및 받을금액 16,000원, 예상 할인 2,000원, 예상액 14,000원. |
| 중복·동시성 | POS 동일 키 재요청, 같은 키로 내용 변경, POS 동시 저장, POS와 서로 다른 QR 승인 경쟁, QR 중복 승인, 취소와 새 주문, 행사 중지와 주문 경쟁 통과. |
| 버전·가격·기간 | 2+1→3+1, OFF→ON, 가격 1,000→1,200원, 기간 만료, 이전 규칙과 금액의 스냅샷 보존 통과. |
| 취소·롤백 | 유효 수량 3→2에서 할인 1,000→0원, 조정 −1,000원. 계산 오류 시 대기 QR과 확정 주문·이력의 상태를 검증하고 오류 해소 뒤 재승인했다. |
| QR·KDS·기존 할인 | 실제 고객 QR 제출과 재시도, 대기·거절 제외, KDS 작업의 정상 품목과 수량, SERVICE 제외, 기존 수동 정액 할인 및 새 회차의 독립 누적 통과. |
| 결제 경계 | 대표 회차에서 기존 주문 금액 합계 16,000원, 주문 할인 필드 0원, 체크아웃 품목 0건을 확인했다. |

Chrome에서 QR 장바구니의 예상 추가 할인 1,000원, HOS 승인 대기 카드의 예상 추가 할인 1,000원, POS의 예상 할인 2,000원·예상액 14,000원·받을금액 16,000원을 확인했다. 2단계 ADM 행사 등록·수정·중지·재개·미리보기도 재검증했다. KDS 검사는 테스트 주문 세 건만 작업으로 생성해 품목과 수량을 확인한 뒤 롤백했다. 실결제 단말과 운영 주방 단말의 물리 동작은 후속 검증 범위다.

TypeScript, `git diff --check`, 프로모션·주문·KDS·결제 및 매출 단위·회귀 테스트 246건과 `npm run build`가 통과했다. 변경 파일 ESLint는 기준선과 동일한 기존 진단 12건을 보고했고 신규 진단은 0건이다. 프로덕션 빌드의 기존 메뉴 이미지 동적 경로 경고는 2건이다. 검사 중 생성한 개발 DB 행은 정리했다.

개발 서버와 Chrome이 준비된 환경에서 다음 명령으로 재현한다.

```powershell
node --experimental-transform-types --conditions=react-server --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs ./tests/promotion-orders.integration.mjs --browser
```

## 변경 위치

- 주문·취소 API `src/app/api/table-sessions/[sessionId]/orders/route.ts`, `copy-orders/route.ts`, `src/app/api/pos/qr-table-orders/route.ts`, `src/app/api/pos/qr-wait-orders/[waitOrderId]/confirm/route.ts`, `src/app/api/qr/table-orders/route.ts`, `src/app/api/order-items/`
- 공통 로직 `src/lib/promotion-store.ts`, `src/lib/qr-wait-pos-order.ts`, `src/lib/order-submission.ts`, `src/lib/kds-server.ts`, `src/lib/api-route-manifest.json`
- UI `src/app/pos/OrderSummaryPanel.tsx`, POS 주문 화면 두 곳, `src/app/hos/HosHome.tsx`, `src/app/hos/HosQrPendingOrders.tsx`, `src/app/qr/QrMenuClient.tsx`, `src/app/qrorder/order/page.tsx`
- 검증 `tests/promotion-orders.integration.mjs`, `tests/promotion-admin-browser.mjs`

## 4단계에서 이어갈 작업

PAY·COMPLETE·분할 결제·부분 취소·전체 취소·환불에서 행사 차액을 배분하고 `checkouts`, `checkout_items`, 매출 및 영수증을 한 기준으로 연결한다. 수동 할인과의 적용 순서, 이미 결제된 품목의 금액 고정, 취소 이벤트 재시도와 복구를 검증한다. 3단계 행사 기록은 이 계산에 필요한 당시 규칙과 판매 단가의 근거다.
