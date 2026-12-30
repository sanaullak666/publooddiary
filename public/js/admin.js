/* ====================================================================
   PU Blood Diary - Admin Dashboard Logic (RBAC, CSRF, Shared Validation)
   ==================================================================== */

let currentAdminRole = 'viewer';
let currentAdminId = null;
let currentPage = 1;
let currentTotalPages = 1;
const selectedDonorIds = new Set();
let tabAddValidator = null;

function getDepts() { return window.PU_DEPARTMENTS || []; }
function getStates() { return window.INDIAN_STATES_UTS || []; }
function getLangs() { return window.CONSTITUTIONAL_LANGUAGES || []; }

function canWrite() {
  return currentAdminRole === 'super_admin' || currentAdminRole === 'coordinator';
}

function canDeleteOrManageTeam() {
  return currentAdminRole === 'super_admin';
}

document.addEventListener('DOMContentLoaded', async () => {
  await checkAdminSession();
  populateAdminFilterDropdowns();
  populateTabAddDonorDropdowns();
  initTabAddValidator();
  loadDonors(1);

  const filterForm = document.getElementById('adminFilterForm');
  if (filterForm) {
    filterForm.addEventListener('submit', (e) => {
      e.preventDefault();
      renderActiveFilterChips();
      loadDonors(1);
    });
    filterForm.addEventListener('reset', () => {
      setTimeout(() => {
        renderActiveFilterChips();
        loadDonors(1);
      }, 50);
    });
  }

  // Upgrade all dashboard form controls, chips, searchable selects & date range presets
  if (window.UiControls) {
    window.UiControls.enhanceAll(document);
    window.UiControls.initDateRangePresets(
      document.getElementById('adminFilterDateStart'),
      document.getElementById('adminFilterDateEnd'),
      document.getElementById('adminDateRangePresets')
    );
    window.UiControls.initDateRangePresets(
      document.getElementById('logDateStart'),
      document.getElementById('logDateEnd'),
      document.getElementById('logDateRangePresets')
    );
    window.UiControls.trackDirtyForm(
      document.getElementById('adminTabAddDonorForm'),
      document.getElementById('tabAddDirtyStatus')
    );
  }
  renderActiveFilterChips();

  document.getElementById('adminTabAddDonorForm')?.addEventListener('submit', handleTabAddDonorSubmit);
  document.getElementById('createAdminUserForm')?.addEventListener('submit', handleCreateAdminUser);

  // Tab Navigation & Dock Bindings (CSP-safe)
  document.getElementById('tabBtnDirectory')?.addEventListener('click', () => switchAdminTab('directory'));
  document.getElementById('tabBtnAddDonor')?.addEventListener('click', () => switchAdminTab('addDonor'));
  document.getElementById('tabBtnLogs')?.addEventListener('click', () => switchAdminTab('logs'));
  document.getElementById('tabBtnTeam')?.addEventListener('click', () => switchAdminTab('team'));
  document.getElementById('tabBtnAppearance')?.addEventListener('click', () => switchAdminTab('appearance'));
  document.getElementById('btnNavRegisterDonor')?.addEventListener('click', () => switchAdminTab('addDonor'));
  document.getElementById('btnBackToDirTop')?.addEventListener('click', () => switchAdminTab('directory'));
  document.getElementById('btnBackToDirBottom')?.addEventListener('click', () => switchAdminTab('directory'));

  document.querySelectorAll('[data-dock-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.dockTab));
  });

  document.querySelectorAll('[data-kpi-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.kpiAction;
      if (action === 'focus-search') {
        const el = document.getElementById('adminSearchInput');
        safeScrollIntoView(document.getElementById('adminFilterForm'), 'center');
        if (el) setTimeout(() => el.focus({ preventScroll: true }), 180);
      } else if (action === 'focus-blood-group') {
        const el = document.getElementById('adminFilterBloodGroup');
        safeScrollIntoView(document.getElementById('adminFilterForm'), 'center');
        if (el) setTimeout(() => el.focus({ preventScroll: true }), 180);
      } else if (action === 'tab-logs') {
        switchAdminTab('logs');
      } else if (action === 'tab-add-donor') {
        switchAdminTab('addDonor');
      }
    });
  });

  document.getElementById('tabAddHasHealth')?.addEventListener('change', (e) => {
    const box = document.getElementById('tabHealthDetailsBox');
    if (box) box.style.display = e.target.value === '1' ? 'block' : 'none';
  });
  document.getElementById('tabAddHasMedicine')?.addEventListener('change', (e) => {
    const box = document.getElementById('tabMedicineDetailsBox');
    if (box) box.style.display = e.target.value === '1' ? 'block' : 'none';
  });

  document.getElementById('logSearchInput')?.addEventListener('input', () => loadAuditLogs(1));
  document.getElementById('logDateStart')?.addEventListener('change', () => loadAuditLogs(1));
  document.getElementById('logDateEnd')?.addEventListener('change', () => loadAuditLogs(1));
  document.getElementById('btnSearchLogs')?.addEventListener('click', () => loadAuditLogs(1));

  document.querySelectorAll('.btn-back-directory').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      switchAdminTab('directory');
    });
  });

  // Exports
  document.getElementById('btnExportCsv')?.addEventListener('click', () => triggerExport('csv'));
  document.getElementById('btnExportExcel')?.addEventListener('click', () => triggerExport('excel'));
  document.getElementById('btnPrintReport')?.addEventListener('click', () => triggerExport('print'));

  // Bulk Selection Controls
  document.getElementById('selectAllDonors')?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    document.querySelectorAll('.row-select-cb').forEach(cb => {
      cb.checked = checked;
      const id = Number(cb.dataset.id);
      if (checked) selectedDonorIds.add(id);
      else selectedDonorIds.delete(id);
    });
    updateBulkBar();
  });

  document.getElementById('btnClearBulkSelection')?.addEventListener('click', () => {
    selectedDonorIds.clear();
    document.querySelectorAll('.row-select-cb, #selectAllDonors').forEach(cb => {
      cb.checked = false;
      cb.indeterminate = false;
    });
    updateBulkBar();
  });

  document.getElementById('btnApplyBulkAction')?.addEventListener('click', handleBulkActionClick);

  // Table Event Delegation (Row actions, inline switch, row menu + Checkboxes)
  let openRowDropdown = null;
  let openRowTrigger = null;
  function closeRowDropdown(restoreFocus = false) {
    if (openRowDropdown) {
      openRowDropdown.remove();
      openRowDropdown = null;
    }
    if (restoreFocus && openRowTrigger) {
      openRowTrigger.focus();
    }
    openRowTrigger = null;
  }
  document.addEventListener('click', (e) => {
    if (openRowDropdown && !e.target.closest('.ui-row-dropdown') && !e.target.closest('.ui-row-menu-btn')) {
      closeRowDropdown(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openRowDropdown) {
      e.preventDefault();
      e.stopPropagation();
      closeRowDropdown(true);
    }
  });
  window.addEventListener('resize', () => closeRowDropdown(false));

  const tbody = document.getElementById('donorsTableBody');
  if (tbody) {
    tbody.addEventListener('change', async (e) => {
      const cb = e.target.closest('.row-select-cb');
      if (cb) {
        const id = Number(cb.dataset.id);
        if (cb.checked) selectedDonorIds.add(id);
        else selectedDonorIds.delete(id);
        updateBulkBar();
        return;
      }
      const sw = e.target.closest('.row-active-switch');
      if (sw) {
        const id = sw.dataset.id;
        const nextActive = sw.checked ? 1 : 0;
        sw.disabled = true;
        try {
          const r = await apiFetch(`/api/admin/donors/${id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: nextActive })
          });
          const resp = await r.json();
          if (r.ok && resp.success) {
            showToast(`Donor ${nextActive ? 'activated' : 'deactivated'}.`, 'success');
            loadDonors(currentPage);
            window.refreshAdminOverview?.();
          } else {
            sw.checked = !sw.checked;
            showToast(resp.message || 'Status update failed.', 'error');
          }
        } catch (err) {
          sw.checked = !sw.checked;
          showToast('Network error updating donor status.', 'error');
        } finally {
          sw.disabled = false;
        }
      }
    });

    tbody.addEventListener('click', async (e) => {
      const menuBtn = e.target.closest('.ui-row-menu-btn');
      if (menuBtn) {
        e.stopPropagation();
        const id = menuBtn.dataset.id;
        const name = menuBtn.dataset.name;
        const status = menuBtn.dataset.status;
        closeRowDropdown(false);
        openRowTrigger = menuBtn;
        const menu = document.createElement('div');
        menu.className = 'ui-row-dropdown';
        menu.setAttribute('role', 'menu');
        menu.innerHTML = `
          ${status !== 'approved' ? `<button type="button" role="menuitem" data-rm-action="approve"><i class="fas fa-check text-success" aria-hidden="true"></i> Approve Donor</button>` : ''}
          ${status !== 'rejected' ? `<button type="button" role="menuitem" data-rm-action="reject"><i class="fas fa-ban text-warning" aria-hidden="true"></i> Reject Donor</button>` : ''}
          <button type="button" role="menuitem" data-rm-action="edit"><i class="fas fa-edit" aria-hidden="true"></i> Edit Record</button>
          ${canDeleteOrManageTeam() ? `<button type="button" role="menuitem" class="is-danger" data-rm-action="delete"><i class="fas fa-trash" aria-hidden="true"></i> Archive Donor</button>` : ''}
        `;
        document.body.appendChild(menu);
        const rect = menuBtn.getBoundingClientRect();
        const mw = menu.offsetWidth || 180;
        const mh = menu.offsetHeight || 140;
        const top = rect.bottom + 6 + mh > window.innerHeight ? Math.max(8, rect.top - mh - 6) : rect.bottom + 6;
        const left = Math.max(8, Math.min(rect.right - mw, window.innerWidth - mw - 8));
        menu.style.top = `${top}px`;
        menu.style.left = `${left}px`;
        openRowDropdown = menu;

        menu.addEventListener('click', async (me) => {
          const item = me.target.closest('[data-rm-action]');
          if (!item) return;
          const act = item.dataset.rmAction;
          closeRowDropdown();
          if (act === 'edit') editDonorRecord(id);
          else if (act === 'delete') confirmDeleteDonor(id, name);
          else if (act === 'approve' || act === 'reject') {
            const nextStatus = act === 'approve' ? 'approved' : 'rejected';
            const r = await apiFetch(`/api/admin/donors/${id}/status`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ approval_status: nextStatus })
            });
            const resp = await r.json();
            if (r.ok && resp.success) {
              showToast(`Donor marked as ${nextStatus}.`, 'success');
              loadDonors(currentPage);
              window.refreshAdminOverview?.();
            } else {
              showToast(resp.message || 'Status update failed.', 'error');
            }
          }
        });
        return;
      }

      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const name = btn.dataset.name;
      if (action === 'view') viewDonorDetails(id);
      if (action === 'edit') editDonorRecord(id);
      if (action === 'delete') confirmDeleteDonor(id, name);
      if (action === 'retry-donors') loadDonors(currentPage);
    });
  }

  // Team role updates & Edit/Delete actions (Super Admin only)
  document.getElementById('teamUsersTableBody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-team-action]');
    if (!btn || !canDeleteOrManageTeam()) return;
    const action = btn.dataset.teamAction;
    const id = Number(btn.dataset.id);
    if (action === 'edit') {
      openEditTeamUserModal({
        id,
        username: btn.dataset.username || '',
        name: btn.dataset.name || '',
        email: btn.dataset.email || '',
        mobile_number: btn.dataset.mobile || '',
        role: btn.dataset.role || 'coordinator'
      });
    } else if (action === 'delete') {
      confirmDeleteTeamUser(id, btn.dataset.username || '');
    }
  });

  document.getElementById('teamUsersTableBody')?.addEventListener('change', async (e) => {
    const sel = e.target.closest('select[data-user-role-id]');
    if (!sel) return;
    const id = sel.dataset.userRoleId;
    try {
      const res = await apiFetch(`/api/admin/users/${id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: sel.value })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message, 'success');
      } else {
        showToast(data.message || 'Could not update role.', 'error');
        loadTeamUsers();
      }
    } catch (err) {
      showToast('Network error updating user role.', 'error');
    }
  });

  // Pagination Delegation
  document.getElementById('adminPagination')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    const targetPage = parseInt(btn.dataset.page, 10);
    if (!isNaN(targetPage) && targetPage > 0) {
      loadDonors(targetPage);
      safeScrollIntoView(document.querySelector('.table-responsive'), 'start');
    }
  });

  document.getElementById('logsPagination')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    const targetPage = parseInt(btn.dataset.page, 10);
    if (!isNaN(targetPage) && targetPage > 0) {
      loadAuditLogs(targetPage);
    }
  });

  document.getElementById('adminLogoutBtn')?.addEventListener('click', handleLogout);
  initInactivityTracker();
});

