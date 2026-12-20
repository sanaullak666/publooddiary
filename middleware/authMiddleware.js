function normalizeRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'administrator' || r === 'super_admin' || r === 'super admin') return 'super_admin';
  if (r === 'coordinator' || r === 'staff') return 'coordinator';
  if (r === 'viewer') return 'viewer';
  return 'coordinator';
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) {
    req.session.admin.role = normalizeRole(req.session.admin.role);
    return next();
  }

  if (req.xhr || req.headers.accept?.includes('json') || req.originalUrl?.startsWith('/api/') || req.path.startsWith('/api/')) {
    return res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: 'Administrator authentication is required.'
    });
  }

  return res.redirect('/404');
}

function requireRole(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map(normalizeRole);
  return (req, res, next) => {
    if (!req.session || !req.session.admin) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Administrator authentication is required.'
      });
    }
    const role = normalizeRole(req.session.admin.role);
    if (!normalizedAllowed.includes(role)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: `Your role (${role}) does not have permission to perform this action.`
      });
    }
    next();
  };
}

function maskPhone(phone) {
  if (!phone) return 'N/A';
  const s = String(phone);
  if (s.length <= 4) return '****';
  return `${'*'.repeat(s.length - 4)}${s.slice(-4)}`;
}

function maskEmail(email) {
  if (!email) return 'N/A';
  const parts = String(email).split('@');
  if (parts.length !== 2) return '***';
  const local = parts[0];
  return `${local.slice(0, 2)}***@${parts[1]}`;
}

function maskDonorForRole(donor, role) {
  const normalized = normalizeRole(role);
  if (normalized !== 'viewer' || !donor) return donor;
  return {
    ...donor,
    contact_number: maskPhone(donor.contact_number),
    alt_contact_number: donor.alt_contact_number ? maskPhone(donor.alt_contact_number) : null,
    email: maskEmail(donor.email),
    address: donor.address ? 'Restricted (Viewer role)' : null,
    health_problem_details: donor.has_health_problem ? 'Restricted (Viewer role)' : null,
    medicine_details: donor.has_regular_medicine ? 'Restricted (Viewer role)' : null,
    _masked: true
  };
}

module.exports = {
  requireAdmin,
  requireRole,
  normalizeRole,
  maskDonorForRole
};
