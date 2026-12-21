-- Solar Urja ERP — Non-Destructive Plan Entitlements, Quotas & Restrictions Migration
-- Version: 2026_12_21_plan_entitlements_and_limits
-- Policy: Preserves ALL existing tenants, active subscriptions, invoices, and payment history.
--         Does NOT delete rows or silently reprice any existing subscription.

DELIMITER $$

DROP PROCEDURE IF EXISTS `sp_add_col_if_missing_entitlements`$$
CREATE PROCEDURE `sp_add_col_if_missing_entitlements`(
  IN p_table VARCHAR(64),
  IN p_column VARCHAR(64),
  IN p_definition TEXT
)
BEGIN
  IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table
  ) AND NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table AND COLUMN_NAME = p_column
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$

CALL `sp_add_col_if_missing_entitlements`('saas_subscription_plans', 'max_active_projects', 'INT NOT NULL DEFAULT 25')$$
CALL `sp_add_col_if_missing_entitlements`('saas_subscription_plans', 'max_leads', 'INT NOT NULL DEFAULT 500')$$
CALL `sp_add_col_if_missing_entitlements`('saas_subscription_plans', 'max_branches', 'INT DEFAULT NULL')$$
CALL `sp_add_col_if_missing_entitlements`('saas_subscription_plans', 'restrictions_json', 'JSON DEFAULT NULL')$$

CALL `sp_add_col_if_missing_entitlements`('saas_tenants', 'active_project_limit_override', 'INT DEFAULT NULL')$$
CALL `sp_add_col_if_missing_entitlements`('saas_tenants', 'lead_limit_override', 'INT DEFAULT NULL')$$
CALL `sp_add_col_if_missing_entitlements`('saas_tenants', 'branch_limit_override', 'INT DEFAULT NULL')$$

CALL `sp_add_col_if_missing_entitlements`('saas_custom_quotes', 'max_active_projects', 'INT NOT NULL DEFAULT 5000')$$
CALL `sp_add_col_if_missing_entitlements`('saas_custom_quotes', 'max_leads', 'INT NOT NULL DEFAULT 100000')$$
CALL `sp_add_col_if_missing_entitlements`('saas_custom_quotes', 'max_branches', 'INT DEFAULT NULL')$$

DROP PROCEDURE IF EXISTS `sp_add_col_if_missing_entitlements`$$

DELIMITER ;

-- Upsert authoritative official v2_2026 plan entitlements, limits, and restrictions
INSERT INTO `saas_subscription_plans`
  (`id`, `code`, `name`, `description`, `target_customer`, `billing_cycle`, `duration_days`, `price`,
   `monthly_price`, `yearly_price`, `annual_saving`, `sort_order`, `pricing_version`, `currency`,
   `max_users`, `max_storage_mb`, `max_active_projects`, `max_leads`, `max_branches`, `grace_period_days`,
   `enabled_modules_json`, `features_json`, `restrictions_json`, `is_active`, `is_custom`)
