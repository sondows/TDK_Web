# TDKKDS A04 미사용 regularOnly 옵션 제거

작성일: 2026-12-05 (Asia/Seoul)

## 1. 기존 구조와 안전성 조사

분석 보고서 및 B01·B02 체크포인트와 현재 소스를 확인했다. 제품 코드 수정은 src/lib/kds-server.ts의 getActivePrimaryTaskIds 두 줄에 한정했다.

수정 전 선언 위치는 1823행이다.

```ts
async function getActivePrimaryTaskIds(connection: PoolConnection, rows: LockedTableTask[], lockItems = true, regularOnly = false)
```

regularOnly는 명시적 옵션 객체의 속성이 아니라 기본값 false로 boolean 타입이 추론되는 네 번째 위치 인자다. 1844행의 다음 조건에서만 사용됐다.

```ts
(!regularOnly || item.kdsKind !== "ADDON")
```

함수는 비export이며 외부 API·공개 타입 계약에 포함되지 않는다. src·tests·scripts 및 프로젝트 일반 파일의 전체 이름 검색과 TypeScript AST 참조 검사를 함께 수행했다. 함수 선언 외 식별자 참조는 모두 직접 호출 3곳으로, 별칭·래퍼로 전달하는 참조·동적 옵션 전달·재노출·테스트 직접 호출은 없었다.

| 현재 위치 | 호출 함수 | 전달 인자 | regularOnly 기존 경로 |
|---|---|---|---|
| 1258행 | kdsPotDisplayGroupsForSession | connection, rows, false | 생략 → false |
| 1894행 | startKdsTable | connection, rows, true | 생략 → false |
| 1988행 | undoKdsTableStart | connection, rows | 생략 → false |

세 번째 false·true는 lockItems이며 regularOnly가 아니다. 공개 시작/취소 함수도 regularOnly를 받거나 전달하지 않는다. 실제로 사용되는 네 번째 인자가 없으므로 제거 대상 조건은 모든 호출에서 참이었다.

## 2. 반환 의미와 유지한 필터

함수명이 TaskIds이지만 실제 반환은 조리 대상 판정에 쓰이는 주문 항목 itemId의 Set<number>다. 호출자는 이 집합과 task의 memberItems를 대조해 대상 task를 선택한다. 이 호출부는 모두 그대로다.

기존 경로는 다음과 같다.

1. COMPONENT·ADDON 외 멤버의 simpleCook=true가 있는 행을 제외한다.
2. 남은 행에서 COMPONENT를 제외한 itemId를 입력 순서대로 중복 제거한다.
3. 기존 SQL과 파라미터로 주문 항목의 상태·취소 수량·메뉴 설정을 조회한다.
4. 항목/주문 취소, 닫힌 회차, NONE, 숨김, 잔여 수량 0 이하 등을 기존대로 제외한다.
5. 조회 결과의 순서대로 Number(itemId)를 Set에 넣는다. 별도 정렬을 추가하지 않았다.

완료 task를 제외하는 시작·취소 대상 범위는 호출부의 WAITING/COOKING 조회와 기존 상태 검증에서 유지된다. 이 함수에 새로운 task 상태 필터를 추가하지 않았다. 주문·회차 조건과 SQL도 변경하지 않았다.

## 3. 제거한 코드와 변경 파일

제품 코드 변경은 다음 두 가지다.

- 선언에서 `, regularOnly = false` 제거.
- 필터에서 ` && (!regularOnly || item.kdsKind !== "ADDON")` 제거.

lockItems=true의 인자 위치와 기본값, 호출 3곳은 유지했다. 새 추상화·SQL·설정·API를 만들지 않았다.

변경 파일:

- src/lib/kds-server.ts — 위 두 부분만 수정.
- src/lib/kds-active-primary.test.mjs — 서버 모듈을 import하지 않고 AST에서 해당 private 함수만 추출해 실행하는 회귀 3건 추가.
- PLANS.md — A04 순차 계획과 결과 기록.
- 본 체크포인트.

## 4. ADDON·COMPONENT 및 잠금 영향

기존 false 경로에서는 ADDON을 제외하는 필터가 적용되지 않았다. 제거 후에도 ADDON 포함은 동일하다. 단순조리 ADDON 및 COMPONENT가 붙은 ADDON도 기존대로 조회하며, COMPONENT 자체는 조회 ID에서 제외한다. 독립 단순 SOLO 행 제외도 그대로다.

대표 선정·첨가 연결·주문 묶음 ON/OFF와 cookingWindowKey 계산은 수정하지 않았다. 해당 설정은 이 함수의 입력 옵션이 아니며, 기존 호출부와 대표/첨가 회귀 테스트를 통해 주변 정책을 확인했다.

잠금 SQL은 기존 `${lockItems ? "FOR UPDATE" : ""}` 그대로다. 표시 그룹 조회는 false로 잠금을 붙이지 않고, 시작 true와 취소 기본값은 잠금을 붙인다. 조회 인자·ID 순서·트랜잭션 시작/종료·SQL 호출 순서를 수정하지 않았다. 실제 MySQL 잠금 경합과 동시 요청의 실행 검증은 별도로 수행하지 않았다.

## 5. 수정 전후 동등성 비교

수정 전 실제 함수를 보관하고, 수정 후 실제 함수와 각각 TypeScript 변환 후 VM에서 실행했다. 서버 import, DB·네트워크 연결 없이 query mock으로 반환값 및 호출 기록을 비교했다.

