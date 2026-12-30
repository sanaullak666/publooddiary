const DonorModel = require('../models/donorModel');
const { DonorSchema } = require('../utils/validator');

const DonorController = {
  async register(req, res) {
    try {
      const normalized = req.normalizedDonor || DonorSchema.validateDonor(req.body, { isPublic: true }).normalized;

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
        const fieldLabel = labelMap[dupCheck.field] || dupCheck.field;
        const msg = `A donor with this ${fieldLabel} is already registered. Use Update Donation Date if you already have an account.`;
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_RECORD',
          field: dupCheck.field,
          message: msg,
          errors: { [dupCheck.field]: msg }
        });
      }

      const donorId = await DonorModel.create(normalized, { approval_status: 'approved' });
      const eligibility = DonorSchema.getDonationEligibility(normalized.last_donated_date, normalized.gender);
      const registrationCode = `PUBD-${String(donorId).padStart(5, '0')}`;

      return res.status(201).json({
        success: true,
        message: 'Registration successful. Thank you for joining PU Blood Diary.',
        donorId,
        registrationCode,
        eligibility,
        warnings: req.donorWarnings || []
      });
    } catch (err) {
      console.error('[DonorController.register] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'An internal server error occurred while registering. Please try again.'
      });
    }
  },

  async lookupForUpdate(req, res) {
    try {
      const { identifier } = req.query;
      if (!identifier || String(identifier).trim() === '') {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Enter your University Register Number, Email Address, or 10-digit Mobile Number.'
        });
      }

      const donor = await DonorModel.findByRegisterNumberOrEmail(identifier);
      if (!donor) {
        return res.status(404).json({
          success: false,
          code: 'NOT_FOUND',
          message: 'No registered donor found matching that Register Number, Email, or Mobile Number.'
        });
      }

      return res.json({
        success: true,
        donor: {
          name: donor.name,
          gender: donor.gender,
          blood_group: donor.blood_group,
          department: donor.department,
          last_donated_date: donor.last_donated_date,
          register_number: donor.register_number,
          eligibility: donor.eligibility
        }
      });
    } catch (err) {
      console.error('[DonorController.lookupForUpdate] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error looking up donor record.'
      });
    }
  },

  async updateDonationDate(req, res) {
    try {
      const { identifier, new_donation_date } = req.body;
      if (!identifier || !new_donation_date) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Donor identifier and new donation date are required.'
        });
      }

      const dateCheck = DonorSchema.validateDonor(
        { last_donated_date: new_donation_date },
        { isPublic: false, partialFields: ['last_donated_date'] }
      );
      if (!dateCheck.valid) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          message: dateCheck.errors.join(' '),
          errors: dateCheck.errorsByField
        });
      }

      const existing = await DonorModel.findByRegisterNumberOrEmail(identifier);
      if (!existing) {
        return res.status(404).json({
          success: false,
          code: 'NOT_FOUND',
          message: 'Donor record not found.'
        });
      }

      const updated = await DonorModel.updateLastDonationDate(existing.register_number, dateCheck.normalized.last_donated_date);
      if (!updated) {
        return res.status(400).json({
          success: false,
          code: 'UPDATE_FAILED',
          message: 'Failed to update donation date.'
        });
      }

      const eligibility = DonorSchema.getDonationEligibility(dateCheck.normalized.last_donated_date, existing.gender);

      return res.json({
        success: true,
        message: 'Last blood donation date updated successfully.',
        eligibility
      });
    } catch (err) {
      console.error('[DonorController.updateDonationDate] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Server error updating donation date.'
      });
    }
  },

  async publicSearch(req, res) {
    try {
      const donors = await DonorModel.publicSearch(req.query);
      return res.json({
        success: true,
        count: donors.length,
        donors
      });
    } catch (err) {
      console.error('[DonorController.publicSearch] Error:', err);
      return res.status(500).json({
        success: false,
        code: 'SERVER_ERROR',
        message: 'Error fetching blood donor search results.'
      });
    }
  }
};

module.exports = DonorController;
