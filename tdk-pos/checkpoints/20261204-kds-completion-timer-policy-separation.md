# TDKKDS 3초 완료 취소와 완료 후 경과시간 표시 분리

## 정확한 원인

- `KitchenClient.tsx`의 `statusValue`는 주방에서 완료된 항목을 `isInactiveCompleted ? completedElapsedDisplay`로 처리했다. 이 분기는 메뉴별 경과시간 설정을 검사하지 않았다. 뒤쪽 매장 완료 분기는 `timedMenuNames.length === 0`일 때 숫자를 숨겼기 때문에 같은 DONE task가 주방에서는 숫자, 매장에서는 문구만 보였다.
- 3초 완료 타이머가 ADM 값을 ON으로 저장하는 코드는 확인되지 않았다. 독립 ADDON 3초 완료 후 DONE 항목이 주방의 무조건 숫자 표시 경로로 들어가는 것이 문제였다. 단순조리 플래그도 완료 후 숫자 표시를 결정하는 설정이 아니다.

## 실제 설정 전달 경로

1. ADM 메뉴 편집 `조리완료 후 경과시간 표시`는 `kdsConfig.kdsCompletionTimer`다.
2. 메뉴 등록·수정 API가 `parseKdsMenuConfig`로 파싱해 `menus.kds_completion_timer`에 저장한다.
3. `materializeKdsOrder`가 메뉴의 값을 읽어 `buildKdsTaskDrafts`에 넘긴다. `kds_tasks.member_items`의 품목별 `completionTimer` 스냅샷과 task의 `completion_timer`에 저장한다.
4. `listKdsTasks`는 품목별 스냅샷을 사용하고, 스냅샷이 없는 과거 task만 task-level `completion_timer`로 보완한다. 기존 task에서 메뉴 테이블의 해당 값을 매번 다시 읽는 구조는 아니다. 이 기존 정책을 변경하지 않았다.
5. `/api/kitchen`은 `tasks[].items[].completionTimer`로 전달한다. 주방·매장 화면은 같은 API 데이터를 사용한다.
6. 기존 `kdsCompletedTimerDisplay`는 SOLO의 독립 ADDON도 표시 설정에 포함한다. POT 대표 박스는 조리 품목의 기존 설정을 사용하며 종속 ADDON·구성품의 ON 값은 대표 타이머를 켜지 않는다.

## 수정 파일

- 제품 코드: `src/app/kitchen/KitchenClient.tsx` 렌더링의 `completedStatusValue`를 기존 `timedMenuNames`로 결정하고 주방·매장 완료 분기에 공통 사용한다. OFF이면 null로 숫자 span 자체를 렌더링하지 않는다.
- 기존 완료 시각·초/분 계산·회색 스타일·완료 항목 유지 정책·3초 카운트·취소·중복 방지·시작·완료 서버 로직을 유지했다. 서버·API·DB 스키마·주문 묶음·대표 선정·첨가 연결은 수정하지 않았다.
- `src/lib/kds-model.test.mjs`: 단순조리 ON/OFF와 ADDON 경과시간 ON/OFF 조합 및 종속 첨가 ON이 대표 OFF를 켜지 않는 계약을 추가했다.
- `tests/kds-addon-completion.integration.mjs`: 격리 메뉴의 `kds_completion_timer`를 명시할 수 있도록 기존 fixture를 확장하고 `--completion-policy` 경로를 추가했다.
- `tests/kds-completion-policy.mjs`: 실제 DB 스냅샷·Chrome 주방/매장·취소·새로고침·대표 조작·완료 시각 보존 검사.
- `tests/kds-completed-colors.mjs`: 이전 색상 회귀의 찌개·계란말이를 경과시간 ON fixture로 명시했다. OFF 메뉴에 숫자가 나오는 현상을 색상 테스트의 전제로 유지하지 않는다.
- 기존 미커밋 변경을 보존했다.

## Chrome / TDK_POS_TEST 검증

