# TDKON 주문 생성→KDS 최종 완료 종합 E2E 검증

작성일: 2026-12-05. 검증·오류 분석 전용. 운영 소스 변경, 운영 DB 접속, Git 커밋·푸시 및 NAS 배포 없음.

## 1. 환경과 판정 범위

로컬 개발 서버 `http://localhost:3000`, Chrome headless와 독립 인증 세션, MariaDB `TDK_POS_TEST`를 사용했다. 각 DB runner가 환경변수·`SELECT DATABASE()`·서버 `/api/db-test`를 확인한 뒤 격리 fixture를 생성했다. 기존 서버는 중단하거나 재시작하지 않았다.

시작 시 tdk-pos 작업 범위의 Git 상태는 깨끗했다. 변경은 검증 스크립트·기존 테스트 runner의 새 실행 옵션/fixture 정리·PLANS·본 문서에 한정한다. 저장소의 다른 프로젝트 변경은 보존했다. `git diff -- src`에 제품 소스 변경이 없음을 최종 확인했다. 화면에서 테스트 직원 신뢰 토큰과 세션은 기존 테스트 방식으로 DB fixture를 구성하며, 로그인/PIN UI 전체 흐름을 검증한 것은 아니다. 인증 검증 코드를 우회하거나 수정하지 않았다.

기준선: 주문 572, 주문 항목 1,237, 옵션 332, 취소 이력 192, 영속 task 411, 회차 449, 테이블 13, 메뉴 41, COMPONENT 설정 5, 결제 427, checkout 274. 기존 활성 상태 task는 CLOSED의 WAITING 83/COOKING 17과 CANCELLED의 WAITING 2였으며 열린 회차 활성 task는 0이다.

`tdkon-e2e-audit.mjs`가 기존 주문·항목·옵션·취소·task·회차·테이블·메뉴·구성·옵션 그룹/선택지·행사 이벤트·결제·checkout의 전체 행 수/정렬된 데이터 SHA-256 및 설정 key/value를 보관·비교한다. 개인정보 원문은 보고서에 출력하지 않는다. AUTO_INCREMENT 및 영수증 번호의 단조 증가 값은 되돌리지 않는다. 모든 DB 테이블을 백업한 것은 아니며 이 비교 범위 외 서버 캐시/접속시각까지 완전 동일함을 주장하지 않는다.

## 2. 실제 구현 아키텍처

1. POS 및 HOS 주문 화면은 공통 `POST /api/table-sessions/{sessionId}/orders`를 사용한다. HOS 요청도 저장 `order_type`은 POS 계열이며 출처를 새로운 enum으로 만들지 않는다. 세션 잠금, 메뉴·옵션·구성품 스냅샷과 금액을 검증해 주문/항목/옵션을 저장한다. 요청 ID marker는 같은 요청 재전송의 중복 주문을 방지한다.
2. QR 고객 주문은 `qr_orders`의 PENDING으로 시작한다. POS/HOS의 `PATCH /api/pos/qr-table-orders` ACCEPT가 실제 `orders`로 복사하고 accepted_order_id와 이용 회차를 연결한다. 대표 QR 세션·승인·추가 주문·이전 회차 분리는 현재 구현돼 있으며 미구현으로 분류하지 않았다.
3. `/api/kitchen` 및 `/api/pos/kitchen` 조회의 `syncKdsOrders`가 실제 주문 항목에서 영속 task를 생성·동기화한다. 화면의 대표 POT/ADDON 행과 영속 task는 서로 다른 단위다. 하나의 task에 COMPONENT가 들어가거나 여러 task가 한 표시 행에 나타나는 것이 정상일 수 있다.
4. 주방 상태는 WAITING→COOKING→DONE과 기존 취소/되돌리기·완료 요청 snapshot으로 관리한다. 완료 대기와 완료 후 경과시간은 별도 기능이다. 옵션 signature, 주문 묶음 key, cookingWindowKey, 이용 세션을 함께 고려한다.
5. 주방 DONE에서 끓이기 시간과 post_cook_timer_started_at_ms가 저장된다. 끓이기 진행/최종 완료 표시는 저장 시각에 따른 파생 상태이며, 별도의 BOILING/FINAL_DONE DB enum을 추가하지 않는다. QR 진행 표시의 `getQrCookingProgress`는 지정 분+30초 전환 구간을 사용한다. KDS 매장 탭의 조리완료·경과시간 표시와 QR 5단계 진행 표시를 동일 UI로 해석하지 않는다.
6. 업무 이용 회차 종료는 결제 `POST /api/checkouts` COMPLETE 또는 현재 지원하는 세션 종료 경로다. 현금 결제 후 COMPLETE는 주문 COMPLETED 및 회차 CLOSED를 확정한다. KDS DONE만으로 자동 결제/회차 종료되지 않는다.

