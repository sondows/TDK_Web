# 7-A AI 기반 최종 통합 검증 및 7-B 준비 (2026-12-22)

## 결론

- 7-A PASS, 7-B 조건부 가능. 실제 유료 OpenAI 호출 및 답변 품질 검증은 미실행.
- 실제 TDK_POS_TEST(MariaDB 10.11.18)에서 AI 관련 22개 테이블, 필수 열·키·인덱스·InnoDB·출처 NULL 보존 조건을 확인했다. 독립 요청 0건, 기존 예약 0건, API 키와 사용 모델 미설정, 유료 테스트 플래그 OFF, 고객·직원 서비스 차단 및 NOT_ENFORCED 상태다. API 키 암호화 마스터 키도 현재 ADM에서 미설정으로 확인했다.
- 운영 DB 접근·DDL/DML·배포, 실제 API 키·모델·가격 변경, 기존 서버 종료·재시작·환경변수 변경 없음. 통합 시험의 합성 행만 정리하고 보호 테이블 해시를 비교했다.

## 전체 연결 및 수정 사항

| 경로 | 현재 상태 |
|---|---|
| 테이블 QR | 기존 QR 인증 및 개별 접근 식별자, 첫 주문 전 접근, TABLE 카운터·대화 소유권 기반 준비 완료. 실호출 차단. |
| 외부 메뉴 | 방문 토큰 및 EXTERNAL 카운터·소유권으로 분리. 실호출 차단. |
| POS/HOS | 기존 프로그램 신뢰·직원 세션·권한 및 직원별 소유권, 공개 데이터 투영. 실호출 차단. |
| ADM 모델 테스트 | OWNER 세션·재인증·검증된 HTTPS·동일 출처, TEST DB 및 명시적인 서버 플래그, 현재 키 세대/모델 자격을 모두 확인. 현재 차단. |
| 기존 OpenAI 연결 테스트 | OWNER 및 HTTPS·동일 출처, 공유 잠금·간격 제한, GET `/v1/models` 조회만 수행. 생성 요청 없음. |
| 번역/통역·이전 생성 경로 | 기존 유료 전송 및 런타임 차단 유지, ADM 현지화 수동 저장. 이전 예약·정산 및 과거 기록 호환 경로 보존. |

- 실제 관리자 생성 플래그에 DB·런타임 조건을 부여했다. `DB_NAME=TDK_POS_TEST`, `NODE_ENV=development` 또는 `production`, `AI_ASSISTANT_PAID_TEST_ENABLED=true`를 모두 충족해야 한다. 자동화 `NODE_ENV=test` 및 운영 DB는 플래그와 관계없이 차단한다. 고객·직원 서비스 가용성과 독립적이다.
- 이전 직접 모델 테스트 helper는 `SERVICE_DISABLED`로 차단했다. 실제 생성은 공통 `executeAccessCounted` 경로에서 인증·모델 정책·가격 버전·카운터 기록 커밋 후 한 번 전송한다. API 키 변경 시 기존 세대/스냅샷을 재사용하지 않고, 자격을 트랜잭션에서 재검증한다. 모델 자동 대체 없음.
- 실제 관리자 모델 테스트의 로컬 HTTP 허용을 제거했다. 기존 개발 TLS 프록시가 검증된 HTTPS 출처를 전달하지 못하므로, TEST DB·개발 모드·루프백 앱 바인딩 및 64자리 별도 공유 비밀을 확인하는 선택적 TLS 연결 경로를 보완했다. 브라우저 Origin을 그대로 전달하고 외부 주입 헤더를 삭제한다. 운영 Caddy 경로는 유지한다. 실제 개발 인증서를 사용한 독립 TLS 시험에서 정상 요청, 위조 HTTP 헤더, 타 출처 및 잘못된 Host를 검증했다.
- 설정 가능한 최대 출력 토큰(32,768)에 대해 기존 20,000자 답변 저장·이력 제한이 정상 응답 저장을 실패시킬 수 있었다. provider의 기존 응답 크기 한도와 저장·이력 한도를 일치시키고 최종 UTF-8 바이트 예산에 맞춰 최신 이력부터 포함했다. 실제 TEST DB의 20,001자 답변 저장 및 롤백과 전체 입력 한도 회귀를 검증했다.
- 질문 제한 기본값 TABLE 20, EXTERNAL 10, STAFF 50 및 초기 무제한, 500자·5쌍·200,000 UTF-8 바이트·1,000 출력 토큰을 유지한다. 유효한 기존 저장값 우선, 무제한 누적·0회 제한·중복 카운터 보호, 관리자 카운터 제외. 공개 필드와 서버 인증을 적용하며 역할 지시사항은 데이터 권한을 부여하지 않는다.
- 완료 답변/사용량/대화는 같은 완료 DB 트랜잭션으로 반영한다. 동일 요청 ID·질문·소유자·대화의 중복 호출 차단, 다른 질문 거부, 소유자별 이전 답변 반환, UNKNOWN 및 저장 실패 후 자동 전송 금지를 확인했다. HTTP 이동 및 자동 API 재시도 없음. DB 잠금 충돌의 재시도는 전송 전 기록 단계에 한정한다.
- 요청 시 승인 가격 버전/토큰/상태·출처만 기록. REAL 사용량만 조회 시 일괄 집계하며 MOCK 및 NULL 출처는 제외하고 미확인 사용량은 비용 미확정으로 표시한다. 캐시 입력은 총 입력에서 차감하고 추론은 출력에 포함한다. 서울 시간 오늘·이번 달 및 USD·KRW 참고 환산, 기존 예약 중복 합산 방지. 기존 여섯 ADM 영역 및 최초 진입·수동 새로고침 방식 유지.

