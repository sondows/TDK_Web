# TDKKDS 전체 코드 정리 사전 분석 — 1단계

작성일: 2026-12-04 / 기준: 현재 작업 트리(미커밋·미추적 파일 포함).

## 1. 결론과 이번 단계의 경계

기존 코드·테스트·PLANS.md·기존 체크포인트는 수정하지 않았다. 새로 작성한 파일은 이 보고서 하나다. 운영/테스트 DB 접속·조회·변경, Chrome 호출, 통합 테스트 실행, 빌드, 커밋·푸시·배포를 수행하지 않았다. 특히 현재 KDS GET은 task 동기화·완료 확정 및 색상 표시 메타데이터 저장을 수행하므로 읽기 전용 분석에서 호출하지 않았다.

정리 후보는 A 4건, B 6건, C 5건, D 7건으로 분류했다. A도 후속 단계의 후보일 뿐 이번 단계에서 삭제·수정하지 않았다. 그룹 키·영속 task·완료 스냅샷·동시성 검증을 일괄 삭제하거나 단순화하는 계획은 제안하지 않는다.

## 2. 전체 현황

| 항목 | 실제 확인 결과 |
|---|---|
| KDS 관련 조사 인벤토리 | 193개: 핵심 런타임 53, 연계 런타임·공유 의존 70, KDS 테스트·보조 33, 공유 테스트 18, 지원 자산·이력 19 |
| 범위 산정 | 핵심 경로/파일명 전수 수집, src의 KDS·kitchen 참조 검색, 핵심의 1차 로컬 import 해석, 주문 접수·QR 승인·HOS 연계 추가. 각 목록은 부록에 기록. 공유 모듈은 KDS 연결부를 중심으로 확인했으며 일반 ADM UI·POS 결제 UI 정리는 제외 |
| 주 클라이언트 | src/app/kitchen/KitchenClient.tsx, KitchenLogin.tsx, useScreenWakeLock.ts |
| 주 서버·모델 | src/lib/kds-server.ts, kds-model.ts, kds-party-grouping.ts |
| 색상 | kds-box-palette.ts / kds-box-palette-server.ts, GET /api/kitchen의 표시 메타데이터 |
| API | /api/kitchen, /tasks/[taskId], /tables/[sessionId]/start·complete, /api/kds/table-order, 인증 및 ADM 설정 API |
| 테스트 | KDS 전용 node:test 23개 파일 실행: 등록 208, PASS 195, FAIL 0, SKIP 2, TODO 11. 통합/Chrome 보조 파일의 assert 수는 이 숫자에 합산하지 않음 |
| 정적 분석 | TypeScript Compiler API에서 noEmit·incremental=false·noUnusedLocals·noUnusedParameters를 사용한 KDS 관련 미사용 진단 0건. exported 선언과 의미상 죽은 옵션은 별도 참조 분석 |
| 주요 위험 | optimistic state와 실제 서버 버전 동기화, 완료 owner/스냅샷/취소 복구, OPEN 회차 종료 경계, 레거시 task 스냅샷, 조리 창 변경, 표시용 배정 잠금 |

파일 수는 참조 인벤토리의 경계를 명시한 값이다. 이 숫자가 모든 파일을 같은 깊이로 정독했다거나 모든 공유 기능을 시험했다는 뜻은 아니다. 핵심 분기는 행·함수 단위로 추적했고, 공용 경로는 KDS 호출 및 데이터 계약을 추적했다. 과거의 143건, 최근의 125건은 다른 테스트 선택 범위이므로 이번 전체 등록 208건과 단순 증감 비교하지 않는다.

## 3. 현재 구현과 호출 관계

### 3.1 주문에서 표시까지

~~~mermaid
flowchart TD
  POS[POS 주문 / HOS 주문] --> ORDER[table-sessions orders API]
  QR[QR 대기 주문] --> APPROVE[POS 또는 HOS 승인]
  APPROVE --> INSERT[qr-wait-pos-order]
  ORDER --> DATA[orders / order_items]
  INSERT --> DATA
  DATA --> SYNC[syncKdsOrders]
  SYNC --> MATERIAL[materializeKdsOrder / buildKdsTaskDrafts]
  MATERIAL --> TASK[kds_tasks]
  TASK --> LIST[listKdsTasks]
  LIST --> PALETTE[getKdsBoxPalettes]
  PALETTE --> API[GET api/kitchen]
  API --> VIEW[KitchenClient 표시 그룹 / 주방·매장]
  VIEW --> ACTION[task 또는 table POST]
  ACTION --> VERIFY[회차 잠금 / 상태 버전 / 요청 ID / 대상 스냅샷]
  VERIFY --> TASK
  TASK --> POSVIEW[POS kitchen alert / QR 조리 진행]
~~~

- POS와 HOS: src/app/api/table-sessions/[sessionId]/orders/route.ts:171의 맵기 검증 후 :180부터 ACCEPTED 주문을 저장한다. HOS의 HosHome.tsx:841도 이 공용 API를 사용한다. copy-orders/route.ts:151도 ACCEPTED 주문을 생성한다. 주문 접수 API에서 task를 직접 항상 생성한다고 가정하면 안 된다.
- QR: api/qr/table-orders/route.ts:117은 qr_orders 대기 주문을 저장한다. api/pos/qr-table-orders/route.ts:155 → qr-wait-pos-order.ts:123의 승인 변환이 일반 주문을 생성한다. 해당 승인 API는 POS/HOS 직원을 모두 수용한다.
- task 동기화: kds-server.ts:195 → :199 → :230 → materializeKdsOrder(:145) → kds-model.ts:119. cursor 잠금, 주문/품목 존재 재확인과 INSERT IGNORE task_key 중복 방지를 사용한다.
- 조리중 합류: kds-server.ts:241의 표시 그룹 재구성과 :259의 joinedPotTaskId 기록, :278의 첨가 연결을 확인했다. 그룹 표시를 바꾸는 일과 영속 task를 합치거나 새로 만드는 일은 다르다.
- 조회: api/kitchen/route.ts:19 이후 동기화 → listKdsTasks(:378) → getKdsBoxPalettes. list는 완료 요청 확정(:1217) 및 조리 그룹 정리(:1778)도 수행한다. GET이 순수 읽기라는 전제로 구조를 바꾸지 않는다.
- 클라이언트: KitchenClient.tsx:178 refresh → :883 부근 attachKdsOrderBundleAddons → :1553 groupKdsKitchenTasks → 각 회차 groupKdsPotDisplayRows(:1620 부근) → 하나의 JSX로 주방/매장을 렌더링한다. 주방·매장용 별도 중복 컴포넌트가 현재 두 개 존재하는 것은 아니다.
- POS 조회: api/pos/kitchen/route.ts:12와 PosKitchenAlertPanel.tsx:49. POS는 공유 일행/정렬 계약을 사용한다. QR은 api/qr/table-orders/route.ts:306 이후 kds_tasks의 실제 상태·시각·매장 끓임 시간을 읽는다. 일반 ADM·POS 결제 UI는 분석 확대 대상으로 삼지 않았다.

### 3.2 기능별 현재 사실