참조: `src/app/api/table-sessions/[sessionId]/orders/route.ts`, `src/app/api/order-items/cancellations/batch/route.ts`, `src/app/api/checkouts/route.ts`, `src/app/api/qr/table-orders/route.ts`, `src/app/api/pos/qr-table-orders/route.ts`, `src/lib/kds-server.ts`, `kds-party-grouping.ts`, `kds-model.ts`, `qr-cooking-progress.ts`.

## 3. 메뉴와 변경 정책

기존 메뉴 ID를 조회하여 실제 분류를 확인했다: 1~5 POT/끓이기/완료시간 표시, 6 고등어구이·7 계란말이는 SOLO, 19~26 추가 메뉴는 ADDON/simple-cook이고 완료시간 표시 OFF다. 주 E2E는 기존 메뉴를 변경하지 않고 해당 정책의 고유 코드/태그 메뉴를 만들어 사용했다. QR E2E는 기존 등록 메뉴 ID 6의 정상 주문 경로를 사용했다.

일반 수량 증가·새 메뉴 추가는 추가 주문, 수량 감소/메뉴 제거는 취소 API, COMPONENT 실제 제공량 조정은 해당 취소 batch의 별도 입력을 사용하는 구조다. `PATCH /api/order-items/{id}`를 일반 수량 편집 API라고 가정하지 않았다(실제는 취소). 기존 품목의 모든 옵션/메뉴를 임의 UPDATE하는 새 정책은 만들지 않았다. 실제 지원하는 매운맛 변경과 COMPONENT 제공량 편집의 UI 전수 조합은 미실행으로 남긴다.

## 4. 위험도 기반 조합 전략

| 축 | 이번에 실행한 대표 조합 | 남은 범위 |
|---|---|---|
| 출처 | 실제 POS 화면, 실제 HOS 화면, QR 고객 화면·HOS 승인 API | 모든 출처×모든 메뉴의 곱은 미실행 |
| 메뉴 | POT 단독/다른 POT, SOLO, ADDON, COMPONENT 포함 ADDON, 혼합 | 실제 재고·공기밥 구성품 재고 변화 |
| 수량/옵션 | 1·2·3, 계란말이 2, 옵션 순서 변경/중복 거절/옵션 금액 | 모든 옵션 그룹과 극단 수량 |
| 회차/묶음 | 같은 이용 세션의 1/2/3차 주문, ON/OFF, 종료 후 새 이용 세션 | 모든 시점의 추가 주문 조합 |
| 상태 | 시작/빠른 취소/완료 요청/3초 취소/확정/DONE/끓이기/회차 종료 | 모든 legacy 복합 이력 |
| 경합 | KDS↔KDS, POS/HOS 주문 동시, POS 취소↔KDS 시작/완료, 추가↔완료, 시간변경↔완료 | 양방향의 모든 가능한 DB 스케줄 |
| 장애/복구 | 클라이언트 503 모의, 409, 500 logger 모의, POS 전송 전 실패/저장 후 응답 유실, 지연·새로고침 | 실제 TCP 절단/DB 중단/인증 도중 만료 |
| 화면 | PC Chrome, 좁은 화면, 탭 전환·재탐색·두 프로필, party 색상/행 | 실기기 터치·설치 화면 |

대표 POT+ADDON+동시 요청/추가 주문 및 COMPONENT+POT+조리 시작 같은 고위험 3축 이상 조합을 포함했다. 모든 조합을 곱해서 전수 실행했다고 주장하지 않는다. 아래 시나리오 ID는 검사 묶음 단위이며 내부 assertion 수나 API 호출 수와 다르다. PASS 행도 API/DB 검사인지 Chrome 검사인지 목적과 증거로 구분한다.

## 5. 시나리오 추적표 및 집계

