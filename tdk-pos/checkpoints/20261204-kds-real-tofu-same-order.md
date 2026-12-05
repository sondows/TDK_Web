# TDKKDS 실제 두부첨가 분리 조사 및 동일 주문 수정

## 실제 테스트 DB 조사

- `TDK_POS_TEST`에서 읽기 전용으로 확인한 10번 테이블은 table_id 10, 열린 session_id 3212, order_id 4114다. 꽁치 item 5347, 참치 item 5349, 두부 item 5351은 모두 같은 주문이다. 접수 시각은 모두 같은 주문의 `accepted_at`이며 `ordered_at`도 조회했다. 이 시간은 테스트 데이터이므로 운영 화면의 주문 시간이라고 단정할 수 없다.
- 찌개 둘은 기존 POT task 1886 하나에, 두부는 기존 SOLO task 1887에 보존되어 있었고 모두 WAITING이다. 두부 메뉴 25는 ADDON, KDS 표시 ON, 단순조리 ON, 구성품 0, 그룹 키 NULL이다. 찌개는 POT, 그룹 STEW다.
- `system_settings`에 주문 묶음 활성·시간 키가 없어 `getKdsOrderBundleSettings`는 기본 OFF/3분을 반환한다. 따라서 실제 이 테스트 DB 회차의 `cookingWindowKey`는 세 task 모두 null이다. 찌개 둘은 이미 같은 영속 task라 한 행이지만 `attachKdsOrderBundleAddons`의 단순조리 제외와 `linkedOrderBundleAddonTaskIds`의 묶음 OFF 조기 반환 때문에 두부가 별도 행이 된다.
- 사용자가 본 화면이 이 테스트 DB 회차인지, 혹은 운영 환경의 설정·시간·버전이 같은지는 확인되지 않았다. 그러므로 확인된 원인은 **이 테스트 DB의 실제 10번 주문**에 한정한다.

## 수정

- `attachKdsOrderBundleAddons`와 `linkedOrderBundleAddonTaskIds`가 묶음 OFF일 때만 동일 테이블·동일 회차·동일 주문의 유효 찌개와 ADDON을 연결한다. 다른 주문을 시간 창처럼 임의로 묶지 않으며, 기존 상태·취소·완료 요청 검증과 구성품 제외를 유지한다.
- 단일 SOLO 완료 요청에서는 관련 POT 조회를 생략한다. 영속 task ID·기존 이력, 공용 POS/일행 키, DB 설정을 변경하지 않는다.
- `tests/kds-tofu-diagnose.mjs`는 DB 이름을 이중 확인한 후 지정 메뉴·열린 10번 회차를 읽기만 한다. `tests/kds-real-tofu.mjs`는 별도 격리 주문을 생성하여 묶음 OFF 동일 주문 및 묶음 ON 서로 다른 주문을 검증하고 기존 호환 키가 들어 있는 ADDON task ID를 보존한다.

## 검증

- 묶음 OFF 실제 구조를 복제한 격리 주문: session 3249/order 4156의 POT task 1937과 ADDON task 1938, 창 키 null. Chrome에서 꽁치·참치·두부 한 박스, 두부 별도 버튼 없음, 시작과 두 task DONE 확인. 임시 데이터는 테스트 종료 시 삭제했다.
- 묶음 ON 격리 재현: session 3250의 POT task 1940·1941, ADDON task 1943, 주문 4157·4158, 동일 `cooking:2713:3250:4157`. Chrome 새로고침·시작·시간 설정·완료 통과, 기존 호환 키 변경 후에도 task ID 유지. 시작 취소는 API/DB에서 통과했다.
- 기존 KDS 단위·보호·대표 테스트 143건 통과, 찌개·테이블 API/DB 회귀 및 두 KDS 동시 요청 통과. 테스트 fixture 제거와 설정 복원 확인. TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드 통과. 빌드에는 기존 메뉴 이미지 추적 경고 두 건이 남았다.
- 첫 묶음 ON Chrome 완료 검증에서 HTTP 500이 한 차례 발생했으나 후속 두 실행에서 재현되지 않았다. 서버 오류 원인은 미확정이다. 실제 동일 주문 OFF 시나리오의 시간 선택 및 브라우저 시작 취소는 검증하지 않았으며, ON 시나리오에서 시간 선택과 API 시작 취소를 검증했다. 캡처 이미지는 보관하지 않았다.
- 운영 DB 접근, 실제 주문 수정, 커밋·푸시, NAS 배포는 하지 않았다.