| 기능 | 현재 구현 근거 | 보호할 동작 / 확인 수준 |
|---|---|---|
| 동일 주문 task 생성 | kds-model.ts:119–184 | POT는 그룹 키·옵션 signature·단순조리 여부로 영속 초안을 나누며 COMPONENT를 부모 task에 둔다. 표시 한 행과 DB 한 task가 같은 단위가 아님 |
| 묶음 ON | grouping.ts:403 buildKdsCookingWindowKeys | 물리 테이블+회차 범위에서 accepted/ordered 시각의 고정 anchor로 창 생성. 연속 주문마다 창을 늘리는 sliding window가 아님 |
| 묶음 OFF | grouping.ts:74–91, server.ts:115 | 다른 주문을 시간 창으로 합치지 않고 동일 주문 첨가만 연결. POT 행 자체는 OFF/레거시에서 compatibilityKey·signature 조건도 남음. 모든 동일 주문 POT가 무조건 한 행이라고 확대 해석하지 않음 |
| 대표/종속 표시 | grouping.ts:55 attach…, :320 groupKdsPotDisplayRows | 요청 ID·범위·시각·조리 상태가 맞는 범위를 표시하며 연결 ADDON은 독립 컨트롤을 숨김. COMPONENT 포함 ADDON 제외는 현재 명시적 보호 정책 |
| 메뉴/상태 클릭 | KitchenClient.tsx:640 부근 handleIndividualTaskButton, :826 handleStatusButton, :1206 handleTableButton | pure intent 판정은 model.ts:475. 클릭 종류, 시작 취소 가능 창, 진행 중 요청과 그룹 대상에 따라 실제 API가 다름 |
| 독립 ADDON 3초 | client.tsx:738 cancel, :807 begin, :826 dispatch | WAITING 독립 ADDON의 로컬 타이머. 완료 직전 최신 task 버전을 재검증하고 서버 ADDON_COMPLETE를 요청. 메뉴·상태 버튼이 같은 카운트/취소를 공유 |
| 일반 단순조리 | client.tsx:369 / server.ts:845 completeWaitingKdsTask | SIMPLE은 즉시 DONE 후 3초 되돌리기 창이다. 독립 ADDON의 3초 뒤 DONE과 동일한 처리라고 통합하면 정책 변경 |
| POT/테이블 완료 | server.ts:931, :1317, :1419 | POT 상태·테이블 메뉴 등 고정 3초와 일반 설정 카운트(기본 5초), 전체 테이블 finalize grace·늦은 취소 복구가 공존. 모든 시간을 일괄 3초로 통합하지 않음 |
| 완료 후 숫자 | model.ts:45 / client.tsx:1652–1686 | ADM kdsCompletionTimer → menus.kds_completion_timer → member_items.completionTimer 스냅샷. 오래된 스냅샷은 server.ts:468의 task-level 값으로 보완. 주방·매장 공통 completedStatusValue가 OFF 숫자를 숨김 |
| 60초 의미·수명 | model.ts:212–220, grouping.ts:578, server.ts:398 | 완료 시각 기준 경과 초이고 60초부터 기존 분 표시로 전환. 60초 만료가 곧 행 삭제 조건은 아님. 주방은 활동 task가 있는 카드 맥락을 유지하고 서버는 OPEN 회차를 조회 |
| 세 종류 시간 | completion_timer / post_cook_timer / completionCountdownSeconds | 완료 후 경과시간 표시, 매장 끓이기 시간, 실수 방지 완료 대기를 구분. 같은 timer 명칭이어도 삭제·통합 대상 아님 |
| 상세·색상·정렬 | client.tsx:27, :1560, :1630, :1704 부근 | 상세 가운데 점, 상태별 흰색/회색, 공유 정렬과 박스별 색상은 별도 책임 |
| 고유 팔레트 | palette.ts:7 / palette-server.ts:9 / client.tsx:1630 | 기존 system_settings에 box:sid:firstTaskId와 최초 ordinal을 저장하고 task 별칭 공유. counter 배타 잠금과 회차 종료 정리. UI index/ID 홀짝으로 교대 계산하지 않음 |

최근 코드에는 완료 숫자 조건 분리와 영속 팔레트가 실제로 반영되어 있다. 반면 구성품 ADDON을 대표에 안전하게 연결하는 확장, 모든 그룹 의존성 제거, 구형 계약 TODO 전체 구현이 완료됐다고 판단하지 않는다. 이전 체크포인트의 오래된 문장과 현재 소스가 다르면 소스를 기준으로 위처럼 기록했다.

## 4. 정리 후보 판정 방법

참조는 src·tests·scripts 및 실행 진입점의 식별자/모듈/HTTP 경로를 함께 검색했다. TypeScript AST로 중첩 조건의 지배 관계와 import를 확인했다. API의 GET/POST export는 Next 라우팅 및 외부 HTTP 진입점이므로 소스 내 직접 호출이 없어도 미사용이 아니다. 테스트 VM의 namespace model 주입도 확인했다. 문자열·동적 호출에 대한 실제 외부 사용량은 DB/운영 관측 없이 확정할 수 없으므로 이력·보안 경로는 보수적으로 유지한다.

외부 import 검색만으로 생기는 오탐 사례: materializeKdsOrder는 server.ts:230에서 내부 호출된다. canJoinKdsCookingGroup은 findKdsRecentMenuGroup 내부에서, buildKdsTableOrderBundleKeys는 같은 모듈의 공용 묶음 계산에서, KDS_ARRIVAL_SOUND_KEYS는 타입과 validator에서 사용된다. 이들은 삭제 후보가 아니다.

## 5. A등급 — 동작 변화 없이 제거 가능성이 확인된 좁은 후보 4건

| ID·등급 | 파일·함수·라인 | 코드 역할·불필요 근거 | 호출·외부·동적·테스트 확인 | 예상 정리 | 위험 | 필요한 회귀 | 예상 효과 |
|---|---|---|---|---|---|---|---|
| A01 | src/lib/kds-order-note.ts, 0바이트·행 없음 | 빈 잔여 파일. 실제 요청 마커 처리는 model.ts:5 | src/tests/scripts에서 이 모듈 import·경로 참조 없음. lib 파일로 자동 HTTP 진입점 아님. 같은 이름 test는 model.ts를 import | 빈 파일만 제거. 동명 test는 유지 | 낮음 | order-note 3건·TypeScript/빌드 | 죽은 경로 혼동 제거 |
| A02 | kds-model.ts:251 KDS_COMPLETION_COUNTDOWN_MS | 기본 5초를 고정 ms로 바꾸는 미사용 export. 현재 호출자는 :262의 가변 kdsCompletionCountdownMs 사용 | 이름 검색은 선언 1곳뿐. 테스트 namespace를 전달받는 server도 해당 export를 읽지 않으며 동적 키 접근 확인 안 됨. 내부 앱 모듈로 외부 SDK export가 아님 | 상수 1개만 제거. 기본값·가변 함수는 유지 | 낮음 | model·pot-controls·3초/가변 완료 UI | 잘못된 고정 시간 재사용 방지 |
| A03 | KitchenClient.tsx:1292,1316,1329 / handleTableButton | :1282의 START 블록 안에서 decision.action===START를 다시 3회 확인 | AST상 세 조건 모두 START 지배 블록 내부. decision 재할당/변경 경로 없음. JSX/API export와 무관한 지역 제어 흐름 | 반복된 START 비교식만 제거. batch ID·task ID·시각·undo 조건은 그대로 | 낮음 | table-advance/model 및 테이블 시작→빠른 취소·완료 큐 Chrome | 중복 조건 감소 |
| A04 | kds-server.ts:1825,1846 getActivePrimaryTaskIds | 네 번째 regularOnly=false 옵션은 모든 호출에서 생략되어 해당 조건은 항상 참 | 호출은 :1260,1896,1990 세 곳이며 각각 인수 3,3,2개. 비export 함수이고 참조·별칭/동적 호출 없음. 세 번째 lockItems 인수는 실제 사용됨 | 네 번째 옵션과 그 조건만 제거 검토. ADDON 포함 범위와 lockItems는 유지 | 낮음 | table start/undo, 단순 ADDON 포함·독립 단순 SOLO 제외, 구성품/취소 수량 | 사용되지 않는 옵션 의미 제거 |

