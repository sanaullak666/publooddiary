/* ====================================================================
   PU Blood Diary - Core Utilities, Security Helpers & Reusable Form Logic
   ==================================================================== */

const PU_DEPARTMENTS = [
  "Department of Computer Science",
  "Department of Electronics Engineering",
  "Centre for Pollution Control and Environmental Engineering",
  "Department of Mathematics",
  "Department of Statistics",
  "Department of Earth Sciences",
  "Department of Physics",
  "Department of Chemistry",
  "Department of Biochemistry and Molecular Biology",
  "Department of Biotechnology",
  "Department of Ecology and Environmental Sciences",
  "Department of Food Science and Technology",
  "Department of Microbiology",
  "Department of Bioinformatics",
  "Department of Green Energy Technology",
  "Centre for Nano Sciences & Technology",
  "Sri Subramania Bharathi School of Tamil Language & Literature",
  "Department of Electronic Media and Mass Communication",
  "Department of Anthropology",
  "Department of Sociology",
  "Department of History",
  "Department of Politics and International Studies",
  "Department of Social Work",
  "Centre for Women’s Studies",
  "Centre for South Asian Studies",
  "Centre for Study of Social Exclusion & Inclusive Policy",
  "Centre for Maritime Studies",
  "SEAL (Social & Economic Administration and Law)",
  "Department of Management Studies",
  "Department of International Business",
  "Department of Banking Technology",
  "Department of Tourism Studies",
  "Department of Commerce",
  "Department of Economics",
  "Department of Library and Information Science",
  "Department of Physical Education and Sports",
  "School of Education",
  "Department of Applied Psychology",
  "School of Performing Arts",
  "Department of English",
  "Department of French",
  "Department of Hindi",
  "Department of Sanskrit",
  "Department of Philosophy",
  "School of Law"
];

const INDIAN_STATES_UTS = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar",
  "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi (NCT)", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka",
  "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"
];

const CONSTITUTIONAL_LANGUAGES = [
  "English", "Tamil", "Hindi", "Malayalam", "Telugu", "Kannada", "Bengali", "Marathi", "French",
  "Assamese", "Bodo", "Dogri", "Gujarati", "Kashmiri", "Konkani", "Maithili",
  "Manipuri", "Nepali", "Odia", "Punjabi", "Sanskrit", "Santali", "Sindhi",
  "Urdu", "Other"
];

window.PU_DEPARTMENTS = PU_DEPARTMENTS;
window.INDIAN_STATES_UTS = INDIAN_STATES_UTS;
window.CONSTITUTIONAL_LANGUAGES = CONSTITUTIONAL_LANGUAGES;

function escapeHtml(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
window.escapeHtml = escapeHtml;

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
window.prefersReducedMotion = prefersReducedMotion;

function safeScrollIntoView(el, block = 'center') {
  if (!el || typeof el.scrollIntoView !== 'function') return;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block });
}
window.safeScrollIntoView = safeScrollIntoView;

// CSRF token manager + fetch wrapper
let cachedCsrfToken = null;
async function getCsrfToken(forceRefresh = false) {
  if (cachedCsrfToken && !forceRefresh) return cachedCsrfToken;
  const res = await fetch('/api/csrf-token', { credentials: 'same-origin' });
  const data = await res.json();
  if (data && data.csrfToken) {
    cachedCsrfToken = data.csrfToken;
    return cachedCsrfToken;
  }
  throw new Error('Could not obtain security token.');
}

async function apiFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  if (isMutating) {
    const token = await getCsrfToken();
    headers.set('X-CSRF-Token', token);
  }

  let res = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'same-origin'
  });

  // If CSRF token rotated/expired, refresh once and retry
  if (isMutating && res.status === 403) {
    try {
      const cloned = await res.clone().json();
      if (cloned && cloned.code === 'CSRF_INVALID') {
        const freshToken = await getCsrfToken(true);
        headers.set('X-CSRF-Token', freshToken);
        res = await fetch(url, {
          ...options,
          method,
          headers,
          credentials: 'same-origin'
        });
      }
    } catch (e) { /* ignore non-JSON 403 */ }
  }

  return res;
}
window.apiFetch = apiFetch;
window.getCsrfToken = getCsrfToken;

