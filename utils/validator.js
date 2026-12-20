const DonorSchema = require('../public/js/shared-validator');

function validateDonorData(data, options = {}) {
  return DonorSchema.validateDonor(data, options);
}

module.exports = {
  validateDonorData,
  DonorSchema,
  ALLOWED_BLOOD_GROUPS: DonorSchema.ALLOWED_BLOOD_GROUPS,
  ALLOWED_GENDERS: DonorSchema.ALLOWED_GENDERS
};
