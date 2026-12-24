import { auth, initFirebase, normalizeLocalhostUrl, onAuthStateChanged, signOut } from './firebase.js';
import {
  attachCloudListeners, clearCheckinsFromCloud, ensureSignedIn, exportFullJson,
  exportTransactionsCsv, saveUserSettingsToCloud, seedStarterPackForUser
} from './cloud.js';
import { flameSvg, iconSvg } from './icons.js';
import {
  applyHashToState, navigateTo, registerRenderer, resolveEffectiveTheme, state, syncHashFromState
} from './state.js';
import { TODAY_STR, YEAR, addDays, dayStat, escapeHtml, getGreetingByHour, got, isDue, isReducedMotion, perfectDayStats } from './utils.js';
import { confirmAction, dismissConfirmModalIfOpen, initConfetti, showToast, startReminderLoop } from './ui/feedback.js';
import { bindGlassInteractions, initAppleGlassFilters } from './ui/glassEffect.js';
import { refreshAllSegmentPills } from './ui/segmentedBar.js';
import { renderTodayTabView } from './views/todayView.js';
import { renderGoalsTabView } from './views/goalsView.js';
import { renderFinanceTabView } from './views/financeView.js';
import { renderJourneyTabView, stopYearReplay } from './views/journeyView.js';
import {
  addOneMinuteTimer, closeDynamicModal, closeHabitModal, closeSettingsModal, closeTimerModal,
  completeTimerHabit, openAnnualBillModal, openAporteModal, openGoalModal, openHabitModal,
  openJournalModal, openMemoryLightbox, openMemoryModal, openPlannerModal, openQuickAddSheet,
  openRemindersModal, openSettingsModal, openTimerModal, openTransactionModal, openYearPlanModal,
  resetTimer, toggleTimerRunning
} from './modals/modals.js';
import { handleModalTabTrap } from './utils.js';
import { mutateHabitValue, toggleHabit } from './cloud.js';

normalizeLocalhostUrl();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// Initial deep link & confetti
applyHashToState();
initConfetti();

// PWA install prompt
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  document.getElementById('btn-pwa-install')?.classList.remove('hidden');
});

// React to OS color-scheme changes when theme === 'system'
window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
  if (state.theme === 'system') renderAll();
});

window.addEventListener('hashchange', () => {
  if (applyHashToState()) renderAll();
});

// Callbacks bundle passed into views & Quick-Add
const callbacks = {
  openHabitModal,
  openGoalModal,
  openAporteModal,
  openTransactionModal,
  openAnnualBillModal,
  openPlannerModal,
  openJournalModal,
  openMemoryModal,
  openMemoryLightbox,
  openYearPlanModal,
  openRemindersModal,
  openTimerModal
};

// =========================================================================
// THEME & ACCESSIBILITY APPLICATION
// =========================================================================
function applyThemeAndPrefs() {
  const effective = resolveEffectiveTheme();
  const isLight = effective === 'light';
  document.body.classList.toggle('hl-light', isLight);
  document.getElementById('app').classList.toggle('hl-light', isLight);
  document.body.classList.toggle('hl-reduce-transparency', Boolean(state.reduceTransparency));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isLight ? '#F6F4F0' : '#17171B');

  const topThemeBtn = document.getElementById('topbar-theme-btn');
  if (topThemeBtn) {
    topThemeBtn.innerHTML = !isLight ? iconSvg('sun', 'w-4 h-4') : iconSvg('moon', 'w-4 h-4');
    topThemeBtn.setAttribute('aria-label', isLight ? 'Mudar para modo escuro' : 'Mudar para modo claro');
  }

  // Settings theme segmented buttons
  ['dark', 'light', 'system'].forEach((t) => {
    const b = document.getElementById(`btn-theme-${t}`);
    if (!b) return;
    const on = state.theme === t;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.style.backgroundColor = on ? 'var(--hl-pill-active-bg)' : 'transparent';
    b.style.color = on ? 'var(--hl-pill-active-text)' : 'var(--hl-text-muted)';
  });

  const rtToggle = document.getElementById('toggle-reduce-transparency');
  if (rtToggle) rtToggle.checked = Boolean(state.reduceTransparency);
}

