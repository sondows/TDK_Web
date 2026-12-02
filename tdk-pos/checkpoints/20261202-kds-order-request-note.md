# TDKKDS 내부 주문 요청 ID 노출 오류

2026-12-02

## 원인과 수정

POS의 `/api/table-sessions/[sessionId]/orders`는 UUID `requestId`로 재요청을 판별하고, `orders.note`에 `tdk-order-request:<UUID>:<주문 본문 SHA-256>`을 기록한다. 요청 UUID는 중복 방지 비교에 쓰인다. `listKdsTasks`가 `orders.note`를 `orderNote`로 응답하고 KDS `KitchenClient`가 비어 있지 않은 `orderNote`를 `요청:`으로 렌더링해 식별자와 해시가 보였다.

`kds-model.ts`에 정확한 UUID와 SHA-256 형식을 판별하는 KDS 표시 함수를 추가하고, `kds-server.ts`가 응답을 만들 때 해당 문자열만 숨긴다. 문자열을 포함한 다른 정상 메모는 유지한다. 빈 값은 null로 반환해 기존 UI 조건에서 `요청:` 표시와 추가 공간이 생기지 않는다. 주문 ID 생성·저장·조회·재요청 비교, QR 승인, HOS 및 KDS 조리 상태 로직은 수정하지 않았다. DB 마이그레이션도 필요하지 않다.

QR 고객 요청사항은 `qr_orders.note`와 `qr_order_items.note`에 별도로 저장되며 POS 접수 때 KDS 품목의 `order_items.note`로 전달된다. KDS의 품목 메모 경로는 이번 수정에서 변경하지 않았다. POS 주문 API는 고객 메모를 받지 않고 내부 재요청 표식을 주문 메모에 저장한다.

## 검증

- KDS 메모 단위 테스트 3건에서 내부 표식 두 형식, 정상 고객 메모, ID와 비슷한 일반 문자열, 기존 메모, 공백·null 처리를 확인했다.
- KDS 조리 완료·취소, 냄비 시간 및 테이블 버튼 1~3단계 회귀 테스트와 함께 총 32건이 통과했다.
- TypeScript, 변경 파일 ESLint, `git diff --check`, 프로덕션 빌드 141페이지가 통과했다. 빌드에서 기존 메뉴 이미지 경로 추적 경고 2건이 출력됐다.
- 운영 데이터 변경과 마이그레이션은 수행하지 않았다. 기존 DB 표본 조회와 실제 Chrome KDS 화면 확인은 미실행 상태다.