`node tests/kds-addon-completion.integration.mjs --completion-policy` 종료 코드 0. 환경과 서버 DB를 모두 `TDK_POS_TEST`로 확인한 격리 fixture를 사용했다.

| 시나리오 | 주방 | 매장 | 새로고침 | 완료·취소 |
|---|---|---|---|---|
| 독립 두부 ADDON, 단순조리 ON, 경과 OFF | 숫자 없음, `(조리완료)`만 | 동일 | 양쪽 동일 | 메뉴 시작·상태 취소 후 WAITING, 재시작 3→2→1 후 DONE |
| 독립 두부 ADDON, 단순조리 ON, 경과 ON | 회색 숫자·문구 | 동일 | 양쪽 동일 | OFF와 같은 3초·취소, DONE |
| 일반 계란말이, 경과 OFF | 숫자 없음 | 동일 | 양쪽 동일 | 기존 API 시작·완료 요청·취소·최종 완료 |
| 일반 계란말이, 경과 ON | 회색 숫자·문구 | 동일 | 양쪽 동일 | 기존 API 시작·완료 요청·취소·최종 완료 |
| 대표 찌개 OFF + 종속 단순조리 ADDON ON | 대표 숫자 없음, 첨가 독립 버튼 없음 | 동일 | 양쪽 동일 | 대표 시작·시작 취소·재시작·완료, 두 task DONE |

- OFF 버튼은 자식 span 1개와 정확한 문구만 존재해 숫자용 빈 자리도 생기지 않았다. ON은 숫자 span이 존재하고 기존 `slate-400` 회색을 유지했다.
- ADDON 3초 카운트의 숫자·문구 흰색 및 보라색 배경을 확인했다. OFF/ON 모두 취소 후 실제 3초 이상 기다려 DB가 WAITING을 유지하는 것을 확인했다.
- 완료된 task의 `completedAtMs`가 존재하고 화면 전환·새로고침 뒤에도 상태와 완료 시각이 바뀌지 않았다.
- 첫 정책 테스트는 일반 메뉴 시작 취소 가능 시간 안에 완료 요청을 보내 서버의 기존 409 검증에 걸렸다. 응답의 `startUndoWindowMs`를 기다리도록 테스트를 보정한 뒤 통과했다. 제품 서버 검증은 수정하지 않았다.
- 주방·매장 캡처를 직접 열어 확인했다: `.codex-backups/kds-completion-policy-kitchen.png`, `.codex-backups/kds-completion-policy-store.png`.

## 기존 60초 정책 회귀 및 품질

- `node tests/kds-addon-completion.integration.mjs --completed-colors` 종료 코드 0. ON 찌개·계란말이 완료 숫자·문구 회색, 3초 취소·재요청, 기존 대기·조리중 색상, 독립 완료 시각과 시간 경과, 실제 60초 뒤 기존 1분 표시 전환을 확인했다. 기존 계산은 남은 초가 아니라 완료 후 경과 초다. 이 계산을 바꾸지 않았다.
- 두 DB 테스트 모두 fixture 정리 PASS. 이번 두 옵션은 묶음 설정을 변경하지 않는다.
- KDS 모델·그룹·보호·대표 단위 테스트 122건 PASS, SKIP/TODO 0건(실행한 네 테스트 파일 기준).
- TypeScript `npx.cmd tsc --noEmit` PASS.
- 제품 및 테스트 변경 파일 ESLint PASS(경고 0건).
- `git diff --check` PASS.
- `npm.cmd run build` PASS. 기존 `menu-image-storage.ts` 동적 파일 경로 추적 경고 2건이 남아 있다.
- 전체 POS/ADM 회귀 및 매장 실기기 검증은 미실행이다. ADM 저장 전달 경로는 코드로 추적했고 Chrome ON/OFF 메뉴는 격리 fixture로 만들었다. 기존 task의 설정 스냅샷을 현재 메뉴 설정으로 재작성하는 작업은 하지 않았다.
- 운영 DB 접근·수정, 커밋·푸시, NAS 배포는 하지 않았다.