총 53개 추적 시나리오: **PASS 41 / FAIL 0 / BLOCKED 2 / NOT RUN 9 / NOT IMPLEMENTED 0 / NOT APPLICABLE 1**.

| ID | 목적/실행 범위 | 결과 | 주문·task·HTTP 등 증거 |
|---|---|---|---|
| ORD-001 | POS 실제 화면 주문 → 주문 저장 → KDS 영속 task | PASS | {"orderId":5421,"sessionId":4196,"taskIds":[3530,3531,3532],"total":4000,"eggQty":2} |
| COOK-001 | 실제 주문의 KDS 대표 시작·3초 취소·완료·끓이기 시작 | PASS | {"taskId":3530,"minutes":3,"startedAt":1796478831971} |
| ORD-002 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5422,"sessionId":4197,"taskIds":[3533],"total":1000,"items":[{"id":7273,"qty":1,"type":"NORMAL"}]} |
| ORD-003 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5423,"sessionId":4198,"taskIds":[3534],"total":2000,"items":[{"id":7274,"qty":2,"type":"NORMAL"}]} |
| ORD-004 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5424,"sessionId":4199,"taskIds":[3535,3536],"total":2000,"items":[{"id":7275,"qty":1,"type":"NORMAL"},{"id":7276,"qty":1,"type":"NORMAL"}]} |
| ORD-005 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5425,"sessionId":4200,"taskIds":[3537],"total":3000,"items":[{"id":7277,"qty":3,"type":"NORMAL"}]} |
| ORD-006 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5426,"sessionId":4201,"taskIds":[3538],"total":2000,"items":[{"id":7278,"qty":2,"type":"NORMAL"}]} |
| ORD-007 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5427,"sessionId":4202,"taskIds":[3539,3540],"total":2000,"items":[{"id":7279,"qty":1,"type":"NORMAL"},{"id":7280,"qty":1,"type":"NORMAL"}]} |
| ORD-008 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5428,"sessionId":4203,"taskIds":[3541,3542,3543,3544],"total":4000,"items":[{"id":7281,"qty":1,"type":"NORMAL"},{"id":7282,"qty":1,"type":"NORMAL"},{"id":7283,"qty":1,"type":"NORMAL"},{"id":7284,"qty":1,"type":"NORMAL"}]} |
| ORD-009 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5429,"sessionId":4204,"taskIds":[3545],"total":2000,"items":[{"id":7285,"qty":2,"type":"NORMAL"},{"id":7286,"qty":2,"type":"COMPONENT"}]} |
| ORD-010 | 실제 주문 API 수량·메뉴 조합·task 항목 정합성 | PASS | {"orderId":5430,"sessionId":4205,"taskIds":[3546],"total":1000,"items":[{"id":7287,"qty":1,"type":"NORMAL"}]} |
| ORD-011 | POT와 COMPONENT 포함 ADDON의 독립 task | PASS | {"orderId":5431,"potTask":3547,"componentAddonTask":3548,"addonStatus":"WAITING"} |
| OPT-001 | 동일 옵션·순서 변경·중복 옵션 거절과 금액 | PASS | {"orderIds":[5432,5433],"signature":"ZZE2Ecc518216옵션0\|ZZE2Ecc518216옵션1","duplicateOptionStatus":400} |
| HOS-001 | HOS 실제 화면 주문→KDS 독립 메뉴 완료 | PASS | {"orderId":5434,"sessionId":4208,"taskIds":[3551,3552],"finalStatus":"DONE"} |
| ERR-001 | 응답 유실 후 같은 requestId 재전송·중복 주문 방지 | PASS | {"orderId":5435,"retryOrderId":5435,"differentPayloadStatus":409} |
| ERR-002 | 실제 POS 화면의 전송 전 실패·서버 저장 후 응답 유실·재주문 | PASS | {"sessionId":4210,"orderId":5436,"attempts":[{"mode":"before","requestId":"fbb7147053bef231d0836d5f7236da38"},{"mode":"after","requestId":"fbb7147053bef231d0836d5f7236da38"},{"mode":"normal","requestId":"fbb7147053bef231d0836d5f7236da38"}],"duplicate":true} |
| MOD-001 | 실제 부분 수량 취소·금액·task 최신 수량 | PASS | {"orderId":5437,"itemId":7297,"remaining":2,"bill":3000} |
| MOD-002 | HOS 전체 취소·재주문·취소 task 표시 | PASS | {"cancelledOrder":5438,"newOrder":5439} |
| GRP-002 | 실제 추가 주문·묶음 설정과 영속 task ID 보존 | PASS | {"enabled":false,"orderIds":[5440,5441,5442],"sessionId":4213,"taskIds":[3560,3561,3562,3563]} |
| GRP-001 | 실제 추가 주문·묶음 설정과 영속 task ID 보존 | PASS | {"enabled":true,"orderIds":[5443,5444,5445],"sessionId":4214,"taskIds":[3565,3566,3567,3568]} |
| CON-001 | 실제 POS/HOS 두 직원 동시 추가 주문 | PASS | {"orders":[5447,5446],"sessionId":4215} |
| ADD-001 | 조리중 추가 주문의 기존 task 불변 | PASS | {"orders":[5448,5449],"taskId":3572} |
| BOIL-001 | 실시간 끓이기 종료·새로고침·매장 표시 | PASS | {"taskId":3530,"elapsedSeconds":212,"minutes":3} |
| CLOSE-001 | 결제 완료·세션 종료·동일 테이블 새 이용 회차 격리 | PASS | {"closedSession":4196,"newSession":4217,"oldOrder":5421,"newOrder":5450} |
| REG-POT | KDS POT/ADDON·시간 저장·두 장치·빠른 클릭/장애 Chrome 및 DB | PASS | {"command":["kds-addon-completion.integration.mjs","--pot-controls","--browser"],"durationMs":115649,"artifact":"tdkon-e2e-REG-POT.log"} |
| REG-TABLE | 테이블 시작·완료·취소·경합·POS/HOS/QR 조회 | PASS | {"command":["kds-addon-completion.integration.mjs","--table-controls","--browser"],"durationMs":123510,"artifact":"tdkon-e2e-REG-TABLE.log"} |
| REG-BUNDLE | 묶음 ON/OFF/이상값·설정 전환·기존 task 불변 Chrome | PASS | {"command":["kds-addon-completion.integration.mjs","--bundle-parsing"],"durationMs":9994,"artifact":"tdkon-e2e-REG-BUNDLE.log"} |
| REG-COMPLETE | 3초 완료 대기·취소 및 경과시간 OFF/ON·주방/매장/재탐색 | PASS | {"command":["kds-addon-completion.integration.mjs","--completion-policy"],"durationMs":35052,"artifact":"tdkon-e2e-REG-COMPLETE.log"} |
| REG-TOFU | 같은 주문·다른 주문·첨가/대표·좁은 화면·긴 메뉴명 Chrome | PASS | {"command":["kds-addon-completion.integration.mjs","--real-tofu","--browser"],"durationMs":96128,"artifact":"tdkon-e2e-REG-TOFU.log"} |
| REG-CON | 두 KDS 실제 동시 시작/완료·교차·두 Chrome 수렴·요청 시간 | PASS | {"command":["kds-addon-completion.integration.mjs","--immediate-diagnostics"],"durationMs":19761,"artifact":"tdkon-e2e-REG-CON.log"} |
| REG-TABS | 1/5/9 테이블 중복 제거·닫힌 회차 제외·집계/실제 카드 일치 | PASS | {"command":["kds-addon-completion.integration.mjs","--tab-counts"],"durationMs":30178,"artifact":"tdkon-e2e-REG-TABS.log"} |
| REG-UI | party 순서 교대·행 테두리/간격/클릭 영역·상태·새로고침 Chrome(메모리 API) | PASS | {"command":["kds-box-palettes.mjs"],"durationMs":9198,"artifact":"tdkon-e2e-REG-UI.log"} |
| QR-E2E | QR 고객 화면→HOS 승인 API→주문→KDS DONE·QR 회차 분리 | PASS | {"command":["qr-auth-off-http.integration.mjs","--kds-e2e","--browser"],"durationMs":13746,"artifact":"tdkon-e2e-QR-E2E.log"} |
| CON-POS-START | CON-POS-START | PASS | {"taskId":3522,"orderId":5413,"sessionId":4192,"http":[200,200],"final":{"status":"COOKING","cancelled":true,"completionRequestedAtMs":null}} |
| CON-POS-COMPLETE | CON-POS-COMPLETE | PASS | {"taskId":3524,"orderId":5415,"sessionId":4193,"http":[409,200],"final":{"status":"COOKING","cancelled":true,"completionRequestedAtMs":null}} |
| CON-ADD-COMPLETE | CON-ADD-COMPLETE | PASS | {"taskId":3526,"orderId":5417,"sessionId":4194,"http":[200,200],"final":{"status":"COOKING","cancelled":false,"completionRequestedAtMs":1796478798851}} |
| CON-TIME-COMPLETE | CON-TIME-COMPLETE | PASS | {"taskId":3529,"orderId":5420,"sessionId":4195,"http":[200,200],"final":{"status":"COOKING","cancelled":false,"completionRequestedAtMs":1796478799853}} |
| COMP-001 | COMPONENT ADDON 독립 메뉴 Chrome 클릭→DONE·POT COOKING 보존 | PASS | {"orderId":5452,"potTask":3577,"componentAddonTask":3578,"addonStatus":"DONE"} |
| ADM-001 | ADM 실제 메뉴 생성/수정 화면·simple-cook·legacy group 보존 | PASS | {"command":"node tests/kds-admin-menu-group.integration.mjs"} |
| DB-001 | fixture 정리 후 15개 데이터 영역 hash·설정 정확한 보존 | PASS | 상세 본문 및 제한 참조 |
| QA-001 | KDS 218/0/0/6·주문/QR 단위·타입·린트·공백·빌드 | PASS | 상세 본문 및 제한 참조 |
| NR-001 | 실제 간헐 HTTP 500 첫 실패→2~3초 뒤 재클릭 원본 예외 비교(미재현) | NOT RUN | 상세 본문 및 제한 참조 |
| NR-002 | 실제 DB deadlock/연결 풀 고갈/서버 중단 장애 주입 | NOT RUN | 상세 본문 및 제한 참조 |
| NR-003 | 실제 TCP 연결의 요청 본문 전송 도중 절단·부분 수신 | NOT RUN | 상세 본문 및 제한 참조 |
| NR-004 | 8개 상태 시점×5개 추가 주문 유형의 모든 조합(실행 대표 조합 외) | NOT RUN | 상세 본문 및 제한 참조 |
| NR-005 | 실제 주문 API에서 정확한 ms 단위 묶음 시간 창 양쪽 경계(순수 경계는 검사) | NOT RUN | 상세 본문 및 제한 참조 |
| NR-006 | 실제 poll 순서 지연으로 완료 이력과 신규 주문이 교차하는 전체 경우 | NOT RUN | 상세 본문 및 제한 참조 |
| NR-007 | 과거 legacy 복합 task/혼합 상태 JSON의 실제 DB 전수 조합 | NOT RUN | 상세 본문 및 제한 참조 |
| NR-008 | 진행 중 인증 만료와 재로그인·재접속의 전체 흐름 | NOT RUN | 상세 본문 및 제한 참조 |
| NR-009 | 매운맛 옵션 변경·무료 COMPONENT 제공량 변경 UI의 상태별 전수 조합 | NOT RUN | 상세 본문 및 제한 참조 |
| DEV-001 | 실기기 터치/연속 터치/오터치 | BLOCKED | 상세 본문 및 제한 참조 |
| DEV-002 | 실제 KDS 설치 화면과 현장 기기 검증 | BLOCKED | 상세 본문 및 제한 참조 |
| NA-001 | 별도 BOILING/FINAL_DONE DB enum 전환(현재 파생 상태 정책) | NOT APPLICABLE | 상세 본문 및 제한 참조 |