async function checkAdminSession() {
  try {
    const res = await fetch('/api/admin/session', { credentials: 'same-origin' });
    if (res.status === 401 || res.status === 404) {
      window.location.href = '/404';
      return;
    }
    const data = await res.json();
    if (!data.authenticated) {
      window.location.href = '/404';
      return;
    }

    currentAdminRole = data.admin?.role || 'viewer';
    currentAdminId = data.admin?.id ?? null;
    const displayName = (data.admin && data.admin.name && data.admin.name !== 'NSS Administrator') ? data.admin.name : 'Admin';
    const nameEl = document.getElementById('adminNameDisplay');
    if (nameEl) nameEl.textContent = displayName;

    const roleEl = document.getElementById('adminRoleDisplay');
    if (roleEl) roleEl.textContent = currentAdminRole.replace('_', ' ');

    const avatarEl = document.getElementById('cbAdminInitials');
    if (avatarEl) {
      avatarEl.textContent = displayName.split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || 'AD';
    }

    applyRolePermissionsToUi();
  } catch (err) {
    console.error('Session check failed:', err);
    window.location.href = '/404';
  }
}

function applyRolePermissionsToUi() {
  const writable = canWrite();
  const isSuper = canDeleteOrManageTeam();

  const btnNavAdd = document.getElementById('btnNavRegisterDonor');
  const tabAdd = document.getElementById('tabBtnAddDonor');
  const dockAdd = document.querySelector('[data-dock-tab="addDonor"]');
  const exportBar = document.getElementById('adminExportBar');
  if (btnNavAdd) btnNavAdd.style.display = writable ? '' : 'none';
  if (tabAdd) tabAdd.style.display = writable ? '' : 'none';
  if (dockAdd) dockAdd.style.display = writable ? '' : 'none';
  if (exportBar) exportBar.style.display = writable ? '' : 'none';

  const tabTeam = document.getElementById('tabBtnTeam');
  const dockTeam = document.getElementById('dockBtnTeam');
  if (tabTeam) tabTeam.style.display = isSuper ? '' : 'none';
  if (dockTeam) dockTeam.style.display = isSuper ? '' : 'none';

  const softDelOpt = document.getElementById('bulkOptSoftDelete');
  if (softDelOpt) softDelOpt.style.display = isSuper ? '' : 'none';
}

function switchAdminTab(tabName) {
  if (typeof closeModal === 'function') closeModal();
  if (tabName === 'addDonor' && !canWrite()) {
    showToast('Viewer role cannot register new donors.', 'error');
    return;
  }
  if (tabName === 'team' && !canDeleteOrManageTeam()) {
    showToast('Only Super Admin can manage team roles.', 'error');
    return;
  }

  const sections = {
    directory: 'tabSectionDirectory',
    addDonor: 'tabSectionAddDonor',
    logs: 'tabSectionLogs',
    team: 'tabSectionTeam',
    appearance: 'tabSectionAppearance'
  };
  const buttons = {
    directory: 'tabBtnDirectory',
    addDonor: 'tabBtnAddDonor',
    logs: 'tabBtnLogs',
    team: 'tabBtnTeam',
    appearance: 'tabBtnAppearance'
  };

  Object.entries(sections).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.style.display = key === tabName ? 'block' : 'none';
  });
  Object.entries(buttons).forEach(([key, id]) => {
    document.getElementById(id)?.classList.toggle('active', key === tabName);
  });
  document.querySelectorAll('[data-dock-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.dockTab === tabName);
  });

  const titleEl = document.getElementById('cbPageTitle');
  if (titleEl) {
    const titles = {
      directory: 'Dashboard',
      addDonor: 'Register Donor',
      logs: 'Audit Logs',
      team: 'Team & Roles',
      appearance: 'Appearance'
    };
    titleEl.textContent = titles[tabName] || 'Dashboard';
  }

  if (tabName === 'directory') {
    loadDonors(currentPage || 1);
    if (typeof window.refreshAdminOverview === 'function') window.refreshAdminOverview();
  } else if (tabName === 'logs') {
    loadAuditLogs(1);
  } else if (tabName === 'team') {
    loadTeamUsers();
  }
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function getActiveFilterParams() {
  return {
    search: document.getElementById('adminSearchInput')?.value.trim() || '',
    blood_group: document.getElementById('adminFilterBloodGroup')?.value || '',
    department: document.getElementById('adminFilterDept')?.value || '',
    city: document.getElementById('adminFilterCity')?.value.trim() || '',
    state_ut: document.getElementById('adminFilterState')?.value || '',
    eligibility: document.getElementById('adminFilterEligibility')?.value || '',
    approval_status: document.getElementById('adminFilterApproval')?.value || '',
    is_active: document.getElementById('adminFilterActive')?.value || '',
    language: document.getElementById('adminFilterLanguage')?.value.trim() || '',
    has_health_problem: document.getElementById('adminFilterHealth')?.value || '',
    has_regular_medicine: document.getElementById('adminFilterMedicine')?.value || '',
    consumes_alcohol_substance: document.getElementById('adminFilterSubstance')?.value || '',
    last_donated_start: document.getElementById('adminFilterDateStart')?.value || '',
    last_donated_end: document.getElementById('adminFilterDateEnd')?.value || '',
    sort_by: document.getElementById('adminSortBy')?.value || 'created_at',
    sort_order: document.getElementById('adminSortOrder')?.value || 'DESC'
  };
}