KDS 관련 noUnused 진단이 0건이므로 미사용 import나 지역 변수를 임의로 A등급에 추가하지 않았다. A03·A04도 좁은 조건만 정리하는 제안이며 전체 상태 검증을 제거하는 제안이 아니다.

## 6. B등급 — 같은 책임의 중복 통합 후보 6건

| ID·등급 | 파일·함수·라인 | 역할·중복 근거 | 호출·참조 관계 | 예상 정리 | 위험 | 필요한 회귀 | 효과 |
|---|---|---|---|---|---|---|---|
| B01 | grouping.ts:1 cookOptionSignature / model.ts:56 kdsCookOptionSignature | 이름 trim→중복 제거→정렬→파이프 join의 동일 pure 계산 | 그룹 fallback에서 전자, 영속 초안/서버에서 후자. 양쪽 unit에 옵션 사례 존재 | 순수 signature 함수 재사용. 옵션 수량/그룹 판정 의미는 변경하지 않음 | 낮음 | 그룹·대표·model, 옵션 유무/공백/중복 순서 | 동일 알고리즘 1곳 |
| B02 | KitchenClient.tsx:32 / kds-task-display.ts:4 elapsedMinutes | 입력 from/now와 floor·0 clamp가 동일 | 전자는 테이블 나이, 후자는 공유 상태 숫자(POS도 사용) | 읽기 전용 경과 분 함수만 공유. null 검증하는 completedElapsedMinutes와 무조건 합치지 않음 | 낮음 | 대기/조리중 숫자·테이블 나이·미래 시각 | 계산 중복 감소 |
| B03 | client.tsx:298,302 및 :1302,1306 시작 응답 반영 | 같은 시작 snapshot 필드를 projection과 tasksRef/state에 반복 구성 | 단일 시작은 단일 ID·changedAt 별도, 묶음 시작은 ID 집합·batch ID. 작업 순서와 부작용은 다름 | 파라미터화된 patch 값 생성만 공유. projection·실제 ref/state 갱신과 refresh 순서는 유지 | 중간 | 폴링 중 시작 응답, 빠른 취소, 큐 완료, 두 KDS stale version | 필드 누락 방지 |
| B04 | server.ts:54 readKdsOrderBundleWindowMs / order-bundle-setting.ts:14 getKdsOrderBundleSettings | 같은 두 설정키·기본값·분 범위 해석 | 전자는 트랜잭션 connection, 후자는 공용 db 조회. I/O는 같지 않음 | raw key/value의 pure 해석만 추출하고 connection별 I/O adapter 유지 | 중간 | 키 누락·OFF·1/60분·잘못된 값 및 ON/OFF DB | 파싱 계약 집중 |
| B05 | KitchenClient.tsx:27 CARD_PALETTES / PosKitchenAlertPanel.tsx:24 COLORS | 동일 청색·보라색 실제 색상값 | KDS는 object style+영속 ordinal, POS 알림은 정적 Tailwind class+자체 순서 | 의미상 색상 토큰만 공유하거나 교차 검사. renderer·배정 정책은 분리. 동적 Tailwind class 문자열 생성 금지 | 중간 | KDS stable palette + POS 알림 정렬·배경·빌드 스타일 | 값 불일치 예방 |
| B06 | tests/kds-one-pot-policy.contract.test.mjs:6–19 / representative-policy.test.mjs:7,44 | SKIP 2개가 현재 활성 대표 행·다른 그룹 첨가 계약과 중복. '서버 API 없음' 주석도 현재와 다름 | 현재 실행에서도 SKIP 2, 활성 representative 11건은 PASS. TODO 11은 별도 | 후속 테스트 정리에서 SKIP→활성 테스트 대응표/명세 갱신. TODO를 통째로 삭제하거나 PASS로 세지 않음 | 중간 | 대표 unit과 각 기존 통합 시나리오 대응 확인 | 실제 검증 상태가 드러남 |

## 7. C등급 — 추가 검증이 필요한 후보 5건

| ID·등급 | 파일·함수·라인 | 역할·유사/정리 후보 근거 | 호출·참조 관계 | 예상 정리 | 위험 | 필요한 회귀 | 효과 |
|---|---|---|---|---|---|---|---|
| C01 | grouping.ts:36 selectKdsCookingUnit; model.ts:297 canFinalizeKdsTableCompletion, :343 isKdsTableDoubleClick, :539 remainingKdsStartUndoSecondsFromClick; arrival-sound.ts:68 collectNewKdsOrderIds | 외부 런타임 호출 없이 현재는 테스트 계약에서 사용되는 헬퍼 | 각각 protection/grouping, model/pot, model, model, arrival 테스트 참조. 알림 실제 client.tsx:188은 task ID 기준이라 order ID 헬퍼와 의미 차이 | 테스트 의도·실제 서버 대체 경로 매핑 후 유지/테스트 보조 이동/퇴역 중 선택 | 중간 | 해당 unit과 실제 API/UI 계약. 테스트를 지워 수만 줄이지 않음 | '실제 실행 경로'와 '설계 계약' 구별 |
| C02 | grouping.ts:92–124 attach…의 구형 fallback / :340,350 POT 행 fallback | ON에서 cookingWindowKey가 없을 때 그룹/옵션 경로. OFF에는 별도 동일 주문 분기와 행 compatibility 경로가 살아 있음 | client·palette server·server 표시 재구성에서 사용. 유효 최신 입력에서는 ON의 구형 분기 진입이 드물 수 있으나 구형/불완전 입력 및 tests 존재 | 최신/과거 task·ON/OFF·포장·잘못된 시각 행렬로 도달성 확인 후 fallback 경계 문서화. 일괄 삭제 금지 | 높음 | real-tofu OFF/ON, historical member JSON, 그룹·옵션, 회차·시간 경계 | 레거시 범위 명확화 |
| C03 | server.ts:65 linkedOrderBundleAddonTaskIds / grouping.ts:55 attachKdsOrderBundleAddons | 연결 후보 판정이 닮았지만 서버는 잠금·현재 수량·실제 상태 검증, UI는 표시 소유권 | server의 :278,563,978,1056,1142,1929; UI와 표시 palette에도 별도 호출 | 데이터 취득·잠금은 분리하고 입력이 같은 pure 후보 조건만 차등 검증 뒤 공유 검토 | 높음 | 신규 WAITING↔COOKING 합류, 취소·닫힌 회차, 요청 owner, COMPONENT, 두 기기 | 조건 불일치 위험 완화 |
| C04 | server.ts:378 listKdsTasks / :1245 kdsPotDisplayGroupsForSession / :1825·1851 자료 변환 | member_items JSON 파싱·기본 필드/시각/설정 투영이 반복됨 | 목록은 취소·수량·COMPONENT·legacy completionTimer를 보여주고 서버 표시 재구성은 실제 유효 primary와 잠금 목적. simpleCook의 빈 배열 처리도 동일하지 않음 | 트랜잭션 안의 불변 snapshot decode·기본 필드 adapter만 먼저 검토. 쿼리 전체나 취소 필터는 합치지 않음 | 높음 | 취소 수량·복합 task·설정 변경·snapshot 누락·대표 완료 범위 | 책임 경계와 반복 변환 정리 |
| C05 | client.tsx:1640–1686 상태/숫자/색상 파생값, :1689–1741 버튼 | 긴 삼항식과 여러 pending 상태가 얽힘. 주방·매장 JSX는 이미 공통이며 단순 중복 renderer는 없음 | 완료 설정·로컬 now·서버 보정시각·선택 타이머·숫자 축소·3초 우선순위 결합 | 먼저 수동작 없는 display view-model 추출을 계약 테스트와 함께 설계. 클릭 허용 조건과 timers/hooks는 건드리지 않음 | 높음 | OFF/ON·60초 경계·완료 문구만 먼저 바뀌는 순간·실패/재시도·3초 취소·주방/매장 | 렌더 가독성·우선순위 명시 |

