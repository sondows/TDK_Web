# ADM 마우스 휠 계측

## 상위 레이어 빠른 확인

1. 오류가 나는 ADM 탭에서 `F12` → **Console**을 열고 [adm-scroll-diagnostics.js](./adm-scroll-diagnostics.js) 전체를 실행합니다.
2. 스크롤이 안 되는 **오른쪽 본문 위**에서 휠을 두 번 내립니다. 왼쪽 메뉴에서도 오류가 나면 메뉴 위에서 반복합니다. 팝업을 닫은 뒤 발생하는 오류라면, 닫기 전 팝업 내부와 닫은 직후 같은 화면 위치에서 각각 돌립니다. 두 위치 사이에 1초 정도 기다립니다.
3. 마지막 입력 1초 뒤 Console에서 `copy(admScrollDiag.report())`를 실행합니다. 복사한 JSON과 어떤 화면에서 휠이 멈췄는지만 전달하면 됩니다. 이벤트가 기록되지 않았더라도 JSON을 복사해 주세요.

## 첫 번째 기록

1. 평소 사용하는 Chrome에서 오류가 나는 ADM 화면을 엽니다. 개발 또는 운영 중 어느 환경인지 메모합니다. 처음에는 평소 창 크기와 캐시 상태 그대로 재현합니다.
2. `F12`를 누르고 **Console**을 엽니다. DevTools를 별도 창으로 분리하면 ADM 창 폭이 바뀌면서 모바일 메뉴가 나타나는 상황을 피할 수 있습니다. 에디터에서 [adm-scroll-diagnostics.js](./adm-scroll-diagnostics.js) 전체를 복사해 Console에 붙여 넣고 실행합니다. 붙여넣기가 차단된 경우 **Sources → Snippets → New snippet**에 저장해 실행합니다. 콘솔에 ‘ADM 휠 계측 시작’이 나오면 준비된 상태입니다.
3. 포인터를 ADM 본문의 본래 내용 위에 놓고 실제 마우스 휠을 아래로 한두 번 돌립니다. 1초 기다린 후 위로 돌립니다. 왼쪽 메뉴의 내용이 길다면 같은 방법으로 왼쪽에서도 확인합니다. 좌우 영역과 입력칸 위에서 결과가 다른지 메모합니다. 아래로 갈 내용이 없는 상태와 스크롤 차단을 구분할 수 있도록, 가능하면 스크롤바를 중간에 놓은 상태에서도 한 번 확인합니다.
4. 같은 위치에서 스크롤바 손잡이를 끌어 보고, 본문의 일반 텍스트를 클릭한 다음 `Page Down` 및 방향키도 눌러 봅니다. 계측기는 실제 스크롤 위치 변화도 기록하므로 휠 이벤트가 0건이어도 결과를 복사합니다.
5. 마지막 입력 1초 뒤 Console에서 `copy(admScrollDiag.report())`를 실행합니다. 복사된 JSON을 텍스트 파일로 첨부하고, 환경과 포인터 위치, 어떤 입력에서 화면이 움직였는지 적어 주세요. 필요하면 `admScrollDiag.stop()`으로 계측을 끝냅니다. 페이지를 새로고침하면 다시 실행해야 합니다.

스크립트는 현재 탭의 이벤트와 레이아웃을 읽습니다. 쿠키, 입력값, 페이지 본문, URL 쿼리 및 요청 헤더를 읽거나 전송하는 동작은 없습니다. 휠 발생 횟수는 모두 세고, 빠르게 연속된 입력은 일부를 추려 최근 12건의 상세 기록을 남깁니다.

## 원인을 좁히는 비교 기록

- **화면과 팝업** · QR 홈 설정과 일반 ADM 화면을 따로 기록합니다. QR 주문 설정도 비교합니다. 안내문 목록에서 휠을 돌린 다음 등록 또는 수정 창을 열고, 직접 작성의 입력칸과 여백, 매장웹툰 검색·선택 화면에서 각각 확인합니다. 저장 없이 창을 닫은 직후 목록에서 다시 돌립니다.
- **드래그와 화면 이동** · TEST 목록에서만 드래그를 시작한 뒤 `Esc`로 취소하고, 같은 위치에서 휠을 다시 돌립니다. 다른 ADM 메뉴에 이동한 뒤에도 비교합니다. 메뉴 이동으로 계측기가 사라졌다면 새 화면에서 다시 실행합니다. 모바일 화면은 실제 터치로 확인하고, 터치패드는 실제 두 손가락 스크롤로 확인합니다.
- **캐시와 확장 프로그램** · 최초 기록을 저장한 뒤 같은 환경에서 DevTools **Network → Disable cache**를 켠 채 새로고침하고 두 번째 기록을 남깁니다. 확장 프로그램 영향은 별도 Chrome 프로필의 TEST ADM에서 재현해 비교합니다. 개발과 운영은 기록을 따로 저장합니다.
- 한 보고서에 여러 상황을 담을 때는 각 입력 전에 Console에서 `admScrollDiag.mark("팝업 열기 전")`처럼 표시를 남길 수 있습니다. 입력을 많이 하면 이전 상세 기록이 밀려나므로 상황별로 복사하는 편이 좋습니다.

