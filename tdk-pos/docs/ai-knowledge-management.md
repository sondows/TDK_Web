# AI-2B-1 관리자 지식 관리 기반

이 단계는 관리자 전용 저장 기반이며 고객 상담 API, 프롬프트 조립, 번역 및 실제 AI 호출을 제공하지 않는다. 기존 매장명·주소·전화는 `store-info`, 영업 일정은 기존 QR 영업시간 설정에서 읽는다. 음식 안내는 메뉴 ID에 연결하고 이름·가격을 별도로 저장하지 않는다. 운영 규칙의 원본 설정은 이 API가 바꾸지 않는다.

`GET /api/admin/ai/knowledge`는 유효한 ADM 직원 세션과 신뢰된 ADM 기기를 확인한 후 안내 항목, 기존 메뉴 목록과 매장명·주소·전화 및 영업 일정을 반환한다. 최고관리자 권한이나 별도 보안 재인증은 필요하지 않다. 서버 내부 설정과 API 키, 직원 개인정보는 반환하지 않는다.

`POST /api/admin/ai/knowledge`는 유효한 ADM 직원 세션과 신뢰된 ADM 기기, 동일 출처와 검증된 HTTPS 또는 기존 로컬 개발 ingress가 필요하다. 작성자는 서버에서 인증된 직원으로 기록한다. 등록은 `entryId: null, revision: null`, 수정은 현재 `entryId` 및 `revision`을 전달한다. 동시에 변경된 항목은 409다. 삭제 대신 `enabled: false`로 비활성화한다. 수동 입력 데이터는 검증된 고객 안내 자료이며 향후 시스템 지시로 취급해서는 안 된다. API 관리 및 AI 설정·모델 관리는 기존 최고관리자 재인증 정책을 유지한다.

```json
{
  "entryId": null,
  "revision": null,
  "entry": {
    "kind": "FAQ",
    "category": "식사 방법",
    "menuId": null,
    "title": "관리자가 확인한 질문",
    "content": "관리자가 확인한 답변",
    "foodDetails": null,
    "enabled": false,
    "sortOrder": 0
  }
}
```

`kind`는 `STORE`, `FOOD`, `GUIDE`, `FAQ` 중 하나다. STORE 분류는 `INTRO`, `PARKING`, `TAKEOUT`, `DINE_IN`, `PAYMENT`, `POLICY`, `OTHER`이고 별도 주소·가격·영업시간 필드는 없다. 다만 자연어 내용에 기입된 변경 가능한 사실은 자동으로 검증되지 않으므로 관리자가 기존 정보와 중복하지 않도록 확인해야 한다. FAQ는 선택적으로 메뉴를 연결하며, FOOD는 기존 메뉴 ID가 필수이고 메뉴마다 한 건이다. 메뉴가 중지되거나 QR에서 숨겨져도 안내는 삭제하지 않는다. 향후 고객 제공 단계에서 해당 메뉴의 현재 판매·QR 표시 상태를 반드시 재검사해야 한다.

연결된 메뉴의 물리 삭제는 외래 키가 거부한다. 안내와 메뉴는 비활성화로 보존하며, 물리 삭제가 필요한 경우 참조 정리 정책을 먼저 정해야 한다.

FOOD의 `foodDetails`는 `allergyStatus` (`UNKNOWN` 또는 `CONFIRMED`)와 선택적 문자열 `features`, `taste`, `spiciness`, `ingredients`, `composition`, `recommendedFor`, `pairings`, `serving`, `allergyNotes`, `other`로 구성한다. 미확인 시 알레르기 메모는 비워야 하고, 확인됨은 확인된 메모가 필요하다. 확인 여부는 직원 입력을 뜻하며 서버가 알레르기 안전성을 검증한 것은 아니다. 가격, 자동 번역 및 매장 정보의 복제 저장은 지원하지 않는다.

## TEST DB 적용

Codex 계정에는 `CREATE` 권한이 없었지만 사용자의 적용 후 `TDK_POS_TEST`에서 테이블과 외래 키·CHECK 제약이 존재함을 확인했다. 이미 존재하므로 [TEST 전용 SQL](../db-migrations/20261212_ai_knowledge_entries_TEST.sql)을 다시 실행하지 않는다. MariaDB DDL은 자동 커밋되며 운영 DB에는 이 SQL을 실행하지 않는다.

적용 후 프로젝트 디렉터리에서 다음 통합 검증을 실행할 수 있다. `.env.local`과 실제 연결이 모두 `TDK_POS_TEST`여야 한다. 기존 메뉴는 참조만 하며 합성 직원·FAQ·음식 안내·감사 행은 트랜잭션을 롤백한 뒤 별도 연결로 잔존 여부를 확인한다. 기존 음식 안내가 없는 메뉴가 하나 필요하다.

```powershell
cd 'D:\10_프로그래밍_소스\01_TDK_Web\tdk-pos'
node --experimental-transform-types --conditions=react-server --experimental-loader ./tests/ai-knowledge-db-loader.mjs tests/ai-knowledge-db.integration.mjs
```
