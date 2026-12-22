# TDKADM API 관리 결제 정보 제거

2026-12-22, PASS. 보안 → API 관리의 OpenAI API 상세 카드(목록) 및 등록·수정 공통 팝업에서 결제 정보 그룹, 카드사, 카드 별칭, 카드번호 마지막 4자리, 결제 메모를 제거했다. 기존 계정·API 정보, 입력 크기, 저장/취소 버튼 및 OpenAI 사이트 결제 관리 링크를 유지한다.

서버와 클라이언트가 공유하는 `OPENAI_INFO_FIELDS`에서 네 필드를 제거했다. 등록/수정에는 로그인 방식·ID, 조직·프로젝트 이름, API 키 이름만 관리 정보로 제공하며 기존 키 처리, 인증, HTTPS, 동일 출처, 수정 충돌, 감사 정책을 적용한다. 제거된 필드를 직접 제출할 경우 기존 알 수 없는 필드 검증에 따라 400을 반환한다.

DB에는 결제 정보 전용 컬럼이 없고 `system_settings`의 `api_openai_v1_info_cardIssuer`, `api_openai_v1_info_cardAlias`, `api_openai_v1_info_cardLast4`, `api_openai_v1_info_billingMemo` 키를 사용했다. 해당 행은 새 관리 필드 목록에 없으므로 조회 응답 및 저장 루프에서 제외되고 기존 값/수정 정보는 보존된다. 모델 접근·사용량·비용 기능의 참조 없음. 추후 제거는 기존 자료의 보존 필요 여부를 검토하고 별도 승인 후 해당 행에 한정할 수 있다. 스키마 변경은 불필요하다.

## 검증

- 실제 TDK_POS_TEST의 연결 전용 임시 테이블을 사용해 결제 정보 없이 합성 키 신규 등록, 기존 결제 행이 있는 상태의 수정, 기존 결제 값/수정시각 및 암호화 조각 일치, 마스킹, 키 사용 허용·차단, 감사 이력, 비인가·HTTPS 차단·리비전 충돌, 결제 필드 제출 거부를 확인했다. 모델 목록 GET은 모의 응답으로 같은 서버 서비스에서 처리했다. 기존 실제 API 키 및 마스터 키에는 변경이 없다.
- 기존 TEST 서버에 실제 OWNER 인증으로 API 관리 조회, AI 모델 관리, AI 기본 설정, 정책 및 사용량·비용 조회 정상. 유료 테스트 false, 서비스 가용성 false, NOT_ENFORCED 확인.
- 인증된 Chrome PC 1440×1000 및 모바일 390×844에서 실제 상세 화면과 수정 팝업, 모의 신규 등록 및 수정 요청 데이터, 마스크 표시, 저장/취소 및 가로 넘침 없음 확인. 브라우저 쓰기는 모의 응답으로 격리했고 실제 요청을 별도 차단했다. 실제 등록/수정 동작은 위 TEST DB 시험에서 검증했다.
- 테스트 연결과 합성 인증 행만 정리했다. 14개 보호 테이블의 전후 해시 일치. 단위/회귀 14개, TypeScript, 변경 파일 ESLint, git diff --check PASS.
- 실제 OpenAI 호출/유료 테스트, 운영 DB 및 배포, 기존 서버 재시작 및 실제 설정 변경은 미실행. 전체 과거 `openai-settings.integration.mjs` 재실행은 생략하고 변경 필드 기대값을 갱신했으며, 신규 격리 시험으로 영향 범위를 직접 검증했다.

## 변경 파일

- `src/app/admin/(protected)/security/api/OpenAiApiManagement.tsx`
- `src/lib/openai-management-model.ts`, `src/lib/openai-api-settings.ts`
- `src/lib/openai-management-model.test.mjs`, `tests/openai-settings.integration.mjs`, `tests/openai-billing-removal.integration.mjs`
- `PLANS.md`, 본 체크포인트
