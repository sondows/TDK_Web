# TV DP1 QR 인증번호 표시 스타일 설정 — 2026-11-29

## 변경 내용

- TDKADM → QR → 인증버튼 설정 화면에 TV 인증번호 글자색, 테두리색, 테두리 두께 입력을 추가했다.
- 색상은 선택기와 `#RRGGBB` HEX 직접 입력을 함께 제공하며, 저장 전 미리보기와 기본값 복원을 지원한다.
- 두 색상은 대문자 HEX로 정규화한다. 테두리 두께는 0~16px 정수만 허용한다.
- 기본값은 글자색 `#FFFFFF`, 테두리색 `#000000`, 두께 `6px`다. 기존 DP1 CSS의 `0.55vh`는 1080p 화면에서 약 6px이다.
- 새 설정은 별도 테이블 없이 기존 `system_settings`에 저장한다. DP1 TV 재생 설정 응답은 해당 설정을 포함하며, 플레이어의 기존 10초 폴링으로 갱신한다.
- 인증번호 발급·검증, HOS 응답, 광고 재생·배치 및 다른 TV 코드의 응답은 변경하지 않았다.

## 변경 파일

- `src/app/admin/qr/auth-guide/page.tsx`
- `src/app/admin/qr/auth-guide/QrAuthGuideEditor.tsx`
- `src/app/api/admin/qr-auth-guide/route.ts`
- `src/app/api/tdktv/[screenCode]/route.ts`
- `src/app/tdktv/[screenCode]/player.tsx`
- `src/lib/qr-auth-guide-model.ts`
- `src/lib/qr-auth-guide-model.test.mjs`
- `src/lib/qr-auth-guide-settings.ts`
- `PLANS.md`

## 검증

- 설정 모델 및 DP1 인증번호 정책 테스트: 12개 통과
- API 접근·QR 회귀 테스트: 31개 통과
- TypeScript, 변경 파일 ESLint, `git diff --check`: 통과
- 프로덕션 빌드: 통과
- 빌드 경고: 기존 `src/lib/menu-image-storage.ts` 동적 파일 추적 경고 2건
- 실제 브라우저/TV 검증: 수행하지 않음. 이 작업 환경에는 연결 가능한 Playwright/Puppeteer 자동화 도구가 없다.
- DB 접속·쓰기, 운영 데이터 변경, Git 스테이징·커밋·푸시, NAS 배포: 수행하지 않음

## 복구 파일

- 변경 전: `.codex-backups/20261129-tv-dp1-qr-style-before.zip`
- 변경 후: `.codex-backups/20261129-tv-dp1-qr-style-after.zip`
