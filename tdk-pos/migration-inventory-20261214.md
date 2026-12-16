# DB migration inventory (object presence only; structure and history require review)

| SQL | Objects referenced by CREATE/ALTER | TEST | Production |
| --- | --- | --- | --- |
| 20261005_payment_session_allocations.sql | payment_session_allocations | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261005_reconcile_verified_party_payment.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261006_order_item_actual_component_qty.sql | order_items | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261007_rice_inventory_setup.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261011_payment_method_account_info.sql | payment_method_settings | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261011_payment_method_account_info_print.sql | payment_method_settings | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261011_payment_method_auto_complete.sql | payment_method_settings | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261012_checkout_receipt_lookup_code.sql | checkouts | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261012_customer_auto_complete_payment.sql | customers | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261012_customer_auto_print_sign_receipt.sql | customers | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261014_legacy_daily_sales.sql | legacy_daily_sales | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261015_takeout_sessions.sql | table_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261016_phone_takeout_customer.sql | table_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261017_menu_choice_default.sql | menu_modifier_groups | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261018_admin_permission.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261018_business_sessions.sql | business_session_mutex, business_sessions, table_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261019_daily_closing_snapshots.sql | daily_closing_snapshots | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261020_cash_opening_funds_repair.sql | cash_opening_funds | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261020_kds_menu_visibility.sql | menus | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261020_kds_table_bulk_timer.sql | menus, kds_tasks | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261020_kds_tablet_login.sql | kds_accounts, kds_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261020_kds_v1.sql | menus, kds_cooking_groups, kds_group_mutex, kds_sync_cursor, kds_tasks | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261025_kds_table_order.sql | kds_table_order | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261026_kds_party_internal_order.sql | kds_party_table_order | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261027_kds_employee_pin.sql | staff, staff_sessions, kds_login_attempts | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261028_kds_https_devices_totp.sql | staff, kds_auth_ip_attempts, kds_trusted_devices | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_admin_managed_devices.sql | staff, staff_sessions, kds_login_attempts, kds_auth_ip_attempts, kds_trusted_devices, managed_devices | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_multiple_security_owners_production.sql | admin_security_owners | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_multiple_security_owners_test.sql | admin_security_owners | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_owner_password_reset_state_production.sql | admin_security_owners | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_owner_password_reset_state_test.sql | admin_security_owners | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_program_trust_production.sql | staff, program_trust_tokens, staff_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_program_trust_test.sql | staff, program_trust_tokens, staff_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261029_unified_employee_pin.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_admin_owner_security.sql | staff, staff_sessions, admin_security_settings, admin_auth_attempts | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_auth_lifecycle_production.sql | staff, program_trust_tokens, staff_security_invites, security_bootstrap_state | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_auth_lifecycle_test.sql | staff, program_trust_tokens, staff_security_invites, security_bootstrap_state | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_master_password_recovery_production.sql | master_password_recovery_grants | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_master_password_recovery_test.sql | master_password_recovery_grants | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_temporary_program_password_production.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261030_temporary_program_password_test.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261031_kds_session_managed_device_id_production.sql | staff_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261031_kds_session_managed_device_id_test.sql | staff_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261031_retire_shared_staff_account.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261103_hos_enabled_column_test_admin.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261103_hos_staff_sessions_production.sql | staff_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261103_hos_staff_sessions_test.sql | staff_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261110_qr_wait_system_test.sql | qr_visit_sessions, qr_wait_orders, qr_wait_order_items, qr_visit_events | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261111_menu_category_tab_color_test.sql | menu_categories | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261113_menu_category_tab_color_production.sql | menu_categories | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261113_qr_notices_test.sql | qr_notices | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261114_admin_menu_qr_visibility_and_images_production.sql | menus | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261114_admin_menu_qr_visibility_and_images_test.sql | menus | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261114_modifier_option_qr_description_production.sql | modifier_options | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261114_modifier_option_qr_description_test.sql | modifier_options | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261114_qr_menu_descriptions_production.sql | qr_menu_descriptions, qr_menu_origin_items, qr_menu_origin_translations | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261114_qr_menu_descriptions_test.sql | qr_menu_descriptions, qr_menu_origin_items, qr_menu_origin_translations | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261115_qr_menu_origin_description_production.sql | qr_menu_descriptions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261115_qr_menu_origin_description_test.sql | qr_menu_descriptions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261117_remove_menu_number_production.sql | menus | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261117_remove_menu_number_test.sql | menus | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261122_qr_sessions_table_id.sql | qr_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261124_qr_code_preparations_test.sql | qr_code_preparations | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261125_qr_session_access_grants_test.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261125_qr_table_order_claims_test.sql | qr_table_order_claims | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_qr_order_auth_attempts_test.sql | qr_table_order_claims, qr_order_auth_attempts | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_qr_order_auth_session_snapshot_test.sql | qr_order_auth_attempts | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_tdktv_business_notice_test.sql | tv_business_notice | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_tdktv_dp_identifiers_test.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261126_tdktv_image_events_test.sql | tv_image_events | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_tdktv_qr_auth_code_test.sql | tv_qr_auth_code_state | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_tdktv_sync_layout_test.sql | tv_screens, tv_sync_groups | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_tdktv_test.sql | tv_screens, tv_images | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261126_tdktv_transition_effect_test.sql | tv_screens | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261127_tdktv_production_postcheck.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261127_tdktv_production_preflight.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261127_tdktv_production_schema.sql | tv_screens, tv_sync_groups, tv_business_notice | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261127_tv7_production_preflight.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261201_party_group_customer.sql | party_groups | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261201_promotion_stage01.sql | promotions, promotion_events | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261201_promotion_stage02_versions.sql | promotion_versions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261206_qr_visitor_counts_test.sql | qr_orders, table_sessions | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261207_qr_menu_title_label.sql | menus | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261210_ai_model_management.sql | ai_models, ai_model_prices, ai_model_discovery_snapshots, ai_model_discoveries, ai_model_safety_policy | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261210_ai_model_management_upgrade_test.sql | ai_models, ai_model_prices, ai_model_discoveries, ai_model_safety_policy | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261210_ai_model_management_verify_test.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| 20261212_ai_knowledge_entries_PRODUCTION.sql | ai_knowledge_entries | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261212_ai_knowledge_entries_TEST.sql | ai_knowledge_entries | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261212_ai_model_price_reviews_PROPOSED_TEST.sql | ai_model_price_reviews | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261213_ai_knowledge_localization_PRODUCTION.sql | ai_knowledge_localization_sources, ai_knowledge_localization_entries | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261213_ai_knowledge_localization_TEST.sql | ai_knowledge_localization_sources, ai_knowledge_localization_entries | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261213_menu_localization_PRODUCTION.sql | menu_localization_sources, menu_localization_entries | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261213_menu_localization_TEST.sql | menu_localization_sources, menu_localization_entries | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261214_ai_cost_reservations_PRODUCTION.sql | ai_budget_periods, ai_cost_reservations | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261214_ai_cost_reservations_TEST.sql | ai_budget_periods, ai_cost_reservations | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261214_ai_cost_settlement_PRODUCTION.sql | ai_cost_reservations, ai_dispatch_requests | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261214_ai_cost_settlement_TEST.sql | ai_cost_reservations, ai_dispatch_requests | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261214_ai_dispatch_requests_PRODUCTION.sql | ai_dispatch_requests | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| 20261214_ai_dispatch_requests_TEST.sql | ai_dispatch_requests | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| diagnose_managed_devices.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| diagnose_shared_staff_account.sql | — | REVIEW_REQUIRED (no static object) | REVIEW_REQUIRED (no static object) |
| managed_devices_add_adm_hos.sql | managed_devices | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| staff_common_pin_hos_production.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |
| staff_common_pin_hos_test.sql | staff | REVIEW_REQUIRED (objects exist; definition not proven) | REVIEW_REQUIRED (objects exist; definition not proven) |

