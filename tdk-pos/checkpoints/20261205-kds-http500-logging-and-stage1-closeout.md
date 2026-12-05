# TDKKDS HTTP 500 로그 보강·통합 검증 1단계 마무리

작성일: 2026-12-05. 운영 DB 접근·커밋·푸시·NAS 배포 없음.

## 범위와 작업 전 상태

- 기존 소스/테스트/체크포인트의 미커밋·미추적 변경이 다수 존재했다. 기존 내용을 보존하며 이번 운영 코드 수정은 task route의 예상 밖 예외 로그에 한정했다.
- `localhost:3000`의 기존 개발 서버를 사용했다. `/api/db-test` 및 직접 `SELECT DATABASE()`에서 `TDK_POS_TEST` 확인 후 fixture를 생성했다. 서버 종료·재시작은 하지 않았다. 프로세스 조회는 권한 제한으로 불가했으나 실제 HTTP/Chrome 요청은 정상 동작했다.
- 새 통합 검사는 기존 runner의 격리 staff/인증 두 세션/메뉴/테이블/회차 생성·정리 절차를 재사용했다.
- 첫 동시성 실행 후 별도 읽기 전용 기준선을 기록했고, 이후 두 재검증에서 기존 전체 task 행·table_sessions 행·KDS 설정의 정확한 보존을 확인했다. AUTO_INCREMENT 값의 증가와 fixture 인증 세션 생성/정리는 정상 테스트 부작용이다. 첫 실행 전 전체 행 스냅샷은 없으며 이후 기록된 기준선과의 비교이다.

## HTTP 500 로그

수정 위치: `src/app/api/kitchen/tasks/[taskId]/route.ts`의 비export `logUnexpectedKdsError` 및 POST 최종 catch.

- 기존 `KdsActionError` 응답 후에만 호출한다. 409에 stack을 추가하지 않는다.
- `[KDS_HTTP500]`: 서버 UUID, UTC 시각, 정규화한 경로, POST, 검증된 action, task ID, errorName/code/message, stack frame을 기록한다.
- 정상 요청에는 로그/UUID 생성이 없다. 요청 ID는 오류가 발생한 요청에 생성하며 응답/DB에 추가하지 않는다.
- 원본 객체·전체 body·헤더·SQL·parameters·cause는 출력하지 않는다. 기존 원본 `console.error(..., error)`를 대체했다.
- 메시지와 frame에 환경 비밀값/DB 접속값/사용자 프로필 경로, 따옴표 안의 값, URL, PIN/token/cookie/password/session 등의 필드, 이메일·전화번호 및 SQL 문장 부분을 마스킹한다. stack은 원본 메시지 중복/임의 추가 줄을 제거하고 `at` frame만 남기며 최대 6,000자로 제한한다.
- 임의의 비정형 문자열에 대한 완전한 개인정보 탐지를 보장하는 범용 로깅 프레임워크는 아니다. 현재 mysql 객체의 SQL/인자와 알려진 민감값 경로를 제한한 최소 기록이다. 따옴표 안의 DB 식별자도 가려질 수 있다.
- 로그 생성/출력 전체를 보호하여 logger 자체 예외가 500 응답 생성을 막지 않게 했다.
- 기존 인증/입력 검증 위치, 정상 응답/headers, 409/500 상태와 한글 메시지는 유지했다. 기존 catch 밖 인증 예외 범위도 옮기지 않았다.

모의 테스트 3건: 비정상 예외의 UUID/action/task/code/message/frame 및 마스킹, 정상/409 무로그 및 응답 보존, console.error 실패 시 500 보존. 모두 PASS. 운영 route에 강제 오류 분기는 추가하지 않았다. 실제 간헐 500은 이번에도 관측하지 못했으며 원인은 미확정이다.

## 동시성 및 화면 수렴

`node tests/kds-addon-completion.integration.mjs --stage1-closeout`

