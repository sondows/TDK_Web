# TDKKDS 코드 정리 B05 색상 중복 재조사

작성일: 2026-12-05

## 조사 범위와 변경 여부

- 기존 `20261204-kds-code-cleanup-analysis.md`의 B05 후보와 현재 실행 소스를 비교했다.
- 조사 대상은 KDS `KitchenClient.tsx`, POS `PosKitchenAlertPanel.tsx`, 색상 테스트·스타일 및 구형 팔레트 참조다.
- 이번 작업에서 애플리케이션 소스, CSS, 테스트, DB는 수정하지 않았다. 새 검토 체크포인트만 작성했다.
- 기존 작업 트리에 KDS/POS/ADM 및 테스트의 미커밋·미추적 변경이 다수 있어 그대로 보존했다. 색상 조사 파일의 기존 상태도 덮어쓰지 않았다.

## 기존 B05 분석과 현재 정책

기존 분석은 `KitchenClient.tsx`의 `CARD_PALETTES`와 POS 알림의 `COLORS`에서 청색·보라색 값이 반복된다고 지적했다. 당시 기록에는 KDS 안정 ordinal 배정과 POS 자체 순서 정책이 비교되어 있었다.

이후 KDS는 영속 ordinal·테이블 번호 홀짝 정책에서 화면 순서 기반 교대 표시로 바뀌었다. 현재 `KitchenClient.tsx:1611-1613`은 `visibleForRender`를 순회하며 `cardIndex % CARD_PALETTES.length`로 팔레트를 고르고, 같은 `party` 외곽 section의 내부 테이블 행과 메뉴에 그 팔레트를 전달한다. 따라서 코드의 실제 배정 단위는 최종 표시 `party` section이다. 하나의 `party`에 물리 테이블이 여러 개 있으면 내부 테이블들도 같은 팔레트를 공유한다. 매장 탭에서도 해당 화면의 `visibleForRender` 순서로 계산한다.

팔레트 값은 다음과 같다.

| 용도 | 청색 | 보라색 |
|---|---|---|
| 카드 배경 | `#EEF5FF` | `#F6EEFF` |
| 카드 테두리 | `#C9DBFF` | `#DECDFB` |
| 조리중 배경 | `#2563EB` | `#7C3AED` |
| 조리중 테두리 | `#1D4ED8` | `#6D28D9` |

대기·완료 상태는 팔레트와 별도의 상태별 스타일 분기다. KDS는 조리중 메뉴에 `palette.cooking` 인라인 스타일을 적용하고, 대기중은 기본 흰 배경을 사용한다. 완료 상태는 `text-slate-400` 및 회색 배경·테두리를 적용한다. 완료 카운트 숫자와 문구는 완료 전용 색상 처리를 유지한다(`KitchenClient.tsx:1637-1672`, `1726-1740`).

## 실제 KDS와 POS 알림 구현 비교

| 항목 | KDS | POS 주방 알림 |
|---|---|---|
| 팔레트 선언 | `src/app/kitchen/KitchenClient.tsx:27-30`, `CARD_PALETTES` | `src/app/pos/PosKitchenAlertPanel.tsx:21-24`, `COLORS` |
| 순서 산정 | 최종 렌더 `visibleForRender`의 party index (`:1611-1613`) | preparing party를 펼칠 때의 원래 party index (`PosKitchenAlertPanel.tsx:85-93`)를 각 테이블 카드에 저장 |
| 최종 정렬과의 관계 | 표시 순서로 색상을 바로 산정 | 이후 `sortKdsTableGroups` 및 `sortKdsPartyMembers`로 카드 순서를 바꿔도 저장한 `paletteIndex`를 사용 (`:92`, `:266`) |
| 배정 단위 | 외곽 party section. 내부 테이블/행은 그 palette를 공유 | 개별 테이블 카드. 같은 party에 속한 테이블은 동일한 원래 party index를 공유 |
| 대기 상태 | 카드 틴트 위의 흰색 메뉴 버튼 | 카드 틴트 위의 반투명 흰색 메뉴 행 |
| 조리중 상태 | 팔레트의 인라인 배경·테두리, 메뉴 글자 흰색 | 팔레트 Tailwind 클래스와 `cookingText` 적용 |
| 완료 상태 | 상태·메뉴별 KDS 완료 표시 정책 | `border-slate-200 bg-slate-100/80 text-slate-400`, 메뉴·숫자도 별도 회색 처리 (`:301-310`) |

두 화면은 네 색상값을 정확히 재사용하지만 색상 배정 규칙과 적용 단위가 같지 않다. 특히 POS는 정렬 전 party 순위를 보존하므로 표시 순서가 바뀌어도 반드시 청색·보라색으로 다시 교대하지 않는다. 상태 표현도 서로 다른 렌더 방식과 레이아웃에 맞춰 분리돼 있다. 두 화면 모두 조리중은 해당 카드의 청색/보라색을 쓰고 완료는 회색으로 약화한다는 수준의 시각적 유사성은 있지만, 같은 상태 스타일 구현은 아니다.

## 후보별 분류 및 정리 필요성

