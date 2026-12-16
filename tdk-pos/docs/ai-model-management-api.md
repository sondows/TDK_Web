# AI-2A-2b 모델 관리 API

`/api/admin/ai/models`는 기존 ADM 신뢰 기기·최고관리자·보안 재인증을 요구한다. 변경 POST는 기존 검증된 HTTPS 또는 로컬 개발 진입과 동일 출처가 필요하다. 이 문서는 서버 계약이며 고객용 API가 아니다. 실제 고객 서비스와 신규 정책의 공통 호출 연동은 아직 비활성이다.

* `GET /api/admin/ai/models`는 `models`, `safetyPolicyConfigured`를 반환한다. `?modelId=...`는 개별 모델과 `prices` 이력을 반환하고 없으면 404다. 각 모델은 `accessStatus`, `orderPolicyEligible`, `translationPolicyEligible`, `callable`을 포함한다. `callable`은 이후 제공자 통합 전까지 false다. 가격은 USD/100만 토큰의 십진 문자열이다.
* `POST` JSON `action: "register"`는 `modelId`, `displayName`, 선택 `notes`를 받는다. 최초 사용 스위치는 모두 OFF다.
* `action: "update"`는 `modelId`, `revision`, `displayName`, `notes`, `textVerified`(boolean), `textSource`, `textVerifiedAt`(YYYY-MM-DD 또는 null), `shutdownAt`(UTC ISO 또는 null), `enabled`, `orderEnabled`, `translationEnabled`를 받는다. ID는 변경할 수 없다. 새 사용 허용에는 현재 세대의 성공한 목록 접근, 공식 텍스트 근거, 유효한 승인 가격과 가격 조건이 필요하다. 키 미등록·목록 미확인 시 승인할 수 없다.
* `action: "approvePrice"`는 관리자 수동 승인이다. `modelId`, `revision`, `currentPriceVersion`, `pendingReviews`(ID·revision 목록), 세 가지 십진 단가, `cacheStatus: "PRICED"`, `serviceTier: "default"`, `currency: "USD"`, `unitTokens: 1000000`, `contextProfile: "SHORT_272K"`, `surchargeProfile: "NONE_FOR_REQUEST"`, `conditions`, 공식 `sourceUrl`, `verifiedAt`, `effectiveFrom`, `boundedRatesVerified: true`가 필요하다. 관리자가 공식 자료를 직접 확인하며 서버가 공식 가격을 자동 검증하지 않는다. 지원 범위를 벗어나거나 추가 과금이 불명확하면 승인하지 않는다. 기존 가격·검토·차단 상태와 감사 기록은 하나의 트랜잭션으로 처리한다.
* `action: "seedReviewed"`는 기존 코드에서 검토된 두 모델만 없는 경우 등록한다. 이미 있는 모델과 가격은 덮어쓰지 않는다. 초기화는 접근 가능성을 확인하지 않고, 상한 미설정·요금 조건의 상한 미확인 상태에서는 실제 호출 가능하지 않다. 운영 실행은 별도 배포 및 데이터 적용 절차가 필요하다.

잘못된 입력·승인 조건은 400, 미인증 401, 권한 없음 403, 재인증 필요 428, 없는 모델 404, 동일 ID 또는 오래된 revision은 409다. API는 모델을 물리 삭제하지 않는다. 모델 승인과 가격 버전·가격 이력은 관리자 입력과 감사 기록이며 공식 사이트와 자동 동기화되지 않는다. `ai_model_safety_policy`의 상한이 NULL이면 정책 적격은 false이며 임의의 상한을 정하지 않는다. 관리자 입력의 요금 조건 확인은 비용 예산 집행 기능을 대신하지 않는다.

관리자 수동 OpenAI 모델 조회 결과는 현재 키 세대와 UTC 확인 시각에 연결된 `ai_model_discovery_snapshots`/`ai_model_discoveries`에 저장된다. 실패 시 해당 목록은 무효화되고 키 변경 시 세대가 달라 이전 목록은 사용되지 않는다. 스냅샷의 DATETIME은 UTC로 저장한다. 모델 목록 API가 제공하지 않는 텍스트 지원 또는 가격을 임의로 추론하지 않는다.

## 수동 가격 관리

관리자는 [OpenAI 공식 가격표](https://developers.openai.com/api/docs/pricing)를 직접 확인하고 USD/100만 토큰 가격과 적용 조건을 입력한다. 이전 자동 가격 조회·파싱·자료 지문 방식은 폐기되었다. 모델 목록 조회는 별도 기능으로 유지한다.

자동 검증 과정에서 남은 미해결 검토는 관리자가 모든 대상과 revision을 확인하고 수동 승인할 때 기존 검토 이력을 보존하며 종료한다. 지원하지 않는 과금 조건, 별도로 해결해야 할 검토, 가격 안전 상한 미설정·초과 및 기존 접근/승인/runtime 조건은 호출을 차단한다. 같은 가격 및 적용 범위는 새 가격 버전을 만들지 않고 수동 확인 감사 기록만 추가한다.