- 독립 인증 쿠키 두 개로 `Promise.all` 실제 HTTP 요청을 발행했다. 두 Chrome 프로필은 요청 후 각각 로그인 상태로 열어 최종 화면을 확인한다. 두 화면 동시 물리 클릭 검사는 아니다.
- 동일 SOLO의 WAITING snapshot으로 MENU 두 요청: 200/409, 동일 task ID, COOKING, startedAt=changedAt 및 두 인증 세션 API task 스냅샷 일치.
- 대표 POT는 기존 화면의 테이블 START 경로와 선택 POT ID를 사용했다. 두 요청 200/409, 연결 ADDON 함께 COOKING/동일 시작 시각, 시간 창 밖 독립 ADDON은 WAITING 유지.
- START와 REQUEST_COMPLETION을 WAITING snapshot으로 동시 실행하고 호출 순서를 뒤집어 재검증했다. 두 경우 모두 START 200/완료 409. 최종 COOKING, 완료 시각/완료 요청 snapshot 없음. 허용되지 않은 선행 완료와 부분 반영 없음.
- 두 독립 Chrome 프로필에서 동일 메뉴·대표 POT·두 교차 요청 task 모두 조리중 표시 확인. 스크린샷 `.codex-backups/kds-closeout-session-a.png`, `...-b.png`.
- 유효한 COOKING snapshot으로 START 취소와 완료가 경합하는 모든 순열까지 다루지는 않았다. 완료 시각이 없는 WAITING→COOKING 교차 범위로 한정한다.

## 색상·메뉴 행 Chrome

`node tests/kds-box-palettes.mjs`

실제 `KitchenClient`와 프로덕션 CSS를 Chrome에서 렌더링하되 API 데이터는 메모리 fixture다. 실제 TEST DB 주문의 색상 전체 검증과 구분한다.

- 주방 9·5·10: 청색·보라색·청색. 매장 5·10·9: 청색·보라색·청색.
- 카드 연한 배경 RGB 238/245/255 및 246/238/255, 조리중 RGB 37/99/235 및 124/58/237.
- 첫 카드 제거 후 두 카드 청색·보라색. 탭 왕복 및 페이지 재탐색 후 동일 정책.
- 두 물리 테이블을 groupId 77로 묶은 한 party에서 모든 조리중 메뉴가 같은 청색임을 확인했다.
- 중간 행 투명/테두리 0, 메뉴 2px·상태 버튼 1px 테두리, 세로 6px/가로 8px 간격, elementFromPoint 클릭 대상, 단일/여러 메뉴·완료중/완료 행 정렬 확인.
- 완료 메뉴/버튼 부모의 기존 slate-400 토큰 유지. Tailwind는 Chrome에서 lab()로 직렬화하므로 토큰 element의 computed color와 비교했다. 초기에 RGB 문자열을 가정한 신규 검사 실패는 검사 기대값 오류였고 앱 수정 없이 바로잡았다.
- 최초 sandbox Chrome Runtime.enable timeout은 권한 확장 실행으로 해결했다. 빌드 중 CSS 경로가 재생성되는 동안 한 번 ENOENT가 발생하여 빌드 완료 후 순차 실행했고 최종 통과했다.
- 스크린샷: `.codex-backups/kds-card-order-*.png`, `kds-menu-row-after.png`, `kds-menu-row-states.png`, `kds-party-shared-color.png`.

## TEST DB 읽기 전용 정합성

| 회차 상태 | WAITING | COOKING |
|---|---:|---:|
| CLOSED | 83 | 17 |
| CANCELLED | 2 | 0 |
| OPEN | 0 | 0 |
| 전체 | 85 | 17 |

열린 회차별 활성 목록은 `[]`. 과거 회차의 102개 활성 상태 task는 KDS API 응답에 없음을 ID 대조했다. 현재 응답에는 다른 완료 task 2551~2556, 2577이 존재하므로 전체 KDS가 비었다고 해석하지 않는다. 과거 상태 행을 오류로 단정하거나 삭제하지 않았다.

