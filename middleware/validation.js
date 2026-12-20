const { DonorSchema } = require('../utils/validator');

function validateDonorRegistration(req, res, next) {
  // Honeypot check: bots often fill hidden website/company fields
  if (req.body && req.body.website && String(req.body.website).trim() !== '') {
    return res.status(400).json({
      success: false,
      code: 'BOT_DETECTED',
      message: 'Submission rejected. Please reload the form and try again.'
    });
  }

  const result = DonorSchema.validateDonor(req.body, { isPublic: true });
  if (!result.valid) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: result.errors.join(' '),
      errors: result.errorsByField,
      errorList: result.errorList
    });
  }

  // Pass normalized fields downstream while keeping extra flags if any
  req.normalizedDonor = result.normalized;
  req.donorWarnings = result.warnings;
  next();
}

module.exports = {
  validateDonorRegistration
};
