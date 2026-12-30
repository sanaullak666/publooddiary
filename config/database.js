const mysql = require('mysql2/promise');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
require('dotenv').config();

let dbType = 'sqlite';
let pool = null;
let sqliteDb = null;

// Ensure database directory exists for SQLite fallback
const dbDir = path.join(__dirname, '..', 'database');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

let dbInitPromise = null;
let dbInitialized = false;

function rawQuery(sql, params = []) {
  if (dbType === 'mysql') {
    return pool.query(sql, params);
  }
  return new Promise((resolve, reject) => {
    const lowerSql = sql.trim().toLowerCase();
    if (lowerSql.startsWith('select') || lowerSql.startsWith('pragma')) {
      sqliteDb.all(sql, params, (err, rows) => {
        if (err) return reject(err);
        resolve([rows]);
      });
    } else {
      sqliteDb.run(sql, params, function (err) {
        if (err) return reject(err);
        resolve([{
          affectedRows: this.changes,
          insertId: this.lastID
        }]);
      });
    }
  });
}

function ensureDatabase() {
  if (dbInitialized) return Promise.resolve();
  if (!dbInitPromise) {
    dbInitPromise = initDatabase().catch(err => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

const db = {
  getEngine: () => dbType,

  async query(sql, params = []) {
    await ensureDatabase();
    return rawQuery(sql, params);
  },

  async execute(sql, params = []) {
    return this.query(sql, params);
  }
};

async function initDatabase() {
  if (dbInitialized) return;
  if (sqliteDb && (dbType === 'sqlite' || pool)) {
    dbInitialized = true;
    return;
  }

  const isServerless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const dbPath = isServerless ? path.join(os.tmpdir(), 'pu_blood.db') : path.join(dbDir, 'pu_blood.db');

  if (!sqliteDb) {
    dbType = 'sqlite';
    await new Promise((resolve, reject) => {
      sqliteDb = new sqlite3.Database(dbPath, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    console.log(`[Database] SQLite initialized at: ${dbPath}`);
    await setupTablesSQLite();
  }

  // Connect to remote MySQL/TiDB only when explicitly configured via env vars
  const hasRemoteConfig = !!(
    process.env.DATABASE_URL ||
    process.env.MYSQL_URL ||
    process.env.TIDB_URL ||
    process.env.DB_HOST
  );

  if (process.env.USE_REMOTE_DB !== 'false' && hasRemoteConfig) {
    let dbHost = process.env.DB_HOST || '';
    let dbUser = process.env.DB_USER || '';
    let dbPassword = process.env.DB_PASSWORD || '';
    let dbName = process.env.DB_NAME || 'pu_blood_db';
    let dbPort = parseInt(process.env.DB_PORT || '4000', 10);

    const databaseUrl = process.env.DATABASE_URL || process.env.MYSQL_URL || process.env.TIDB_URL;
    if (databaseUrl) {
      try {
        const parsedUrl = new URL(databaseUrl);
        if (parsedUrl.hostname) dbHost = parsedUrl.hostname;
        if (parsedUrl.port) dbPort = parseInt(parsedUrl.port, 10);
        if (parsedUrl.username) dbUser = decodeURIComponent(parsedUrl.username);
        if (parsedUrl.password) dbPassword = decodeURIComponent(parsedUrl.password);
        const parsedName = parsedUrl.pathname.replace(/^\//, '');
        if (parsedName && parsedName !== 'sys') dbName = parsedName;
      } catch (e) {
        console.warn('[Database] Invalid DATABASE_URL format.');
      }
    }

    if (dbHost && dbUser) {
      const useSsl = process.env.DB_SSL !== 'false';
      const connectionOptions = {
        host: dbHost,
        port: dbPort,
        user: dbUser,
        password: dbPassword,
        connectTimeout: 5000,
        ...(useSsl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' } } : {})
      };

      try {
        pool = mysql.createPool({
          ...connectionOptions,
          database: dbName,
          waitForConnections: true,
          connectionLimit: 5,
          maxIdle: 0,
          idleTimeout: 1000,
          enableKeepAlive: false,
          queueLimit: 0
        });

        await pool.query('SELECT 1');
        dbType = 'mysql';
        console.log(`[Database] Remote MySQL/TiDB connected '${dbName}' on ${dbHost}:${dbPort}`);
        await setupTablesMySQL();
      } catch (mysqlErr) {
        console.warn(`[Database] Remote MySQL unavailable (${mysqlErr.message}). Falling back to SQLite.`);
        dbType = 'sqlite';
      }
    }
  }

  await seedDefaultAdmin();
  dbInitialized = true;
}

async function addMySqlColumnIfMissing(table, column, definition) {
  try {
    const [rows] = await pool.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
    if (!rows || rows.length === 0) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  } catch (e) {
    // Ignore if already exists or race condition
  }
}

async function addSqliteColumnIfMissing(table, column, definition) {
  try {
    const [rows] = await rawQuery(`PRAGMA table_info(${table})`);
    const exists = Array.isArray(rows) && rows.some(r => r.name === column);
    if (!exists) {
      await rawQuery(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  } catch (e) {
    // Ignore if already exists
  }
}

async function setupTablesMySQL() {
  const createAdmins = `
    CREATE TABLE IF NOT EXISTS \`admins\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`username\` VARCHAR(50) NOT NULL UNIQUE,
      \`password\` VARCHAR(255) NOT NULL,
      \`email\` VARCHAR(100) NOT NULL UNIQUE,
      \`name\` VARCHAR(100) NOT NULL,
      \`mobile_number\` VARCHAR(15) NULL,
      \`role\` VARCHAR(30) NOT NULL DEFAULT 'super_admin',
      \`reset_token_hash\` VARCHAR(128) NULL,
      \`reset_token_expires_at\` DATETIME NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_admin_username\` (\`username\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createDonors = `
    CREATE TABLE IF NOT EXISTS \`donors\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`user_type\` VARCHAR(20) NOT NULL DEFAULT 'student',
      \`name\` VARCHAR(100) NOT NULL,
      \`date_of_birth\` DATE NULL,
      \`gender\` VARCHAR(20) NULL,
      \`blood_group\` VARCHAR(25) NOT NULL,
      \`weight_kg\` DECIMAL(5,2) NULL,
      \`last_donated_date\` DATE NULL,
      \`department\` VARCHAR(150) NOT NULL,
      \`register_number\` VARCHAR(50) NOT NULL UNIQUE,
      \`contact_number\` VARCHAR(15) NOT NULL,
      \`alt_contact_number\` VARCHAR(15) NULL,
      \`email\` VARCHAR(100) NOT NULL UNIQUE,
      \`address\` TEXT NULL,
      \`city\` VARCHAR(80) NULL,
      \`district\` VARCHAR(80) NULL,
      \`state_ut\` VARCHAR(100) NOT NULL,
      \`pin_code\` VARCHAR(10) NULL,
      \`languages\` TEXT NOT NULL,
      \`has_health_problem\` TINYINT(1) NOT NULL DEFAULT 0,
      \`health_problem_details\` TEXT NULL,
      \`has_regular_medicine\` TINYINT(1) NOT NULL DEFAULT 0,
      \`medicine_details\` TEXT NULL,
      \`consumes_alcohol_substance\` TINYINT(1) NOT NULL DEFAULT 0,
      \`declaration_agreed\` TINYINT(1) NOT NULL DEFAULT 1,
      \`approval_status\` VARCHAR(20) NOT NULL DEFAULT 'approved',
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`deleted_at\` TIMESTAMP NULL DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_donor_user_type\` (\`user_type\`),
      INDEX \`idx_donor_blood_group\` (\`blood_group\`),
      INDEX \`idx_donor_department\` (\`department\`),
      INDEX \`idx_donor_city\` (\`city\`),
      INDEX \`idx_donor_state\` (\`state_ut\`),
      INDEX \`idx_donor_reg_no\` (\`register_number\`),
      INDEX \`idx_donor_phone\` (\`contact_number\`),
      INDEX \`idx_donor_email\` (\`email\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createHistory = `
    CREATE TABLE IF NOT EXISTS \`donation_history\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`donor_id\` INT NOT NULL,
      \`donation_date\` DATE NOT NULL,
      \`units\` INT NOT NULL DEFAULT 1,
      \`location\` VARCHAR(150) NULL,
      \`notes\` TEXT NULL,
      \`recorded_by\` VARCHAR(50) NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_history_donor\` (\`donor_id\`),
      INDEX \`idx_history_date\` (\`donation_date\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createLogs = `
    CREATE TABLE IF NOT EXISTS \`activity_logs\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`admin_username\` VARCHAR(50) NOT NULL,
      \`action\` VARCHAR(100) NOT NULL,
      \`details\` TEXT NULL,
      \`ip_address\` VARCHAR(45) NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_log_admin\` (\`admin_username\`),
      INDEX \`idx_log_action\` (\`action\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createPendingUpdates = `
    CREATE TABLE IF NOT EXISTS \`pending_donation_updates\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`donor_id\` INT NOT NULL,
      \`register_number\` VARCHAR(50) NOT NULL,
      \`donor_name\` VARCHAR(100) NOT NULL,
      \`current_date\` DATE NULL,
      \`requested_date\` DATE NOT NULL,
      \`status\` VARCHAR(20) DEFAULT 'pending',
      \`requested_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`reviewed_at\` TIMESTAMP NULL,
      \`reviewed_by\` VARCHAR(50) NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createSettings = `
    CREATE TABLE IF NOT EXISTS \`system_settings\` (
      \`setting_key\` VARCHAR(50) PRIMARY KEY,
      \`setting_value\` VARCHAR(255) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  await pool.query(createAdmins);
  await pool.query(createDonors);
  await pool.query(createHistory);
  await pool.query(createLogs);
  await pool.query(createPendingUpdates);
  await pool.query(createSettings);

  // Additive migrations for existing installations
  await addMySqlColumnIfMissing('donors', 'user_type', "VARCHAR(20) NOT NULL DEFAULT 'student'");
  await addMySqlColumnIfMissing('donors', 'date_of_birth', 'DATE NULL');
  await addMySqlColumnIfMissing('donors', 'gender', 'VARCHAR(20) NULL');
  await addMySqlColumnIfMissing('donors', 'weight_kg', 'DECIMAL(5,2) NULL');
  await addMySqlColumnIfMissing('donors', 'address', 'TEXT NULL');
  await addMySqlColumnIfMissing('donors', 'city', 'VARCHAR(80) NULL');
  await addMySqlColumnIfMissing('donors', 'district', 'VARCHAR(80) NULL');
  await addMySqlColumnIfMissing('donors', 'pin_code', 'VARCHAR(10) NULL');
  await addMySqlColumnIfMissing('donors', 'approval_status', "VARCHAR(20) NOT NULL DEFAULT 'approved'");
  await addMySqlColumnIfMissing('donors', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1');
  await addMySqlColumnIfMissing('donors', 'deleted_at', 'TIMESTAMP NULL DEFAULT NULL');
  await addMySqlColumnIfMissing('admins', 'reset_token_hash', 'VARCHAR(128) NULL');
  await addMySqlColumnIfMissing('admins', 'reset_token_expires_at', 'DATETIME NULL');
  await addMySqlColumnIfMissing('admins', 'mobile_number', 'VARCHAR(15) NULL');
}

async function setupTablesSQLite() {
  const createAdmins = `
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      mobile_number TEXT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin',
      reset_token_hash TEXT NULL,
      reset_token_expires_at TEXT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `;

  const createDonors = `
    CREATE TABLE IF NOT EXISTS donors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_type TEXT NOT NULL DEFAULT 'student',
      name TEXT NOT NULL,
      date_of_birth TEXT NULL,
      gender TEXT NULL,
      blood_group TEXT NOT NULL,
      weight_kg REAL NULL,
      last_donated_date TEXT NULL,
      department TEXT NOT NULL,
      register_number TEXT NOT NULL UNIQUE,
      contact_number TEXT NOT NULL,
      alt_contact_number TEXT NULL,
      email TEXT NOT NULL UNIQUE,
      address TEXT NULL,
      city TEXT NULL,
      district TEXT NULL,
      state_ut TEXT NOT NULL,
      pin_code TEXT NULL,
      languages TEXT NOT NULL,
      has_health_problem INTEGER NOT NULL DEFAULT 0,
      health_problem_details TEXT NULL,
      has_regular_medicine INTEGER NOT NULL DEFAULT 0,
      medicine_details TEXT NULL,
      consumes_alcohol_substance INTEGER NOT NULL DEFAULT 0,
      declaration_agreed INTEGER NOT NULL DEFAULT 1,
      approval_status TEXT NOT NULL DEFAULT 'approved',
      is_active INTEGER NOT NULL DEFAULT 1,
      deleted_at DATETIME NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `;

  const createHistory = `
    CREATE TABLE IF NOT EXISTS donation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donor_id INTEGER NOT NULL,
      donation_date TEXT NOT NULL,
      units INTEGER NOT NULL DEFAULT 1,
      location TEXT NULL,
      notes TEXT NULL,
      recorded_by TEXT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `;

  const createLogs = `
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_username TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NULL,
      ip_address TEXT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `;

  const createPendingUpdates = `
    CREATE TABLE IF NOT EXISTS pending_donation_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donor_id INTEGER NOT NULL,
      register_number TEXT NOT NULL,
      donor_name TEXT NOT NULL,
      current_date TEXT NULL,
      requested_date TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME NULL,
      reviewed_by TEXT NULL
    );
  `;

  const createSettings = `
    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL
    );
  `;

  await rawQuery(createAdmins);
  await rawQuery(createDonors);
  await rawQuery(createHistory);
  await rawQuery(createLogs);
  await rawQuery(createPendingUpdates);
  await rawQuery(createSettings);

  // Additive migrations for existing SQLite databases
  await addSqliteColumnIfMissing('donors', 'user_type', "TEXT DEFAULT 'student'");
  await addSqliteColumnIfMissing('donors', 'date_of_birth', 'TEXT NULL');
  await addSqliteColumnIfMissing('donors', 'gender', 'TEXT NULL');
  await addSqliteColumnIfMissing('donors', 'weight_kg', 'REAL NULL');
  await addSqliteColumnIfMissing('donors', 'address', 'TEXT NULL');
  await addSqliteColumnIfMissing('donors', 'city', 'TEXT NULL');
  await addSqliteColumnIfMissing('donors', 'district', 'TEXT NULL');
  await addSqliteColumnIfMissing('donors', 'pin_code', 'TEXT NULL');
  await addSqliteColumnIfMissing('donors', 'approval_status', "TEXT NOT NULL DEFAULT 'approved'");
  await addSqliteColumnIfMissing('donors', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
  await addSqliteColumnIfMissing('donors', 'deleted_at', 'DATETIME NULL');
  await addSqliteColumnIfMissing('admins', 'reset_token_hash', 'TEXT NULL');
  await addSqliteColumnIfMissing('admins', 'reset_token_expires_at', 'TEXT NULL');
  await addSqliteColumnIfMissing('admins', 'mobile_number', 'TEXT NULL');
}

async function seedDefaultAdmin() {
  try {
    await rawQuery("UPDATE admins SET role = 'coordinator' WHERE LOWER(role) = 'staff'");
    await rawQuery("UPDATE donors SET approval_status = 'approved' WHERE approval_status = 'pending'");
    const [rows] = await rawQuery('SELECT id FROM admins LIMIT 1');
    if (!rows || rows.length === 0) {
      const username = process.env.DEFAULT_ADMIN_USERNAME || 'admin';
      const email = process.env.DEFAULT_ADMIN_EMAIL || 'nss@pondiuni.edu.in';
      const rawPassword = process.env.DEFAULT_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
      const hashedPassword = await bcrypt.hash(rawPassword, 12);
      await rawQuery(
        'INSERT INTO admins (username, password, email, name, role) VALUES (?, ?, ?, ?, ?)',
        [username, hashedPassword, email, 'Super Admin', 'super_admin']
      );
      if (process.env.DEFAULT_ADMIN_PASSWORD) {
        console.log(`[Database] Initial super_admin created for "${username}" using DEFAULT_ADMIN_PASSWORD.`);
      } else {
        console.log(`[Database] Initial super_admin created: username="${username}" | generated password="${rawPassword}" (set DEFAULT_ADMIN_PASSWORD in .env to customize).`);
      }
    }
  } catch (e) {
    console.error('[Database] Failed to seed initial admin:', e.message);
  }
}

module.exports = {
  db,
  initDatabase
};
