# TDKKDS HTTP 500 서버 로그 영구 적용 확인

작성: 2026-12-05. 여기서 영구 적용은 진단 코드를 최종 소스에 유지한다는 의미이며, 로그 자체의 무기한 보관을 의미하지 않는다.

## 현재 소스와 작업 범위

- 작업 전 Git 상태 확인: 기존 미커밋·미추적 파일 다수 존재. 모두 유지했다.
- `src/app/api/kitchen/tasks/[taskId]/route.ts`에는 이전 단계의 상시 로그가 이미 들어 있었다. 이번에는 제품 소스를 중복 수정하지 않고 그대로 유지했다.
- 기존 `POST`의 최종 catch는 `KdsActionError`를 먼저 기존 상태/메시지로 반환한 다음, 예상하지 못한 예외만 `logUnexpectedKdsError`로 기록하고 기존 HTTP 500을 반환한다.
- 이번 추가 변경은 `tests/kds-http500-logging.test.mjs`의 독립 HTTP 프로세스 회귀 테스트, 계획 및 본 체크포인트다. 제품 API에 강제 오류 분기를 추가하지 않았다.
- `KitchenClient.tsx`, 조리·POT·첨가·DB·인증·응답 계약·자동 재시도는 이번 작업에서 수정하지 않았다. 운영 DB/NAS 접속·커밋·푸시·배포는 하지 않았다.

## 기록 필드와 안전성

`[KDS_HTTP500]` 필드:

| 필드 | 값 |
|---|---|
| requestId | 서버 `node:crypto`의 `randomUUID()` |
| time | UTC ISO 시각 |
| method/path | POST 및 검증된 task ID의 경로 |
| action/taskId | 해당 요청의 검증된 action과 ID |
| elapsedMs | POST 함수 진입부터 catch까지 monotonic 처리 시간 |
| errorName/errorCode | 예외 이름 및 허용 형식의 오류 코드 |
| errorMessage/stack | 마스킹된 메시지와 `at` stack frame |

요청 ID는 예상 밖 오류 요청에서 생성하며 응답/DB에 저장하지 않는다. 정상 요청은 상세 로그를 만들지 않는다. 기존 KdsActionError(409 등)는 HTTP 500 로그 대상에서 제외한다.

원본 예외 객체를 통째로 출력하지 않는다. body·headers·SQL·parameters·cause를 출력하지 않고, 선택한 문자열만 기록한다. 비밀 환경값/DB 연결값/프로필 경로·따옴표 내부 값·URL·password/PIN/token/cookie/session 등의 필드·이메일·전화번호·SQL 문장을 가린다. stack은 frame만 남기고 길이를 제한한다. 비정형 임의 문자열의 모든 개인정보를 탐지하는 범용 보장은 아니므로, 새 예외 유형의 로그 공유 전에는 마스킹 결과를 확인해야 한다.

로그 생성/출력 전체의 try/catch가 있어 출력 실패로 기존 500 응답 처리가 깨지지 않는다. 본 처리 범위는 기존 task route catch 내부다. 기존 catch 밖 인증 예외나 table 전용 route까지 예외 경계를 변경하지 않았다.

## 로그 회귀와 실제 출력

명령: `node --test tests/kds-http500-logging.test.mjs` — **4 PASS / 0 FAIL**.

1. 처리되지 않은 예외를 모의하여 UUID/time/action/task/error code/message/stack/elapsedMs 및 민감값 비노출 검증.
2. 정상 요청/409에는 HTTP 500 로그 없음, 기존 응답 유지 검증.
3. console.error 자체 실패 시에도 기존 500 JSON 유지 검증.
4. 신규 검증: 독립 Node 프로세스를 두 번 새로 시작하고, 각 프로세스가 현재 route 소스를 디스크에서 읽어 실행한다. DB·인증 의존성만 모의하고 로컬 HTTP POST → 실제 route POST → 실제 stderr의 `[KDS_HTTP500]` → 기존 500 JSON까지 검증했다. 두 프로세스의 requestId가 다르고 오류 코드/frame이 있으며 테스트 민감값이 없는지 확인했다. 각 서버는 종료 후 정리한다.

이는 실제 OS 프로세스 재기동과 stderr 출력 검증이며, 사용 중인 Next 개발 서버 자체를 종료/재기동하거나 실제 DB 예외를 발생시킨 검증은 아니다. 기존 개발 서버를 유지한 상태에서 task API에 비인증 POST를 보내 기존 401 JSON을 확인했다. 실제 간헐 500 재현이나 근본 원인 조사는 이번 범위에서 수행하지 않았다.

## 실제 로그 확인 위치와 보관 한계