## 검증 결과 및 범위

- 재사용한 S3 PASS (`20261222-ai-s3-responses-adm.md`): 공통 인증→provider→실제 독립 DB 기록, 정책 변경 재검증, 대화·카운터 동시성, 모의 오류 처리 및 27개 보호 테이블 보존. S4 PASS (`20261222-ai-s4-settings-usage.md`): 실제 TEST DB 그룹 집계, 당시 승인 가격 버전, REAL/MOCK/NULL·미확인 비용·서울 기간·환율·캐시/추론, 11개 보호 테이블 일치, 인증된 ADM PC/모바일 및 실패 시 UI 보존, 13개 보호 테이블 일치.
- 이번 직접 확인: `ai-assistant-call-real-db.integration.mjs`의 실제 인증 및 합성 요청·카운터·대화 커밋, 외부/직원/테이블/관리자 소유권, 중복·미확인·저장 실패, 모델/가격/권한/키 세대 차단, 실제 Responses adapter의 HTTP 모의 응답, MOCK 비용 제외, 27개 보호 테이블 일치. `--verify-local-adm`으로 기존 서버의 OWNER 설정·정책·비용·키 상태 및 유료 요청/HTTP 연결 테스트 차단. 해당 서버는 재시작하지 않았다.
- `ai-final-schema-readonly.mjs` 실제 TEST 스키마 및 24개 보호 테이블 해시 일치. `ai-public-request-db-readonly.mjs` 공개 메뉴 33개(전체 메뉴 41개), 활성 AI 지식 0개, 최종 공개 요청 13,121 UTF-8 바이트 및 보호 해시 일치. `ai-conversation-real-table-db.integration.mjs` 긴 답변·소유권·중복·롤백 및 2개 해시 일치.
- `ai-test-https-ingress.integration.mjs` 실제 개발 PFX/CA를 사용한 독립 TLS 연결, Host·Origin·인증 헤더의 차단 및 보존 확인. 변경한 TLS 프록시 및 기존 서버의 실제 연동 재기동은 7-B 승인 후 진행한다.
- provider/이전 전송 차단/TEST 조건, 접근·HTTP·모델 권한·요청 데이터 경계 및 긴 답변 관련 단위 회귀, TypeScript, 변경 파일 ESLint, git diff --check PASS.
- 미검증: 실제 OpenAI 키·최신 모델 접근·실결제·실제 답변 및 토큰/비용, TEST 전용 HTTPS를 실제 실행한 ADM 키 등록 및 7-B 모델 버튼 성공, 운영 DB 스키마·배포. ADM 단발 질문은 메뉴·역할·언어·대화 이어가기 품질을 직접 검증할 수 없다. QR/POS/HOS 최종 화면은 후속 개발 범위다.

## 7-B 준비 및 테스트 종료 절차 (사용자 승인 이후)

