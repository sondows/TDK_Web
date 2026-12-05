# TDKKDS 테이블 내부 메뉴 행 중간 장식 제거

작성일: 2026-12-05

## 1. 실제 DOM·CSS 원인

src/app/kitchen/KitchenClient.tsx:1685의 data-kds-box-task div가 메뉴 행 전체 열을 가로질러 배경과 테두리를 그렸다.

~~~tsx
<div aria-hidden="true"
  className="pointer-events-none -z-10 rounded-lg border"
  style={{ ...palette.card, gridColumn: "1 / -1", gridRow: index + 1 }} />
~~~

Fragment 내부의 이 요소는 메뉴명 버튼과 상태 버튼 뒤에 놓인 장식용 그리드 요소다. 클릭 이벤트가 없고 pointer-events:none이다. 1px 테두리와 8px 라운드가 테이블 번호 영역까지 이어져 여러 메뉴 박스가 연결된 것처럼 보였다.

실제 그림자는 none, 내부 여백은 0px였다. 없는 그림자나 여백을 추가로 변경하지 않았다. 별도 CSS 파일 변경은 필요하지 않았다.

## 2. 최소 수정

제품 코드 변경은 KitchenClient.tsx의 두 스타일 위치뿐이다.

1. data-kds-box-task div:
   - palette.card 배경/테두리색 spread 제거.
   - rounded-lg와 border 클래스 제거.
   - aria-hidden, pointer-events-none, -z-10, 진단 속성 및 gridColumn/gridRow는 유지.
   - DOM 자체를 삭제하거나 레이아웃·이벤트 구조를 바꾸지 않았다.
2. .kds-task-row 그리드:
   - 기존 스타일에 rowGap:6만 지정.
   - 기존 gap-2가 제공하는 가로 간격 8px는 유지.
   - 카드 내부 전체의 필요한 p-2 여백과 카드 색상은 유지.

메뉴명·상태 버튼의 className/style/onClick/disabled와 텍스트 구성은 수정하지 않았다. 최상위 CARD_PALETTES[cardIndex % CARD_PALETTES.length] 색상 계산, 카드 외곽 배경·테두리, 정렬, 대표/첨가 및 타이머 코드도 변경하지 않았다.

## 3. 수정 파일

- src/app/kitchen/KitchenClient.tsx: 위 두 스타일 위치.
- tests/kds-box-palettes.mjs: 장식 투명 처리에 맞게 기존 색상 검사를 갱신하고 전후 크기 비교·간격·클릭 대상·단일/복수 메뉴·상태별 UI 검증 추가.
- PLANS.md: 단계 기록.
- 본 체크포인트.

기존 단위 테스트 파일, 서버·API·DB·인증 코드 및 CSS 파일은 수정하지 않았다.

## 4. Chrome 전후 비교

실제 KitchenClient와 프로젝트 CSS를 Chrome에서 렌더링했다. 메모리 API fixture를 사용했으며 실제 서비스 로그인·DB 주문 변경은 하지 않았다.

실행:
- 수정 전: node tests/kds-box-palettes.mjs --row-before
- 수정 후/최종 빌드 CSS: node tests/kds-box-palettes.mjs

모두 종료 코드 0. 수정 전 캡처와 JSON 수치를 저장한 뒤 동일 조건으로 비교했다.

| 항목 | 수정 전 | 수정 후 |
|---|---|---|
| 중간 장식 배경 | 청색/보라색 밝은 배경 | transparent |
| 중간 장식 테두리 | 1px | 0px |
| 중간 장식 라운드 | 8px | 0px |
| 중간 장식 그림자·padding | none / 0px | 동일 |
| 행 세로 간격 | 8px | 6px |
| 메뉴–상태 가로 간격 | 8px | 동일 |
| 메뉴명 버튼 | 766×64px, 테두리 2px | 동일 |
| 상태 버튼 | 112×64px, 테두리 1px | 동일 |
| 세 행을 감싸는 테이블 번호 높이 | 208px | 204px |

