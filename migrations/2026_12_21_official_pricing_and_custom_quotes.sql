-- Solar Urja ERP — Official SaaS Pricing Catalog (v2_2026) & Custom Enterprise Quotes
-- Migration Policy:
--   1. Non-destructive and idempotent: safe to run multiple times.
--   2. Preserves ALL existing tenant records, subscriptions, invoices, payment orders, and payments untouched.
--   3. Marks legacy plans (plan-trial, plan-monthly, plan-quarterly, plan-half-yearly, plan-annual)
--      as is_active = 0 without deleting them so existing tenants continue resolving properly.
--   4. Official v2_2026 pricing applies to all new organization purchases and subsequent renewals.
--
-- Official Plans (INR, excl. 18% GST):
--   Starter           : ₹999/month   | ₹9,999/year   | Saving ₹1,989/year  | Small installers; 1–3 employees
--   Growth            : ₹1,999/month | ₹19,999/year  | Saving ₹3,989/year  | Growing EPC; 5–10 employees
--   Professional      : ₹3,999/month | ₹39,999/year  | Saving ₹7,989/year  | Established EPC; 10–25 employees
--   Enterprise        : ₹7,999/month | ₹79,999/year  | Saving ₹15,989/year | Large EPC; 25–100 employees
--   Custom Enterprise : Quotation-only (no default price, requires Super Admin-approved quote)

