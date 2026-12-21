-- ============================================================================
-- Migration: Organization Registration, Onboarding, Payment & Approval Schema
-- Date: 2026-12-21
-- Purely additive & idempotent (safe for MariaDB 10.4+ and MySQL 8.0+).
-- Zero DROP / TRUNCATE / DELETE statements; preserves 100% of existing data.
-- Use this in Hostinger phpMyAdmin ONLY if the Node.js DB user lacks
-- ALTER TABLE / CREATE TABLE privileges during automatic startup migration.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `saas_tenant_slug_aliases` (
  `slug` VARCHAR(64) PRIMARY KEY,
  `tenant_id` VARCHAR(64) NOT NULL,
  `is_primary` TINYINT(1) NOT NULL DEFAULT 0,
  `created_by` VARCHAR(191) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_saas_slug_aliases_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saas_onboarding_sessions` (
  `id` VARCHAR(128) PRIMARY KEY,
  `tenant_id` VARCHAR(64) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `user_agent` TEXT DEFAULT NULL,
  `expires_at` TIMESTAMP NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `last_active_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_saas_onb_sess_tenant` (`tenant_id`),
  INDEX `idx_saas_onb_sess_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saas_payment_orders` (
  `id` VARCHAR(64) PRIMARY KEY,
  `order_ref` VARCHAR(64) NOT NULL UNIQUE,
  `idempotency_key` VARCHAR(128) NOT NULL UNIQUE,
  `tenant_id` VARCHAR(64) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL,
  `plan_name` VARCHAR(128) NOT NULL,
  `billing_cycle` VARCHAR(32) NOT NULL,
  `duration_days` INT NOT NULL DEFAULT 30,
  `subtotal` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `gst_rate` DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  `gst_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `currency` VARCHAR(16) NOT NULL DEFAULT 'INR',
  `provider` VARCHAR(32) NOT NULL DEFAULT 'RAZORPAY',
  `gateway_order_id` VARCHAR(128) DEFAULT NULL UNIQUE,
  `gateway_payment_id` VARCHAR(128) DEFAULT NULL UNIQUE,
  `gateway_signature` VARCHAR(255) DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'CREATED',
  `invoice_id` VARCHAR(64) DEFAULT NULL,
  `receipt_number` VARCHAR(64) DEFAULT NULL,
  `failure_reason` TEXT DEFAULT NULL,
  `verified_at` DATETIME DEFAULT NULL,
  `metadata_json` LONGTEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_saas_po_tenant` (`tenant_id`),
  INDEX `idx_saas_po_status` (`status`),
  INDEX `idx_saas_po_plan` (`plan_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saas_payment_webhook_events` (
  `event_id` VARCHAR(191) PRIMARY KEY,
  `provider` VARCHAR(32) NOT NULL,
  `event_type` VARCHAR(128) NOT NULL,
  `gateway_order_id` VARCHAR(128) DEFAULT NULL,
  `gateway_payment_id` VARCHAR(128) DEFAULT NULL,
  `payload_json` LONGTEXT DEFAULT NULL,
  `processing_status` VARCHAR(32) NOT NULL DEFAULT 'PROCESSED',
  `processed_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_saas_wh_order` (`gateway_order_id`),
  INDEX `idx_saas_wh_payment` (`gateway_payment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add onboarding columns to saas_tenants safely (existing tenants default to APPROVED / payment_verified = 1)
SET @db = DATABASE();

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'pin_code') = 0,
  "ALTER TABLE `saas_tenants` ADD COLUMN `pin_code` VARCHAR(16) NOT NULL DEFAULT ''",
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'industry_type') = 0,
  "ALTER TABLE `saas_tenants` ADD COLUMN `industry_type` VARCHAR(128) NOT NULL DEFAULT 'Solar EPC'",
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'onboarding_status') = 0,
  "ALTER TABLE `saas_tenants` ADD COLUMN `onboarding_status` VARCHAR(40) NOT NULL DEFAULT 'APPROVED'",
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'payment_verified') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `payment_verified` TINYINT(1) NOT NULL DEFAULT 1',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'selected_plan_id') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `selected_plan_id` VARCHAR(64) DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'selected_package_at') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `selected_package_at` DATETIME DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'approved_by') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `approved_by` VARCHAR(191) DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'approved_at') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `approved_at` DATETIME DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'rejected_by') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `rejected_by` VARCHAR(191) DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'rejected_at') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `rejected_at` DATETIME DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'rejection_reason') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `rejection_reason` TEXT DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = 'last_payment_order_id') = 0,
  'ALTER TABLE `saas_tenants` ADD COLUMN `last_payment_order_id` VARCHAR(64) DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'saas_tenants' AND INDEX_NAME = 'idx_saas_tenants_onboarding_status') = 0,
  'CREATE INDEX `idx_saas_tenants_onboarding_status` ON `saas_tenants` (`onboarding_status`)',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Backfill existing tenant primary slugs safely
INSERT IGNORE INTO `saas_tenant_slug_aliases` (`slug`, `tenant_id`, `is_primary`, `created_by`)
SELECT LOWER(`subdomain`), `id`, 1, 'sql-migration'
FROM `saas_tenants`
WHERE `subdomain` IS NOT NULL AND `subdomain` <> '';