`tests/kds-stage1-audit.mjs --before`와 이후 인자 없는 실행은 DB명을 강제 확인하고 기존 task/session/settings의 정확한 보존을 비교한다. fixture 정리 후 모든 비교 PASS. 임시 staff/인증/주문/회차는 기존 runner finally에서 정리한다. 기존 KDS 설정은 이번 runner에서 변경하지 않았고 전후 값이 같다. 다른 작업 데이터는 삭제하지 않았다.

## 단위 및 품질 검사

- 실제 현재 `src/lib`, `tests`의 `kds-*.test.mjs` 전체 27개 파일: **223 등록 / 217 PASS / 0 FAIL / 0 SKIP / 6 TODO**. 새 로그 테스트 3건 포함. loader: `--experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test <file>`.
- 과거 기록 27파일/218 PASS와 현재 검색 범위는 그대로 재현되지 않았다. 신규 3건 제외 기존 현재 집계는 26파일/214 PASS다. 이번 작업은 기존 테스트/ assertion/TODO를 제거하지 않았으며 218에 맞추지 않는다. 과거 runner 파일 명세와 원본 실행 산출물이 없어 4건 차이의 정확한 출처는 미확정이다.
- 별도 인접 표시 회귀 `qr-cooking-progress.test.mjs`: 9 PASS. 위 KDS 집계에 합산하지 않았다.
- 최초 loader 미적용 실행의 경로 별칭 module-not-found 실패는 loader 적용 후 모두 해소했다. 제품 실패로 집계하지 않는다.
- TypeScript PASS, 변경 route 및 테스트 ESLint PASS, `git diff --check` PASS(기존 LF/CRLF 경고 유지).
- 최종 프로덕션 빌드 PASS. 기존 `menu-image-storage.ts:18,34`의 동적 파일 경로 경고 2건만 존재. 신규 빌드 경고 없음.

## 시나리오 상태 집계

| 검증 단위 | 결과 |
|---|---|
| 로그 필드·마스킹·출력 실패 보호 | PASS |
| 정상/409/500 응답 계약 | PASS |
| 동일 메뉴 동시 START | PASS |
| 대표 POT/연결 ADDON 동시 START | PASS |
| 시작·완료 교차 요청 양방향 | PASS |
| 두 독립 Chrome 프로필 상태 수렴 | PASS |
| party 색상·제거·탭·재탐색·다중 물리 테이블 | PASS |
| 메뉴 행·상태별 정렬·클릭 영역 | PASS |
| 전체/열린 회차 집계·과거 task 표시 제외 | PASS |
| fixture 정리·기존 task/session/settings 보존 | PASS |
| 단위·타입·린트·diff·빌드 | PASS |
| 실제 간헐 HTTP 500 및 2~3초 재시도 재현 | NOT RUN — 발생하지 않아 원본 오류 비교 불가 |
| 실기기 터치 | BLOCKED — 기기 없음 |

표 기준 **11 PASS / 0 FAIL / 1 BLOCKED / 1 NOT RUN**. 단위 테스트 건수와 시나리오 건수는 별개다. 과거 HTTP 500 원인 확정과 실기기 검증까지 모두 완료됐다는 의미가 아니다.

## 변경 파일 및 다음 단계

운영 소스는 task route 1개. 테스트는 `kds-http500-logging.test.mjs`, `kds-stage1-closeout.mjs`, `kds-stage1-audit.mjs` 추가, 기존 integration runner에 실행 옵션 추가, 기존 box-palettes에 재탐색/완료 토큰/다중 테이블 party assertion 추가. 기존 미커밋 내용은 유지했다. 계획과 본 체크포인트를 기록했다.

통합 검증 2단계의 격리 TEST 작업은 진행 가능하다. 운영 완료 판정/배포는 권장하지 않는다. 남은 6 TODO 중 신규 주문·지연 poll·legacy 복합 이력 등의 상세 경합과 실기기 터치, 과거 집계 명세 차이를 추적해야 한다. 간헐 500이 재발하면 이번 서버 로그의 요청 ID·action/task·예외 코드/frame을 우선 확보한다. 원인 추정에 따른 비즈니스 로직 수정은 하지 않았다.