VALUES
  (
    'plan-starter', 'STARTER', 'Starter',
    'Small solar installers starting digital operations.',
    'Small solar installers starting digital operations',
    'MONTHLY', 30, 999.00, 999.00, 9999.00, 1989.00, 1, 'v2_2026', 'INR',
    3, 2048, 25, 500, NULL, 7,
    JSON_ARRAY('dashboard','crm','projects','survey','service','reports','users','settings'),
    JSON_ARRAY('Dashboard','CRM and lead management','Customer management','Basic project management','Site survey','Basic reports','Basic service features only','Users and settings'),
    JSON_ARRAY('No live tracking','No inventory or purchase management','No finance or payment management','No HRMS or payroll','No customer portal','Basic service features only (no AMC)'),
    1, 0
  ),
  (
    'plan-growth', 'GROWTH', 'Growth',
    'Growing EPC companies managing multiple installations.',
    'Growing EPC companies managing multiple installations',
    'MONTHLY', 30, 1999.00, 1999.00, 19999.00, 3989.00, 2, 'v2_2026', 'INR',
    10, 5120, 100, 2500, NULL, 7,
    JSON_ARRAY('dashboard','crm','projects','survey','inventory','finance','service','customer_portal','reports','users','settings'),
    JSON_ARRAY('Everything in Starter','Full CRM and project management','Site survey','Inventory and purchase management','Finance and payment management','Service management','Customer portal','Standard reports'),
    JSON_ARRAY('No live tracking','No advanced HRMS or payroll','No multi-branch administration','No advanced analytics or AMC'),
    1, 0
  ),
  (
    'plan-professional', 'PROFESSIONAL', 'Professional',
    'Established EPC companies with multiple installation teams.',
    'Established EPC companies with multiple installation teams',
    'MONTHLY', 30, 3999.00, 3999.00, 39999.00, 7989.00, 3, 'v2_2026', 'INR',
    25, 15360, 500, 10000, 2, 10,
    JSON_ARRAY('dashboard','crm','projects','survey','live_tracking','inventory','finance','hrms','service','amc','customer_portal','reports','advanced_reports','users','settings'),
    JSON_ARRAY('Everything in Growth','Live tracking','Advanced project management','Advanced inventory','Complete finance','HRMS and attendance','Service and AMC management','Advanced reports and analytics','Role-based permissions','Priority support'),
    JSON_ARRAY('No custom integrations','No white-label branding','Up to 2 branches only if multi-branch functionality exists'),
    1, 0
  ),
  (
    'plan-enterprise', 'ENTERPRISE', 'Enterprise',
    'Large EPC businesses, distributors and multi-location companies.',
    'Large EPC businesses, distributors and multi-location companies',
    'MONTHLY', 30, 7999.00, 7999.00, 79999.00, 15989.00, 4, 'v2_2026', 'INR',
    100, 51200, 2000, 50000, 10, 14,
    JSON_ARRAY('dashboard','crm','projects','survey','live_tracking','inventory','finance','hrms','service','amc','customer_portal','reports','advanced_reports','users','settings','data_export'),
    JSON_ARRAY('All Professional features','All available modules','Advanced finance and reporting','Advanced HRMS','Multi-branch management (where implemented)','Custom roles and permissions','Data export','Assisted onboarding','Priority support'),
    JSON_ARRAY('Custom API and external integrations quoted separately','Up to 10 branches only if multi-branch functionality exists'),
    1, 0
  ),
  (
    'plan-custom', 'CUSTOM_ENTERPRISE', 'Custom Enterprise',
    'Tailored deployment, user quotas, storage, SLA, and agreed pricing via Super Admin quotation.',
    'Large or specialized organizations',
    'CUSTOM', 365, 0.00, NULL, NULL, NULL, 5, 'v2_2026', 'INR',
    250, 102400, 5000, 100000, 25, 15,
    JSON_ARRAY('dashboard','crm','projects','survey','live_tracking','inventory','finance','hrms','service','amc','customer_portal','reports','advanced_reports','users','settings','data_export'),
    JSON_ARRAY('Custom user, project, lead & storage quotas','Custom contract duration & SLA','Agreed pricing via approved quotation','Custom enabled module bundle','Dedicated onboarding specialist'),
    JSON_ARRAY('Pricing and terms finalized via Super Admin quotation','Custom API & external integrations scoped per agreement'),
    1, 1
  )
ON DUPLICATE KEY UPDATE
  `code` = VALUES(`code`),
  `name` = VALUES(`name`),
  `description` = VALUES(`description`),
  `target_customer` = VALUES(`target_customer`),
  `billing_cycle` = VALUES(`billing_cycle`),
  `duration_days` = VALUES(`duration_days`),
  `price` = VALUES(`price`),
  `monthly_price` = VALUES(`monthly_price`),
  `yearly_price` = VALUES(`yearly_price`),
  `annual_saving` = VALUES(`annual_saving`),
  `sort_order` = VALUES(`sort_order`),
  `pricing_version` = VALUES(`pricing_version`),
  `max_users` = VALUES(`max_users`),
  `max_storage_mb` = VALUES(`max_storage_mb`),
  `max_active_projects` = VALUES(`max_active_projects`),
  `max_leads` = VALUES(`max_leads`),
  `max_branches` = VALUES(`max_branches`),
  `grace_period_days` = VALUES(`grace_period_days`),
  `enabled_modules_json` = VALUES(`enabled_modules_json`),
  `features_json` = VALUES(`features_json`),
  `restrictions_json` = VALUES(`restrictions_json`),
  `is_active` = 1,
  `is_custom` = VALUES(`is_custom`);

-- Keep legacy plans inactive (never delete) so historical tenant subscriptions remain intact
UPDATE `saas_subscription_plans`
SET `is_active` = 0, `pricing_version` = 'legacy'
WHERE `id` IN ('plan-trial', 'plan-monthly', 'plan-quarterly', 'plan-half-yearly', 'plan-annual');