CREATE TABLE IF NOT EXISTS `saas_custom_quotes` (
  `id` VARCHAR(64) PRIMARY KEY,
  `quote_number` VARCHAR(64) NOT NULL UNIQUE,
  `tenant_id` VARCHAR(64) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL DEFAULT 'plan-custom',
  `billing_cycle` VARCHAR(32) NOT NULL DEFAULT 'CUSTOM',
  `duration_days` INT NOT NULL DEFAULT 365,
  `agreed_price` DECIMAL(12,2) NOT NULL,
  `gst_rate` DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  `gst_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `currency` VARCHAR(16) NOT NULL DEFAULT 'INR',
  `max_users` INT NOT NULL DEFAULT 250,
  `max_storage_mb` INT NOT NULL DEFAULT 102400,
  `grace_period_days` INT NOT NULL DEFAULT 15,
  `enabled_modules_json` LONGTEXT DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  `valid_until` DATETIME DEFAULT NULL,
  `created_by` VARCHAR(191) DEFAULT NULL,
  `approved_by` VARCHAR(191) DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `paid_order_id` VARCHAR(64) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_saas_cq_tenant` (`tenant_id`),
  INDEX `idx_saas_cq_status` (`status`),
  INDEX `idx_saas_cq_valid` (`valid_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add additive columns safely via stored procedure (compatible with MySQL 8 & MariaDB)
DROP PROCEDURE IF EXISTS `sp_su_add_col_if_missing`;
DELIMITER $$
CREATE PROCEDURE `sp_su_add_col_if_missing`(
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

CALL `sp_su_add_col_if_missing`('saas_subscription_plans', 'monthly_price', 'DECIMAL(12,2) DEFAULT NULL');
CALL `sp_su_add_col_if_missing`('saas_subscription_plans', 'yearly_price', 'DECIMAL(12,2) DEFAULT NULL');
CALL `sp_su_add_col_if_missing`('saas_subscription_plans', 'annual_saving', 'DECIMAL(12,2) DEFAULT NULL');
CALL `sp_su_add_col_if_missing`('saas_subscription_plans', 'target_customer', 'VARCHAR(191) DEFAULT NULL');
CALL `sp_su_add_col_if_missing`('saas_subscription_plans', 'sort_order', 'INT NOT NULL DEFAULT 100');
CALL `sp_su_add_col_if_missing`('saas_subscription_plans', 'pricing_version', "VARCHAR(32) NOT NULL DEFAULT 'legacy'");

CALL `sp_su_add_col_if_missing`('saas_tenants', 'selected_billing_cycle', "VARCHAR(16) NOT NULL DEFAULT 'MONTHLY'");
CALL `sp_su_add_col_if_missing`('saas_tenants', 'selected_quote_id', 'VARCHAR(64) DEFAULT NULL');
CALL `sp_su_add_col_if_missing`('saas_tenants', 'pricing_version', 'VARCHAR(32) DEFAULT NULL');

CALL `sp_su_add_col_if_missing`('saas_payment_orders', 'quote_id', 'VARCHAR(64) DEFAULT NULL');
CALL `sp_su_add_col_if_missing`('saas_payment_orders', 'annual_saving', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00');

DROP PROCEDURE IF EXISTS `sp_su_add_col_if_missing`;

-- Upsert official v2_2026 plans (non-destructive)
INSERT INTO `saas_subscription_plans`
(`id`, `code`, `name`, `description`, `billing_cycle`, `duration_days`, `price`, `monthly_price`, `yearly_price`, `annual_saving`, `target_customer`, `sort_order`, `pricing_version`, `currency`, `max_users`, `max_storage_mb`, `grace_period_days`, `enabled_modules_json`, `features_json`, `is_active`, `is_custom`)
VALUES
('plan-starter', 'STARTER', 'Starter', 'Essential Solar EPC CRM, quotations, project tracking, and GST billing for small installer teams.', 'MONTHLY', 30, 999.00, 999.00, 9999.00, 1989.00, 'Small installers; 1–3 employees', 1, 'v2_2026', 'INR', 3, 1024, 7, '["dashboard","crm","projects","survey","inventory","finance","hrms","service","reports","users","settings","customer_portal"]', '["Up to 3 team users","1 GB document storage","CRM, Leads, Quotations & Projects","Site Survey, Inventory & GST Billing","7-day renewal grace window"]', 1, 0),
('plan-growth', 'GROWTH', 'Growth', 'Full operational ERP with live field tracking, BOM, HRMS, and service desk for growing EPCs.', 'MONTHLY', 30, 1999.00, 1999.00, 19999.00, 3989.00, 'Growing EPC; 5–10 employees', 2, 'v2_2026', 'INR', 10, 5120, 7, '["dashboard","crm","projects","survey","live_tracking","inventory","finance","hrms","service","reports","users","settings","customer_portal"]', '["Up to 10 team users","5 GB document storage","Live GPS field workforce tracking","Full Accounting, GST, HRMS & AMC Desk","7-day renewal grace window"]', 1, 0),
('plan-professional', 'PROFESSIONAL', 'Professional', 'High-capacity Solar EPC platform with multi-warehouse control, analytics, and priority support.', 'MONTHLY', 30, 3999.00, 3999.00, 39999.00, 7989.00, 'Established EPC; 10–25 employees', 3, 'v2_2026', 'INR', 25, 15360, 10, '["dashboard","crm","projects","survey","live_tracking","inventory","finance","hrms","service","reports","users","settings","customer_portal"]', '["Up to 25 team users","15 GB document storage","Multi-warehouse BOM & procurement","Advanced MIS reports & customer portal","10-day renewal grace window"]', 1, 0),
('plan-enterprise', 'ENTERPRISE', 'Enterprise', 'Maximum standard capacity for large multi-branch EPC organizations running end-to-end solar ops.', 'MONTHLY', 30, 7999.00, 7999.00, 79999.00, 15989.00, 'Large EPC; 25–100 employees', 4, 'v2_2026', 'INR', 100, 51200, 14, '["dashboard","crm","projects","survey","live_tracking","inventory","finance","hrms","service","reports","users","settings","customer_portal"]', '["Up to 100 team users","50 GB document storage","All 13 Solar EPC & Accounting modules","Priority onboarding & support SLA","14-day renewal grace window"]', 1, 0),
('plan-custom', 'CUSTOM_ENTERPRISE', 'Custom Enterprise', 'Tailored deployment, user quotas, storage, SLA, and agreed pricing via Super Admin quotation.', 'CUSTOM', 365, 0.00, NULL, NULL, NULL, 'Large or specialized organizations', 5, 'v2_2026', 'INR', 250, 102400, 15, '["dashboard","crm","projects","survey","live_tracking","inventory","finance","hrms","service","reports","users","settings","customer_portal"]', '["Custom user & storage quotas","Custom contract duration & SLA","Agreed pricing via approved quotation","Custom enabled module bundle","Dedicated onboarding specialist"]', 1, 1)
ON DUPLICATE KEY UPDATE
  `code` = VALUES(`code`),
  `name` = VALUES(`name`),
  `description` = VALUES(`description`),
  `billing_cycle` = VALUES(`billing_cycle`),
  `duration_days` = VALUES(`duration_days`),
  `price` = VALUES(`price`),
  `monthly_price` = VALUES(`monthly_price`),
  `yearly_price` = VALUES(`yearly_price`),
  `annual_saving` = VALUES(`annual_saving`),
  `target_customer` = VALUES(`target_customer`),
  `sort_order` = VALUES(`sort_order`),
  `pricing_version` = VALUES(`pricing_version`),
  `max_users` = VALUES(`max_users`),
  `max_storage_mb` = VALUES(`max_storage_mb`),
  `grace_period_days` = VALUES(`grace_period_days`),
  `enabled_modules_json` = VALUES(`enabled_modules_json`),
  `features_json` = VALUES(`features_json`),
  `is_active` = 1,
  `is_custom` = VALUES(`is_custom`);

-- Deactivate legacy plans without deleting them (preserves existing subscriptions & FK references)
UPDATE `saas_subscription_plans`
SET `is_active` = 0, `pricing_version` = 'legacy'
WHERE `id` IN ('plan-trial', 'plan-monthly', 'plan-quarterly', 'plan-half-yearly', 'plan-annual');