## 8. D등급 — 유지 또는 이번 정리에서 제외할 대상 7건

| ID·등급 | 파일·함수·라인 | 현재 역할·유지 근거 | 참조·호출 관계 | 방법 | 위험 | 보호할 회귀 | 효과 |
|---|---|---|---|---|---|---|---|
| D01 | model.ts:119 / server.ts:145,199 / schema.ts:1100–1144 | task_key·ID·member_items·호환 키 생성, cursor 직렬화, 개별 영속 이력 | POS/HOS/QR 일반 주문을 두 조회 API에서 동기화. materialize는 내부에서도 호출 | 생성 규칙·DB 컬럼 유지 | 높음 | 중복 주문·접수 경합·과거 복합 task·COMPONENT | 주문/task 보존 |
| D02 | server.ts:765,774,931,1088,1317,1516,1660,1968 | OPEN 회차 잠금, 상태/changedAt 비교, ownerTaskId·requestId·expectedTaskIds·정확한 복구 | task/table POST와 자동 finalize, POS 종료·취소 경합. SQL <=> null-safe 비교도 필요 | 서버 검증 제거·대상 확대 금지 | 높음 | owner 중복 finalize·늦은 취소·전체/선택 완료·stale 버전 | 중복 완료·상태 역행 방지 |
| D03 | client.tsx:259,350,738,807,1090 부근,1459 / model.ts:197–303,475 | optimistic+authoritative 갱신, 로컬/서버 clock, 시작 취소·transport grace·3초·확정 grace·늦은 복구 | 메뉴/상태/테이블 클릭의 다른 경로와 서버 검증에 연결 | 타이머·state/ref 업데이트를 한 종류로 통합하지 않음 | 높음 | pending poll, 빠른 재클릭, 3초 직전/직후, 두 기기 | 확정 시각·취소 정책 보존 |
| D04 | group/model의 kds_group_key·compatibilityKey·orderBundleKey·cookingWindowKey | 생성·레거시·일행·창·매운맛의 서로 다른 계약 | table orders:171, qr-wait-pos-order:115, pos-pot-spiciness:9, POS 알림·정렬 서버 | 필드·호환 경로 유지, DB 컬럼 삭제 제안 안 함 | 높음 | OFF/ON·일행·다회차·POS/QR 맵기·과거 task | 공유 시스템 보호 |
| D05 | palette.ts:7 / palette-server.ts:9–80 / api/kitchen:22 | 최초 ordinal·별칭·대표 교체·counter 배타 잠금·회차 종료 정리 | KDS polling과 두 기기에서 공유 system_settings 사용. 최초 공유→배타 잠금 승격 교착을 이미 수정한 이력 존재 | ID 홀짝/화면 순번/localStorage로 대체 금지. 잠금·저장 이력 유지 | 높음 | 앞/중간 제거·합류·대표 교체·8개 동시 조회·새 프로필 | 색상 고정 보존 |
| D06 | kds-auth.ts:21, kds-device.ts:58, kds-network*, kds-ingress.cjs, kds-login-limit.ts, kds-totp.ts; retired API | 공용 program trust·PIN·직원 권한·네트워크 안전성 및 410 퇴역 응답. 일부 구형 인증 helper는 테스트 전용으로 남음 | API export는 외부 HTTP/dynamic 진입 가능. staff·change-pin·admin/kds-accounts는 410 정책. 인증 helper 정리는 별도 보안 범위 | 이번 기능 정리에서는 유지/제외. 호출 없음만으로 인증 코드·route 삭제 안 함 | 높음 | 인증·권한·IP limit·신뢰 토큰·퇴역 상태코드 | 보안·외부 계약 보호 |
| D07 | globals.css:149–173, grouping.ts:578–604, model.ts:45·212, task-display.ts:14 | 실제 사용중 touch/focus/portrait selector, 카드 수명, 메뉴별 완료 표시·shared 문구 | main data-kds-display·kds-task-row가 selector를 사용. POS 알림도 shared label 사용. 완료 문구 자체가 DONE 증거는 아님 | 완료 시각·ON/OFF·기존 생명주기 및 접근성 유지. CSS 일괄 삭제 금지 | 높음 | portrait·키보드 focus·OFF 숫자 없음·60초 분 전환·주방/매장 | 기존 UI/공용 표현 보존 |

## 9. 레거시 그룹화의 A/B/C/D 역할 구분

| 키/함수 | 현재 표시(A 역할) | 과거 호환(B 역할) | 대체/미사용 가능(C 역할) | 공유(D 역할) |
|---|---|---|---|---|
| kds_group_key / compatibilityKey | OFF 및 일부 fallback에서 실제 행/연결 조건 | 이미 생성된 task의 compatibility와 조리 그룹, NULL 기본 POT 규칙 | 특정 ON fallback의 도달성만 추가 검증 대상 | POS/HOS 공용 주문 및 QR 승인 맵기 일치, 메뉴 catalog |
| cookingWindowKey | ON의 회차별 고정 창, 서버/클라이언트 표시 그룹 | 없을 때 fallback 보존 | 영구 box ID로 대체했다고 창 계산이 미사용이 되는 것은 아님 | KDS 조리 범위 표시용; POS 일행 키와 혼동 금지 |
| orderBundleKey | 그룹 fallback에서 실제 참조 | 과거 입력의 표기 키로 사용 | 새 고유 색상 ID가 있어도 제거 근거 없음 | POS 알림·일행/정렬의 공유 키 |
| groupKdsKitchenTasks | KDS 외곽 물리 테이블/일행 카드 | 별도 레거시 함수가 아니라 현재 KDS 구조 | 없음 | POS용 groupKdsTasksByParty와 동일 함수로 통합 금지 |
| buildKdsTableOrderBundleKeys / groupKdsTasksByParty | 일부 공용 fallback/활동회차 계산 | 예전 동작과 공용 순서 유지 | 외부 import 없음만으로 제거 불가(모듈 내부 호출 존재) | POS 알림 및 kds-table-order.ts:11 |

