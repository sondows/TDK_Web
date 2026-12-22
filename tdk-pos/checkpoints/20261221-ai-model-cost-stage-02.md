# TDKON AI model selection and cost comparison — implementation checkpoint

Date: 2026-12-21

## Implemented source

- Reused existing AI settings keys, owner-authenticated model management, manually approved Standard prices, API key handling, model discovery, and safety policy.
- Added model-specific reasoning effort persistence for the two documented current TEST models. No schema migration or model/price seed update.
- Added exact cost estimation and TOP 5 comparison. Latest official Standard/Short-context rates are fetched only on button click from the fixed OpenAI Markdown source, intersected with the most recently discovered API model IDs, and kept separate from the current approved DB price. Failed price fetches retain the prior in-page result.
- Added a manually triggered, OWNER-only, bounded Responses API test for the saved model. Test output omits credentials and response text.
- On a failed model-list probe, the last successful discovery snapshot remains available for display; `accessibleForUpdate` continues to fail closed because the current connection status is not `OK`.

## Verification

- Passed 9 unit tests for settings validation/defaults, exact estimator and ranking, missing prices, official Standard Markdown parsing, and reasoning capability.
- Passed 5 mocked OpenAI provider tests, including the one-call/16-token/10-second/no-storage model test.
- Passed `npm exec tsc --noEmit` and ESLint on changed product and test files.
- Attempted `tests/ai-settings.integration.mjs`. Its preflight failed before fixture creation because 12 pre-existing `ai_assistant_v1_*` settings exist; it intentionally requires zero settings to protect the user's TEST configuration.
- The read-only AI model/price/settings snapshot hashes matched before and after the blocked integration attempt. No DB rows were changed by this work.

## Not verified

- Authenticated save and new endpoints against TEST due the integration guard and no safe isolated settings namespace.
- Actual API call, because model access is unconfirmed and no applicable safety cap is configured.
- Actual admin browser layout at PC/mobile widths.
- The user-run port 3000 server remained running and was not restarted.

No production DB or service was accessed for writes, and nothing was deployed.
