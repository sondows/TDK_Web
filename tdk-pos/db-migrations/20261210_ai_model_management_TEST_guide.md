# AI-2A-2a TEST DB 적용 안내

이 문서는 `TDK_POS_TEST` 전용이다. SQL 파일은 명시적으로 이 DB를 선택한다. 운영 DB에는 적용하지 않는다. 애플리케이션 계정에는 계속 해당 TEST DB의 SELECT, INSERT, UPDATE, DELETE만 있으면 된다. CREATE/ALTER 권한은 별도 DB 관리자가 직접 실행할 때 사용하며, 권한을 애플리케이션 계정에 부여하지 않는다. 비밀번호를 이 문서나 채팅에 기록하지 않는다.

2026-12-10 확인 시 TEST DB에는 이전 초안의 5개 테이블이 이미 있으며 각각 0행이다. 현재 계정은 CREATE/ALTER 권한이 없으므로 아래 SQL을 실행하거나 실제 구조를 변경하지 않았다. 연결 시점에 다시 검사해야 하며, 행이 있거나 구조가 다르면 변경안을 실행하지 말고 구조와 데이터 보존 방안을 별도로 검토한다. SQL은 아직 실제 서버에서 실행 검증하지 않았다.

## 적용 전

HeidiSQL 또는 phpMyAdmin에서 별도 DB 관리자 계정으로 접속하고 TEST 서버와 `TDK_POS_TEST`를 선택한 후 다음을 실행한다. 결과에서 데이터베이스 이름이 정확히 `TDK_POS_TEST`인지 확인한다. 다른 DB이면 중단한다.

```sql
SELECT DATABASE() AS current_db, CURRENT_USER() AS account, VERSION() AS server_version;
SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = 'TDK_POS_TEST'
  AND TABLE_NAME IN ('ai_models','ai_model_prices','ai_model_discovery_snapshots','ai_model_discoveries','ai_model_safety_policy')
ORDER BY TABLE_NAME;
```

테이블이 존재하면 각각 `SHOW CREATE TABLE ai_models;`와 같은 명령으로 다섯 테이블 정의를 조회하고, 각 테이블에 대해 `SELECT COUNT(*) FROM ai_models;`와 같은 명령으로 행 수를 확인한다. 이름은 위 목록을 사용한다. 기존 테이블은 삭제하거나 초기화하지 않는다. 아래 작업 전 TEST DB의 적절한 백업과 복구 수단을 관리자가 확인한다.

## 실행할 파일 선택

* 다섯 테이블이 모두 없는 신규 TEST DB: `20261210_ai_model_management.sql`을 SQL 편집기에서 열어 실행한다.
* 다섯 테이블이 모두 있고 **이전 AI-2A-2 초안과 정의가 동일하며 모두 0행**: `20261210_ai_model_management_upgrade_test.sql`을 연다. 현재 확인된 TEST DB는 이 경우다. ALTER 전에 다시 직접 확인한다.
* 일부만 있거나, 정의가 다르거나, 행이 하나라도 있으면 두 파일 모두 실행하지 않는다. 임의 삭제·재생성 없이 DBA가 실제 정의와 데이터를 검토한다.

HeidiSQL에서는 왼쪽에서 `TDK_POS_TEST`를 선택한 뒤 쿼리 탭에 선택한 파일을 열고, phpMyAdmin에서는 해당 데이터베이스의 SQL 탭에 파일 내용을 불러온다. 실행 도구의 **오류 시 계속 실행** 옵션은 끄고 문장 단위로 실행하며 각 결과를 확인한다. 파일의 `USE TDK_POS_TEST`도 확인한다. 두 파일을 모두 실행하지 않는다. 이미 적용된 스크립트를 재실행하지 않는다.

## 실행 후 확인과 부분 적용

다시 `SELECT DATABASE()`와 위 테이블 목록을 확인하고, 다섯 테이블 각각 `SHOW CREATE TABLE`을 실행해 열, 타입·NULL, 기본값, 인덱스, CHECK, 외래키, InnoDB 및 모델 ID의 `ascii_bin`을 SQL 파일과 비교한다. 특히 `ai_models_current_price_fk`, `ai_model_prices_model_fk`, `ai_model_discoveries_snapshot_fk`와 `ai_price_*` 제약을 확인한다. 단순히 테이블이 존재한다는 사실은 일치의 증거가 아니다.

MariaDB DDL은 암묵적으로 커밋된다. 오류가 나면 즉시 중단하고 이미 성공한 각 문장의 `SHOW CREATE TABLE` 결과를 보존한다. 전체 파일을 무조건 재실행하거나 `DROP TABLE`로 복구하지 않는다. DBA가 백업과 현재 정의를 비교해 **아직 적용되지 않은 문장만** 별도로 검토·실행한다. 일부 문장만 실행된 경우 신규 설치 파일이나 업그레이드 파일을 통째로 다시 실행하지 않는다. 데이터가 생성된 상태라면 변경 전에 데이터 보존 및 제약 위반 여부를 따로 점검한다.

현재 가격 포인터는 복합 외래키로 다른 모델의 가격 버전을 참조하지 못한다. 승인 가격만 현재 가격으로 설정하는지, 유효 기간이 겹치지 않는지, 가격 인상 시 검토 대기 상태를 원자적으로 변경하는지는 DB 제약만으로 보장되지 않는다. AI-2A-2b에서 모델 행 잠금·변경 번호·단일 트랜잭션으로 구현하고 별도 동시성 테스트가 필요하다. 직원 ID는 이력 보존을 위해 외래키 없이 당시 ID를 저장하며, 작성 시 인증된 관리자 검증은 애플리케이션 책임이다. 모델 ID는 별도 숫자 ID 없이 대소문자를 구분하는 실제 API ID가 내부 기본키다. `ascii_bin`에서도 후행 공백은 비교상 문제가 될 수 있으므로 서버에서 기존 모델 ID 허용 문자 정규식을 반드시 적용한다.
