/* ====================================================================
   PU Blood Diary - Shared Validation & Eligibility Schema
   Used by BOTH client (browser window.DonorSchema) and server (Node).
   ==================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DonorSchema = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ALLOWED_BLOOD_GROUPS = [
    'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-',
    'Bombay Blood Group (hh)', 'Rh-null (Rare)'
  ];

  const ALLOWED_GENDERS = ['Male', 'Female', 'Other'];

  const NAME_REGEX = /^[\p{L}\s.'-]+$/u;
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const PIN_REGEX = /^\d{6}$/;

  function parseBool(val) {
    return val === true || val === 1 || val === '1' || val === 'true' || val === 'on';
  }

  function cleanText(val) {
    if (val === null || val === undefined) return '';
    return String(val).replace(/\s+/g, ' ').trim();
  }

  /**
   * Normalizes an Indian mobile number with optional +91 / 91 prefix,
   * spaces, or dashes into a 10-digit string if valid.
   */
  function normalizePhone(val) {
    if (val === null || val === undefined) return '';
    let digits = String(val).replace(/[\s()-]/g, '');
    if (digits.startsWith('+91')) {
      digits = digits.slice(3);
    } else if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return digits;
  }

  function isValidPhone(val) {
    const normalized = normalizePhone(val);
    return /^[6-9]\d{9}$/.test(normalized);
  }

  function normalizeEmail(val) {
    return cleanText(val).toLowerCase();
  }

  function toIsoDateString(val) {
    if (val instanceof Date && !isNaN(val.getTime())) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = cleanText(val);
    if (!s) return '';
    const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    if (isoMatch) return isoMatch[1];
    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return s;
  }

  function parseIsoDateParts(dateStr) {
    const s = toIsoDateString(dateStr);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day, iso: s, utcMs: d.getTime() };
  }

  function getTodayUtcParts(now = new Date()) {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const utcMs = Date.UTC(year, month - 1, day);
    return { year, month, day, iso, utcMs };
  }

  function calculateAge(dobStr, now = new Date()) {
    const dob = parseIsoDateParts(dobStr);
    if (!dob) return null;
    const today = getTodayUtcParts(now);
    if (dob.utcMs > today.utcMs) return -1;
    let age = today.year - dob.year;
    if (
      today.month < dob.month ||
      (today.month === dob.month && today.day < dob.day)
    ) {
      age -= 1;
    }
    return age;
  }

  function getWaitingDaysForGender(gender) {
    return cleanText(gender).toLowerCase() === 'female' ? 120 : 90;
  }

  /**
   * Computes automatic donation eligibility (~90 days men, ~120 days women).
   */
  function getDonationEligibility(lastDonatedDateStr, gender = '') {
    const waitDays = getWaitingDaysForGender(gender);
    if (lastDonatedDateStr === null || lastDonatedDateStr === undefined) {
      return {
        eligible: true,
        daysSince: null,
        daysRemaining: 0,
        waitDays,
        nextEligibleDate: null,
        text: 'Eligible to Donate',
        message: 'Eligible to donate now.'
      };
    }
    const cleaned = lastDonatedDateStr instanceof Date ? toIsoDateString(lastDonatedDateStr) : cleanText(lastDonatedDateStr);
    if (!cleaned || cleaned === 'Never' || cleaned === 'N/A') {
      return {
        eligible: true,
        daysSince: null,
        daysRemaining: 0,
        waitDays,
        nextEligibleDate: null,
        text: 'Eligible to Donate',
        message: 'Eligible to donate now.'
      };
    }

    const parts = parseIsoDateParts(cleaned);
    if (!parts) {
      return {
        eligible: true,
        daysSince: null,
        daysRemaining: 0,
        waitDays,
        nextEligibleDate: null,
        text: 'Eligible to Donate',
        message: 'Eligible to donate now.'
      };
    }

    const today = getTodayUtcParts();
    const diffDays = Math.floor((today.utcMs - parts.utcMs) / (1000 * 60 * 60 * 24));

    if (diffDays >= waitDays) {
      return {
        eligible: true,
        daysSince: diffDays,
        daysRemaining: 0,
        waitDays,
        nextEligibleDate: null,
        text: 'Eligible to Donate',
        message: `Eligible to donate now (last donated ${diffDays} days ago).`
      };
    }

    const daysRemaining = Math.max(1, waitDays - diffDays);
    const nextMs = parts.utcMs + waitDays * 24 * 60 * 60 * 1000;
    const nextDate = new Date(nextMs).toISOString().slice(0, 10);
    const ruleLabel = waitDays === 120 ? '4-month (120-day) interval for women' : '3-month (90-day) interval';
    return {
      eligible: false,
      daysSince: diffDays,
      daysRemaining,
      waitDays,
      nextEligibleDate: nextDate,
      text: `Eligible in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`,
      message: `Not yet eligible to donate (${ruleLabel}). Eligible again in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} on ${nextDate}.`
    };
  }

  function normalizeLanguages(languages) {
    if (Array.isArray(languages)) {
      return languages.map(cleanText).filter(Boolean);
    }
    if (typeof languages === 'string') {
      try {
        const parsed = JSON.parse(languages);
        if (Array.isArray(parsed)) return parsed.map(cleanText).filter(Boolean);
      } catch (e) {
        return languages.split(',').map(cleanText).filter(Boolean);
      }
    }
    return [];
  }

  /**
   * Validates a single field or the full donor payload.
   * Returns { valid, errorsByField, errorList, normalized, warnings }.
   */
  function validateDonor(rawInput = {}, options = {}) {
    const { isPublic = true, isUpdate = false, partialFields = null } = options;
    const errorsByField = {};
    const warnings = [];

    const checkField = (field) => {
      if (Array.isArray(partialFields)) return partialFields.includes(field);
      if (isUpdate) return rawInput[field] !== undefined;
      return true;
    };

    const addError = (field, message) => {
      if (!errorsByField[field]) errorsByField[field] = message;
    };

    const name = cleanText(rawInput.name);
    const date_of_birth = cleanText(rawInput.date_of_birth);
    const gender = cleanText(rawInput.gender);
    const blood_group = cleanText(rawInput.blood_group);
    const weightRaw = rawInput.weight_kg !== undefined ? rawInput.weight_kg : rawInput.weight;
    const weight_kg = weightRaw === '' || weightRaw === null || weightRaw === undefined ? '' : Number(weightRaw);
    const register_number = cleanText(rawInput.register_number).toUpperCase();
    const department = cleanText(rawInput.department);
    const contact_number = normalizePhone(rawInput.contact_number);
    const alt_contact_raw = cleanText(rawInput.alt_contact_number);
    const alt_contact_number = alt_contact_raw ? normalizePhone(alt_contact_raw) : '';
    const email = normalizeEmail(rawInput.email);
    const address = cleanText(rawInput.address);
    const city = cleanText(rawInput.city);
    const district = cleanText(rawInput.district);
    const state_ut = cleanText(rawInput.state_ut);
    const pin_code = cleanText(rawInput.pin_code);
    const languages = normalizeLanguages(rawInput.languages);
    const last_donated_date = cleanText(rawInput.last_donated_date);
    const has_health_problem = parseBool(rawInput.has_health_problem);
    const health_problem_details = cleanText(rawInput.health_problem_details);
    const has_regular_medicine = parseBool(rawInput.has_regular_medicine);
    const medicine_details = cleanText(rawInput.medicine_details);
    const consumes_alcohol_substance = parseBool(rawInput.consumes_alcohol_substance);
    const declaration_agreed = parseBool(rawInput.declaration_agreed);

    if (checkField('name')) {
      if (!name) {
        addError('name', 'Enter your full name (2–60 characters).');
      } else if (name.length < 2 || name.length > 60) {
        addError('name', 'Full name must be between 2 and 60 characters.');
      } else if (!NAME_REGEX.test(name)) {
        addError('name', "Full name may only contain letters, spaces, periods (.), apostrophes ('), and hyphens (-).");
      }
    }

    if (checkField('date_of_birth')) {
      if (!date_of_birth) {
        addError('date_of_birth', 'Enter your date of birth (must be 18–65 years old).');
      } else {
        const age = calculateAge(date_of_birth);
        if (age === null) {
          addError('date_of_birth', 'Enter a valid date of birth (YYYY-MM-DD).');
        } else if (age < 0) {
          addError('date_of_birth', 'Date of birth cannot be in the future.');
        } else if (age < 18 || age > 65) {
          addError('date_of_birth', `Donors must be between 18 and 65 years old (calculated age: ${age}).`);
        }
      }
    }

    if (checkField('gender')) {
      if (!gender || !ALLOWED_GENDERS.includes(gender)) {
        addError('gender', 'Select your gender (Male, Female, or Other).');
      }
    }

    if (checkField('blood_group')) {
      if (!blood_group || !ALLOWED_BLOOD_GROUPS.includes(blood_group)) {
        addError('blood_group', 'Select a valid blood group from the list.');
      }
    }

    if (checkField('weight_kg')) {
      if (weight_kg === '' || Number.isNaN(weight_kg)) {
        addError('weight_kg', 'Enter your weight in kilograms (minimum 50 kg).');
      } else if (weight_kg < 50) {
        addError('weight_kg', 'Minimum weight required for blood donation is 50 kg.');
      } else if (weight_kg > 250) {
        addError('weight_kg', 'Enter a realistic body weight (50–250 kg).');
      }
    }

    if (checkField('register_number')) {
      if (!register_number || register_number.length < 3 || register_number.length > 50) {
        addError('register_number', 'Enter your University Register Number (3–50 characters).');
      }
    }

    if (checkField('department')) {
      if (!department) {
        addError('department', 'Select your department or programme.');
      }
    }

    if (checkField('contact_number')) {
      if (!contact_number || !/^[6-9]\d{9}$/.test(contact_number)) {
        addError('contact_number', 'Enter a valid 10-digit Indian mobile number starting with 6–9 (optional +91).');
      }
    }

    if (checkField('alt_contact_number') && alt_contact_raw) {
      if (!/^[6-9]\d{9}$/.test(alt_contact_number)) {
        addError('alt_contact_number', 'Alternative number must be a valid 10-digit Indian mobile starting with 6–9.');
      }
    }

    if (checkField('email')) {
      if (!email || !EMAIL_REGEX.test(email) || email.length > 100) {
        addError('email', 'Enter a valid email address (for example, name@pondiuni.edu.in).');
      }
    }

    if (checkField('address')) {
      if (!address || address.length < 5 || address.length > 250) {
        addError('address', 'Enter your residential or hostel address (5–250 characters).');
      }
    }

    if (checkField('city')) {
      if (!city || city.length < 2 || city.length > 80) {
        addError('city', 'Enter your city or town (2–80 characters).');
      }
    }

    if (checkField('district')) {
      if (!district || district.length < 2 || district.length > 80) {
        addError('district', 'Enter your district (2–80 characters).');
      }
    }

    if (checkField('state_ut')) {
      if (!state_ut) {
        addError('state_ut', 'Select your State or Union Territory.');
      }
    }

    if (checkField('pin_code')) {
      if (!pin_code || !PIN_REGEX.test(pin_code)) {
        addError('pin_code', 'Enter a valid 6-digit PIN code (for example, 605014).');
      }
    }

    if (checkField('languages')) {
      if (languages.length === 0) {
        addError('languages', 'Select at least one language you can communicate in.');
      }
    }

    if (checkField('last_donated_date') && last_donated_date) {
      const parts = parseIsoDateParts(last_donated_date);
      const today = getTodayUtcParts();
      if (!parts) {
        addError('last_donated_date', 'Enter a valid last donation date (YYYY-MM-DD).');
      } else if (parts.utcMs > today.utcMs) {
        addError('last_donated_date', 'Last donation date cannot be in the future. Clear it if you have never donated.');
      } else {
        const elig = getDonationEligibility(last_donated_date, gender);
        if (!elig.eligible) {
          warnings.push({ field: 'last_donated_date', message: elig.message });
        }
      }
    }

    if (checkField('health_problem_details') || checkField('has_health_problem')) {
      if (has_health_problem) {
        if (!health_problem_details || health_problem_details.length < 3) {
          addError('health_problem_details', 'Describe your regular health condition (at least 3 characters).');
        }
        warnings.push({
          field: 'has_health_problem',
          message: 'Regular health conditions may defer donation eligibility; NSS admins will review before matching.'
        });
      }
    }

    if (checkField('medicine_details') || checkField('has_regular_medicine')) {
      if (has_regular_medicine) {
        if (!medicine_details || medicine_details.length < 3) {
          addError('medicine_details', 'Specify the regular medicines you take (at least 3 characters).');
        }
        warnings.push({
          field: 'has_regular_medicine',
          message: 'Regular medication may affect eligibility depending on the prescription.'
        });
      }
    }

    if (consumes_alcohol_substance) {
      warnings.push({
        field: 'consumes_alcohol_substance',
        message: 'Recent alcohol or substance use may temporarily defer blood donation eligibility.'
      });
    }

    if (isPublic && checkField('declaration_agreed') && !declaration_agreed) {
      addError('declaration_agreed', 'Check the consent declaration box to confirm accuracy and privacy agreement.');
    }

    const errorList = Object.entries(errorsByField).map(([field, message]) => ({ field, message }));

    return {
      valid: errorList.length === 0,
      errorsByField,
      errorList,
      errors: errorList.map((e) => e.message),
      warnings,
      normalized: {
        name,
        date_of_birth: date_of_birth || null,
        gender: gender || null,
        blood_group,
        weight_kg: weight_kg === '' ? null : weight_kg,
        register_number,
        department,
        contact_number,
        alt_contact_number: alt_contact_number || null,
        email,
        address: address || null,
        city: city || null,
        district: district || null,
        state_ut,
        pin_code: pin_code || null,
        languages,
        last_donated_date: last_donated_date || null,
        has_health_problem,
        health_problem_details: has_health_problem ? health_problem_details : null,
        has_regular_medicine,
        medicine_details: has_regular_medicine ? medicine_details : null,
        consumes_alcohol_substance,
        declaration_agreed
      }
    };
  }

  return {
    ALLOWED_BLOOD_GROUPS,
    ALLOWED_GENDERS,
    cleanText,
    normalizePhone,
    isValidPhone,
    normalizeEmail,
    calculateAge,
    getWaitingDaysForGender,
    getDonationEligibility,
    validateDonor
  };
}));
