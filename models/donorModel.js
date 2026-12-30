const { db } = require('../config/database');
const { DonorSchema } = require('../utils/validator');

function toBoolInt(val) {
  if (val === true || val === 1 || val === '1' || val === 'true') return 1;
  return 0;
}

function parseLanguagesJson(languages) {
  if (Array.isArray(languages)) return JSON.stringify(languages);
  if (typeof languages === 'string') {
    try {
      const parsed = JSON.parse(languages);
      if (Array.isArray(parsed)) return JSON.stringify(parsed);
    } catch (e) {
      const splitArr = languages.split(',').map(s => s.trim()).filter(Boolean);
      return JSON.stringify(splitArr.length > 0 ? splitArr : [languages]);
    }
  }
  return JSON.stringify([]);
}

function formatDonorRow(donor) {
  if (!donor) return donor;
  try {
    donor.languages = JSON.parse(donor.languages);
  } catch (e) {
    if (typeof donor.languages === 'string') {
      donor.languages = donor.languages.split(',').map(s => s.trim()).filter(Boolean);
    } else {
      donor.languages = [];
    }
  }
  donor.eligibility = DonorSchema.getDonationEligibility(donor.last_donated_date, donor.gender);
  return donor;
}

function getIsoDateDaysAgo(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

const DonorModel = {
  async checkDuplicates({ register_number, email, contact_number }, excludeId = null) {
    const regStr = register_number ? DonorSchema.cleanText(register_number) : '';
    const emailStr = email ? DonorSchema.normalizeEmail(email) : '';
    const phoneStr = contact_number ? DonorSchema.normalizePhone(contact_number) : '';

    if (regStr) {
      let sqlReg = 'SELECT id FROM donors WHERE LOWER(register_number) = LOWER(?) AND deleted_at IS NULL';
      const paramsReg = [regStr];
      if (excludeId) {
        sqlReg += ' AND id != ?';
        paramsReg.push(excludeId);
      }
      const [rowsReg] = await db.query(sqlReg, paramsReg);
      if (rowsReg && rowsReg.length > 0) return { duplicate: true, field: 'register_number' };
    }

    if (emailStr) {
      let sqlEmail = 'SELECT id FROM donors WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL';
      const paramsEmail = [emailStr];
      if (excludeId) {
        sqlEmail += ' AND id != ?';
        paramsEmail.push(excludeId);
      }
      const [rowsEmail] = await db.query(sqlEmail, paramsEmail);
      if (rowsEmail && rowsEmail.length > 0) return { duplicate: true, field: 'email' };
    }

    if (phoneStr) {
      let sqlPhone = 'SELECT id FROM donors WHERE contact_number = ? AND deleted_at IS NULL';
      const paramsPhone = [phoneStr];
      if (excludeId) {
        sqlPhone += ' AND id != ?';
        paramsPhone.push(excludeId);
      }
      const [rowsPhone] = await db.query(sqlPhone, paramsPhone);
      if (rowsPhone && rowsPhone.length > 0) return { duplicate: true, field: 'contact_number' };
    }

    return { duplicate: false };
  },

  async create(donorData, { approval_status = 'approved' } = {}) {
    const {
      name,
      date_of_birth,
      gender,
      blood_group,
      weight_kg,
      last_donated_date,
      department,
      register_number,
      contact_number,
      alt_contact_number,
      email,
      address,
      city,
      district,
      state_ut,
      pin_code,
      languages,
      has_health_problem,
      health_problem_details,
      has_regular_medicine,
      medicine_details,
      consumes_alcohol_substance,
      declaration_agreed
    } = donorData;

    const languagesJson = parseLanguagesJson(languages);
    const healthProblemBool = toBoolInt(has_health_problem);
    const regularMedicineBool = toBoolInt(has_regular_medicine);
    const alcoholSubstanceBool = toBoolInt(consumes_alcohol_substance);
    const declarationBool = toBoolInt(declaration_agreed);

    const normalizedPhone = DonorSchema.normalizePhone(contact_number);
    const normalizedAlt = alt_contact_number ? DonorSchema.normalizePhone(alt_contact_number) : null;
    const normalizedEmail = DonorSchema.normalizeEmail(email);

    const sql = `
      INSERT INTO donors (
        name, date_of_birth, gender, blood_group, weight_kg, last_donated_date,
        department, register_number, contact_number, alt_contact_number, email,
        address, city, district, state_ut, pin_code, languages,
        has_health_problem, health_problem_details, has_regular_medicine,
        medicine_details, consumes_alcohol_substance, declaration_agreed,
        approval_status, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `;

    const params = [
      DonorSchema.cleanText(name),
      date_of_birth ? DonorSchema.cleanText(date_of_birth) : null,
      gender ? DonorSchema.cleanText(gender) : null,
      DonorSchema.cleanText(blood_group),
      weight_kg !== null && weight_kg !== undefined && weight_kg !== '' ? Number(weight_kg) : null,
      last_donated_date ? DonorSchema.cleanText(last_donated_date) : null,
      DonorSchema.cleanText(department),
      DonorSchema.cleanText(register_number).toUpperCase(),
      normalizedPhone,
      normalizedAlt || null,
      normalizedEmail,
      address ? DonorSchema.cleanText(address) : null,
      city ? DonorSchema.cleanText(city) : null,
      district ? DonorSchema.cleanText(district) : null,
      DonorSchema.cleanText(state_ut),
      pin_code ? DonorSchema.cleanText(pin_code) : null,
      languagesJson,
      healthProblemBool,
      healthProblemBool === 1 && health_problem_details ? DonorSchema.cleanText(health_problem_details) : null,
      regularMedicineBool,
      regularMedicineBool === 1 && medicine_details ? DonorSchema.cleanText(medicine_details) : null,
      alcoholSubstanceBool,
      declarationBool,
      approval_status
    ];

    const [result] = await db.query(sql, params);
    const newId = result.insertId;

    if (last_donated_date) {
      await this.addDonationHistory(newId, {
        donation_date: DonorSchema.cleanText(last_donated_date),
        units: 1,
        location: 'Reported at registration',
        notes: 'Initial last donation date',
        recorded_by: 'self-registration'
      }, { updateDonorLastDate: false });
    }

    return newId;
  },

  async findByRegisterNumberOrEmail(identifier) {
    const term = DonorSchema.cleanText(identifier);
    const normalizedPhone = DonorSchema.normalizePhone(term);
    const sql = `
      SELECT id, name, gender, blood_group, department, register_number, email, contact_number, last_donated_date, approval_status, is_active
      FROM donors
      WHERE deleted_at IS NULL
        AND (LOWER(register_number) = LOWER(?) OR LOWER(email) = LOWER(?) OR contact_number = ?)
    `;
    const [rows] = await db.query(sql, [term, term.toLowerCase(), normalizedPhone]);
    return rows.length > 0 ? formatDonorRow(rows[0]) : null;
  },

  async updateLastDonationDate(identifier, newDate) {
    const term = DonorSchema.cleanText(identifier);
    const sql = `
      UPDATE donors
      SET last_donated_date = ?, updated_at = CURRENT_TIMESTAMP
      WHERE deleted_at IS NULL AND (LOWER(register_number) = LOWER(?) OR LOWER(email) = LOWER(?))
    `;
    const [result] = await db.query(sql, [DonorSchema.cleanText(newDate), term, term.toLowerCase()]);
    if (result.affectedRows > 0) {
      const donor = await this.findByRegisterNumberOrEmail(term);
      if (donor) {
        await this.addDonationHistory(donor.id, {
          donation_date: DonorSchema.cleanText(newDate),
          units: 1,
          location: 'Self-reported update',
          notes: 'Updated via donation record page',
          recorded_by: donor.register_number
        }, { updateDonorLastDate: false });
      }
    }
    return result.affectedRows > 0;
  },

  async findById(id, { includeDeleted = false } = {}) {
    const deletedClause = includeDeleted ? '' : 'AND deleted_at IS NULL';
    const [rows] = await db.query(`SELECT * FROM donors WHERE id = ? ${deletedClause}`, [id]);
    if (rows.length === 0) return null;
    return formatDonorRow(rows[0]);
  },

  async findAll(options = {}) {
    const {
      search,
      blood_group,
      department,
      state_ut,
      city,
      language,
      approval_status,
      is_active,
      eligibility,
      last_donated_start,
      last_donated_end,
      has_health_problem,
      has_regular_medicine,
      consumes_alcohol_substance,
      include_deleted = false,
      sort_by = 'created_at',
      sort_order = 'DESC',
      page = 1,
      limit = 10
    } = options;

    const whereConditions = [];
    const params = [];

    if (!include_deleted) {
      whereConditions.push('deleted_at IS NULL');
    }

    if (search && search.trim() !== '') {
      const term = `%${search.trim()}%`;
      whereConditions.push(`(
        name LIKE ? OR
        register_number LIKE ? OR
        email LIKE ? OR
        contact_number LIKE ? OR
        blood_group LIKE ? OR
        department LIKE ? OR
        city LIKE ? OR
        district LIKE ? OR
        state_ut LIKE ? OR
        languages LIKE ?
      )`);
      params.push(term, term, term, term, term, term, term, term, term, term);
    }

    if (blood_group && blood_group !== '') {
      whereConditions.push('blood_group = ?');
      params.push(blood_group);
    }

    if (department && department !== '') {
      whereConditions.push('department = ?');
      params.push(department);
    }

    if (state_ut && state_ut !== '') {
      whereConditions.push('state_ut = ?');
      params.push(state_ut);
    }

    if (city && city.trim() !== '') {
      whereConditions.push('LOWER(COALESCE(city, "")) LIKE LOWER(?)');
      params.push(`%${city.trim()}%`);
    }

    if (language && language.trim() !== '') {
      whereConditions.push('LOWER(languages) LIKE LOWER(?)');
      params.push(`%${language.trim()}%`);
    }

    if (approval_status && approval_status !== '') {
      whereConditions.push('approval_status = ?');
      params.push(approval_status);
    }

    if (is_active !== undefined && is_active !== '') {
      whereConditions.push('is_active = ?');
      params.push(is_active === '1' || is_active === 'true' || is_active === 1 || is_active === true ? 1 : 0);
    }

    if (eligibility === 'eligible' || eligibility === 'waiting') {
      const cutoff90 = getIsoDateDaysAgo(90);
      const cutoff120 = getIsoDateDaysAgo(120);
      if (eligibility === 'eligible') {
        whereConditions.push(`(
          last_donated_date IS NULL OR last_donated_date = ''
          OR (LOWER(COALESCE(gender, '')) = 'female' AND last_donated_date <= ?)
          OR (LOWER(COALESCE(gender, '')) != 'female' AND last_donated_date <= ?)
        )`);
        params.push(cutoff120, cutoff90);
      } else {
        whereConditions.push(`(
          last_donated_date IS NOT NULL AND last_donated_date != ''
          AND (
            (LOWER(COALESCE(gender, '')) = 'female' AND last_donated_date > ?)
            OR (LOWER(COALESCE(gender, '')) != 'female' AND last_donated_date > ?)
          )
        )`);
        params.push(cutoff120, cutoff90);
      }
    }

    if (last_donated_start && last_donated_start !== '') {
      whereConditions.push('last_donated_date >= ?');
      params.push(last_donated_start);
    }

    if (last_donated_end && last_donated_end !== '') {
      whereConditions.push('last_donated_date <= ?');
      params.push(last_donated_end);
    }

    if (has_health_problem !== undefined && has_health_problem !== '') {
      whereConditions.push('has_health_problem = ?');
      params.push(has_health_problem === 'true' || has_health_problem === '1' ? 1 : 0);
    }

    if (has_regular_medicine !== undefined && has_regular_medicine !== '') {
      whereConditions.push('has_regular_medicine = ?');
      params.push(has_regular_medicine === 'true' || has_regular_medicine === '1' ? 1 : 0);
    }

    if (consumes_alcohol_substance !== undefined && consumes_alcohol_substance !== '') {
      whereConditions.push('consumes_alcohol_substance = ?');
      params.push(consumes_alcohol_substance === 'true' || consumes_alcohol_substance === '1' ? 1 : 0);
    }

    const whereSql = whereConditions.length > 0 ? 'WHERE ' + whereConditions.join(' AND ') : '';

    const countSql = `SELECT COUNT(*) as total FROM donors ${whereSql}`;
    const [countRows] = await db.query(countSql, params);
    const totalCount = Number(countRows[0].total || countRows[0]['COUNT(*)'] || 0);

    const allowedSortColumns = ['name', 'blood_group', 'register_number', 'department', 'city', 'last_donated_date', 'created_at', 'approval_status'];
    const safeSortBy = allowedSortColumns.includes(sort_by) ? sort_by : 'created_at';
    const safeSortOrder = String(sort_order).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const safeLimit = Math.min(5000, Math.max(1, parseInt(limit, 10) || 10));
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const offset = (safePage - 1) * safeLimit;

    const dataSql = `
      SELECT * FROM donors
      ${whereSql}
      ORDER BY ${safeSortBy} ${safeSortOrder}
      LIMIT ? OFFSET ?
    `;

    const [rows] = await db.query(dataSql, [...params, safeLimit, offset]);
    const donors = rows.map(formatDonorRow);

    return {
      donors,
      totalCount,
      page: safePage,
      totalPages: Math.ceil(totalCount / safeLimit) || 1
    };
  },

  async getStats() {
    const [rows] = await db.query(
      'SELECT id, blood_group, gender, last_donated_date, department, approval_status, is_active, created_at FROM donors WHERE deleted_at IS NULL'
    );
    const cutoff30 = getIsoDateDaysAgo(30);
    const byBloodGroup = {};
    const byDepartment = {};
    let eligibleNow = 0;
    let waitingNow = 0;
    let newRegistrations = 0;
    let pendingCount = 0;
    let activeCount = 0;

    rows.forEach(r => {
      const isActiveDonor = Number(r.is_active) !== 0;
      const isNotRejected = r.approval_status !== 'rejected';
      const isAvailableInPool = isActiveDonor && isNotRejected;

      if (r.approval_status === 'pending') pendingCount += 1;
      if (isActiveDonor) activeCount += 1;

      if (r.created_at && String(r.created_at).slice(0, 10) >= cutoff30) {
        newRegistrations += 1;
      }

      if (!isAvailableInPool) return;

      const bg = r.blood_group || 'Unknown';
      byBloodGroup[bg] = (byBloodGroup[bg] || 0) + 1;

      const dept = r.department || 'Unspecified';
      byDepartment[dept] = (byDepartment[dept] || 0) + 1;

      const elig = DonorSchema.getDonationEligibility(r.last_donated_date, r.gender);
      if (elig.eligible) eligibleNow += 1;
      else waitingNow += 1;
    });

    return {
      total: rows.length,
      eligibleNow,
      waitingNow,
      newRegistrations,
      pendingCount,
      activeCount,
      byBloodGroup,
      byDepartment
    };
  },

  async publicSearch(options = {}) {
    const { blood_group, department, state_ut, search } = options;
    const whereConditions = ['deleted_at IS NULL', 'is_active = 1', "approval_status != 'rejected'"];
    const params = [];

    if (blood_group && blood_group.trim() !== '') {
      whereConditions.push('blood_group = ?');
      params.push(blood_group.trim());
    }
    if (department && department.trim() !== '') {
      whereConditions.push('department = ?');
      params.push(department.trim());
    }
    if (state_ut && state_ut.trim() !== '') {
      whereConditions.push('state_ut = ?');
      params.push(state_ut.trim());
    }
    if (search && search.trim() !== '') {
      const term = `%${search.trim()}%`;
      whereConditions.push('(name LIKE ? OR department LIKE ? OR state_ut LIKE ? OR city LIKE ?)');
      params.push(term, term, term, term);
    }

    const whereSql = 'WHERE ' + whereConditions.join(' AND ');
    const sql = `
      SELECT id, name, gender, blood_group, department, city, state_ut, languages, last_donated_date
      FROM donors
      ${whereSql}
      ORDER BY name ASC
      LIMIT 100
    `;
    const [rows] = await db.query(sql, params);
    return rows.map(formatDonorRow);
  },

  async update(id, donorData) {
    const {
      name,
      date_of_birth,
      gender,
      blood_group,
      weight_kg,
      last_donated_date,
      department,
      register_number,
      contact_number,
      alt_contact_number,
      email,
      address,
      city,
      district,
      state_ut,
      pin_code,
      languages,
      has_health_problem,
      health_problem_details,
      has_regular_medicine,
      medicine_details,
      consumes_alcohol_substance,
      approval_status,
      is_active
    } = donorData;

    const languagesJson = parseLanguagesJson(languages);
    const healthProblemBool = toBoolInt(has_health_problem);
    const regularMedicineBool = toBoolInt(has_regular_medicine);
    const alcoholSubstanceBool = toBoolInt(consumes_alcohol_substance);

    const normalizedPhone = DonorSchema.normalizePhone(contact_number);
    const normalizedAlt = alt_contact_number ? DonorSchema.normalizePhone(alt_contact_number) : null;
    const normalizedEmail = DonorSchema.normalizeEmail(email);

    const sql = `
      UPDATE donors
      SET
        name = ?, date_of_birth = ?, gender = ?, blood_group = ?, weight_kg = ?,
        last_donated_date = ?, department = ?, register_number = ?,
        contact_number = ?, alt_contact_number = ?, email = ?,
        address = ?, city = ?, district = ?, state_ut = ?, pin_code = ?,
        languages = ?, has_health_problem = ?, health_problem_details = ?,
        has_regular_medicine = ?, medicine_details = ?, consumes_alcohol_substance = ?,
        approval_status = COALESCE(?, approval_status),
        is_active = COALESCE(?, is_active),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND deleted_at IS NULL
    `;

    const params = [
      DonorSchema.cleanText(name),
      date_of_birth ? DonorSchema.cleanText(date_of_birth) : null,
      gender ? DonorSchema.cleanText(gender) : null,
      DonorSchema.cleanText(blood_group),
      weight_kg !== null && weight_kg !== undefined && weight_kg !== '' ? Number(weight_kg) : null,
      last_donated_date ? DonorSchema.cleanText(last_donated_date) : null,
      DonorSchema.cleanText(department),
      DonorSchema.cleanText(register_number).toUpperCase(),
      normalizedPhone,
      normalizedAlt || null,
      normalizedEmail,
      address ? DonorSchema.cleanText(address) : null,
      city ? DonorSchema.cleanText(city) : null,
      district ? DonorSchema.cleanText(district) : null,
      DonorSchema.cleanText(state_ut),
      pin_code ? DonorSchema.cleanText(pin_code) : null,
      languagesJson,
      healthProblemBool,
      healthProblemBool === 1 && health_problem_details ? DonorSchema.cleanText(health_problem_details) : null,
      regularMedicineBool,
      regularMedicineBool === 1 && medicine_details ? DonorSchema.cleanText(medicine_details) : null,
      alcoholSubstanceBool,
      approval_status || null,
      is_active !== undefined && is_active !== null ? toBoolInt(is_active) : null,
      id
    ];

    const [result] = await db.query(sql, params);
    return result.affectedRows > 0;
  },

  async updateStatus(id, { approval_status, is_active }) {
    const sets = [];
    const params = [];
    if (approval_status && ['pending', 'approved', 'rejected'].includes(approval_status)) {
      sets.push('approval_status = ?');
      params.push(approval_status);
    }
    if (is_active !== undefined && is_active !== null) {
      sets.push('is_active = ?');
      params.push(toBoolInt(is_active));
    }
    if (sets.length === 0) return false;
    sets.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id);
    const [result] = await db.query(
      `UPDATE donors SET ${sets.join(', ')} WHERE id = ? AND deleted_at IS NULL`,
      params
    );
    return result.affectedRows > 0;
  },

  async softDelete(id) {
    const [result] = await db.query(
      'UPDATE donors SET deleted_at = CURRENT_TIMESTAMP, is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    return result.affectedRows > 0;
  },

  async bulkAction(ids, action) {
    const cleanIds = Array.from(new Set((ids || []).map(x => parseInt(x, 10)).filter(x => x > 0)));
    if (cleanIds.length === 0) return 0;

    const placeholders = cleanIds.map(() => '?').join(',');
    let sql = '';
    if (action === 'approve') {
      sql = `UPDATE donors SET approval_status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE id IN (${placeholders}) AND deleted_at IS NULL`;
    } else if (action === 'reject') {
      sql = `UPDATE donors SET approval_status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id IN (${placeholders}) AND deleted_at IS NULL`;
    } else if (action === 'activate') {
      sql = `UPDATE donors SET is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE id IN (${placeholders}) AND deleted_at IS NULL`;
    } else if (action === 'deactivate') {
      sql = `UPDATE donors SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id IN (${placeholders}) AND deleted_at IS NULL`;
    } else if (action === 'soft_delete') {
      sql = `UPDATE donors SET deleted_at = CURRENT_TIMESTAMP, is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id IN (${placeholders}) AND deleted_at IS NULL`;
    } else {
      return 0;
    }

    const [result] = await db.query(sql, cleanIds);
    return result.affectedRows || 0;
  },

  async getDonationHistory(donorId) {
    const [rows] = await db.query(
      'SELECT * FROM donation_history WHERE donor_id = ? ORDER BY donation_date DESC, created_at DESC',
      [donorId]
    );
    return rows || [];
  },

  async addDonationHistory(donorId, { donation_date, units = 1, location = '', notes = '', recorded_by = '' }, { updateDonorLastDate = true } = {}) {
    const cleanDate = DonorSchema.cleanText(donation_date);
    if (!cleanDate) return null;

    const [result] = await db.query(
      'INSERT INTO donation_history (donor_id, donation_date, units, location, notes, recorded_by) VALUES (?, ?, ?, ?, ?, ?)',
      [donorId, cleanDate, Math.max(1, parseInt(units, 10) || 1), DonorSchema.cleanText(location), DonorSchema.cleanText(notes), recorded_by]
    );

    if (updateDonorLastDate) {
      await db.query(
        `UPDATE donors
         SET last_donated_date = CASE WHEN last_donated_date IS NULL OR last_donated_date = '' OR last_donated_date < ? THEN ? ELSE last_donated_date END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND deleted_at IS NULL`,
        [cleanDate, cleanDate, donorId]
      );
    }

    return result.insertId;
  }
};

module.exports = DonorModel;
