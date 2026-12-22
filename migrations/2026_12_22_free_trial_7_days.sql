-- Migration: 2026_12_22_free_trial_7_days.sql
-- Purpose: Activate/update the official 7-day Free Trial plan (plan-trial)
--          without modifying or deleting any existing tenant subscriptions or payments.

INSERT INTO `saas_subscription_plans`
(`id`, `code`, `name`, `description`, `billing_cycle`, `duration_days`, `price`,
 `monthly_price`, `yearly_price`, `annual_saving`, `target_customer`, `sort_order`,
 `pricing_version`, `currency`, `max_users`, `max_storage_mb`, `max_active_projects`,
 `max_leads`, `max_branches`, `grace_period_days`,
 `enabled_modules_json`, `features_json`, `restrictions_json`, `is_active`, `is_custom`)
VALUES
('plan-trial', 'FREE_TRIAL', 'Free Trial (7 Days)',
 'Full-featured 7-day evaluation plan for solar EPC companies before committing to a paid subscription.',
 'TRIAL', 7, 0.00, 0.00, 0.00, 0.00,
 'Solar EPC teams evaluating Solar Urja ERP', 0, 'v2_2026', 'INR',
 5, 512, 25, 250, NULL, 0,
 '["dashboard","crm","projects","survey","inventory","finance","hrms","service","reports","users","settings","customer_portal"]',
 '["7 days of evaluation workspace access","Up to 5 team users","512 MB document storage","Up to 25 active projects & 250 leads","All core Solar EPC modules included","No payment card required (₹0 total)"]',
 '["One 7-day free trial per organization","Requires Super Admin approval before activation","Access expires after 7 days unless upgraded to a paid plan"]',
 1, 0)
ON DUPLICATE KEY UPDATE
  `code` = VALUES(`code`),
  `name` = VALUES(`name`),
  `description` = VALUES(`description`),
  `billing_cycle` = 'TRIAL',
  `duration_days` = 7,
  `price` = 0.00,
  `monthly_price` = 0.00,
  `yearly_price` = 0.00,
  `annual_saving` = 0.00,
  `target_customer` = VALUES(`target_customer`),
  `sort_order` = 0,
  `pricing_version` = 'v2_2026',
  `max_users` = VALUES(`max_users`),
  `max_storage_mb` = VALUES(`max_storage_mb`),
  `max_active_projects` = VALUES(`max_active_projects`),
  `max_leads` = VALUES(`max_leads`),
  `max_branches` = VALUES(`max_branches`),
  `grace_period_days` = 0,
  `enabled_modules_json` = VALUES(`enabled_modules_json`),
  `features_json` = VALUES(`features_json`),
  `restrictions_json` = VALUES(`restrictions_json`),
  `is_active` = 1,
  `is_custom` = 0;
