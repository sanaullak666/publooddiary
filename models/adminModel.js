const { db } = require('../config/database');

const AdminModel = {
  normalizeRole(role) {
    const r = String(role || '').trim().toLowerCase();
    if (r === 'administrator' || r === 'super_admin' || r === 'super admin') return 'super_admin';
    if (r === 'coordinator' || r === 'staff') return 'coordinator';
    if (r === 'viewer') return 'viewer';
    return 'coordinator';
  },

  async findByUsername(username) {
    const [rows] = await db.query('SELECT * FROM admins WHERE LOWER(username) = LOWER(?)', [String(username || '').trim()]);
    if (rows.length === 0) return null;
    rows[0].role = this.normalizeRole(rows[0].role);
    return rows[0];
  },

  async findByEmail(email) {
    const [rows] = await db.query('SELECT * FROM admins WHERE LOWER(email) = LOWER(?)', [String(email || '').trim()]);
    if (rows.length === 0) return null;
    rows[0].role = this.normalizeRole(rows[0].role);
    return rows[0];
  },

  async findByUsernameOrEmail(identifier) {
    const term = String(identifier || '').trim();
    const [rows] = await db.query(
      'SELECT * FROM admins WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)',
      [term, term]
    );
    if (rows.length === 0) return null;
    rows[0].role = this.normalizeRole(rows[0].role);
    return rows[0];
  },

  async findById(id) {
    const [rows] = await db.query('SELECT id, username, email, name, mobile_number, role, created_at FROM admins WHERE id = ?', [id]);
    if (rows.length === 0) return null;
    rows[0].role = this.normalizeRole(rows[0].role);
    return rows[0];
  },

  async findAll() {
    const [rows] = await db.query('SELECT id, username, email, name, mobile_number, role, created_at FROM admins ORDER BY id ASC');
    return rows.map(r => ({ ...r, role: this.normalizeRole(r.role) }));
  },

  async getPublicContactNumbers() {
    const [rows] = await db.query(
      "SELECT mobile_number FROM admins WHERE mobile_number IS NOT NULL AND TRIM(mobile_number) != '' ORDER BY id ASC"
    );
    const fixed = new Set(['9188382205', '9444470765']);
    const seen = new Set();
    const numbers = [];
    rows.forEach(r => {
      const digits = String(r.mobile_number || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
      if (/^[6-9]\d{9}$/.test(digits) && !fixed.has(digits) && !seen.has(digits)) {
        seen.add(digits);
        numbers.push(digits);
      }
    });
    return numbers;
  },

  async create(adminData) {
    const { username, password, email, name, mobile_number = null, role } = adminData;
    const normalizedRole = this.normalizeRole(role);
    const [result] = await db.query(
      'INSERT INTO admins (username, password, email, name, mobile_number, role) VALUES (?, ?, ?, ?, ?, ?)',
      [String(username).trim(), password, String(email).trim().toLowerCase(), String(name).trim(), mobile_number || null, normalizedRole]
    );
    return result.insertId;
  },

  async updateRole(id, role) {
    const normalizedRole = this.normalizeRole(role);
    const [result] = await db.query(
      'UPDATE admins SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [normalizedRole, id]
    );
    return result.affectedRows > 0;
  },

  async update(id, { username, email, name, mobile_number = null, role }) {
    const normalizedRole = this.normalizeRole(role);
    const [result] = await db.query(
      'UPDATE admins SET username = ?, email = ?, name = ?, mobile_number = ?, role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [String(username).trim(), String(email).trim().toLowerCase(), String(name).trim(), mobile_number || null, normalizedRole, id]
    );
    return result.affectedRows > 0;
  },

  async deleteById(id) {
    const [result] = await db.query('DELETE FROM admins WHERE id = ?', [id]);
    return result.affectedRows > 0;
  },

  async setResetToken(id, tokenHash, expiresAtIso) {
    const [result] = await db.query(
      'UPDATE admins SET reset_token_hash = ?, reset_token_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [tokenHash, expiresAtIso, id]
    );
    return result.affectedRows > 0;
  },

  async findByResetTokenHash(tokenHash) {
    const [rows] = await db.query(
      'SELECT * FROM admins WHERE reset_token_hash = ?',
      [tokenHash]
    );
    if (rows.length === 0) return null;
    const admin = rows[0];
    if (!admin.reset_token_expires_at || new Date(admin.reset_token_expires_at).getTime() < Date.now()) {
      return null;
    }
    admin.role = this.normalizeRole(admin.role);
    return admin;
  },

  async updatePassword(id, hashedPassword) {
    const [result] = await db.query(
      'UPDATE admins SET password = ?, reset_token_hash = NULL, reset_token_expires_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [hashedPassword, id]
    );
    return result.affectedRows > 0;
  }
};

module.exports = AdminModel;