## 6. 주요 증거와 실행 방법

- 주 E2E: `node tests/kds-addon-completion.integration.mjs --full-e2e`. POS 화면에서 찌개 1+첨가 1+계란말이 2를 전송해 4,000원 저장. KDS 계란말이 명칭 뒤 `2` 표시, POT 완료에 일반 메뉴가 종속되지 않음, 저장한 3분 끓이기와 30초 구간의 실제 벽시각 경과, 완료 시각 보존, 남은 메뉴 완료, 현금 PAY/COMPLETE API, 동일 테이블의 새 이용 회차까지 확인한다. 결제 버튼 자체의 화면 클릭이 아니라 실제 API/DB 마감임을 구분한다.
- HOS: 화면의 테스트 테이블 선택→주문추가→계란말이/고등어구이→주문전송→실제 공통 API 저장→두 KDS task 시작·완료. PC Chrome이며 실제 터치기기가 아니다.
- QR: `node tests/qr-auth-off-http.integration.mjs --kds-e2e --browser`. 실제 QR 주문 UI·영업/인증 ON/OFF·대표 claim·중복 request·승인 경합·HOS 승인→실제 order ID→KDS task DONE 및 이전 회차 격리. 결제까지 모든 QR 조합을 반복한 것은 아니다.
- 주문 경합: `node tests/kds-addon-completion.integration.mjs --order-races`. 실제 POS 주문 API와 취소 API를 KDS 요청과 `Promise.all`로 발행. 실제 응답과 최종 task/취소 여부를 저장한다. 단순 동시 조회를 동시 변경 PASS로 취급하지 않는다.
- COMPONENT 독립 완료: `node tests/kds-addon-completion.integration.mjs --full-e2e --only-component`. 실제 주문 생성 후 POT는 COOKING, COMPONENT 포함 ADDON은 WAITING으로 독립 유지되는 것을 먼저 확인했다. Chrome에서 해당 ADDON 메뉴/상태 버튼을 기존 정책대로 클릭해 DB DONE을 확인했고 POT COOKING은 그대로였다. 최종 order 5452, POT task 3577, ADDON task 3578. 결과는 `tdkon-e2e-component-results.json`, 화면은 `tdkon-e2e-component-completed.png`다.
- 세부 회귀: `node tests/tdkon-e2e-regression-runner.mjs`. POT/table/bundle/completion/tofu/concurrency/tab/UI/QR를 순차 실행하고 각 suite 뒤 DB 기준선을 비교한다. 기존 KDS fixture의 주문 생성은 SQL 방식이며 주 E2E의 실제 주문 생성 검증을 대체하지 않는다.