## Direct metadata audit — DB-MIGRATION-FINAL (2026-12-16)

`SELECT DATABASE(), VERSION()` confirmed the connection targets `TDK_POS_TEST` and `TDK_POS`, both MariaDB 10.11.18. Compared the 98 table declarations in `src/db/schema.ts` using `information_schema` (table engine/collation, columns/types/null/defaults, indexes, checks, and foreign-key semantics). Production has 95/98 declared tables. The only missing source-declared tables are the three webtoon tables below. The 95 shared tables have matching index, constraint, engine, and collation metadata; their column definitions match except for the known TEST-only `managed_devices.device_type` ADM/HOS enum and `adm_enabled`/`hos_enabled` columns. No attempt was made to synchronize that intentional difference.

| SQL | Objects | TEST | Production |
| --- | --- | --- | --- |
| 20261216_webtoons_TEST.sql | webtoon_display_settings, webtoons, webtoon_assets | PRESENT — direct definitions match the migration and `src/db/schema.ts` | N/A |
| 20261216_webtoons_PROPOSED_PRODUCTION.sql | webtoon_display_settings, webtoons, webtoon_assets | PRESENT — direct definitions match the migration and `src/db/schema.ts` | APPLIED 2026-12-16 — all three tables verified |
| 20261217_webtoon_scene_gap_TEST.sql | webtoons.scene_gap_px | PRESENT — `INT UNSIGNED NOT NULL DEFAULT 0` | N/A |
| 20261217_webtoon_scene_gap_PROPOSED_PRODUCTION.sql | webtoons.scene_gap_px | PRESENT — `INT UNSIGNED NOT NULL DEFAULT 0` | APPLIED 2026-12-16 — column verified |

Other current source-declared localization, common-option, order-snapshot, and AI tables are present in both DBs; no shared-table metadata differences were detected for those areas. The user confirmed a recent verified TDK_POS backup exists and explicitly directed creation; backup path/checksum/restore evidence was not supplied for independent review. The production app DB account has CREATE, ALTER, INDEX, REFERENCES and normal DML privileges on `TDK_POS`.

Applied SQL: `20261216_webtoons_PROPOSED_PRODUCTION.sql` then `20261217_webtoon_scene_gap_PROPOSED_PRODUCTION.sql`. Post-check confirmed all columns, indexes, checks, foreign keys, engines and collation against TEST/source. Only the migration's singleton display-settings row was created (`setting_id=1`, `columns=1`, `revision=0`); `webtoons` and `webtoon_assets` remain empty. No existing production business data was altered.

Image storage audit: the attached production error confirms `EACCES` at `mkdir('/app/.pos-runtime')`. Runtime code now defaults to `/app/storage/webtoons` in production, and Compose sets that path and binds `./storage/webtoons`. Compose YAML parsing and the path/mount assertion passed. NAS folder existence/ownership and live write permission have not been verified. These source changes have not been deployed.
