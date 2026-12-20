-- ====================================================================
-- Migration 001: Donor Lifecycle, Profile Fields, Donation History & RBAC
-- Note: config/database.js applies these columns idempotently on startup
--       for both SQLite and MySQL. Run this file manually only if managing
--       a MySQL database outside app startup.
-- ====================================================================

ALTER TABLE `donors`
  ADD COLUMN `date_of_birth` DATE NULL,
  ADD COLUMN `gender` VARCHAR(20) NULL,
  ADD COLUMN `weight_kg` DECIMAL(5,2) NULL,
  ADD COLUMN `address` TEXT NULL,
  ADD COLUMN `city` VARCHAR(80) NULL,
  ADD COLUMN `district` VARCHAR(80) NULL,
  ADD COLUMN `pin_code` VARCHAR(10) NULL,
  ADD COLUMN `approval_status` VARCHAR(20) NOT NULL DEFAULT 'approved',
  ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN `deleted_at` TIMESTAMP NULL DEFAULT NULL;

ALTER TABLE `admins`
  ADD COLUMN `reset_token_hash` VARCHAR(128) NULL,
  ADD COLUMN `reset_token_expires_at` DATETIME NULL;

CREATE TABLE IF NOT EXISTS `donation_history` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `donor_id` INT NOT NULL,
  `donation_date` DATE NOT NULL,
  `units` INT NOT NULL DEFAULT 1,
  `location` VARCHAR(150) NULL,
  `notes` TEXT NULL,
  `recorded_by` VARCHAR(50) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_history_donor` (`donor_id`),
  INDEX `idx_history_date` (`donation_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
