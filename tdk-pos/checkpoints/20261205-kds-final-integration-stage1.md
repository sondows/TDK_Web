# TDKKDS 최종 통합 검증 1단계 — TEST DB·동시성·주문 상태 정합성

작성일: 2026-12-05

## 1. 결과 요약

검증은 부분 완료다. 검증 전후 애플리케이션·테스트 소스는 수정하지 않았다. 테스트에서 확인된 결과를 기록하고 오류를 즉시 고치지 않았다.

| 검증 단위 | PASS | FAIL | BLOCKED | NOT RUN |
|---|---:|---:|---:|---:|
| A 대표 POT/ADDON/COMPONENT | 3 | 0 | 0 | 0 |
| B 묶음 ON/OFF·시간 창·전환 | 4 | 0 | 0 | 0 |
| C 독립 KDS 간 동시 조작 | 1 | 0 | 0 | 3 |
| D DB transaction·잠금·상태 | 1 | 0 | 0 | 0 |
| E 조리상태·타이머 | 4 | 1 | 0 | 0 |
| F 탭 집계·색상·메뉴 행 UI | 1 | 0 | 2 | 0 |
| 실기기 터치 | 0 | 0 | 1 | 0 |
| **합계** | **14** | **1** | **3** | **3** |

통합 명령 결과는 9 PASS, 1 FAIL, 1 BLOCKED다. 품질 검사는 KDS 단위 테스트·TypeScript·ESLint·diff·빌드가 통과했다. FAIL은 POT 끓이기 시간 변경 Chrome 요청의 HTTP 500이고, BLOCKED는 별도 시각 검사에서 Chrome DevTools `Runtime.enable` timeout이다.

## 2. 검증 전 환경

- 프로젝트: `D:\10_프로그래밍_소스\01_TDK_Web\tdk-pos`
- 개발 서버: 기존 `http://localhost:3000`, 프로세스 PID 51080을 유지했다.
- `/api/db-test`와 직접 읽기 전용 DB 연결 모두 `TDK_POS_TEST`, MariaDB 10.11.18을 반환했다. 운영 `TDK_POS`에는 접속하지 않았다.
- `.env.local`의 DB 이름은 `TDK_POS_TEST`였다.
- 시작 시 열린 세션의 WAITING/COOKING task는 없었다.
- 시작 시 KDS 설정 및 palette 기록을 읽어 기준으로 남겼다. 테스트 runner는 fixture와 bundle 설정 복원을 보고했다.
- 시작 전 Git 작업 트리는 이미 광범위한 미커밋·미추적 변경 상태였다(`tdk-device-agent` 출력물, `PLANS.md`, KDS/POS 소스와 테스트 등). 이를 되돌리거나 덮어쓰지 않았다. 이번 단계에서 수정한 제품 소스와 테스트 소스는 없다.

## 3. B06의 남은 TODO 6건 — 실제 계약 대응

| B06 계약 | 검증 경로 및 결과 | 판정 |
|---|---|---|
| 5. 서버와 화면의 시작·취소·완료·시간 변경 대상 일치 | `--start-response`, `--table-controls`, `--pot-controls` API/DB 및 Chrome을 실행. 시작·취소·완료 대상은 다수 통과했으나 끓이기 시간 Chrome 요청에서 `/api/kitchen/tasks/2849`가 HTTP 500을 반환함. 전체 일치 계약은 충족하지 못함. | **FAIL** |
| 6. 완료 대기 중 새 주문이 기존 `expectedTaskIds`에 추가되지 않음 | `--pot-controls`에서 완료 REQUEST와 새 fixture 생성 경합, 새 task의 WAITING 상태와 확정 후 대상 분리를 DB/API로 확인. | **PASS** |
| 7. 완료 후 새 주문이 완료 이력을 보존하고 독립 처리 | 요청 중 유입된 주문과 완료된 행 표시는 일부 검증했으나, 완료 확정 이후 신규 주문을 생성해 영속 완료 이력과 독립 task를 함께 비교하는 계약은 실행하지 않음. | **NOT RUN** |
| 9. 늦게 반영된 주문이 완료 이력을 변경하지 않음 | 테스트에서 별도 늦은 poll/API 응답을 지연시켜 반영 순서를 역전하는 시나리오는 실행하지 않음. | **NOT RUN** |
| 11. 두 KDS 동시 시작·완료에서 중복 완료/상태 역행 방지 | 두 인증 세션으로 같은 완료 REQUEST 및 FINALIZE 동시 요청, 경쟁 결과와 최종 DB 상태를 확인했다. 두 독립 브라우저에서 동일 메뉴/대표 POT를 동시에 시작하는 부분은 실행하지 않음. | **BLOCKED** |
| 12. 과거 복합 task와 혼합 상태의 이력 보존 또는 명시적 충돌 | 혼합 상태·첨가·취소/닫힌 회차·snapshot 대상 충돌은 실행했다. 과거 형식의 복합 `previous_state` JSON을 별도로 구성해 이력 보존을 대조하지 않음. | **BLOCKED** |