상세 artifact: `.codex-backups/tdkon-order-kds-e2e-results.json`, `tdkon-order-races-results.json`, `tdkon-e2e-regression-results.json`, suite별 `tdkon-e2e-REG-*.log` 및 audit 로그. 각 JSON에 실제 order/session/task/item ID와 HTTP 결과가 있다. 체크포인트에는 인증 토큰·쿠키·직원 PIN·DB 접속값을 기록하지 않는다.

화면: `tdkon-e2e-pos-order.png`, `tdkon-e2e-hos-order.png`, `tdkon-e2e-store-boiling.png`, `tdkon-e2e-boil-finished.png`, `tdkon-e2e-pos-response-loss.png` 및 기존 suite의 KDS 화면 캡처(`.codex-backups` 내). 초기 개발 중의 로딩 중 캡처는 최종 UI 성공 증거로 계산하지 않는다. COMPONENT 완료 캡처에서는 긴 합성 테이블 태그가 번호 영역을 넘어서 보인다. 일반 숫자 테이블의 문제로 확대 해석하지 않았으며, 임의 길이 테이블명 지원까지 UI 정상으로 보장하지 않는다.

## 7. 장애·409·500 구분

POS 화면에 fetch 이전 실패를 주입했을 때 DB 주문 0건, 서버 commit 뒤 응답만 유실시켰을 때 1건이었다. DB를 확인한 뒤 같은 화면에서 재시도했고 같은 request ID/order ID로 duplicate 응답을 받아 1건을 유지했다. 사용자가 다시 주문했을 때의 중복 방지 API와 클라이언트 request ID 보존을 함께 검증했다. TEST 브라우저의 fetch wrapper만 변경했으며 제품에 자동 재시도를 추가하지 않았다.