표의 A/B/C/D '역할'은 요청서의 그룹화 역할 구분이다. 정리 후보의 안전 등급 A/B/C/D와 같은 의미로 혼동하지 않는다. 메뉴 편집에서 동시 조리 그룹 입력을 없앴어도 PATCH의 savedKdsGroupKey 보존과 DB 값의 역할은 남아 있다.

## 10. 서버/클라이언트 책임과 반복 변환

- 서버는 live 메뉴 유효성·남은 수량·회차 상태와 잠금을 재검증한다. 클라이언트의 연결 결과를 그대로 완료 대상으로 믿지 않는 것은 중복 제거 대상이 아니다.
- kdsPotDisplayGroupsForSession은 UI와 같은 그룹 함수를 다시 사용해 서버의 선택된 POT 범위를 검증한다. group 함수가 양쪽에서 호출된다는 사실만으로 호출 1개를 삭제하면 안전성 경계가 사라진다.
- 조회 → palette server → client에서 attach/group가 반복된다. palette는 배정 별칭, client는 표시/낙관 상태, 서버 상태 변경은 요청 검증이라는 목적 차이가 있다. 반복 순회가 있다는 사실만 확인했으며 이번 단계에서 비용을 측정하지 않았다.
- JSON.parse와 시각/옵션 변환이 server의 여러 경로에 반복된다. 스냅샷 decode를 한 트랜잭션 범위에서 재사용하는 설계는 C04로 검토할 수 있지만, 트랜잭션 사이 캐시나 쿼리/필터 합치기는 동작 동등성 검증 전 금지한다.
- 성능 저하·개선율·병목을 측정하지 않았으므로 성능 최적화를 확정 제안하지 않는다. 후속 필요 시 기존 Server-Timing과 client markClickPaint에 근거해 task 수·DB 요청 수·잠금 대기·응답 시간을 먼저 측정하고 별도 판단한다.

## 11. 영속 task·완료 이력 보호 체크리스트

후속 변경 전후에 다음 값과 대상 집합이 같아야 한다.

1. taskId / task_key / sessionId / tableId / orderId / itemId 및 COMPONENT 부모 관계.
2. orderedAt·confirmedAt·startedAt·completedAt의 기준, 서버 실제 완료 시각과 클라이언트 보정 clock.
3. changedAtMs의 null 처리와 단조 버전, expectedStatus·expectedChangedAtMs 비교.
4. startSource·bulkStartId·batchStartId·startUndoWindowMs·queuedUndoDelayMs와 원래 시작 snapshot.
5. completionRequestId·scope·requestedAtMs·ownerTaskId·command 및 expectedTaskIds 스냅샷.
6. 완료 대기 중 새 접수 task를 기존 완료 스냅샷에 추가하지 않음. 이미 DONE인 이력을 신규 접수 task에 덮어쓰지 않음.
7. 회차/세션 잠금 순서, FOR UPDATE 위치, READ COMMITTED를 설정하는 경로, 영향을 받은 행 수 1건 확인, commit/rollback 경계.
8. idempotent finalize와 owner 위임, 늦은 취소의 정확한 복구 범위 및 종료된 회차 배제.
9. member completionTimer가 없는 과거 JSON의 task-level fallback, simpleCookCompletion 되돌리기 창.
10. 팔레트 box ID·ordinal·모든 task 별칭과 counter 배타 잠금. 현재 표시 순서로 재배정하지 않음.

## 12. 테스트 현황 — 이번 단계 실제 실행

실행은 각 파일에 대해 node --experimental-strip-types --test <file>를 자식 프로세스로 호출하고 TAP 최종 집계를 수집했다. DB 접근 없는 pure/mock 테스트인지 먼저 확인했다. 인증 mock 내 DB_NAME='TDK_POS' 문자열은 가짜 환경 값이며 실제 DB 연결은 없었다. MySQL/HTTP/Chrome 통합 runner는 실행하지 않았다.

| 테스트 파일 | 등록 | PASS | SKIP | TODO | 검증 책임 |
|---|---:|---:|---:|---:|---|
| src/app/api/kitchen/auth/login/route.test.mjs | 4 | 4 | 0 | 0 | KDS PIN 인증 오류·권한·요청 제한(mock) |
| src/lib/kds-addon-completion.test.mjs | 2 | 2 | 0 | 0 | ADDON 분류·3초 대상 |
| src/lib/kds-arrival-sound.test.mjs | 3 | 3 | 0 | 0 | 도착음 설정·신규 주문 ID |
| src/lib/kds-auth-errors.test.mjs | 3 | 3 | 0 | 0 | 인증 DB 오류 분류 |
| src/lib/kds-box-palette.test.mjs | 3 | 3 | 0 | 0 | 교대 배정·제거·합류·대표 교체 |
| src/lib/kds-device-ip-limit.test.mjs | 5 | 5 | 0 | 0 | IP별 제한·잠금(mock) |
| src/lib/kds-ingress.test.mjs | 10 | 10 | 0 | 0 | ingress·신뢰 헤더·개발 초기 설정 |
| src/lib/kds-login-limit.test.mjs | 3 | 3 | 0 | 0 | 구형 직원별 제한(mock) |
| src/lib/kds-model.test.mjs | 59 | 59 | 0 | 0 | task 생성·상태·타이머·스냅샷 |
| src/lib/kds-network.test.mjs | 7 | 7 | 0 | 0 | 내부/외부 네트워크 판정 |
| src/lib/kds-order-note.test.mjs | 3 | 3 | 0 | 0 | 내부 요청 마커 숨김 |
| src/lib/kds-party-grouping.test.mjs | 47 | 47 | 0 | 0 | 회차·고정 창·표시/정렬·연결 |
| src/lib/kds-pot-controls.test.mjs | 2 | 2 | 0 | 0 | POT 3초·테이블 완료 시간 |
| src/lib/kds-spicy-alert.test.mjs | 1 | 1 | 0 | 0 | 맵기 변경 알림 |
| src/lib/kds-table-advance.test.mjs | 2 | 2 | 0 | 0 | 테이블 단일 클릭 조작 결정 |
| src/lib/kds-table-completion-cancel.test.mjs | 15 | 15 | 0 | 0 | 늦은 취소·정확한 대상 복구(mock) |
| src/lib/kds-table-double-click.test.mjs | 5 | 5 | 0 | 0 | 대기 포함 전체 완료·대상 변경(mock) |
| src/lib/kds-task-completion-owner.test.mjs | 1 | 1 | 0 | 0 | 대표 owner 위임·중복 완료(mock) |
| src/lib/kds-task-completion-window.test.mjs | 2 | 2 | 0 | 0 | 완료 확정 시간·허용 창(mock) |
| src/lib/kds-totp.test.mjs | 2 | 2 | 0 | 0 | 구형 TOTP 암호 검증 |
| tests/kds-current-protection.test.mjs | 5 | 5 | 0 | 0 | 회차 격리·버전/대상 계약 |
| tests/kds-one-pot-policy.contract.test.mjs | 13 | 0 | 2 | 11 | SKIP 2·TODO 11 정책 명세 |
| tests/kds-representative-policy.test.mjs | 11 | 11 | 0 | 0 | 대표·단순 첨가·OFF 동일 주문·종속 보호 |

