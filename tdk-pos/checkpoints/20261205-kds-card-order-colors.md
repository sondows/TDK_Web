# TDKKDS 최종 테이블 카드 순서 교대 색상

작성일: 2026-12-05

## 1. 적용 결과

PASS. 최종 정렬·필터링을 마친 visibleForRender 목록의 카드 인덱스로 색상을 결정한다.

KitchenClient의 최상위 카드 렌더링:
~~~tsx
visibleForRender.map((party, cardIndex) => {
  const palette = CARD_PALETTES[cardIndex % CARD_PALETTES.length];
~~~

팔레트는 카드당 한 번만 계산한다. 외곽 section, 내부 테이블 행, 모든 메뉴 배경과 조리중 메뉴가 같은 palette를 공유한다. 메뉴/task/조리 행의 index는 색상 계산에 사용하지 않는다.

첫 카드는 청색, 두 번째는 보라색, 세 번째는 청색이다. 앞 카드 제거·재정렬로 위치가 바뀌면 색상도 바뀌는 것이 정상이다. 주방과 매장은 각자의 최종 표시 순서로 계산한다.

기존 CARD_PALETTES의 밝은 배경/테두리와 진한 조리중 청색·보라색 값을 그대로 재사용했다. 완료 회색·완료중 보라색/흰색·추가 메뉴 가운데 점·시간 계산·버튼 크기는 변경하지 않았다.

## 2. 수정 파일과 정리

- src/app/kitchen/KitchenClient.tsx: 번호 홀짝 helper import 및 중립 fallback 제거. 최상위 visibleForRender.map에서 cardIndex로 palette를 한 번 계산하고 내부에서 재사용.
- src/lib/kds-box-palette.ts: 더 이상 호출하지 않는 테이블 번호 홀짝 함수가 담긴 파일 삭제. 다른 호출처가 없음을 확인했다.
- src/lib/kds-box-palette.test.mjs: 기존 테이블 번호 고정 테스트를 최종 카드 순서 보호 테스트로 갱신. 제품 TSX의 실제 팔레트 표현식과 선언 범위를 읽어 검사한다. 기존 GET 무색상 배정/잠금 보호 테스트는 유지.
- tests/kds-box-palettes.mjs: DB를 변경하는 기존 색상 통합 시나리오를 격리 화면 검증으로 대체. 기존 export 진입점은 유지하며 node tests/kds-box-palettes.mjs로 단독 실행할 수 있다.
- PLANS.md 및 본 체크포인트.

서버·API·DB 코드는 이번 작업에서 수정하지 않았다. 앞 단계에서 추가된 API tableNo 정보도 그대로 보존했지만 색상 기준으로는 사용하지 않는다. system_settings 기반 저장·counter·잠금은 다시 도입하지 않았다. 새로운 제품 색상 관리 모듈·DB 필드·API를 만들지 않았다.

## 3. Chrome 실제 렌더링 검증

명령: node tests/kds-box-palettes.mjs
최종 종료 코드 0.

DB 변경 금지 조건을 지키기 위해 실제 KitchenClient를 메모리 fixture API 응답과 함께 Chrome에서 렌더링했다. 실제 제품 React 컴포넌트 및 기존 프로젝트 CSS를 사용하고, 테스트 안에서 next/navigation router만 대체했다. 정렬·필터·탭 전환·주기적 조회·메뉴 렌더링은 제품 코드를 실행한다.

격리 데이터에는 카드마다 찌개 조리중·계란말이 조리중·두부추가 대기중 3개 메뉴가 있다.

| 검증 | 실제 순서와 결과 |
|---|---|
| 주방 3개 카드 | 9 청색 → 5 보라색 → 10 청색 |
| 카드 내부 일치 | 카드 배경·세 메뉴 행은 같은 밝은 팔레트, 찌개/계란말이는 같은 진한 조리중 배경 |
| 매장 3개 카드 | 5 청색 → 10 보라색 → 9 청색 |
| 주방 복귀 | 9 청색 → 5 보라색 → 10 청색 |
| 첫 9번 카드 제거 | 주기적 조회 후 5 청색 → 10 보라색 |
| 제거 후 매장 | 5 청색 → 10 보라색 |

계산 스타일을 측정하고 캡처도 확인했다.
- .codex-backups/kds-card-order-kitchen.png
- .codex-backups/kds-card-order-store.png
- .codex-backups/kds-card-order-front-removed.png

초기 제한 환경에서는 DevTools Runtime.enable 통신이 timeout이었다. 제품 변경 없이 로컬 Chrome 통신이 가능한 실행 권한으로 재실행한 뒤 모든 검증이 통과했다.

이 검증은 실제 제품 컴포넌트의 Chrome 화면 검증이며 실서비스 로그인·실제 DB/API 통합 검증은 아니다. 실제 DB 연결·주문 생성·변경은 하지 않았다. 화면에서 첫 카드를 제거하는 테스트도 메모리 응답만 변경했다.

## 4. 단위 및 품질 검사

- KDS 전체: 기존과 같은 23개 파일, 등록 211 / PASS 198 / FAIL 0 / SKIP 2 / TODO 11.
- 색상 보호 테스트 6건: 최종 순서 교대, 번호/이름/포장과 무관, 앞·중간 제거 후 재교대, 주방/매장 각 순서, 카드당 단일 palette 공유, 기존 GET 무저장 경로.
- TypeScript: npx.cmd tsc --noEmit --incremental false, 종료 0.
- 변경 파일 ESLint: KitchenClient.tsx, kds-box-palette.test.mjs, tests/kds-box-palettes.mjs 모두 종료 0, 경고 없음.
- git diff --check: 종료 0.
- 프로덕션 빌드는 이번 요청의 검사 항목이 아니므로 새로 실행하지 않았다. Chrome은 기존 빌드의 CSS와 현재 소스의 실제 컴포넌트를 사용했다. 팔레트 계산 변경으로 새 CSS 클래스가 필요하지 않다.

SKIP/TODO는 PASS에 합산하거나 수정하지 않았다.

## 5. 보존과 미검증

변경 대상과 새 체크포인트를 제외한 기존 프로젝트 파일 1414개의 경로+내용 SHA-256이 작업 전후 동일했다:
a1b29d4f5a722b8f49d5c89484c9e733aa8c501bc5fdf8b34534928df2cff556.

기존 KDS 조리·완료·대표/첨가·묶음·타이머, POS·ADM·QR 및 미커밋/미추적 작업을 보존했다. B06 테스트도 변경하지 않았다. 이번 작업의 제품 수정은 클라이언트 색상 선택과 사용하지 않는 기존 색상 함수 제거뿐이다.

실서비스/실제 기기, 3초 취소 및 60초 경계의 실동작 재검증, 프로덕션 빌드는 미실행이다. 조리 및 타이머 로직은 변경하지 않았고 관련 KDS 단위 회귀는 위와 같이 통과했다.

Git 커밋·푸시·NAS 배포는 하지 않았다.