async function loadDonors(page = 1) {
  const tbody = document.getElementById('donorsTableBody');
  if (!tbody) return;

  const pageNum = parseInt(page, 10) || 1;
  const params = new URLSearchParams({
    ...getActiveFilterParams(),
    page: String(pageNum),
    limit: '10'
  });

  tbody.innerHTML = `
    <tr>
      <td colspan="8" style="text-align:center; padding:2.5rem 1rem;">
        <div style="display:flex; flex-direction:column; align-items:center; gap:10px;">
          <svg class="custom-spinner" viewBox="25 25 50 50"><circle r="20" cy="50" cx="50"></circle></svg>
          <span class="cb-muted">Loading donor records...</span>
        </div>
      </td>
    </tr>
  `;

  try {
    const res = await fetch(`/api/admin/donors?${params.toString()}`, { credentials: 'same-origin' });
    if (res.status === 401 || res.status === 404) {
      window.location.href = '/404';
      return;
    }
    const data = await res.json();
    if (res.ok && data.success) {
      renderDonorsTable(data.donors || []);
      renderPagination(data.page || 1, data.totalPages || 1, data.totalCount || 0);
    } else {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:2rem; color:var(--cb-down);">
            <i class="fas fa-exclamation-triangle me-2" aria-hidden="true"></i>${escapeHtml(data.message || 'Failed to load donors.')}
            <button type="button" data-action="retry-donors" class="btn btn-sm btn-outline-red ms-2">Retry</button>
          </td>
        </tr>
      `;
    }
  } catch (err) {
    console.error('Error loading donors:', err);
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:2rem; color:var(--cb-down);">
          <i class="fas fa-wifi me-2" aria-hidden="true"></i>Network error loading donor records.
          <button type="button" data-action="retry-donors" class="btn btn-sm btn-outline-red ms-2">Retry</button>
        </td>
      </tr>
    `;
  }
}

function renderStatusBadges(d) {
  const elig = getDonationEligibility(d.last_donated_date, d.gender);
  const approval = d.approval_status || 'approved';
  const active = Number(d.is_active) !== 0;

  const approvalBadge = approval === 'approved'
    ? '<span class="badge bg-success" style="font-size:11px;">Approved</span>'
    : approval === 'rejected'
      ? '<span class="badge bg-warning" style="font-size:11px; background:var(--cb-down-soft)!important; color:var(--cb-down)!important;">Rejected</span>'
      : '<span class="badge bg-warning" style="font-size:11px;">Pending</span>';

  const activeBadge = active
    ? ''
    : '<span class="badge bg-navy-lighter" style="font-size:11px;">Inactive</span>';

  return `<div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
    ${elig.badgeHtml}
    <div style="display:flex; gap:4px; flex-wrap:wrap;">${approvalBadge}${activeBadge}</div>
  </div>`;
}

function renderActiveFilterChips() {
  const container = document.getElementById('activeFilterChips');
  const form = document.getElementById('adminFilterForm');
  if (!container || !form) return;

  const chipSpecs = [
    { id: 'adminSearchInput', label: 'Search' },
    { id: 'adminFilterBloodGroup', label: 'Blood' },
    { id: 'adminFilterDept', label: 'Dept' },
    { id: 'adminFilterCity', label: 'City' },
    { id: 'adminFilterState', label: 'State' },
    { id: 'adminFilterEligibility', label: 'Eligibility' },
    { id: 'adminFilterApproval', label: 'Approval' },
    { id: 'adminFilterActive', label: 'Status', fmt: (v) => (v === '1' ? 'Active' : 'Inactive') },
    { id: 'adminFilterLanguage', label: 'Language' },
    { id: 'adminFilterHealth', label: 'Health Problem', fmt: (v) => (v === '1' ? 'Yes' : 'No') },
    { id: 'adminFilterMedicine', label: 'Medicine', fmt: (v) => (v === '1' ? 'Yes' : 'No') },
    { id: 'adminFilterSubstance', label: 'Substance', fmt: (v) => (v === '1' ? 'Yes' : 'No') },
    { id: 'adminFilterDateStart', label: 'From' },
    { id: 'adminFilterDateEnd', label: 'To' }
  ];

  const active = [];
  chipSpecs.forEach(spec => {
    const el = document.getElementById(spec.id);
    if (!el) return;
    const val = (el.value || '').trim();
    if (val !== '') {
      const displayVal = spec.fmt ? spec.fmt(val) : val;
      active.push({ id: spec.id, label: spec.label, value: displayVal });
    }
  });

  if (active.length === 0) {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }

  container.style.display = 'flex';
  container.innerHTML = `
    <span class="cb-faint" style="font-size:12px; font-weight:600;">Active filters:</span>
    ${active.map(c => `
      <span class="ui-chip">
        <span><strong>${escapeHtml(c.label)}:</strong> ${escapeHtml(c.value)}</span>
        <button type="button" data-clear-filter="${escapeHtml(c.id)}" aria-label="Remove ${escapeHtml(c.label)} filter">&times;</button>
      </span>
    `).join('')}
    <button type="button" id="btnClearAllFilterChips" class="btn btn-sm btn-ghost">Clear all</button>
  `;

  container.querySelectorAll('[data-clear-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      const el = document.getElementById(btn.dataset.clearFilter);
      if (el) {
        el.value = '';
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      renderActiveFilterChips();
      loadDonors(1);
    });
  });

  document.getElementById('btnClearAllFilterChips')?.addEventListener('click', () => {
    form.reset();
    document.getElementById('adminDateRangePresets')?.querySelectorAll('.ui-preset-btn').forEach(b => b.classList.remove('is-active'));
    setTimeout(() => {
      renderActiveFilterChips();
      loadDonors(1);
    }, 30);
  });
}

