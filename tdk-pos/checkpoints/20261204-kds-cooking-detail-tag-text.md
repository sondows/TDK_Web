# TDKKDS 조리중 추가 메뉴 태그 글자색 체크포인트

- 원인: `KitchenClient.tsx`의 POT 상세 영역이 조리중 `text-white`를 적용하고, 하위 추가 메뉴 태그가 글자색을 별도로 지정하지 않아 흰색을 상속했다. 태그 배경은 주문 박스 청색 팔레트 `#EEF5FF`여서 대비가 낮았다.
- 수정: POT 추가 메뉴 태그에 기존 대기중 상세 글자색 `text-slate-700`을 명시했다. 준비 화면에서 완료되어 비활성화된 항목은 기존 `text-slate-400`을 유지한다. 태그 배경, 배치·크기, 대표메뉴 글자색, 카드 색상 및 조리상태 로직은 변경하지 않았다.
- `tests/kds-real-tofu.mjs`의 실제 KDS Chrome 검사를 갱신했다. 대기중 태그의 계산된 진한 글자색과 연한 청색 배경, 파란색·보라색 카드별 조리 시작 후 진한 태그 글자색·연한 청색 배경·대표 버튼의 흰 글씨, 새로고침 후 태그 글자색을 확인했다. 태그 1·3·6개와 600px 화면의 줄바꿈·긴 메뉴명 넘침 방지도 통과했다.
- 테스트 `node tests/kds-addon-completion.integration.mjs --real-tofu --browser` 통과. `TDK_POS_TEST` 격리 fixture 정리와 주문 묶음 설정 복원을 확인했다. 운영 DB에는 접근하지 않았다.
- TypeScript `npx tsc --noEmit`, 변경 파일 ESLint, `git diff --check`, `npm run build` 통과. 빌드에는 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건이 남았다.
- 완료된 별도 메뉴의 회색 상태 표현은 수정하지 않았다. 운영 배포, Git 커밋·푸시는 하지 않았다.