### 로컬 개발

현재 실행 방식은 `npm run dev` → `node server.cjs`이며 `console.error`는 이 Node 프로세스의 stderr, 즉 실행 터미널에 출력된다. `[KDS_HTTP500]`로 찾고 time/task/action으로 요청을 대조한다. 요청 ID는 서버 로그 안에서만 확인한다.

별도 로그 파일 저장/회전 기능은 없다. 터미널 스크롤백 또는 실행 도구의 출력 보존 범위를 벗어나면 로그를 잃을 수 있다. 독립 프로세스 테스트의 실제 stderr는 부모 테스트 프로세스가 수집·검증하며 제품용 장기 로그 파일을 생성하지 않는다.

### 향후 NAS 적용 후

현재 `Dockerfile`은 `npm run start`로 실행하고, `docker-compose.yml` 서비스명은 `tdk-pos`다. 배포 디렉터리에서 다음 읽기 명령으로 확인한다. 이번에 NAS에서 실행하지 않았다.

```sh
docker compose logs --timestamps --since 10m tdk-pos
docker compose logs --timestamps -f tdk-pos
```

단일 컨테이너 명칭을 운영자가 확인한 경우 `docker logs --timestamps --since 10m <컨테이너명>`도 가능하다. 컨테이너 stderr를 수집하는 Docker 로깅 구성이 필요하다.

저장소 Compose에는 `logging`, `driver`, `max-size`, `max-file`이 없고 로그 파일용 volume도 없다. `restart: unless-stopped`는 서비스 재시작 정책이며 로그 보존 정책이 아니다. 실제 Docker daemon의 driver/회전/보존 설정 및 NAS 관리 UI는 접속하지 않아 미검증이다. 그러므로 저장 위치나 보존 기간을 특정할 수 없으며 컨테이너 교체·제거 또는 로그 회전으로 과거 기록이 사라질 수 있다. 새 저장 인프라/설정은 도입하지 않았다.

운영자가 추후 확인할 항목은 컨테이너 `.HostConfig.LogConfig`와 daemon logging driver다. 이때 전체 환경변수나 인증정보를 출력하지 않는다. 생산 빌드 이미지에 소스 변경이 들어가야 적용되며 기존 NAS 이미지에는 이번 작업이 배포되지 않았다.

## 품질 검사

| 검사 | 결과 |
|---|---|
| 로그 회귀 | 4 PASS |
| 전체 KDS | **27개 파일 / 224 등록 / 218 PASS / 0 FAIL / 0 SKIP / 6 TODO** |
| TypeScript | PASS — `node node_modules/typescript/bin/tsc --noEmit` |
| route/변경 테스트 ESLint | PASS |
| `git diff --check` | PASS — 기존 LF/CRLF 경고만 존재 |
| 프로덕션 빌드 | PASS — 기존 `menu-image-storage.ts:18,34` 경고 2건, 신규 경고 없음 |

전체 KDS는 현재 `src/lib`, `tests`의 `kds-*.test.mjs`를 각 파일별로 `--experimental-strip-types --experimental-loader ./tests/tdktv-auth-code-ts-loader.mjs --test`로 실행했다. 파일별 결과는 `.codex-backups/kds-persistent-logging-test-results.json`에 남겼다. 이전 실제 실행 217 PASS에서 이번 독립 프로세스 회귀 1건이 추가되어 218 PASS가 됐다. 과거 문서의 218 집계를 그대로 재사용한 것이 아니다. 남은 TODO 6건은 수정하지 않았다.

## 최종 diff와 미검증

- 최종 `git diff -- src/app/api/kitchen/tasks/[taskId]/route.ts`에는 `logUnexpectedKdsError`, `[KDS_HTTP500]`, UUID/time/elapsedMs, 마스킹, catch 호출이 실제로 남아 있다. 정상/409 분기 뒤의 500 로그를 제거하지 않았다.
- 이번 작업 전후 route 내용을 유지했으므로 제품 코드의 추가 기능 변화는 없다. 기존 다른 변경도 되돌리지 않았다.
- 독립 모의 HTTP 프로세스 두 번 기동/출력은 검증했으나 기존 Next 개발 서버 재시작 후 실제 500 발생 검증은 미실행이다. 제품 강제 오류 분기를 추가하거나 정상 DB를 고의로 깨지 않았다.
- NAS 배포/실제 로그 수집·daemon 보존 기간은 미검증이다. 운영 반영으로 보고하지 않는다.
- 로그 영구 소스 유지와 모의 회귀·품질 검사는 완료했으며, 실제 오류의 근본 원인 판정은 이번 범위 밖이다.