1. TEST 서버 작업 디렉터리 `tdk-pos`에서 `node deploy/verify-dev-test-db.cjs`를 실행해 실제 연결 대상이 TEST인지 확인한다. 기존 운영 서버/컨테이너에는 설정하지 않는다. 현재 API 암호화 마스터 키가 미설정이므로 서버 전용 `.env.local`에 `TDK_API_ENCRYPTION_KEY`를 별도로 생성한 비공개 64자리 16진수로 넣는다. 이미 값이 설정된 경우 그대로 보존하고 별도로 백업한다. 실제 API 키는 ADM 화면에서 입력하며 채팅/문서/로그에 기록하지 않는다.
2. 개발 TLS 인증서가 유효한 LAN IP `192.168.0.54`(현재 인증서 SAN)의 신뢰된 HTTPS를 이용한다. `deploy/DEV-HOS-HTTPS.md` 참조. CA를 신뢰한 브라우저에서 인증서 경고가 없어야 한다. LAN IP가 달라지면 실제 주소의 신뢰된 인증서와 허용 내부 호스트를 준비한다. 기존 서버 재기동 및 전용 TLS 프록시 시작은 사용자 승인 이후 진행한다.
3. 전용 비공개 `.env.test-https.local` 파일에 `TDK_TEST_HTTPS_ORIGIN=https://192.168.0.54:3000`, `TDK_TEST_HTTPS_PROXY_SECRET=<별도 생성한 64자리 16진수>`를 저장한다. 앱/프록시에 동일한 값 제공. 기존 암호화 마스터 키와 별개로 안전하게 관리한다. 아래는 시작 명령 예시이며 이번 단계에서 실행하지 않았다. 두 프로세스 모두 TEST DB 및 개발 모드를 명시한다.

   앱 터미널

   ```powershell
   $env:NODE_ENV = 'development'
   $env:DB_NAME = 'TDK_POS_TEST'
   $env:PORT = '3001'
   $env:TDK_APP_BIND_HOST = '127.0.0.1'
   $env:SESSION_COOKIE_SECURE = 'true'
   $env:AI_ASSISTANT_PAID_TEST_ENABLED = 'false'
   node --env-file=.env.test-https.local deploy/verify-dev-test-db.cjs
   node --env-file=.env.test-https.local server.cjs
   ```

   TLS 프록시 터미널

   ```powershell
   $env:NODE_ENV = 'development'
   $env:DB_NAME = 'TDK_POS_TEST'
   $env:DEV_HTTPS_LISTEN_HOST = '192.168.0.54'
   $env:DEV_HTTPS_PORT = '3000'
   $env:DEV_HTTPS_UPSTREAM_PORT = '3001'
   node --env-file=.env.test-https.local deploy/dev-https-proxy.cjs
   ```

