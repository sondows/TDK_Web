# TDKPOS 결제창 선불결제·CashBox 박스 버튼 체크포인트

## 수정

- `src/app/pos/PaymentModal.tsx`에 두 버튼이 공유하는 `paymentUtilityButtonStyle`을 추가했다. 최소 높이 44px, 1px 연한 테두리, 흰색 배경, 6px 모서리, 14px 중간 굵기 글자와 약한 그림자를 적용했다. hover·active·키보드 focus 표현과 비활성 시 연한 회색 배경·글자·테두리를 지정했다. 비활성 버튼도 박스 윤곽을 유지한다.
- 헤더에 있던 선불결제를 중앙 결제 열 상단의 CashBox와 한 줄에 배치했다. 3등분 그리드의 첫 칸에 선불결제, 가운데 칸에 CashBox를 배치하고 오른쪽 칸은 여백으로 둔다. CashBox 중심축, 기존 상단 영역 높이와 총 결제금액 아래의 결제 버튼·오른쪽 키패드 배치를 유지한다.
- 헤더에서 중앙 버튼이 빠져도 고객 선택 버튼이 기존 오른쪽 위치를 유지하도록 `col-start-3`을 적용했다.
- `disabled={!canPrepay}`·`handlePrepaidClick`, `disabled={cashDrawerBusy}`·`handleCashBoxClick`은 그대로 연결했다. 클릭 핸들러·수납 합산·활성 조건·결제 로직·API는 수정하지 않았다. 기존 미커밋 작업을 보존했다.
- `tests/promotion-orders.integration.mjs`의 기존 화면 검사를 새 배치에 맞추고 버튼 박스·간격·CashBox 요청 중 비활성 검사를 추가했다. `tests/promotion-admin-browser.mjs`에는 기존 Chrome 세션의 화면을 파일로 저장하는 선택적 screenshot 도우미를 추가했다.

## Chrome 검증

- 실행 명령: `node --experimental-transform-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs tests/promotion-orders.integration.mjs --browser` — 종료 코드 0.
- 환경과 서버 DB가 `TDK_POS_TEST`임을 확인하는 기존 검증을 사용했다. 격리된 주문·테이블·결제 fixture로 테스트했으며 종료 후 임시 데이터 정리 PASS를 확인했다.
- 1440×1000, 1280×800, 1024×700에서 두 버튼이 같은 줄에 있고, 선불결제는 왼쪽·CashBox는 중앙이며 간격이 8px 이상인 것을 확인했다. 총 결제금액과 버튼 줄이 겹치지 않고, 고객 버튼 오른쪽 20px 여백과 키패드·하단 버튼 정렬도 통과했다.
- Chrome 실제 계산 스타일에서 1px solid 테두리, 6px 모서리와 불투명 배경을 확인했다. 비활성 선불결제와 활성 CashBox의 글자색이 구분된다. 1440 및 1024 캡처를 직접 열어 박스 모양과 배치를 확인했다.
- 선불결제: 수납 0원 비활성, 키패드 입력만으로 활성화되지 않음, 확정 수납 1,000원 및 1원 후 활성, 취소 후 비활성 복귀를 확인했다. 5,000원 부분 수납 후 클릭 시 기존 창 복귀와 수납 내역 보존도 통과했다.
- CashBox: 기존 `/cash-drawer/open` 요청을 1회 호출하고 응답 대기 동안 비활성, 응답 후 다시 활성화되는 것을 확인했다. 하드웨어 접속 대신 Chrome의 테스트 응답을 사용했다.
- 기존 고객 선택 열기·닫기, 주문·일행 묶음·해제·할인·현금·카드·이체·결제완료·영수증 및 매출 통합 회귀가 통과했다.

## 품질 및 제한

- `npx.cmd tsc --noEmit` PASS.
- 제품 및 테스트 변경 파일 ESLint PASS(경고 0건).
- `git diff --check` PASS.
- `npm.cmd run build` PASS. 기존 `menu-image-storage.ts`의 동적 파일 경로 추적 경고 2건이 남아 있다.
- 캡처: `.codex-backups/payment-utility-buttons-1440.png`, `.codex-backups/payment-utility-buttons-1024.png`.
- 실제 현금서랍 개방과 실물 카드단말 승인은 미검증이다. 첨부 스크린샷이 이번 대화에 실제 이미지로 제공되지는 않아 현재 소스와 실제 Chrome 화면을 기준으로 배치했다.
- 운영 DB 변경·스키마 변경, Git 커밋·푸시 및 NAS 배포는 수행하지 않았다.
