# 배포 준비 EOF 공백 오류 수정 — 2026-12-05

- 실패 지점: `prepare-release.ps1`이 임시 Git 인덱스에 배포 파일을 추가한 뒤 `git diff --cached --check aeb8528d82ffd848c605851e2764040d0e0a8e72 --` 실행. Exit 2.
- 원인: 미추적 파일 13개 끝에 여분의 빈 줄이 있었다. 일반 `git diff --check`는 미추적 파일을 포함하지 않아 이전 검증에서 놓쳤다.
- 수정: 진단된 체크포인트 10개와 `src/lib/kds-box-palette.test.mjs`, `tests/kds-box-palettes.mjs`, `tests/kds-tab-counts.mjs`의 끝 빈 줄만 제거했다. 마지막 정상 개행은 유지했다. 수정 후 문자열이 수정 전 문자열의 정확한 prefix인지 파일별 확인하여, EOF 외 내용 변경이 없음을 검증했다.
- 검사 PASS: 배포 스크립트와 같은 범위(`deploy.bat`, `tdk-pos`, 로컬 HTTPS 제외)를 별도 임시 인덱스에 추가해 미추적 파일까지 포함한 cached whitespace 검사 Exit 0 확인. 실제 Git 인덱스 전후 비교도 일치했다.
- 기능 변경이 없는 EOF 정리이므로 앱 테스트/빌드는 추가 실행하지 않는다. 이 검사 통과는 배포 전체 검증/배포 성공을 의미하지 않는다.
- 커밋·푸시·NAS 배포 및 DB 접근은 수행하지 않는다. `deploy.bat` 자체는 실행하지 않는다.