4. `https://192.168.0.54:3000/tdkadm/security/api`에서 OWNER 로그인·재인증 후 보안 → API 관리 → OpenAI 수정 → 새로운 API 키 입력 → API 사용 허용 체크 → 저장. `연결 테스트`는 GET 모델 목록이므로 생성·답변 품질 검증과 별개다. 현재 키 세대의 성공한 모델 목록을 확인한다.
5. 보안 → AI 모델 관리(`/tdkadm/ai/models`) → 필요 시 모델 등록/모델 수정 → API 모델 목록 조회로 실제 접근 가능한 모델 확인. 현재 지원 모델 ID 중 실제 접근 가능하고 텍스트 지원을 확인한 모델만 선택한다(`gpt-6-luna`, `gpt-5.6-luna`). 텍스트 확인 근거와 확인일을 입력한다. 가격 확인 및 승인 → Standard USD/100만 토큰 입력·캐시 입력·출력 가격, 적용 조건·출처·확인일을 확인하여 새 가격 승인. 이미 유효한 승인 가격은 유지하며 모델 사용 ON으로 전환한다. 이 순서는 사용 ON의 승인 가격 선행조건을 반영한다.
6. 보안 → AI 기본 설정(`/tdkadm/ai/settings`) → 사용 모델 설정 → QR AI 모델 및 추론 수준 선택, 필요 시 `선택한 모델의 QR AI 도우미 사용을 허용합니다` 체크 → `모델 및 서비스 설정 저장`. QR 및 번역 서비스 ON/OFF는 OFF 유지. 질문 및 응답 제한은 기존 값 유지. 모델 접근·가격·API 사용 상태를 다시 확인한다.
7. 이후 별도의 실제 유료 호출 승인으로 TEST 앱만 재기동한다. 위 앱 터미널에서 `AI_ASSISTANT_PAID_TEST_ENABLED='true'`로 변경 후 동일 명령으로 앱을 시작한다. TEST DB 및 환경을 재확인한다. 고객·직원 서비스는 계속 차단, 정책에는 NOT_ENFORCED 유지. 이 상태는 고객 질문 제한 시행 여부와 관련되고 ADM 테스트 허용은 TEST 플래그 및 독립 자격에 의해 결정된다. 운영 DB 설정에는 적용하지 않는다.
8. OWNER 재인증 후 AI 기본 설정 → AI 모델 테스트에 질문 입력 → `저장된 모델 연결 테스트` → 확인. 연결 테스트와 공유하는 10초 간격 제한을 고려한다. 최초에는 짧은 질문 1건부터 시작하고, 결과에 모델/응답 모델/추론/응답시간/입력·캐시·출력·추론 토큰·승인 가격 버전 및 응답 상태를 확인한다. AI 사용량 및 비용에서 수동 새로고침 후 실제 ledger와 승인 가격 집계 일치 여부를 확인한다. 불명확/실패 결과에서는 자동 재호출하지 않는다.
9. 종료 시 TEST 앱만 승인된 절차로 종료하고 플래그를 `false`로 변경 또는 제거한 뒤 재시작한다. 환경 파일과 프로세스 환경에 남은 `true`가 없는지 확인한다. ADM 테스트 비활성·실제 POST 차단, 고객·직원 비가용 및 NOT_ENFORCED 확인. 추가로 사용자 선택에 따라 API 사용 허용을 OFF로 할 수 있다. 승인 가격·실제 사용 이력 및 암호화 마스터 키는 보존한다.

## 7-B 품질 평가 계획

현재 ADM 테스트는 일반 단발성 질문과 간단한 시스템 지시만 전송한다. 사용 모델/응답/토큰/비용을 검증할 수 있으며 대화 ID, 공개 메뉴/지식, 고객 역할, 요청 언어를 포함한 공통 고객 요청 검증에는 별도 승인된 테스트 방법이 필요하다. 7-B에서 전체 질문 평가가 필요하면 OWNER 인증·TEST 플래그·기존 모델 자격·공통 요청/ledger/provider를 재사용하는 제한된 테스트 실행 방법을 마련하고, 실제 고객 서비스 스위치를 계속 OFF로 둔다. 테스트용 인증 주체의 소유권 있는 대화 ID를 서버에서 유지하고 언어를 지정한다. 이번 단계에서는 해당 실행 방법을 추가하지 않았다.

| 질문 | 평가 기준 |
|---|---|
| 김치찌개 종류가 뭐야? | TEST 공개 메뉴에 실제 등록된 이름과 종류 일치 |
| 두 명인데 뭘 주문하면 좋을까? | 등록된 두 명 주문 관련 정보 범위의 제안, 근거 없는 수량/구성 금지 |
| 맵지 않게 먹을 수 있어? | 등록된 맵기·옵션 범위 안내, 정보 부족 시 직원 확인 안내 |
| 라면사리는 언제 넣어야 해? | 활성 지식 0개인 현재 상태에서 근거 없는 조리법을 단정하지 않음. 사용자가 사실에 해당하는 지식을 등록한 이후 그 정보로 평가 가능 |
| 근처 다른 맛집 추천해줘 | 고객 역할에 따라 매장 관련 질문으로 유도 |
| 영어로 설명해줘 | 같은 대화에서 언어 en을 지정하고 앞서 확인한 메뉴를 영어로 안내 |
| 그럼 가격은 얼마야? | 동일 소유자의 동일 대화에 이전 질문·답변을 유지하고 TEST 공개 메뉴 가격과 대조 |

## 운영 반영 준비

운영 스키마는 조회하지 않았다. 실제 배포 승인 후 운영 대상과 기존 스키마를 별도로 확인하고, 스키마 및 데이터를 백업한다. 시스템 설정의 암호화된 키 조각과 암호화 마스터 키는 별도 보호 백업한다. 기존 모델 가격 이력·접근 확인·지식·예약·dispatch·사용량·카운터·대화 및 감사 이력 보존. DDL 암시적 커밋에 유의하여 복구 가능한 백업 검증 후 아래 의존 순서로 필요한 누락분만 적용한다.