function renderDonorsTable(donors) {
  const tbody = document.getElementById('donorsTableBody');
  const selectAllEl = document.getElementById('selectAllDonors');
  if (!tbody) return;
  if (selectAllEl) {
    selectAllEl.checked = false;
    selectAllEl.indeterminate = false;
  }

  if (donors.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:2.5rem; color:var(--cb-muted);">
          <i class="fas fa-info-circle me-2" aria-hidden="true"></i>No donor records found matching your filters.
        </td>
      </tr>
    `;
    return;
  }

  const writable = canWrite();
  const deletable = canDeleteOrManageTeam();

  tbody.innerHTML = donors.map(d => {
    const checked = selectedDonorIds.has(Number(d.id)) ? 'checked' : '';
    const phoneDisplay = escapeHtml(d.contact_number || '');
    const phoneCell = d._masked
      ? `<span>${phoneDisplay}</span>`
      : `<a href="tel:${phoneDisplay}"><i class="fas fa-phone me-1" aria-hidden="true"></i>${phoneDisplay}</a>`;

    return `
      <tr>
        <td>
          ${writable ? `
            <label class="ui-check-wrap" style="min-height:auto; justify-content:center;">
              <input type="checkbox" class="ui-check-input row-select-cb" data-id="${d.id}" ${checked} aria-label="Select ${escapeHtml(d.name)}">
              <span class="ui-check-box" aria-hidden="true"><svg viewBox="0 0 16 16"><polyline class="ui-check-tick" points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg></span>
            </label>
          ` : ''}
        </td>
        <td>
          <strong>${escapeHtml(d.name)}</strong>
          ${d.city ? `<br><small class="cb-faint">${escapeHtml(d.city)}</small>` : ''}
        </td>
        <td><span class="blood-badge">${escapeHtml(d.blood_group)}</span></td>
        <td><code>${escapeHtml(d.register_number)}</code></td>
        <td>${escapeHtml(d.department)}</td>
        <td>${phoneCell}</td>
        <td>
          <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-start;">
            ${renderStatusBadges(d)}
            ${writable ? `
              <label class="ui-switch" style="min-height:36px;">
                <input type="checkbox" class="ui-switch-input row-active-switch" data-id="${d.id}" ${d.is_active ? 'checked' : ''} aria-label="Toggle active status for ${escapeHtml(d.name)}">
                <span class="ui-switch-track" aria-hidden="true"></span>
                <span style="font-size:12px;" class="cb-muted">${d.is_active ? 'Active' : 'Inactive'}</span>
              </label>
            ` : ''}
          </div>
        </td>
        <td>
          <div class="ui-row-menu">
            <button type="button" data-action="view" data-id="${d.id}" class="btn btn-sm btn-outline-red" data-tooltip="View Full Profile">
              <i class="fas fa-eye" aria-hidden="true"></i> View
            </button>
            ${writable ? `
              <button type="button" data-action="edit" data-id="${d.id}" class="btn btn-sm btn-secondary" data-tooltip="Edit Donor">
                <i class="fas fa-edit" aria-hidden="true"></i> Edit
              </button>
              <button type="button" class="btn ui-btn-icon btn-ghost ui-row-menu-btn" data-id="${d.id}" data-name="${escapeHtml(d.name)}" data-status="${escapeHtml(d.approval_status || 'pending')}" aria-label="More actions for ${escapeHtml(d.name)}" data-tooltip="More actions">
                <i class="fas fa-ellipsis-vertical" aria-hidden="true"></i>
              </button>
            ` : ''}
            ${!writable && deletable ? `
              <button type="button" data-action="delete" data-id="${d.id}" data-name="${escapeHtml(d.name)}" class="btn btn-sm btn-danger" title="Archive Donor">
                <i class="fas fa-trash" aria-hidden="true"></i> Delete
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  updateBulkBar();
}

function updateBulkBar() {
  const selectAllEl = document.getElementById('selectAllDonors');
  const rowBoxes = Array.from(document.querySelectorAll('.row-select-cb'));
  if (selectAllEl && rowBoxes.length > 0) {
    const checkedCount = rowBoxes.filter(cb => cb.checked).length;
    selectAllEl.checked = checkedCount === rowBoxes.length;
    selectAllEl.indeterminate = checkedCount > 0 && checkedCount < rowBoxes.length;
  } else if (selectAllEl) {
    selectAllEl.checked = false;
    selectAllEl.indeterminate = false;
  }

  const bar = document.getElementById('bulkActionBar');
  const countEl = document.getElementById('bulkSelectedCount');
  if (!bar || !countEl) return;
  if (!canWrite() || selectedDonorIds.size === 0) {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = 'flex';
  countEl.textContent = `${selectedDonorIds.size} ${selectedDonorIds.size === 1 ? 'donor' : 'donors'} selected`;
}

async function handleBulkActionClick() {
  const action = document.getElementById('bulkActionSelect')?.value;
  if (!action) {
    showToast('Select a bulk action first.', 'error');
    return;
  }
  const ids = Array.from(selectedDonorIds);
  if (ids.length === 0) return;

  const actionLabels = {
    approve: 'Approve',
    reject: 'Reject',
    activate: 'Activate',
    deactivate: 'Deactivate',
    soft_delete: 'Soft Delete (Archive)'
  };

  await confirmModal({
    title: 'Confirm Bulk Action',
    danger: action === 'soft_delete' || action === 'reject',
    message: `Apply <strong>${escapeHtml(actionLabels[action] || action)}</strong> to <strong>${ids.length}</strong> selected donor(s)?`,
    confirmText: `Yes, ${escapeHtml(actionLabels[action] || action)}`,
    onConfirm: async () => {
      const res = await apiFetch('/api/admin/donors/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, action })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Bulk action failed.');
      }
      showToast(data.message, 'success');
      selectedDonorIds.clear();
      const sel = document.getElementById('bulkActionSelect');
      if (sel) {
        sel.value = '';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      updateBulkBar();
      loadDonors(currentPage);
      window.refreshAdminOverview?.();
    }
  });
}

function renderPagination(page, totalPages, totalCount) {
  const curPage = parseInt(page, 10) || 1;
  const totPages = Math.max(1, parseInt(totalPages, 10) || 1);
  const totCount = parseInt(totalCount, 10) || 0;
  currentPage = curPage;
  currentTotalPages = totPages;

  const paginationEl = document.getElementById('adminPagination');
  if (!paginationEl) return;

  const prevPage = curPage - 1;
  const nextPage = curPage + 1;
  let pageButtonsHtml = '';
  const maxVisible = 5;
  let startP = Math.max(1, curPage - Math.floor(maxVisible / 2));
  let endP = Math.min(totPages, startP + maxVisible - 1);
  if (endP - startP + 1 < maxVisible) startP = Math.max(1, endP - maxVisible + 1);

  if (startP > 1) {
    pageButtonsHtml += `<button type="button" data-page="1" class="btn btn-sm btn-outline-red">1</button>`;
    if (startP > 2) pageButtonsHtml += `<span style="align-self:center; color:var(--cb-muted); font-size:0.85rem;">...</span>`;
  }
  for (let i = startP; i <= endP; i++) {
    const isCurrent = i === curPage;
    const btnStyle = isCurrent ? 'background:var(--cb-pill); color:var(--cb-on-pill); box-shadow:none;' : '';
    const btnClass = isCurrent ? 'btn btn-sm' : 'btn btn-sm btn-outline-red';
    pageButtonsHtml += `<button type="button" data-page="${i}" class="${btnClass}" style="${btnStyle}">${i}</button>`;
  }
  if (endP < totPages) {
    if (endP < totPages - 1) pageButtonsHtml += `<span style="align-self:center; color:var(--cb-muted); font-size:0.85rem;">...</span>`;
    pageButtonsHtml += `<button type="button" data-page="${totPages}" class="btn btn-sm btn-outline-red">${totPages}</button>`;
  }

  paginationEl.innerHTML = `
    <div style="font-size:0.88rem; color:var(--cb-muted);">
      Showing Page <strong>${curPage}</strong> of <strong>${totPages}</strong> (${totCount} Total Registered Donors)
    </div>
    <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
      <button type="button" data-page="${prevPage}" class="btn btn-sm btn-outline-red" ${curPage <= 1 ? 'disabled' : ''}>&larr; Previous</button>
      ${pageButtonsHtml}
      <button type="button" data-page="${nextPage}" class="btn btn-sm btn-outline-red" ${curPage >= totPages ? 'disabled' : ''}>Next &rarr;</button>
    </div>
  `;
}

async function viewDonorDetails(id) {
  try {
    const res = await fetch(`/api/admin/donors/${id}`, { credentials: 'same-origin' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showToast(data.message || 'Error loading donor profile.', 'error');
      return;
    }

    const d = data.donor;
    const history = data.donationHistory || [];
    const elig = getDonationEligibility(d.last_donated_date, d.gender);
    const writable = canWrite();

    const historyHtml = history.length > 0
      ? history.map(h => `
          <li style="display:flex; justify-content:space-between; gap:10px; padding:8px 0; border-bottom:1px solid var(--cb-line); font-size:13px;">
            <div>
              <strong>${escapeHtml(formatDate(h.donation_date))}</strong> · ${escapeHtml(h.units || 1)} unit(s)
              ${h.location ? `<div class="cb-faint">${escapeHtml(h.location)}</div>` : ''}
              ${h.notes ? `<div class="cb-muted">${escapeHtml(h.notes)}</div>` : ''}
            </div>
            <span class="cb-faint">${escapeHtml(h.recorded_by || '')}</span>
          </li>
        `).join('')
      : '<p class="cb-faint" style="font-size:13px;">No donation history recorded yet.</p>';

    const footerButtons = [];
    if (writable) {
      footerButtons.push({
        text: '<i class="fas fa-edit me-1"></i> Edit Profile',
        class: 'btn-soft-red',
        onClick: () => editDonorRecord(d.id)
      });
    }
    footerButtons.push({
      text: '<i class="fas fa-arrow-left me-1"></i> Back to Directory',
      class: 'btn-secondary',
      onClick: (close) => close()
    });

    showModal({
      title: `Donor Profile — ${d.name}`,
      body: `
        <div style="display:flex; flex-direction:column; gap:14px;">
          ${d._masked ? `<div class="notice-banner"><i class="fas fa-eye-slash" aria-hidden="true"></i><span>Viewer role: sensitive contact and medical details are masked.</span></div>` : ''}

          <div class="cb-well" style="padding:14px; border-radius:14px; display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <div>
              <h3 style="font-size:1.15rem;">${escapeHtml(d.name)}</h3>
              <p class="cb-muted" style="font-size:0.88rem;">Register No: <strong>${escapeHtml(d.register_number)}</strong></p>
              <div style="margin-top:6px;">${renderStatusBadges(d)}</div>
            </div>
            <span class="blood-badge" style="font-size:1rem; padding:0.4rem 0.9rem;">${escapeHtml(d.blood_group)}</span>
          </div>

          ${writable ? `
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              ${d.approval_status !== 'approved' ? `<button type="button" class="btn btn-sm btn-soft-red" data-status-act="approve">Approve</button>` : ''}
              ${d.approval_status !== 'rejected' ? `<button type="button" class="btn btn-sm btn-danger" data-status-act="reject">Reject</button>` : ''}
              <button type="button" class="btn btn-sm btn-secondary" data-active-act="${Number(d.is_active) === 0 ? '1' : '0'}">
                ${Number(d.is_active) === 0 ? 'Activate Account' : 'Deactivate Account'}
              </button>
            </div>
          ` : ''}

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:0.88rem;">
            <p><strong>DOB / Gender:</strong> ${escapeHtml(d.date_of_birth || 'N/A')} · ${escapeHtml(d.gender || 'N/A')}</p>
            <p><strong>Weight:</strong> ${d.weight_kg ? `${escapeHtml(d.weight_kg)} kg` : 'N/A'}</p>
            <p><strong>Department:</strong> ${escapeHtml(d.department)}</p>
            <p><strong>State / UT:</strong> ${escapeHtml(d.state_ut)}</p>
            <p><strong>City / District:</strong> ${escapeHtml(d.city || 'N/A')} / ${escapeHtml(d.district || 'N/A')}</p>
            <p><strong>PIN Code:</strong> ${escapeHtml(d.pin_code || 'N/A')}</p>
            <p style="grid-column:1 / -1;"><strong>Address:</strong> ${escapeHtml(d.address || 'N/A')}</p>
            <p><strong>Primary Phone:</strong> ${escapeHtml(d.contact_number)}</p>
            <p><strong>Alt Phone:</strong> ${escapeHtml(d.alt_contact_number || 'N/A')}</p>
            <p style="grid-column:1 / -1;"><strong>Email:</strong> ${escapeHtml(d.email)}</p>
            <p style="grid-column:1 / -1;"><strong>Languages:</strong> ${escapeHtml(Array.isArray(d.languages) ? d.languages.join(', ') : d.languages)}</p>
            <p style="grid-column:1 / -1;"><strong>Last Donated:</strong> ${escapeHtml(formatDate(d.last_donated_date))} — ${escapeHtml(elig.message)}</p>
          </div>

          <div class="cb-well" style="padding:12px; border-radius:12px; font-size:0.88rem;">
            <strong>Health &amp; Lifestyle Screening</strong>
            <p style="margin-top:6px;">Regular Health Problem: <strong>${d.has_health_problem ? 'Yes' : 'No'}</strong>${d.health_problem_details ? ` (${escapeHtml(d.health_problem_details)})` : ''}</p>
            <p>Regular Medicine: <strong>${d.has_regular_medicine ? 'Yes' : 'No'}</strong>${d.medicine_details ? ` (${escapeHtml(d.medicine_details)})` : ''}</p>
            <p>Alcohol / Substances: <strong>${d.consumes_alcohol_substance ? 'Yes' : 'No'}</strong></p>
          </div>

          <div style="border-top:1px solid var(--cb-line); padding-top:12px;">
            <strong style="font-size:0.95rem;">Donation History</strong>
            <ul id="sheetHistoryList" style="list-style:none; margin-top:6px;">${historyHtml}</ul>
            ${writable ? `
              <form id="sheetAddDonationForm" style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:12px;">
                <input type="date" id="histDate" class="form-control" max="${new Date().toISOString().split('T')[0]}" required>
                <input type="text" id="histLocation" class="form-control" placeholder="Location / Camp">
                <button type="submit" class="btn btn-sm btn-soft-red" style="grid-column:1 / -1;">
                  <i class="fas fa-plus" aria-hidden="true"></i> Record Donation
                </button>
              </form>
            ` : ''}
          </div>
        </div>
      `,
      footerButtons
    });

    // Status action buttons inside Sheet
    document.querySelectorAll('[data-status-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.statusAct === 'approve' ? 'approved' : 'rejected';
        const r = await apiFetch(`/api/admin/donors/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approval_status: nextStatus })
        });
        const resp = await r.json();
        if (r.ok && resp.success) {
          showToast(`Donor marked as ${nextStatus}.`, 'success');
          loadDonors(currentPage);
          window.refreshAdminOverview?.();
          viewDonorDetails(id);
        } else {
          showToast(resp.message || 'Status update failed.', 'error');
        }
      });
    });

    document.querySelectorAll('[data-active-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.activeAct === '1' ? 1 : 0;
        const r = await apiFetch(`/api/admin/donors/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active: nextActive })
        });
        const resp = await r.json();
        if (r.ok && resp.success) {
          showToast(`Donor ${nextActive ? 'activated' : 'deactivated'}.`, 'success');
          loadDonors(currentPage);
          window.refreshAdminOverview?.();
          viewDonorDetails(id);
        } else {
          showToast(resp.message || 'Update failed.', 'error');
        }
      });
    });

    document.getElementById('sheetAddDonationForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const donation_date = document.getElementById('histDate')?.value;
      const location = document.getElementById('histLocation')?.value.trim();
      if (!donation_date) {
        showToast('Select a donation date.', 'error');
        return;
      }
      const r = await apiFetch(`/api/admin/donors/${id}/history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ donation_date, location })
      });
      const resp = await r.json();
      if (r.ok && resp.success) {
        showToast('Donation recorded in history.', 'success');
        loadDonors(currentPage);
        window.refreshAdminOverview?.();
        viewDonorDetails(id);
      } else {
        showToast(resp.message || 'Failed to record donation.', 'error');
      }
    });
  } catch (err) {
    console.error(err);
    showToast('Failed to load donor details.', 'error');
  }
}

