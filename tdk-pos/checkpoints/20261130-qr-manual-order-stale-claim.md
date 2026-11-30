# 수동 허용 상태에서 QR 주문 전송이 비활성화된 원인과 수정

## 11월 30일 07:11 전후 확인 결과

- 운영 DB `TDK_POS`의 같은 저장 시점에 기록된 설정은 `MANUAL`, 수동 허용 `true`, 지정 시간 `11:00~21:00`, 주문인증 `true`였다. 신고한 ADM 표시값과 일치한다. 공개 메뉴 서버 렌더링도 `MANUAL`, `availability.allowed=true`, `authEnabled=true`, `authUnavailable=false`를 반환했다.
- 운영 DB에는 1번 테이블에서 07:09:37에 생성된 활성 QR 세션과 `CANCELLED`된 이전 회차 1074가 있었다. 새 고객 세션은 이전 회차에 연결되지 않았고, 이전 대표 세션은 이미 `CLOSED`였다. 이전 회차의 대표 기록만 `CONFIRMED`로 남아 있었다. 07:00~07:25 창에 인증 발급이나 주문 생성은 없었다. 브라우저의 당시 네트워크 기록은 확보하지 않았다.
- 수정 전 `GET /api/qr/order-auth`가 같은 상태의 개발 DB에서 `allowed=true`, `authUnavailable=false`, `representativeState=STALE`를 반환했다. 기존 화면은 `STALE`를 전송 버튼의 실제 `disabled` 조건으로 사용하며 안내를 표시하지 않았다. POS의 `/api/table-cancellations`는 테이블 회차와 QR 세션을 닫고 초대를 만료시키면서 대표 기록을 정리하지 않았다. 결제·완료 경로에는 이미 권한 정리 호출이 있었다.
- 로컬 HEAD와 GitHub main은 `ef356738c48500176d422e52f8bf156129e262cf`로 일치했다. 운영 공개 메뉴 번들에 상태 조회와 `STALE` 차단이 있었으며, 이번 신규 안내는 없었다. 인증 쿠키 없는 운영 상태 API는 401과 `no-store`를 반환했다. NAS SSH의 비대화형 인증은 거부됐다. NAS HEAD·이미지 ID·컨테이너 전체 코드 SHA와 운영 고객의 인증된 상태 응답은 미확인이다.

## 실행 경로와 전송 차단

테이블 QR 진입은 활성 식별자·테이블 연결과 이용 회차를 확인하고 테이블 QR 쿠키를 발급한다. 주문 화면은 서버의 시간·인증 판정과 세션의 테이블 ID를 초기값으로 받고, 저장된 장바구니를 테이블 단위로 복원한다. 열린 화면은 5초 폴링, 포커스·페이지 복귀, 시간 경계와 클릭 직전에 정책을 읽는다. 상태 조회는 쿠키로 확인한 고객의 대표 상태를 함께 반환한다. 주문인증 ON의 첫 주문은 발급·검증 후 주문 POST로, OFF의 첫 주문과 확정 대표의 후속 주문은 주문 POST로 간다. 주문 POST가 최신 정책·세션·대표 여부를 검사하고 대표 선점과 주문 접수를 트랜잭션으로 처리한다.

| 전송 조건 | 신고 정황 및 재현 |
|---|---|
| `!cart.length` | 신고 화면에 품목 2개가 있었고, 수정 후 Chrome에서도 품목 2개로 검증 |
| `tableOrderBusy` | 재현 시 전송 시작 전이었음. 신고 당시 React 상태는 미수집 |
| `!orderingStatus?.availability.allowed` | 운영 렌더링과 개발 재현 모두 `false`. 시간 허용값은 `true` |
| `orderingStatus.authUnavailable` | 운영 렌더링과 개발 재현 모두 `false`. 운영 DB의 필요한 컬럼과 TV 상태 행 확인 |
| `OWN_PENDING`, `OTHER_PENDING`, `OTHER_CONFIRMED`, `STALE` | 개발 재현에서 `STALE`가 직접 차단. 종료된 과거 대표 기록을 가리키는 운영 DB 상태와 일치 |
| QR 세션·테이블 | 신고 시각에 활성 새 세션 확인. 수정 후 테이블 ID 누락 및 상태 API 401은 재스캔 안내 표시 |
| 상태 조회 실패 | 일반 조회 오류는 정책 확인 실패로 차단. 수정 전 재현의 상태 API는 200이었음 |