**합계: 23개 파일, 등록 208 / PASS 195 / FAIL 0 / SKIP 2 / TODO 11.** 최근 5개 핵심 테스트 선택 범위의 PASS 125건도 이 집계 안에 포함된다. 실행 범위가 다른 과거 143건을 현재 전체 테스트 수로 재사용하지 않았다.

통합 검증 코드는 다음처럼 존재하지만 이번 단계에는 미실행이다.

| 진입/보조 파일 | 실제 포함된 검증 | 후속 사용 시 주의 |
|---|---|---|
| kds-addon-completion.integration.mjs | 인증·취소/닫힌 회차·2개 KDS·독립 첨가 카운트·실패/재시도·poll/reload, 격리 DB fixture/정리 | TDK_POS_TEST 환경·서버 이중 확인 필수. 단독 실행도 DB를 변경 |
| --pot-controls / kds-pot-controls.mjs | 대표·단순 첨가·조리중 합류·시간 선택·부분 스냅샷 거부·완료 | 설정 backup/restore, 실제 Chrome 여부 구분 |
| --table-controls / kds-table-controls.mjs | 테이블 단일/더블 클릭·동시 요청·POS/QR 조회 상태·실패/재시도 | 전체 완료와 선택 POT 완료를 구분 |
| --real-tofu / kds-real-tofu.mjs | OFF 동일 주문 / ON 다른 주문, legacy compatibility, 상세 점·줄바꿈·대표 시작/완료 | 오래된 JSON 스냅샷을 모두 검증한 것은 아님 |
| --completion-policy / kds-completion-policy.mjs | ADDON/SOLO OFF·ON, 대표 OFF·종속 ON, 주방/매장·새로고침·3초 취소 | 실제 설정 전달 경로와 표시 계약 보호 |
| --completed-colors / kds-completed-colors.mjs | 완료 회색·다른 상태 색상·실제 60초 경계 | 약 60초 실시간 경과 필요, OFF fixture로 바꾸지 않음 |
| --box-palettes / kds-box-palettes.mjs | 앞/중간 제거·추가·정렬·대표 교체·독립 프로필·8 동시 조회 | system_settings 표시 별칭·카운터 계약 보존, 전역 번호를 무작정 rollback하지 않음 |
| kds-admin-menu-group.integration.mjs | ADM 입력 제거·단순조리 저장·생략된 그룹 값 보존 | 표시 필드 제거와 DB 값 삭제를 혼동하지 않음 |
| kds-tofu-diagnose.mjs | 실제 테스트 데이터의 읽기 진단 | 이번 단계에는 DB 읽기도 불필요하여 미실행 |

최근 체크포인트의 Chrome/DB PASS는 과거 증거로만 참고했다. 이번 단계의 재실행 결과라고 보고하지 않는다. 이번 단계에는 빌드·실제 Chrome·DB 검증을 수행하지 않았다.

## 13. 테스트가 부족하거나 별도 수용 기준이 필요한 영역

- 계약 파일의 SKIP 2개는 활성 테스트와 대응을 확인해 정리 가능하나, TODO 11개는 단순 주석 갱신으로 완료될 수 없다. 기존 통합에 부분 대응 사례가 있어도 각 계약의 대상·상태·결과까지 명시적 매핑해야 한다.
- 특히 조리중 묶음 설정 변경, 완료 대기 중 신규 접수, 늦게 보이는 주문, 과거 혼합/복합 task, 동일 물리 테이블의 연속 회차와 OFF 신규 합류는 전체 조합 동등성이 확정되지 않았다.
- COMPONENT 포함 ADDON은 현재 독립 유지가 명시적 보호다. 실제 메뉴 구성품의 DB/Chrome 재현과 대표 연결 확장은 미완료이며 리팩터링 명목으로 구현하지 않는다.
- member.completionTimer·simpleCook·완료 소유권 필드가 빠진 실제 구형 스냅샷 fixture와 NULL/default 조합이 필요하다. compatibility_key 문자열만 바꾸는 시험으로 모든 역사 호환성을 증명하지 않는다.
- palette server의 잘못된 저장 JSON/번호, 회차 종료 정리, 저장 중 실패의 rollback, 동시 최초 배정에 대한 독립 서버 단위/DB fault injection은 부족하다. 기존 색상 pure 3건과 Chrome 동시 조회를 전부의 실패 경로 검증으로 보지 않는다.
- client의 화면 파생값은 주로 통합 Chrome에서 검증된다. C05를 진행하려면 OFF/ON·3초·숫자 없음·요청 전송 중·완료 문구와 실제 DONE 반영 사이·두 clock 경계를 먼저 고정해야 한다.
- 현재 DB/Chrome runner는 전역 묶음 설정과 표시 counter를 사용한다. 같은 테스트 DB에 대한 여러 suite 병렬 실행은 격리되지 않을 수 있으므로 후속 DB gate는 직렬 실행 및 정리/설정 복원 확인이 필요하다.
- 과거 체크포인트의 일회성 500/timeout은 새 실행에서 재현되지 않았다는 기록이 있다. 팔레트 공유→배타 잠금 교착은 원인이 확인되어 수정됐지만, 그 이전의 모든 일회성 오류가 같은 원인이라고 소급 단정하지 않는다.

## 14. 후속 단계별 작은 정리 계획

이번 단계는 분석 PASS다. 아래 작업은 모두 후속 TODO이며 새 지시 전에는 실행하지 않는다.

| 단계·작업 | 좁은 변경 단위 | 선행/통과 기준 | 복구·범위 제한 |
|---|---|---|---|
| 2-A | A01 빈 파일만 제거 | order-note 3건·참조 재검색·타입/빌드 | 동명 test와 실제 formatter 보존 |
| 2-B | A02 미사용 상수 1개 | model·pot-controls·completion-window unit, 정적 분석 | 고정 3초 상수·기본 5초·가변 함수는 그대로 |
| 2-C | B06 SKIP 2개/낡은 설명을 활성 계약과 매핑 | 현재 195 PASS 유지. TODO 11개의 실검증 상태를 별도 문서화 | 테스트 수를 줄이기 위한 삭제 금지 |
| 3-A | A03 지역 START 중복 조건만 | model/table-advance 및 테이블 start/undo·큐 완료 Chrome | batch/시각/버전 검증 유지 |
| 3-B | B01 signature 함수 공유 | model·group·representative unit + 옵션/ON/OFF fixture | 데이터/잠금·그룹 정책 변경 없음 |
| 3-C | B02 경과 분 pure 함수, B05 색상 토큰을 별도 커밋 단위로 | 숫자·테이블 나이·POS 알림·stable palette, 타입/빌드 | POS 배정 정책과 KDS ordinal을 합치지 않음 |
| 3-D | B03 시작 patch 값 생성만 | 폴링 중 시작·즉시 취소·queued completion·2 KDS | ref/state/projection 반영 순서와 모든 필드 보존 |
| 3-E | C05 표시 view-model은 새 계약 테스트가 갖춰질 때만 | OFF/ON·3초·60초·매장/주방 Chrome. 시각/상태/문구 분리 | hooks·타이머·클릭 권한은 별도 변경 금지 |
| 4-A | A04 private regularOnly 옵션만 | 실제 table start/undo 및 ADDON 포함·단순 SOLO 제외·취소/구성품 | lockItems 인수 위치와 범위 불변 |
| 4-B | B04 설정 파서만 | 누락/잘못된 값/경계 + ON/OFF, connection adapter 보존 | 트랜잭션 밖 공용 조회로 교체 금지 |
| 4-C | C03·C04는 후보/투영 differential fixture를 먼저 작성 | 같은 입력의 서버/UI 결과, 과거 JSON, live 수량, 두 기기 | query·잠금·스냅샷 검증은 건드리지 않음. 효과 작으면 보류 |
| 4-D | C01·C02 테스트 전용/레거시 구간 판단 | 실제 참조·동적 입력·과거 호환 사례가 모두 설명될 때만 | 일괄 그룹 키 삭제/DB 컬럼 제거 계획 없음 |
| 5 | 최종 회귀 | 아래 통합 gate 전부 | 미실행/실패를 PASS로 기록하지 않음 |