KDS 예상 경합은 409 또는 잠금으로 직렬화된 유효한 200/200이었다. 200/200이라는 이유만으로 중복 오류로 판단하지 않고 최종 task/취소/요청 snapshot을 확인했다. 취소 품목의 task는 과거 COOKING 상태를 보유하면서 cancelled=true로 표시될 수 있으며 이를 강제로 DONE/WAITING으로 바꾸지 않았다.

이번 실제 E2E 중 사용자 증상인 즉시 500→2~3초 뒤 재클릭 성공은 재현되지 않았다. `[KDS_HTTP500]` 신규 원본 예외를 확보한 것으로 보고하지 않는다. 로그 회귀는 모의 예외 검사이며 실제 장애 원인 확정과 다르다. 원인 미확정 상태를 유지한다.

## 8. DB 정리와 테스트 도구 오류

테스트는 순차 진행하고 각 runner의 고유 태그만 정리했다. 기존 데이터나 다른 테스트 소유 데이터를 자동 삭제하지 않았다. 설정은 원래 key/value와 가능한 경우 메타데이터까지 복원했다. 기존 메뉴를 임의로 수정하지 않았다.

검증 도구 개발 중 두 정리 누락을 발견했다: (1) COMPONENT 자식 전에 부모 품목을 삭제하는 외래키 순서, (2) 실제 취소 API가 만든 order_item_cancellations를 기존 SQL fixture cleanup이 지우지 않는 문제. 테스트 코드만 보완했다. 실패한 정리는 rollback됐으며, 정확한 fixture tag/메뉴 개수/다른 테이블 사용 여부를 검증한 복구 스크립트로 해당 데이터만 정리했다. 남은 본 테스트의 묶음 설정 두 행도 원본 기준선과 대조·복원했다. 이후 기존 15개 데이터 영역의 hash와 설정이 일치함을 확인한 뒤 검증을 재개했다.