async function editDonorRecord(id) {
  try {
    const res = await fetch(`/api/admin/donors/${id}`, { credentials: 'same-origin' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showToast(data.message || 'Error loading donor data for edit.', 'error');
      return;
    }

    const d = data.donor;
    const langsArr = Array.isArray(d.languages) ? d.languages : [];

    showModal({
      title: `Edit Donor — ${d.name}`,
      body: `
        <form id="adminEditForm" novalidate style="display:flex; flex-direction:column; gap:14px;">
          <div id="editErrorSummary" class="ui-alert ui-alert-error" role="alert" tabindex="-1" style="display:none;"></div>
          <div id="editDirtyStatus" class="ui-sticky-bar-status" aria-live="polite"><i class="fas fa-circle-info" aria-hidden="true"></i> Edit donor details</div>

          <div class="form-group">
            <label class="form-label" for="editName">Full Name <span class="required">*</span></label>
            <input type="text" id="editName" class="form-control" data-leading-icon="fa-user" value="${escapeHtml(d.name)}" maxlength="60" required>
            <div id="editName-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editDob">Date of Birth <span class="required">*</span></label>
            <input type="date" id="editDob" class="form-control" value="${escapeHtml(d.date_of_birth || '')}" required>
            <div id="editDob-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editGender">Gender <span class="required">*</span></label>
            <select id="editGender" class="form-select" required>
              <option value="">-- Select Gender --</option>
              ${['Male', 'Female', 'Other'].map(g => `<option value="${g}" ${d.gender === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
            <div id="editGender-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editBloodGroup">Blood Group <span class="required">*</span></label>
            <select id="editBloodGroup" class="form-select" data-ui-blood-chips="true" required>
              ${window.DonorSchema.ALLOWED_BLOOD_GROUPS.map(bg => `<option value="${escapeHtml(bg)}" ${d.blood_group === bg ? 'selected' : ''}>${escapeHtml(bg)}</option>`).join('')}
            </select>
            <div id="editBloodGroup-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editWeight">Weight <span class="required">*</span></label>
            <input type="number" id="editWeight" class="form-control" data-suffix="kg" min="30" max="250" step="0.5" value="${escapeHtml(d.weight_kg ?? '')}" required>
            <div id="editWeight-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editDepartment">Department <span class="required">*</span></label>
            <select id="editDepartment" class="form-select" data-searchable="true" required>
              ${getDepts().map(dept => {
                const clean = dept.replace(/^\d+\.\s*/, '');
                return `<option value="${escapeHtml(clean)}" ${d.department === clean ? 'selected' : ''}>${escapeHtml(dept)}</option>`;
              }).join('')}
            </select>
            <div id="editDepartment-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editRegNo">Register Number <span class="required">*</span></label>
            <input type="text" id="editRegNo" class="form-control" data-leading-icon="fa-id-card" data-uppercase="true" value="${escapeHtml(d.register_number)}" required>
            <div id="editRegNo-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editPhone">Mobile Number <span class="required">*</span></label>
            <input type="tel" id="editPhone" class="form-control" data-prefix="+91" value="${escapeHtml(d.contact_number)}" required>
            <div id="editPhone-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editAltPhone">Alternative Phone <span class="ui-optional">(optional)</span></label>
            <input type="tel" id="editAltPhone" class="form-control" data-prefix="+91" value="${escapeHtml(d.alt_contact_number || '')}">
            <div id="editAltPhone-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editEmail">Email <span class="required">*</span></label>
            <input type="email" id="editEmail" class="form-control" data-leading-icon="fa-envelope" value="${escapeHtml(d.email)}" required>
            <div id="editEmail-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editAddress">Address <span class="required">*</span></label>
            <input type="text" id="editAddress" class="form-control" data-leading-icon="fa-location-dot" value="${escapeHtml(d.address || '')}" required>
            <div id="editAddress-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editCity">City <span class="required">*</span></label>
            <input type="text" id="editCity" class="form-control" value="${escapeHtml(d.city || '')}" required>
            <div id="editCity-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editDistrict">District <span class="required">*</span></label>
            <input type="text" id="editDistrict" class="form-control" value="${escapeHtml(d.district || '')}" required>
            <div id="editDistrict-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editState">State / UT <span class="required">*</span></label>
            <select id="editState" class="form-select" data-searchable="true" required>
              ${getStates().map(st => `<option value="${escapeHtml(st)}" ${d.state_ut === st ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('')}
            </select>
            <div id="editState-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editPin">PIN Code <span class="required">*</span></label>
            <input type="text" id="editPin" class="form-control" data-leading-icon="fa-map-pin" maxlength="6" value="${escapeHtml(d.pin_code || '')}" required>
            <div id="editPin-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="editDonatedDate">Last Donated Date <span class="ui-optional">(optional)</span></label>
            <input type="date" id="editDonatedDate" class="form-control" max="${new Date().toISOString().split('T')[0]}" value="${escapeHtml(d.last_donated_date || '')}">
            <div id="editDonatedDate-error" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label">Languages Known <span class="required">*</span></label>
            <div id="editLanguagesContainer" class="language-selector">
              ${getLangs().map(lang => `
                <label class="ui-check-wrap">
                  <input type="checkbox" name="editLanguages" class="ui-check-input" value="${escapeHtml(lang)}" ${langsArr.includes(lang) ? 'checked' : ''}>
                  <span class="ui-check-box" aria-hidden="true"><svg viewBox="0 0 16 16"><polyline class="ui-check-tick" points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg></span>
                  <span>${escapeHtml(lang)}</span>
                </label>
              `).join('')}
            </div>
            <div id="editLanguagesContainer-error" data-error-for="languages" class="ui-error is-collapsed" role="alert" style="display:none;"></div>
          </div>
        </form>
      `,
      footerButtons: [
        {
          text: '<i class="fas fa-save me-1"></i> Save Changes',
          class: 'btn-soft-red',
          onClick: async (close, btn) => {
            const v = editValidator.validateAll({ focusFirst: true });
            if (!v.valid) {
              showToast('Please fix the highlighted fields before saving.', 'error');
              return;
            }
            const updatePayload = {
              ...v.normalized,
              has_health_problem: d.has_health_problem,
              health_problem_details: d.health_problem_details,
              has_regular_medicine: d.has_regular_medicine,
              medicine_details: d.medicine_details,
              consumes_alcohol_substance: d.consumes_alcohol_substance,
              approval_status: d.approval_status,
              is_active: d.is_active
            };

            if (window.UiControls && btn) window.UiControls.setButtonLoading(btn, true, 'Saving...');
            try {
              const updateRes = await apiFetch(`/api/admin/donors/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updatePayload)
              });
              const updateData = await updateRes.json();
              if (updateRes.ok && updateData.success) {
                showToast('Donor record updated successfully!', 'success');
                close();
                loadDonors(currentPage);
                window.refreshAdminOverview?.();
              } else {
                editValidator.applyServerErrors(updateData.errors || {}, updateData.message || 'Failed to update donor record.');
                showToast(updateData.message || 'Failed to update donor record.', 'error');
              }
            } finally {
              if (window.UiControls && btn) window.UiControls.setButtonLoading(btn, false);
            }
          }
        },
        { text: 'Cancel', class: 'btn-secondary', onClick: (close) => close() }
      ]
    });

    const editForm = document.getElementById('adminEditForm');
    if (window.UiControls && editForm) {
      window.UiControls.trackDirtyForm(editForm, document.getElementById('editDirtyStatus'));
    }
    const editValidator = createFormValidator(editForm, {
      summaryEl: document.getElementById('editErrorSummary'),
      isPublic: false,
      getPayload: () => ({
        name: document.getElementById('editName')?.value || '',
        date_of_birth: document.getElementById('editDob')?.value || '',
        gender: document.getElementById('editGender')?.value || '',
        blood_group: document.getElementById('editBloodGroup')?.value || '',
        weight_kg: document.getElementById('editWeight')?.value || '',
        department: document.getElementById('editDepartment')?.value || '',
        register_number: document.getElementById('editRegNo')?.value || '',
        contact_number: document.getElementById('editPhone')?.value || '',
        alt_contact_number: document.getElementById('editAltPhone')?.value || '',
        email: document.getElementById('editEmail')?.value || '',
        address: document.getElementById('editAddress')?.value || '',
        city: document.getElementById('editCity')?.value || '',
        district: document.getElementById('editDistrict')?.value || '',
        state_ut: document.getElementById('editState')?.value || '',
        pin_code: document.getElementById('editPin')?.value || '',
        last_donated_date: document.getElementById('editDonatedDate')?.value || '',
        languages: Array.from(document.querySelectorAll('input[name="editLanguages"]:checked')).map(cb => cb.value),
        has_health_problem: !!d.has_health_problem,
        health_problem_details: d.health_problem_details || '',
        has_regular_medicine: !!d.has_regular_medicine,
        medicine_details: d.medicine_details || ''
      }),
      fieldMap: {
        name: '#editName',
        date_of_birth: '#editDob',
        gender: '#editGender',
        blood_group: '#editBloodGroup',
        weight_kg: '#editWeight',
        department: '#editDepartment',
        register_number: '#editRegNo',
        contact_number: '#editPhone',
        alt_contact_number: '#editAltPhone',
        email: '#editEmail',
        address: '#editAddress',
        city: '#editCity',
        district: '#editDistrict',
        state_ut: '#editState',
        pin_code: '#editPin',
        last_donated_date: '#editDonatedDate',
        languages: '#editLanguagesContainer'
      }
    });
  } catch (err) {
    console.error(err);
    showToast('Failed to open edit form.', 'error');
  }
}

function confirmDeleteDonor(id, name) {
  confirmModal({
    title: 'Confirm Archive (Soft Delete)',
    danger: true,
    message: `<strong>Archive this donor record?</strong><br>Donor: <strong>${escapeHtml(name)}</strong> (ID: ${escapeHtml(id)})<br>The record will be soft-deleted and hidden from directories while preserving audit history.`,
    confirmText: '<i class="fas fa-trash me-1"></i> Yes, Archive Donor',
    onConfirm: async () => {
      const res = await apiFetch(`/api/admin/donors/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to archive record.');
      }
      showToast('Donor record archived.', 'success');
      loadDonors(currentPage);
      window.refreshAdminOverview?.();
    }
  });
}

function populateAdminFilterDropdowns() {
  const deptSelect = document.getElementById('adminFilterDept');
  if (deptSelect) {
    deptSelect.innerHTML = '<option value="">All Departments</option>';
    getDepts().forEach(dept => {
      const cleanDept = dept.replace(/^\d+\.\s*/, '');
      const opt = document.createElement('option');
      opt.value = cleanDept;
      opt.textContent = dept;
      deptSelect.appendChild(opt);
    });
  }

  const stateSelect = document.getElementById('adminFilterState');
  if (stateSelect) {
    stateSelect.innerHTML = '<option value="">All States / UTs</option>';
    getStates().forEach(state => {
      const opt = document.createElement('option');
      opt.value = state;
      opt.textContent = state;
      stateSelect.appendChild(opt);
    });
  }
}

function populateTabAddDonorDropdowns() {
  const tabDept = document.getElementById('tabAddDept');
  if (tabDept) {
    tabDept.innerHTML = '<option value="">-- Select Department --</option>';
    getDepts().forEach(dept => {
      const cleanDept = dept.replace(/^\d+\.\s*/, '');
      const opt = document.createElement('option');
      opt.value = cleanDept;
      opt.textContent = dept;
      tabDept.appendChild(opt);
    });
  }

  const tabState = document.getElementById('tabAddState');
  if (tabState) {
    tabState.innerHTML = '<option value="">-- Select State / UT --</option>';
    getStates().forEach(state => {
      const opt = document.createElement('option');
      opt.value = state;
      opt.textContent = state;
      tabState.appendChild(opt);
    });
  }

  const tabLang = document.getElementById('tabAddLanguagesContainer');
  if (tabLang) {
    tabLang.innerHTML = '';
    getLangs().forEach(lang => {
      const label = document.createElement('label');
      label.className = 'ui-check-wrap';
      label.innerHTML = `
        <input type="checkbox" name="tabAddLanguages" class="ui-check-input" value="${escapeHtml(lang)}">
        <span class="ui-check-box" aria-hidden="true"><svg viewBox="0 0 16 16"><polyline class="ui-check-tick" points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg></span>
        <span>${escapeHtml(lang)}</span>
      `;
      tabLang.appendChild(label);
    });
  }

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('tabAddDonatedDate')?.setAttribute('max', today);
  document.getElementById('tabAddDob')?.setAttribute('max', today);
}

function collectTabAddPayload() {
  const hasHealth = document.getElementById('tabAddHasHealth')?.value === '1';
  const hasMed = document.getElementById('tabAddHasMedicine')?.value === '1';
  return {
    name: document.getElementById('tabAddName')?.value || '',
    date_of_birth: document.getElementById('tabAddDob')?.value || '',
    gender: document.getElementById('tabAddGender')?.value || '',
    blood_group: document.getElementById('tabAddBloodGroup')?.value || '',
    weight_kg: document.getElementById('tabAddWeight')?.value || '',
    register_number: document.getElementById('tabAddRegNo')?.value || '',
    department: document.getElementById('tabAddDept')?.value || '',
    last_donated_date: document.getElementById('tabAddDonatedDate')?.value || '',
    contact_number: document.getElementById('tabAddPhone')?.value || '',
    alt_contact_number: document.getElementById('tabAddAltPhone')?.value || '',
    email: document.getElementById('tabAddEmail')?.value || '',
    address: document.getElementById('tabAddAddress')?.value || '',
    city: document.getElementById('tabAddCity')?.value || '',
    district: document.getElementById('tabAddDistrict')?.value || '',
    state_ut: document.getElementById('tabAddState')?.value || '',
    pin_code: document.getElementById('tabAddPin')?.value || '',
    languages: Array.from(document.querySelectorAll('input[name="tabAddLanguages"]:checked')).map(cb => cb.value),
    has_health_problem: hasHealth,
    health_problem_details: hasHealth ? (document.getElementById('tabAddHealthDetails')?.value || '') : '',
    has_regular_medicine: hasMed,
    medicine_details: hasMed ? (document.getElementById('tabAddMedicineDetails')?.value || '') : '',
    consumes_alcohol_substance: document.getElementById('tabAddSubstance')?.value === '1'
  };
}

function initTabAddValidator() {
  const form = document.getElementById('adminTabAddDonorForm');
  if (!form || !window.createFormValidator) return;
  tabAddValidator = createFormValidator(form, {
    summaryEl: document.getElementById('tabAddErrorSummary'),
    isPublic: false,
    getPayload: collectTabAddPayload,
    fieldMap: {
      name: '#tabAddName',
      date_of_birth: '#tabAddDob',
      gender: '#tabAddGender',
      blood_group: '#tabAddBloodGroup',
      weight_kg: '#tabAddWeight',
      register_number: '#tabAddRegNo',
      department: '#tabAddDept',
      last_donated_date: '#tabAddDonatedDate',
      contact_number: '#tabAddPhone',
      alt_contact_number: '#tabAddAltPhone',
      email: '#tabAddEmail',
      address: '#tabAddAddress',
      city: '#tabAddCity',
      district: '#tabAddDistrict',
      state_ut: '#tabAddState',
      pin_code: '#tabAddPin',
      languages: '#tabAddLanguagesContainer',
      health_problem_details: '#tabAddHealthDetails',
      medicine_details: '#tabAddMedicineDetails'
    }
  });
}

let isTabSubmitting = false;
async function handleTabAddDonorSubmit(e) {
  e.preventDefault();
  if (isTabSubmitting) return;

  const v = tabAddValidator ? tabAddValidator.validateAll({ focusFirst: true }) : window.DonorSchema.validateDonor(collectTabAddPayload(), { isPublic: false });
  if (!v.valid) {
    showToast('Please fix the highlighted errors.', 'error');
    return;
  }

  const btn = document.getElementById('tabAddSubmitBtn');
  try {
    isTabSubmitting = true;
    if (window.UiControls) window.UiControls.setButtonLoading(btn, true, 'Saving...');

    const res = await apiFetch('/api/admin/donors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(v.normalized)
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast('New donor record registered successfully!', 'success');
      document.getElementById('adminTabAddDonorForm').reset();
      tabAddValidator?.resetValidation();
      document.getElementById('tabHealthDetailsBox').style.display = 'none';
      document.getElementById('tabMedicineDetailsBox').style.display = 'none';
      switchAdminTab('directory');
      loadDonors(1);
      window.refreshAdminOverview?.();
    } else {
      tabAddValidator?.applyServerErrors(data.errors || {}, data.message || 'Failed to add new donor.');
      showToast(data.message || 'Failed to add new donor.', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Network error creating donor record.', 'error');
  } finally {
    isTabSubmitting = false;
    if (window.UiControls) window.UiControls.setButtonLoading(btn, false);
  }
}

async function loadAuditLogs(page = 1) {
  const pageNum = parseInt(page, 10) || 1;
  const tbody = document.getElementById('auditLogsTableBody');
  const paginationEl = document.getElementById('logsPagination');
  if (!tbody) return;

  const search = document.getElementById('logSearchInput')?.value.trim() || '';
  const dateStart = document.getElementById('logDateStart')?.value || '';
  const dateEnd = document.getElementById('logDateEnd')?.value || '';
  const params = new URLSearchParams({ page: String(pageNum), limit: '15', search, dateStart, dateEnd });

  tbody.innerHTML = `
    <tr>
      <td colspan="5" style="text-align:center; padding:2.5rem 1rem;">
        <div style="display:flex; flex-direction:column; align-items:center; gap:10px;">
          <svg class="custom-spinner" viewBox="25 25 50 50"><circle r="20" cy="50" cx="50"></circle></svg>
          <span class="cb-muted">Loading activity logs...</span>
        </div>
      </td>
    </tr>
  `;

  try {
    const res = await fetch(`/api/admin/logs?${params.toString()}`, { credentials: 'same-origin' });
    const data = await res.json();
    if (res.ok && data.success) {
      if (!data.logs || data.logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:2rem; color:var(--cb-muted);">No activity logs recorded yet.</td></tr>';
        if (paginationEl) paginationEl.innerHTML = '';
        return;
      }

      tbody.innerHTML = data.logs.map(log => `
        <tr>
          <td><small style="font-weight:600;">${escapeHtml(formatDateTime(log.created_at))}</small></td>
          <td><span class="badge bg-navy-lighter">${escapeHtml(log.admin_username || 'admin')}</span></td>
          <td><strong>${escapeHtml(log.action || '')}</strong></td>
          <td>${escapeHtml(log.details || '')}</td>
          <td><code>${escapeHtml(log.ip_address || '127.0.0.1')}</code></td>
        </tr>
      `).join('');

      if (paginationEl) {
        const curPage = parseInt(data.page, 10) || 1;
        const totPages = Math.max(1, parseInt(data.totalPages, 10) || 1);
        paginationEl.innerHTML = `
          <div style="font-size:0.88rem; color:var(--cb-muted);">
            Showing Log Page <strong>${curPage}</strong> of <strong>${totPages}</strong> (${data.totalCount} Total System Events)
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <button type="button" data-page="${curPage - 1}" class="btn btn-sm btn-outline-red" ${curPage <= 1 ? 'disabled' : ''}>&larr; Previous</button>
            <button type="button" data-page="${curPage + 1}" class="btn btn-sm btn-outline-red" ${curPage >= totPages ? 'disabled' : ''}>Next &rarr;</button>
          </div>
        `;
      }
    } else {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--cb-down); padding:2rem;">${escapeHtml(data.message || 'Failed to load logs.')}</td></tr>`;
    }
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--cb-down); padding:2rem;">Network error loading activity logs.</td></tr>';
  }
}

async function loadTeamUsers() {
  const tbody = document.getElementById('teamUsersTableBody');
  if (!tbody || !canDeleteOrManageTeam()) return;
  tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:1.5rem;">Loading team accounts...</td></tr>';
  try {
    const res = await fetch('/api/admin/users', { credentials: 'same-origin', cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--cb-down);">${escapeHtml(data.message || 'Failed to load users.')}</td></tr>`;
      return;
    }
    const users = data.users || [];
    if (users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:1.5rem; color:var(--cb-muted);">No team accounts found.</td></tr>';
      return;
    }
    tbody.innerHTML = users.map(u => {
      const effectiveRole = u.role === 'staff' ? 'coordinator' : u.role;
      const isSelf = currentAdminId !== null && Number(u.id) === Number(currentAdminId);
      const mobileDisplay = u.mobile_number ? `+91 ${escapeHtml(u.mobile_number)}` : '<span class="cb-faint">—</span>';
      return `
      <tr>
        <td><code>${escapeHtml(u.username)}</code>${isSelf ? ' <small class="cb-faint">(you)</small>' : ''}</td>
        <td><strong>${escapeHtml(u.name)}</strong></td>
        <td>${escapeHtml(u.email)}</td>
        <td>${mobileDisplay}</td>
        <td>
          <div style="min-width:165px;">
            <select class="form-select" data-user-role-id="${u.id}" ${isSelf ? 'disabled' : ''}>
              ${[
                { value: 'super_admin', label: 'Super Admin' },
                { value: 'coordinator', label: 'Coordinator' }
              ].map(r => `<option value="${r.value}" ${effectiveRole === r.value ? 'selected' : ''}>${r.label}</option>`).join('')}
            </select>
          </div>
        </td>
        <td>
          <div style="display:flex; gap:6px; flex-wrap:nowrap; align-items:center;">
            <button type="button" class="btn btn-sm btn-secondary" data-team-action="edit"
              data-id="${u.id}"
              data-username="${escapeHtml(u.username)}"
              data-name="${escapeHtml(u.name)}"
              data-email="${escapeHtml(u.email)}"
              data-mobile="${escapeHtml(u.mobile_number || '')}"
              data-role="${escapeHtml(effectiveRole)}"
              data-tooltip="Edit Team Member">
              <i class="fas fa-edit" aria-hidden="true"></i> Edit
            </button>
            <button type="button" class="btn btn-sm btn-danger" data-team-action="delete"
              data-id="${u.id}"
              data-username="${escapeHtml(u.username)}"
              ${isSelf ? 'disabled data-tooltip="Cannot delete your own account"' : 'data-tooltip="Delete Team Member"'}>
              <i class="fas fa-trash" aria-hidden="true"></i> Delete
            </button>
          </div>
        </td>
      </tr>`;
    }).join('');
    if (window.UiControls) window.UiControls.enhanceSelects(tbody);
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--cb-down);">Network error loading team accounts.</td></tr>';
  }
}

function openEditTeamUserModal(user) {
  const isSelf = currentAdminId !== null && Number(user.id) === Number(currentAdminId);
  showModal({
    title: `Edit Team Member — ${user.username}`,
    centered: true,
    body: `
      <form id="editTeamUserForm" novalidate style="display:flex; flex-direction:column; gap:14px;">
        <div id="editTeamErr" class="ui-alert ui-alert-error" role="alert" style="display:none;"></div>
        <div class="form-group">
          <label class="form-label" for="editTeamUsername">Username <span class="required">*</span></label>
          <input type="text" id="editTeamUsername" class="form-control" data-leading-icon="fa-user" value="${escapeHtml(user.username)}" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="editTeamName">Display Name <span class="required">*</span></label>
          <input type="text" id="editTeamName" class="form-control" data-leading-icon="fa-id-badge" value="${escapeHtml(user.name)}" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="editTeamEmail">Email <span class="required">*</span></label>
          <input type="email" id="editTeamEmail" class="form-control" data-leading-icon="fa-envelope" value="${escapeHtml(user.email)}" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="editTeamMobile">Mobile Number <span class="ui-optional">(optional)</span></label>
          <input type="tel" id="editTeamMobile" class="form-control" data-prefix="+91" maxlength="10" inputmode="numeric" placeholder="10-digit mobile" value="${escapeHtml(user.mobile_number || '')}">
        </div>
        <div class="form-group">
          <label class="form-label" for="editTeamRole">Role <span class="required">*</span></label>
          <select id="editTeamRole" class="form-select" data-ui-segmented="true" ${isSelf ? 'disabled' : ''}>
            <option value="coordinator" ${user.role === 'coordinator' ? 'selected' : ''}>Coordinator</option>
            <option value="super_admin" ${user.role === 'super_admin' ? 'selected' : ''}>Super Admin</option>
          </select>
          ${isSelf ? '<span class="form-hint">You cannot change your own role.</span>' : ''}
        </div>
        <div class="form-group">
          <label class="form-label" for="editTeamPassword">New Password <span class="ui-optional">(optional)</span></label>
          <input type="password" id="editTeamPassword" class="form-control" data-leading-icon="fa-lock" data-password-meter="true" placeholder="Leave blank to keep current password" autocomplete="new-password">
        </div>
      </form>
    `,
    footerButtons: [
      {
        text: '<i class="fas fa-save me-1"></i> Save Changes',
        class: 'btn-soft-red',
        onClick: async (close, btn) => {
          const errEl = document.getElementById('editTeamErr');
          const payload = {
            username: document.getElementById('editTeamUsername')?.value.trim(),
            name: document.getElementById('editTeamName')?.value.trim(),
            email: document.getElementById('editTeamEmail')?.value.trim(),
            mobile_number: document.getElementById('editTeamMobile')?.value.trim() || '',
            role: isSelf ? user.role : document.getElementById('editTeamRole')?.value,
            password: document.getElementById('editTeamPassword')?.value || ''
          };
          if (errEl) errEl.style.display = 'none';
          if (window.UiControls && btn) window.UiControls.setButtonLoading(btn, true, 'Saving...');
          try {
            const res = await apiFetch(`/api/admin/users/${user.id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (res.ok && data.success) {
              showToast(data.message || 'Team member updated.', 'success');
              close();
              loadTeamUsers();
              if (isSelf) {
                const nameEl = document.getElementById('adminNameDisplay');
                if (nameEl && payload.name) nameEl.textContent = payload.name;
              }
            } else {
              if (errEl) {
                errEl.style.display = 'flex';
                errEl.innerHTML = `<i class="fas fa-exclamation-circle" aria-hidden="true"></i><div>${escapeHtml(data.message || 'Failed to update team member.')}</div>`;
              }
              showToast(data.message || 'Failed to update team member.', 'error');
            }
          } catch (err) {
            showToast('Network error updating team member.', 'error');
          } finally {
            if (window.UiControls && btn) window.UiControls.setButtonLoading(btn, false);
          }
        }
      },
      { text: 'Cancel', class: 'btn-secondary', onClick: (close) => close() }
    ]
  });
}

function confirmDeleteTeamUser(id, username) {
  confirmModal({
    title: 'Delete Team Member',
    danger: true,
    message: `Are you sure you want to permanently remove <strong>${escapeHtml(username)}</strong> from Team &amp; Roles? They will immediately lose dashboard access.`,
    confirmText: '<i class="fas fa-trash me-1"></i> Yes, Delete Account',
    onConfirm: async () => {
      const res = await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to delete team member.');
      }
      showToast(data.message || 'Team member deleted.', 'success');
      loadTeamUsers();
    }
  });
}

async function handleCreateAdminUser(e) {
  e.preventDefault();
  const payload = {
    username: document.getElementById('newAdminUsername')?.value.trim(),
    name: document.getElementById('newAdminName')?.value.trim(),
    email: document.getElementById('newAdminEmail')?.value.trim(),
    mobile_number: document.getElementById('newAdminMobile')?.value.trim() || '',
    role: document.getElementById('newAdminRole')?.value,
    password: document.getElementById('newAdminPassword')?.value
  };
  const submitBtn = document.getElementById('btnCreateAdminUser');
  try {
    if (window.UiControls && submitBtn) window.UiControls.setButtonLoading(submitBtn, true, 'Adding...');
    const res = await apiFetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast('Team member created.', 'success');
      document.getElementById('createAdminUserForm')?.reset();
      loadTeamUsers();
    } else {
      showToast(data.message || 'Could not create team member.', 'error');
    }
  } catch (err) {
    showToast('Network error creating team member.', 'error');
  } finally {
    if (window.UiControls && submitBtn) window.UiControls.setButtonLoading(submitBtn, false);
  }
}

function triggerExport(format) {
  if (!canWrite()) {
    showToast('Viewer role cannot export donor PII.', 'error');
    return;
  }
  const params = new URLSearchParams({
    format,
    ...getActiveFilterParams()
  });

  if (format === 'csv' || format === 'excel') {
    window.location.href = `/api/admin/export?${params.toString()}`;
  } else if (format === 'print') {
    window.print();
  }
}

async function handleLogout() {
  try {
    await apiFetch('/api/admin/logout', { method: 'POST' });
  } catch (err) {
    /* proceed to redirect */
  }
  window.location.href = '/';
}

let inactivityTimer = null;
const THIRTY_MINUTES_MS = 30 * 60 * 1000;

function resetInactivityTimer() {
  if (inactivityTimer) clearTimeout(inactivityTimer);
  inactivityTimer = setTimeout(autoLogoutDueToInactivity, THIRTY_MINUTES_MS);
}

async function autoLogoutDueToInactivity() {
  showToast('Session expired due to 30 minutes of inactivity.', 'error');
  setTimeout(handleLogout, 1000);
}

function initInactivityTracker() {
  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach(event => {
    window.addEventListener(event, resetInactivityTimer, { passive: true });
  });
  resetInactivityTimer();
}

window.viewDonorDetails = viewDonorDetails;
window.editDonorRecord = editDonorRecord;
window.confirmDeleteDonor = confirmDeleteDonor;
window.triggerExport = triggerExport;
window.switchAdminTab = switchAdminTab;
window.loadDonors = loadDonors;
window.loadAuditLogs = loadAuditLogs;
