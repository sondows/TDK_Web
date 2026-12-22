# 2026-12-21 daily and monthly atomic reservation checkpoint

- Existing global/monthly locks now protect a locking daily setting and day-cost check in the same reservation transaction; one reservation serves both limits.
- Day and month changes while waiting, DB-created date mismatch, malformed totals and unconfirmed cost provenance fail closed; unconfigured daily budget preserves monthly behavior.
- Independent TEST DB connections passed concurrent limits, fresh reads after settings changes, rollback, time boundaries, settlement, release, duplicate and mocked provider checks. Synthetic rows were removed and protected hashes matched.
- Runtime customer AI and paid owner model tests remain disabled. Full prior-period settlement and real authenticated screens remain for 6-B-2D; no production deployment or real paid call.
