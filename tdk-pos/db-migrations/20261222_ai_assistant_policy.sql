CREATE TABLE IF NOT EXISTS ai_assistant_policy (
  policy_id tinyint unsigned NOT NULL PRIMARY KEY,
  revision bigint unsigned NOT NULL,
  table_limit int unsigned NOT NULL,
  external_limit int unsigned NOT NULL,
  staff_unlimited tinyint unsigned NOT NULL,
  staff_daily_limit int unsigned DEFAULT NULL,
  staff_general_questions tinyint unsigned NOT NULL,
  customer_role text NOT NULL,
  staff_role text NOT NULL,
  updated_by_staff_id bigint unsigned DEFAULT NULL,
  updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_ai_assistant_policy_id CHECK (policy_id=1),
  CONSTRAINT ck_ai_assistant_policy_bool CHECK (staff_unlimited IN (0,1) AND staff_general_questions IN (0,1)),
  CONSTRAINT ck_ai_assistant_policy_staff CHECK (staff_unlimited=1 OR staff_daily_limit IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
