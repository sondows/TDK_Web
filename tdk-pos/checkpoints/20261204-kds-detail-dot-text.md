# TDKKDS 추가 메뉴 가운데 점 텍스트 체크포인트

- `src/app/kitchen/KitchenClient.tsx`의 POT 상세 표시에서 연한 청색 태그 배경, 모서리, 패딩과 태그 간격을 제거했다. 각 메뉴를 `inline-block` 텍스트 요소로 유지하고, 두 번째 메뉴부터 앞에 공백을 포함한 `·`를 같은 요소 안에 넣었다. 점만 별도 줄로 떨어지지 않고, 일반 메뉴는 메뉴 단위로 줄바꿈하며 표시 폭보다 긴 메뉴만 내부 줄바꿈한다.
- 상세 영역의 기존 상태별 글자색을 그대로 사용한다. 대기중은 `text-slate-700`, 조리중은 `text-white`, 준비 화면의 비활성 완료 항목은 `text-slate-400`이다. 대표메뉴·상태 버튼·주문 박스의 색상과 조리 로직은 변경하지 않았다.
- `tests/kds-real-tofu.mjs`의 Chrome 검사를 태그 대신 텍스트 요소 기준으로 갱신했다. 메뉴 1·3·6개, 메뉴 사이 점 개수, 투명 배경·패딩 0·테두리 0, 좁은 화면 줄바꿈과 긴 메뉴명 넘침 방지, 청색·보라색 카드의 조리중 흰 글씨 및 새로고침 후 유지 상태를 확인했다.
- `node tests/kds-addon-completion.integration.mjs --real-tofu --browser` 통과. 테스트 DB `TDK_POS_TEST`의 격리 주문·설정 fixture 정리와 설정 복원을 확인했다.
- TypeScript `npx tsc --noEmit`, 변경 파일 ESLint, `git diff --check`, `npm run build` 통과. 빌드에는 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건이 있다.
- 실제 운영 DB 접근, Git 커밋·푸시, NAS 배포는 하지 않았다.
