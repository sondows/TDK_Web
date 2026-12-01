-- Apply only after confirming the target database and reviewing existing tables.
CREATE TABLE IF NOT EXISTS promotions (
 promotion_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(150) NOT NULL, menu_id BIGINT UNSIGNED NOT NULL,
 kind ENUM('N_PLUS_M','AMOUNT','PERCENT','FIXED_PRICE') NOT NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 1, enabled TINYINT NOT NULL DEFAULT 0,
 starts_at DATETIME NULL, ends_at DATETIME NULL,
 buy_quantity INT UNSIGNED NULL, reward_quantity INT UNSIGNED NULL, value INT UNSIGNED NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_promotion_menu (menu_id, enabled),
 CONSTRAINT fk_promotions_menu FOREIGN KEY (menu_id) REFERENCES menus(menu_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS promotion_events (
 event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 request_key VARCHAR(100) NOT NULL,
 promotion_id BIGINT UNSIGNED NOT NULL, session_id BIGINT UNSIGNED NOT NULL,
 menu_id BIGINT UNSIGNED NOT NULL, order_item_id BIGINT UNSIGNED NULL,
 rule_snapshot LONGTEXT NOT NULL, price_snapshot LONGTEXT NOT NULL,
 discounted_quantity INT UNSIGNED NOT NULL, discount_delta BIGINT NOT NULL,
 event_type ENUM('APPLY','ADJUST','CANCEL') NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_promotion_event_request (request_key),
 INDEX idx_promotion_event_session (session_id, menu_id, promotion_id),
 CONSTRAINT fk_promotion_events_promotion FOREIGN KEY (promotion_id) REFERENCES promotions(promotion_id),
 CONSTRAINT fk_promotion_events_session FOREIGN KEY (session_id) REFERENCES table_sessions(session_id),
 CONSTRAINT fk_promotion_events_menu FOREIGN KEY (menu_id) REFERENCES menus(menu_id),
 CONSTRAINT fk_promotion_events_item FOREIGN KEY (order_item_id) REFERENCES order_items(order_item_id)
) ENGINE=InnoDB;
