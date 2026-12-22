# 7-B-2 API 암호화 마스터 키 자동 관리

기존 서버는 `TDK_API_ENCRYPTION_KEY`만 읽었다. TEST의 7-B-1 실행은 앱 전용 파일을 명시적으로 전달했다. 운영 설정의 로컬 사본은 `.env.production`을 실행 시 전달했으며, API 마스터 키 초기화와 영구 비밀 저장소 설정이 없었다. 운영 서버와 운영 DB에는 접근하지 않았다.

서버 초기화에 실제 DB 이름과 암호화 행 확인을 연결했다. 신규 환경은 전용 저장소에 키를 원자적으로 기록한다. 기존 환경변수와 TEST 앱 전용 파일의 키를 재사용하며, 서로 다른 키나 해독 불가 자료가 발견되면 API 관리가 복구 상태를 표시한다. TEST 디렉터리는 실행 계정과 DB 기준으로 분리된다. 운영 Compose는 NAS의 앱 전용 경로를 별도로 마운트한다. 기존 AES-256-GCM 암호문 형식과 등록·교체 트랜잭션, 마스킹, 권한 검증, HTTPS·동일 출처, 키 세대별 모델 접근 정책을 유지했다. 별도 DB 마이그레이션은 없다.

- PASS. `tests/api-master-key.test.mjs` 4건에서 동시 초기화, 동일 파일을 사용하는 독립 프로세스 재시작, 기존 키 재사용과 복호화, 키 유실·충돌·손상 차단, 저장 경로 실패와 환경 분리를 검증했다.
- PASS. 암호화·OpenAI provider·호스트 보안·API 관리 모델의 회귀 23건, TypeScript·변경 파일 ESLint 및 `git diff --check`를 통과했다. Compose YAML에서 운영 비밀 마운트 및 Docker 빌드 컨텍스트 제외를 확인했다.
- PASS. 변경 코드 번들과 오프라인 TEST fixture에서 서버 초기화를 실행했다. 빌드 단계는 DB를 읽거나 키를 생성하지 않았고 런타임 단계에서만 생성했다. 전체 Next.js 빌드와 ADM 관련 경로 선택 컴파일은 완료 전 종료했다.
- PASS. 읽기 전용 실제 DB 연결에서 `TDK_POS_TEST`를 확인했다. 기존 TEST 비밀 파일은 수정하지 않았다.
- BLOCKED. `tests/api-master-key-adm.integration.mjs`의 TEST DB 임시 테이블과 별도 HTTPS ADM 브라우저로 실행 승인을 요청했다. 실행 승인이 거절되어 가상 키 등록·교체, 실제 TEST 마스터 키 재사용과 PC·모바일 화면은 미검증이다. 기존 TEST 서버는 재시작하지 않았다.
- 미실행. Docker 이미지·컨테이너 재생성, NAS 운영 배포, 실제 유료 API 호출은 수행하지 않았다.

다음 승인 검증에서 별도 TEST HTTPS와 연결 전용 임시 테이블을 사용한다. 정상 운영 반영 전에 전용 NAS 디렉터리를 준비하고 기존 운영 키가 있다면 보존한다. 설치 및 백업·복구는 [OpenAI API 키 관리와 비밀 저장소](../docs/openai-api-key-setup.md), 휴대폰 접속은 [TEST HTTPS 실행 안내](../deploy/DEV-HOS-HTTPS.md)를 따른다.
