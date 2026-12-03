# TDKHOS 인원 수정창 및 TDKADM 인원설정 체크포인트

## 작업 결과

- TDKHOS 인원 수정창의 저장 버튼을 `확인`에서 `적용`으로 바꿨다. 기존 `×` 닫기는 저장하지 않고 취소한다.
- TDKADM의 HOS 설정에 `인원설정` 메뉴와 인원 명칭/연령 안내 네 필드를 추가했다. OWNER만 설정 페이지와 저장 API를 사용할 수 있다.
- `system_settings`를 재사용해 값을 저장했다. DB 스키마 변경은 없다.
- HOS는 인원 수정창을 열 때마다 인증된 읽기 전용 API에서 값을 새로 조회한다. 누락·빈 값은 `성인 / 13세 이상 / 아동 / 12세 이하`로 보정하며, API 조회 실패 시 기본값 또는 마지막으로 읽은 정상 값을 유지한다.
- 안내 문구는 화면에만 쓰며 `person_count`, `baby_count`의 의미나 계산, 주문/결제 로직을 바꾸지 않았다.

## 변경 파일

- `src/lib/hos-person-settings.ts`, `src/lib/hos-person-settings-store.ts`
- `src/app/api/admin-center/hos/person-settings/route.ts`, `src/app/api/hos/person-settings/route.ts`
- `src/app/admin/(protected)/hos/person-settings/page.tsx`, `HosPersonSettingsForm.tsx`
- `src/app/hos/HosHome.tsx`
- `src/lib/admin-navigation.ts`, 관련 테스트 및 `src/lib/api-route-manifest.json`
- `tests/hos-person-settings.integration.mjs`, Chrome 테스트 도우미
- `package.json`

## 검증

- TypeScript `npx tsc --noEmit`: 통과
- 변경 파일 ESLint: 통과
- 설정 모델/ADM 탐색 테스트: 8개 통과
- API 라우트 manifest/호스트 권한 테스트: 6개 통과
- 통합 검증: `DB_NAME=TDK_POS_TEST`를 확인한 뒤 실행. ADM 저장, HOS 읽기 전용, 입력 검증, 두 프로그램 간 저장 값 조회를 통과했다.
- 모바일 Chrome(390×844): ADM 폼 표시와 재방문 후 저장값 유지, HOS 명칭/안내 표시, 가로 넘침 없음, `×` 취소 시 인원 미저장, `적용` 시 기존 인원 저장 흐름을 통과했다.
- 통합 검증이 만든 설정값/임시 직원/테이블/이용 회차는 종료 시 원복 또는 삭제했다.
- 프로덕션 빌드: 통과. 기존 `menu-image-storage.ts`의 동적 파일 경로 추적 경고 2건이 출력됐다.
- 운영 DB 변경, 커밋, 푸시, NAS 배포는 하지 않았다.