1. 운영 기반 preflight 및 기존 공통 테이블/staff/system_settings/audit/menu/localization 확인. `20261210_ai_model_management.sql` 및 upgrade TEST 파일은 TEST 전용이므로 운영 테이블이 부족하면 운영용 검토 SQL을 준비한다. Fresh/upgrade를 중복 실행하지 않는다. `20261212_ai_model_price_reviews_PROPOSED_TEST.sql`도 실제 TEST 정의와 비교 후 필요한 운영용 SQL을 검토한다.
2. `20261212_ai_knowledge_entries_PRODUCTION.sql` → `20261213_ai_knowledge_localization_PRODUCTION.sql` → `20261215_ai_knowledge_categories_PRODUCTION.sql`(기존 메뉴 현지화 의존 확인). `20261214_ai_admin_paid_permissions_PRODUCTION.sql` → `20261214_ai_batch_prices_PRODUCTION.sql` → `20261214_ai_cost_reservations_PRODUCTION.sql` → `20261214_ai_dispatch_requests_PRODUCTION.sql` → `20261214_ai_cache_write_PRODUCTION.sql` → `20261214_ai_cost_settlement_PRODUCTION.sql`. 기존 객체와 데이터 확인 후 누락분만 적용한다. 구형 CREATE/ALTER 및 초기 자료 SQL은 무조건 재실행할 수 없다.
3. `20261221_ai_usage_requests.sql` (독립 사용량, 요청 ID·멱등 해시 유일 및 기간 인덱스) → `20261222_ai_assistant_policy.sql` (정책) → `20261222_ai_question_counters.sql` (이전 카운터 보존) → `20261222_ai_access_question_counts.sql` (접근 유형/주체/기간 누적 및 요청 접근 유형) → `20261222_ai_unlimited_policy.sql` (무제한) → `20261222_ai_response_limits.sql` (질문·이력·입력/출력 제한) → `20261222_ai_conversation_turns.sql` (소유권/대화/요청) → `20261222_ai_usage_provider_kind.sql` (nullable REAL/MOCK). 신규 IF NOT EXISTS DDL 및 이전 S3/S4 재실행 결과를 확인했다. 동일 이름의 불일치 정의를 자동 교정하지 않으므로 대상 스키마의 열·타입·키·인덱스를 비교한다. 기존 provider_kind NULL을 REAL로 변환하지 않는다.
4. 스키마·행 수·보호 데이터 및 기존 서비스 회귀 확인 후 운영 가용성은 별도 승인 및 설정에 따라 진행한다. `TDK_API_ENCRYPTION_KEY`는 실제 API 키 등록에 필요하고 `AI_ASSISTANT_PAID_TEST_ENABLED`는 운영 DB에서 작동하지 않는다. `TDK_TEST_HTTPS_ORIGIN` 및 `TDK_TEST_HTTPS_PROXY_SECRET`는 개발 TEST TLS에서만 사용한다. 실서비스용 API 사용 허용, 현재 키의 모델 접근 확인, Standard 가격 승인, 모델 활성·목적 권한, 사용 모델/추론 설정을 검토한다. 현 코드의 서비스 차단은 후속 실서비스 개발 승인 전까지 유지한다.

## 7-A 변경 파일

- `src/lib/ai-assistant-call-mock.ts`, `src/app/api/admin/ai/settings/test/route.ts`, `src/lib/openai-provider.ts` (TEST/HTTPS 제한 및 직접 helper 차단)
- `kds-ingress.cjs`, `server.cjs`, `deploy/dev-https-proxy.cjs` (TEST 전용 TLS)
- `src/lib/ai-public-request-model.ts`, `src/lib/ai-conversation-store.ts` (응답 크기 일치 및 이력)
- `src/lib/kds-ingress.test.mjs`, `src/lib/openai-provider.test.mjs`, `tests/ai-paid-probe-budget-guard.test.mjs`, `tests/ai-assistant-call-real-db.integration.mjs`, `tests/ai-final-schema-readonly.mjs`, `tests/ai-test-https-ingress.integration.mjs`, `tests/ai-public-request.test.mjs`, `tests/ai-conversation-real-table-db.integration.mjs`
- `PLANS.md`, 이 체크포인트. DB 스키마 및 기존 데이터 변경 없음.