- 명시적 8개 fixture: POT, POT+ADDON, 독립 단순 ADDON, COMPONENT 포함 ADDON, 활성/취소 항목 혼재, 다중 주문/회차와 닫힌 회차, 단순 SOLO/COMPONENT, 빈 목록.
- 생성 fixture 128개: 멤버 종류·단순조리·메뉴 분류·취소/회차 상태·표시 여부·수량·중복 ID·문자열 ID 및 조회 순서를 조합했다.
- 총 136개 fixture × lockItems 생략/true/false = 408건.
- query 실패 3건 및 잘못된 memberItems JSON 1건 추가.
- 합계 412건에서 반환 ID 집합과 순서, SQL 전체 문자열, 바인딩 파라미터·순서, query 횟수 및 예외 종류·메시지가 동일했다.

초기 텍스트 동등성 확인에서 수정된 한 줄의 CRLF/LF 차이를 발견해 원래 줄바꿈을 복원했다. 이후 두 가지 삭제만 적용한 예상 전체 파일과 실제 파일의 SHA-256이 일치했고 동작 비교도 통과했다.

상시 회귀 테스트 3건은 ADDON 포함·COMPONENT 제외·취소/표시/수량 필터와 순서, 기본/명시적 잠금 경로, 조회 대상이 없을 때 query 생략을 확인한다.

## 6. 전체 KDS 단위 테스트

실행 범위는 기존과 같은 src/lib/kds-*.test.mjs, tests/kds-*.test.mjs, 주방 로그인 route.test.mjs이며 신규 파일도 포함했다. 기존 프로젝트 alias loader를 사용했다.

```text
node --experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>
```

| 항목 | 결과 |
|---|---|
| 테스트 파일 | 25개 |
| 총 등록 | 222건 |
| PASS | 209건 |
| FAIL | 0건 |
| SKIP | 2건 |
| TODO | 11건 |

B02의 24개 파일 / 등록 219 / PASS 206에서 신규 회귀 파일 3건만 증가했다. SKIP·TODO는 PASS에 포함하지 않았고 기존 테스트를 삭제하거나 상태를 바꾸지 않았다.

요청한 대표 정책 11 PASS, 현재 보호 5 PASS 및 one-pot 계약의 기존 2 SKIP / 11 TODO를 확인했다. 이 계약 테스트를 통과한 통합 시나리오로 보고하지 않는다. model 59 PASS, party-grouping 52 PASS, pot-controls 2 PASS, table-completion-cancel 15 PASS 등 기존 KDS 단위도 신규 실패가 없다.

단위 실행은 순수 계산 또는 기존 VM/mock 방식이며 실제 DB·HTTP 요청을 하지 않았다.

## 7. 품질 검사와 경고

- 변경 파일 ESLint: npx.cmd eslint src/lib/kds-server.ts src/lib/kds-active-primary.test.mjs, 종료 0, 경고 없음.
- git diff --check: 종료 0.
- 프로덕션 빌드: npm.cmd run build, 종료 0. 컴파일 16.6초, 내부 타입 검사 10.4초, 정적 페이지 142개 생성 완료.
- 별도 TypeScript: 빌드 종료 후 npx.cmd tsc --noEmit --incremental false를 순차 실행해 종료 0.
- 빌드 경고: 기존 menu-image-storage.ts 18·34행 동적 filesystem 추적 2건만 발생했다. B01·B02 기록과 동일하며 신규 경고는 없다.
- Node 테스트의 experimental-loader 안내는 기존 실행 방식의 경고이며 빌드 경고와 구분한다.
- 실행 전 설정 읽기로 .env.local의 DB_NAME=TDK_POS_TEST와 상속 DB_NAME 미설정을 확인했다. 비밀값 출력·운영 DB 접속은 하지 않았다.

## 8. 기존 변경사항 보존

작업 시작과 종료 시 Git 상태를 확인했다. 기존 미커밋·미추적 파일을 보존했다. 이번 4개 파일을 제외한 프로젝트 내 기존 비제외 파일 1,423개의 경로+내용 SHA-256이 작업 전후 및 빌드 후 동일했다.

```text
b51b0fa5ef1de6443ade6e9a1b5862933f07e79425a3181e7aa32d9605ab7b3e
```

기존 kds-server.ts 내용에 허용된 두 부분의 삭제만 적용한 예상 전체 파일과 실제 파일도 동일했다.

```text
수정 전: f661b33185552bed163fc5d6b8f633f1da12b4887a89da5c9064427e022f87c0
수정 후: e3f59f39c253b1eb5778570eb1fd99ac8b632114a7c726e144508f48dd4318a2
```

따라서 기존 서버 변경·조리/취소·영속 task·타이머·대표/첨가·묶음·색상·집계·UI·POS/ADM 변경을 보존했다. 전체 restore/reset, DB 스키마 변경, Git 커밋·푸시·NAS 배포는 하지 않았다.

## 9. 보류·미검증과 다음 후보

A04 보류 항목은 없다. 옵션 사용이나 반환 결과 차이가 없고 lockItems 코드 변경도 필요하지 않아 요청서의 추가 DB·Chrome 검증 조건에 해당하지 않았다.

Chrome, 실제 DB 주문, 실제 잠금 경합·동시 요청 통합 검증은 미실행이며 통과로 보고하지 않는다. 운영 DB 접근 및 테스트 DB 데이터 변경은 하지 않았다.

분석서의 다음 검토 후보는 B03(시작 응답의 반복 patch 값 생성)이다. 이번에는 조사 범위의 참고 외에 수정하거나 착수하지 않았다.
