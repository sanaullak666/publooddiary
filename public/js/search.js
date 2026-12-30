/* ====================================================================
   PU Blood Diary - Blood Request Script (WhatsApp Admin Integration)
   ==================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const bloodGroupSelect = document.getElementById('reqBloodGroup');
  const deptSelect = document.getElementById('reqDepartment');
  const notesInput = document.getElementById('reqNotes');
  const previewText = document.getElementById('requestPreviewText');
  const btnWa1 = document.getElementById('btnWaAdmin1');
  const btnWa2 = document.getElementById('btnWaAdmin2');

  const depts = window.PU_DEPARTMENTS || (typeof PU_DEPARTMENTS !== 'undefined' ? PU_DEPARTMENTS : []);

  // Populate Department Dropdown
  if (deptSelect) {
    deptSelect.innerHTML = '<option value="">All Departments (Optional)</option>';
    depts.forEach(dept => {
      const cleanDept = dept.replace(/^\d+\.\s*/, '');
      const opt = document.createElement('option');
      opt.value = cleanDept;
      opt.textContent = dept;
      deptSelect.appendChild(opt);
    });
  }

  // Update WhatsApp links based on user selections (fixed + dynamically added admin numbers)
  function updateWhatsAppButtons() {
    const bloodGroup = bloodGroupSelect ? bloodGroupSelect.value.trim() : '';
    const department = deptSelect ? deptSelect.value.trim() : '';
    const notes = notesInput ? notesInput.value.trim() : '';
    const waButtons = document.querySelectorAll('.whatsapp-actions a[data-wa-phone]');

    if (!bloodGroup) {
      if (previewText) {
        previewText.innerHTML = 'Please select a blood group above to enable WhatsApp request buttons.';
      }
      waButtons.forEach(btn => {
        btn.classList.add('disabled');
        btn.style.opacity = '0.5';
        btn.style.pointerEvents = 'none';
        btn.removeAttribute('href');
      });
      return;
    }

    let msg = `Hello Admin, I urgently require ${bloodGroup} blood donor assistance at Pondicherry University.`;
    if (department) {
      msg += `\n• Department: ${department}`;
    }
    if (notes) {
      msg += `\n• Details: ${notes}`;
    }
    msg += `\nPlease assist with available voluntary blood donors.`;

    const encodedMsg = encodeURIComponent(msg);

    if (previewText) {
      const safeBg = window.escapeHtml ? window.escapeHtml(bloodGroup) : bloodGroup;
      const safeDept = window.escapeHtml ? window.escapeHtml(department) : department;
      previewText.innerHTML = `<strong>Selected Blood Group:</strong> <span class="blood-badge" style="font-size:1.05rem; padding:4px 10px; margin-left:6px;">${safeBg}</span> ${safeDept ? `(${safeDept})` : ''}<br><span style="font-size:0.85rem; color:var(--text-muted); display:block; margin-top:6px;"><i class="fas fa-check-circle text-success me-1"></i> Ready to send request to Admin via WhatsApp</span>`;
    }

    waButtons.forEach(btn => {
      const phone = String(btn.dataset.waPhone || '').replace(/\D/g, '');
      if (!/^[6-9]\d{9}$/.test(phone)) return;
      btn.classList.remove('disabled');
      btn.style.opacity = '1';
      btn.style.pointerEvents = 'auto';
      btn.href = `https://wa.me/91${phone}?text=${encodedMsg}`;
    });
  }

  // Event Listeners
  if (bloodGroupSelect) bloodGroupSelect.addEventListener('change', updateWhatsAppButtons);
  if (deptSelect) deptSelect.addEventListener('change', updateWhatsAppButtons);
  if (notesInput) notesInput.addEventListener('input', updateWhatsAppButtons);

  // Check URL query parameters (e.g., /search?blood_group=O+)
  const urlParams = new URLSearchParams(window.location.search);
  const bgParam = urlParams.get('blood_group');
  if (bgParam && bloodGroupSelect) {
    bloodGroupSelect.value = bgParam;
  }

  // Upgrade controls (blood chips, searchable dept select, textarea counter)
  if (window.UiControls) {
    window.UiControls.enhanceAll(document.getElementById('bloodRequestForm'));
  }

  // Initialize
  updateWhatsAppButtons();
});