두 버튼의 x좌표·폭·높이·배경·테두리·라운드·그림자·폰트 크기/굵기·padding이 모든 카드의 모든 행에서 같음을 assertion으로 확인했다. 각 버튼 중심점에 elementFromPoint를 적용해 해당 버튼이 실제 클릭 대상임도 확인했다. y좌표는 의도한 행 간격 축소만큼 뒤 행이 위로 이동한다.

테이블 번호의 위쪽 경계가 첫 메뉴와 맞고, 높이가 마지막 메뉴 아래까지 정확히 이어지는지 측정했다. 메뉴 1개에서는 테이블 번호 높이가 메뉴 높이와 같았다.

청색·보라색 카드 모두에서 메뉴 1개/3개, 대기중·조리중·완료중·조리완료 레이아웃이 통과했다. 완료중은 3 표시를 유지할 수 있는 격리 상태 fixture로 배치만 검사했으며 실제 완료 API/타이머 실행을 통과했다고 집계하지 않는다.

기존 카드 순서 검증도 통과했다:
- 주방 9→5→10: 청색·보라색·청색.
- 매장 5→10→9: 각 표시 순서로 청색·보라색·청색.
- 첫 카드 제거 후 5→10: 청색·보라색.
- 카드 내부 메뉴 팔레트 일치 및 조리중 찌개/계란말이 진한 배경 유지.

전후 화면을 직접 확인했다. 메뉴와 상태 버튼의 각 테두리는 남고, 가로로 연결하던 행 테두리만 제거됐다.

## 5. 캡처와 측정 기록

- .codex-backups/kds-menu-row-before.png
- .codex-backups/kds-menu-row-after.png
- .codex-backups/kds-menu-row-single.png
- .codex-backups/kds-menu-row-states.png
- .codex-backups/kds-menu-row-before.json
- .codex-backups/kds-menu-row-after.json

이번 실행은 전후 측정 비교까지 모두 수행했다. 향후 before JSON이 없는 환경에서도 현재 레이아웃 검사는 실행하며, 역사적 버튼 크기/스타일 비교만 미실행으로 명시하도록 했다.

## 6. 품질 검사

| 검사 | 실제 결과 |
|---|---|
| Chrome 전후·상태·간격·클릭 대상 | PASS |
| KDS 단위 전체 | 23개 파일, 등록 211 / PASS 198 / FAIL 0 / SKIP 2 / TODO 11 |
| TypeScript | npx.cmd tsc --noEmit --incremental false, 종료 0 |
| 변경 파일 ESLint | KitchenClient.tsx 및 tests/kds-box-palettes.mjs, 종료 0, 경고 없음 |
| git diff --check | 종료 0 |
| 프로덕션 빌드 | npm.cmd run build, 종료 0 |

테스트 집계는 직전과 동일하며 SKIP/TODO는 PASS에 포함하지 않았다.

빌드는 컴파일 11.2초, 내부 TypeScript 5.6초, 정적 페이지 142개까지 완료했다. 기존 menu-image-storage.ts 18·34행의 동적 filesystem 추적 경고 2건만 있으며 새 빌드 경고는 없다.

## 7. 보존과 미검증

허용한 변경 대상과 새 체크포인트를 제외한 기존 프로젝트 파일 1416개의 경로+내용 집계 해시가 작업 전후 동일했다:
c19861c9fbc2b258bf5870608215e50fe4357751bf0972af7c2a58400a9dd309.

KitchenClient.tsx는 작업 시작 내용에서 위 두 위치의 스타일만 변경한 예상 전체 파일과 해시가 일치했다:
b049d11a7e70f0f7c0e58cef12333ea3019178141bacb6723e190394b82cf231.

따라서 메뉴명/상태 버튼의 이벤트 처리와 상태 전환·색상 계산·조리 함수 본문을 포함한 다른 코드는 보존됐다. 기존 미커밋·미추적 변경사항 및 B06 테스트도 덮어쓰지 않았다.

실제 매장 기기, 실서비스 로그인/API/DB 통합, 실제 3초 취소 및 60초 경계의 재측정은 미실행이다. 이번 작업은 화면 스타일 변경이며 해당 로직은 수정하지 않았고 관련 단위 회귀는 통과했다.

운영 DB 접근·변경, 스키마 변경, Git 커밋·푸시·NAS 배포는 하지 않았다.