## TEST Chrome 원격 디버깅

콘솔에서 직접 기록할 수 있다면 이 단계는 건너뛰면 됩니다. Codex에서 연속 계측이 필요할 때는 **Windows PowerShell**에서 별도 Chrome 프로필을 엽니다. 다음은 Chrome 기본 설치 경로를 사용하는 예입니다.

```powershell
& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --disable-extensions --user-data-dir="$env:TEMP\tdk-adm-scroll-chrome" "http://127.0.0.1:3000/tdkadm/qr/title"
```

해당 주소가 TEST 환경인지 확인한 뒤 새 창에서 평소 절차로 승인된 기기와 ADM 계정으로 로그인합니다. 포트가 열렸는지는 `http://127.0.0.1:9222/json/version`으로 확인할 수 있습니다. 공유할 값은 TEST 화면 주소와 로컬 포트입니다. 기존 Chrome 프로필과 운영 계정은 이 디버깅 창과 분리하고, 원격 포트는 외부에 공개하지 않습니다. 비교가 끝나면 디버깅 창을 닫습니다.

## 기록에서 확인할 값

| 확인하려는 현상 | 관련 필드 |
| --- | --- |
| 브라우저가 페이지에 휠을 전달했는지 | `counts.trustedWheel`, `input[].isTrusted`, `deltaY` |
| 가장 위에서 입력을 받는 요소와 레이어 순서 | `hitTest.elementFromPoint`, `hitTest.elementsFromPoint`, `hitTest.layers`, `hitTest.openShadowRoots` |
| 포인터는 본문 위에 있지만 휠이 다른 요소로 전달되는지 | `hitTest.main`, `hitTest.sidebar`, `target`, `composedPath`, `phases` |
| 팝업, 오버레이, 포털 후보가 DOM에 남는지 | `layerCandidates`, `hitTest.layers[].pseudoElements` |
| 이벤트 취소 여부 | `defaultPreventedAfterDispatch`, `defaultPreventedAtFrame` |
| 실제 스크롤 영역과 남은 범위 | `verticalScrollCandidates`, `ancestors[].style`, `before`, `scrollHeight`, `clientHeight` |
| 데스크톱 셸이 화면 높이를 넘는지 | `viewport.height`, `marks[].shell`, `before.shell`, `style.flexBasis`, `style.gridRows` |
| 휠 뒤 원위치 복귀 또는 요소 교체 | `nextFrame`, `after450ms`, `scroll`과 요소 `id` 변화 |
| 실행 화면과 자산 비교 | `origin`, `path`, `buildId`, `assets`, `resources` |

`buildId`가 노출되지 않는 화면에서는 정적 자산 이름과 실제 응답 내용을 대조합니다. `transferSize`가 0인 것만으로 오래된 캐시라고 판단하기는 어렵습니다. `defaultPrevented`가 참이거나 특정 단계에서 전파가 끊긴다면, 같은 위치에서 DevTools의 `wheel` 이벤트 리스너 중단점을 켜고 한 번 더 돌려 호출 스택의 파일과 줄 번호를 확인합니다. 포인터가 열린 브라우저 기본 선택 목록 위에 있으면 해당 목록이 입력을 처리할 수 있으므로, 선택 목록을 닫은 상태에서도 따로 확인합니다.

`layerCandidates`의 좌표는 요소의 사각형 범위입니다. 실제 입력 대상은 `hitTest` 순서와 이벤트 경로를 함께 확인합니다. 가상 요소는 계산된 스타일을 기록하며, 별도의 DOM 대상이나 좌표로 기록하지 않습니다. TEST 화면에서 의심되는 단일 요소를 특정한 경우에만 DevTools에서 일시적으로 숨기고 같은 위치에서 다시 휠을 돌려 비교합니다. 두 기록을 저장한 뒤 임시 스타일을 되돌립니다.
