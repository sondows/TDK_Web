# TDKKDS 코드 정리 B06 — SKIP·TODO 테스트 계약 정비

작성일: 2026-12-05

## 1. 기준선 및 실제 출처

현재 저장소의 KDS 단위 테스트 러너를 수정 전에 실행했다.

- 27개 파일, 등록 230건
- 217 PASS / 0 FAIL / 2 SKIP / 11 TODO
- SKIP 2건과 TODO 11건은 모두 `tests/kds-one-pot-policy.contract.test.mjs`에서 발생했다.
- `tests/kds-representative-policy.test.mjs`에는 활성 테스트 11건이 있었다.

요청에 적힌 기준선 217/0/2/11과 일치함을 확인했다. SKIP/TODO는 PASS에 합산하지 않았다.

## 2. SKIP 2건 분류 및 처리

| 기존 계약 | 분류 | 조사 및 처리 |
|---|---|---|
| 계약 1 [3단계]: 다른 그룹·옵션 찌개는 같은 냄비의 한 표시 행 | A — 현재 유효, 활성화 | 기존 `sameWindowTasks()` fixture가 서로 다른 주문·그룹·옵션을 포함한다. 표시 행 집계는 순수 함수 계약이므로 서버 조작 테스트가 없어도 단위 검증할 수 있다. 활성 `tests/kds-representative-policy.test.mjs`의 대표 선택 테스트에 입력 순서 `[first, second]`, `[second, first]` 양쪽 assertion을 넣었다. |
| 계약 2 [3단계]: 다른 주문의 첨가는 그룹 키가 달라도 같은 냄비에 연결 | B — 중복 계약 | 활성 테스트 `다른 그룹 키의 같은 시간 창 첨가도 대표 찌개에 표시된다`가 동일 fixture, 함수, 180초 입력, 표시 전용 flag 및 task ID를 assertion한다. 별도의 비활성 테스트는 중복이므로 제거했다. |

기존 SKIP 설명은 화면 표시 순수 계산과 서버 조작 범위를 한 계약으로 묶어 비활성화했지만, 대표 행과 첨가 연결은 각각 활성 단위 테스트에서 검증 가능함을 확인했다.

## 3. TODO 11건 분류 및 처리

| 기존 계약 | 분류 | 근거와 처리 |
|---|---|---|
| 계약 3 [3단계]: 시간 초과 ADDON은 독립 대기·3초 취소·완료 | B — 기존 계약으로 보호 | `kds-representative-policy.test.mjs`의 시간 초과 첨가 독립 assertion과 `kds-addon-completion.test.mjs`의 완료 범위·3초 시간 계약이 있다. B03 체크포인트의 실제 Chrome 검증은 3초 진행, 취소, 완료 및 재시도를 기록한다. 동일 계약용 TODO를 제거했다. |
| 계약 4 [3단계]: 시간 초과 POT는 별도 냄비로 상태 격리 | A — 현재 순수 계약 추가 | `tests/kds-representative-policy.test.mjs`에 시간 창 밖 POT가 표시 그룹과 `selectKdsCookingUnit` 조리 대상에서 분리되는 테스트를 추가했다. DB 저장·실제 API 상태 격리는 계약 5/12의 통합 범위로 남긴다. |
| 계약 5 [2-C]: 서버와 화면의 시작·취소·완료·시간 변경 대상 일치 | D — 별도 환경 필요 | 실제 버튼, API 응답, DB task 집합 및 타이머를 대조해야 한다. B03의 시작/취소 Chrome 검증과 기존 완료 단위 테스트만으로 전체 네 동작의 동일성을 주장하지 않아 TODO를 유지한다. |
| 계약 6 [2-C]: 완료 대기 중 신규 주문은 기존 `expectedTaskIds`에 추가되지 않음 | D — 별도 환경 필요 | 활성 완료 snapshot 테스트는 저장된 대상 ID와 구성원 변경·누락 거부를 보호한다. 요청 진행 중 신규 주문이 실제 transaction/task 목록에 들어오는 경합은 TEST DB 통합으로 별도 검증해야 한다. TODO 유지. |
| 계약 7 [2-C]: 완료 후 신규 주문은 완료 이력 보존 및 독립 처리 | D — 별도 환경 필요 | pure grouping 테스트가 완료 시각 이전/이후 첨가 표시 조건을 검증하지만, 실제 완료 이력·신규 영속 task 분리는 DB/API 시나리오다. TODO 유지. |
| 계약 8 [2-B/2-C]: 설정 변경에도 시작된 냄비의 대상과 task 이력 보존 | B — 기존 통합 계약으로 보호 | B03 `--start-response` 및 B04 `--bundle-parsing` 테스트 DB/Chrome 실행 기록에서 ON→OFF 전환과 기존 task의 ID·상태·시작/변경 시각·member items 보존을 확인했다. 단위 러너에 추가 TODO를 둘 필요가 없어 제거했다. |
| 계약 9 [2-C]: 늦게 반영된 주문이 완료 이력을 변경하지 않음 | D — 별도 환경 필요 | stale snapshot·구성 변경 거부 unit test는 있으나, polling/API 반영 순서가 늦는 실제 transaction/화면 경합은 별도 검증이 필요하다. TODO 유지. |
| 계약 10 [2-C]: 테이블 버튼은 냄비별 중복 없이 조작하고 취소 가능 | B — 기존 단위·Chrome 계약으로 보호 | `kds-pot-controls.test.mjs`, `kds-model.test.mjs`, grouping의 같은 세션 한 냄비 컨트롤 테스트가 액션·대상 구성을 검증한다. B03 실제 Chrome 테스트가 테이블/대표 시작 및 빠른 취소를 확인했다. 중복 TODO 제거. |
| 계약 11 [2-C]: 두 KDS의 동시 시작·완료에도 중복 완료와 상태 역행 없음 | D — 별도 환경 필요 | 두 인증 세션의 동시 DB 요청 및 최종 task 상태 확인이 필요하다. 이전의 동시 조회 검증은 동시 시작·완료 경합을 대체하지 않으므로 TODO 유지. |
| 계약 12 [2-C]: 기존 복합 task 및 혼합 상태의 이력 보존 또는 명시적 충돌 | D — 별도 환경 필요 | unit snapshot은 대기·취소·첨가 및 복합 표시 대상을 구분한다. 다양한 과거 영속 JSON/혼합 task를 transaction으로 확정하는 정책은 DB fixture 검증이 필요하므로 TODO 유지. |
| 계약 13 [3단계]: 묶음 OFF일 때 기존 비묶음 동작과 회차 격리 유지 | B — 기존 계약으로 보호 | 대표 정책 테스트는 OFF에서 같은 주문의 허용 첨가만 연결하고 다른 주문은 분리한다. `kds-current-protection.test.mjs`는 회차 격리를 검증하며 B04 설정 통합도 ON/OFF 전환을 확인했다. 중복 TODO 제거. |

