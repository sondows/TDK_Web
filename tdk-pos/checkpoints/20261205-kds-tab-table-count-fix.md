# TDKKDS 주방·매장 표시 테이블 수 집계 수정

작성일: 2026-12-05

## 1. 정확한 원인과 수정 전 재현

기존 countKdsTablesByStatus는 주방에서 미완료 task가 있는 테이블, 매장에서 DONE task가 있는 테이블만 셌다.

하지만 실제 매장 목록은 sortKdsPartyCardsByLatestOrder(grouped)를 사용하며 WAITING/COOKING/DONE을 별도 제외하지 않는다. 따라서 완료 메뉴가 없는 1번 테이블도 매장 화면에 보이지만 숫자에서는 빠졌다.

제품 함수를 직접 사용한 수정 전 재현 결과:
- 주방 표시 [1,5], 기존 숫자 2.
- 매장 표시 [1,5,9], 기존 숫자 2.

주방도 일행 카드에 완료된 테이블을 문맥으로 남기는 기존 표시 정책이 있는데, 이전 집계는 해당 완료 문맥을 별도로 제외했다. 같은 표시 목록을 세도록 맞췄다.

## 2. 집계 기준과 최소 변경

KitchenClient.tsx:1553 부근에서 기존 표시 목록을 한 번 계산해 화면과 숫자에서 공유한다.

~~~tsx
const grouped = groupKdsKitchenTasks(bundleDisplayTasks);
const preparingCards = preparingKdsPartyCards(grouped);
const completedCards = sortKdsPartyCardsByLatestOrder(grouped);
const preparingCount = countKdsVisibleTables(preparingCards);
const completedCount = countKdsVisibleTables(completedCards);
const visible = section === "preparing" ? preparingCards
  : section === "completed" ? completedCards : [];
~~~

주방:
- 기존 preparingKdsPartyCards 결과를 그대로 사용한다.
- 카드 내 미완료 또는 기존 취소 표시가 있으면 기존대로 노출된다.
- 기존 정책이 함께 남기는 완료 문맥 테이블도 실제 보이는 만큼 집계한다.
- 모든 작업이 끝나 기존 정책으로 주방에서 사라진 카드는 세지 않는다.

매장:
- 기존 매장 표시 목록을 그대로 사용한다.
- 대기·조리중·완료만 있는 테이블 모두 실제 표시되면 집계한다.
- 완료 후 경과시간 설정이나 task 상태를 바꾸지 않는다.

countKdsVisibleTables는 전달된 표시 목록 안의 테이블을 Set으로 중복 제거한다.
- DINE_IN의 tableId가 있으면 table:<tableId>.
- 물리 테이블 번호가 없는 경우/포장은 session:<sessionId>.
- 동일 물리 테이블의 여러 메뉴·OPEN 회차를 중복 집계하지 않는다.
- 물리 테이블 ID와 포장 회차 ID가 같은 숫자여도 충돌하지 않는다.
- displayOnlyAsAddon인 종속 task만으로 별도 테이블을 추가하지 않는다.
- 기존 화면에 보이는 취소 문맥은 임의로 제외하지 않는다.

표시용 그룹화·필터·정렬 함수 자체는 수정하지 않았다. 최종 주방 정렬과 메뉴 행 렌더링도 그대로다.

## 3. 수정 파일

제품:
- src/app/kitchen/KitchenClient.tsx: 두 탭의 표시 목록을 공유하고 상단 숫자에 반영.
- src/lib/kds-party-grouping.ts: 상태를 다시 판정하던 countKdsTablesByStatus를 표시 목록 전용 countKdsVisibleTables로 대체.

테스트/기록:
- src/lib/kds-party-grouping.test.mjs: 기존 집계 2건을 실제 표시 정책에 맞게 갱신하고 회귀 3건 추가.
- tests/kds-tab-counts.mjs: 실제 DB/API/Chrome 통합 검증 추가.
- tests/kds-addon-completion.integration.mjs: --tab-counts 분기만 추가.
- PLANS.md 및 본 체크포인트.

서버·API·DB 제품 코드, 인증, 조리 시작·취소·완료 함수, 대표/첨가 연결, 묶음 설정, 타이머, 카드 색상·메뉴/상태 버튼 UI는 수정하지 않았다. 이전 집계 함수의 다른 실행 소비자가 없는지 src/tests 검색으로 확인했다.

## 4. 실제 테스트 DB·Chrome 검증 환경

명령:
node tests/kds-addon-completion.integration.mjs --tab-counts

runner가 .env.local의 DB_NAME 및 /api/db-test의 실제 DB명을 확인해 TDK_POS_TEST에만 연결했다. 운영 DB에는 접근하지 않았다.

기존 1·5·9번 물리 테이블의 기존 주문을 변경하지 않고 새 테스트 전용 회차·주문을 만들었다. 상태는 실제 MENU/REQUEST_COMPLETION/FINALIZE_COMPLETION API로 준비했으며 기존 시작 취소 가능 시간과 완료 대기를 정상적으로 기다렸다.

실제 인증된 KDS 페이지를 Chrome에서 열었다. 다른 테스트 주문이 집계에 섞이지 않도록 해당 테스트 브라우저의 GET 응답에서 fixture orderId만 남겼다. 원본 API·제품 필터·DB 조회를 바꾼 것이 아니며 기존 주문도 그대로 보존했다. 아래 DOM 목록은 이 격리 대상의 표시 테이블 번호이며, 집계 함수는 내부 물리 tableId로 중복을 제거한다.

## 5. 초기 1·5·9 조합 및 Chrome 결과

