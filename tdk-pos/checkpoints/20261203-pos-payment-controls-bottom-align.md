# TDKPOS 결제창 주요 버튼 하단 정렬 체크포인트

## 변경 내용

- `src/app/pos/PaymentModal.tsx`의 CashBox와 키패드 열은 기존 CSS Flexbox 구조를 유지하면서 주요 결제 버튼 그룹에 `mt-auto`를 적용했다.
- 카드·현금·기타 버튼은 가운데 CashBox 아래쪽에 한 줄로 유지하고, 결제완료 버튼은 그 바로 아래 배치했다. 기존 크기·색상·활성 조건·이벤트 핸들러는 변경하지 않았다.
- 가운데 열과 오른쪽 키패드 열의 하단 패딩을 맞추고, 오른쪽 결제초기화·영수증 그룹도 `mt-auto`로 하단에 고정해 두 열의 마지막 버튼 하단을 정렬했다.
- CashBox 제목, 총 결제금액, 쿠폰 상세 및 결제 내역은 상단/중간 영역에 그대로 두었다. 쿠폰 상세가 길어질 때는 결제 내역 영역이 스크롤되고 버튼 그룹은 하단에 유지된다.
- `tests/promotion-orders.integration.mjs`에 쿠폰 상세가 표시된 Chrome 화면의 겹침·하단 정렬 확인을 추가했다. 검증은 결제완료 버튼을 텍스트로 찾아 실제 버튼을 측정한다.

## 검증 결과

- TypeScript `npx tsc --noEmit`: 통과
- 변경 파일 ESLint: 통과
- 테스트 파일 `node --check`: 통과
- `git diff --check`: 오류 없음
- Chrome 개발 통합 검증 `promotion-orders.integration.mjs --browser`: 통과. 현금·카드·이체 및 혼합 결제, 부분 결제, 쿠폰, 프로모션, 영수증, 일행 결제, 중복 결제 및 정산 회귀 시나리오를 확인했다. 쿠폰 상세 화면에서도 버튼 겹침이 없고 가운데/오른쪽 하단이 정렬됐다. 테스트용 데이터는 정리됐다.
- 프로덕션 빌드 `npm run build`: 통과. 기존 `menu-image-storage.ts`의 동적 파일시스템 경로 추적 경고 2건이 출력됐으며 빌드는 성공했다.
- 별도 `visit-coupon.integration.mjs` 실행은 테스트 DB에 `20261201_party_group_customer.sql` 마이그레이션이 없어 사전 조건에서 중단된다. DB 스키마는 변경하지 않았다.
- 실제 카드 단말기 승인/거절은 로컬 Chrome 검증 범위에 포함되지 않는다.
- 운영 DB, Git 커밋·푸시, NAS 배포는 수행하지 않았다.