`resolveQrOrderingAvailability`는 `BUSINESS_HOURS`일 때만 매장 영업시간을 읽는다. `MANUAL`은 수동 스위치, `SCHEDULED`는 지정 시간만 사용한다. 고객 화면의 영업시간 표시는 별도다. 저장 API와 정책은 같은 다섯 키를 쓰며, 누락 키에만 기본값을 적용한다. 기존 인증 환경변수의 런타임 참조는 없다. 일반 상태 조회의 `no-store`, 저장값, 공개 렌더링과 재현 결과에서 캐시나 중복 시간 검사로 인한 차단은 관찰되지 않았다.

## 수정

- `src/lib/qr-table-order-claims.ts`의 `readQrTableOrderClaimStatus`와 `getCurrentQrTableOrderClaim`이 동일 테이블의 `DINE_IN` 회차가 `CLOSED` 또는 `CANCELLED`로 확인된 `CONFIRMED` 대표 기록을 구분한다. 상태 GET은 조회만 한다. 발급·접수 요청은 테이블 잠금 안에서 해당 기록만 삭제한다. 사용 중인 회차, 승인 대기, 회차 관계를 증명할 수 없는 기록은 보호한다.
- `src/app/api/qr/order-auth/route.ts`는 새 상태 조회와 발급 경로를 사용한다. `src/app/api/qr/table-orders/route.ts`도 같은 기준을 사용한다. 유효한 두 자리 인증을 요구하는 최초 주문과 대표 선점은 기존 검사를 거친다.
- `src/app/api/table-cancellations/route.ts`는 POS 취소 트랜잭션 안에서 기존 `finishQrOrderAuthorizationForClosedVisits`를 호출한다. 기존 인증 시도를 차단하고 대표 기록을 해제한다. `QrMenuClient.tsx`는 세션 만료와 여전히 불일치하는 대표 기록의 안내를 분리한다.

## 검증

- 서울 기준 07:11과 요청한 나머지 시각, 휴무일에서 수동 ON/OFF를 모두 확인했다. 영업시간 시작·브레이크·휴무·임시 영업·공휴일·자정 넘김, 지정 시간의 시작 포함·종료 제외·자정 넘김과 07:00~09:00 운영을 시간 제어 테스트로 검증했다. 관련 단위 테스트 405개가 통과했다.
- `TDK_POS_TEST`의 로컬 서버에서만 날짜를 07:11로 고정했다. ADM 설정 저장 API 호출, Chrome 실 DOM에서 메뉴 두 개 추가, 버튼 활성·차단·복귀, 세 모드 전환, 열린 장바구니 보존, 인증 발급·만료·오입력·재시도·정답 후 접수, 인증 OFF 직접 접수와 HOS 대기·거절이 통과했다. 고정 시각 도구는 운영 소스에 포함하지 않는다.
- 개발 HTTP에서 취소 회차 잔여 기록을 재현하여 GET 읽기 전용, 수동 차단 상태 보존, 발급과 OFF 접수의 정리, 과거 주문 보존, 동시 선점과 중복 전송, HOS 승인·거절, POS 취소와 새 QR 스캔·접수를 확인했다. QR 진입·초대, TV-7C·7D와 PAY·COMPLETE, 관리자 설정 DB 저장·복원이 통과했다. 개발 설정과 테스트 행을 복원·정리했다. 기존 ADM 발급 테스트의 테스트 일련번호는 재사용하지 않는다.
- 언어·선풍기·KDS의 관련 단위 회귀는 통과했다. 실제 매장 기기, 운영 고객 세션 및 운영 HOS 승인 화면은 미검증이다.
- TypeScript, 변경 파일 ESLint, 추적 파일 및 신규 체크포인트 공백 검사, 프로덕션 빌드가 통과했다. 빌드에는 기존 `menu-image-storage.ts`의 동적 파일 추적 경고 두 건이 있었다.

운영 적용에는 승인된 코드 배포가 필요하다. 배포 후 1번 테이블에서 새 고객 상태가 `NO_REPRESENTATIVE`로 바뀌는지 확인한다. 정상 첫 주문이 인증과 승인 대기를 거치는지, POS 취소 후 다음 QR 사용자가 주문할 수 있는지 다시 확인한다. 운영 DB에는 읽기 전용 조회만 수행했다.
