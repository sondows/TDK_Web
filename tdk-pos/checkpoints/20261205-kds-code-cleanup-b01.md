# TDKKDS B01 메뉴 옵션 서명 계산 통합

작성일: 2026-12-05. 기준: checkpoints/20261204-kds-code-cleanup-analysis.md B01.

## 1. 통합 결과

PASS. src/lib/kds-party-grouping.ts의 중복 cookOptionSignature 구현을 제거하고 기존 src/lib/kds-model.ts:56의 kdsCookOptionSignature를 재사용한다.

제품 변경은 grouping.ts 1개뿐이다.
- 파일 상단의 지역 arrow 함수 2줄을 공통 함수 import 1줄로 대체.
- attachKdsOrderBundleAddons와 groupKdsPotDisplayRows 안의 호출명 2곳만 변경.
- 각 호출 전 flatMap/filter/map, 옵션 없는 경우의 ?? []와 후보 판정 조건은 유지.
- kds-model.ts와 kds-server.ts는 수정하지 않았다.
- 새로운 유틸리티 파일·설정·의존성 패키지를 만들지 않았다.

## 2. 기존 두 구현과 계약 비교

두 함수의 타입은 Array<{name:string}>이며 실제 계산 표현식의 AST 텍스트가 같았다.

~~~ts
[...new Set(options.map(option => option.name.trim()).filter(Boolean))]
  .sort().join("|")
~~~

정책:
- name.trim으로 문자열 앞뒤 공백 제거.
- 빈 문자열/공백만 있는 이름 제외.
- 정규화 후 Set 중복 제거.
- JavaScript 기본 sort의 UTF-16 문자열 순서 사용.
- |로 연결. 대소문자 변경·localeCompare·구분자 escaping은 하지 않음.
- qty와 기타 옵션 속성은 계산에 사용하지 않음.
- 원본 옵션 배열·객체를 수정하지 않음.

두 함수 모두 null/undefined나 잘못된 name에 대한 별도 fallback이 없었다. 통합 후에도 동일한 TypeError 종류·메시지를 유지한다. 예외 스택의 구현 위치는 공통 model 함수로 모이지만 입력 허용 정책을 변경한 것은 아니다.

## 3. 호출 위치와 의존성

수정 전 grouping.ts의 지역 함수:
- attachKdsOrderBundleAddons 내부: addon.items의 options를 펼쳐 name 객체로 전달.
- groupKdsPotDisplayRows 내부: COMPONENT 제외 및 ADDON 필터 후 options ?? []를 펼쳐 전달.

기존 공통 함수의 서버 호출:
- kds-server.ts:172: 영속 task 초안의 cookOptionSignature 생성.
- kds-server.ts:494: 조회용 POT cookSignature 생성.
- kds-server.ts:1300: 완료/대상 판정용 서명 생성.

수정 후 grouping.ts:1이 @/lib/kds-model을 import하며 :117, :356이 같은 함수를 사용한다. 데이터 필드 cookOptionSignature와 cookSignature는 기존 계약대로 유지했다.

model.ts의 static import 목록은 비어 있고 grouping을 참조하지 않는 순수 모듈이다. 새 의존 방향은 grouping → model 하나이므로 순환 import가 없다. server-only/DB 모듈을 추가하지 않았으며 공통 model은 기존에도 클라이언트와 서버가 사용했다. TypeScript와 Next 프로덕션 빌드가 모두 통과했다.

## 4. 수정 전후 입력·출력 동등성

수정 전 실제 AST에서 두 함수 코드를 추출해 같은 입력에 실행했다. 대표 24개 사례(잘못된 입력 포함)와 생성 배열 검증 1,000회를 합한 1,024회에서 반환 문자열 또는 예외 종류·메시지가 같았다. 생성 검증은 입력 배열이 변하지 않는지도 확인했다.

입력은 아래 이름 목록을 실제 계약인 {name,qty} 배열로 변환했다.

~~~text
[]                         → ""
["맵게"]                   → "맵게"
["맵게", "맵게"]           → "맵게"
[" 맵게 ", "덜맵게"]       → "덜맵게|맵게"
["덜맵게", "맵게"]         → "덜맵게|맵게"
["", "맵게"]               → "맵게"
[" ", "맵게"]              → "맵게"
["대파추가", "두부추가"]    → "대파추가|두부추가"
["두부추가", "대파추가"]    → "대파추가|두부추가"
["a", "A", "a"]            → "A|a"
["!", "|", "a|b"]          → "!|a|b||"
["é", "e", "한글"]         → "e|é|한글"
~~~

추가로 tab/newline 공백, NUL 포함 문자열, 희소 배열을 비교했다.

null·undefined 배열, null/undefined 항목, name 누락·null·undefined·숫자, 객체 대신 문자열 항목은 모두 이전과 같은 TypeError를 발생시켰다. 잘못된 입력을 빈 서명으로 바꾸거나 호출 전 데이터 구조를 보정하지 않았다.

Windows PowerShell stdin 인코딩 때문에 한글 문자열이 손실되지 않도록 UTF-8을 명시한 실행에서 위 결과를 다시 확인했다.

## 5. 영속 task·대표/ADDON 결과 비교

수정 전 지역 함수 형태로 재구성한 grouping 모듈과 실제 공통 함수 import를 사용하는 수정 후 모듈을 메모리에서 각각 실행했다. 제품 파일에는 과거 구현을 남기지 않았다.

