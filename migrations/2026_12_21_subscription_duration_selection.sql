-- Solar Urja ERP — Customer-Selected Subscription Durations
-- Migration Policy:
--   1. Non-destructive and idempotent: safe to run multiple times on MySQL 8 & MariaDB.
--   2. Preserves ALL existing tenant records, active subscriptions, invoices, payment orders, and payments untouched.
--   3. Adds selected_duration_count / selected_duration_unit to saas_tenants (defaults to 1 MONTH for legacy records).
--   4. Adds duration_count / duration_unit to saas_payment_orders (defaults to 1 MONTH for legacy records).
--   5. Existing paid subscriptions are NOT repriced or altered; duration selection applies to new purchases and renewals.

DROP PROCEDURE IF EXISTS `sp_su_add_duration_col_if_missing`;
DELIMITER $$
CREATE PROCEDURE `sp_su_add_duration_col_if_missing`(
  IN p_table VARCHAR(64),
  IN p_column VARCHAR(64),
  IN p_definition TEXT
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND COLUMN_NAME = p_column
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL `sp_su_add_duration_col_if_missing`('saas_tenants', 'selected_duration_count', 'INT NOT NULL DEFAULT 1');
CALL `sp_su_add_duration_col_if_missing`('saas_tenants', 'selected_duration_unit', "VARCHAR(16) NOT NULL DEFAULT 'MONTH'");

CALL `sp_su_add_duration_col_if_missing`('saas_payment_orders', 'duration_count', 'INT NOT NULL DEFAULT 1');
CALL `sp_su_add_duration_col_if_missing`('saas_payment_orders', 'duration_unit', "VARCHAR(16) NOT NULL DEFAULT 'MONTH'");

DROP PROCEDURE IF EXISTS `sp_su_add_duration_col_if_missing`;

-- Backfill unit label only for existing YEARLY/ANNUAL/CUSTOM records where duration_unit is still default MONTH
UPDATE `saas_tenants`
SET `selected_duration_unit` = 'YEAR'
WHERE UPPER(`selected_billing_cycle`) IN ('YEARLY', 'ANNUAL') AND `selected_duration_unit` = 'MONTH' AND `selected_duration_count` = 1;

UPDATE `saas_tenants`
SET `selected_duration_unit` = 'DAYS'
WHERE UPPER(`selected_billing_cycle`) = 'CUSTOM' AND `selected_duration_unit` = 'MONTH' AND `selected_duration_count` = 1;

UPDATE `saas_payment_orders`
SET `duration_unit` = 'YEAR'
WHERE UPPER(`billing_cycle`) IN ('YEARLY', 'ANNUAL') AND `duration_unit` = 'MONTH' AND `duration_count` = 1;

UPDATE `saas_payment_orders`
SET `duration_unit` = 'DAYS'
WHERE UPPER(`billing_cycle`) = 'CUSTOM' AND `duration_unit` = 'MONTH' AND `duration_count` = 1;
