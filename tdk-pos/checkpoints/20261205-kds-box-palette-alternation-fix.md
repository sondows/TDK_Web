# TDKKDS 고유 팔레트 표시 조사 및 테두리 누락 수정

작성일: 2026-12-05. 직전 작업이 새 홀짝 정책 검토 요청으로 전환되기 전에 수행한 결과를 기록한다.

## 1. 확인한 원인과 한계

신규 배정이 모두 보라색인 오류는 재현되지 않았다. 수정 전부터 테스트 DB와 Chrome의 신규 박스 4개는 연속 ordinal과 청색·보라색을 정상 반환했다.

기존 1·5·9번 테이블 외곽이 모두 보라색인 이유는 각 외곽이 참조하는 최초 번호가 57·55·53으로 모두 홀수이기 때문이다. 각 테이블에는 여러 독립 조리 박스가 있을 수 있으며, 외곽은 최초 박스의 색을 유지한다. 정상 기록을 강제로 교대 재배정하지 않았다.

별개로 개별 조리 행의 배경 div에는 palette.card의 borderColor만 지정되고 border 스타일이 없어 계산된 테두리 폭이 0px였다. 따라서 외곽이 보라색일 때 내부 청색 박스의 경계를 알아보기 어려웠다. 이를 실제 Chrome에서 재현한 후 기존 색상으로 1px 테두리를 표시했다. 이 수정으로 정상 보라색 외곽 자체가 청색으로 바뀐다고 주장하지 않는다.

## 2. DB → API → 클라이언트 → DOM 비교

TDK_POS_TEST 환경 및 /api/db-test 응답을 이중 확인했다. 운영 DB에 접근하지 않았다.

| 테이블 | task | 기존 박스 ID | 저장 ordinal | API ordinal / 외곽 ordinal | 개별 박스 색 |
|---|---:|---|---:|---|---|
| 9 | 2451 | box:3612:2451 | 53 | 53 / 53 | 보라 |
| 9 | 2452 | box:3612:2452 | 54 | 54 / 53 | 청색 |
| 5 | 2453 | box:3613:2453 | 55 | 55 / 55 | 보라 |
| 5 | 2454 | box:3613:2454 | 56 | 56 / 55 | 청색 |
| 1 | 2455 | box:3614:2455 | 57 | 57 / 57 | 보라 |

저장 키는 kds_box_palette_task:<taskId>, 값은 {sessionId,boxId,ordinal} JSON이다. API의 displayBoxId/displayPaletteOrdinal이 저장값과 일치했고 KitchenClient는 ordinal % 2로 기존 CARD_PALETTES를 선택했다. 모든 박스의 fallback이 보라색인 코드는 없었다.

청색의 계산 배경/테두리: rgb(238,245,255) / rgb(201,219,255).
보라색의 계산 배경/테두리: rgb(246,238,255) / rgb(222,205,251).
수정 전 borderTopWidth=0px, 수정 후 1px를 확인했다. 상단 주방·매장 탭은 색상 계산에 관여하지 않는다.

## 3. 수정 파일

- src/app/kitchen/KitchenClient.tsx:1687: 개별 박스 배경 div에 rounded-lg border 클래스만 추가. 스타일 색상값 및 계산은 그대로다.
- src/lib/kds-box-palette.test.mjs: 기존 보라색 생존 박스를 재배정하지 않으면서 counter 64/65에서 신규 4개가 정상 교대하는 회귀 2건 추가.
- tests/kds-box-palettes.mjs: 실제 테두리 색·폭, 4개 동시 최초 조회, DB/API 일치, 기존 기록 문자열 보존, DB/API/DOM 진단 추가.
- tests/kds-addon-completion.integration.mjs: 격리 fixture의 deferKdsRead 옵션 1줄 추가. 4개 주문을 먼저 생성한 후 동시에 최초 조회하기 위한 테스트 전용 옵션이다.
- PLANS.md 및 본 체크포인트.

allocateKdsBoxPalettes/getKdsBoxPalettes, API, 조회 타입, 그룹화·조리·타이머 제품 로직은 수정하지 않았다. 작업 전 KitchenClient 바이트와 비교하면 위 클래스 문자열 추가만 다르다.

