/* ====================================================================
   PU Blood Diary — Shared Accessible UI Form Controls Library
   Components: Input, Textarea, PasswordMeter, Select, Combobox,
   MultiSelect, DatePicker, DateRangePresets, Checkbox, ConsentCard,
   Segmented, Switch, BloodChips, FileUpload, ButtonLoading, DirtyForm.
   ==================================================================== */

(function () {
  let uidCounter = 0;
  const uid = (prefix = 'ui') => `${prefix}_${++uidCounter}`;

  let activeFloating = null;
  function closeActiveFloating() {
    if (activeFloating && typeof activeFloating.close === 'function') {
      activeFloating.close(false);
    }
    activeFloating = null;
  }

  document.addEventListener('pointerdown', (e) => {
    if (!activeFloating) return;
    if (activeFloating.panel.contains(e.target) || activeFloating.trigger.contains(e.target)) return;
    closeActiveFloating();
  });

  window.addEventListener('resize', () => {
    if (activeFloating && typeof activeFloating.reposition === 'function') {
      activeFloating.reposition();
    } else {
      closeActiveFloating();
    }
  });

  function positionFloatingPanel(trigger, panel, maxH = 310) {
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.max(rect.width, Math.min(340, vw - 24));
    const left = Math.max(12, Math.min(rect.left, vw - width - 12));

    panel.style.width = `${width}px`;
    panel.style.left = `${left}px`;

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const panelHeight = Math.min(maxH, panel.scrollHeight || maxH);

    if (spaceBelow < Math.min(200, panelHeight) && spaceAbove > spaceBelow) {
      const top = Math.max(12, rect.top - panelHeight - 6);
      panel.style.top = `${top}px`;
      panel.classList.add('is-flipped');
    } else {
      const top = Math.min(vh - 24, rect.bottom + 6);
      panel.style.top = `${top}px`;
      panel.classList.remove('is-flipped');
    }
  }

  function syncLabelOptionalMarker(inputEl) {
    if (!inputEl || !inputEl.id) return;
    const label = document.querySelector(`label[for="${CSS.escape(inputEl.id)}"]`);
    if (!label || label.querySelector('.required') || label.querySelector('.ui-optional')) return;
    if (!inputEl.required && !/\(optional\)/i.test(label.textContent)) {
      const tag = document.createElement('span');
      tag.className = 'ui-optional';
      tag.textContent = '(optional)';
      label.appendChild(tag);
    }
  }

  /* ---------- Password Strength Helper ---------- */
  function evaluatePassword(pw) {
    const rules = [
      { key: 'len', label: 'At least 8 characters', met: pw.length >= 8 },
      { key: 'upper', label: 'One uppercase letter', met: /[A-Z]/.test(pw) },
      { key: 'lower', label: 'One lowercase letter', met: /[a-z]/.test(pw) },
      { key: 'sym', label: 'One number or symbol', met: /[\d\W_]/.test(pw) }
    ];
    const score = rules.filter(r => r.met).length;
    const labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
    return { score, label: pw ? labels[score] : 'Enter a password', rules };
  }

  function attachPasswordMeter(inputEl, afterEl) {
    if (!inputEl || inputEl.dataset.uiPwMeterAttached === '1') return;
    inputEl.dataset.uiPwMeterAttached = '1';

    const meter = document.createElement('div');
    meter.className = 'ui-password-meter';
    meter.innerHTML = `
      <div class="ui-pw-header">
        <span>Password strength</span>
        <span class="ui-pw-label">Enter a password</span>
      </div>
      <div class="ui-pw-bars" data-score="0"><i></i><i></i><i></i><i></i></div>
      <ul class="ui-pw-rules"></ul>
    `;
    afterEl.insertAdjacentElement('afterend', meter);

    const lbl = meter.querySelector('.ui-pw-label');
    const bars = meter.querySelector('.ui-pw-bars');
    const list = meter.querySelector('.ui-pw-rules');

    function update() {
      const { score, label, rules } = evaluatePassword(inputEl.value || '');
      bars.setAttribute('data-score', String(score));
      lbl.textContent = label;
      list.innerHTML = rules.map(r => `
        <li class="${r.met ? 'is-met' : ''}">
          <i class="fas ${r.met ? 'fa-check-circle' : 'fa-circle'}" aria-hidden="true"></i>
          <span>${r.label}</span>
        </li>
      `).join('');
    }
    inputEl.addEventListener('input', update);
    update();
  }

  /* ---------- Text Inputs, Affixes, Icons, Password Eye & Textarea ---------- */
  function enhanceInputs(root = document) {
    root.querySelectorAll('input.form-control, textarea.form-control').forEach(el => {
      if (el.type === 'hidden' || el.id === 'website_hp' || el.type === 'date' || el.dataset.uiInputInit === '1') return;
      el.dataset.uiInputInit = '1';
      syncLabelOptionalMarker(el);

      const isTextarea = el.tagName === 'TEXTAREA';
      const wrap = document.createElement('div');
      wrap.className = `ui-input-wrap${isTextarea ? ' ui-textarea-wrap' : ''}${el.disabled ? ' is-disabled' : ''}${el.readOnly ? ' is-readonly' : ''}`;

      el.parentNode.insertBefore(wrap, el);

      const leadingIcon = el.dataset.leadingIcon;
      if (leadingIcon && !isTextarea) {
        const iconSpan = document.createElement('span');
        iconSpan.className = 'ui-leading-icon';
        iconSpan.setAttribute('aria-hidden', 'true');
        iconSpan.innerHTML = `<i class="fas ${leadingIcon}"></i>`;
        wrap.appendChild(iconSpan);
      }

      if (el.dataset.prefix && !isTextarea) {
        const pref = document.createElement('span');
        pref.className = 'ui-affix ui-affix-prefix';
        pref.textContent = el.dataset.prefix;
        wrap.appendChild(pref);
      }

      el.classList.add('ui-control-inner');
      if (isTextarea) el.classList.add('ui-textarea');
      if (el.dataset.uppercase === 'true') {
        el.style.textTransform = 'uppercase';
        el.setAttribute('autocapitalize', 'characters');
        el.addEventListener('input', () => {
          const start = el.selectionStart;
          const end = el.selectionEnd;
          const upper = el.value.toUpperCase();
          if (el.value !== upper) {
            el.value = upper;
            if (typeof start === 'number' && typeof end === 'number') {
              try { el.setSelectionRange(start, end); } catch (_) {}
            }
          }
        });
      }
      wrap.appendChild(el);

      if (el.dataset.suffix && !isTextarea) {
        const suf = document.createElement('span');
        suf.className = 'ui-affix ui-affix-suffix';
        suf.textContent = el.dataset.suffix;
        wrap.appendChild(suf);
      }

      if (el.type === 'password') {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'ui-trailing-btn';
        toggleBtn.setAttribute('aria-label', 'Show password');
        toggleBtn.setAttribute('aria-pressed', 'false');
        toggleBtn.innerHTML = '<i class="fas fa-eye" aria-hidden="true"></i>';
        toggleBtn.addEventListener('click', () => {
          const showing = el.type === 'text';
          el.type = showing ? 'password' : 'text';
          toggleBtn.setAttribute('aria-pressed', String(!showing));
          toggleBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
          toggleBtn.innerHTML = `<i class="fas ${showing ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i>`;
          el.focus();
        });
        wrap.appendChild(toggleBtn);

        if (el.dataset.passwordMeter === 'true') {
          attachPasswordMeter(el, wrap);
        }
      }

      if (el.type === 'search' || el.dataset.clearable === 'true') {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'ui-trailing-btn';
        clearBtn.setAttribute('aria-label', 'Clear text');
        clearBtn.innerHTML = '<i class="fas fa-times" aria-hidden="true"></i>';
        clearBtn.hidden = !el.value;
        clearBtn.addEventListener('click', () => {
          el.value = '';
          clearBtn.hidden = true;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.focus();
        });
        el.addEventListener('input', () => { clearBtn.hidden = !el.value; });
        wrap.appendChild(clearBtn);
      }

      if (isTextarea) {
        const maxLen = el.getAttribute('maxlength') || el.dataset.maxlength || '';
        const counter = document.createElement('span');
        counter.className = 'ui-char-count';
        const updateTextarea = () => {
          el.style.height = 'auto';
          el.style.height = `${Math.max(88, Math.min(240, el.scrollHeight))}px`;
          const len = (el.value || '').length;
          counter.textContent = maxLen ? `${len} / ${maxLen}` : `${len} chars`;
        };
        el.addEventListener('input', updateTextarea);
        wrap.appendChild(counter);
        updateTextarea();
      }

      const syncWrapState = () => {
        wrap.classList.toggle('is-invalid', el.getAttribute('aria-invalid') === 'true');
        wrap.classList.toggle('is-valid', el.getAttribute('data-valid') === 'true');
        wrap.classList.toggle('is-disabled', el.disabled);
        wrap.classList.toggle('is-readonly', el.readOnly);
      };
      const mo = new MutationObserver(syncWrapState);
      mo.observe(el, { attributes: true, attributeFilter: ['aria-invalid', 'data-valid', 'disabled', 'readonly'] });
      syncWrapState();
    });
  }

  /* ---------- Custom Listbox Select & Searchable Combobox ---------- */
  function enhanceSelects(root = document) {
    root.querySelectorAll('select.form-select').forEach(select => {
      if (select.dataset.uiSelectInit === '1' || select.dataset.uiBloodChips === 'true' || select.dataset.uiSegmented === 'true') return;
      select.dataset.uiSelectInit = '1';
      syncLabelOptionalMarker(select);

      const isMulti = select.multiple || select.dataset.multiselect === 'true';
      const wrapper = document.createElement('div');
      wrapper.className = 'ui-select';
      select.parentNode.insertBefore(wrapper, select);

      select.classList.add('ui-native-hidden');
      select.tabIndex = -1;
      select.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(select);

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'ui-select-trigger';
      const listId = uid('ui_listbox');
      trigger.setAttribute('role', 'combobox');
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-controls', listId);
      const labelEl = select.id ? document.querySelector(`label[for="${CSS.escape(select.id)}"]`) : null;
      if (labelEl) {
        if (!labelEl.id) labelEl.id = uid('ui_lbl');
        trigger.setAttribute('aria-labelledby', labelEl.id);
      } else if (select.getAttribute('aria-label')) {
        trigger.setAttribute('aria-label', select.getAttribute('aria-label'));
      }

      const valSpan = document.createElement('span');
      valSpan.className = 'ui-select-value';
      const chev = document.createElement('i');
      chev.className = 'fas fa-chevron-down ui-chevron';
      chev.setAttribute('aria-hidden', 'true');
      trigger.append(valSpan, chev);
      wrapper.appendChild(trigger);

      let chipsRow = null;
      if (isMulti) {
        chipsRow = document.createElement('div');
        chipsRow.className = 'ui-chips-row';
        wrapper.appendChild(chipsRow);
      }

      let panel = null;
      let activeIdx = -1;
      let visibleOptions = [];

      // Redirect programmatic select.focus() (e.g. validator focusFirst) to the accessible trigger
      select.focus = function () { trigger.focus(); };

      function getSelectedValues() {
        if (isMulti) {
          return Array.from(select.options).filter(o => o.selected && o.value !== '').map(o => o.value);
        }
        return select.value !== '' ? [select.value] : [];
      }

      function renderTrigger() {
        trigger.disabled = select.disabled;
        const invalid = select.getAttribute('aria-invalid') === 'true';
        if (invalid) trigger.setAttribute('aria-invalid', 'true');
        else trigger.removeAttribute('aria-invalid');

        if (isMulti) {
          const vals = getSelectedValues();
          valSpan.textContent = vals.length ? `${vals.length} selected` : (select.options[0]?.textContent || 'Select options');
          valSpan.classList.toggle('is-placeholder', vals.length === 0);
          if (chipsRow) {
            chipsRow.innerHTML = vals.map(v => {
              const opt = Array.from(select.options).find(o => o.value === v);
              const lbl = opt ? opt.textContent : v;
              return `<span class="ui-chip"><span>${window.escapeHtml ? window.escapeHtml(lbl) : lbl}</span><button type="button" data-rm="${window.escapeHtml ? window.escapeHtml(v) : v}" aria-label="Remove ${window.escapeHtml ? window.escapeHtml(lbl) : lbl}">&times;</button></span>`;
            }).join('');
            chipsRow.querySelectorAll('[data-rm]').forEach(btn => {
              btn.addEventListener('click', () => {
                const opt = Array.from(select.options).find(o => o.value === btn.dataset.rm);
                if (opt) opt.selected = false;
                select.dispatchEvent(new Event('change', { bubbles: true }));
                renderTrigger();
              });
            });
          }
          return;
        }

        const selOpt = select.options[select.selectedIndex];
        const text = selOpt ? selOpt.textContent : '-- Select --';
        valSpan.textContent = text;
        valSpan.classList.toggle('is-placeholder', !select.value);
      }

      function closePanel(restoreFocus = false) {
        if (!panel) return;
        panel.remove();
        panel = null;
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        if (activeFloating && activeFloating.trigger === trigger) activeFloating = null;
        if (restoreFocus) trigger.focus();
      }

      function selectOption(optValue) {
        if (isMulti) {
          const opt = Array.from(select.options).find(o => o.value === optValue);
          if (opt) opt.selected = !opt.selected;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          renderTrigger();
          if (panel) renderOptionsList(panel.querySelector('.ui-select-search')?.value || '');
        } else {
          select.value = optValue;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          select.dispatchEvent(new Event('blur', { bubbles: true }));
          renderTrigger();
          closePanel(true);
        }
      }

      function renderOptionsList(query = '') {
        if (!panel) return;
        const list = panel.querySelector('.ui-select-list');
        const q = query.trim().toLowerCase();
        const opts = Array.from(select.options);
        visibleOptions = opts.filter(o => !q || o.textContent.toLowerCase().includes(q));

        if (visibleOptions.length === 0) {
          list.innerHTML = '<li class="ui-option-empty">No matching options</li>';
          activeIdx = -1;
          return;
        }

        const selectedVals = new Set(getSelectedValues());
        list.innerHTML = visibleOptions.map((o, idx) => {
          const isSel = o.value === '' ? select.value === '' : selectedVals.has(o.value);
          const optId = `${listId}_opt_${idx}`;
          return `
            <li id="${optId}" role="option" class="ui-option${isSel ? ' is-active' : ''}" data-idx="${idx}" data-val="${window.escapeHtml ? window.escapeHtml(o.value) : o.value}" aria-selected="${isSel ? 'true' : 'false'}">
              <span>${window.escapeHtml ? window.escapeHtml(o.textContent) : o.textContent}</span>
              ${isSel ? '<i class="fas fa-check" aria-hidden="true"></i>' : ''}
            </li>
          `;
        }).join('');

        activeIdx = Math.max(0, visibleOptions.findIndex(o => o.value === select.value));
        highlightIdx(activeIdx);

        list.querySelectorAll('.ui-option').forEach(li => {
          li.addEventListener('click', (e) => {
            e.stopPropagation();
            selectOption(li.dataset.val);
          });
        });
      }

      function highlightIdx(idx) {
        if (!panel || visibleOptions.length === 0) return;
        activeIdx = (idx + visibleOptions.length) % visibleOptions.length;
        const items = panel.querySelectorAll('.ui-option');
        items.forEach((el, i) => el.classList.toggle('is-active', i === activeIdx));
        const activeEl = items[activeIdx];
        if (activeEl) {
          trigger.setAttribute('aria-activedescendant', activeEl.id);
          activeEl.scrollIntoView({ block: 'nearest' });
        }
      }

      function openPanel() {
        if (select.disabled) return;
        if (panel) { closePanel(false); return; }
        closeActiveFloating();

        const isSearchable = select.dataset.searchable === 'true' || select.options.length >= 10;
        panel = document.createElement('div');
        panel.className = 'ui-select-panel';
        panel.innerHTML = `
          ${isSearchable ? '<div class="ui-select-search-wrap"><input type="search" class="ui-select-search" placeholder="Search options..." aria-label="Filter options"></div>' : ''}
          <ul id="${listId}" class="ui-select-list" role="listbox"${isMulti ? ' aria-multiselectable="true"' : ''}></ul>
        `;
        document.body.appendChild(panel);
        renderOptionsList('');
        positionFloatingPanel(trigger, panel, 320);

        trigger.setAttribute('aria-expanded', 'true');
        activeFloating = {
          trigger,
          panel,
          close: closePanel,
          reposition: () => positionFloatingPanel(trigger, panel, 320)
        };

        const searchEl = panel.querySelector('.ui-select-search');
        if (searchEl) {
          searchEl.addEventListener('input', () => {
            renderOptionsList(searchEl.value);
            positionFloatingPanel(trigger, panel, 320);
          });
          searchEl.addEventListener('keydown', handleKeyNav);
          if (!window.matchMedia('(pointer: coarse)').matches) {
            setTimeout(() => searchEl.focus({ preventScroll: true }), 10);
          }
        }
      }

      function handleKeyNav(e) {
        if (!panel && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openPanel();
          return;
        }
        if (!panel) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); highlightIdx(activeIdx + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); highlightIdx(activeIdx - 1); }
        else if (e.key === 'Home') { e.preventDefault(); highlightIdx(0); }
        else if (e.key === 'End') { e.preventDefault(); highlightIdx(visibleOptions.length - 1); }
        else if (e.key === 'Enter') {
          e.preventDefault();
          const opt = visibleOptions[activeIdx];
          if (opt) selectOption(opt.value);
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          closePanel(e.key === 'Escape');
        }
      }

      trigger.addEventListener('click', (e) => { e.stopPropagation(); openPanel(); });
      if (labelEl) {
        labelEl.addEventListener('click', (e) => {
          e.preventDefault();
          trigger.focus();
          openPanel();
        });
      }
      trigger.addEventListener('keydown', handleKeyNav);
      select.addEventListener('change', renderTrigger);
      select.form?.addEventListener('reset', () => setTimeout(renderTrigger, 10));

      const mo = new MutationObserver(() => renderTrigger());
      mo.observe(select, { childList: true, attributes: true, attributeFilter: ['aria-invalid', 'disabled'] });
      renderTrigger();
    });
  }

  /* ---------- Themed Date Picker & Range Presets ---------- */
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function parseIsoDate(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function toIsoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDisplayDate(str) {
    const d = parseIsoDate(str);
    if (!d) return '';
    return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }

  function enhanceDatePickers(root = document) {
    root.querySelectorAll('input[type="date"].form-control').forEach(input => {
      if (input.dataset.uiDateInit === '1') return;
      input.dataset.uiDateInit = '1';
      syncLabelOptionalMarker(input);

      const wrap = document.createElement('div');
      wrap.className = 'ui-datepicker';
      input.parentNode.insertBefore(wrap, input);

      input.classList.add('ui-native-hidden');
      input.tabIndex = -1;
      input.setAttribute('aria-hidden', 'true');
      wrap.appendChild(input);

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'ui-date-trigger';
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-expanded', 'false');
      const labelEl = input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`) : null;
      if (labelEl) {
        if (!labelEl.id) labelEl.id = uid('ui_dlbl');
        trigger.setAttribute('aria-labelledby', labelEl.id);
      }
      trigger.innerHTML = '<i class="fas fa-calendar-alt" aria-hidden="true"></i><span class="ui-date-text"></span>';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'ui-trailing-btn';
      clearBtn.setAttribute('aria-label', 'Clear date');
      clearBtn.innerHTML = '<i class="fas fa-times" aria-hidden="true"></i>';

      wrap.append(trigger, clearBtn);

      let calPanel = null;
      let viewDate = parseIsoDate(input.value) || new Date();

      input.focus = function () { trigger.focus(); };

      function syncDisplay() {
        const txt = trigger.querySelector('.ui-date-text');
        const formatted = formatDisplayDate(input.value);
        txt.textContent = formatted || 'Select date';
        txt.classList.toggle('is-placeholder', !formatted);
        clearBtn.hidden = !input.value || input.disabled;
        trigger.disabled = input.disabled;
        wrap.classList.toggle('is-invalid', input.getAttribute('aria-invalid') === 'true');
        wrap.classList.toggle('is-disabled', input.disabled);
      }

      function closeCal(restore = false) {
        if (!calPanel) return;
        calPanel.remove();
        calPanel = null;
        trigger.setAttribute('aria-expanded', 'false');
        if (activeFloating && activeFloating.trigger === trigger) activeFloating = null;
        if (restore) trigger.focus();
      }

      function pickIso(iso) {
        input.value = iso;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('blur', { bubbles: true }));
        syncDisplay();
        closeCal(true);
      }

      function renderCalendar() {
        if (!calPanel) return;
        const y = viewDate.getFullYear();
        const m = viewDate.getMonth();
        const firstDay = new Date(y, m, 1).getDay();
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        const minIso = input.getAttribute('min') || '';
        const maxIso = input.getAttribute('max') || '';
        const todayIso = toIsoDate(new Date());

        let daysHtml = '';
        for (let i = 0; i < firstDay; i++) daysHtml += '<span></span>';
        for (let d = 1; d <= daysInMonth; d++) {
          const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const outOfRange = (minIso && iso < minIso) || (maxIso && iso > maxIso);
          const isSel = input.value === iso;
          const isToday = iso === todayIso;
          daysHtml += `<button type="button" class="ui-cal-day${isSel ? ' is-selected' : ''}${isToday ? ' is-today' : ''}" data-iso="${iso}" ${outOfRange ? 'disabled' : ''}>${d}</button>`;
        }

        calPanel.innerHTML = `
          <div class="ui-cal-head">
            <button type="button" class="ui-cal-nav" data-cal-nav="-12" aria-label="Previous year">&laquo;</button>
            <button type="button" class="ui-cal-nav" data-cal-nav="-1" aria-label="Previous month">&lsaquo;</button>
            <span class="ui-cal-title">${MONTHS_FULL[m]} ${y}</span>
            <button type="button" class="ui-cal-nav" data-cal-nav="1" aria-label="Next month">&rsaquo;</button>
            <button type="button" class="ui-cal-nav" data-cal-nav="12" aria-label="Next year">&raquo;</button>
          </div>
          <div class="ui-cal-grid">
            <span class="ui-cal-dow">Su</span><span class="ui-cal-dow">Mo</span><span class="ui-cal-dow">Tu</span>
            <span class="ui-cal-dow">We</span><span class="ui-cal-dow">Th</span><span class="ui-cal-dow">Fr</span><span class="ui-cal-dow">Sa</span>
            ${daysHtml}
          </div>
          <div class="ui-cal-foot">
            <button type="button" class="btn btn-ghost btn-sm" data-cal-today ${maxIso && todayIso > maxIso ? 'disabled' : ''}>Today</button>
            <button type="button" class="btn btn-ghost btn-sm" data-cal-clear>Clear</button>
          </div>
        `;

        calPanel.querySelectorAll('[data-cal-nav]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            viewDate = new Date(y, m + Number(btn.dataset.calNav), 1);
            renderCalendar();
          });
        });

        calPanel.querySelectorAll('[data-iso]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            pickIso(btn.dataset.iso);
          });
        });

        calPanel.querySelector('[data-cal-today]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          pickIso(todayIso);
        });
        calPanel.querySelector('[data-cal-clear]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          pickIso('');
        });
      }

      function openCal() {
        if (input.disabled) return;
        if (calPanel) { closeCal(false); return; }
        closeActiveFloating();
        viewDate = parseIsoDate(input.value) || (input.id.toLowerCase().includes('dob') ? new Date(2002, 0, 1) : new Date());

        calPanel = document.createElement('div');
        calPanel.className = 'ui-cal-panel';
        calPanel.setAttribute('role', 'dialog');
        calPanel.setAttribute('aria-label', 'Choose date');
        document.body.appendChild(calPanel);
        renderCalendar();
        positionFloatingPanel(wrap, calPanel, 350);

        trigger.setAttribute('aria-expanded', 'true');
        activeFloating = {
          trigger,
          panel: calPanel,
          close: closeCal,
          reposition: () => positionFloatingPanel(wrap, calPanel, 350)
        };
        calPanel.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') closeCal(true);
        });
      }

      trigger.addEventListener('click', (e) => { e.stopPropagation(); openCal(); });
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pickIso('');
      });
      input.addEventListener('change', syncDisplay);
      input.form?.addEventListener('reset', () => setTimeout(syncDisplay, 10));

      const mo = new MutationObserver(syncDisplay);
      mo.observe(input, { attributes: true, attributeFilter: ['aria-invalid', 'disabled', 'min', 'max'] });
      syncDisplay();
    });
  }

  function initDateRangePresets(startEl, endEl, containerEl) {
    if (!startEl || !endEl || !containerEl) return;
    const presets = [
      { id: 'today', label: 'Today', days: 0 },
      { id: '7d', label: 'Last 7 days', days: 6 },
      { id: '30d', label: 'Last 30 days', days: 29 },
      { id: 'month', label: 'This month', days: 'month' }
    ];

    containerEl.className = 'ui-daterange-presets';
    containerEl.innerHTML = presets.map(p => `<button type="button" class="ui-preset-btn" data-preset="${p.id}">${p.label}</button>`).join('') +
      '<button type="button" class="ui-preset-btn" data-preset="clear">Clear dates</button>';

    containerEl.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const now = new Date();
        const endIso = toIsoDate(now);
        const type = btn.dataset.preset;
        containerEl.querySelectorAll('.ui-preset-btn').forEach(b => b.classList.remove('is-active'));

        if (type === 'clear') {
          startEl.value = '';
          endEl.value = '';
        } else {
          btn.classList.add('is-active');
          let start = new Date(now);
          if (type === 'month') start = new Date(now.getFullYear(), now.getMonth(), 1);
          else start.setDate(now.getDate() - (type === 'today' ? 0 : type === '7d' ? 6 : 29));
          startEl.value = toIsoDate(start);
          endEl.value = endIso;
        }
        startEl.dispatchEvent(new Event('change', { bubbles: true }));
        endEl.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
  }

  /* ---------- Blood Group Pill Chips ---------- */
  const SHORT_BLOOD_LABELS = {
    'Bombay Blood Group (hh)': 'Bombay (hh)',
    'Rh-null (Rare)': 'Rh-null'
  };

  function enhanceBloodChips(selectEl, { includeAll = false, allLabel = 'All Groups' } = {}) {
    if (!selectEl || selectEl.dataset.uiBloodInit === '1') return;
    selectEl.dataset.uiBloodInit = '1';
    selectEl.dataset.uiBloodChips = 'true';
    selectEl.classList.add('ui-native-hidden');
    selectEl.tabIndex = -1;
    selectEl.setAttribute('aria-hidden', 'true');

    const group = document.createElement('div');
    group.className = 'ui-blood-chips';
    group.setAttribute('role', 'group');
    const labelEl = selectEl.id ? document.querySelector(`label[for="${CSS.escape(selectEl.id)}"]`) : null;
    if (labelEl) {
      if (!labelEl.id) labelEl.id = uid('ui_blbl');
      group.setAttribute('aria-labelledby', labelEl.id);
    }

    const opts = Array.from(selectEl.options).filter(o => o.value !== '' || includeAll);
    group.innerHTML = opts.map(o => {
      const lbl = o.value === '' ? allLabel : (SHORT_BLOOD_LABELS[o.value] || o.value);
      return `<button type="button" class="ui-blood-chip" data-bg="${window.escapeHtml ? window.escapeHtml(o.value) : o.value}" aria-pressed="${selectEl.value === o.value ? 'true' : 'false'}">${window.escapeHtml ? window.escapeHtml(lbl) : lbl}</button>`;
    }).join('');

    selectEl.insertAdjacentElement('afterend', group);

    selectEl.focus = function () {
      const active = group.querySelector('[aria-pressed="true"]') || group.querySelector('.ui-blood-chip');
      active?.focus();
    };

    function sync() {
      const val = selectEl.value;
      group.querySelectorAll('.ui-blood-chip').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.bg === val));
      });
    }

    group.querySelectorAll('.ui-blood-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = (!includeAll && selectEl.value === btn.dataset.bg) ? '' : btn.dataset.bg;
        selectEl.value = next;
        sync();
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        selectEl.dispatchEvent(new Event('blur', { bubbles: true }));
      });
    });

    selectEl.addEventListener('change', sync);
    selectEl.form?.addEventListener('reset', () => setTimeout(sync, 10));
    sync();
  }

  /* ---------- Choice Controls (Segmented, Switch, Custom Checkbox) ---------- */
  function enhanceChoices(root = document) {
    root.querySelectorAll('select.form-select[data-ui-blood-chips="true"]').forEach(sel => {
      const hasAll = Boolean(sel.dataset.allLabel);
      enhanceBloodChips(sel, {
        includeAll: hasAll,
        allLabel: sel.dataset.allLabel || 'All Groups'
      });
    });

    root.querySelectorAll('.radio-group').forEach(rg => {
      if (rg.dataset.uiSegInit === '1') return;
      rg.dataset.uiSegInit = '1';
      rg.classList.add('ui-segmented');
      rg.querySelectorAll('.radio-label').forEach(lbl => lbl.classList.add('ui-seg-item'));
    });

    root.querySelectorAll('select.form-select[data-ui-segmented="true"]').forEach(select => {
      if (select.dataset.uiSegSelInit === '1') return;
      select.dataset.uiSegSelInit = '1';
      select.classList.add('ui-native-hidden');
      select.tabIndex = -1;
      select.setAttribute('aria-hidden', 'true');

      const bar = document.createElement('div');
      bar.className = 'ui-segmented';
      bar.setAttribute('role', 'radiogroup');
      Array.from(select.options).forEach(opt => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ui-seg-item';
        btn.setAttribute('role', 'radio');
        btn.dataset.val = opt.value;
        btn.textContent = opt.textContent.replace(/\s*\(.*?\)\s*/g, '');
        btn.setAttribute('aria-checked', String(select.value === opt.value));
        btn.classList.toggle('is-selected', select.value === opt.value);
        btn.addEventListener('click', () => {
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        bar.appendChild(btn);
      });

      select.insertAdjacentElement('afterend', bar);
      const sync = () => {
        bar.querySelectorAll('.ui-seg-item').forEach(b => {
          const on = b.dataset.val === select.value;
          b.setAttribute('aria-checked', String(on));
          b.classList.toggle('is-selected', on);
        });
      };
      select.addEventListener('change', sync);
      select.form?.addEventListener('reset', () => setTimeout(sync, 10));
    });
  }

  function renderCustomCheckboxMarkup({ id = '', className = '', datasetAttr = '', checked = false, ariaLabel = '' }) {
    return `
      <label class="ui-check-wrap">
        <input type="checkbox" ${id ? `id="${id}"` : ''} class="ui-check-input ${className}" ${datasetAttr} ${checked ? 'checked' : ''} ${ariaLabel ? `aria-label="${ariaLabel}"` : ''}>
        <span class="ui-check-box" aria-hidden="true">
          <svg viewBox="0 0 16 16"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"></polyline></svg>
        </span>
      </label>
    `;
  }

  /* ---------- Drag-and-Drop File Upload ---------- */
  function initDropzone(container, { accept = '.csv,image/*', maxMb = 5 } = {}) {
    if (!container) return;
    container.innerHTML = `
      <div class="ui-dropzone" tabindex="0" role="button" aria-label="Upload file">
        <input type="file" class="ui-native-hidden" accept="${accept}">
        <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i>
        <strong>Drop a file here or browse</strong>
        <span class="ui-hint">Accepted: ${accept} · Max ${maxMb} MB</span>
      </div>
      <div class="ui-dropzone-status"></div>
    `;
    const zone = container.querySelector('.ui-dropzone');
    const fileInput = container.querySelector('input[type="file"]');
    const status = container.querySelector('.ui-dropzone-status');

    function handleFile(file) {
      if (!file) return;
      zone.classList.remove('is-invalid');
      if (file.size > maxMb * 1024 * 1024) {
        zone.classList.add('is-invalid');
        status.innerHTML = `<div class="ui-error"><i class="fas fa-exclamation-circle" aria-hidden="true"></i><span>File exceeds ${maxMb} MB limit.</span></div>`;
        return;
      }
      const safeName = window.escapeHtml ? window.escapeHtml(file.name) : file.name;
      status.innerHTML = `
        <div class="ui-dropzone-preview">
          <span><i class="fas fa-file me-2" aria-hidden="true"></i><strong>${safeName}</strong> (${(file.size / 1024).toFixed(1)} KB)</span>
          <button type="button" class="btn btn-sm btn-ghost" data-rm-file aria-label="Remove file"><i class="fas fa-trash" aria-hidden="true"></i></button>
        </div>
        <div class="ui-dropzone-bar"><i style="width:100%"></i></div>
      `;
      status.querySelector('[data-rm-file]')?.addEventListener('click', () => {
        fileInput.value = '';
        status.innerHTML = '';
      });
    }

    zone.addEventListener('click', () => fileInput.click());
    zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    fileInput.addEventListener('change', () => handleFile(fileInput.files?.[0]));
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-dragover'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('is-dragover');
      handleFile(e.dataTransfer?.files?.[0]);
    });
  }

  /* ---------- Button Loading & Dirty Form Tracking ---------- */
  function setButtonLoading(btn, loading, loadingText = 'Saving...') {
    if (!btn) return;
    if (loading) {
      if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.innerHTML = `<span class="ui-btn-spinner" aria-hidden="true"></span><span>${loadingText}</span>`;
    } else {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      if (btn.dataset.origHtml) {
        btn.innerHTML = btn.dataset.origHtml;
        delete btn.dataset.origHtml;
      }
    }
  }

  function trackDirtyForm(form, statusEl = null) {
    if (!form || form.dataset.uiDirtyTracked === '1') return;
    form.dataset.uiDirtyTracked = '1';

    const setDirty = (dirty) => {
      form.dataset.uiDirty = dirty ? '1' : '0';
      if (statusEl) {
        statusEl.textContent = dirty ? 'Unsaved changes' : 'All changes saved';
      }
    };

    form.addEventListener('input', () => setDirty(true));
    form.addEventListener('change', () => setDirty(true));
    form.addEventListener('reset', () => setDirty(false));
    form.addEventListener('submit', () => setDirty(false));

    window.addEventListener('beforeunload', (e) => {
      if (form.dataset.uiDirty === '1') {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  function enhanceAll(root = document) {
    enhanceInputs(root);
    enhanceSelects(root);
    enhanceDatePickers(root);
    enhanceChoices(root);
  }

  window.UiControls = {
    enhanceAll,
    enhanceInputs,
    enhanceSelects,
    enhanceDatePickers,
    initDateRangePresets,
    enhanceBloodChips,
    enhanceChoices,
    renderCustomCheckboxMarkup,
    initDropzone,
    setButtonLoading,
    trackDirtyForm,
    evaluatePassword,
    closeActiveFloating
  };
})();