초기 Chrome 계측에도 버튼 준비 전 클릭·주문 응답 전 브라우저 종료·완료 취소 응답 전 재클릭·예외 원문 대신 POS 고정 네트워크 메시지를 기대해야 하는 검사 문제가 있었다. 서버 응답/최종 로딩 상태를 기다리도록 테스트를 수정했고 해당 초기 결과는 보관했다. 이 실패를 제품 HTTP 500이나 성공으로 숨겨 집계하지 않는다. 최종 시나리오 집계와 검증 도구 개발 중 실패 이력은 별개다.

## 9. 자동 검사와 변경 범위

기존 KDS 전체 27개 파일: 224 등록 / **218 PASS / 0 FAIL / 0 SKIP / 6 TODO**. 남은 TODO 선언은 변경하지 않았다. `--experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>`로 실행했다. 인접 QR 진행 표시 9건, QR 처리 정책 6건, QR 주문 차수 2건도 별도 통과했다.

TypeScript·필요한 테스트 ESLint·프로덕션 빌드 통과. 기존 `menu-image-storage.ts:18,34` 동적 파일 경로 경고 2건만 있고 신규 빌드 경고는 없다. 최초 TypeScript를 build와 병렬 실행했을 때 재생성 중인 `.next/types`를 읽어 환경성 실패가 났으며 build 완료 후 순차 TypeScript에서 통과했다. 최종 공백 검사는 새 미추적 테스트·문서까지 임시 Git index의 `git diff --cached --check HEAD -- .`로 통과했고 실제 index의 SHA-256이 동일했다. Git의 LF→CRLF 정규화 안내는 공백 오류가 아니다. 최종 lint는 PowerShell 실행 정책의 npx.ps1 제한을 피하여 `npx.cmd eslint`로 실행·통과했다.

제품 코드는 수정하지 않았다. 이번 변경 파일은 `tests/tdkon-*.mjs`, 공통 KDS integration runner의 옵션/fixture 정리, QR integration runner의 KDS 연계 및 fixture 정리, PLANS, 본 보고서다. 운영 SQL/스키마/인증/조리 기능 변경은 없다.

## 10. 발견된 문제·위험 및 최종 판단

최종 실행 범위에서 제품의 치명적/높음/보통/낮음 등급 오류가 확인된 항목은 없다. 이는 실행하지 않은 조합의 안전을 보장하는 뜻이 아니다. 테스트 도구의 정리/대기 결함은 위처럼 보완하고 복원 결과를 기록했다.

판단: **조건부 적용 가능**. 실제 주문 생성→KDS→완료→시간 경과→업무 회차 마감의 핵심 경로와 주요 경합/복구는 TEST에서 통과했다. 다만 설치 실기기, 모든 추가 주문 시점·레거시 혼합 이력·실제 통신 절단/DB 장애와 원인 미확정 500이 남는다. 현장 실기기 검증 및 서버 오류 로그 수집·대응 절차 없이 전면 안정성을 보장하거나 자동 운영 배포로 연결하지 않는다. 이번 작업은 배포 승인이 아니며 NAS/운영 DB 검증을 대체하지 않는다.
