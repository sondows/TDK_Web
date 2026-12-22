ALTER TABLE ai_assistant_policy
  ADD COLUMN IF NOT EXISTS max_question_chars int unsigned DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS history_pairs int unsigned DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS max_input_bytes int unsigned DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS max_output_tokens int unsigned DEFAULT NULL;
