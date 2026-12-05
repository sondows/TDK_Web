# TDKKDS 물리 테이블 번호 홀짝 색상 적용 및 팔레트 저장 제거

작성일: 2026-12-05

## 1. 결과와 기존 원인

PASS. 색상 기준을 조리 박스별 영속 ordinal에서 실제 물리 테이블 표시 번호로 변경했다.

기존에는 같은 테이블의 대표 찌개와 독립 계란말이가 각각 별도 박스로 배정됐다. 예를 들어 기존 9번의 task 2451·2452는 ordinal 53·54를 받아 서로 다른 색이었다. 이는 기존 박스별 정책의 결과이며 새 테이블별 정책에 맞지 않았다.

새 정책:
- 물리 표시 번호 홀수 → 기존 청색.
- 물리 표시 번호 짝수 → 기존 보라색.
- 같은 테이블의 찌개·SOLO·독립 ADDON·종속 첨가 및 서로 다른 회차/주문은 동일한 계열.
- 5번과 9번처럼 같은 홀짝 테이블이 나란히 같은 색이어도 정상이다.
- 배열 위치·task ID·order ID·session ID·기존 ordinal은 사용하지 않는다.

## 2. 실제 테이블 번호 경로와 순수 함수

dining_tables.table_no는 varchar(20)이며 내부 table_id와 별개다. 기존 listKdsTasks SQL은 이미 dt.table_no AS tableNo를 조회한다.

src/lib/kds-server.ts의 KdsViewTask에 tableNo: string | null을 전달하도록 했다. DINE_IN은 실제 task.tableNo, 포장은 null이다. 기존 label 표시와 그 fallback은 변경하지 않았다. 색상은 label fallback이나 tableId로 계산하지 않는다.

src/lib/kds-box-palette.ts의 kdsTablePaletteIndex는 DB와 브라우저 저장소를 사용하지 않는 순수 함수다.
- DINE_IN이고 tableNo가 문자열인 경우만 검사.
- 공백 제거 후 숫자 문자열 전체를 검증.
- 양의 안전 정수만 인정.
- 홀수는 기존 청색 배열 index 0, 짝수는 보라색 index 1.
- 비숫자 이름, 누락, 0/음수/소수/과대 번호, 포장은 null로 구분.

숫자 외 테이블명과 포장은 홀짝에 억지로 넣지 않고 중립 slate 스타일을 사용한다. 실제 비숫자 테스트 테이블의 밝은 배경과 조리중 중립 배경도 Chrome에서 검증했다.

## 3. 화면 적용과 유지한 디자인

KitchenClient의 외곽 카드와 각 테이블 행, 모든 메뉴의 조리중 배경이 같은 tablePalette 함수를 사용한다. 메뉴별 ordinal 계산은 제거했다. 한 테이블 안의 모든 메뉴가 같은 테이블 번호를 기준으로 선택된다.

기존 청색·보라색 값은 변경하지 않았다.

| 용도 | 청색 | 보라색 |
|---|---|---|
| 밝은 배경 | #EEF5FF | #F6EEFF |
| 밝은 테두리 | #C9DBFF | #DECDFB |
| 조리중 배경 | #2563EB | #7C3AED |
| 조리중 테두리 | #1D4ED8 | #6D28D9 |

비숫자/포장의 중립 스타일은 기존 slate 계열 #F8FAFC/#CBD5E1, 조리중 #475569/#334155다.

기존 메뉴·상태 버튼 크기, 완료중 보라색/흰색, 완료 회색 토큰, 완료 후 경과시간 ON/OFF, 추가 메뉴 가운데 점, 조리·취소·타이머 처리 코드는 유지했다. 직전 작업의 개별 행 1px 테두리도 유지했다.

## 4. 제거한 저장·잠금 경로

- src/lib/kds-box-palette.ts의 allocateKdsBoxPalettes, ordinal/counter/별칭 상수·타입을 제거하고 순수 테이블 색상 함수로 대체.
- src/lib/kds-box-palette-server.ts 삭제. getKdsBoxPalettes와 색상 전용 connection·transaction·counter upsert/FOR UPDATE·별칭 조회/저장·오래된 팔레트 삭제 경로가 제거됐다.
- src/app/api/kitchen/route.ts의 해당 import 및 배정 호출 삭제. tasks를 그대로 반환한다.
- KdsViewTask와 GET 응답에서 displayBoxId/displayPaletteOrdinal/displayCardPaletteOrdinal 제거.
- KitchenClient의 해당 필드와 data-kds-box-ordinal 의존 제거. 테스트용 data-kds-box-task 선택자는 유지하고 실제 tableNo 속성으로 진단한다.
- tests/kds-addon-completion.integration.mjs 정리 단계의 색상 counter 잠금과 팔레트 DELETE도 제거했다.

