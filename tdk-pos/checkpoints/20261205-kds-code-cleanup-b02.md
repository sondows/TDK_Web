# TDKKDS B02 경과시간 계산 함수 중복 통합

작성일: 2026-12-05 (Asia/Seoul)

## 1. 작업 범위와 수정 전 비교

분석 보고서와 A01·A02, A03, B01 체크포인트 및 현재 소스를 확인했다. B02만 처리했으며 B03·B04·A04 등은 진행하지 않았다.

수정 전 KitchenClient.tsx 32행과 kds-task-display.ts 4행의 함수는 다음과 같이 동일했다.

```ts
const elapsedMinutes = (from: number, now: number) => Math.max(0, Math.floor((now - from) / 60_000));
```

두 인자는 밀리초 단위 number이며 반환 타입도 number다. 차이를 60,000으로 나누고 소수점을 내린 뒤 음수 결과를 0으로 보정한다. 미래 시각은 0이 된다. 초 단위 변환이나 별도의 유효성 검사는 없다. AST 계산식도 동일했다.

null·undefined는 TypeScript 입력 계약 밖이지만 기존 JavaScript 강제 변환 결과까지 비교했다. null은 산술에서 0으로 변환되고 undefined·NaN은 NaN을 반환한다. Infinity 입력 결과와 BigInt·Symbol의 산술 예외도 기존 그대로 유지한다. 새로운 검증이나 기본값을 추가하지 않았다.

## 2. 호출 위치와 의존성

- KitchenClient.tsx:11: 이미 사용하던 kds-task-display import에 elapsedMinutes만 추가했다.
- KitchenClient.tsx:1625: 테이블 경과 분 호출은 elapsedMinutes(tableOrderedAtMs, serverNow) 그대로다.
- kds-task-display.ts:4: 기존 함수에 export만 추가했다. 대기중 orderedAtMs, 조리중 startedAtMs ?? now 호출은 그대로다.
- 조리완료는 기존 kdsCompletedElapsedMinutes를 계속 사용한다. 취소 문구·완료 문구·누락 시각의 대체 표시는 바꾸지 않았다.
- KitchenClient의 serverNow = now + clockOffset 및 응답 시각 기반 setClockOffset 계산·호출 순서는 그대로다. 기존 보정값을 공통 함수에 그대로 전달한다.

공통 파일의 kds-server 참조는 import type이다. TypeScript 변환 결과에서 이 참조가 제거되고 실제 require는 @/lib/kds-model 하나뿐임을 확인했다. model에는 import가 없다. 새 순환 의존성, DB 또는 서버 전용 런타임 의존성을 추가하지 않았다. 기존 POS 경과시간 라벨 사용자도 수정하지 않았다.

## 3. 실제 변경 파일과 코드

| 파일 | 이번 변경 |
|---|---|
| src/app/kitchen/KitchenClient.tsx | elapsedMinutes import 추가, 로컬 중복 선언 한 줄 제거 |
| src/lib/kds-task-display.ts | 기존 elapsedMinutes 선언에 export 추가, 계산식 유지 |
| src/lib/kds-task-display.test.mjs | 경계값·런타임 입력·시간 보정 및 표시 회귀 3건 추가 |
| PLANS.md | B02 순차 계획과 검증 결과 기록 |
| 본 체크포인트 | 한글 검증 기록 |

새 유틸리티 파일을 만들지 않았다. 완료 전용 함수, 타이머, 서버·API·DB, 색상·집계·버튼 관련 코드는 수정하지 않았다.

## 4. 입력·출력 동등성 검증

수정 전 두 실제 함수의 AST에서 계산식을 추출해 실행했다. 대표 입력 26건과 생성 입력 1,000건의 총 1,026건에서 Object.is 기준 차이가 없었다. 생성 입력에는 서로 다른 시작 시각과 현재 시각 및 시각 보정을 포함했다.

| 입력 | 두 기존 함수 및 통합 결과 |
|---|---|
| 0초 / 1초 / 59초 / 59,999ms | 0 |
| 60초 / 61초 / 119초 / 119,999ms | 1 |
| 120초 | 2 |
| 5분 / 30분 | 5 / 30 |
| 미래 시작 시각 | 0 |
| from=0, now=0 | 0 |
| from=-120000, now=0 | 2 |
| from=0, now=-60000 | 0 |
| from=null, now=60000 | 1 (런타임 강제 변환 유지) |
| undefined 또는 NaN | NaN |
| from=0, now=Infinity | Infinity |
| from=Infinity, now=0 | 0 |
| Infinity - Infinity | NaN |
| from=-Infinity, now=0 | Infinity |
| -0, -0 | +0 |

상시 회귀 테스트 3건은 제거된 기존 계산식을 고정 참조로 사용한다. 경계값별 예상 숫자도 별도로 확인한다. BigInt·Symbol은 실제 예외 발생 여부와 예외 종류·메시지를 비교한다.