최종 gate는 다음을 포함한다.

1. 현재 pure/mock 23개 파일의 기존 PASS 195건을 보호하고 새 실패 0건. SKIP/TODO 수와 이유를 따로 기록한다.
2. TDK_POS_TEST의 격리 주문으로 대표 POT·ADDON·SOLO·COMPONENT·ON/OFF·다른 회차·조리중 합류·동시 클릭·완료 스냅샷/owner를 확인한다.
3. 주방·매장 Chrome에서 메뉴/상태/테이블 단일·더블 클릭, 시작·빠른 취소·3초 취소·완료·실제 60초, OFF 숫자 없음, 고유 배경·대표 교체·별도 프로필을 확인한다.
4. POS 알림·정렬·맵기와 HOS 공용 주문, QR 대기→승인→진행 표시, ADM 메뉴 설정 저장/기존 값 보존을 확인한다. 관련 없는 결제 UI 수정은 하지 않는다.
5. TypeScript·변경 파일 ESLint·diff·프로덕션 빌드. 기존 경고와 새 경고를 구분한다. 실제 기기·성능 미검증은 별도 기록한다.

우선순위는 A01/A02 → B06 및 UI의 좁은 조건 → 순수 계산 중복 → 시작 patch 값 → 서버 파서/죽은 private 옵션 → 서버 연결/투영 → 레거시·인증이다. 효과보다 손상 위험이 큰 D는 정리 대상에서 제외한다.

각 작은 작업 전 기존 미커밋 diff와 해당 파일을 별도 복구 가능한 형태로 보관하고, 해당 변경만 되돌릴 수 있게 한다. 전체 파일 git restore/reset으로 이전 검증된 미커밋 작업을 지우지 않는다. 동일 문제가 두 번 재현되면 다음 정리로 넘어가지 않고 코드·상태·요청/응답·환경의 원인 분석을 먼저 한다. 이 계획에 커밋·푸시·배포 자동 실행은 포함하지 않는다.

## 15. 변경 보존과 이번 단계의 검증 한계

Git 상태를 확인했고 분석 전후 보고서 경로를 제외한 기존 Git 관리/미추적 비제외 파일 1415개의 경로+내용 SHA-256 집계를 대조했다. 기준 digest는 eb0cb85cc74b79be16445f0d3b12341d9a2e0aa123130f4a0634ecb7121c3172 이다. 보고서 작성 후에도 같은 집계를 확인한다. 소스·테스트·PLANS.md·기존 체크포인트는 그대로 보존한다.

이번 단계에서 현재 소스에 리팩터링을 적용하지 않았으므로 빌드·통합·Chrome·운영 DB 수용 검증을 새로 수행했다고 주장하지 않는다. 후속 실제 변경은 별도 작업 지시 후 위 gate를 충족해야 한다.

## 부록 A. 조사 파일 인벤토리

번호의 합계는 중복을 제거한 193개다. 기존 체크포인트 5개는 별도 참고 문서이며 아래 수에 포함하지 않았다. 바이너리 아이콘은 경로/manifest 역할을 확인한 지원 자산이다.

### 핵심 런타임 — 53개

- kds-ingress.cjs
- src/app/admin/(protected)/settings/pos/kds/KdsArrivalSoundForm.tsx
- src/app/admin/(protected)/settings/pos/kds/KdsCompletedTimeShrinkForm.tsx
- src/app/admin/(protected)/settings/pos/kds/KdsCompletionCountdownForm.tsx
- src/app/admin/(protected)/settings/pos/kds/KdsCookingForm.tsx
- src/app/admin/(protected)/settings/pos/kds/KdsOrderBundleForm.tsx
- src/app/admin/(protected)/settings/pos/kds/page.tsx
- src/app/api/admin/kds-accounts/route.ts
- src/app/api/admin/kds-arrival-sound/route.ts
- src/app/api/admin/kds-completed-time-shrink/route.ts
- src/app/api/admin/kds-completion-countdown/route.ts
- src/app/api/admin/kds-cooking/route.ts
- src/app/api/admin/kds-order-bundle/route.ts
- src/app/api/kds/table-order/route.ts
- src/app/api/kitchen/auth/change-pin/route.ts
- src/app/api/kitchen/auth/login/route.ts
- src/app/api/kitchen/auth/logout/route.ts
- src/app/api/kitchen/auth/staff/route.ts
- src/app/api/kitchen/auth/trust/route.ts
- src/app/api/kitchen/route.ts
- src/app/api/kitchen/tables/[sessionId]/complete/route.ts
- src/app/api/kitchen/tables/[sessionId]/start/route.ts
- src/app/api/kitchen/tasks/[taskId]/route.ts
- src/app/kitchen/KitchenClient.tsx
- src/app/kitchen/KitchenLogin.tsx
- src/app/kitchen/layout.tsx
- src/app/kitchen/page.tsx
- src/app/kitchen/useScreenWakeLock.ts
- src/app/tdkkds/kds.webmanifest/route.ts
- src/lib/kds-arrival-sound-setting.ts
- src/lib/kds-arrival-sound.ts
- src/lib/kds-auth-errors.ts
- src/lib/kds-auth.ts
- src/lib/kds-box-palette-server.ts
- src/lib/kds-box-palette.ts
- src/lib/kds-completed-time-shrink-setting.ts
- src/lib/kds-completion-countdown-setting.ts
- src/lib/kds-cooking-settings.ts
- src/lib/kds-device.ts
- src/lib/kds-login-limit.ts
- src/lib/kds-manifest.ts
- src/lib/kds-menu-config.ts
- src/lib/kds-model.ts
- src/lib/kds-network-server.ts
- src/lib/kds-network.ts
- src/lib/kds-order-bundle-setting.ts
- src/lib/kds-order-note.ts
- src/lib/kds-party-grouping.ts
- src/lib/kds-server.ts
- src/lib/kds-spicy-alert.ts
- src/lib/kds-table-order.ts
- src/lib/kds-task-display.ts
- src/lib/kds-totp.ts

### 공용 의존·연계 런타임(연결부 확인) — 70개

