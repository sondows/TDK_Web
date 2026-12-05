# TDKKDS 3초 완료 대기 문구 체크포인트

- `src/app/kitchen/KitchenClient.tsx`의 상태 버튼에서 독립 찌개첨가 로컬 3초 카운트다운과 대표 찌개 등 서버 관리 3초 완료 요청 중인 경우 하단 문구를 `완료중`으로 표시한다. 이 상태에서만 기존 괄호를 제거하고 `whitespace-nowrap`를 적용했다. 숫자, 타이머, 재클릭 취소, 완료 요청·확정 처리, 버튼 크기·색상·위치는 변경하지 않았다.
- 기존 독립 첨가 표시 `완료 대기 · 눌러 취소`를 제거했다. 3초가 아닌 일반 상태, 끓이기 시간 선택, 요청 전송 중 및 완료 후의 문구는 기존 표시를 유지한다.
- `tests/kds-addon-completion.integration.mjs`에서 Chrome의 `3 → 2 → 1` 숫자와 `완료중` 한 줄 표시, 재클릭 취소, 3초 후 완료, 실패·재시도·새로고침·동시 조작을 확인했다. `tests/kds-pot-controls.mjs`에서 대표 찌개, 단순 찌개 및 묶음 행의 3초 표시와 취소·완료를 확인했다.
- `node tests/kds-addon-completion.integration.mjs --pot-controls --browser` 통과. `TDK_POS_TEST` 격리 fixture 정리와 설정 복원을 확인했다. 운영 DB는 사용하지 않았다.
- `npx tsc --noEmit`, 변경 파일 ESLint, `git diff --check`, `npm run build` 통과. 빌드에 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건이 있다.
- Git 커밋·푸시 및 NAS 배포는 하지 않았다.
