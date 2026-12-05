# TDKKDS 고유 박스 번호 홀짝 단순화 — 안정 식별 조사 및 전환 보류

작성일: 2026-12-05

## 1. 결론과 작업 상태

- PASS: 실제 코드·스키마·TDK_POS_TEST 조회로 고유 번호 후보를 확인했다.
- BLOCKED: 대표 교체·종속 합류·독립 박스 구분까지 만족하는 저장 독립적인 고유 박스 번호를 확보하지 못했다.
- BLOCKED: 홀수 청색 / 짝수 보라색의 제품 적용, 기존 팔레트 저장·counter·잠금 제거는 하지 않았다.
- PASS: 현재 제품 코드의 KDS 회귀·TypeScript·ESLint·프로덕션 빌드 검사를 실행했다.

사용자 요청서 3·6·12·14절의 “안정적인 고유 번호가 없다면 기존 로직을 무리하게 제거하지 않는다”는 조건을 적용했다. 이는 완료된 홀짝 전환이 아니라 전환 조건 미충족 보고다.

## 2. 후보별 검토

| 후보 | 확인한 장점 | 조건을 만족하지 못하는 이유 |
|---|---|---|
| 영속 taskId | 숫자, task별 고유, 정렬·새로고침에 무관 | 화면 박스는 여러 task를 묶는다. 대표 취소·비표시 시 다른 task가 대표가 되어 번호·홀짝이 바뀐다 |
| 최초 대표 taskId | 최초 번호를 계속 알 수 있다면 안정적 | 현재는 최초 대표 번호를 박스 별칭에 보존한다. 그 별칭 없이 생존 task만 보면 최초 대표를 일반적으로 복원할 수 없다 |
| 현재 구성원 중 최소 taskId | 순수 계산 가능 | 최초 대표가 사라지면 최소값도 바뀐다. 현재 표시 구성원은 영구 식별 기록이 아니다 |
| orderId / 최초 주문 ID | 영속 숫자, 주문별 고유 | 동일 주문에 찌개 박스·독립 계란말이 등 여러 박스가 존재한다. 주문 묶음으로 서로 다른 주문의 task가 한 박스가 될 수도 있다 |
| cooking_group_id | 영속 숫자 그룹 | WAITING에는 null이며 조리 시작·취소에 따른 상태 정보다. 최초 대기 박스부터 같은 번호를 제공하지 않는다 |
| joinedPotTaskId | 일부 조리중 합류에서 원 대표를 가리킴 | 조리중 합류 시에만 저장되는 관계다. 대기 상태 전체와 모든 기존 박스를 포괄하지 않는다 |
| sessionId / tableId | 테이블·회차 범위 구분 가능 | 한 테이블/회차에 독립 박스가 여러 개 있으므로 박스별 고유 번호가 아니다 |
| cookingWindowKey / 표시 그룹 key | 같은 조리 창과 표시 구성원을 판별 | 숫자 영속 박스 ID가 아니다. 상태·요청·주문 묶음 설정 등의 표시 조건을 포함하거나 의존하며 독립 SOLO까지 단일 식별자로 구분하지 못한다 |
| displayBoxId의 마지막 숫자 | 현재 box:<sessionId>:<firstPrimaryTaskId>는 대표 교체를 견딤 | 바로 제거 대상인 system_settings의 task 별칭을 통해 보존되는 값이다. 현재 DB 조회·저장을 없애도 얻을 수 있는 독립 원천이 아니다 |
| 기존 ordinal | 현재 표시용 영속 번호 | 요청에서 제거하려는 별도 배정 번호이며 박스 자체의 영속 업무 번호가 아니다 |

따라서 현재 대표 taskId, 배열 index, 주문 ID를 대체 번호로 임의 사용하지 않았다. 기존 displayBoxId를 읽고 홀짝을 계산하는 부분 변경은 가능해도 별칭 저장·조회·동시성 관리가 계속 필요하므로 이번 요청의 저장 없는 구조를 달성하지 못한다.