## 4. 재현 및 Chrome 검증

명령: node tests/kds-addon-completion.integration.mjs --box-palettes.

- 원래 검증은 신규 교대 배경색 PASS였으나, 테두리 폭 검사를 추가한 수정 전 재현은 0px !== 1px로 실패했다. 이 실패 실행에서도 fixture 정리와 묶음 설정 복원이 완료됐다.
- 수정 후 홀수 counter 69 시작: task 2469~2472가 ordinal 69~72, 보라·청·보라·청. 8개 동시 최초 조회가 동일 ID·번호를 반환했다.
- 수정 후 짝수 counter 80 시작: task 2482~2485가 ordinal 80~83, 청·보라·청·보라. 실제 Chrome에서도 같은 배경과 1px 테두리 확인.
- 추가 4개 박스 2486~2489는 ordinal 84~87. 앞·중간 완료 제거, 신규 2490/88 추가, 순서 변경, 새로고침 후 생존 박스 색 유지.
- 주방·매장 전환 및 다른 쿠키의 별도 Chrome 프로필에서 동일 박스 색 확인.
- 대표 2491→2492 교체 후 box:3644:2491 / ordinal 89 유지. 종속 첨가 2494도 같은 배정을 공유했고 새 번호를 소비하지 않았다. 독립 메뉴 2493은 ordinal 90 유지.
- 대기·조리중의 고유 팔레트, 실제 3초 완료 요청·취소·재요청·완료 및 기존 회색 메뉴 표현 확인.
- 최종 두 수정 후 통합 실행 종료 코드 0. 기존 팔레트 기록 5개의 JSON 문자열이 모두 보존됨을 assertion으로 확인.
- 테스트 fixture 및 인증·테이블 정렬 등 테스트 데이터 정리, 임시 묶음 설정 복원 완료. 전역 counter는 실제 검증에서 사용한 번호만큼 정상 증가했으며 초기화하거나 과거 값으로 되돌리지 않았다.

캡처:
- .codex-backups/kds-box-palettes-alternating.png
- .codex-backups/kds-box-palettes-kitchen.png
- .codex-backups/kds-box-palettes-store.png

## 5. 회귀·품질 검사

- KDS 전체 23개 파일: 등록 210 / PASS 197 / FAIL 0 / SKIP 2 / TODO 11. 기존 195 PASS를 유지하고 2건 추가.
- 팔레트 단위 테스트 5 PASS.
- TypeScript: npx.cmd tsc --noEmit --incremental false, 종료 0.
- 변경 소스·테스트 ESLint, 종료 0, 경고 없음.
- git diff --check: PLANS에 추가한 빈 EOF 행을 제거한 뒤 최종 문서 작업에서 재확인하여 종료 0, 통과.
- npm.cmd run build, 종료 0. 기존 menu-image-storage.ts 18·34행 동적 filesystem 추적 경고 2건이며 새 경고 없음.

## 6. 보존 및 미검증

지정된 변경 후보를 제외한 기존 프로젝트 파일 1410개의 경로+내용 집계 SHA-256이 작업 전후 동일했다:
7302b58abf54624cfe875b8d1829f26ee537251a4a934c083ddc4e73cbc07c17.

KitchenClient의 클래스 추가를 되돌려 계산한 해시는 직전 A03 완료 파일과 동일했다:
7997b456ba41e448adadba6cb20d5b19c8a1c628e87723f14c6fc2265760f5cb.

기존 정상 기록의 일괄 수정·삭제, DB 스키마 변경, 운영 주문 변경, 커밋·푸시·NAS 배포는 없다.

잘못된 JSON/번호를 만났을 때 기존 서버는 예외 및 트랜잭션 rollback으로 기록을 보존한다. 실제 DB에 오류 데이터를 주입하는 테스트는 하지 않았다. 실제 매장 기기, 장기간 부하, 서버 프로세스 재시작, 이번 변경 후 실제 60초 경계 재측정은 미실행이다. 신규 번호가 모두 보라색인 오류는 재현되지 않았으며 정상 저장값을 바꾸지 않았다.
