/* ====================================================================
   PU Blood Diary - Update Last Blood Donation Date Script
   ==================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const lookupForm = document.getElementById('donorLookupForm');
  const updateForm = document.getElementById('donationUpdateForm');
  const donorInfoCard = document.getElementById('donorInfoCard');
  if (!lookupForm || !updateForm) return;

  const newDateInput = document.getElementById('new_donation_date');
  if (newDateInput) {
    newDateInput.setAttribute('max', new Date().toISOString().split('T')[0]);
  }
  if (window.UiControls) {
    window.UiControls.enhanceAll(document);
  }

  let currentDonor = null;
  let isUpdating = false;

  function showInlineError(el, errEl, msg) {
    if (!el || !errEl) return;
    errEl.classList.add('ui-error');
    if (msg) {
      el.setAttribute('aria-invalid', 'true');
      errEl.classList.remove('is-collapsed');
      errEl.style.display = 'flex';
      errEl.innerHTML = `<i class="fas fa-exclamation-circle" aria-hidden="true"></i><span>${escapeHtml(msg)}</span>`;
    } else {
      el.removeAttribute('aria-invalid');
      errEl.classList.add('is-collapsed');
      errEl.style.display = 'none';
      errEl.innerHTML = '';
    }
  }

  const identifierInput = document.getElementById('identifier');
  const identifierErr = document.getElementById('identifier-error');
  const dateErr = document.getElementById('new_donation_date-error');

  identifierInput?.addEventListener('blur', () => {
    const val = identifierInput.value.trim();
    showInlineError(identifierInput, identifierErr, val ? '' : 'Enter your Register Number, Email, or Mobile Number.');
  });

  newDateInput?.addEventListener('change', () => {
    const val = newDateInput.value;
    if (!val) {
      showInlineError(newDateInput, dateErr, 'Select your last blood donation date.');
      return;
    }
    const res = window.DonorSchema.validateDonor({ last_donated_date: val }, { partialFields: ['last_donated_date'] });
    showInlineError(newDateInput, dateErr, res.errorsByField.last_donated_date || '');
  });

  // Step 1: Lookup Donor
  lookupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const identifier = identifierInput.value.trim();
    if (!identifier) {
      showInlineError(identifierInput, identifierErr, 'Enter your Register Number, Email, or Mobile Number.');
      identifierInput.focus();
      return;
    }
    showInlineError(identifierInput, identifierErr, '');

    const searchBtn = lookupForm.querySelector('button[type="submit"]');

    try {
      if (window.UiControls) {
        window.UiControls.setButtonLoading(searchBtn, true, 'Searching...');
      } else {
        searchBtn.disabled = true;
      }

      const res = await fetch(`/api/donors/lookup?identifier=${encodeURIComponent(identifier)}`);
      const data = await res.json();

      if (res.ok && data.success) {
        currentDonor = data.donor;
        const elig = currentDonor.eligibility || getDonationEligibility(currentDonor.last_donated_date, currentDonor.gender);

        document.getElementById('dispName').textContent = currentDonor.name;
        document.getElementById('dispBloodGroup').textContent = currentDonor.blood_group;
        document.getElementById('dispDepartment').textContent = currentDonor.department;
        document.getElementById('dispRegNo').textContent = currentDonor.register_number;
        document.getElementById('dispLastDonated').textContent = formatDate(currentDonor.last_donated_date);
        document.getElementById('dispEligibility').textContent = elig.message || elig.text;

        newDateInput.value = currentDonor.last_donated_date || '';
        newDateInput.dispatchEvent(new Event('change', { bubbles: true }));
        showInlineError(newDateInput, dateErr, '');
        donorInfoCard.style.display = 'block';
        donorInfoCard.classList.add('active');
        safeScrollIntoView(donorInfoCard, 'nearest');
        showToast('Donor record found. You can now update your donation date.', 'success');
      } else {
        donorInfoCard.style.display = 'none';
        currentDonor = null;
        showInlineError(identifierInput, identifierErr, data.message || 'No donor record found.');
        showToast(data.message || 'No donor record found.', 'error');
      }
    } catch (err) {
      console.error('Lookup Error:', err);
      showToast('Network error while searching donor record.', 'error');
    } finally {
      if (window.UiControls) {
        window.UiControls.setButtonLoading(searchBtn, false);
      } else {
        searchBtn.disabled = false;
        searchBtn.innerHTML = originalHtml;
      }
    }
  });

  // Step 2: Submit New Donation Date
  updateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isUpdating) return;

    if (!currentDonor) {
      showToast('Please search and verify your donor profile first.', 'error');
      identifierInput?.focus();
      return;
    }

    const newDate = newDateInput.value;
    if (!newDate) {
      showInlineError(newDateInput, dateErr, 'Select your last blood donation date.');
      newDateInput.focus();
      return;
    }

    const check = window.DonorSchema.validateDonor({ last_donated_date: newDate }, { partialFields: ['last_donated_date'] });
    if (!check.valid) {
      showInlineError(newDateInput, dateErr, check.errorsByField.last_donated_date);
      newDateInput.focus();
      return;
    }
    showInlineError(newDateInput, dateErr, '');

    const updateBtn = updateForm.querySelector('button[type="submit"]');

    try {
      isUpdating = true;
      if (window.UiControls) {
        window.UiControls.setButtonLoading(updateBtn, true, 'Updating...');
      } else {
        updateBtn.disabled = true;
      }

      const res = await apiFetch('/api/donors/update-donation-date', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: currentDonor.register_number,
          new_donation_date: newDate
        })
      });

      const data = await res.json();

      if (res.ok && data.success) {
        const elig = data.eligibility || getDonationEligibility(newDate, currentDonor.gender);
        showToast('Last donation date updated successfully!', 'success');
        document.getElementById('dispLastDonated').textContent = formatDate(newDate);
        document.getElementById('dispEligibility').textContent = elig.message || elig.text;
        currentDonor.last_donated_date = newDate;

        showModal({
          title: 'Update Successful',
          centered: true,
          body: `
            <div style="text-align:center; padding:1rem;">
              <div style="font-size:2.8rem; color:var(--cb-up);"><i class="fas fa-check-circle" aria-hidden="true"></i></div>
              <h4 style="margin-top:0.5rem;">Donation Record Updated</h4>
              <p class="cb-muted" style="margin-top:0.5rem;">
                Last donation date for <strong>${escapeHtml(currentDonor.name)}</strong> (${escapeHtml(currentDonor.blood_group)}) has been updated to <strong>${escapeHtml(formatDate(newDate))}</strong>.
              </p>
              <p style="margin-top:0.75rem; font-size:0.9rem;">${escapeHtml(elig.message || elig.text)}</p>
            </div>
          `,
          footerButtons: [
            {
              text: 'Return to Home',
              class: 'btn-soft-red',
              onClick: () => { window.location.href = '/'; }
            }
          ]
        });
      } else {
        showInlineError(newDateInput, dateErr, data.message || 'Failed to update donation date.');
        showToast(data.message || 'Failed to update donation date.', 'error');
      }
    } catch (err) {
      console.error('Update Date Error:', err);
      showToast('Network error while updating donation date. Please try again.', 'error');
    } finally {
      isUpdating = false;
      if (window.UiControls) {
        window.UiControls.setButtonLoading(updateBtn, false);
      } else {
        updateBtn.disabled = false;
        updateBtn.innerHTML = originalHtml;
      }
    }
  });
});
