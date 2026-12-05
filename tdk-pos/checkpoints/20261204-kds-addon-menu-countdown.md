# TDKKDS 독립 찌개첨가 메뉴 클릭 카운트다운 체크포인트

- 원인: 독립 ADDON의 오른쪽 상태 버튼은 `handleStatusButton` → `beginAddonCountdown`으로 3초 동안 `addonCountdowns`를 갱신했다. 메뉴명 버튼은 `handleIndividualTaskButton`의 `simpleCook` 분기를 통해 `SIMPLE_COMPLETE`를 즉시 요청했다. 따라서 오른쪽 버튼이 참조하는 카운트다운 상태가 메뉴명 클릭에는 없었다. 서버 코드에서 `SIMPLE_COMPLETE`는 즉시 완료 후 3초 취소 가능 창이며, ADDON 완료 대기와 다른 경로임을 확인했다.
- 수정: `src/app/kitchen/KitchenClient.tsx`의 메뉴명 버튼에서 `canCountDownAddon(task)` 또는 해당 task의 ADDON 카운트다운이 활성인 경우 기존 `handleStatusButton(task)`를 호출한다. 기존 카운트다운 타이머와 취소·중복 방지 상태를 그대로 공유한다. 이 조건은 `SOLO`·`WAITING`·비취소·독립 표시·ADDON 전용 task만 통과한다. POT 및 일반 단순조리 메뉴 경로는 유지했다. 서버·API·DB 코드는 변경하지 않았다.
- `tests/kds-addon-completion.integration.mjs`에 두부추가 (150g), 콩나물추가 (150g)의 독립 주문 Chrome 검사를 추가했다. 메뉴명 클릭 후 보라색 오른쪽 버튼의 `3 → 2 → 1 / 완료중`, 3초 전 DB 상태 `WAITING`, 완료 후 `DONE` 및 task별 완료 요청 1회, 메뉴↔상태 버튼 교차 취소, 빠른 교차 클릭 후 요청 0건을 확인했다.
- `node tests/kds-addon-completion.integration.mjs --pot-controls --browser` 통과: 기존 상태 버튼·대표 찌개·일반 메뉴의 취소·완료·설정 회귀 확인. 이후 콩나물의 최종 완료 검사를 추가하고 `node tests/kds-addon-completion.integration.mjs --browser`도 통과했다. 모든 테스트는 `TDK_POS_TEST` 격리 fixture를 정리했다.
- TypeScript `npx tsc --noEmit`, 변경 파일 ESLint, `git diff --check`, `npm run build` 통과. 빌드에는 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건이 있다.
- 운영 DB 접근, Git 커밋·푸시, NAS 배포는 하지 않았다.
