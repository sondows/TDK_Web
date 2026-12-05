# TDKKDS 추가 메뉴 태그 연한 청색 체크포인트

- `src/app/kitchen/KitchenClient.tsx`의 POT 상세 태그 배경만 변경했다. 기존 `bg-slate-50` 및 조리중 `bg-slate-50/20` 대신 주문 박스 청색 팔레트 `CARD_PALETTES[0].card.backgroundColor`를 직접 재사용한다. 실제 값은 `#EEF5FF`이다.
- 태그의 글자색, 글자 크기, 여백, 간격, 줄바꿈과 대표메뉴·상태 버튼·주문 박스 팔레트 및 교대 규칙은 변경하지 않았다. 서버·API·DB·조리 로직도 변경하지 않았다.
- TypeScript `npx tsc --noEmit`, 변경 파일 ESLint, `git diff --check`, `npm run build` 통과. 빌드에는 기존 `menu-image-storage.ts` 동적 파일 경로 경고 2건이 남았다.
- 격리 Chrome DOM 검사에서 청색·보라색 박스 모두 태그 배경이 `rgb(238, 245, 255)`로 같고, 260px 폭에 태그 6개가 3줄로 메뉴 단위 줄바꿈되며 넘치지 않음을 확인했다. 소스의 태그 스타일이 청색 팔레트를 참조함도 확인했다.
- 로그인된 실제 KDS 화면은 검증하지 않았다. 현재 로그인 없는 `/tdkkds`는 인증 화면이며, 기존 Chrome 통합 테스트는 DB fixture를 생성하므로 이번 요청의 DB 데이터 수정 금지 조건에 따라 실행하지 않았다.
- 조리중 태그는 기존 흰 글씨를 유지하므로 연한 청색 배경과 대비가 낮을 수 있다. 이번 요청의 배경색만 수정·글자색 유지 조건에 따라 글자색은 변경하지 않았다.
- 운영 DB 접근, Git 커밋·푸시, NAS 배포는 하지 않았다.
