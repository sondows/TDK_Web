# 7-B-1 TEST API 키 등록 환경

기존 HTTP TEST 앱에서 `TDK_API_ENCRYPTION_KEY`가 로드되지 않았고, OpenAI 설정 쓰기는 원래 HTTPS와 검증된 동일 출처를 요구했다. 당시 기존 OpenAI 암호화 자료가 0건이어서 TEST 전용 AES-256-GCM 마스터 키와 별도 프록시 비밀을 생성했다. 기존 `.env.local`은 유지했다. Git에서 제외된 `.env.test-ai.local`은 앱만, `.env.test-https.local`은 TEST 앱과 기존 TLS 프록시가 읽는다. 마스터 키는 32바이트를 64자리 16진수로 저장한다. 복구 시 동일한 키를 복원할 수 있도록 앱 전용 파일을 암호화된 개인 금고에 별도 백업한다.

`https://192.168.0.54:3000`의 TLS 프록시와 `127.0.0.1:3001` TEST 앱을 확인했다. 해당 PC의 Chrome이 기존 개발 CA를 신뢰하며 HTTPS API가 `TDK_POS_TEST`, 마스터 키 정상 로딩, OWNER 세션·재인증 요건, 동일 출처 쓰기 본문 검증 및 다른 출처와 직접 HTTP 거부를 확인했다. HTTPS 프록시 실행 및 환경 파일 구성은 `deploy/DEV-HOS-HTTPS.md`에 기록했다.

실제 ADM의 `/tdkadm` 페이지 별칭은 Chrome에서 HTTP 500을 반환했다. Next.js가 `127.0.0.1`을 `localhost`로 정규화해 별칭을 내부 경로로 인식하지 못하면서 HTTPS를 HTTP 앱 포트로 프록시했다. `server.cjs`에서 TEST TLS 모드의 Next.js 호스트명만 `localhost`로 조정했다. TCP 바인딩은 `127.0.0.1:3001`이고 브라우저 출처 검증은 기존 HTTPS 주소를 사용한다. 다음 TEST 앱 재시작은 사용자 승인 대기 중이다. 프록시는 계속 실행할 수 있다.

`tests/ai-7b1-registration-readiness.integration.mjs`는 보호 설정과 감사 테이블을 연결별 임시 테이블에 격리해 가상 키 저장·복호화·응답 마스킹·본문/DB 평문 미노출·키 미입력 시 기존 암호문 유지·마스터 키 미설정 시 거부를 확인했다. 재인증된 OWNER와 일반 관리자, 비로그인, 다른 Origin, 직접 HTTP 및 다른 Host의 결과를 확인했다. 임시 OWNER의 실제 HTTPS PIN 로그인 요청이 Secure/HttpOnly 세션을 발급했다. 테스트 자료를 정리한 후 15개 보호 테이블 해시가 일치했다. 브라우저의 OWNER 비밀번호 재인증, 관리 화면·저장 버튼·AI 화면 확인은 앱 재시작 이후 남아 있다.

TypeScript, 관련 파일 ESLint, 단위·회귀 32건, `git diff --check`를 통과했다. TEST 유료 모델 테스트는 `false`이고 고객·직원 AI 서비스와 `NOT_ENFORCED` 정책을 확인했다. 운영 DB 접근이나 배포, 실제 API 키 저장, 실제 OpenAI 호출 이력은 없다.