// Mobile Menu Toggle + Preload CSRF
document.addEventListener('DOMContentLoaded', () => {
  const toggleBtn = document.querySelector('.mobile-nav-toggle');
  const navLinks = document.querySelector('.nav-links');
  if (toggleBtn && navLinks) {
    toggleBtn.addEventListener('click', () => {
      navLinks.classList.toggle('mobile-open');
    });
  }
  getCsrfToken().catch(() => {});
});

// Global Toast System (CSP & XSS safe)
function showToast(message, type = 'success') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const iconHtml = type === 'success'
    ? '<i class="fas fa-check-circle text-success" aria-hidden="true" style="font-size:1.2rem;"></i>'
    : '<i class="fas fa-exclamation-triangle text-danger" aria-hidden="true" style="font-size:1.2rem;"></i>';

  toast.innerHTML = `
    <div style="display:flex; align-items:center; gap:10px;">
      ${iconHtml}
      <div>
        <strong style="font-size:0.9rem;">${type === 'success' ? 'Success' : 'Notice'}</strong>
        <p style="margin-top:1px; font-size:0.88rem;">${escapeHtml(message)}</p>
      </div>
    </div>
    <button type="button" class="toast-close-btn" aria-label="Dismiss notification" style="background:none; border:none; color:inherit; cursor:pointer; font-size:1.1rem; opacity:0.6;">&times;</button>
  `;

  toast.querySelector('.toast-close-btn')?.addEventListener('click', () => toast.remove());
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.4s ease';
    setTimeout(() => toast.remove(), 400);
  }, 4800);
}
window.showToast = showToast;

