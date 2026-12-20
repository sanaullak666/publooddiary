/* ====================================================================
   PU Blood Diary - Donor Registration Dynamic Script (Shared Schema)
   ==================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const regForm = document.getElementById('donorRegistrationForm');
  if (!regForm) return;

  const depts = window.PU_DEPARTMENTS || [];
  const states = window.INDIAN_STATES_UTS || [];
  const langs = window.CONSTITUTIONAL_LANGUAGES || [];

  // Populate Departments
  const deptSelect = document.getElementById('department');
  if (deptSelect) {
    deptSelect.innerHTML = '<option value="">-- Select Department / Programme --</option>';
    depts.forEach(dept => {
      const cleanDept = dept.replace(/^\d+\.\s*/, '');
      const opt = document.createElement('option');
      opt.value = cleanDept;
      opt.textContent = dept;
      deptSelect.appendChild(opt);
    });
  }

  // Populate States / UTs
  const stateSelect = document.getElementById('state_ut');
  if (stateSelect) {
    stateSelect.innerHTML = '<option value="">-- Select State / Union Territory --</option>';
    states.forEach(state => {
      const opt = document.createElement('option');
      opt.value = state;
      opt.textContent = state;
      stateSelect.appendChild(opt);
    });
  }

  // Populate Languages
  const langContainer = document.getElementById('languagesContainer');
  if (langContainer) {
    langContainer.innerHTML = '';
    langs.forEach(lang => {
      const label = document.createElement('label');
      label.className = 'ui-check-wrap';
      label.innerHTML = `
        <input type="checkbox" name="languages" class="ui-check-input" value="${escapeHtml(lang)}">
        <span class="ui-check-box" aria-hidden="true"><svg viewBox="0 0 16 16"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg></span>
        <span>${escapeHtml(lang)}</span>
      `;
      langContainer.appendChild(label);
    });
  }

  // Upgrade controls & track unsaved changes
  if (window.UiControls) {
    window.UiControls.enhanceAll(regForm);
  }
  const dirtyTracker = window.UiControls?.trackDirtyForm(regForm, document.getElementById('regDirtyStatus'));

  // Set date bounds
  const todayStr = new Date().toISOString().split('T')[0];
  const lastDateInput = document.getElementById('last_donated_date');
  if (lastDateInput) lastDateInput.setAttribute('max', todayStr);

  const dobInput = document.getElementById('date_of_birth');
  if (dobInput) dobInput.setAttribute('max', todayStr);

  // Conditional medical detail boxes
  const healthBox = document.getElementById('healthProblemBox');
  document.getElementsByName('has_health_problem').forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.value === '1') {
        healthBox?.classList.add('active');
      } else {
        healthBox?.classList.remove('active');
        const inp = document.getElementById('health_problem_details');
        if (inp) inp.value = '';
      }
    });
  });

  const medicineBox = document.getElementById('medicineBox');
  document.getElementsByName('has_regular_medicine').forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.value === '1') {
        medicineBox?.classList.add('active');
      } else {
        medicineBox?.classList.remove('active');
        const inp = document.getElementById('medicine_details');
        if (inp) inp.value = '';
      }
    });
  });

  function collectPayload() {
    const selectedLanguages = Array.from(document.querySelectorAll('input[name="languages"]:checked')).map(cb => cb.value);
    const hasHealthProblem = document.querySelector('input[name="has_health_problem"]:checked')?.value === '1';
    const hasMedicine = document.querySelector('input[name="has_regular_medicine"]:checked')?.value === '1';
    const consumesSubstance = document.querySelector('input[name="consumes_alcohol_substance"]:checked')?.value === '1';

    return {
      website: document.getElementById('website_hp')?.value || '',
      name: document.getElementById('name')?.value || '',
      date_of_birth: document.getElementById('date_of_birth')?.value || '',
      gender: document.getElementById('gender')?.value || '',
      blood_group: document.getElementById('blood_group')?.value || '',
      weight_kg: document.getElementById('weight_kg')?.value || '',
      register_number: document.getElementById('register_number')?.value || '',
      department: document.getElementById('department')?.value || '',
      last_donated_date: document.getElementById('last_donated_date')?.value || '',
      contact_number: document.getElementById('contact_number')?.value || '',
      alt_contact_number: document.getElementById('alt_contact_number')?.value || '',
      email: document.getElementById('email')?.value || '',
      address: document.getElementById('address')?.value || '',
      city: document.getElementById('city')?.value || '',
      district: document.getElementById('district')?.value || '',
      state_ut: document.getElementById('state_ut')?.value || '',
      pin_code: document.getElementById('pin_code')?.value || '',
      languages: selectedLanguages,
      has_health_problem: hasHealthProblem,
      health_problem_details: hasHealthProblem ? (document.getElementById('health_problem_details')?.value || '') : '',
      has_regular_medicine: hasMedicine,
      medicine_details: hasMedicine ? (document.getElementById('medicine_details')?.value || '') : '',
      consumes_alcohol_substance: consumesSubstance,
      declaration_agreed: !!document.getElementById('declaration_agreed')?.checked
    };
  }

  function renderEligibilityAndWarnings(validationResult) {
    const eligNote = document.getElementById('lastDonationEligibilityNote');
    const screenNote = document.getElementById('screeningEligibilityNote');
    const lastDateVal = document.getElementById('last_donated_date')?.value;
    const genderVal = document.getElementById('gender')?.value;

    if (eligNote) {
      if (lastDateVal && !validationResult.errorsByField.last_donated_date) {
        const elig = getDonationEligibility(lastDateVal, genderVal);
        eligNote.style.display = 'flex';
        eligNote.style.alignItems = 'center';
        eligNote.style.gap = '6px';
        eligNote.className = elig.eligible ? 'form-hint text-success' : 'form-hint text-danger';
        eligNote.innerHTML = `<i class="fas ${elig.eligible ? 'fa-check-circle' : 'fa-clock'}" aria-hidden="true"></i><span>${escapeHtml(elig.message)}</span>`;
      } else {
        eligNote.style.display = 'none';
        eligNote.innerHTML = '';
      }
    }

    if (screenNote) {
      const screeningWarnings = (validationResult.warnings || []).filter(w => w.field !== 'last_donated_date');
      if (screeningWarnings.length > 0) {
        screenNote.style.display = 'flex';
        screenNote.innerHTML = `
          <i class="fas fa-info-circle" aria-hidden="true"></i>
          <div>
            <strong>Eligibility Notice:</strong>
            <ul style="margin:4px 0 0 18px; font-size:0.85rem;">
              ${screeningWarnings.map(w => `<li>${escapeHtml(w.message)}</li>`).join('')}
            </ul>
          </div>
        `;
      } else {
        screenNote.style.display = 'none';
        screenNote.innerHTML = '';
      }
    }
  }

  const validator = createFormValidator(regForm, {
    summaryEl: document.getElementById('formErrorSummary'),
    getPayload: collectPayload,
    isPublic: true,
    onAfterValidate: renderEligibilityAndWarnings,
    fieldMap: {
      name: '#name',
      date_of_birth: '#date_of_birth',
      gender: '#gender',
      blood_group: '#blood_group',
      weight_kg: '#weight_kg',
      register_number: '#register_number',
      department: '#department',
      last_donated_date: '#last_donated_date',
      contact_number: '#contact_number',
      alt_contact_number: '#alt_contact_number',
      email: '#email',
      address: '#address',
      city: '#city',
      district: '#district',
      state_ut: '#state_ut',
      pin_code: '#pin_code',
      languages: '#languagesContainer',
      health_problem_details: '#health_problem_details',
      medicine_details: '#medicine_details',
      declaration_agreed: '#declaration_agreed'
    }
  });

  // Live eligibility refresh when gender or last_donated_date changes
  document.getElementById('gender')?.addEventListener('change', () => {
    renderEligibilityAndWarnings(window.DonorSchema.validateDonor(collectPayload(), { isPublic: true }));
  });
  document.getElementById('last_donated_date')?.addEventListener('change', () => {
    renderEligibilityAndWarnings(window.DonorSchema.validateDonor(collectPayload(), { isPublic: true }));
  });
  document.querySelectorAll('input[name="has_health_problem"], input[name="has_regular_medicine"], input[name="consumes_alcohol_substance"]').forEach(el => {
    el.addEventListener('change', () => {
      renderEligibilityAndWarnings(window.DonorSchema.validateDonor(collectPayload(), { isPublic: true }));
    });
  });

  let isSubmitting = false;

  async function submitRegistration() {
    if (isSubmitting) return;

    const retryBanner = document.getElementById('networkRetryBanner');
    if (retryBanner) {
      retryBanner.style.display = 'none';
      retryBanner.innerHTML = '';
    }

    const validation = validator.validateAll({ focusFirst: true });
    if (!validation.valid) {
      showToast('Please fix the highlighted fields before submitting.', 'error');
      return;
    }

    const submitBtn = document.getElementById('registerSubmitBtn');
    const payload = {
      ...validation.normalized,
      website: document.getElementById('website_hp')?.value || ''
    };

    try {
      isSubmitting = true;
      if (window.UiControls) {
        window.UiControls.setButtonLoading(submitBtn, true, 'Registering Donor...');
      } else {
        submitBtn.disabled = true;
      }

      const response = await apiFetch('/api/donors/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (response.ok && result.success) {
        const regCode = result.registrationCode || `PUBD-${String(result.donorId || '').padStart(5, '0')}`;
        const elig = result.eligibility || getDonationEligibility(payload.last_donated_date, payload.gender);

        showToast('Registration successful!', 'success');
        dirtyTracker?.reset();
        showModal({
          title: 'Registration Confirmed',
          centered: true,
          body: `
            <div style="text-align:center; padding:0.75rem;">
              <div style="font-size:2.8rem; color:var(--cb-up); margin-bottom:0.5rem;"><i class="fas fa-check-circle" aria-hidden="true"></i></div>
              <h4 style="font-size:1.25rem; margin-bottom:0.4rem;">Thank You, ${escapeHtml(payload.name)}!</h4>
              <p class="cb-muted" style="font-size:0.92rem;">Your registration with PU Blood Diary has been recorded for coordinator review.</p>
              <div class="cb-well" style="padding:1rem; border-radius:14px; margin-top:1rem; text-align:left; display:grid; gap:6px; font-size:0.92rem;">
                <p><strong>Registration ID:</strong> <code>${escapeHtml(regCode)}</code></p>
                <p><strong>Register Number:</strong> <code>${escapeHtml(payload.register_number)}</code></p>
                <p><strong>Blood Group:</strong> <span class="blood-badge">${escapeHtml(payload.blood_group)}</span></p>
                <p><strong>Phone:</strong> ${escapeHtml(payload.contact_number)}</p>
                <p><strong>Department:</strong> ${escapeHtml(payload.department)}</p>
                <p><strong>Donation Status:</strong> ${escapeHtml(elig.message)}</p>
              </div>
            </div>
          `,
          footerButtons: [
            {
              text: 'Register Another',
              class: 'btn-secondary',
              onClick: (close) => { close(); }
            },
            {
              text: 'Go to Home',
              class: 'btn-soft-red',
              onClick: () => { window.location.href = '/'; }
            }
          ]
        });

        regForm.reset();
        validator.resetValidation();
        document.querySelectorAll('.conditional-box').forEach(b => b.classList.remove('active'));
        renderEligibilityAndWarnings({ errorsByField: {}, warnings: [] });
      } else {
        // Preserve entered form data on server error and display field errors
        validator.applyServerErrors(result.errors || {}, result.message || 'Registration failed.');
        showToast(result.message || 'Please check the highlighted errors.', 'error');
      }
    } catch (err) {
      console.error('Registration Error:', err);
      showToast('Network error while registering. Your form data has been preserved.', 'error');
      if (retryBanner) {
        retryBanner.style.display = 'flex';
        retryBanner.innerHTML = `
          <div><i class="fas fa-wifi text-danger me-2" aria-hidden="true"></i><strong>Network error:</strong> Could not reach the server. Your entered details are still intact.</div>
          <button type="button" id="retryRegisterBtn" class="btn btn-sm btn-soft-red"><i class="fas fa-redo" aria-hidden="true"></i> Retry</button>
        `;
        document.getElementById('retryRegisterBtn')?.addEventListener('click', submitRegistration);
        safeScrollIntoView(retryBanner, 'nearest');
      }
    } finally {
      isSubmitting = false;
      if (window.UiControls) {
        window.UiControls.setButtonLoading(submitBtn, false);
      } else {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
    }
  }

  regForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitRegistration();
  });
});
