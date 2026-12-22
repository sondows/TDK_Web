# TDKON AI model selection and cost comparison — stage 1

Date: 2026-12-21

## Existing implementation

- `/tdkadm/ai/settings` already reads and saves QR/order and translation models through the existing `ai_assistant_v1_*` system settings and owner-protected API.
- Model eligibility is fail-closed in `ai-model-management.ts`: enabled/access, text capability review, purpose permission, current approved Standard price and configured safety caps are required for runtime selection.
- `/tdkadm/ai/models` already supports manual model registration, enable/disable, purpose permissions, price review/approval, price history, and a separately labelled Batch price workflow.
- The owner-only OpenAI connection check currently verifies and stores the account's model list; it does not make a text-generation request or fetch token prices. The model list itself has no price fields.
- Current AI execution is disabled (`orderAvailable=false`, `translationAvailable=false`, budget enforcement false). This task must keep it disabled.

## Read-only TEST DB snapshot

`node tests/ai-model-seed-inspect.mjs` confirmed `SELECT DATABASE() = TDK_POS_TEST`.

- Registered models: `gpt-6-luna` (current price version 71) and `gpt-5.6-luna` (version 72), both enabled and text verified.
- Each has one current approved Standard price; input/output USD per 1M tokens are 0.10/0.50 and 0.20/1.20 respectively. Cached input rates are 0.01 and 0.02.
- Both current price rows have `bounded_rates_verified=0`; `ai_model_safety_policy` has no configured row. Therefore neither model is currently selectable for runtime use under the existing safety policy.
- The database snapshot was read only. No model, price, settings, policy, API key, or audit row was changed.
- SHA-256 snapshot digests: settings `77601bdfe25c17baf16c9c15fbad259f641a5d64f3244781392175484d5771fa`; models `543bf9232f559302a55f6a85ae6f3f05a6b1bdd742ec6084a140b60d8b5a3caf`; prices `84fd62075b5ed51bb0c4a0c9d48c589b1b0b18d49c5e63a6b28ac437cf4b9015`.

## Decisions

- Keep model and price administration in its existing screen; do not duplicate registration/approval or create schema.
- Store QR/order reasoning selection in the existing versioned settings key/value structure, not a new table.
- Comparison may use only the current approved Standard price snapshot. Freshly discovered model IDs and lookup results remain informational until an administrator registers and approves their price. Never infer missing prices or turn them into zero.
- The administrator-initiated model test will be a separate bounded one-off action. It will not enable customer QR AI or bypass owner/API key protections.

## Checkpoint

This stage adds one checkpoint and one `PLANS.md` entry. Product code and TEST DB are unchanged.