- 옵션 사례 8개.
- 묶음 OFF/ON(0/180000ms).
- WAITING/COOKING/DONE.
- 같은 주문/다른 주문.
- 일치/불일치 옵션.
- attachKdsOrderBundleAddons와 groupKdsPotDisplayRows의 전체 반환 JSON 비교: 384회 모두 동일.
- 기존/공통 서명으로 KdsSourceItem을 구성한 뒤 buildKdsTaskDrafts(orderId,source) 결과 비교: 8회 모두 동일.

검증용 초안 비교 스크립트에서 최초에 orderId 인자를 누락한 호출을 보정했다. 제품 함수나 제품 테스트의 실패가 아니라 독립 비교 스크립트의 호출 오류였으며, 실제 함수 계약으로 재실행한 최종 비교는 종료 0이었다.

compatibilityKey, kds_group_key, cookingWindowKey, 대표 선정, ADDON 연결, 영속 task 형식·생성 함수는 수정하지 않았다.

## 6. 테스트 변경 및 전체 회귀

src/lib/kds-party-grouping.test.mjs에 2건 추가:
1. 공백·중복·빈 값·한글/대소문자/특수문자 정렬과 입력 불변 계약.
2. 잘못된 입력의 TypeError 및 희소 배열의 기존 결과 유지.

기존 테스트는 삭제하거나 SKIP/TODO로 바꾸지 않았다.

필수 네 파일:
- kds-model.test.mjs: 59 PASS.
- kds-party-grouping.test.mjs: 52 PASS.
- kds-representative-policy.test.mjs: 11 PASS.
- kds-current-protection.test.mjs: 5 PASS.

위 127 PASS가 전체 실행에 포함됐다. 대표/독립/종속, 동일 주문·시간 창 및 묶음 ON/OFF 보호 검증도 기존 범위에서 유지됐다.

전체 KDS:
- 파일 23개.
- 등록 216.
- PASS 203 / FAIL 0 / SKIP 2 / TODO 11.

작업 시작 최신 기준은 201 PASS였으며 회귀 2건을 추가해 203이 됐다. 요청서의 과거 198에 맞추거나 B06 테스트를 변경하지 않았다.

실행 방식:
~~~text
node --experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>
~~~

새 제품 import는 저장소 표준 @/lib 경로를 사용한다. Node의 직접 TS 실행은 이 alias를 해석하지 못하므로 기존 프로젝트 alias loader로 같은 23개 파일을 실행했다. 새 loader나 tsconfig 변경은 없다. loader는 이 경로를 로컬 파일로 해석하며 이번 계산 의존성은 import 없는 model뿐이다. 단위 테스트는 기존 순수 함수/VM mock 방식이며 실제 DB·HTTP에 연결하지 않았다.

## 7. 품질 검사와 경고

- TypeScript: npx.cmd tsc --noEmit --incremental false, 종료 0.
- 변경 파일 ESLint: kds-party-grouping.ts 및 kds-party-grouping.test.mjs, 종료 0, 경고 없음.
- git diff --check: 종료 0.
- npm.cmd run build: 종료 0. 컴파일 42초, 내부 TypeScript 4.4초, 정적 페이지 142개 생성 완료.
- 빌드 경고: 기존 menu-image-storage.ts 18·34행 동적 filesystem 추적 2건. 새 빌드 경고 없음.
- Node 단위 실행은 기존 type-stripping 안내 외에 이번 alias loader 실행 옵션의 experimental-loader 안내가 나온다. 이는 테스트 실행 옵션의 경고이며 제품 빌드 경고가 아니다.
- 빌드 전 .env.local 및 상속 DB_NAME이 TDK_POS_TEST인지 설정 읽기만으로 확인했다. 비밀값이나 DB 접속은 사용하지 않았다.

## 8. 기존 작업 보존

변경 파일:
- src/lib/kds-party-grouping.ts
- src/lib/kds-party-grouping.test.mjs
- PLANS.md
- 본 체크포인트

그 외 기존 Git 관리/미추적 비제외 파일 1419개의 경로+내용 SHA-256이 작업 전후 및 빌드 후 같았다:
2f0fed012b946ef0aa1689921f2f2f3fcf45f562da1e76388fec7afc89f1cfcc.

grouping.ts도 작업 전 내용에서 헤더 구현을 import로 대체하고 호출명 두 개만 바꾼 예상 전체 파일과 해시가 일치했다:
7ac66d3466c09db50baa3627e09fcff8de1b56be018be6c42dca2cf1f16db1e7.

공통 model, 조리 서버, KitchenClient, 최근 카드 순서 색상·메뉴 행 디자인·주방/매장 집계, 기존 B06 및 POS·ADM 변경을 보존했다. 전체 restore/reset, 커밋·푸시·NAS 배포를 하지 않았다.

## 9. 보류·미검증과 다음 후보

B01 보류 항목은 없다. 입력/예외 및 초안·묶음 결과 차이가 없고 제품 단위에 새 실패가 없어 요청서의 추가 통합 검증 조건에 해당하지 않았다. Chrome·실제 DB·운영 기기 통합은 미실행이며 통과로 보고하지 않는다. 운영 DB 접근·스키마 변경도 없다.

다음 정리 후보는 B02(KitchenClient와 kds-task-display의 경과 분 순수 계산 중복)다. 이번에는 B02·A04 등 다른 후보를 수정하지 않았다.