TODO 표기는 테스트 코드에서 변경하거나 제거하지 않았다.

## 4. A — 대표 POT·ADDON·COMPONENT

- `--browser`: 같은 주문의 ADDON이 POT의 시작·취소·완료를 따라가고 다른 회차는 WAITING으로 남았다. 3초 완료중, 취소, 재시도, 빠른 클릭, poll/reload 회귀를 확인했다.
- `--real-tofu --browser`: COMPONENT를 포함하는 ADDON을 기존 정책대로 독립 영속 task로 유지하고 POT에 강제 병합하지 않음을 확인했다. 그룹 시작·완료와 reload를 확인했다.
- 독립 ADDON: 별도 상태 버튼/완료 경로가 다른 메뉴를 바꾸지 않는 계약이 `--browser`, `--completion-policy`, `--real-tofu` 실행에서 확인됐다.
- fixture 정리 PASS.

## 5. B — 주문 묶음

- `--bundle-parsing --browser`: 누락·잘못된 설정의 기본 처리, ON→OFF→ON, 시간값 fallback을 확인했다.
- 설정 전환 전 task ID·상태·시작/변경 시각·member items 보존 및 서로 다른 주문 POT 분리를 확인했다.
- `--real-tofu --browser`와 `--pot-controls`: 묶음 OFF의 같은 주문 내부 연결, 같은 회차의 허용 시간 창 표시, 외부 그룹 첨가 대기 및 대표/첨가 대상 범위를 확인했다.
- 각 runner에서 bundle 설정 복원 PASS. 원래 존재하지 않던 bundle 설정 행은 테스트 후에도 생성 상태로 남지 않았다.

## 6. C·D — 동시 조작, transaction과 DB 정합성

- `--table-controls --browser`: 두 KDS 인증 cookie로 같은 메뉴의 완료 REQUEST 경쟁을 실행해 서버의 기존 충돌/소유권 처리와 후속 동시 FINALIZE의 멱등 결과를 확인했다. 혼합·대기·조리중·첨가·종료 회차와 POS/HOS/QR 조회도 확인했다.
- `--pot-controls`(Chrome 미포함 재실행): 두 writer의 끓이기 시간 변경 경쟁은 `[200, 409]`, 완료 REQUEST와 시간 변경의 경합은 API 응답 및 최종 task 상태로 확인했다. 같은 냄비 completion snapshot, 새 task 유입, 취소/닫힌/DONE 대상 보호와 fixture 설정 복원이 PASS였다.
- transaction 경로는 실제 TEST DB API 요청을 사용했고 DB 직접 수정으로 정상 상태를 만들지 않았다. DB lock/transaction 경합에서 신규 중복 완료나 다른 회차 task 변경은 관찰되지 않았다.
- 동일 메뉴/대표 POT의 동시 START 및 START↔완료 교차 요청은 실행하지 않았으므로 이 부분을 concurrency PASS라고 주장하지 않는다.

## 7. E — 상태·타이머

- 대기→조리 시작, MENU/STATUS/대표 POT·ADDON/독립 메뉴 전환, 빠른 취소 및 정상 완료: `--browser`, `--start-response --browser`, `--table-controls --browser` PASS.
- 독립 ADDON 3초 완료중과 취소·재요청: Chrome에서 PASS.
- 완료 후 숫자·문구 회색 일치, 완료 시각 독립성, 대기/조리중/완료중 색상 보존, 실제 60초 경계에서 분 표시: `--completed-colors --browser` PASS.
- 완료 정책 OFF/ON, 주방·매장 및 reload: `--completion-policy --browser` PASS.
- **FAIL — 끓이기 시간 Chrome 변경:** `--pot-controls --browser`에서 `SET_BOIL_TIME` UI 변경을 기다리던 중 `/api/kitchen/tasks/2849` 응답 HTTP 500이 기록됐고 새 시간이 화면에 나타나지 않아 테스트가 종료 코드 1로 끝났다. 요청 응답 본문/서버 stack trace를 확보하지 못해 원인은 미확정이다. 이어서 실행한 동일 runner의 Chrome 제외 API/DB 경로는 PASS였다. 이 실패의 영향은 UI 설정 변경 경로에 한정해 추가 재현이 필요하며, 오류 시 DB 반영 여부는 별도 확정하지 않았다. 코드 수정은 하지 않았다.
- 매장 끓이기 시간의 남은 표시·새로고침을 실제 Chrome에서 끝까지 확인하는 시나리오는 위 실패로 완료하지 못했다.

