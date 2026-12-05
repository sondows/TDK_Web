# TDKKDS B04 주문 묶음 설정값 파싱 중복 통합

작성일: 2026-12-05 (Asia/Seoul)

## 1. 기존 조회 및 호출 경로

분석 보고서와 B01·B02·A04·B03 기록 및 현재 소스를 확인했다. B04 외 후보는 진행하지 않았다.

| 경로 | 기존 위치와 조회 방식 | 반환 및 사용 |
|---|---|---|
| 일반 조회 | kds-order-bundle-setting.ts getKdsOrderBundleSettings, 공용 db.select/from/where(inArray) | { enabled, minutes }; KDS GET, ADM 설정 GET/페이지에서 사용 |
| 트랜잭션 연결 조회 | kds-server.ts:54 readKdsOrderBundleWindowMs(connection), 기존 connection.query | ON이면 분×60,000, OFF/이상값이면 0ms; linkedOrderBundleAddonTaskIds와 kdsPotDisplayGroupsForSession에서 호출 |

설정 키는 kds_order_bundle_enabled·kds_order_bundle_minutes다. system_settings.setting_value는 현재 schema에서 varchar(255).notNull()이며 실제 DB 값은 문자열이다. 레코드 누락은 Map.get의 undefined로 나타난다. null·숫자·boolean·기타 타입도 기존 런타임 동작을 보존하는 경계 검증에 포함했다.

조회 어댑터와 SQL, projection, key 배열/순서, 호출자와 호출 위치, 연결 인자, 트랜잭션 시작·종료·잠금·예외 처리는 옮기거나 합치지 않았다. 일반 조회를 트랜잭션 내부에서 대신 호출하지 않는다. 캐시를 추가하지 않았고 각 호출은 기존대로 새 쿼리를 수행한다.

## 2. 기존 파싱 규칙과 차이

중복 위치는 일반 조회의 기존 17~22행과 트랜잭션 조회의 기존 59~61행이었다.

- 분 값은 Number(rawMinutes ?? DEFAULT_KDS_ORDER_BUNDLE_SETTINGS.minutes)로 변환한다.
- enabled는 정확한 문자열 "1"일 때만 true다. trim, 소문자 변환, boolean/numeric 1 허용을 추가하지 않았다.
- 유효한 분은 1~60의 정수다.
- 기본 설정은 { enabled: false, minutes: 3 }이다.

반환 형식에 의도된 차이가 있다. 일반 조회는 유효한 OFF 분 값도 보존하고, 분 값이 잘못되면 설정 전체를 기존 기본 객체로 돌려준다. 트랜잭션 경로는 OFF/이상값일 때 0ms만 반환한다. 일반 반환을 enabled ? minutes * 60_000 : 0으로 환산하면 기존 트랜잭션 결과와 같았다. 두 경로의 반환 계약은 각각 유지했다.

## 3. 공통 함수와 실제 변경

기존 순수 모듈 kds-model.ts:41에 다음 함수를 추가했다.

```ts
export function parseKdsOrderBundleSettings(values: ReadonlyMap<string, unknown>): KdsOrderBundleSettings {
  const minutes = Number(values.get("kds_order_bundle_minutes") ?? DEFAULT_KDS_ORDER_BUNDLE_SETTINGS.minutes);
  const settings = { enabled: values.get("kds_order_bundle_enabled") === "1", minutes };
  return isKdsOrderBundleSettings(settings) ? settings : DEFAULT_KDS_ORDER_BUNDLE_SETTINGS;
}
```

기존 기본값과 validator를 재사용했다. ReadonlyMap을 읽기만 하며 분 변환→enabled 조회 순서도 유지한다. 새로운 기본값, 정상화 규칙, 예외 catch는 없다. 이상값 시 일반 조회의 기존 기본 객체 참조도 유지된다.

- kds-order-bundle-setting.ts: 기존 조회와 Map 생성 뒤 parseKdsOrderBundleSettings(values)를 반환한다.
- kds-server.ts: 기존 connection 조회와 Map 생성 뒤 같은 파서를 호출하고, parsed.enabled ? parsed.minutes * 60_000 : 0을 반환한다.
- kds-model.ts에는 여전히 import가 없다. 두 어댑터가 이미 의존하던 model의 순수 함수만 재사용하므로 순환 import·DB/서버 전용 클라이언트 의존성을 추가하지 않았다.
- DB 조회문은 수정 전후 AST에서 첫 번째 query statement 전체가 같음을 확인했다.

변경 파일:

