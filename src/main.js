import { auth, initFirebase, normalizeLocalhostUrl, onAuthStateChanged, signOut } from './firebase.js';
import {
  attachCloudListeners, clearCheckinsFromCloud, ensureSignedIn, exportFullJson,
  exportTransactionsCsv, saveUserSettingsToCloud, seedStarterPackForUser
} from './cloud.js';
import { flameSvg, iconSvg } from './icons.js';
import {
  applyHashToState, navigateTo, registerRenderer, resolveEffectiveTheme, state, syncHashFromState
} from './state.js';
import { TODAY_STR, YEAR, addDays, dayStat, escapeHtml, got, isDue, isReducedMotion, perfectDayStats } from './utils.js';
import { confirmAction, dismissConfirmModalIfOpen, initConfetti, showToast, startReminderLoop } from './ui/feedback.js';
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

function bindDockLensing(nav) {
  const buttons = () => Array.from(nav.querySelectorAll('button.liquid-tab, #dock-new-btn'));
  let rafId = null;
  let lastPointer = null;

  const resetLens = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    lastPointer = null;
    nav.style.setProperty('--lens-active', '0');
    for (const btn of buttons()) {
      btn.style.setProperty('--lens-scale', '1');
      btn.style.setProperty('--lens-lift', '0px');
    }
  };

  const applyLens = () => {
    rafId = null;
    if (!lastPointer || isReducedMotion()) return;
    const rect = nav.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, lastPointer.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, lastPointer.clientY - rect.top));
    nav.style.setProperty('--lens-x', `${x.toFixed(1)}px`);
    nav.style.setProperty('--lens-y', `${y.toFixed(1)}px`);
    nav.style.setProperty('--lens-active', '1');

    const sigma2 = 2 * 64 * 64;
    for (const btn of buttons()) {
      const bRect = btn.getBoundingClientRect();
      const center = bRect.left + bRect.width / 2 - rect.left;
      const dist = x - center;
      const influence = Math.exp(-(dist * dist) / sigma2);
      const gain = btn.id === 'dock-new-btn' ? 0.10 : 0.13;
      btn.style.setProperty('--lens-scale', (1 + influence * gain).toFixed(3));
      btn.style.setProperty('--lens-lift', `${(-influence * 3.2).toFixed(2)}px`);
    }
  };

  const scheduleLens = (e) => {
    if (isReducedMotion()) return;
    lastPointer = { clientX: e.clientX, clientY: e.clientY };
    if (!rafId) rafId = requestAnimationFrame(applyLens);
  };

  nav.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    scheduleLens(e);
  });
  nav.addEventListener('pointerdown', (e) => {
    if (isReducedMotion() || e.pointerType !== 'touch') return;
    const rect = nav.getBoundingClientRect();
    nav.style.setProperty('--lens-x', `${Math.max(0, Math.min(rect.width, e.clientX - rect.left)).toFixed(1)}px`);
    nav.style.setProperty('--lens-y', `${Math.max(0, Math.min(rect.height, e.clientY - rect.top)).toFixed(1)}px`);
    nav.style.setProperty('--lens-active', '1');
  });
  nav.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') resetLens();
  });
  nav.addEventListener('pointerleave', resetLens);
  nav.addEventListener('pointercancel', resetLens);
}

function updateDockPill(animate = true) {
  const nav = document.getElementById('main-tabs');
  const pill = document.getElementById('liquid-dock-pill');
  if (!nav || !pill) return;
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
      `<span class="liquid-dock-backdrop" aria-hidden="true"></span>` +
      `<span class="liquid-dock-refract" aria-hidden="true"></span>` +
      `<span class="liquid-dock-caustic" aria-hidden="true"></span>` +
      `<span id="liquid-dock-pill" class="liquid-dock-pill" aria-hidden="true"></span>` +
      [renderTabBtn(tabs[0]), renderTabBtn(tabs[1]), centerAddBtn, renderTabBtn(tabs[2]), renderTabBtn(tabs[3])].join('');

    nav.querySelectorAll('button[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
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
  syncHashFromState();
  applyThemeAndPrefs();
  renderTopBarAndDock();
  const main = document.getElementById('main-content');
  if (state.tab === 'today') renderTodayTabView(main, callbacks);
  else if (state.tab === 'goals') renderGoalsTabView(main, callbacks);
  else if (state.tab === 'finance') renderFinanceTabView(main, callbacks);
  else if (state.tab === 'journey') renderJourneyTabView(main, callbacks);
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

renderAll();