## 3. 코드와 실제 DB 확인

- src/db/schema.ts:1089의 kds_cooking_groups는 group_id / compatibility_key / started_at_ms를 가진다.
- src/db/schema.ts:1106의 kds_tasks에는 task_id, order_id, task_key, member_items, 상태·조리 그룹·시각·previous_state가 있으며 별도 영구 display box number/first representative 컬럼은 없다.
- src/lib/kds-server.ts:663에서 조리 그룹을 시작 시 생성한다. task의 그룹은 상태 전환과 복구 대상이며 대기 박스의 영구 표시 번호가 아니다.
- src/lib/kds-party-grouping.ts:320의 groupKdsPotDisplayRows는 여러 POT task를 하나의 행으로 묶고, 남은 구성원을 정렬해 대표를 정한다.
- 같은 파일의 buildKdsCookingWindowKeys는 테이블·회차·주문 시각으로 문자열 키를 계산한다. 컬럼에 저장된 영구 박스 번호가 아니다.
- src/lib/kds-box-palette.ts: allocateKdsBoxPalettes는 최초 boxId를 구성원 task 별칭으로 공유한다. 대표 교체 시 surviving alias로 최초 ID를 승계한다.
- src/lib/kds-box-palette-server.ts: getKdsBoxPalettes가 기존 system_settings를 통해 위 별칭과 ordinal을 유지한다.

.env.local의 DB_NAME과 실제 SELECT DATABASE()가 TDK_POS_TEST임을 확인한 후 정보 스키마와 OPEN 회차 task를 읽기 전용으로 조회했다.

실제 테스트 DB의 현재 OPEN task:
- 2451 / 2452: orderId 4640, cooking_group_id null
- 2453 / 2454: orderId 4641, cooking_group_id null
- 2455: orderId 4642, cooking_group_id null

현재 task에서 joinedPotTaskId도 모두 null이었다. 정보 스키마의 실제 컬럼 목록이 로컬 schema.ts와 일치하며 별도 고유 박스 번호 컬럼은 확인되지 않았다.

## 4. 대표 변경 반례 실행

프로덕션의 groupKdsPotDisplayRows·allocateKdsBoxPalettes와 기존 kitchenTask fixture를 직접 import한 메모리 검증을 실행했다. 테스트 파일이나 제품 코드는 수정하지 않았다.

1. 같은 조리 창의 task 101(order 501)과 102(order 502)를 넣으면 한 행 [101,102]가 되고 대표는 101이다.
2. 원 대표가 표시 대상에서 사라져 task 102만 남으면 대표는 102다.
3. 요청한 task 홀짝 정책을 현재 대표에 적용하면 101은 청색, 102는 보라색으로 바뀐다.
4. 기존 별칭을 유지하면 살아남은 102의 boxId는 box:100:101로 유지된다.
5. 별칭을 버리고 남은 구성원으로 다시 계산하면 box:100:102가 되어 최초 ID를 잃는다.
6. 같은 order 501에 독립 SOLO 103을 추가하면 101과 103은 별도 박스다. orderId를 박스 번호로 사용하면 서로 다른 박스가 같은 번호를 공유한다.

검증은 assert 통과, 종료 코드 0이었다. 이 반례는 홀짝 산술 문제가 아니라 홀짝에 사용할 영구 박스 번호가 부족한 문제를 보여준다.

## 5. 실제 Chrome 근거와 미검증

새 요청 직전 같은 제품 코드로 실행한 TDK_POS_TEST 격리 Chrome 검증에서 대표 task 2491(홀수) → 2492(짝수) 교체를 실제 재현했다. box:3644:2491 / ordinal 89가 그대로 유지된 이유는 저장 별칭 승계다. 같은 박스에 첨가 2494가 합류해도 기존 번호가 유지됐다.

