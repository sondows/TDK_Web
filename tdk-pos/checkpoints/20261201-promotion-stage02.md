# 프로모션 모듈 2단계 진행 기록

## 개발 DB와 기존 코드

- `TDK_POS_TEST`의 MariaDB 10.11.18에서 InnoDB 테이블 `promotions`, `promotion_events`, `promotion_versions`의 실제 구조를 조회했다. 행사 메뉴·사용 여부 복합 인덱스, 적용 이력의 요청 키 고유 인덱스와 회차·메뉴·행사 인덱스, 버전의 행사 ID·버전 복합 기본 키 및 관련 외래 키가 SQL 정의와 일치했다. 추가 DDL은 필요하지 않았다.
- 작업 시작 시 1·2단계 소스와 체크포인트가 미커밋 상태였다. 이번 작업은 행사 저장과 화면 보완에 한정했다.
- 자동 행사와 기존 POS 수동 할인은 각각 프로모션 테이블과 `discount_rules`·`table_session_discounts`를 사용한다. 관리 API의 저장 범위는 행사와 버전 두 테이블이다. 미리보기는 메뉴 정상가격을 읽어 엔진 계산 결과를 반환한다.

## 관리 기능과 API

TDKADM의 **메뉴 → 행사 관리** 경로는 `/tdkadm/menus/promotions`다. 기존 사이드바와 메뉴 관리 권한을 사용한다. 행사 목록에서 이름·유형·메뉴·조건·기간·ON/OFF·현재 상태를 확인하고 등록, 수정, 중지, 재개할 수 있다. 행사는 중지한 상태로 보관한다.

| 메서드와 경로 | 동작 |
| --- | --- |
| `GET /api/admin/promotions` | 목록, 현재 적용 가능 상태, 메뉴 선택 목록 조회 |
| `POST /api/admin/promotions` | 행사 등록 |
| `GET /api/admin/promotions/{id}` | 행사 상세와 현재 적용 가능 상태 조회 |
| `PATCH /api/admin/promotions/{id}` | 현재 `revision`을 포함한 전체 설정 수정 또는 `{ enabled, revision }`으로 ON/OFF |
| `POST /api/admin/promotions/preview` | `{ promotion, quantity }`의 예상 정상금액·할인·결제금액과 현재 상태 조회 |

- 지원 유형은 `N_PLUS_M`, `AMOUNT`, `PERCENT`, `FIXED_PRICE`다. N과 M은 양의 정수, 정액 할인은 개당 정상가격 이하, 정률 할인은 정수 1~100%, 행사가격은 0원 이상 정상가격 이하다. 메뉴 ID와 현재 정상가격을 서버에서 확인한다.
- 기간은 한국 시간이며 시작 포함·종료 제외다. 양쪽 시각을 비우면 상시이고 한쪽만 지정하면 해당 시작 또는 종료 경계를 사용한다. 메뉴 상태와 정상가격이 바뀌면 현재 적용 가능 상태에 반영된다. 목록의 중지 기능은 해당 조건이 유효하지 않을 때도 사용할 수 있다.
- 같은 메뉴의 저장을 메뉴 행 잠금으로 직렬화하고 전체 기간을 비교한다. 값을 바꾼 저장은 기존 버전 및 새 규칙을 같은 트랜잭션에서 보존한다. 수정 요청의 버전이 다르면 409를 반환한다. 적용 이력에 이미 기록된 규칙·단가·할인액은 당시 스냅샷으로 읽을 수 있다.

## 검증

| 구분 | 결과 |
| --- | --- |
| 개발 DB 직접 통합 | 중복 활성 행사 동시 저장과 버전 불일치 차단, 규칙 버전 보존, 중지 후 새 행사 등록 통과 |
| HTTP 및 개발 DB | 관리자 조회·등록·수정·중지·재개, 미로그인 401·권한 부족 403, 동일 출처 검사, 서로 겹치는 기간 409·인접 기간 허용, 동시 등록 한 건만 성공, 기존 메뉴 페이지 접근과 적용 이력 스냅샷 보존 통과 |
| 할인 미리보기 | 1,000원 김가루 2+1의 수량 1·2·3·4·6개 할인액 각각 0·0·1,000·1,000·2,000원. 1+1·3+1·정액·정률·행사가도 확인했다. 미리보기 호출로 생성된 적용 이력은 0건이다. |
| Chrome | 헤드리스 Chrome에서 실제 TDKADM 메뉴 링크 이동, 메뉴 선택, 2+1 미리보기 3,000원 → 2,000원, 등록, 3+1 수정, 목록 중지와 재개를 확인했다. 기존 로컬 개발 서버의 `localhost:3000`을 사용했다. |
| 단위·회귀 | 프로모션 계산·설정 7건을 포함한 API 경로·권한·POS·QR·HOS·매출 테스트 69건, 추가 결제·영수증·KDS 테스트 69건 통과 |
| 정적 검사 | TypeScript와 변경 파일 ESLint, `git diff --check` 통과 |
| 프로덕션 빌드 | 최종 소스로 `npm run build` 통과. 기존 `menu-image-storage.ts`의 동적 파일 경로 추적 경고 2건. |

DB·HTTP·Chrome 검증을 위해 생성한 데이터만 정리했다. `TDK_POS_TEST`를 확인한 로컬 서버에서 실행했고, 읽기 전용 재조회에서 임시 행사·메뉴·적용 이력·직원·회차 각 0건을 확인했다.

개발 서버가 실행 중이면 `node tests/promotion-admin-http.integration.mjs --browser`로 HTTP·DB·Chrome 검증을 재현할 수 있다. 개발 서버 주소를 바꿀 경우 환경 변수 `TDK_PROMOTION_TEST_BASE_URL`을 지정한다.

## 변경 파일

- 관리 화면 `src/app/admin/menus/promotions/`, 메뉴 링크 `src/lib/admin-navigation.ts`
- API `src/app/api/admin/promotions/`, 인증·오류 응답 `src/lib/promotion-admin-api.ts`, 경로 매니페스트 `src/lib/api-route-manifest.json`
- 입력·기간·적용 상태 `src/lib/promotion-admin-model.ts`, 트랜잭션·버전 스냅샷 `src/lib/promotion-admin.ts`, 버전 테이블 모델 `src/db/schema.ts`, 기존 버전 테이블 SQL `db-migrations/20261201_promotion_stage02_versions.sql`
- 검증 `src/lib/promotion-admin-model.test.mjs`, `tests/promotion-admin-db.integration.mjs`, `tests/promotion-admin-http.integration.mjs`, `tests/promotion-admin-browser.mjs`
- 작업 기록 `PLANS.md`, `checkpoints/20261201-promotion-stage01.md`, 이 체크포인트

## 3단계 선행 작업

`table_sessions.session_id` 내 POS·QR 확정 주문을 행사 ID와 적용 당시 버전별로 묶는 경계가 아직 필요하다. 주문 변경·취소에서 기존 스냅샷으로 할인 차액을 구하고, 회차 잠금과 요청 키 재시도에서도 동일 주문이 중복 반영되지 않는지 개발 DB에서 검증한 뒤 실제 주문 흐름에 연결한다.
