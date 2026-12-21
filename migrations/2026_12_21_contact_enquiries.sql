-- ============================================================================
-- Migration: Public Website Contact / Enquiry Submissions
-- Date: 2026-12-21
-- Purely additive & idempotent (safe for MariaDB 10.4+ and MySQL 8.0+).
-- ============================================================================

CREATE TABLE IF NOT EXISTS `solar_contact_enquiries` (
  `id` VARCHAR(64) PRIMARY KEY,
  `reference_code` VARCHAR(32) NOT NULL UNIQUE,
  `name` VARCHAR(120) NOT NULL,
  `organization` VARCHAR(160) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `enquiry_type` VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
  `interested_plan` VARCHAR(64) DEFAULT NULL,
  `message` TEXT NOT NULL,
  `source_path` VARCHAR(191) DEFAULT '/',
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `user_agent` VARCHAR(512) DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'NEW',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_contact_enquiries_status` (`status`),
  INDEX `idx_contact_enquiries_created` (`created_at`),
  INDEX `idx_contact_enquiries_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