앞·중간 제거, 정렬, 주방·매장 전환, 새로고침, 별도 브라우저 프로필, 두 인증 세션 및 동시 8개 조회의 기존 색상 유지도 직전 검증에서 통과했다. 상세는 20261205-kds-box-palette-alternation-fix.md에 기록했다.

이 결과는 기존 저장 방식의 검증이다. 새 홀짝 정책의 최소 6개 박스 번호·각 조리상태·주방/매장 Chrome 검증은 미실행이다. 안전한 식별 기준을 확보하지 못해 제품에 새 정책을 적용하지 않았으므로 이를 통과로 보고하지 않는다. 새 요청 이후에는 DB 조회만 했으며 추가 격리 주문 생성·변경을 하지 않았다.

## 6. 파일·저장 로직·데이터 보존

새 홀짝 요청에서 변경한 파일:
- PLANS.md: 후보 조사 완료와 전환 BLOCKED 상태 기록.
- 본 체크포인트: 조사·반례·검증 결과 기록.
- 직전 작업의 미작성 체크포인트 20261205-kds-box-palette-alternation-fix.md를 당시 실제 결과로 작성했다.

홀짝 전환을 위해 수정한 제품·테스트 파일은 없다. 제거한 저장 함수·counter·잠금·API 필드는 0개다. allocateKdsBoxPalettes/getKdsBoxPalettes 및 기존 API 타입을 그대로 남겼다. 기존 system_settings 팔레트·공용 설정을 일괄 삭제하거나 초기화하지 않았다.

직전 미커밋 테두리 수정, A01/A02/A03 정리, KDS·POS·ADM 변경과 추가 테스트를 모두 보존했다. 새 요청 시점 기준 문서 세 파일을 제외한 기존 1416개 파일의 경로+내용 집계 SHA-256이 작업 전후와 빌드 후 동일했다: c0cc2e1fdae793955a80562b976d4cbfdf2d0be9461644fb26746fe1ca98dd68.

운영 DB 접근, 스키마·영속 task 구조·조리 그룹화·조리상태·타이머 변경, Git 커밋·푸시, NAS 배포는 하지 않았다.

## 7. 이번 요청의 현재 코드 검증

- 전체 KDS 단위: 23개 파일, 등록 210 / PASS 197 / FAIL 0 / SKIP 2 / TODO 11.
- 요청서 기준 195 PASS에 직전 팔레트 보호 회귀 2건이 추가된 상태다. 새 홀짝 요청에서 테스트를 삭제하거나 SKIP/TODO를 PASS로 계산하지 않았다.
- TypeScript: npx.cmd tsc --noEmit --incremental false, 종료 0.
- ESLint: KitchenClient와 팔레트 두 모듈·단위 테스트·Chrome helper·integration runner, 종료 0, 경고 없음.
- 프로덕션 빌드: npm.cmd run build, 종료 0. 컴파일 8.8초, 내부 TypeScript 5.0초, 정적 페이지 142개 완료.
- 기존 menu-image-storage.ts:18,34 동적 filesystem 추적 경고 2건만 있으며 새 빌드 경고 없음.
- 메모리 TS 직접 import에서 기존 Node 실험적 type stripping / module type 경고가 나왔으나 제품 코드 변경이나 실패는 없었다.
- git diff --check: 문서 작성 후 종료 0, 통과. 기존 파일 보존 해시도 작업 전과 일치했다.

## 8. 미완료 및 다음 판단

홀짝 단순화는 미완료다. 안전한 영구 박스 번호가 확인되기 전에 저장 로직을 제거하지 말라는 요청에 따라 보류했다.

대표 교체 후에도 최초 박스 번호를 알기 위해서는 현재의 식별 별칭을 유지하거나, 박스 자체의 영구 식별자가 업무 데이터에 제공돼야 한다. 이번 제한 안에서 새 스키마·task 구조 변경이나 색상 안정성 요구 완화를 임의로 선택하지 않았다.