1. src/lib/kds-model.ts — 순수 파서 추가.
2. src/lib/kds-order-bundle-setting.ts — 기존 중복 파싱을 파서 호출로 대체.
3. src/lib/kds-server.ts — 기존 중복 파싱을 파서 호출과 밀리초 반환으로 대체.
4. src/lib/kds-order-bundle-setting.test.mjs — 순수 경계/두 조회 어댑터 회귀 5건.
5. tests/kds-order-bundle-parsing.mjs — TEST DB·Chrome 검증.
6. tests/kds-addon-completion.integration.mjs — --bundle-parsing 선택 분기 및 기존 설정 저장/복원 조건에 해당 옵션만 추가.
7. PLANS.md 및 본 체크포인트.

새 유틸리티 파일이나 상태 관리 구조를 만들지 않았다. 제품 SQL·스키마·API 계약·인증·조리/대표/ADDON/시간 창 정책은 수정하지 않았다.

## 4. 입력별 동등성

수정 전 실제 두 조회 함수를 보관하고, 수정 후 실제 함수와 동일한 VM/mock 조회 환경에서 비교했다. enabled 20종 × minutes 32종과 누락/중복 키 등 5종, 총 645개 스냅샷을 두 경로에 적용했다. 1,290건에서 반환값·반환 타입·예외 종류/메시지 및 각 쿼리 기록이 같았다.

| raw enabled / minutes | 일반 조회 수정 전후 | 트랜잭션 수정 전후 |
|---|---|---|
| 두 레코드 없음 | false / 3 | 0ms |
| "1" / null 또는 undefined | true / 3 | 180,000ms |
| "1" / "1" | true / 1 | 60,000ms |
| "1" / "60" | true / 60 | 3,600,000ms |
| "0" / "60" | false / 60 | 0ms |
| numeric 1, true, "true", "TRUE", " 1", "1 " / "3" | false / 3 | 0ms |
| "1" / 빈 문자열·공백·0·61·소수·NaN·Infinity | 기본 false / 3 | 0ms |
| "1" / " 3 ", "03", "1e1", "0x10" | 각각 true / 3, 3, 10, 16 | 각각 180,000, 180,000, 600,000, 960,000ms |
| "1" / true, 1n, [3] (DB 계약 밖) | 각각 true / 1, 1, 3 | 각각 60,000, 60,000, 180,000ms |
| 어느 enabled든 / Symbol minutes | 기존 TypeError | 기존 TypeError |

분 변환은 enabled가 OFF여도 먼저 실행되므로 기존 예외를 삼키지 않는다. 중복 키는 기존 Map의 마지막 값 우선, 관련 없는 키는 무시하는 결과도 동일했다.

상시 회귀 5건은 정확한 ON 문자열, nullish 기본값/Number 변환/범위, 변환 예외와 읽기 순서, 매 호출 최신 스냅샷과 쿼리/연결 분리, 조회 실패 전파 및 추가 쿼리 없음에 대한 명시적 예상값을 검증한다. adapter mock은 실제 DB·HTTP에 연결하지 않는다.

## 5. TEST DB 및 Chrome 검증

.env.local의 DB_NAME=TDK_POS_TEST 및 상속 DB_NAME 미설정을 확인했다. 기존 로컬 서버의 /api/db-test에서도 실제 DB 이름을 확인한 뒤 격리 fixture를 생성했다. 운영 DB는 접근하지 않았다.

```text
node tests/kds-addon-completion.integration.mjs --bundle-parsing
```

실제 DB 일반 조회에서 다음 8종을 확인했다: 두 설정 없음, enabled만 ON, 빈 분 값, 61분 이상값, enabled="true", 1분, 60분, OFF/60분. 기본값과 경계가 기존 결과와 일치했다.

실제 Google Chrome headless/CDP에서 메뉴 버튼을 눌러 기존 시작 API/트랜잭션 경로도 검증했다. 각 회차에 두 주문, POT 두 개와 같은 주문/다른 주문 ADDON 및 독립 SOLO를 만들었다. ADDON은 fixture 고유 그룹 키로 별도 영속 task를 유지하고 기존 표시 연결 정책을 사용했다.

| 설정/회차 | 조리중 task ID | 대기중 task ID | 결과 |
|---|---|---|---|
| ON / session 3710 | 2629, 2630, 2632, 2633 | 2631 | 대표 POT·같은/다른 주문 ADDON 연결, 독립 SOLO 유지 |
| ON→OFF / session 3711 | 2634, 2635 | 2636, 2637, 2638 | 같은 주문 ADDON만 연결, 다른 주문 POT/ADDON 분리 |
| OFF→ON / session 3712 | 2639, 2640, 2642, 2643 | 2641 | 신규 주문에서 기존 묶음 동작 재적용 |
| raw ON/61분 이상값 / session 3713 | 2644, 2645 | 2646, 2647, 2648 | 일반 기본 OFF와 트랜잭션 0ms 경로 일치 |