| 후보 | 현재 위치 | 중복 여부 | 정리 효과 | 위험도 | 권장 |
|---|---|---|---|---|---|
| 팔레트 값 | `KitchenClient.tsx:27-30`, `PosKitchenAlertPanel.tsx:21-24` | **유형 B에 가까움.** 네 색상값은 동일하지만 선언 형식·소비 방식이 다름 | 토큰 오탈자·색상 불일치 예방. 현재 실제 값은 일치하며 반복은 두 배열의 4개 값뿐 | 낮음~중간. 공통 토큰을 추가하면 두 client component와 AST 기반 KDS 보호 테스트를 함께 조정해야 하고, Tailwind 클래스는 정적으로 유지해야 함 | 정리 보류 |
| 색상 계산 | KDS `:1611-1613`; POS `PosKitchenAlertPanel.tsx:85-93,266` | **유형 B.** 둘 다 짝수/홀수 순환은 하지만 index의 출처·정렬 시점·배정 단위가 다름 | 단순 계산 공통화 효과가 작음 | 중간. 공유 함수가 서로 다른 정책을 하나로 오인하게 만들 수 있음 | 정리 보류 |
| 상태별 스타일 | KDS `:1637-1672,1688-1740`; POS `:301-310` | **유형 B.** 완료 회색/조리중 강조 의도는 유사하나 표시 상태와 요소별 스타일 차이가 큼 | 공통화 효과가 낮고 화면별 수정 비용을 줄인다는 근거가 부족함 | 중간. KDS 완료 카운트다운·완료중 우선색과 POS 미니 패널 글자 대비 회귀 가능성 | 정리 보류 |
| 구형 팔레트 관리 코드 | `src/lib` 및 API 참조 검색 | 실행 코드에서 찾지 못함. 구형 allocator/server·ordinal 필드·고정 번호 함수 참조 없음 | 없음 | 삭제 대상으로 삼을 실행 코드가 없음 | 정리 불필요 |

### 검색 결과와 과거 잔존물

- `src`, `tests`, `scripts`에서 `allocateKdsBoxPalettes`, `getKdsBoxPalettes`, `kdsTablePaletteIndex`, `displayBoxId`, `displayPaletteOrdinal`, `displayCardPaletteOrdinal`, `kds_box_palette`의 실행 코드 참조를 찾지 못했다.
- `src/lib/kds-box-palette.test.mjs`는 파일명이 과거 명칭을 유지하지만 현재 카드 순서 정책을 보호하는 테스트다. `CARD_PALETTES[cardIndex % CARD_PALETTES.length]`를 확인하므로 사용되지 않는 과거 allocator 코드로 분류하면 안 된다.
- 이전 색상 정책 체크포인트는 변경 이력 자료로 남아 있다. 문서의 구형 설명은 실행 코드 잔존으로 보지 않았다.
- 기존 `system_settings` 팔레트 기록이 DB에 남아 있는지는 조회하지 않았다. 이번 작업은 읽기 전용 소스 조사이며 DB 접속·변경은 범위 밖이다. 코드에서 해당 키를 읽거나 쓸 경로는 검색되지 않았다.
- 색상 전용 CSS 토큰은 찾지 못했다. KDS 팔레트는 인라인 style 객체이고 POS는 정적 Tailwind 클래스 문자열을 사용한다. 전역 CSS의 KDS 선택자는 행 크기·레이아웃 보정용이며 팔레트 선택 기능을 하지 않는다.

## 최종 권장

**B05 정리 보류 권장**

현재 중복은 색상값 네 개의 반복이며 실제 값이 이미 일치한다. 반면 화면 순서·정렬·색상 적용 단위는 서로 다른 정책이다. 공통 팔레트 배열이나 선택 함수를 만들면 작은 값 중복을 줄이는 대신 두 화면의 독립 정책을 감추고, 기존 Tailwind 클래스와 제품 소스를 검사하는 KDS 테스트까지 수정할 가능성이 있다. 이번 코드 정리 효과보다 구조·회귀 비용이 크다고 판단한다.

향후 색상값 불일치가 실제로 발생하거나 세 번째 화면이 같은 토큰을 소비하게 되면, **색상 선택 정책은 각자 유지하고 색상 원시값만 공유하는 방안**을 별도 검토한다. 그때는 Tailwind 클래스가 빌드에서 정적으로 추출되는지, KDS inline computed style과 POS 알림 스타일이 기존 픽셀값으로 유지되는지 보호 테스트로 확인해야 한다.

또한 업무 요구가 “물리 테이블마다 화면 최종 순서의 고유 팔레트”라면, 현재 KDS가 party section 단위로 색상을 계산한다는 위 관찰을 먼저 제품 정책 담당자가 확인해야 한다. 이번 B05 조사에서는 그 동작을 수정하거나 정책 결정을 대신하지 않았다.

## 추후 수정 시 검증 항목

1. 주방·매장 각각에서 최종 표시 순서, party 다중 테이블, 카드 추가·삭제·재정렬 후 색상 결과 확인.
2. POS 알림의 사용자 정렬·party 정렬 변경 전후 팔레트 정책과 기존 결과 확인.
3. 청색·보라색 대기·조리중 스타일 및 완료 회색 대비를 KDS/POS 양쪽에서 확인.
4. `kds-box-palette.test.mjs`의 실제 TSX 팔레트 계약과 POS 정적 Tailwind 클래스 생성 결과를 검증.
5. 필요 시 관련 KDS/POS 화면 회귀, TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드를 실행한다. 이번 조사에서는 이 검사와 Chrome 및 테스트 DB 검증을 실행하지 않았다.

## 작업 제한 확인

애플리케이션 소스·테스트·CSS와 DB는 수정하지 않았다. 전체 KDS 기준 `217 PASS / 0 FAIL / 2 SKIP / 11 TODO`는 요청에 제공된 최근 기준값일 뿐 이번 조사에서 실행한 결과가 아니다. Git 커밋·푸시와 NAS 배포도 하지 않았다.
