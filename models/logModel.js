const { db } = require('../config/database');

const LogModel = {
  async addLog(adminUsername, action, details = '', ipAddress = '') {
    try {
      const sql = 'INSERT INTO activity_logs (admin_username, action, details, ip_address) VALUES (?, ?, ?, ?)';
      await db.query(sql, [adminUsername, action, details, ipAddress]);
    } catch (err) {
      console.error('[LogModel] Failed to insert activity log:', err);
    }
  },

  async getLogs(options = {}) {
    const { search, dateStart, dateEnd, page = 1, limit = 15 } = options;
    const whereConditions = [];
    const params = [];

    if (search && search.trim() !== '') {
      const term = `%${search.trim()}%`;
      whereConditions.push('(admin_username LIKE ? OR action LIKE ? OR details LIKE ?)');
      params.push(term, term, term);
    }

    if (dateStart && /^\d{4}-\d{2}-\d{2}$/.test(dateStart)) {
      whereConditions.push('DATE(created_at) >= ?');
      params.push(dateStart);
    }

    if (dateEnd && /^\d{4}-\d{2}-\d{2}$/.test(dateEnd)) {
      whereConditions.push('DATE(created_at) <= ?');
      params.push(dateEnd);
    }

    const whereSql = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

    const countSql = `SELECT COUNT(*) as total FROM activity_logs ${whereSql}`;
    const [countRows] = await db.query(countSql, params);
    const totalCount = Number(countRows[0].total || countRows[0]['COUNT(*)'] || 0);

    const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 15));
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const offset = (safePage - 1) * safeLimit;

    const dataSql = `
      SELECT * FROM activity_logs
      ${whereSql}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `;

    const [rows] = await db.query(dataSql, [...params, safeLimit, offset]);

    return {
      logs: rows,
      totalCount,
      page: safePage,
      totalPages: Math.ceil(totalCount / safeLimit) || 1
    };
  }
};

module.exports = LogModel;