각 단계에서 Chrome의 대표 메뉴/첨가 문구·독립 버튼, 실제 성공 응답, DB 상태와 task ID 집합을 대조했다. 설정 변경 및 새로운 격리 회차 생성 전후 기존 5/10/15개 task의 status·cooking_group_id·시작/변경 시각·member_items가 그대로임을 확인했다. 표시용 그룹은 기존 정책대로 현재 설정에 따라 계산되며 이를 고정하는 정책을 추가하지 않았다.

최종 runner 종료 0. fixture cleanup과 bundle settings restoration 모두 PASS다. 테스트 설정 레코드의 원래 값/존재 여부와 테스트 주문·메뉴·직원/세션 fixture를 기존 runner가 복원/정리했다. 스크린샷 .codex-backups/kds-b04-bundle-parsing.png를 저장하고 확인했다.

## 6. 전체 KDS 회귀

기존 범위 src/lib/kds-*.test.mjs, tests/kds-*.test.mjs 및 주방 로그인 route.test.mjs를 기존 alias loader로 실행했다.

```text
node --experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>
```

27개 파일 / 총 등록 230건 / PASS 217 / FAIL 0 / SKIP 2 / TODO 11.

B03의 26개 파일 / 등록 225 / PASS 212에서 신규 회귀 5건만 증가했다. SKIP·TODO를 변경하거나 PASS로 계산하지 않았다. model 59, grouping 52, 대표 정책 11, 현재 보호 5 및 기존 서버/첨가/조리 관련 단위에 신규 실패가 없다. COMPONENT 포함 독립 ADDON의 기존 단위 정책도 유지됐다.

## 7. 품질 검사

- 변경 파일 ESLint: 제품 3개 파일 및 관련 테스트 3개 파일, 종료 0, 경고 없음.
- git diff --check: 종료 0.
- 프로덕션 빌드: npm.cmd run build, 종료 0. 컴파일 13.7초, 내부 TypeScript 9.1초, 정적 페이지 142개 생성 완료.
- 별도 TypeScript: 빌드 종료 후 npx.cmd tsc --noEmit --incremental false, 종료 0.
- 기존 menu-image-storage.ts 18·34행 동적 filesystem 추적 경고 2건 유지. 새 빌드 경고 없음.
- Node의 기존 type-stripping/alias loader 안내는 빌드 경고와 구분한다.

## 8. 기존 작업 보존

작업 시작/종료 Git 상태를 확인하고 대상 8개 파일 외 프로젝트 내 기존 비제외 파일 1,425개의 경로+내용 SHA-256이 작업 전후와 빌드 후 같은지 확인했다.

```text
be1e2c5d46bd46a1f4944aa1623fe8b021de1bedbd6b68c94cbf7f804a45a06b
```

제품 3개 파일과 integration runner도 작업 전 백업에 계획한 부분만 적용한 예상 전체 내용과 일치했다. 기존 줄바꿈과 기존 미커밋 변경을 보존했다. 수정 후 SHA-256:

```text
kds-model.ts: b13730b5e1f11975d89ed4483e1a4065d4c9dea0ece99d224b1de902b6ed4a6e
kds-order-bundle-setting.ts: cfbde83a5a73d1b60235d8d5bac1c00e2571d3f8a8ab7e845993aa8c0144c336
kds-server.ts: f607fc6fcdc4deec951a32924de6be0d695245252a40696c51e15d7a40ee868b
integration runner: eff8b3fd87309c5d863455326993a2b861baf317e57bb977aaefc74c2a2419f5
```

작업 전 백업은 .codex-backups/kds-b04-YigSkj에 보관했다.

기존 KitchenClient/B03, A04, 색상·집계·UI, POS/ADM/QR 및 B06 작업을 보존했다. 전체 restore/reset, Git 커밋·푸시·NAS 배포는 하지 않았다.

## 9. 미검증·보류와 다음 후보

B04 보류 항목은 없다. 일반/트랜잭션 반환 계약을 유지하고 순수 파싱만 통합했다.

ADM의 실제 설정 저장 폼/권한·동시 설정 변경 중의 잠금 경합·운영/실기기 검증은 별도로 실행하지 않았다. 설정 전환은 TEST DB에서 수행하고, 이후 일반 API 조회와 실제 KDS 시작 트랜잭션·Chrome으로 확인했다. COMPONENT 포함 ADDON의 별도 Chrome 시나리오는 미실행이며 기존 단위와 소스 보존으로 확인했다.

분석서의 다음 후보는 B05(색상 토큰 중복)이며 이번에는 착수하지 않았다. Git 커밋·푸시·NAS 배포는 진행하지 않았다.
