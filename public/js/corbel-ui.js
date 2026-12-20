/* ====================================================================
   PU Blood Diary — Corbel Shared Runtime
   Theme & 4-palette switcher (Mono default), ambient mesh backdrop,
   Appearance popover, count-ups, and live Admin Overview charts.
   ==================================================================== */

(function () {
  const THEME_KEY = 'cb-theme';
  const PALETTE_KEY = 'cb-palette';
  const PALETTES = [
    { id: 'mono', label: 'Mono', sw: ['#121212', '#ffffff', '#e2e2de', '#a6a6a1'] },
    { id: 'pastel', label: 'Pastel', sw: ['#a9d2f1', '#a7e1ca', '#f1e08f', '#f6b4a3'] },
    { id: 'ocean', label: 'Ocean', sw: ['#173f5f', '#9fcbef', '#9fdce0', '#8fc6d6'] },
    { id: 'sage', label: 'Sage', sw: ['#234a3a', '#bfe0c4', '#ece2a8', '#e9c9a7'] }
  ];

  function getTheme() {
    try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }

  function getPalette() {
    try {
      const p = localStorage.getItem(PALETTE_KEY);
      return PALETTES.some(x => x.id === p) ? p : 'mono';
    } catch (e) {
      return 'mono';
    }
  }

  function applyThemePalette(theme, palette) {
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.setAttribute('data-palette', palette);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0b0b0b' : (palette === 'mono' ? '#efefed' : '#e6ecef'));
    }
    syncControls();
  }

  function setTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    applyThemePalette(next, getPalette());
  }

  function setPalette(palette) {
    const next = PALETTES.some(x => x.id === palette) ? palette : 'mono';
    try { localStorage.setItem(PALETTE_KEY, next); } catch (e) {}
    applyThemePalette(getTheme(), next);
  }

  function toggleTheme() {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }

  function syncControls() {
    const theme = getTheme();
    const palette = getPalette();

    document.querySelectorAll('[data-cb-theme-toggle]').forEach(btn => {
      const icon = btn.querySelector('i');
      if (icon) {
        icon.className = theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
      }
      btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('title', theme === 'dark' ? 'Light mode' : 'Dark mode');
    });

    document.querySelectorAll('[data-cb-set-theme]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.cbSetTheme === theme));
    });

    document.querySelectorAll('[data-cb-set-palette]').forEach(btn => {
      btn.setAttribute('aria-checked', String(btn.dataset.cbSetPalette === palette));
    });
  }

  function buildPaletteButtonsHtml() {
    return PALETTES.map(p => `
      <button type="button" class="cb-pal-opt" role="radio" aria-checked="false" data-cb-set-palette="${p.id}">
        <span class="cb-pal-swatch" aria-hidden="true">
          ${p.sw.map(c => `<i style="background:${c}"></i>`).join('')}
        </span>
        <span>${p.label}</span>
        <span class="cb-pal-check" aria-hidden="true"><i class="fas fa-check"></i></span>
      </button>
    `).join('');
  }

  function injectMesh() {
    if (document.querySelector('.cb-mesh')) return;
    const mesh = document.createElement('div');
    mesh.className = 'cb-mesh';
    mesh.setAttribute('aria-hidden', 'true');
    mesh.innerHTML = '<i></i><i></i><i></i>';
    document.body.prepend(mesh);
  }

  function injectAppearancePopover() {
    if (document.getElementById('cbAppearancePopover')) return;
    const pop = document.createElement('div');
    pop.id = 'cbAppearancePopover';
    pop.className = 'cb-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Appearance settings');
    pop.innerHTML = `
      <div class="cb-pop-head">
        <strong>Appearance</strong>
        <button type="button" class="cb-icon-btn" style="width:30px;height:30px;font-size:12px;" data-cb-close-pop aria-label="Close appearance menu">
          <i class="fas fa-times" aria-hidden="true"></i>
        </button>
      </div>
      <div class="cb-pop-section">
        <span class="cb-pop-label">Theme</span>
        <div class="cb-theme-seg" role="group" aria-label="Theme">
          <button type="button" data-cb-set-theme="light" aria-pressed="true"><i class="fas fa-sun" aria-hidden="true"></i> Light</button>
          <button type="button" data-cb-set-theme="dark" aria-pressed="false"><i class="fas fa-moon" aria-hidden="true"></i> Dark</button>
        </div>
      </div>
      <div class="cb-pop-section">
        <span class="cb-pop-label">Colour Palette</span>
        <div class="cb-palette-grid" role="radiogroup" aria-label="Colour palette">
          ${buildPaletteButtonsHtml()}
        </div>
      </div>
    `;
    document.body.appendChild(pop);
  }

  function closePopover() {
    const pop = document.getElementById('cbAppearancePopover');
    if (pop) pop.classList.remove('open');
    document.querySelectorAll('[data-cb-palette-trigger]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
  }

  function hydrateInlinePickers() {
    document.querySelectorAll('[data-cb-inline-palettes]').forEach(el => {
      el.innerHTML = buildPaletteButtonsHtml();
    });
  }

  function animateCount(el, target, suffix = '', duration = 750) {
    if (!el) return;
    if (el._cbRafId) {
      cancelAnimationFrame(el._cbRafId);
      el._cbRafId = null;
    }
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || target === 0) {
      el.textContent = Math.round(target).toLocaleString('en-US') + suffix;
      return;
    }
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(target * eased);
      el.textContent = val.toLocaleString('en-US') + suffix;
      if (t < 1) {
        el._cbRafId = requestAnimationFrame(tick);
      } else {
        el._cbRafId = null;
      }
    }
    el._cbRafId = requestAnimationFrame(tick);
  }

  function renderGauge(pctVal) {
    const svg = document.getElementById('cbGaugeSvg');
    const txt = document.getElementById('cbGaugeScore');
    if (!svg || !txt) return;
    const score = Math.max(0, Math.min(100, Math.round(pctVal)));
    animateCount(txt, score, '%', 900);

    const TICKS = 31;
    const litCount = Math.round((score / 100) * (TICKS - 1));
    let ticksHtml = '';
    for (let i = 0; i < TICKS; i++) {
      const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
      const r1 = 104;
      const r2 = i % 5 === 0 ? 113 : 109;
      const x1 = 120 + r1 * Math.cos(a);
      const y1 = 125 - r1 * Math.sin(a);
      const x2 = 120 + r2 * Math.cos(a);
      const y2 = 125 - r2 * Math.sin(a);
      ticksHtml += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="opacity:${i <= litCount ? 0.85 : 0.14}" />`;
    }

    const arcLen = Math.PI * 90;
    const dashOffset = arcLen * (1 - score / 100);
    const angle = Math.PI - (score / 100) * Math.PI;
    const kx = 120 + 90 * Math.cos(angle);
    const ky = 125 - 90 * Math.sin(angle);

    svg.innerHTML = `
      <g>${ticksHtml}</g>
      <path d="M30 125 A90 90 0 0 1 210 125" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="16" stroke-linecap="round" />
      <path d="M30 125 A90 90 0 0 1 210 125" fill="none" stroke="var(--cb-c1)" stroke-width="16" stroke-linecap="round"
        stroke-dasharray="${arcLen.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"
        style="transition: stroke-dashoffset 0.9s cubic-bezier(0.16,1,0.3,1);" />
      <circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="10" fill="var(--cb-ocean)" stroke="var(--cb-c1)" stroke-width="3" />
      <circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="4" fill="var(--cb-c1)" />
    `;
  }

  function renderBloodGroupBars(byBloodGroup, total) {
    const wrap = document.getElementById('cbBloodBars');
    if (!wrap) return;
    const groups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Rare'];
    const counts = {};
    groups.forEach(g => { counts[g] = 0; });

    Object.entries(byBloodGroup || {}).forEach(([bg, n]) => {
      if (Object.prototype.hasOwnProperty.call(counts, bg) && bg !== 'Rare') {
        counts[bg] += n;
      } else if (bg) {
        counts.Rare += n;
      }
    });

    const max = Math.max(1, ...groups.map(g => counts[g]));
    let peak = groups[0];
    groups.forEach(g => { if (counts[g] > counts[peak]) peak = g; });

    wrap.style.setProperty('--cols', String(groups.length));
    wrap.innerHTML = groups.map(g => {
      const val = counts[g];
      const hPct = val === 0 ? 4 : Math.max(10, Math.round((val / max) * 100));
      const isActive = val > 0 && g === peak;
      return `
        <button type="button" class="cb-bar-col ${isActive ? 'active' : ''}" data-group="${g}" aria-label="${g}: ${val} donors">
          <span class="cb-bar-val">${val}</span>
          <span class="cb-bar-track">
            <span class="cb-bar-fill" style="height:${hPct}%"></span>
          </span>
          <span class="cb-bar-lbl">${g}</span>
        </button>
      `;
    }).join('');

    const sub = document.getElementById('cbBloodBarsSub');
    if (sub) {
      const topGroups = groups.filter(g => counts[g] === max && max > 0);
      const peakText = topGroups.length ? `${topGroups.join(', ')} (${max})` : '—';
      sub.textContent = `${total} donors across ${groups.filter(g => counts[g] > 0).length} groups · Largest: ${peakText}`;
    }

    wrap.querySelectorAll('.cb-bar-col').forEach(btn => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('.cb-bar-col').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const g = btn.dataset.group;
        if (sub) {
          const share = total ? Math.round((counts[g] / total) * 100) : 0;
          sub.textContent = `${g}: ${counts[g]} registered donors (${share}% of directory)`;
        }
      });
    });
  }

  function renderEligibilityDonut(eligible, waiting, rare) {
    const svg = document.getElementById('cbDonutSvg');
    const legend = document.getElementById('cbDonutLegend');
    const centerVal = document.getElementById('cbDonutPct');
    const centerLbl = document.getElementById('cbDonutLbl');
    if (!svg || !legend) return;

    const total = Math.max(1, eligible + waiting);
    const parts = [
      { label: 'Eligible Now', value: eligible, color: 'var(--cb-c1)' },
      { label: 'Waiting', value: waiting, color: 'var(--cb-c2)' },
      { label: 'Rare / Neg', value: rare, color: 'var(--cb-c3)' }
    ];
    const segSum = Math.max(1, eligible + waiting + rare);
    const r = 60;
    const C = 2 * Math.PI * r;
    let offset = 0;

    svg.innerHTML = `<circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--cb-well)" stroke-width="20" />` +
      parts.map(p => {
        const len = (p.value / segSum) * C;
        const gap = Math.min(4, len * 0.1);
        const dash = Math.max(0, len - gap);
        const html = `<circle cx="80" cy="80" r="${r}" fill="none" stroke="${p.color}" stroke-width="20"
          stroke-dasharray="${dash.toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}"
          transform="rotate(-90 80 80)" />`;
        offset += len;
        return html;
      }).join('');

    legend.innerHTML = parts.map(p => `
      <li>
        <i style="background:${p.color}"></i>
        <span>${p.label}</span>
        <b>${p.value.toLocaleString('en-US')}</b>
      </li>
    `).join('');

    if (centerVal) centerVal.textContent = `${Math.round((eligible / total) * 100)}%`;
    if (centerLbl) centerLbl.textContent = 'Eligible';
  }

  function renderTopDepts(byDepartment) {
    const list = document.getElementById('cbTopDepts');
    if (!list) return;
    const counts = {};
    Object.entries(byDepartment || {}).forEach(([raw, n]) => {
      const dept = raw.replace(/^Department of\s+/i, '');
      counts[dept] = (counts[dept] || 0) + n;
    });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = top.length ? top[0][1] : 1;

    if (!top.length) {
      list.innerHTML = '<p class="cb-faint" style="font-size:13px;">No department data yet.</p>';
      return;
    }

    list.innerHTML = top.map(([name, count]) => {
      const safeName = window.escapeHtml ? window.escapeHtml(name) : name;
      return `
        <div class="cb-meter-item">
          <div class="cb-meter-top">
            <span title="${safeName}">${safeName}</span>
            <b>${count}</b>
          </div>
          <div class="cb-meter-track">
            <div class="cb-meter-fill" style="width:${Math.max(6, Math.round((count / max) * 100))}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  function setOverviewError(message) {
    const errEl = document.getElementById('cbOverviewErrorBanner');
    if (!errEl) return;
    if (!message) {
      errEl.style.display = 'none';
      errEl.innerHTML = '';
      return;
    }
    const safeMsg = window.escapeHtml ? window.escapeHtml(message) : message;
    errEl.style.display = 'flex';
    errEl.innerHTML = `
      <div><i class="fas fa-exclamation-triangle text-danger me-2" aria-hidden="true"></i>${safeMsg}</div>
      <button type="button" id="retryOverviewBtn" class="btn btn-sm btn-outline-red"><i class="fas fa-redo" aria-hidden="true"></i> Retry</button>
    `;
    document.getElementById('retryOverviewBtn')?.addEventListener('click', refreshAdminOverview);
  }

  async function refreshAdminOverview() {
    if (!document.getElementById('cbAdminOverview')) return;
    setOverviewError('');
    try {
      const res = await fetch('/api/admin/stats', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.success || !data.stats) throw new Error('Invalid stats response');

      const s = data.stats;
      const byBg = s.byBloodGroup || {};
      const rare = Object.entries(byBg)
        .filter(([bg]) => /Bombay|Rh-null/i.test(bg) || /(A-|B-|AB-|O-)/.test(bg))
        .reduce((acc, [, n]) => acc + n, 0);
      const activeGroups = Object.values(byBg).filter(n => n > 0).length;
      const eligPct = s.total ? Math.round((s.eligibleNow / s.total) * 100) : 0;

      animateCount(document.getElementById('kpiTotalDonors'), s.total);
      animateCount(document.getElementById('kpiEligibleDonors'), s.eligibleNow);
      animateCount(document.getElementById('kpiWaitingDonors'), s.newRegistrations);
      animateCount(document.getElementById('kpiActiveGroups'), activeGroups);

      const waitingMeta = document.getElementById('kpiNewMeta');
      if (waitingMeta) {
        waitingMeta.textContent = `${s.waitingNow} in recovery · ${s.pendingCount} pending`;
      }

      const eligRingPct = document.getElementById('kpiEligRingPct');
      const eligRingArc = document.getElementById('kpiEligRingArc');
      if (eligRingPct) eligRingPct.textContent = `${eligPct}%`;
      if (eligRingArc) {
        const c = 2 * Math.PI * 17;
        eligRingArc.setAttribute('stroke-dasharray', `${c.toFixed(1)}`);
        eligRingArc.setAttribute('stroke-dashoffset', `${(c * (1 - eligPct / 100)).toFixed(1)}`);
      }

      const noteHead = document.getElementById('cbGaugeHeadline');
      const noteBody = document.getElementById('cbGaugeDesc');
      if (noteHead && noteBody) {
        if (s.total === 0) {
          noteHead.textContent = 'No registered donors yet';
          noteBody.textContent = 'Register or import donors to see readiness metrics.';
        } else if (eligPct >= 75) {
          noteHead.textContent = 'Strong donor readiness';
          noteBody.textContent = `${s.eligibleNow} of ${s.total} registered donors are past the recovery window and ready to respond.`;
        } else if (eligPct >= 50) {
          noteHead.textContent = 'Moderate readiness';
          noteBody.textContent = `${s.waitingNow} donors are still within the recovery period. Consider promoting new registrations.`;
        } else {
          noteHead.textContent = 'Needs replenishment';
          noteBody.textContent = `Under half of registered donors are currently eligible. Organize an NSS drive to boost coverage.`;
        }
      }

      renderGauge(eligPct);
      renderBloodGroupBars(byBg, s.total);
      renderEligibilityDonut(s.eligibleNow, s.waitingNow, rare);
      renderTopDepts(s.byDepartment || {});
    } catch (e) {
      console.warn('[CorbelUI] Could not refresh overview metrics:', e);
      setOverviewError('Could not load live overview statistics.');
    }
  }

  window.CorbelUI = {
    getTheme,
    getPalette,
    setTheme,
    setPalette,
    toggleTheme,
    refreshAdminOverview
  };
  window.refreshAdminOverview = refreshAdminOverview;

  applyThemePalette(getTheme(), getPalette());

  document.addEventListener('DOMContentLoaded', () => {
    injectMesh();
    injectAppearancePopover();
    hydrateInlinePickers();
    syncControls();

    document.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-cb-theme-toggle]');
      if (toggleBtn) { toggleTheme(); return; }

      const setThemeBtn = e.target.closest('[data-cb-set-theme]');
      if (setThemeBtn) { setTheme(setThemeBtn.dataset.cbSetTheme); return; }

      const setPalBtn = e.target.closest('[data-cb-set-palette]');
      if (setPalBtn) { setPalette(setPalBtn.dataset.cbSetPalette); return; }

      const palTrigger = e.target.closest('[data-cb-palette-trigger]');
      if (palTrigger) {
        const pop = document.getElementById('cbAppearancePopover');
        if (!pop) return;
        const open = pop.classList.toggle('open');
        palTrigger.setAttribute('aria-expanded', String(open));
        return;
      }

      if (e.target.closest('[data-cb-close-pop]')) { closePopover(); return; }

      const pop = document.getElementById('cbAppearancePopover');
      if (pop && pop.classList.contains('open') && !e.target.closest('#cbAppearancePopover')) {
        closePopover();
      }
    });

    document.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'globalModalBackdrop' && typeof window.closeModal === 'function') {
        window.closeModal();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePopover();
        if (typeof window.closeModal === 'function') window.closeModal();
      }
    });

    if (document.getElementById('cbAdminOverview')) {
      setTimeout(refreshAdminOverview, 150);
    }
  });
})();