- next.config.ts
- server.cjs
- src/app/admin/(protected)/security/devices/TrustTokenManagement.tsx
- src/app/admin/admin.module.css
- src/app/admin/menus/page.tsx
- src/app/admin/staff/StaffManagement.tsx
- src/app/admin/staff/StaffModal.tsx
- src/app/admin/staff/StaffSecurityPasswordModal.tsx
- src/app/admin/staff/StaffToggle.tsx
- src/app/api/admin-center/login/route.ts
- src/app/api/admin-center/security/owner-password/route.ts
- src/app/api/admin-center/security/owners/route.ts
- src/app/api/admin-center/security/trust-tokens/route.ts
- src/app/api/admin-center/staff/[staffId]/route.ts
- src/app/api/admin-center/staff/[staffId]/security-password/route.ts
- src/app/api/admin-center/staff/[staffId]/terminate/route.ts
- src/app/api/admin-center/staff/route.ts
- src/app/api/admin-center/trust/initial-master/status/route.ts
- src/app/api/admin-center/trust/initialize/route.ts
- src/app/api/admin/menus/[menuId]/route.ts
- src/app/api/admin/menus/route.ts
- src/app/api/auth/login/route.ts
- src/app/api/hos/auth/login/route.ts
- src/app/api/pos/kitchen/route.ts
- src/app/api/program-trust/change-temporary-password/route.ts
- src/app/api/program-trust/master-recovery/register-initial/route.ts
- src/app/api/program-trust/master-recovery/register/route.ts
- src/app/api/program-trust/master-recovery/status/route.ts
- src/app/api/program-trust/pin/route.ts
- src/app/api/qr/staff-table-token/route.ts
- src/app/api/qr/table-orders/route.ts
- src/app/api/table-sessions/[sessionId]/copy-orders/route.ts
- src/app/api/table-sessions/[sessionId]/orders/route.ts
- src/app/api/table-sessions/[sessionId]/spiciness/route.ts
- src/app/globals.css
- src/app/hos/HosHome.tsx
- src/app/hos/HosQrPendingOrders.tsx
- src/app/layout.tsx
- src/app/pos/OrderSummaryPanel.tsx
- src/app/pos/PosKitchenAlertPanel.tsx
- src/app/pos/PosShell.tsx
- src/app/pos/admin/menus/MenuManagementClient.tsx
- src/app/qrorder/QrOrderHistory.tsx
- src/components/ProgramTrustGate.tsx
- src/db/index.ts
- src/db/schema.ts
- src/lib/admin-auth-limit.ts
- src/lib/admin-auth.ts
- src/lib/admin-login-limit.ts
- src/lib/admin-navigation.ts
- src/lib/api-response.ts
- src/lib/app-manifest.ts
- src/lib/auth.ts
- src/lib/employee-login-id.ts
- src/lib/host-access.ts
- src/lib/menu-components.ts
- src/lib/permissions.ts
- src/lib/pos-login-mode.ts
- src/lib/pos-menu-catalog.ts
- src/lib/pos-pot-spiciness.ts
- src/lib/pos-sound.ts
- src/lib/program-trust-routes.ts
- src/lib/program-trust.ts
- src/lib/qr-cooking-progress.ts
- src/lib/qr-menu-addon-model.ts
- src/lib/qr-menu-catalog.ts
- src/lib/qr-wait-pos-order.ts
- src/lib/staff-management-server.ts
- src/lib/staff-management.ts
- src/proxy.ts

### KDS 테스트·보조 파일 — 33개

- src/app/api/kitchen/auth/login/route.test.mjs
- src/lib/kds-addon-completion.test.mjs
- src/lib/kds-arrival-sound.test.mjs
- src/lib/kds-auth-errors.test.mjs
- src/lib/kds-box-palette.test.mjs
- src/lib/kds-device-ip-limit.test.mjs
- src/lib/kds-ingress.test.mjs
- src/lib/kds-login-limit.test.mjs
- src/lib/kds-model.test.mjs
- src/lib/kds-network.test.mjs
- src/lib/kds-order-note.test.mjs
- src/lib/kds-party-grouping.test.mjs
- src/lib/kds-pot-controls.test.mjs
- src/lib/kds-spicy-alert.test.mjs
- src/lib/kds-table-advance.test.mjs
- src/lib/kds-table-completion-cancel.test.mjs
- src/lib/kds-table-double-click.test.mjs
- src/lib/kds-task-completion-owner.test.mjs
- src/lib/kds-task-completion-window.test.mjs
- src/lib/kds-totp.test.mjs
- tests/kds-addon-completion.integration.mjs
- tests/kds-admin-menu-group.integration.mjs
- tests/kds-box-palettes.mjs
- tests/kds-completed-colors.mjs
- tests/kds-completion-policy.mjs
- tests/kds-current-protection.test.mjs
- tests/kds-one-pot-fixtures.mjs
- tests/kds-one-pot-policy.contract.test.mjs
- tests/kds-pot-controls.mjs
- tests/kds-real-tofu.mjs
- tests/kds-representative-policy.test.mjs
- tests/kds-table-controls.mjs
- tests/kds-tofu-diagnose.mjs

### 공유 테스트(참조 확인, 이번 실행 23개에 미포함) — 18개

- src/app/api/admin-center/security/owner-password/route.test.mjs
- src/app/api/admin-center/staff-security-password-route.test.mjs
- src/app/api/qr/staff-table-token/route.test.mjs
- src/lib/admin-access.test.mjs
- src/lib/admin-navigation.test.mjs
- src/lib/api-route-manifest.test.mjs
- src/lib/app-manifest.test.mjs
- src/lib/host-access.test.mjs
- src/lib/initial-owner-setup.test.mjs
- src/lib/program-trust-enrollment.test.mjs
- src/lib/program-trust.test.mjs
- src/lib/qr-cooking-progress.test.mjs
- src/lib/staff-update-route.test.mjs
- src/lib/table-spiciness.test.mjs
- tests/checkout-party-legacy.integration.mjs
- tests/promotion-admin-http.integration.mjs
- tests/promotion-orders.integration.mjs
- tests/visit-coupon.integration.mjs

### 배포/SQL 이력·정적 자산·운영 도구(미실행) — 19개

- db-migrations/20261020_kds_menu_visibility.sql
- db-migrations/20261020_kds_table_bulk_timer.sql
- db-migrations/20261020_kds_tablet_login.sql
- db-migrations/20261020_kds_v1.sql
- db-migrations/20261025_kds_table_order.sql
- db-migrations/20261026_kds_party_internal_order.sql
- db-migrations/20261027_kds_employee_pin.sql
- db-migrations/20261028_kds_https_devices_totp.sql
- db-migrations/20261031_kds_session_managed_device_id_production.sql
- db-migrations/20261031_kds_session_managed_device_id_test.sql
- deploy/KDS-HTTPS-DEPLOY.md
- deploy/KDS-LAN-DEVICE-EXEMPTION.md
- deploy/UNIFIED-POS-KDS-PATHS.md
- public/icons/tdk-kds-180.png
- public/icons/tdk-kds-192.png
- public/icons/tdk-kds-512.png
- public/icons/tdk-kds-maskable.svg
- public/kds.webmanifest
- scripts/check-kds-chrome-login.cjs

## 부록 B. 참고한 최근 체크포인트

- checkpoints/20261204-kds-stable-box-palettes.md
- checkpoints/20261204-kds-completion-timer-policy-separation.md
- checkpoints/20261204-kds-simple-addon-admin-group.md
- checkpoints/20261204-kds-representative-join-stage3.md
- checkpoints/20261204-kds-real-tofu-same-order.md

참고 기록과 현재 테스트/소스의 확인 수준을 구분했다. 본 문서 생성 이외의 작업은 수행하지 않았다.