요약: 기존 비활성 계약 중 2건은 현재 순수 검증으로 활성화했다(SKIP 계약 1은 기존 대표 assertion에 합치고, TODO 계약 4는 별도 assertion을 추가). 대체 활성 단위/통합 테스트가 확인된 TODO 4건은 정리했고, 환경 의존 통합 계약 6건은 TODO로 유지했다.

## 4. 테스트 변경 및 보호 범위

수정 파일:

- `tests/kds-one-pot-policy.contract.test.mjs`: API가 존재하지 않는다는 낡은 주석을 제거했다. 남은 6개 `test.todo`를 DB·Chrome·복수 KDS 통합 계약임이 드러나는 이름으로 유지했다. 두 SKIP과 대체 테스트가 있는 TODO 5건은 제거했다.
- `tests/kds-representative-policy.test.mjs`: 대표 찌개 테스트가 양쪽 입력 순서에서도 같은 대표 행을 만든다고 검증한다. 시간 창 밖 POT의 표시 그룹, 연결 첨가, 조리 대상 ID 집합을 검증하는 순수 테스트 1건을 추가했다.
- `PLANS.md`: 단계별 검증 상태와 실제 결과를 추가했다.
- 본 체크포인트.

운영 소스, KDS API, DB 스키마, POS/ADM/QR 코드는 수정하지 않았다. 대표 POT/ADDON/COMPONENT, OFF 묶음, 회차 구분, 영속 task 및 완료 snapshot의 기존 활성 assertion은 삭제하거나 완화하지 않았다. 기존 미커밋·미추적 변경도 보존했다.

## 5. 변경 전후 결과

| 시점 | 파일 수 | 등록 | PASS | FAIL | SKIP | TODO |
|---|---:|---:|---:|---:|---:|---:|
| 변경 전 | 27 | 230 | 217 | 0 | 2 | 11 |
| 변경 후 | 27 | 224 | 218 | 0 | 0 | 6 |

등록 건수가 6 감소한 것은 중복 SKIP 2건과 활성 대체 검증이 확인된 TODO 5건을 제거하고, 순수 시간 창 보호 테스트 1건을 추가한 결과다. PASS는 1건 늘었고 새 실패는 없다. SKIP/TODO를 PASS로 계산하지 않았다.

변경한 두 테스트 파일 실행 결과: 18개 등록 / 12 PASS / 0 FAIL / 0 SKIP / 6 TODO. 전체 KDS runner는 27개 파일에서 위 변경 후 결과를 반환했다.

## 6. 품질 검사

- 전체 KDS 단위 테스트: 통과, 신규 FAIL 0.
- 관련 계약/대표 테스트: 통과. Node loader/type-stripping의 기존 실험적 경고는 있었으나 테스트 실패는 없다.
- `node --check` 변경 테스트 2개: 통과.
- ESLint 변경 테스트 2개: 통과, 경고 0.
- TypeScript `npx.cmd tsc --noEmit --incremental false`: 통과.
- `git diff --check`: 통과. 새 체크포인트·미추적 테스트 문서 whitespace도 별도 확인해 trailing whitespace 0.
- 프로덕션 빌드: 통과. `src/lib/menu-image-storage.ts:18,34`의 동적 파일시스템 경고 2건만 확인됐으며 이번 변경으로 새 경고는 없다.

## 7. 미실행 통합 검증 및 다음 권고

이번 B06에서는 DB와 Chrome을 실행하지 않았다. 남긴 TODO 6건(계약 5, 6, 7, 9, 11, 12)은 다음 환경이 필요하다.

1. 실제 버튼/API와 서버 task 대상 집합의 시작·취소·완료·시간 변경 일치.
2. 완료 요청 중 신규 task 유입, 늦은 poll/API 반영, 완료 후 신규 주문의 이력 분리.
3. 두 KDS 인증 세션의 동시 시작·완료와 중복 확정/상태 역행 방지.
4. 과거 복합 task 및 혼합 상태 데이터를 포함한 snapshot/transaction 충돌 처리.

이 검증을 진행할 때에는 `TDK_POS_TEST` 격리 fixture와 설정 복구를 사용한다. 운영 DB `TDK_POS` 접근은 하지 않는다. Git commit/push 및 NAS 배포도 하지 않았다.
