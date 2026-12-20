-- ====================================================================
-- PU Blood Diary - MySQL Database Schema (v3)
-- An initiative by NSS Pondicherry University
-- ====================================================================

CREATE DATABASE IF NOT EXISTS `pu_blood_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `pu_blood_db`;

-- --------------------------------------------------------------------
-- 1. Admins Table (supports super_admin, staff, viewer + password reset)
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `admins` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `username` VARCHAR(50) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `email` VARCHAR(100) NOT NULL UNIQUE,
  `name` VARCHAR(100) NOT NULL,
  `role` VARCHAR(30) NOT NULL DEFAULT 'super_admin',
  `reset_token_hash` VARCHAR(128) NULL,
  `reset_token_expires_at` DATETIME NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_admin_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 2. Donors Table
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `donors` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_type` VARCHAR(20) NOT NULL DEFAULT 'student',
  `name` VARCHAR(100) NOT NULL,
  `date_of_birth` DATE NULL,
  `gender` VARCHAR(20) NULL,
  `blood_group` VARCHAR(25) NOT NULL,
  `weight_kg` DECIMAL(5,2) NULL,
  `last_donated_date` DATE NULL,
  `department` VARCHAR(150) NOT NULL,
  `register_number` VARCHAR(50) NOT NULL UNIQUE,
  `contact_number` VARCHAR(15) NOT NULL,
  `alt_contact_number` VARCHAR(15) NULL,
  `email` VARCHAR(100) NOT NULL UNIQUE,
  `address` TEXT NULL,
  `city` VARCHAR(80) NULL,
  `district` VARCHAR(80) NULL,
  `state_ut` VARCHAR(100) NOT NULL,
  `pin_code` VARCHAR(10) NULL,
  `languages` TEXT NOT NULL,
  `has_health_problem` TINYINT(1) NOT NULL DEFAULT 0,
  `health_problem_details` TEXT NULL,
  `has_regular_medicine` TINYINT(1) NOT NULL DEFAULT 0,
  `medicine_details` TEXT NULL,
  `consumes_alcohol_substance` TINYINT(1) NOT NULL DEFAULT 0,
  `declaration_agreed` TINYINT(1) NOT NULL DEFAULT 1,
  `approval_status` VARCHAR(20) NOT NULL DEFAULT 'pending',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `deleted_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_donor_blood_group` (`blood_group`),
  INDEX `idx_donor_department` (`department`),
  INDEX `idx_donor_city` (`city`),
  INDEX `idx_donor_state` (`state_ut`),
  INDEX `idx_donor_reg_no` (`register_number`),
  INDEX `idx_donor_phone` (`contact_number`),
  INDEX `idx_donor_email` (`email`),
  INDEX `idx_donor_status` (`approval_status`, `is_active`, `deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------------
-- 3. Donation History Table
-- --------------------------------------------------------------------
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

-- --------------------------------------------------------------------
-- 4. Activity Logs Table
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `admin_username` VARCHAR(50) NOT NULL,
  `action` VARCHAR(100) NOT NULL,
  `details` TEXT NULL,
  `ip_address` VARCHAR(45) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_log_admin` (`admin_username`),
  INDEX `idx_log_action` (`action`),
  INDEX `idx_log_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
