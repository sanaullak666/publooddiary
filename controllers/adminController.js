const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const AdminModel = require('../models/adminModel');
const DonorModel = require('../models/donorModel');
const LogModel = require('../models/logModel');
const { generateCSV } = require('../utils/exportHelper');
const { DonorSchema } = require('../utils/validator');
const { maskDonorForRole, normalizeRole } = require('../middleware/authMiddleware');

function validateStrongPassword(pw) {
  if (!pw || typeof pw !== 'string' || pw.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[\d\W]/.test(pw)) {
    return 'Password must include uppercase, lowercase, and at least one number or symbol.';
  }
  return null;
}

const AdminController = {
  async login(req, res) {
    try {
      const { username, password } = req.body;
      const clientIp = req.ip || req.socket.remoteAddress;

      if (!username || !password) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Username and password are required.'
        });
      }

      const admin = await AdminModel.findByUsername(username);
      if (!admin) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid administrator credentials.'
        });
      }

      const passwordMatch = await bcrypt.compare(password, admin.password);
      if (!passwordMatch) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid administrator credentials.'
        });
      }

      const role = normalizeRole(admin.role);
      req.session.admin = {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        email: admin.email,
        role
      };

      await LogModel.addLog(admin.username, 'Admin Login', `Signed in (${role}) from IP ${clientIp}`, clientIp);

      return res.json({
        success: true,
        message: 'Login successful. Redirecting to Admin Dashboard...',
        admin: {
          username: admin.username,
          name: admin.name,
          role
        }
      });
    } catch (err) {
      console.error('[AdminController.login] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error during admin login.'
      });
    }
  },

  async logout(req, res) {
    try {
      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      req.session.destroy(async () => {
        await LogModel.addLog(adminUsername, 'Admin Logout', 'Administrator signed out', clientIp);
        return res.json({
          success: true,
          message: 'Logged out successfully.'
        });
      });
    } catch (err) {
      console.error('[AdminController.logout] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error during logout.'
      });
    }
  },

  async forgotPassword(req, res) {
    try {
      const identifier = String(req.body?.identifier || '').trim();
      const clientIp = req.ip || req.socket.remoteAddress;

      if (!identifier) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Enter your admin username or email address.'
        });
      }

      const admin = await AdminModel.findByUsernameOrEmail(identifier);
      if (admin) {
        const rawToken = crypto.randomBytes(24).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

        await AdminModel.setResetToken(admin.id, tokenHash, expiresAt);
        await LogModel.addLog(admin.username, 'Password Reset Requested', `Reset token generated from IP ${clientIp}`, clientIp);

        if (process.env.PASSWORD_RESET_WEBHOOK_URL) {
          try {
            await fetch(process.env.PASSWORD_RESET_WEBHOOK_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: admin.username, email: admin.email, resetToken: rawToken, expiresAt })
            });
          } catch (webhookErr) {
            console.warn('[PasswordReset] Webhook delivery failed:', webhookErr.message);
          }
        } else if (process.env.NODE_ENV !== 'production') {
          console.log(`[PasswordReset] Token for "${admin.username}" (expires in 15m): ${rawToken}`);
        }
      }

      // Uniform response so account existence cannot be enumerated
      return res.json({
        success: true,
        message: 'If an administrator account matches that username or email, reset instructions have been issued (check server logs in local development).'
      });
    } catch (err) {
      console.error('[AdminController.forgotPassword] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Unable to process password reset request.'
      });
    }
  },

  async resetPassword(req, res) {
    try {
      const token = String(req.body?.token || '').trim();
      const newPassword = String(req.body?.new_password || '');
      const clientIp = req.ip || req.socket.remoteAddress;

      if (!token) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Reset token is required.'
        });
      }

      const pwErr = validateStrongPassword(newPassword);
      if (pwErr) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: pwErr
        });
      }

      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const admin = await AdminModel.findByResetTokenHash(tokenHash);
      if (!admin) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_TOKEN',
          message: 'Reset token is invalid or has expired.'
        });
      }

      const hashed = await bcrypt.hash(newPassword, 12);
      await AdminModel.updatePassword(admin.id, hashed);
      await LogModel.addLog(admin.username, 'Password Reset Completed', `Password updated via reset token from IP ${clientIp}`, clientIp);

      return res.json({
        success: true,
        message: 'Password updated successfully. You can now sign in with your new password.'
      });
    } catch (err) {
      console.error('[AdminController.resetPassword] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error resetting password.'
      });
    }
  },

  async getStats(req, res) {
    try {
      const stats = await DonorModel.getStats();
      return res.json({ success: true, stats });
    } catch (err) {
      console.error('[AdminController.getStats] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Failed to load dashboard statistics.'
      });
    }
  },

  async getDonors(req, res) {
    try {
      const role = req.session?.admin?.role || 'viewer';
      const data = await DonorModel.findAll(req.query);
      const donors = data.donors.map(d => maskDonorForRole(d, role));
      return res.json({
        success: true,
        ...data,
        donors
      });
    } catch (err) {
      console.error('[AdminController.getDonors] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error retrieving donor records.'
      });
    }
  },

  async createDonor(req, res) {
    try {
      const result = DonorSchema.validateDonor(req.body, { isPublic: false });
      if (!result.valid) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: result.errors.join(' '),
          errors: result.errorsByField,
          errorList: result.errorList
        });
      }

      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;
      const normalized = result.normalized;

      const dupCheck = await DonorModel.checkDuplicates({
        register_number: normalized.register_number,
        email: normalized.email,
        contact_number: normalized.contact_number
      });
      if (dupCheck.duplicate) {
        const labelMap = {
          register_number: 'University Register Number',
          email: 'Email Address',
          contact_number: 'Mobile Number'
        };
        const msg = `A donor with this ${labelMap[dupCheck.field] || dupCheck.field} is already registered.`;
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_RECORD',
          field: dupCheck.field,
          message: msg,
          errors: { [dupCheck.field]: msg }
        });
      }

      const donorId = await DonorModel.create(normalized, { approval_status: 'approved' });
      await LogModel.addLog(
        adminUsername,
        'Donor Added by Admin',
        `Added donor ID ${donorId} (${normalized.name}, Reg: ${normalized.register_number})`,
        clientIp
      );

      return res.status(201).json({
        success: true,
        message: 'New donor added successfully by administrator.',
        donorId,
        warnings: result.warnings
      });
    } catch (err) {
      console.error('[AdminController.createDonor] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error creating donor record.'
      });
    }
  },

  async getDonorById(req, res) {
    try {
      const { id } = req.params;
      const adminUsername = req.session?.admin?.username || 'admin';
      const role = req.session?.admin?.role || 'viewer';
      const clientIp = req.ip || req.socket.remoteAddress;

      const donor = await DonorModel.findById(id);
      if (!donor) {
        return res.status(404).json({
          success: false,
          code: 'NOT_FOUND',
          message: 'Donor record not found.'
        });
      }

      const donationHistory = await DonorModel.getDonationHistory(id);
      await LogModel.addLog(adminUsername, 'Donor Viewed', `Viewed donor ID ${id} (${donor.name}, Reg: ${donor.register_number})`, clientIp);

      return res.json({
        success: true,
        donor: maskDonorForRole(donor, role),
        donationHistory
      });
    } catch (err) {
      console.error('[AdminController.getDonorById] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error retrieving donor details.'
      });
    }
  },

  async updateDonor(req, res) {
    try {
      const { id } = req.params;
      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      const existingDonor = await DonorModel.findById(id);
      if (!existingDonor) {
        return res.status(404).json({
          success: false,
          code: 'NOT_FOUND',
          message: 'Donor record not found.'
        });
      }

      // Same strict validation schema as public registration
      const result = DonorSchema.validateDonor(req.body, { isPublic: false });
      if (!result.valid) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: result.errors.join(' '),
          errors: result.errorsByField,
          errorList: result.errorList
        });
      }

      const normalized = result.normalized;
      const dupCheck = await DonorModel.checkDuplicates({
        register_number: normalized.register_number,
        email: normalized.email,
        contact_number: normalized.contact_number
      }, id);

      if (dupCheck.duplicate) {
        const labelMap = {
          register_number: 'University Register Number',
          email: 'Email Address',
          contact_number: 'Mobile Number'
        };
        const msg = `Another donor with this ${labelMap[dupCheck.field] || dupCheck.field} already exists.`;
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_RECORD',
          field: dupCheck.field,
          message: msg,
          errors: { [dupCheck.field]: msg }
        });
      }

      const updated = await DonorModel.update(id, {
        ...normalized,
        approval_status: req.body.approval_status,
        is_active: req.body.is_active
      });
      if (!updated) {
        return res.status(400).json({
          success: false,
          code: 'UPDATE_FAILED',
          message: 'Failed to update donor record.'
        });
      }

      await LogModel.addLog(
        adminUsername,
        'Donor Edited',
        `Edited donor ID ${id} (${normalized.name}, Reg: ${normalized.register_number})`,
        clientIp
      );

      return res.json({
        success: true,
        message: 'Donor record updated successfully.',
        warnings: result.warnings
      });
    } catch (err) {
      console.error('[AdminController.updateDonor] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error updating donor record.'
      });
    }
  },

  async updateDonorStatus(req, res) {
    try {
      const { id } = req.params;
      const { approval_status, is_active } = req.body;
      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      const donor = await DonorModel.findById(id);
      if (!donor) {
        return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Donor record not found.' });
      }

      const ok = await DonorModel.updateStatus(id, { approval_status, is_active });
      if (!ok) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Provide a valid status update.' });
      }

      const changes = [];
      if (approval_status) changes.push(`approval=${approval_status}`);
      if (is_active !== undefined && is_active !== null) changes.push(`active=${is_active ? 'yes' : 'no'}`);
      await LogModel.addLog(adminUsername, 'Donor Status Changed', `Updated donor ID ${id} (${donor.name}): ${changes.join(', ')}`, clientIp);

      return res.json({ success: true, message: 'Donor status updated.' });
    } catch (err) {
      console.error('[AdminController.updateDonorStatus] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Server error updating donor status.' });
    }
  },

  async bulkAction(req, res) {
    try {
      const { ids, action } = req.body || {};
      const adminUsername = req.session?.admin?.username || 'admin';
      const role = req.session?.admin?.role || 'viewer';
      const clientIp = req.ip || req.socket.remoteAddress;

      const allowedActions = ['approve', 'reject', 'activate', 'deactivate', 'soft_delete'];
      if (!Array.isArray(ids) || ids.length === 0 || !allowedActions.includes(action)) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Select at least one donor and a valid bulk action.'
        });
      }

      if (action === 'soft_delete' && role !== 'super_admin') {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Only Super Admin can soft-delete donor records.'
        });
      }

      const affected = await DonorModel.bulkAction(ids, action);
      await LogModel.addLog(
        adminUsername,
        `Bulk ${action}`,
        `Applied "${action}" to ${affected} donor(s): [${ids.slice(0, 20).join(', ')}]`,
        clientIp
      );

      return res.json({
        success: true,
        message: `Bulk action "${action}" applied to ${affected} donor(s).`,
        affected
      });
    } catch (err) {
      console.error('[AdminController.bulkAction] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error executing bulk action.'
      });
    }
  },

  async deleteDonor(req, res) {
    try {
      const { id } = req.params;
      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      const donor = await DonorModel.findById(id);
      if (!donor) {
        return res.status(404).json({
          success: false,
          code: 'NOT_FOUND',
          message: 'Donor record not found.'
        });
      }

      const deleted = await DonorModel.softDelete(id);
      if (!deleted) {
        return res.status(400).json({
          success: false,
          code: 'DELETE_FAILED',
          message: 'Failed to soft-delete donor record.'
        });
      }

      await LogModel.addLog(adminUsername, 'Donor Soft-Deleted', `Soft-deleted donor ID ${id} (${donor.name}, Reg: ${donor.register_number})`, clientIp);

      return res.json({
        success: true,
        message: 'Donor record archived (soft-deleted) successfully.'
      });
    } catch (err) {
      console.error('[AdminController.deleteDonor] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error deleting donor record.'
      });
    }
  },

  async addDonationHistory(req, res) {
    try {
      const { id } = req.params;
      const { donation_date, units, location, notes } = req.body || {};
      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      const donor = await DonorModel.findById(id);
      if (!donor) {
        return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Donor not found.' });
      }

      if (!donation_date) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Donation date is required.' });
      }

      const dateCheck = DonorSchema.validateDonor(
        { last_donated_date: donation_date },
        { isPublic: false, partialFields: ['last_donated_date'] }
      );
      if (!dateCheck.valid) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: dateCheck.errors.join(' ')
        });
      }

      await DonorModel.addDonationHistory(id, {
        donation_date: dateCheck.normalized.last_donated_date,
        units,
        location,
        notes,
        recorded_by: adminUsername
      });

      await LogModel.addLog(
        adminUsername,
        'Donation History Recorded',
        `Recorded donation on ${dateCheck.normalized.last_donated_date} for donor ID ${id} (${donor.name})`,
        clientIp
      );

      const history = await DonorModel.getDonationHistory(id);
      return res.status(201).json({
        success: true,
        message: 'Donation entry recorded.',
        donationHistory: history
      });
    } catch (err) {
      console.error('[AdminController.addDonationHistory] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Failed to record donation.' });
    }
  },

  async exportDonors(req, res) {
    try {
      const adminUsername = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;
      const format = (req.query.format || 'csv').toLowerCase();

      const options = { ...req.query, limit: 5000, page: 1 };
      const { donors } = await DonorModel.findAll(options);

      await LogModel.addLog(adminUsername, 'Records Exported', `Exported ${donors.length} donor records in ${format.toUpperCase()} format`, clientIp);

      if (format === 'csv' || format === 'excel') {
        const csvData = generateCSV(donors);
        const filename = `PU_Blood_Directory_Donors_${Date.now()}.${format === 'excel' ? 'xls' : 'csv'}`;

        res.setHeader('Content-Type', format === 'excel' ? 'application/vnd.ms-excel; charset=utf-8' : 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send(csvData);
      }
      return res.json({ success: true, donors });
    } catch (err) {
      console.error('[AdminController.exportDonors] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error exporting donor records.'
      });
    }
  },

  async getActivityLogs(req, res) {
    try {
      const logData = await LogModel.getLogs(req.query);
      return res.json({
        success: true,
        ...logData
      });
    } catch (err) {
      console.error('[AdminController.getActivityLogs] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error retrieving activity logs.'
      });
    }
  },

  async listUsers(req, res) {
    try {
      const users = await AdminModel.findAll();
      return res.json({ success: true, users });
    } catch (err) {
      console.error('[AdminController.listUsers] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Failed to load admin users.' });
    }
  },

  async createUser(req, res) {
    try {
      const { username, password, email, name, mobile_number, role } = req.body || {};
      const actor = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      if (!username || !email || !name || !password) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Username, name, email, and password are required.' });
      }
      const rawPhone = String(mobile_number || '').trim();
      const cleanPhone = rawPhone ? rawPhone.replace(/[\s\-()]/g, '').replace(/^\+91/, '').replace(/^91(?=\d{10}$)/, '') : null;
      if (cleanPhone && !/^[6-9]\d{9}$/.test(cleanPhone)) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' });
      }
      const pwErr = validateStrongPassword(password);
      if (pwErr) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: pwErr });
      }

      const existing = await AdminModel.findByUsernameOrEmail(username) || await AdminModel.findByEmail(email);
      if (existing) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_RECORD', message: 'Username or email already exists.' });
      }

      const hashedPassword = await bcrypt.hash(password, 12);
      const userId = await AdminModel.create({
        username,
        password: hashedPassword,
        email,
        name,
        mobile_number: cleanPhone,
        role: normalizeRole(role)
      });

      await LogModel.addLog(actor, 'Admin User Created', `Created user "${username}" with role ${normalizeRole(role)}`, clientIp);
      return res.status(201).json({ success: true, message: 'Admin user created.', userId });
    } catch (err) {
      console.error('[AdminController.createUser] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Failed to create admin user.' });
    }
  },

  async updateUserRole(req, res) {
    try {
      const { id } = req.params;
      const { role } = req.body || {};
      const actor = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      if (Number(id) === Number(req.session?.admin?.id)) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'You cannot change your own role.' });
      }

      const target = await AdminModel.findById(id);
      if (!target) {
        return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'User not found.' });
      }

      const normalized = normalizeRole(role);
      await AdminModel.updateRole(id, normalized);
      await LogModel.addLog(actor, 'Admin Role Updated', `Changed role for "${target.username}" to ${normalized}`, clientIp);
      return res.json({ success: true, message: `Updated role for ${target.username} to ${normalized}.` });
    } catch (err) {
      console.error('[AdminController.updateUserRole] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Failed to update role.' });
    }
  },

  async updateUser(req, res) {
    try {
      const { id } = req.params;
      const { username, name, email, mobile_number, role, password } = req.body || {};
      const actor = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      const target = await AdminModel.findById(id);
      if (!target) {
        return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Team member not found.' });
      }

      const cleanUsername = String(username || '').trim();
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPhone = String(mobile_number || '').trim();
      const cleanPhone = rawPhone ? rawPhone.replace(/[\s\-()]/g, '').replace(/^\+91/, '').replace(/^91(?=\d{10}$)/, '') : null;
      if (!cleanUsername || !cleanName || !cleanEmail) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Username, name, and email are required.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Enter a valid email address.' });
      }
      if (cleanPhone && !/^[6-9]\d{9}$/.test(cleanPhone)) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' });
      }

      const isSelf = Number(id) === Number(req.session?.admin?.id);
      const normalized = normalizeRole(role || target.role);
      if (isSelf && normalized !== target.role) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'You cannot change your own role.' });
      }

      const byUsername = await AdminModel.findByUsername(cleanUsername);
      if (byUsername && Number(byUsername.id) !== Number(id)) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_RECORD', message: 'Username is already taken by another account.' });
      }
      const byEmail = await AdminModel.findByEmail(cleanEmail);
      if (byEmail && Number(byEmail.id) !== Number(id)) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_RECORD', message: 'Email is already in use by another account.' });
      }

      await AdminModel.update(id, {
        username: cleanUsername,
        name: cleanName,
        email: cleanEmail,
        mobile_number: cleanPhone,
        role: isSelf ? target.role : normalized
      });

      if (password && String(password).trim() !== '') {
        const pwErr = validateStrongPassword(password);
        if (pwErr) {
          return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: pwErr });
        }
        const hashedPassword = await bcrypt.hash(password, 12);
        await AdminModel.updatePassword(id, hashedPassword);
      }

      if (isSelf && req.session?.admin) {
        req.session.admin.username = cleanUsername;
        req.session.admin.name = cleanName;
        req.session.admin.email = cleanEmail;
      }

      await LogModel.addLog(actor, 'Admin User Updated', `Updated account "${cleanUsername}" (ID ${id})`, clientIp);
      return res.json({ success: true, message: `Updated team member "${cleanUsername}".` });
    } catch (err) {
      console.error('[AdminController.updateUser] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Failed to update team member.' });
    }
  },

  async deleteUser(req, res) {
    try {
      const { id } = req.params;
      const actor = req.session?.admin?.username || 'admin';
      const clientIp = req.ip || req.socket.remoteAddress;

      if (Number(id) === Number(req.session?.admin?.id)) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'You cannot delete your own account.' });
      }

      const target = await AdminModel.findById(id);
      if (!target) {
        return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Team member not found.' });
      }

      if (target.role === 'super_admin') {
        const allUsers = await AdminModel.findAll();
        const superCount = allUsers.filter(u => u.role === 'super_admin').length;
        if (superCount <= 1) {
          return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Cannot delete the last remaining Super Admin.' });
        }
      }

      await AdminModel.deleteById(id);
      await LogModel.addLog(actor, 'Admin User Deleted', `Deleted account "${target.username}" (${target.role})`, clientIp);
      return res.json({ success: true, message: `Deleted team member "${target.username}".` });
    } catch (err) {
      console.error('[AdminController.deleteUser] Error:', err);
      return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Failed to delete team member.' });
    }
  },

  async getPublicContacts(req, res) {
    try {
      const contacts = await AdminModel.getPublicContactNumbers();
      return res.json({ success: true, contacts });
    } catch (err) {
      console.error('[AdminController.getPublicContacts] Error:', err);
      return res.status(500).json({ success: false, contacts: [] });
    }
  },

  async getSessionStatus(req, res) {
    if (req.session && req.session.admin) {
      return res.json({
        authenticated: true,
        admin: {
          ...req.session.admin,
          role: normalizeRole(req.session.admin.role)
        }
      });
    }
    return res.json({ authenticated: false });
  }
};

module.exports = AdminController;