src·scripts·tests 전체 검색에서 실행 코드의 과거 함수 호출과 필드 소비자가 남지 않았음을 확인했다. 남은 문자열은 기존 데이터 보존을 검증하는 테스트의 읽기 전용 SELECT와 없어진 필드가 응답에 없는지 확인하는 assertion뿐이다.

일반 KDS 동기화, 완료 확정, 인증, 공용 설정 조회, 조리 그룹/상태용 transaction·잠금은 유지했다. system_settings의 다른 용도, DB 테이블·컬럼·스키마는 변경하지 않았다.

## 5. 기존 DB 기록 보호

TDK_POS_TEST 환경값과 /api/db-test의 실제 DB명을 확인한 기존 격리 runner를 사용했다. 운영 DB에 접근하지 않았다.

실제 Chrome 색상 실행 전후 기존 팔레트 기록 및 counter 총 4행의 키·JSON 문자열·값이 모두 동일했다. 여러 신규 메뉴·회차 생성, 대표 교체, 두 세션 동시 8회 GET 후에도 값이 바뀌지 않았다. 새 팔레트 행 생성과 counter 증가도 없었다.

과거 기록을 일괄 삭제하거나 초기화하는 SQL은 실행하지 않았다. 더 이상 읽지 않는 기존 기록도 남겨뒀다. 실제 fixture 정리에서도 팔레트 데이터를 지우지 않는다.

## 6. 수정 파일과 회귀 보호

제품:
- src/lib/kds-box-palette.ts: 순수 kdsTablePaletteIndex.
- src/lib/kds-box-palette-server.ts: 불필요해진 색상 저장 모듈 삭제.
- src/lib/kds-server.ts: 반환 타입의 기존 색상 메타데이터 제거 및 tableNo 전달만 변경.
- src/app/api/kitchen/route.ts: 배정 호출 제거 및 tasks 직접 반환.
- src/app/kitchen/KitchenClient.tsx: 외곽/테이블/메뉴 공통 테이블 색상.

테스트:
- src/lib/kds-box-palette.test.mjs: 기존 5개 ordinal 테스트를 새 정책의 6개 보호 테스트로 대체했다. 번호 1~6·9~12, 비숫자·포장·내부 ID fallback 금지, 같은 테이블의 상태/대표/회차, 앞·중간 제거/순서, GET 무배정·무색상 transaction을 검증한다.
- tests/kds-box-palettes.mjs: 테이블 기준 DB/Chrome 시나리오로 대체. 원래 보호하던 삭제·추가·정렬·대표 교체·종속 합류·주방/매장·다른 프로필·동시 조회를 유지했다.
- tests/kds-addon-completion.integration.mjs: 지정된 물리 테이블에 격리 회차를 만드는 fixture 옵션과 색상 전용 정리 제거. 기존 주문은 fixture로 사용하지 않는다.

PLANS.md 및 본 체크포인트도 작성했다. 진행 중인 B06 테스트 파일과 조리 그룹화·상태 전환 함수는 수정하지 않았다.

## 7. 실제 Chrome 검증

명령: node tests/kds-addon-completion.integration.mjs --box-palettes
최종 종료 코드 0, fixture 정리 및 임시 묶음 설정 복원 PASS.

최종 실행의 격리 task:
- 5번 2527, 7번 2528: 모두 청색.
- 9번 대표 찌개 2529→2530, 계란말이 2531, 독립 두부추가 2534: 모두 청색.
- 10번 찌개 2532, 계란말이 2533, 독립 두부추가 2535: 모두 보라색.
- 9번 신규 독립 메뉴 2536 및 종속 첨가 2537도 같은 테이블 계열 유지.
- 9번 새 격리 회차의 메뉴 2538도 청색. 번호 대신 회차를 쓰지 않음을 확인했다.

시나리오 결과:
- 대기중 밝은 배경·테두리 및 외곽 카드 색, 조리중 찌개/SOLO 배경·흰 글자 PASS.
- 독립 단순 ADDON은 기존 정책대로 대기→3초 완료를 유지하며 테이블 계열은 동일했다.
- 실제 3초 완료 요청·취소·재요청, 완료된 회색 메뉴와 숫자·문구 토큰 유지 PASS.
- 앞·중간 격리 주문 완료 및 회차 종료로 표시에서 제거한 후 9·10번 색 유지 PASS.
- 같은 테이블 메뉴 추가·부분 완료·종속 첨가 합류·대표 교체 PASS.
- 격리 회차 정렬 변경·새로고침 PASS.
- 주방→매장→주방 동일 색 PASS.
- 별도 쿠키·독립 Chrome 프로필과 동시 8개 GET의 tableNo 및 색 일치 PASS.
- 비숫자 테스트 테이블의 대기·조리중 중립 스타일 PASS.
- 기존 palette/counter DB 행 불변 PASS.

