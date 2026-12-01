-- Apply before deploying the POS code. Existing groups remain unassigned.
ALTER TABLE party_groups
  ADD COLUMN party_customer_id BIGINT UNSIGNED NULL,
  ADD INDEX idx_party_groups_customer (party_customer_id),
  ADD CONSTRAINT fk_party_groups_customer
    FOREIGN KEY (party_customer_id) REFERENCES customers(customer_id) ON DELETE SET NULL;