// =========================================================================
// TOP BAR & FLOATING LIQUID GLASS DOCK
// =========================================================================
let dockMounted = false;
let dockMorphTimer = null;
let dockSuppressClick = false;

function bindDockLensing(nav) {
  const allDockButtons = () => Array.from(nav.querySelectorAll('button.liquid-tab, #dock-new-btn'));
  const tabButtons = () => Array.from(nav.querySelectorAll('button[data-tab]'));
  const getPill = () => nav.querySelector('#liquid-dock-pill');

  let rafId = null;
  let lastPointer = null;

  let activePointerId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let vx = 0;
  let isScrubbing = false;
  let hoveredTabBtn = null;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  const applyProximity = (x, maxGain = 0.13, maxLift = 3.2) => {
    const rect = nav.getBoundingClientRect();
    const sigma2 = 2 * 64 * 64;
    for (const btn of allDockButtons()) {
      const bRect = btn.getBoundingClientRect();
      const center = bRect.left + bRect.width / 2 - rect.left;
      const dist = x - center;
      const influence = Math.exp(-(dist * dist) / sigma2);
      const gain = btn.id === 'dock-new-btn' ? maxGain * 0.72 : maxGain;
      btn.style.setProperty('--lens-scale', (1 + influence * gain).toFixed(3));
      btn.style.setProperty('--lens-lift', `${(-influence * maxLift).toFixed(2)}px`);
    }
  };

  const clearScrubTargets = () => {
    for (const btn of tabButtons()) btn.classList.remove('is-scrub-target');
    hoveredTabBtn = null;
  };

  const resetLens = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    lastPointer = null;
    nav.style.setProperty('--lens-active', '0');
    for (const btn of allDockButtons()) {
      btn.style.setProperty('--lens-scale', '1');
      btn.style.setProperty('--lens-lift', '0px');
    }
  };

  const applyHoverLens = () => {
    rafId = null;
    if (!lastPointer || isReducedMotion() || isScrubbing) return;
    const rect = nav.getBoundingClientRect();
    const x = clamp(lastPointer.clientX - rect.left, 0, rect.width);
    const y = clamp(lastPointer.clientY - rect.top, 0, rect.height);
    nav.style.setProperty('--lens-x', `${x.toFixed(1)}px`);
    nav.style.setProperty('--lens-y', `${y.toFixed(1)}px`);
    nav.style.setProperty('--lens-active', '1');
    applyProximity(x, 0.13, 3.2);
  };

  const findNearestTab = (localX) => {
    const rect = nav.getBoundingClientRect();
    let best = null;
    let bestDist = Infinity;
    for (const btn of tabButtons()) {
      const bRect = btn.getBoundingClientRect();
      const center = bRect.left + bRect.width / 2 - rect.left;
      const d = Math.abs(localX - center);
      if (d < bestDist) {
        bestDist = d;
        best = btn;
      }
    }
    return best;
  };

  const updateScrubPosition = (clientX, clientY) => {
    const pill = getPill();
    const rect = nav.getBoundingClientRect();
    if (!pill || !rect.width) return;

    const pad = 16;
    const localX = clamp(clientX - rect.left, pad, rect.width - pad);
    const localY = clamp(clientY - rect.top, 0, rect.height);

    const nearest = findNearestTab(localX);
    if (!nearest) return;

    if (nearest !== hoveredTabBtn) {
      if (hoveredTabBtn) hoveredTabBtn.classList.remove('is-scrub-target');
      nearest.classList.add('is-scrub-target');
      hoveredTabBtn = nearest;
    }

    const lensW = nearest.offsetWidth + 10;
    const lensH = nearest.offsetHeight + 8;
    const pillLeft = clamp(localX - lensW / 2, 4, rect.width - lensW - 4);
    const pillTop = nearest.offsetTop - 4;

    const reduced = isReducedMotion();
    const sx = reduced ? 1 : 1 + Math.min(0.11, Math.abs(vx) * 0.018);
    const sy = reduced ? 1 : 1 - Math.min(0.05, Math.abs(vx) * 0.008);

    pill.style.width = `${lensW}px`;
    pill.style.height = `${lensH}px`;
    pill.style.transform = `translate3d(${pillLeft.toFixed(1)}px, ${pillTop.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;

    if (!reduced) {
      nav.style.setProperty('--lens-x', `${localX.toFixed(1)}px`);
      nav.style.setProperty('--lens-y', `${localY.toFixed(1)}px`);
      nav.style.setProperty('--lens-active', '1');
      applyProximity(localX, 0.14, 0);
    }
  };

  const finishScrub = (commit) => {
    const wasScrubbing = isScrubbing;
    const targetTab = hoveredTabBtn?.dataset?.tab || null;
    const pid = activePointerId;

    if (pid !== null) {
      try {
        if (nav.hasPointerCapture && nav.hasPointerCapture(pid)) {
          nav.releasePointerCapture(pid);
        }
      } catch {
        // ignore release error
      }
    }

    activePointerId = null;
    isScrubbing = false;
    vx = 0;

    if (wasScrubbing) {
      const pill = getPill();
      nav.classList.remove('is-scrubbing');
      if (pill) pill.classList.remove('is-scrubbing');
      clearScrubTargets();
      resetLens();

      if (commit && targetTab && targetTab !== state.tab) {
        stopYearReplay();
        navigateTo(targetTab);
      } else {
        updateDockPill(true);
      }
      setTimeout(() => { dockSuppressClick = false; }, 60);
    } else {
      resetLens();
    }
  };

  nav.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('#dock-new-btn')) return;
    const originTab = e.target.closest('button[data-tab]');
    if (!originTab) return;

    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastTime = performance.now();
    vx = 0;
    isScrubbing = false;
    hoveredTabBtn = originTab;

    if (!isReducedMotion() && e.pointerType === 'touch') {
      const rect = nav.getBoundingClientRect();
      nav.style.setProperty('--lens-x', `${clamp(e.clientX - rect.left, 0, rect.width).toFixed(1)}px`);
      nav.style.setProperty('--lens-y', `${clamp(e.clientY - rect.top, 0, rect.height).toFixed(1)}px`);
      nav.style.setProperty('--lens-active', '1');
    }
  });

  nav.addEventListener('pointermove', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      const now = performance.now();
      const dt = Math.max(8, now - lastTime);
      const dx = e.clientX - lastX;
      vx = vx * 0.65 + (dx / dt) * 16 * 0.35;
      lastX = e.clientX;
      lastTime = now;

      if (!isScrubbing && Math.hypot(e.clientX - startX, e.clientY - startY) >= 4) {
        isScrubbing = true;
        dockSuppressClick = true;
        const pill = getPill();
        if (dockMorphTimer) { clearTimeout(dockMorphTimer); dockMorphTimer = null; }
        nav.classList.add('is-scrubbing');
        if (pill) {
          pill.classList.remove('is-morphing');
          pill.classList.add('is-ready', 'is-scrubbing');
        }
        try {
          nav.setPointerCapture(e.pointerId);
        } catch {
          // ignore capture error
        }
      }

      if (isScrubbing) {
        e.preventDefault();
        updateScrubPosition(e.clientX, e.clientY);
      }
      return;
    }

    if (e.pointerType === 'touch' || isReducedMotion()) return;
    lastPointer = { clientX: e.clientX, clientY: e.clientY };
    if (!rafId) rafId = requestAnimationFrame(applyHoverLens);
  });

  nav.addEventListener('pointerup', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      finishScrub(true);
    } else if (e.pointerType === 'touch') {
      resetLens();
    }
  });

  nav.addEventListener('pointercancel', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      finishScrub(false);
    } else {
      resetLens();
    }
  });

  nav.addEventListener('pointerleave', () => {
    if (!isScrubbing) resetLens();
  });
}

function updateDockPill(animate = true) {
  const nav = document.getElementById('main-tabs');
  const pill = document.getElementById('liquid-dock-pill');
  if (!nav || !pill || nav.classList.contains('is-scrubbing')) return;
  const activeBtn = nav.querySelector(`button[data-tab="${state.tab}"]`);
  if (!activeBtn) return;

  const prevTransform = pill.style.transform;
  const nextTransform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;

  if (!animate) pill.classList.remove('is-ready');
  pill.style.width = `${activeBtn.offsetWidth}px`;
  pill.style.height = `${activeBtn.offsetHeight}px`;
  pill.style.transform = nextTransform;

  if (!animate) {
    pill.style.opacity = '1';
    requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add('is-ready')));
  } else {
    pill.classList.add('is-ready');
    if (!isReducedMotion() && prevTransform && prevTransform !== nextTransform) {
      if (dockMorphTimer) clearTimeout(dockMorphTimer);
      pill.classList.add('is-morphing');
      dockMorphTimer = setTimeout(() => {
        pill.classList.remove('is-morphing');
        dockMorphTimer = null;
      }, 260);
    }
  }
}

window.addEventListener('resize', () => {
  updateDockPill(false);
  refreshAllSegmentPills();
});

function renderAuthBanner() {
  const banner = document.getElementById('auth-banner');
  if (!state.user && (state.showPopupFallback || state.popupFallbackMsg)) {
    const standaloneUrl = window.location.href;
    banner.classList.remove('hidden');
    banner.innerHTML = `
      <div class="hl-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm" style="border-color: rgba(250,204,72,0.38);">
        <span style="color: var(--hl-text);">${escapeHtml(state.popupFallbackMsg || 'Para entrar com sua conta Google e salvar seu progresso, abra o Ritma em uma aba do navegador.')}</span>
        <a href="${escapeHtml(standaloneUrl)}" target="_blank" rel="noopener noreferrer" class="liquid-btn-lime !min-h-[34px] !text-xs">
          Abrir no navegador
        </a>
      </div>
    `;
  } else {
    banner.classList.add('hidden');
    banner.innerHTML = '';
  }
}

function renderTopBarAndDock() {
  const tabs = [
    { id: 'today',   label: 'Hoje',     icon: 'calendar' },
    { id: 'goals',   label: 'Metas',    icon: 'target' },
    { id: 'finance', label: 'Finanças', icon: 'wallet' },
    { id: 'journey', label: 'Jornada',  icon: 'compass' }
  ];

  const nav = document.getElementById('main-tabs');
  if (!dockMounted) {
    const renderTabBtn = (t) => `
      <button type="button" data-tab="${t.id}" class="liquid-tab" aria-current="false">
        ${iconSvg(t.icon, 'w-4 h-4 shrink-0')}
        <span>${t.label}</span>
      </button>
    `;
    const centerAddBtn = `
      <button type="button" id="dock-new-btn" class="liquid-dock-add" title="Adição rápida (N)" aria-label="Adição rápida">
        ${iconSvg('plus', 'w-5 h-5')}
      </button>
    `;
    nav.innerHTML =
      `<span class="liquid-dock-refract" aria-hidden="true"></span>` +
      `<span class="liquid-dock-backdrop" aria-hidden="true"></span>` +
      `<span class="liquid-dock-caustic" aria-hidden="true"></span>` +
      `<span id="liquid-dock-pill" class="liquid-dock-pill" aria-hidden="true"></span>` +
      [renderTabBtn(tabs[0]), renderTabBtn(tabs[1]), centerAddBtn, renderTabBtn(tabs[2]), renderTabBtn(tabs[3])].join('');

    nav.querySelectorAll('button[data-tab]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (dockSuppressClick) {
          e.preventDefault();
          return;
        }
        if (state.tab === btn.dataset.tab) return;
        stopYearReplay();
        navigateTo(btn.dataset.tab);
      });
    });
    nav.querySelector('#dock-new-btn').addEventListener('click', () => openQuickAddSheet(callbacks));
    bindDockLensing(nav);
    dockMounted = true;
  }

  nav.querySelectorAll('button[data-tab]').forEach((btn) => {
    const active = state.tab === btn.dataset.tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-current', active ? 'page' : 'false');
    const svg = btn.querySelector('svg');
    if (svg) svg.setAttribute('stroke-width', active ? '2.4' : '2');
  });

  const pill = document.getElementById('liquid-dock-pill');
  updateDockPill(pill && pill.classList.contains('is-ready'));

  // Progress & Streak pills
  const st = dayStat(state.habits, state.log, TODAY_STR);
  const pct = st.due > 0 ? st.done / st.due : 0;
  const r = 7, circ = 2 * Math.PI * r, offset = circ * (1 - pct);
  document.getElementById('topbar-progress').innerHTML = `
    <svg class="w-4 h-4 -rotate-90" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="${r}" fill="none" stroke="rgba(139,147,162,0.25)" stroke-width="2.6"></circle>
      <circle cx="10" cy="10" r="${r}" fill="none" stroke="${st.perfect ? '#A3E635' : '#FACC48'}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
    </svg>
    <span><strong>${st.done}/${st.due}</strong> <span style="color:var(--hl-text-muted)">hoje</span></span>
  `;

  const pStats = perfectDayStats(state.habits, state.log, TODAY_STR);
  document.getElementById('topbar-streak').innerHTML = `
    <span style="color: #FB923C;">${flameSvg('w-3.5 h-3.5')}</span>
    <span>${pStats.activeStreak} <span class="font-normal" style="color:var(--hl-text-muted)">dias</span></span>
  `;

  // Reminder count badge
  const activeRems = state.reminders.filter((x) => x.active).length;
  const remBadge = document.getElementById('reminders-badge');
  if (remBadge) {
    remBadge.textContent = String(activeRems);
    remBadge.classList.toggle('hidden', activeRems === 0);
  }

  // Auth slot
  const authSlot = document.getElementById('topbar-auth');
  if (state.user) {
    const initial = (state.user.displayName || state.user.email || 'U')[0].toUpperCase();
    authSlot.innerHTML = state.user.photoURL
      ? `<button type="button" id="avatar-btn" class="w-10 h-10 rounded-full overflow-hidden border shrink-0" style="border-color: var(--lg-border-strong);" aria-label="Abrir configurações da conta" title="${escapeHtml(state.user.email || '')}">
           <img src="${escapeHtml(state.user.photoURL)}" alt="Conta" class="w-full h-full object-cover" referrerpolicy="no-referrer" />
         </button>`
      : `<button type="button" id="avatar-btn" class="w-10 h-10 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0" style="background: #A3E635; color: #0f1115;" aria-label="Abrir configurações da conta">${escapeHtml(initial)}</button>`;
    authSlot.querySelector('#avatar-btn').addEventListener('click', openSettingsModal);
  } else {
    authSlot.innerHTML = `<button type="button" id="topbar-signin-btn" class="liquid-btn-lime !min-h-[38px] !px-3.5 !text-xs">Entrar</button>`;
    authSlot.querySelector('#topbar-signin-btn').addEventListener('click', () => ensureSignedIn());
  }

  // Footer & settings labels
  const dot = document.getElementById('footer-dot');
  const note = document.getElementById('footer-mode-note');
  const acctLabel = document.getElementById('settings-account-label');
  const signOutBtn = document.getElementById('btn-sign-out');
  if (state.user) {
    dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
    note.textContent = `Sincronizado · ${state.user.email || 'Conta conectada'}`;
    acctLabel.textContent = `Conectado como ${state.user.email || state.user.displayName}`;
    signOutBtn.classList.remove('hidden');
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    note.textContent = 'Modo demonstração · Entre com Google para salvar seus dados na nuvem';
    acctLabel.textContent = 'Entre com Google para sincronizar hábitos, metas, finanças e memórias.';
    signOutBtn.classList.add('hidden');
  }

  renderAuthBanner();
}

function renderAll() {
  const preserveScroll = state._preserveScrollOnRender !== false;
  state._preserveScrollOnRender = true;
  const savedX = window.scrollX;
  const savedY = window.scrollY;

  syncHashFromState();
  applyThemeAndPrefs();
  renderTopBarAndDock();

  const main = document.getElementById('main-content');
  const prevMinH = preserveScroll ? main.offsetHeight : 0;
  if (prevMinH > 0) main.style.minHeight = `${prevMinH}px`;

  if (state.tab === 'today') renderTodayTabView(main, callbacks);
  else if (state.tab === 'goals') renderGoalsTabView(main, callbacks);
  else if (state.tab === 'finance') renderFinanceTabView(main, callbacks);
  else if (state.tab === 'journey') renderJourneyTabView(main, callbacks);

  if (prevMinH > 0) main.style.minHeight = '';

  if (preserveScroll && (window.scrollY !== savedY || window.scrollX !== savedX)) {
    window.scrollTo({ left: savedX, top: savedY, behavior: 'instant' });
  }
  if (preserveScroll && savedY > 0) {
    requestAnimationFrame(() => {
      if (Math.abs(window.scrollY - savedY) > 2) {
        window.scrollTo({ left: savedX, top: savedY, behavior: 'instant' });
      }
    });
  }
}

registerRenderer(renderAll);

// Firebase Auth gate (runs after zero-dep CDN SDK initializes; demo mode remains active offline)
initFirebase().then((ok) => {
  if (ok) {
    onAuthStateChanged(auth, (user) => {
      attachCloudListeners(user);
    });
  }
});

// Start calm reminders loop
startReminderLoop(() => state.reminders);

// =========================================================================
// GLOBAL BINDINGS
// =========================================================================
document.getElementById('brand-btn').addEventListener('click', () => {
  stopYearReplay();
  state.selectedDay = TODAY_STR;
  navigateTo('today', 'today');
});
document.getElementById('topbar-timer-btn').addEventListener('click', () => openTimerModal(null));
document.getElementById('topbar-reminders-btn').addEventListener('click', openRemindersModal);
document.getElementById('topbar-theme-btn').addEventListener('click', () => {
  const next = resolveEffectiveTheme() === 'dark' ? 'light' : 'dark';
  saveUserSettingsToCloud({ theme: next });
});
document.getElementById('topbar-settings-btn').addEventListener('click', openSettingsModal);

['dark', 'light', 'system'].forEach((t) => {
  document.getElementById(`btn-theme-${t}`)?.addEventListener('click', () => saveUserSettingsToCloud({ theme: t }));
});
document.getElementById('toggle-reduce-transparency')?.addEventListener('change', (e) => {
  saveUserSettingsToCloud({ reduceTransparency: Boolean(e.target.checked) });
});

document.getElementById('settings-close-btn').addEventListener('click', closeSettingsModal);
document.getElementById('settings-modal').addEventListener('click', (e) => { if (e.target.id === 'settings-modal') closeSettingsModal(); });
document.getElementById('btn-pwa-install').addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById('btn-pwa-install').classList.add('hidden');
});
document.getElementById('btn-export-json').addEventListener('click', exportFullJson);
document.getElementById('btn-export-csv').addEventListener('click', exportTransactionsCsv);
document.getElementById('btn-seed-defaults').addEventListener('click', async () => {
  const user = await ensureSignedIn();
  if (!user) return;
  await seedStarterPackForUser(user);
  closeSettingsModal();
  showToast('Kit inicial Ritma adicionado!', '#A3E635');
});
document.getElementById('btn-clear-logs').addEventListener('click', async () => {
  if (!state.user) { await ensureSignedIn(); return; }
  const ok = await confirmAction({
    title: 'Limpar histórico de check-ins?',
    message: 'Seus hábitos, metas e finanças serão mantidos, mas todas as marcações diárias serão zeradas.',
    confirmLabel: 'Limpar histórico'
  });
  if (!ok) return;
  await clearCheckinsFromCloud();
  closeSettingsModal();
  showToast('Histórico de check-ins limpo', '#FACC48');
});
document.getElementById('btn-sign-out').addEventListener('click', async () => {
  await signOut(auth);
  closeSettingsModal();
  showToast('Você saiu da sua conta', '#FACC48');
});

// Timer modal bindings
document.getElementById('timer-close-btn').addEventListener('click', closeTimerModal);
document.getElementById('timer-modal').addEventListener('click', (e) => { if (e.target.id === 'timer-modal') closeTimerModal(); });
document.getElementById('timer-toggle-btn').addEventListener('click', toggleTimerRunning);
document.getElementById('timer-reset-btn').addEventListener('click', resetTimer);
document.getElementById('timer-add1-btn').addEventListener('click', addOneMinuteTimer);
document.getElementById('timer-complete-btn').addEventListener('click', completeTimerHabit);
document.getElementById('habit-modal').addEventListener('click', (e) => { if (e.target.id === 'habit-modal') closeHabitModal(); });

// Keyboard navigation & modal focus trap
document.addEventListener('keydown', (e) => {
  handleModalTabTrap(e);
  if (e.key === 'Escape') {
    if (dismissConfirmModalIfOpen()) return;
    closeDynamicModal();
    closeTimerModal();
    closeHabitModal();
    closeSettingsModal();
    return;
  }
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft' && state.tab === 'today' && state.subTab.today === 'today') {
    const prev = addDays(state.selectedDay, -1);
    if (prev >= `${YEAR}-01-01`) { state.selectedDay = prev; renderAll(); }
  } else if (e.key === 'ArrowRight' && state.tab === 'today' && state.subTab.today === 'today') {
    const next = addDays(state.selectedDay, 1);
    if (next <= TODAY_STR) { state.selectedDay = next; renderAll(); }
  } else if (e.key.toLowerCase() === 't') {
    state.selectedDay = TODAY_STR; navigateTo('today', 'today');
  } else if (e.key.toLowerCase() === 'n') {
    e.preventDefault(); openQuickAddSheet(callbacks);
  } else if (state.tab === 'today' && state.subTab.today === 'today' && /^[1-9]$/.test(e.key)) {
    const h = state.habits[Number(e.key) - 1];
    if (h && isDue(h, state.selectedDay)) {
      if (h.mode === 'counter') {
        const cur = got(state.log, h, state.selectedDay);
        mutateHabitValue(h.id, state.selectedDay, cur >= h.target ? 0 : cur + 1);
      } else toggleHabit(h.id, state.selectedDay);
    }
  }
});

initAppleGlassFilters();
bindGlassInteractions();

let lastGreetingText = getGreetingByHour();
const checkGreetingRefresh = () => {
  const next = getGreetingByHour();
  if (next !== lastGreetingText) {
    lastGreetingText = next;
    if (state.tab === 'today' && state.subTab.today === 'today') {
      renderAll();
    }
  }
};
setInterval(checkGreetingRefresh, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkGreetingRefresh();
});

renderAll();