## 8. F — 주방·매장 UI, 색상과 메뉴 행

- `--tab-counts --browser`: 실제 task 목록과 상단 숫자가 일치했다. 초기 화면에서 주방 `[1,5]` / `주방 2`, 매장 `[1,5,9]` / `매장 3`. 완료만 남은 매장 테이블, 여러 메뉴 중복 제거, 회차 종료·새 회차·reload/탭 전환까지 PASS.
- `--completed-colors --browser`: 완료 숫자와 `(조리완료)`의 계산 색상 일치, WAITING/COOKING 기존 색상과 3초 완료중 흰 글자/보라 배경 유지 PASS.
- 현재 화면 순서의 테이블 색상 교대 및 메뉴 행 박스의 computed style을 확인하려 `node tests/kds-box-palettes.mjs`를 실행했으나 Chrome DevTools `Runtime.enable` timeout으로 브라우저 초기화가 실패했다. **F2 색상 교대와 F3 중간 행 장식/클릭 영역은 BLOCKED**이며 통과로 보고하지 않는다.
- 실제 스마트폰/터치 기기는 제공되지 않아 연속 터치·스크롤·실기기 겹침은 **BLOCKED**다. 실기기 검증을 Chrome 반응형으로 대체하지 않았다.

## 9. 검증 실행 결과

통합 명령(서로 구분된 각 실행):

- PASS 9개: `--browser`, `--real-tofu --browser`, `--bundle-parsing --browser`, `--start-response --browser`, `--table-controls --browser`, `--pot-controls`(Chrome 제외), `--tab-counts --browser`, `--completed-colors --browser`, `--completion-policy --browser`.
- FAIL 1개: `--pot-controls --browser` — 끓이기 시간 변경 HTTP 500.
- BLOCKED 1개: `node tests/kds-box-palettes.mjs` — DevTools `Runtime.enable` timeout.

품질 검사:

- KDS 단위 테스트: 27개 파일, 224 등록, **218 PASS / 0 FAIL / 0 SKIP / 6 TODO**. TODO는 계속 TODO로 남겼다.
- TypeScript `npx.cmd tsc --noEmit --incremental false`: PASS.
- ESLint `src/app/kitchen/KitchenClient.tsx`, `src/lib/kds-*.ts`, `tests/kds-*.mjs`, `tests/promotion-admin-browser.mjs`: PASS, 경고 0.
- `git diff --check`: 종료 코드 0. 기존 작업 트리의 LF→CRLF 경고만 출력됐다.
- `npm.cmd run build`: PASS. 기존 `src/lib/menu-image-storage.ts:18,34` 동적 파일 경로 경고 2건만 출력됐다.

## 10. 복원 확인, 미검증과 다음 조치

- runner가 각 고유 fixture의 cleanup PASS 및 임시 bundle 설정 restoration PASS를 보고했다.
- 종료 후 읽기 전용 DB audit에서 DB가 계속 `TDK_POS_TEST`, 열린 회차 WAITING/COOKING task 0건, 시작 전 확인한 KDS 설정 및 기존 palette 값과 동일함을 확인했다. 기존 palette task 행은 변경되지 않았다.
- `/api/db-test`는 빌드 후에도 `TDK_POS_TEST`에 연결됨을 반환했다. 로컬 개발 서버는 유지했고 운영 서비스/NAS/운영 DB는 건드리지 않았다.
- 제품 코드와 테스트 소스는 이번 단계에서 수정하지 않았다. Git commit/push/deploy는 하지 않았다.
- 다음 조치: (1) 서버 로그와 동일 API 응답 본문을 포함해 SET_BOIL_TIME 500을 분리 재현하고, 실패 시 task 상태를 읽기 전용으로 대조한다. (2) 독립된 두 브라우저 세션에서 동일 task/대표 POT START 경합 및 START↔완료를 검증한다. (3) 완료 확정 뒤 신규 주문, 늦은 poll 반영 순서, legacy `previous_state` JSON을 별도 fixture로 검증한다. (4) Chrome DevTools 환경을 복구한 후 F2/F3 화면 스타일을 확인한다. (5) 실기기를 확보한 뒤 터치 확인을 진행한다.