실제 DB 상태:
- 1번: 찌개 COOKING, 고등어구이 WAITING.
- 5번: 찌개 DONE, 고등어구이 COOKING.
- 9번: 찌개 DONE, 계란말이 DONE.

Chrome:
- 주방 DOM 테이블 [1,5], 상단 주방 2 / 매장 3.
- 매장 DOM 테이블 [1,5,9], 상단 주방 2 / 매장 3.
- 매장에서 대기중 메뉴를 포함한 1번과 완료만 있는 9번이 모두 표시되는 기존 정책을 확인했다.

캡처:
- .codex-backups/kds-tab-count-kitchen.png
- .codex-backups/kds-tab-count-store.png

## 6. 전환·중복·회차 검증

최종 통합 실행은 종료 코드 0이며 다음 실제 DOM/상단 숫자가 모두 일치했다.

| 단계 | 주방 대상 | 매장 대상 | 주방/매장 숫자 |
|---|---|---|---|
| 초기 조합 | [1,5] | [1,5,9] | 2 / 3 |
| 1번 대기 메뉴를 조리중으로 전환 | [1,5] | [1,5,9] | 2 / 3 |
| 모든 격리 메뉴 완료 | [] | [1,5,9] | 0 / 3 |
| 1번에 세 번째 메뉴 추가 | [1] | [1,5,9] | 1 / 3 |
| 9번 격리 회차 CLOSED | [1] | [1,5] | 1 / 2 |
| 9번 새 회차 생성 | [1,9] | [1,5,9] | 2 / 3 |
| 페이지 새로고침 및 탭 재전환 | [1,9] | [1,5,9] | 2 / 3 |

같은 1번 회차에 메뉴가 3개 있어도 1개로 집계됐다. 9번의 닫힌 과거 회차 주문이 실제 GET 응답에서 사라졌음을 검증한 뒤 새 회차를 열어 중복되지 않음을 확인했다. 기존 서버의 OPEN 회차 필터를 그대로 사용하며 클라이언트에 별도 회차 정책을 추가하지 않았다.

실제 폴링으로 상태/목록 변경을 받아 집계가 갱신됐고 새로고침 뒤에도 동일했다. 테스트 생성 회차·주문·메뉴·인증 데이터 정리 PASS.

## 7. 테스트 준비 중 관찰 및 범위

- 최초 준비에서 시작 직후 완료 요청이 기존 undo 시간 보호로 409를 반환했다. 테스트가 실제 startUndoWindowMs를 기다리도록 보정했으며 제품 보호 조건은 변경하지 않았다.
- Node와 Chrome이 동시에 완료 확정 요청을 보내던 초기 실행에서 브라우저 FINALIZE_COMPLETION 500과 완료 확정 오류 알림을 관찰했다. 이 서버 오류의 근본 원인을 이번 집계 수정으로 해결했다고 주장하지 않는다.
- 최종 집계 검증에서는 상태 준비 구간만 테스트 브라우저에 이전 GET 응답을 유지해 확정 주체를 하나로 했다. 실제 API 완료 후 제한을 풀고 새 응답을 폴링해 숫자 갱신을 검사했다. 서버·API·완료 타이머 코드는 수정하지 않았다.
- 실패한 준비 실행도 fixture 정리를 완료했다. 중복 완료 요청 경합 자체는 이번 범위 밖의 미해결/미검증 사항으로 남긴다.

## 8. 단위·정적·빌드 결과

- 관련 grouping 단위: 50 PASS.
- KDS 전체: 23개 파일, 등록 214 / PASS 201 / FAIL 0 / SKIP 2 / TODO 11.
- 직전 198 PASS 대비 회귀 3건 증가. 기존 SKIP/TODO를 수정하거나 PASS에 합산하지 않았다.
- 추가 회귀: 1·5·9 조합, 메뉴/여러 OPEN 회차 중복 제거와 포장 ID 충돌 방지, 숨은 종속/가시 취소 문맥.
- TypeScript: npx.cmd tsc --noEmit --incremental false, 종료 0.
- 변경 제품/테스트 ESLint: 종료 0, 경고 없음. 최종 테스트 보정 후 helper/runner도 재검사했다.
- git diff --check: 종료 0.
- npm.cmd run build: 종료 0, 컴파일 24.6초, 내부 TypeScript 9.6초, 정적 페이지 142개 완료.
- 기존 menu-image-storage.ts:18,34 동적 filesystem 추적 경고 2건만 있으며 새 빌드 경고는 없다.
- 과거 함수명 재검색의 rg 종료 1은 일치 없음이며 품질 검사 실패가 아니다. diff 검사는 별도로 종료 0을 확인했다.

## 9. 보존·미검증

이번 변경 대상과 새 체크포인트를 제외한 기존 프로젝트 파일 1415개의 경로+내용 집계 SHA-256이 작업 전후와 빌드 후 동일했다:
fc44a6e3350d50431c888611f146a0809cd0020511915aa2b56fb7a89d36ed78.

기존 미커밋·미추적 코드, B06 테스트, POS·ADM·QR 변경, 직전 카드 교대 색상 및 메뉴 행 장식 정리를 보존했다. 메뉴의 상태를 상단 숫자에 맞추기 위해 제품 코드에서 바꾸거나 다시 활성화하지 않는다.

실제 운영 기기, 장기 다중 기기 부하, 별도 프로필 동시 집계, 실제 60초 경계 재측정은 미실행이다. 위에 기록한 동시 완료 확정 오류도 이번 범위에서 해결하지 않았다. 실제 테스트 DB의 격리 주문을 제외한 기존 주문은 직접 변경하지 않았다.

운영 DB 접근, DB 스키마 변경, Git 커밋·푸시·NAS 배포는 하지 않았다.