표시 회귀에서는 clockOffset -120001 / -1000 / 0 / 1000 / 120001ms를 적용해 테이블 및 대기중·조리중 결과가 기존과 같은지 확인했다. 시작 시각 없는 조리중은 0, 완료 시각 없는 완료는 기존 대시, 완료 61초는 1, 주문 취소·대기중·조리중·조리완료 문구도 유지됐다. 실제 브라우저 화면 확인을 대신했다고 보고하지 않는다.

## 5. KDS 단위 테스트

기존 프로젝트 alias loader로 현재 KDS 범위 전체를 실행했다. 각 파일의 Node 테스트 종료 코드와 실제 집계를 확인했다.

```text
node --experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>
```

범위: src/lib/kds-*.test.mjs, tests/kds-*.test.mjs, 주방 로그인 route.test.mjs.

| 항목 | 결과 |
|---|---|
| 전체 파일 | 24개 |
| 총 등록 | 219건 |
| PASS | 206건 |
| FAIL | 0건 |
| SKIP | 2건 |
| TODO | 11건 |

B01 기준 23개 파일 / 등록 216 / PASS 203에서 새 display 테스트 파일의 3건만 증가했다. SKIP·TODO는 PASS에 포함하지 않았고 기존 B06 테스트는 수정하지 않았다.

요청한 관련 테스트도 모두 통과했다: model 59건, party-grouping 52건, pot-controls 2건, table-completion-cancel 15건, 새 task-display 3건. 기존 대표 정책 11건과 현재 보호 5건 등 나머지 KDS 테스트도 신규 실패가 없다. 실제 DB·HTTP 없이 순수 계산 및 기존 mock 방식으로 실행했다.

## 6. 품질 검사와 경고

- TypeScript: npx.cmd tsc --noEmit --incremental false, 최종 종료 0.
- 초기 타입 검사를 빌드와 동시에 실행했을 때 .next/types/cache-life.d.ts·validator.ts 재생성 중 TS6053이 발생했다. 빌드 종료 후 순차 재실행해 통과했다. 제품 타입 코드나 tsconfig를 변경하지 않았다.
- 변경 파일 ESLint: KitchenClient.tsx, kds-task-display.ts, kds-task-display.test.mjs, 종료 0, 경고 없음.
- git diff --check: 종료 0.
- 프로덕션 빌드: npm.cmd run build 종료 0. 최종 확인 빌드 컴파일 4.3초, 내부 TypeScript 4.0초, 정적 페이지 142개 생성 완료.
- 빌드 경고는 B01에서도 기록한 menu-image-storage.ts 18·34행의 동적 filesystem 추적 2건이다. 새 경고는 없다.
- Node 직접 TS/alias loader 실행 안내는 실험적 기능 사용 경고이며 제품 빌드 경고와 구분한다.
- 테스트와 빌드 전 설정 읽기로 .env.local 및 상속 DB_NAME이 TDK_POS_TEST임을 확인했다. DB 접속이나 데이터 변경 테스트는 하지 않았다.

## 7. 기존 변경사항 보존

작업 전후 Git 상태를 확인했다. 기존 미커밋·미추적 파일을 되돌리거나 덮어쓰지 않았다. 이번 대상 5개 파일을 제외한 프로젝트 내 기존 비제외 파일 1,420개의 경로+내용 SHA-256이 작업 전후 및 빌드 후 동일했다.

```text
ee0c07b3450d6dd38d8c56d8ccb781a975200bc57305fdc29ab8de5686f13f9c
```

수정한 제품 파일도 작업 전 내용에 이번 세 가지 수정만 적용한 예상 전체 파일과 실제 SHA-256이 일치했다.

```text
KitchenClient.tsx: 17413a3df993191742ddd99df3e348e58ef52ef2ba5439d2b81df59a2af85c28
kds-task-display.ts: 12abc78bedc1077f346100899c9a672ce19c4b91229e93069f7447b242eb4483
```

따라서 기존 시간 보정, 조리 시작·취소·완료, 완료 대기·완료 후 표시, 끓이기 시간, 대표/첨가·묶음, 영속 task, 색상·집계 및 POS·ADM 변경을 보존했다. 전체 restore/reset, Git 커밋·푸시·NAS 배포는 하지 않았다.

## 8. 보류 및 미검증

B02 보류 항목은 없다. 계산·표시 단위 결과 차이나 제품 타입/런타임 오류가 없어 요청서의 추가 통합 검증 조건에 해당하지 않았다. 초기 TS6053은 생성 파일과 검사 실행 순서 문제였으며 순차 실행으로 해결했다.

Chrome 실제 화면, 실제 DB, 운영 기기 통합 검증은 미실행이다. 통과로 보고하지 않는다. 운영 DB 접근, 테스트 DB 데이터 변경 및 스키마 변경은 하지 않았다. 다른 정리 후보는 진행하지 않았다.