// Global Modal / Sheet System
function showModal({ title, body, footerButtons = [] }) {
  let backdrop = document.getElementById('globalModalBackdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'globalModalBackdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'globalModalTitle');
    backdrop.innerHTML = `
      <div class="modal-content">
        <div class="modal-header">
          <h3 class="modal-title" id="globalModalTitle">Modal Title</h3>
          <button type="button" class="modal-close" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body" id="globalModalBody"></div>
        <div class="modal-footer" id="globalModalFooter"></div>
      </div>
    `;
    backdrop.querySelector('.modal-close')?.addEventListener('click', closeModal);
    document.body.appendChild(backdrop);
  }

  document.getElementById('globalModalTitle').textContent = title;
  document.getElementById('globalModalBody').innerHTML = body;

  const footerEl = document.getElementById('globalModalFooter');
  footerEl.innerHTML = '';

  footerButtons.forEach(btn => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${btn.class || 'btn-secondary'}`;
    b.innerHTML = btn.text;
    b.onclick = () => btn.onClick(closeModal);
    footerEl.appendChild(b);
  });

  if (footerButtons.length === 0) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-secondary';
    closeBtn.textContent = 'Close';
    closeBtn.onclick = closeModal;
    footerEl.appendChild(closeBtn);
  }

  backdrop.classList.add('active');
  setTimeout(() => backdrop.querySelector('.modal-close')?.focus(), 50);
}
window.showModal = showModal;

function closeModal() {
  const backdrop = document.getElementById('globalModalBackdrop');
  if (backdrop) backdrop.classList.remove('active');
}
window.closeModal = closeModal;

function formatDate(dateStr) {
  if (!dateStr || dateStr === 'Never') return 'Never';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch (e) {
    return dateStr;
  }
}
window.formatDate = formatDate;

function formatDateTime(dateStr) {
  if (!dateStr || dateStr === 'N/A') return 'N/A';
  try {
    let safeStr = String(dateStr).trim();
    if (!safeStr.endsWith('Z') && !safeStr.includes('+') && !safeStr.includes('T')) {
      safeStr = safeStr.replace(' ', 'T') + 'Z';
    }
    const d = new Date(safeStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  } catch (e) {
    return dateStr;
  }
}
window.formatDateTime = formatDateTime;

// Gender-aware blood donation eligibility (~90 days men, ~120 days women)
function getDonationEligibility(lastDonatedDateStr, gender = '') {
  if (window.DonorSchema && typeof window.DonorSchema.getDonationEligibility === 'function') {
    const info = window.DonorSchema.getDonationEligibility(lastDonatedDateStr, gender);
    const badgeHtml = info.eligible
      ? '<span class="badge bg-success text-white px-2 py-1 rounded-pill" style="font-size:0.75rem;"><i class="fas fa-check-circle me-1" aria-hidden="true"></i> Eligible to Donate</span>'
      : `<span class="badge bg-warning text-dark px-2 py-1 rounded-pill" style="font-size:0.75rem;"><i class="fas fa-clock me-1" aria-hidden="true"></i> ${escapeHtml(info.text)}</span>`;
    return { ...info, badgeHtml };
  }
  return {
    eligible: true,
    daysRemaining: 0,
    text: 'Eligible to Donate',
    message: 'Eligible to donate now.',
    badgeHtml: '<span class="badge bg-success text-white px-2 py-1 rounded-pill" style="font-size:0.75rem;"><i class="fas fa-check-circle me-1"></i> Eligible to Donate</span>'
  };
}
window.getDonationEligibility = getDonationEligibility;

/**
 * Reusable accessible form validator bound to window.DonorSchema.
 * Supports: validate on blur, live re-validation after first error,
 * aria-invalid, aria-describedby, field-level alert messages (icon + text),
 * error summary with anchor links, and focus+scroll to first invalid field.
 */
function createFormValidator(form, {
  fieldMap,
  summaryEl = null,
  getPayload,
  isPublic = true,
  onAfterValidate = null
}) {
  const touchedWithError = new Set();
  let submittedOnce = false;

  function getFieldEl(field) {
    const mapped = fieldMap[field];
    if (!mapped) return null;
    if (typeof mapped === 'string') return form.querySelector(mapped);
    return mapped.el || form.querySelector(mapped.selector);
  }

  function getErrorEl(field) {
    const el = getFieldEl(field);
    if (el && el.id) {
      const explicit = document.getElementById(`${el.id}-error`);
      if (explicit) return explicit;
    }
    const byField = form.querySelector(`[data-error-for="${field}"]`);
    if (byField) return byField;
    return null;
  }

  function renderFieldError(field, message) {
    const el = getFieldEl(field);
    const errEl = getErrorEl(field);

    if (el) {
      if (message) {
        el.setAttribute('aria-invalid', 'true');
        if (errEl && errEl.id) {
          const cur = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
          if (!cur.includes(errEl.id)) {
            el.setAttribute('aria-describedby', [...cur, errEl.id].join(' '));
          }
        }
      } else {
        el.removeAttribute('aria-invalid');
      }
    }

    if (errEl) {
      if (message) {
        errEl.style.display = 'flex';
        errEl.style.alignItems = 'center';
        errEl.style.gap = '6px';
        errEl.innerHTML = `<i class="fas fa-exclamation-circle" aria-hidden="true"></i><span>${escapeHtml(message)}</span>`;
      } else {
        errEl.style.display = 'none';
        errEl.innerHTML = '';
      }
    }
  }

  function renderSummary(errorList) {
    if (!summaryEl) return;
    if (!errorList || errorList.length === 0) {
      summaryEl.style.display = 'none';
      summaryEl.innerHTML = '';
      return;
    }
    summaryEl.style.display = 'flex';
    const itemsHtml = errorList.map(({ field, message }) => {
      const targetEl = getFieldEl(field);
      const targetId = targetEl?.id || '';
      return `<li><a href="#${escapeHtml(targetId)}" data-focus-field="${escapeHtml(field)}" style="text-decoration:underline; font-weight:600;">${escapeHtml(message)}</a></li>`;
    }).join('');
    summaryEl.innerHTML = `
      <i class="fas fa-exclamation-triangle text-danger" aria-hidden="true"></i>
      <div>
        <strong>Please fix ${errorList.length} ${errorList.length === 1 ? 'issue' : 'issues'} before continuing:</strong>
        <ul style="margin:6px 0 0 18px; display:grid; gap:4px; font-size:0.88rem;">${itemsHtml}</ul>
      </div>
    `;
    summaryEl.querySelectorAll('[data-focus-field]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const target = getFieldEl(link.dataset.focusField);
        if (target) {
          safeScrollIntoView(target);
          target.focus();
        }
      });
    });
  }

  function validateField(field) {
    const payload = getPayload();
    const res = window.DonorSchema.validateDonor(payload, { isPublic, partialFields: [field] });
    const msg = res.errorsByField[field] || '';
    if (msg) touchedWithError.add(field);
    renderFieldError(field, msg);
    if (typeof onAfterValidate === 'function') {
      const fullRes = window.DonorSchema.validateDonor(payload, { isPublic });
      onAfterValidate(fullRes);
    }
    return !msg;
  }

  function validateAll({ focusFirst = false } = {}) {
    submittedOnce = true;
    const payload = getPayload();
    const res = window.DonorSchema.validateDonor(payload, { isPublic });

    Object.keys(fieldMap).forEach(field => {
      const msg = res.errorsByField[field] || '';
      if (msg) touchedWithError.add(field);
      renderFieldError(field, msg);
    });

    renderSummary(res.errorList);
    if (typeof onAfterValidate === 'function') onAfterValidate(res);

    if (!res.valid && focusFirst && res.errorList.length > 0) {
      const firstField = res.errorList[0].field;
      const firstEl = getFieldEl(firstField);
      if (summaryEl) safeScrollIntoView(summaryEl, 'nearest');
      if (firstEl) {
        setTimeout(() => {
          safeScrollIntoView(firstEl, 'center');
          firstEl.focus();
        }, 60);
      }
    }
    return res;
  }

  function applyServerErrors(errorsByField = {}, fallbackMessage = '') {
    const list = Object.entries(errorsByField).map(([field, message]) => ({ field, message }));
    Object.entries(errorsByField).forEach(([field, message]) => {
      touchedWithError.add(field);
      renderFieldError(field, message);
    });
    if (list.length > 0) {
      renderSummary(list);
      const firstEl = getFieldEl(list[0].field);
      if (firstEl) {
        safeScrollIntoView(firstEl, 'center');
        firstEl.focus();
      }
    } else if (fallbackMessage && summaryEl) {
      summaryEl.style.display = 'flex';
      summaryEl.innerHTML = `<i class="fas fa-exclamation-triangle text-danger" aria-hidden="true"></i><div><strong>Unable to submit:</strong> ${escapeHtml(fallbackMessage)}</div>`;
      safeScrollIntoView(summaryEl, 'nearest');
    }
  }

  function resetValidation() {
    touchedWithError.clear();
    submittedOnce = false;
    Object.keys(fieldMap).forEach(field => renderFieldError(field, ''));
    renderSummary([]);
  }

  // Attach blur & live post-error listeners
  Object.keys(fieldMap).forEach(field => {
    const el = getFieldEl(field);
    if (!el) return;

    const targets = field === 'languages'
      ? Array.from(form.querySelectorAll('input[name="languages"], input[name="tabAddLanguages"]'))
      : [el];

    targets.forEach(target => {
      target.addEventListener('blur', () => {
        validateField(field);
      });
      const liveEvent = (target.tagName === 'SELECT' || target.type === 'checkbox' || target.type === 'radio' || target.type === 'date')
        ? 'change'
        : 'input';
      target.addEventListener(liveEvent, () => {
        if (touchedWithError.has(field) || submittedOnce) {
          validateField(field);
          if (submittedOnce) {
            const full = window.DonorSchema.validateDonor(getPayload(), { isPublic });
            renderSummary(full.errorList);
          }
        } else if (typeof onAfterValidate === 'function') {
          onAfterValidate(window.DonorSchema.validateDonor(getPayload(), { isPublic }));
        }
      });
    });
  });

  return {
    validateField,
    validateAll,
    applyServerErrors,
    resetValidation
  };
}
window.createFormValidator = createFormValidator;