재현용 테스트 보정:
- 기존 5번 물리 테이블에 다른 테스트 주문이 남아 있어 한 격리 메뉴 완료만으로 전체 테이블이 사라진다고 가정한 초기 테스트가 실패했다. 기존 주문은 그대로 두고 격리 회차만 종료해 제거를 확인하도록 보정했다.
- 완료 항목은 기존 정책에 따라 즉시 숨겨지거나 회색으로 남을 수 있으므로 두 표시를 허용하되 실제 DB DONE을 반드시 검증했다.
- Chrome이 slate-400을 LAB로 반환하므로 회색 RGB 문자열을 하드코딩하지 않고 실제 기존 토큰과 비교했다.
- 이 과정에서 제품의 조리·완료·타이머 로직은 수정하지 않았다. 실패한 모든 실행도 fixture 정리를 완료했다.

캡처:
- .codex-backups/kds-table-parity-waiting.png
- .codex-backups/kds-table-parity-cooking.png
- .codex-backups/kds-table-parity-store.png

## 8. 완료 표시 기존 정책 추가 회귀

명령: node tests/kds-addon-completion.integration.mjs --completion-policy
종료 코드 0, fixture 정리 PASS.

실제 Chrome 주방·매장·각 새로고침에서 다음이 통과했다.
- 단순 ADDON 및 일반 SOLO의 완료 후 경과시간 OFF/ON.
- 대표 완료 시간 OFF·종속 ON 조합.
- ADDON 취소와 대표 시작·되돌리기·완료.
- 완료 시각 및 DONE 상태 보존.

이번 색상 변경은 ADM 설정이나 기존 3초·60초 계산을 변경하지 않았다.

## 9. 단위·품질 검사

| 검사 | 실제 결과 |
|---|---|
| KDS 전체 node:test | 23개 파일, 등록 211 / PASS 198 / FAIL 0 / SKIP 2 / TODO 11 |
| 팔레트 보호 단위 | 6 PASS |
| TypeScript | npx.cmd tsc --noEmit --incremental false, 종료 0 |
| 제품/테스트 변경 파일 ESLint | 종료 0, 경고 없음 |
| 최종 helper ESLint | 보정 후 종료 0 |
| git diff --check | 종료 0 |
| 프로덕션 빌드 | npm.cmd run build, 종료 0 |

기준 197 PASS보다 1건 늘었다. 기존 ordinal 5개를 새 정책 보호 6개로 대체했으며 SKIP 2/TODO 11은 변경하거나 PASS로 계산하지 않았다.

빌드는 컴파일 29.6초, 내부 TypeScript 9.4초, 정적 페이지 142개까지 완료했다. 기존 menu-image-storage.ts 18·34행의 동적 filesystem 추적 경고 2건만 남았으며 새 빌드 경고는 없었다. Node 테스트의 기존 experimental type stripping/module type 안내는 제품 경고가 아니다.

## 10. 기존 작업 보존과 미검증

이번 변경 대상과 새 체크포인트를 제외한 기존 프로젝트 파일 1410개의 경로+내용 SHA-256이 작업 전후와 빌드 후 동일했다:
c43e02f633a660956694b1322f468884af8c656dc8be46c4e8c217bc72761ae1.

kds-server.ts의 변경도 기존 반환 타입 메타데이터와 tableNo 전달만으로 원본을 재구성해 작업 시작 내용과 일치하는지 확인했다. 나머지 조리 서버 본문은 변경하지 않았다. A01/A02/A03, 기존 POS·ADM·KDS 수정, 미추적 파일, B06 관련 테스트는 보존했다.

실제 운영 기기·장기간 부하·프로세스 재시작, 포장 주문의 Chrome 화면 및 이번 작업에서 실제 60초를 기다린 경계 측정은 미실행이다. 포장 중립 판정은 단위 테스트로 검증했고 경과시간 ON/OFF는 위 실제 Chrome 회귀로 확인했다.

운영 DB 접근, DB 스키마 변경, Git 커밋·푸시, NAS 배포는 하지 않았다.
