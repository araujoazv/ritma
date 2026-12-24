import { MOODS, WEEKDAYS_MON_FIRST, WEEKDAYS_SHORT, XP } from '../constants.js';
import { flameSvg, iconSvg } from '../icons.js';
import { state, toneColor, triggerRender, navigateTo } from '../state.js';
import {
  TODAY_STR, YEAR, addDays, dayStat, escapeHtml, formatBRL, formatLongDatePt,
  formatMonthLabel, formatNumberPt, formatShortDatePt, getDailyQuote, getGreetingByHour,
  getMonthGridDays, getMoodMeta, getUserFirstName, getWeekNumber, got, habitStreak,
  hexToRgba, isDone, isDue, memoryGradientBg, parseDate, perfectDayStats, scheduleLabel, shiftMonth
} from '../utils.js';
import { ensureSignedIn, mutateHabitValue, seedStarterPackForUser, toggleHabit, togglePlannerItemToCloud, deletePlannerItemFromCloud } from '../cloud.js';
import { confirmAction, showToast } from '../ui/feedback.js';
import { bindSegmentedBar, renderSegmentedBar } from '../ui/segmentedBar.js';

export function renderTodayTabView(container, callbacks) {
  const sub = state.subTab.today;
  container.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      ${renderSegmentedBar('today-seg', [
        { id: 'today', label: 'Hoje', icon: 'sun' },
        { id: 'monthly', label: 'Mensal', icon: 'calendarPlain' }
      ], sub, 'Visualização de Hoje e Mensal')}
      ${sub === 'monthly' ? `
        <button type="button" id="monthly-add-item-btn" class="liquid-btn-primary">
          ${iconSvg('plus', 'w-4 h-4')}
          <span>Nova tarefa ou evento</span>
        </button>
      ` : ''}
    </div>
    <div id="today-sub-content"></div>
  `;

  bindSegmentedBar(container, 'today-seg', (nextSub) => {
    state.subTab.today = nextSub;
    navigateTo('today', nextSub);
  });

  const addItemBtn = container.querySelector('#monthly-add-item-btn');
  if (addItemBtn) {
    addItemBtn.addEventListener('click', () => callbacks.openPlannerModal(null, state.calendarSelectedDay));
  }

  const slot = container.querySelector('#today-sub-content');
  if (sub === 'monthly') renderMonthlyView(slot, callbacks);
  else renderTodayDashboard(slot, callbacks);
}

function renderTodayDashboard(container, callbacks) {
  const day = state.selectedDay;
  const dueHabits = state.habits.filter((h) => isDue(h, day));
  const remaining = dueHabits.filter((h) => !isDone(state.log, h, day));
  const st = dayStat(state.habits, state.log, day);
  const pStats = perfectDayStats(state.habits, state.log, TODAY_STR);
  const weekNum = getWeekNumber(day);

  let stripEnd = TODAY_STR;
  if (day < addDays(TODAY_STR, -6)) stripEnd = day;
  const stripDays = [];
  for (let i = 6; i >= 0; i--) stripDays.push(addDays(stripEnd, -i));

  const subtitleHtml = !state.user
    ? 'Prévia interativa · <strong>Toque em qualquer hábito ou registro para entrar com Google e salvar.</strong>'
    : (state.habits.length === 0
      ? 'Sua rotina está vazia. Crie seu primeiro hábito ou carregue o kit inicial Ritma.'
      : (remaining.length === 0 && st.due > 0
        ? `<span style="color: var(--hl-lime-text);" class="font-bold">Dia perfeito!</span> Todos os ${st.due} hábitos concluídos.`
        : remaining.length === 0
          ? 'Nenhum hábito agendado para este dia.'
          : `<strong style="color: var(--hl-text);">${remaining.length} ${remaining.length === 1 ? 'hábito restante' : 'hábitos restantes'}:</strong> ${remaining.map((h) => escapeHtml(h.name)).join(', ')}`));

  const stripHtml = stripDays.map((d) => {
    const dt = parseDate(d);
    const dSt = dayStat(state.habits, state.log, d);
    const isSelected = d === day;
    const isToday = d === TODAY_STR;
    const ratio = dSt.due > 0 ? dSt.done / dSt.due : 0;

    if (isSelected) {
      return `
        <button type="button" data-pick-day="${d}" aria-pressed="true" aria-label="${formatLongDatePt(d)} (${dSt.done} de ${dSt.due})"
          class="flex flex-col items-center justify-between w-11 min-h-[60px] py-2 px-1 rounded-2xl transition-all shadow-md shrink-0"
          style="background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);">
          <span class="text-[10px] font-bold uppercase tracking-wide opacity-80">${WEEKDAYS_SHORT[dt.getDay()]}</span>
          <span class="text-sm font-extrabold tnum my-0.5">${dt.getDate()}</span>
          <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${dSt.perfect ? '#65a30d' : 'currentColor'}; opacity: ${dSt.perfect ? '1' : '0.45'};"></span>
        </button>
      `;
    }
    const ringColor = dSt.perfect ? '#34D399' : (ratio > 0 ? '#FACC48' : 'rgba(139,147,162,0.22)');
    const r = 13, circ = 2 * Math.PI * r, off = circ * (1 - ratio);
    return `
      <button type="button" data-pick-day="${d}" aria-pressed="false" aria-label="${formatLongDatePt(d)} (${dSt.done} de ${dSt.due})"
        class="flex flex-col items-center gap-1 w-10 min-h-[56px] py-1.5 rounded-2xl transition-colors hover:opacity-90 shrink-0" title="${formatLongDatePt(d)} (${dSt.done}/${dSt.due})">
        <span class="text-[10px] font-semibold uppercase" style="color: ${isToday ? 'var(--hl-text)' : 'var(--hl-text-muted)'};">${WEEKDAYS_SHORT[dt.getDay()]}</span>
        <div class="relative w-8 h-8 flex items-center justify-center">
          <svg class="w-8 h-8 -rotate-90" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="${r}" fill="none" stroke="rgba(139,147,162,0.18)" stroke-width="2.5"></circle>
            <circle cx="16" cy="16" r="${r}" fill="none" stroke="${ringColor}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"></circle>
          </svg>
          <span class="absolute text-xs font-bold tnum" style="color: var(--hl-text);">${dt.getDate()}</span>
        </div>
      </button>
    `;
  }).join('');

  const emptyOnboardingHtml = state.user && state.cloudLoaded && state.habits.length === 0 ? `
    <div class="sm:col-span-2 md:col-span-3 lg:col-span-4 hl-card rounded-[1.25rem] p-6 sm:p-8 text-center">
      <div class="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center" style="background: linear-gradient(135deg, #facc48 0%, #ff7a45 55%, #a3e635 100%);">
        ${iconSvg('sparkle', 'w-6 h-6 text-[#0f1115]')}
      </div>
      <h2 class="text-lg font-extrabold">Bem-vindo ao seu Ritma!</h2>
      <p class="text-xs sm:text-sm mt-1.5 max-w-md mx-auto" style="color: var(--hl-text-muted);">
        Comece com o kit inicial (7 hábitos, 3 metas/sonhos e lembretes) ou crie seus registros do zero.
      </p>
      <div class="flex flex-wrap items-center justify-center gap-2.5 mt-5">
        <button type="button" id="empty-seed-btn" class="liquid-btn-lime">Carregar kit inicial</button>
        <button type="button" id="empty-create-btn" class="liquid-btn">+ Criar primeiro hábito</button>
      </div>
    </div>
  ` : '';

  const tilesHtml = state.habits.map((h, idx) => {
    const col = toneColor(h.color);
    const due = isDue(h, day);
    const val = got(state.log, h, day);
    const done = val >= h.target;
    const streak = habitStreak(state.log, h, day);
    const pct = Math.min(100, Math.round((val / h.target) * 100));
    const isPartialLiquid = h.mode === 'counter' && val > 0 && !done;
    const justToggled = state.lastAnimatedHabitId === h.id;
    const last7 = [];
    for (let i = 6; i >= 0; i--) last7.push(isDone(state.log, h, addDays(day, -i)));

    const miniBars = last7.map((hit) => (
      `<span class="flex-1 h-1.5 rounded-full" style="background: ${hit ? col : 'rgba(139,147,162,0.22)'};"></span>`
    )).join('');

    const liquidHtml = isPartialLiquid ? `
      <div class="liquid-container" style="height: ${Math.max(20, pct)}%; background: linear-gradient(180deg, ${hexToRgba(col, 0.20)} 0%, ${hexToRgba(col, 0.09)} 100%);">
        <svg class="liquid-wave-svg" viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,20 C150,38 300,2 450,20 C600,38 750,2 900,20 C1050,38 1125,10 1200,20 L1200,40 L0,40 Z" fill="${hexToRgba(col, 0.20)}"></path>
          <path d="M0,20 C150,38 300,2 450,20 C600,38 750,2 900,20 C1050,38 1125,10 1200,20" fill="none" stroke="${hexToRgba(col, 0.55)}" stroke-width="2"></path>
        </svg>
      </div>
    ` : '';

    let bottomLeft = '';
    let bottomRight = '';
    if (!due) {
      bottomLeft = `<span class="text-xs font-medium opacity-70">Folga hoje</span>`;
    } else if (h.mode === 'binary') {
      bottomLeft = done
        ? `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold" style="background: ${hexToRgba(col, 0.16)}; color: var(--hl-text); border: 1px solid ${hexToRgba(col, 0.36)};"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background: ${col};"></span>Concluído</span>`
        : `<span class="text-[11px] sm:text-xs" style="color: var(--hl-text-muted);">Toque ao concluir</span>`;
      bottomRight = done
        ? `<span class="liquid-circle-badge w-8 h-8 is-done-badge" style="background: ${col}; color: #17171B; box-shadow: 0 4px 12px ${hexToRgba(col, 0.34)};">${iconSvg('check', 'w-3.5 h-3.5')}</span>`
        : `<span class="liquid-circle-badge w-8 h-8">${iconSvg('check', 'w-3.5 h-3.5')}</span>`;
    } else if (h.mode === 'timer') {
      bottomLeft = `
        <div class="flex items-baseline gap-0.5 tnum whitespace-nowrap min-w-0" style="color: var(--hl-text);">
          <span class="text-base sm:text-xl font-extrabold leading-none">${val}</span>
          <span class="text-[10px] sm:text-xs font-medium" style="color: var(--hl-text-muted);">/${h.target}${escapeHtml(h.unit || 'm')}</span>
        </div>`;
      bottomRight = `
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" data-open-timer="${h.id}" aria-label="Iniciar timer de foco para ${escapeHtml(h.name)}" class="liquid-circle-btn w-7 h-7 sm:w-8 sm:h-8" data-glass-style="clear" data-glass-interactive="true" title="Iniciar timer de foco">
            ${iconSvg('playSolid', 'w-3 h-3 ml-0.5')}
          </button>
          <span class="liquid-circle-badge w-7 h-7 sm:w-8 sm:h-8 ${done ? 'is-done-badge' : ''}"
            style="${done ? `background: ${col}; color: #17171B; box-shadow: 0 4px 12px ${hexToRgba(col, 0.34)};` : ''}">
            ${iconSvg('check', 'w-3.5 h-3.5')}
          </span>
        </div>`;
    } else {
      bottomLeft = `
        <div class="flex items-baseline gap-0.5 tnum whitespace-nowrap min-w-0" style="color: var(--hl-text);">
          <span class="text-base sm:text-xl font-extrabold leading-none">${val}</span>
          <span class="text-[10px] sm:text-xs font-medium" style="color: var(--hl-text-muted);">/${h.target}<span class="hidden sm:inline"> ${escapeHtml(h.unit)}</span></span>
        </div>`;
      bottomRight = `
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" data-step-habit="${h.id}" data-step="-1" class="liquid-circle-btn w-7 h-7 sm:w-8 sm:h-8" data-glass-style="clear" data-glass-interactive="true"
            aria-label="Diminuir ${escapeHtml(h.name)}">${iconSvg('minus', 'w-3.5 h-3.5')}</button>
          <button type="button" data-step-habit="${h.id}" data-step="1" class="liquid-circle-btn w-7 h-7 sm:w-8 sm:h-8" data-glass-style="clear" data-glass-interactive="true"
            style="${done ? `background: ${col}; color: #17171B; border-color: transparent;` : `background: ${hexToRgba(col, 0.22)}; color: var(--hl-text); border-color: ${hexToRgba(col, 0.42)};`}"
            aria-label="Aumentar ${escapeHtml(h.name)}">${iconSvg('plus', 'w-3.5 h-3.5')}</button>
        </div>`;
    }

    const cardBgStyle = done
      ? `--tile-accent: ${col}; --tile-border-done: ${hexToRgba(col, 0.46)}; --tile-specular: ${hexToRgba(col, 0.28)}; --tile-glow: ${hexToRgba(col, 0.34)}; background: linear-gradient(155deg, ${hexToRgba(col, 0.15)} 0%, ${hexToRgba(col, 0.04)} 52%, var(--hl-surface) 100%);`
      : `--tile-accent: ${col}; --tile-glow: ${hexToRgba(col, 0.18)};`;

    return `
      <div role="button" tabindex="${due ? '0' : '-1'}" aria-pressed="${done ? 'true' : 'false'}" aria-label="${escapeHtml(h.name)}, ${done ? 'concluído' : `${val} de ${h.target} ${h.unit || ''}`}, sequência ${streak}"
        data-habit-tile="${h.id}" class="habit-tile ${done ? 'is-done' : ''} ${justToggled ? 'is-just-toggled' : ''} ${!due ? 'opacity-50' : ''} p-3.5 sm:p-4 flex flex-col justify-between min-h-[196px] sm:min-h-[212px]" style="${cardBgStyle}">
        ${!done && !isPartialLiquid ? `<div class="tile-glow-bottom" style="opacity: 0.14; background: radial-gradient(circle at 50% 115%, ${col}, transparent 72%);"></div>` : ''}
        ${liquidHtml}
        <div class="relative z-10 flex items-start justify-between gap-2">
          <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style="${done ? `background: ${col}; color: #17171B; box-shadow: 0 4px 14px ${hexToRgba(col, 0.34)};` : `background: ${hexToRgba(col, 0.14)}; color: ${col}; border: 1px solid ${hexToRgba(col, 0.28)};`}">
            ${iconSvg(h.icon, 'w-4 h-4')}
          </span>
          <div class="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold tnum"
            style="background: var(--hl-surface-2); color: var(--hl-text); border: 1px solid var(--hl-border);">
            <span style="color: #FB923C;">${flameSvg('w-3 h-3')}</span>
            <span>${streak}</span>
          </div>
        </div>
        <div class="relative z-10 mt-5 mb-3.5">
          <div class="flex items-center gap-1 mb-3" aria-hidden="true">${miniBars}</div>
          <div class="flex items-center justify-between gap-1 mb-1">
            <span class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">
              ${escapeHtml(h.period)} · ${scheduleLabel(h.days)}
            </span>
            ${idx < 9 ? `<span class="text-[10px] font-mono opacity-55 hidden sm:inline" style="color: var(--hl-text-muted);">#${idx + 1}</span>` : ''}
          </div>
          <h3 class="text-[15px] font-extrabold tracking-tight leading-snug" style="color: var(--hl-text);">${escapeHtml(h.name)}</h3>
        </div>
        <div class="relative z-10 flex items-center justify-between gap-1.5 pt-1">
          ${bottomLeft}
          ${bottomRight}
        </div>
      </div>
    `;
  }).join('');

  const addTileHtml = state.habits.length > 0 ? `
    <button type="button" id="today-add-tile" class="rounded-[1.15rem] min-h-[196px] sm:min-h-[212px] p-4 flex flex-col items-center justify-center gap-2.5 border-2 border-dashed transition-all hover:scale-[1.01] group"
      style="border-color: var(--hl-border-strong); background-color: transparent; color: var(--hl-text-muted);">
      <span class="liquid-circle-badge w-11 h-11 transition-transform group-hover:scale-110"
        style="background-color: var(--hl-surface); border-color: var(--hl-border-strong); color: var(--hl-text);">
        ${iconSvg('plus', 'w-5 h-5')}
      </span>
      <span class="text-xs font-semibold">Novo hábito</span>
    </button>
  ` : '';

  // Donut
  const segCount = Math.max(1, dueHabits.length);
  const radius = 64, cx = 84, cy = 84, circ = 2 * Math.PI * radius;
  const gap = segCount > 1 ? 8 : 0;
  const segLen = Math.max(4, (circ - segCount * gap) / segCount);
  const donutSegments = dueHabits.map((h, i) => {
    const done = isDone(state.log, h, day);
    const partial = !done && got(state.log, h, day) > 0;
    const rot = -90 + (360 / segCount) * i + (gap / circ) * 180;
    const strokeCol = done ? toneColor(h.color) : (partial ? hexToRgba(h.color, 0.48) : 'rgba(139,147,162,0.18)');
    return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${strokeCol}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(2)} ${(circ - segLen).toFixed(2)}" transform="rotate(${rot.toFixed(2)} ${cx} ${cy})" style="transition: stroke 0.35s ease;" />`;
  }).join('');

  const habitPillsHtml = dueHabits.map((h) => {
    const done = isDone(state.log, h, day);
    const col = toneColor(h.color);
    return `
      <button type="button" data-pill-toggle="${h.id}" aria-pressed="${done ? 'true' : 'false'}"
        class="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all hover:opacity-90"
        style="${done ? `background: ${hexToRgba(col, 0.16)}; color: var(--hl-text); border: 1px solid ${hexToRgba(col, 0.45)};` : `background-color: var(--hl-surface-2); color: var(--hl-text-muted); border: 1px solid var(--hl-border);`}">
        <span class="w-1.5 h-1.5 rounded-full shrink-0" aria-hidden="true" style="background: ${col};"></span>
        <span class="truncate max-w-[120px]">${escapeHtml(h.name)}</span>
        ${done ? `<span style="color: ${col};" class="inline-flex shrink-0">${iconSvg('check', 'w-3 h-3')}</span>` : ''}
      </button>
    `;
  }).join('');

  const milestoneTargets = [10, 30, 50, 100, 200, 250, 365];
  const nextMilestone = milestoneTargets.find((m) => pStats.perfectDays < m) || 365;
  const milestonePct = Math.min(100, Math.round((pStats.perfectDays / nextMilestone) * 100));
  const xpPct = Math.min(100, Math.round((pStats.xpInLevel / pStats.xpForNext) * 100));

  // Greeting & Daily motivational quote
  const greeting = getGreetingByHour();
  const userName = getUserFirstName(state.user);
  const dailyQuote = getDailyQuote();

  // Lume Ritual do Dia data
  const dayTasks = state.plannerItems.filter((it) => it.date === day);
  const dayMemory = state.memories.find((m) => m.date === day) || null;
  const monthKey = day.slice(0, 7);
  const monthTx = state.transactions.filter((t) => String(t.date || '').startsWith(monthKey));
  const monthIncome = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
  const monthExpense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
  const monthBalance = monthIncome - monthExpense;
  const topGoal = state.goals.find((g) => g.pinned) || state.goals[0] || null;
  const topGoalPct = topGoal ? Math.min(100, Math.round((Number(topGoal.currentAmount || 0) / Math.max(1, Number(topGoal.targetAmount || 1))) * 100)) : 0;

  container.innerHTML = `
    <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-4">
      <div>
        <div class="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-widest mb-1.5" style="color: var(--hl-text-muted);">
          <span>SEMANA ${weekNum}</span>
          <span>·</span>
          <span>${formatLongDatePt(day).toUpperCase()}</span>
          ${day !== TODAY_STR ? `<button type="button" id="jump-today-btn" class="liquid-chip is-active !min-h-[26px] !px-2.5 !py-0.5 !text-[10px]">Voltar para hoje</button>` : ''}
        </div>
        <h1 id="today-greeting" class="text-2xl sm:text-3xl font-extrabold tracking-tight">${escapeHtml(greeting)}, ${escapeHtml(userName)}.</h1>
        <p class="text-xs sm:text-sm mt-1.5" style="color: var(--hl-text-muted);">${subtitleHtml}</p>
      </div>
      <div class="flex items-center gap-1.5 max-w-full">
        <button type="button" id="prev-day-btn" class="liquid-btn-icon !w-9 !h-9 shrink-0" data-glass-style="regular" data-glass-interactive="true" aria-label="Dia anterior" title="Dia anterior (←)">
          ${iconSvg('chevronLeft', 'w-4 h-4')}
        </button>
        <div id="day-strip-scroll" class="flex items-center gap-1.5 overflow-x-auto py-1 no-scrollbar min-w-0">${stripHtml}</div>
        <button type="button" id="next-day-btn" class="liquid-btn-icon !w-9 !h-9 shrink-0 ${day >= TODAY_STR ? 'opacity-35 pointer-events-none' : ''}" data-glass-style="regular" data-glass-interactive="true" aria-label="Próximo dia" title="Próximo dia (→)" ${day >= TODAY_STR ? 'disabled' : ''}>
          ${iconSvg('chevronRight', 'w-4 h-4')}
        </button>
      </div>
    </div>

    <div id="daily-quote-card" class="quote-glass-card rounded-2xl px-4 py-3 mb-5 flex items-start sm:items-center gap-3" data-glass-style="clear">
      <span class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style="background: rgba(163, 230, 53, 0.14); color: var(--hl-lime-text); border: 1px solid rgba(163, 230, 53, 0.28);">
        ${iconSvg('sparkle', 'w-4 h-4')}
      </span>
      <div class="min-w-0 flex-1">
        <div class="text-[10px] font-bold uppercase tracking-widest mb-0.5" style="color: var(--hl-lime-text);">Frase do dia</div>
        <p class="text-xs sm:text-sm font-medium leading-snug" style="color: var(--hl-text);">
          “${escapeHtml(dailyQuote.text)}”
          <span class="text-[11px] font-normal ml-1 whitespace-nowrap" style="color: var(--hl-text-muted);">— ${escapeHtml(dailyQuote.author)}</span>
        </p>
      </div>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div class="xl:col-span-8 space-y-5">
        <section aria-label="Hábitos do dia" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-3.5">
          ${emptyOnboardingHtml}
          ${tilesHtml}
          ${addTileHtml}
        </section>

        <!-- LUME: RITUAL DO DIA -->
        <section aria-label="Ritual do dia" class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-xs font-bold uppercase tracking-widest" style="color: var(--hl-text-muted);">Ritual do dia</h2>
            <span class="text-[11px]" style="color: var(--hl-text-dim);">Agenda, memória e pulso financeiro</span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <!-- Tarefas & Eventos de Hoje -->
            <div class="hl-card rounded-[1.25rem] p-4 flex flex-col gap-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="w-8 h-8 rounded-xl flex items-center justify-center" style="background: rgba(177,151,252,0.16); color: var(--hl-periwinkle-text);">
                    ${iconSvg('calendarPlain', 'w-4 h-4')}
                  </span>
                  <div>
                    <h3 class="text-sm font-extrabold">Tarefas e eventos</h3>
                    <p class="text-[11px] tnum" style="color: var(--hl-text-muted);">${dayTasks.filter((t) => t.done).length}/${dayTasks.length} concluídos</p>
                  </div>
                </div>
                <button type="button" id="today-add-task-btn" class="liquid-btn liquid-btn-sm" aria-label="Adicionar tarefa ou evento">${iconSvg('plus', 'w-3.5 h-3.5')}<span>Nova</span></button>
              </div>
              <div class="space-y-2 flex-1">
                ${dayTasks.length ? dayTasks.slice(0, 4).map((it) => `
                  <div class="flex items-center gap-2.5 p-2 rounded-xl" style="background: var(--hl-surface-2);">
                    <button type="button" data-toggle-pi="${it.id}" aria-pressed="${it.done ? 'true' : 'false'}" aria-label="${it.done ? 'Reabrir' : 'Concluir'} ${escapeHtml(it.title)}"
                      class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-colors"
                      style="${it.done ? `background: ${toneColor(it.color)}; color: #0f1115; border-color: transparent;` : 'border-color: var(--hl-border-strong); color: transparent;'}">
                      ${iconSvg('check', 'w-3.5 h-3.5')}
                    </button>
                    <button type="button" data-edit-pi="${it.id}" class="flex-1 min-w-0 text-left">
                      <div class="text-xs font-bold truncate ${it.done ? 'line-through opacity-60' : ''}">${escapeHtml(it.title)}</div>
                      <div class="text-[11px] flex items-center gap-1.5" style="color: var(--hl-text-muted);">
                        <span>${it.type === 'event' ? 'Evento' : 'Tarefa'}</span>
                        ${it.time ? `<span>·</span><span class="tnum">${escapeHtml(it.time)}</span>` : ''}
                      </div>
                    </button>
                  </div>
                `).join('') : `<p class="text-xs py-3 text-center" style="color: var(--hl-text-muted);">Nenhum compromisso neste dia.</p>`}
              </div>
              <button type="button" id="goto-monthly-btn" class="text-xs font-bold self-start flex items-center gap-1 hover:underline" style="color: var(--hl-periwinkle-text);">
                <span>Ver calendário mensal</span>
                ${iconSvg('chevronRight', 'w-3.5 h-3.5')}
              </button>
            </div>

            <!-- Memória & Humor de Hoje -->
            <div class="hl-card rounded-[1.25rem] p-4 flex flex-col gap-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="w-8 h-8 rounded-xl flex items-center justify-center" style="background: rgba(255,107,157,0.16); color: var(--hl-rose-text);">
                    ${iconSvg('camera', 'w-4 h-4')}
                  </span>
                  <div>
                    <h3 class="text-sm font-extrabold">Memória do dia</h3>
                    <p class="text-[11px]" style="color: var(--hl-text-muted);">Uma âncora por dia</p>
                  </div>
                </div>
                <button type="button" id="today-memory-btn" class="liquid-btn liquid-btn-sm">${iconSvg(dayMemory ? 'edit' : 'plus', 'w-3.5 h-3.5')}<span>${dayMemory ? 'Editar' : 'Guardar'}</span></button>
              </div>
              ${dayMemory ? (() => {
                const mm = getMoodMeta(dayMemory.mood);
                return `
                  <button type="button" data-open-memory-view="${dayMemory.id}" class="relative overflow-hidden rounded-2xl p-3.5 text-left min-h-[104px] flex flex-col justify-end border transition-transform hover:scale-[1.01]"
                    style="border-color: var(--hl-border-strong); background: ${dayMemory.photoDataUrl ? '#111' : memoryGradientBg(dayMemory.accentColor)};">
                    ${dayMemory.photoDataUrl ? `<img src="${escapeHtml(dayMemory.photoDataUrl)}" alt="${escapeHtml(dayMemory.caption)}" class="absolute inset-0 w-full h-full object-cover opacity-75" /><div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"></div>` : ''}
                    <div class="relative z-10 text-[#F2EFEA]">
                      <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold mb-1.5" style="background: rgba(15,17,21,0.58);">
                        ${iconSvg(mm.icon, 'w-3 h-3')}
                        <span>${mm.label}</span>
                      </div>
                      <p class="text-xs font-semibold line-clamp-2 leading-snug">${escapeHtml(dayMemory.caption)}</p>
                    </div>
                  </button>
                `;
              })() : `
                <div class="rounded-2xl p-3.5 text-center space-y-2.5" style="background: var(--hl-surface-2);">
                  <p class="text-xs" style="color: var(--hl-text-muted);">Como você está se sentindo hoje? Toque em um humor para guardar a memória ou escrever no diário.</p>
                  <div class="flex flex-wrap justify-center gap-1.5">
                    ${MOODS.map((m) => `
                      <button type="button" data-quick-mood="${m.id}" class="liquid-chip !min-h-[32px] !px-2.5 !text-[11px]" aria-label="Registrar humor ${m.label}">
                        ${iconSvg(m.icon, 'w-3.5 h-3.5')}
                        <span>${m.label}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>
              `}
              <button type="button" id="goto-memories-btn" class="text-xs font-bold self-start flex items-center gap-1 hover:underline" style="color: var(--hl-rose-text);">
                <span>Abrir galeria de memórias</span>
                ${iconSvg('chevronRight', 'w-3.5 h-3.5')}
              </button>
            </div>
          </div>

          <!-- Pulso Rápido: Finanças + Sonho Principal -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <button type="button" id="goto-finance-btn" class="hl-card rounded-[1.25rem] p-4 flex items-center justify-between gap-3 text-left hover:opacity-95">
              <div class="flex items-center gap-3 min-w-0">
                <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background: rgba(52,211,153,0.16); color: var(--hl-mint-text);">
                  ${iconSvg('wallet', 'w-5 h-5')}
                </span>
                <div class="min-w-0">
                  <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Saldo de ${formatMonthLabel(monthKey)}</div>
                  <div class="text-lg font-extrabold tnum" style="color: ${monthBalance >= 0 ? 'var(--hl-mint-text)' : 'var(--hl-danger-text)'};">${formatBRL(monthBalance)}</div>
                </div>
              </div>
              <span class="text-xs font-bold shrink-0" style="color: var(--hl-text-muted);">50/30/20 →</span>
            </button>

            <button type="button" id="goto-dreams-btn" class="hl-card rounded-[1.25rem] p-4 flex items-center justify-between gap-3 text-left hover:opacity-95">
              <div class="flex items-center gap-3 min-w-0">
                ${topGoal ? `
                  <div class="relative w-11 h-11 flex items-center justify-center shrink-0">
                    <svg class="w-11 h-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                      <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(139,147,162,0.2)" stroke-width="4"></circle>
                      <circle cx="22" cy="22" r="18" fill="none" stroke="${toneColor(topGoal.color)}" stroke-width="4" stroke-linecap="round" stroke-dasharray="113.1" stroke-dashoffset="${(113.1 * (1 - topGoalPct / 100)).toFixed(1)}"></circle>
                    </svg>
                    <span class="absolute text-[10px] font-extrabold tnum">${topGoalPct}%</span>
                  </div>
                  <div class="min-w-0">
                    <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Sonho em destaque</div>
                    <div class="text-sm font-extrabold truncate">${escapeHtml(topGoal.title)}</div>
                  </div>
                ` : `
                  <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background: rgba(255,122,69,0.16); color: var(--hl-peach-text);">${iconSvg('target', 'w-5 h-5')}</span>
                  <div>
                    <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Metas e sonhos</div>
                    <div class="text-sm font-extrabold">Criar primeiro sonho</div>
                  </div>
                `}
              </div>
              <span class="text-xs font-bold shrink-0" style="color: var(--hl-text-muted);">Abrir →</span>
            </button>
          </div>
        </section>
      </div>

      <aside class="xl:col-span-4 space-y-3.5">
        <div class="hl-card rounded-[1.25rem] p-5">
          <div class="flex flex-col items-center">
            <div class="relative w-[168px] h-[168px] flex items-center justify-center">
              <svg class="w-[168px] h-[168px]" viewBox="0 0 168 168" role="img" aria-label="${st.done} de ${st.due} hábitos concluídos">${donutSegments}</svg>
              <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
                <div class="text-3xl font-extrabold tracking-tight tnum">
                  <span>${st.done}</span><span class="text-lg font-semibold" style="color: var(--hl-text-muted);">/${st.due}</span>
                </div>
                <span class="text-[11px] font-semibold mt-0.5" style="color: ${st.perfect ? 'var(--hl-lime-text)' : 'var(--hl-text-muted)'};">
                  ${st.perfect ? 'Dia perfeito!' : 'feitos no dia'}
                </span>
              </div>
            </div>
            <div class="flex flex-wrap justify-center gap-1.5 mt-4">${habitPillsHtml}</div>
          </div>
        </div>

        <div class="hl-card rounded-[1.25rem] p-4 flex items-center gap-4">
          <div class="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0" style="background: rgba(251, 146, 60, 0.14); color: #fb923c; border: 1px solid rgba(251, 146, 60, 0.28);">
            ${flameSvg('w-6 h-6')}
          </div>
          <div class="min-w-0">
            <div class="flex items-baseline gap-2">
              <span class="text-2xl font-extrabold tnum">${pStats.activeStreak}</span>
              <span class="text-sm font-semibold">dias perfeitos seguidos</span>
            </div>
            <p class="text-[11px] uppercase tracking-wider font-semibold mt-0.5" style="color: var(--hl-text-muted);">
              MELHOR SEQUÊNCIA: ${pStats.bestStreak} DIAS
            </p>
          </div>
        </div>

        <div class="hl-card rounded-[1.25rem] p-4">
          <div class="flex items-end justify-between gap-2 mb-3">
            <div>
              <div class="text-[10px] uppercase tracking-widest font-bold" style="color: var(--hl-text-muted);">NÍVEL</div>
              <div class="text-2xl font-extrabold leading-tight tnum">${pStats.level}</div>
            </div>
            <div class="text-right">
              <div class="text-lg font-extrabold leading-tight tnum">${formatNumberPt(pStats.totalXP)}</div>
              <div class="text-[10px] uppercase tracking-widest font-bold" style="color: var(--hl-text-muted);">PONTOS XP</div>
            </div>
          </div>
          <div class="w-full h-2 rounded-full overflow-hidden" style="background-color: var(--hl-surface-2);">
            <div class="h-full rounded-full transition-all duration-500" style="width: ${xpPct}%; background: linear-gradient(90deg, #FACC48, #FF7A45, #A3E635);"></div>
          </div>
          <div class="flex items-center justify-between text-[11px] mt-2 tnum" style="color: var(--hl-text-muted);">
            <span>+${XP.habit} XP/hábito · +${XP.perfect} XP perfeito</span>
            <span>Faltam ${formatNumberPt(pStats.xpForNext - pStats.xpInLevel)} XP</span>
          </div>
        </div>

        <div class="hl-card rounded-[1.25rem] p-4">
          <div class="flex items-center justify-between gap-2 mb-2.5">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-xl flex items-center justify-center" style="background: rgba(163, 230, 53, 0.14); color: var(--hl-lime-text);">
                ${iconSvg('trophy', 'w-4 h-4')}
              </span>
              <span class="text-xs font-bold">${nextMilestone} dias perfeitos</span>
            </div>
            <span class="text-xs font-bold tnum" style="color: var(--hl-text-muted);">${pStats.perfectDays} / ${nextMilestone}</span>
          </div>
          <div class="w-full h-1.5 rounded-full overflow-hidden" style="background-color: var(--hl-surface-2);">
            <div class="h-full rounded-full transition-all duration-500" style="width: ${milestonePct}%; background: #A3E635;"></div>
          </div>
        </div>
      </aside>
    </div>
  `;

  // Bindings
  const stripScroll = container.querySelector('#day-strip-scroll');
  const selDayBtn = stripScroll?.querySelector('[aria-pressed="true"]');
  if (stripScroll && selDayBtn && stripScroll.scrollWidth > stripScroll.clientWidth) {
    requestAnimationFrame(() => {
      const stripRect = stripScroll.getBoundingClientRect();
      const selRect = selDayBtn.getBoundingClientRect();
      stripScroll.scrollLeft += selRect.right - stripRect.right + 4;
    });
  }

  container.querySelectorAll('[data-pick-day]').forEach((btn) => {
    btn.addEventListener('click', () => { state.selectedDay = btn.dataset.pickDay; triggerRender(); });
  });
  const jumpToday = container.querySelector('#jump-today-btn');
  if (jumpToday) jumpToday.addEventListener('click', () => { state.selectedDay = TODAY_STR; triggerRender(); });

  container.querySelector('#prev-day-btn').addEventListener('click', () => {
    const prev = addDays(state.selectedDay, -1);
    if (prev >= `${YEAR}-01-01`) { state.selectedDay = prev; triggerRender(); }
  });
  const nextBtn = container.querySelector('#next-day-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      const next = addDays(state.selectedDay, 1);
      if (next <= TODAY_STR) { state.selectedDay = next; triggerRender(); }
    });
  }

  const emptySeedBtn = container.querySelector('#empty-seed-btn');
  if (emptySeedBtn) {
    emptySeedBtn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      await seedStarterPackForUser(user);
      showToast('Kit inicial Ritma adicionado!', '#A3E635');
    });
  }
  const emptyCreateBtn = container.querySelector('#empty-create-btn');
  if (emptyCreateBtn) emptyCreateBtn.addEventListener('click', () => callbacks.openHabitModal(null));

  const triggerHabitIconAnim = (hid) => {
    state.lastAnimatedHabitId = hid;
    clearTimeout(triggerHabitIconAnim._t);
    triggerHabitIconAnim._t = setTimeout(() => {
      if (state.lastAnimatedHabitId === hid) state.lastAnimatedHabitId = null;
      document.querySelector(`[data-habit-tile="${hid}"]`)?.classList.remove('is-just-toggled');
    }, 700);
  };

  container.querySelectorAll('[data-habit-tile]').forEach((tile) => {
    const activate = (e) => {
      if (e.target.closest('button')) return;
      const hid = tile.dataset.habitTile;
      const h = state.habits.find((x) => x.id === hid);
      if (!h || !isDue(h, state.selectedDay)) return;
      triggerHabitIconAnim(hid);
      if (h.mode === 'counter') {
        const cur = got(state.log, h, state.selectedDay);
        mutateHabitValue(hid, state.selectedDay, cur >= h.target ? 0 : cur + 1, e);
      } else {
        toggleHabit(hid, state.selectedDay, e);
      }
    };
    tile.addEventListener('click', activate);
    tile.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate(e);
      }
    });
  });

  container.querySelectorAll('[data-step-habit]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const hid = btn.dataset.stepHabit;
      const delta = Number(btn.dataset.step);
      const h = state.habits.find((x) => x.id === hid);
      if (!h) return;
      triggerHabitIconAnim(hid);
      const cur = got(state.log, h, state.selectedDay);
      mutateHabitValue(hid, state.selectedDay, Math.min(h.target + 4, Math.max(0, cur + delta)), e);
    });
  });

  container.querySelectorAll('[data-open-timer]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); callbacks.openTimerModal(btn.dataset.openTimer); });
  });
  container.querySelectorAll('[data-pill-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      triggerHabitIconAnim(btn.dataset.pillToggle);
      toggleHabit(btn.dataset.pillToggle, state.selectedDay, e);
    });
  });
  const addTile = container.querySelector('#today-add-tile');
  if (addTile) addTile.addEventListener('click', () => callbacks.openHabitModal(null));

  // Ritual do dia bindings
  const addTaskBtn = container.querySelector('#today-add-task-btn');
  if (addTaskBtn) addTaskBtn.addEventListener('click', () => callbacks.openPlannerModal(null, day));
  container.querySelectorAll('[data-toggle-pi]').forEach((btn) => {
    btn.addEventListener('click', () => togglePlannerItemToCloud(btn.dataset.togglePi));
  });
  container.querySelectorAll('[data-edit-pi]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const it = state.plannerItems.find((x) => x.id === btn.dataset.editPi);
      if (it) callbacks.openPlannerModal(it, it.date);
    });
  });
  container.querySelector('#goto-monthly-btn')?.addEventListener('click', () => {
    state.calendarMonth = day.slice(0, 7);
    state.calendarSelectedDay = day;
    navigateTo('today', 'monthly');
  });
  container.querySelector('#today-memory-btn')?.addEventListener('click', () => callbacks.openMemoryModal(day));
  container.querySelector('[data-open-memory-view]')?.addEventListener('click', (e) => {
    callbacks.openMemoryLightbox(e.currentTarget.dataset.openMemoryView);
  });
  container.querySelectorAll('[data-quick-mood]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.openMemoryModal(day, btn.dataset.quickMood));
  });
  container.querySelector('#goto-memories-btn')?.addEventListener('click', () => navigateTo('journey', 'memories'));
  container.querySelector('#goto-finance-btn')?.addEventListener('click', () => navigateTo('finance', 'budget'));
  container.querySelector('#goto-dreams-btn')?.addEventListener('click', () => navigateTo('goals', 'dreams'));
}

// =========================================================================
// SUB-VIEW: MENSAL (CALENDAR + TASKS/EVENTS)
// =========================================================================
function renderMonthlyView(container, callbacks) {
  const monthKey = state.calendarMonth;
  const cells = getMonthGridDays(monthKey);
  const selected = state.calendarSelectedDay;

  const dayItemsMap = new Map();
  for (const it of state.plannerItems) {
    if (!dayItemsMap.has(it.date)) dayItemsMap.set(it.date, []);
    dayItemsMap.get(it.date).push(it);
  }
  const memoryMap = new Map(state.memories.map((m) => [m.date, m]));

  const gridHtml = cells.map((d) => {
    if (!d) return `<div class="rounded-xl opacity-0" aria-hidden="true"></div>`;
    const dayNum = Number(d.slice(8, 10));
    const items = dayItemsMap.get(d) || [];
    const mem = memoryMap.get(d);
    const st = dayStat(state.habits, state.log, d);
    const isSel = d === selected;
    const isToday = d === TODAY_STR;
    const future = d > TODAY_STR;

    return `
      <button type="button" data-cal-day="${d}" aria-pressed="${isSel ? 'true' : 'false'}"
        aria-label="${formatLongDatePt(d)}: ${items.length} compromissos, ${st.done}/${st.due} hábitos${mem ? ', com memória' : ''}"
        class="cal-day-btn p-1.5 sm:p-2 flex flex-col justify-between items-start text-left ${isSel ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}">
        <div class="w-full flex items-center justify-between gap-1">
          <span class="text-xs sm:text-sm font-extrabold tnum">${dayNum}</span>
          ${mem ? `<span class="w-2 h-2 rounded-full" title="Memória registrada" style="background: ${toneColor(mem.accentColor)};"></span>` : ''}
        </div>
        <div class="w-full flex flex-col gap-1 mt-1">
          <div class="flex flex-wrap items-center gap-1">
            ${!future && st.due > 0 ? `<span class="w-2 h-2 rounded-full" title="Hábitos: ${st.done}/${st.due}" style="background: ${st.perfect ? '#A3E635' : (st.done > 0 ? '#FACC48' : 'rgba(139,147,162,0.3)')};"></span>` : ''}
            ${items.slice(0, 3).map((it) => `<span class="w-2 h-2 rounded-sm" style="background: ${toneColor(it.color)}; opacity: ${it.done ? '0.45' : '1'};"></span>`).join('')}
            ${items.length > 3 ? `<span class="text-[9px] font-bold tnum" style="color: var(--hl-text-muted);">+${items.length - 3}</span>` : ''}
          </div>
          <span class="hidden sm:block text-[10px] truncate w-full" style="color: var(--hl-text-muted);">
            ${items[0] ? escapeHtml(items[0].title) : ''}
          </span>
        </div>
      </button>
    `;
  }).join('');

  const selItems = dayItemsMap.get(selected) || [];
  const selMem = memoryMap.get(selected) || null;
  const selSt = dayStat(state.habits, state.log, selected);

  container.innerHTML = `
    <div class="flex flex-wrap items-end justify-between gap-4 mb-5">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Calendário Mensal</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Tarefas, eventos, hábitos e memórias em um único ritmo</p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" id="cal-prev-btn" class="liquid-btn-icon" aria-label="Mês anterior">${iconSvg('chevronLeft', 'w-4 h-4')}</button>
        <span class="px-3.5 py-2 rounded-full text-sm font-extrabold min-w-[140px] text-center" style="background: var(--hl-surface); border: 1px solid var(--hl-border);">${formatMonthLabel(monthKey)}</span>
        <button type="button" id="cal-next-btn" class="liquid-btn-icon" aria-label="Próximo mês">${iconSvg('chevronRight', 'w-4 h-4')}</button>
        <button type="button" id="cal-today-btn" class="liquid-btn liquid-btn-sm">Hoje</button>
      </div>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div class="xl:col-span-8 hl-card rounded-[1.25rem] p-4 sm:p-5">
        <div class="grid grid-cols-7 gap-1.5 mb-2 text-center">
          ${WEEKDAYS_MON_FIRST.map((w) => `<span class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">${w.short}</span>`).join('')}
        </div>
        <div class="grid grid-cols-7 gap-1.5">${gridHtml}</div>
        <div class="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t text-[11px]" style="border-color: var(--hl-border); color: var(--hl-text-muted);">
          <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full" style="background:#A3E635;"></span> Hábitos perfeitos</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:#B197FC;"></span> Tarefa/Evento</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full" style="background:#FF6B9D;"></span> Memória do dia</span>
        </div>
      </div>

      <aside class="xl:col-span-4 space-y-3.5">
        <div class="hl-card rounded-[1.25rem] p-5 space-y-4">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Dia selecionado</p>
              <h2 class="text-base font-extrabold mt-0.5">${formatLongDatePt(selected)}</h2>
            </div>
            <button type="button" id="cal-day-add-btn" class="liquid-btn liquid-btn-sm">${iconSvg('plus', 'w-3.5 h-3.5')}<span>Adicionar</span></button>
          </div>

          <div class="p-3 rounded-2xl flex items-center justify-between gap-2" style="background: var(--hl-surface-2);">
            <div class="text-xs">
              <div class="font-bold tnum">${selSt.done}/${selSt.due} hábitos concluídos</div>
              <div style="color: var(--hl-text-muted);">${selSt.perfect ? 'Dia perfeito' : 'Progresso registrado'}</div>
            </div>
            ${selected <= TODAY_STR ? `<button type="button" id="cal-open-today-btn" class="liquid-chip !min-h-[30px] !px-2.5 !text-[11px]">Abrir no Hoje →</button>` : ''}
          </div>

          <div class="space-y-2">
            <h3 class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Tarefas e eventos</h3>
            ${selItems.length ? selItems.map((it) => `
              <div class="flex items-center gap-2.5 p-2.5 rounded-xl border" style="background: var(--hl-surface-2); border-color: var(--hl-border);">
                <button type="button" data-cal-toggle="${it.id}" aria-pressed="${it.done ? 'true' : 'false'}" aria-label="${it.done ? 'Reabrir' : 'Concluir'} ${escapeHtml(it.title)}"
                  class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border"
                  style="${it.done ? `background: ${toneColor(it.color)}; color: #0f1115; border-color: transparent;` : 'border-color: var(--hl-border-strong); color: transparent;'}">
                  ${iconSvg('check', 'w-3.5 h-3.5')}
                </button>
                <div class="flex-1 min-w-0">
                  <div class="text-xs font-bold truncate ${it.done ? 'line-through opacity-60' : ''}">${escapeHtml(it.title)}</div>
                  <div class="text-[11px]" style="color: var(--hl-text-muted);">${it.type === 'event' ? 'Evento' : 'Tarefa'}${it.time ? ` · ${escapeHtml(it.time)}` : ''}</div>
                </div>
                <button type="button" data-cal-edit="${it.id}" class="p-1.5 rounded-lg opacity-75 hover:opacity-100" aria-label="Editar ${escapeHtml(it.title)}">${iconSvg('edit', 'w-3.5 h-3.5')}</button>
                <button type="button" data-cal-del="${it.id}" class="p-1.5 rounded-lg opacity-75 hover:opacity-100" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(it.title)}">${iconSvg('trash', 'w-3.5 h-3.5')}</button>
              </div>
            `).join('') : `<p class="text-xs py-2" style="color: var(--hl-text-muted);">Nenhum item agendado para este dia.</p>`}
          </div>

          <div class="pt-2 border-t" style="border-color: var(--hl-border);">
            <div class="flex items-center justify-between mb-2">
              <h3 class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Memória</h3>
              <button type="button" id="cal-mem-btn" class="text-xs font-bold hover:underline" style="color: var(--hl-rose-text);">${selMem ? 'Editar' : '+ Guardar'}</button>
            </div>
            ${selMem ? `
              <div class="rounded-xl p-3 text-xs" style="background: var(--hl-surface-2);">
                <p class="font-semibold">${escapeHtml(selMem.caption)}</p>
              </div>
            ` : `<p class="text-xs" style="color: var(--hl-text-muted);">Sem memória registrada neste dia.</p>`}
          </div>
        </div>
      </aside>
    </div>
  `;

  container.querySelector('#cal-prev-btn').addEventListener('click', () => { state.calendarMonth = shiftMonth(state.calendarMonth, -1); triggerRender(); });
  container.querySelector('#cal-next-btn').addEventListener('click', () => { state.calendarMonth = shiftMonth(state.calendarMonth, 1); triggerRender(); });
  container.querySelector('#cal-today-btn').addEventListener('click', () => {
    state.calendarMonth = TODAY_STR.slice(0, 7);
    state.calendarSelectedDay = TODAY_STR;
    triggerRender();
  });
  container.querySelectorAll('[data-cal-day]').forEach((btn) => {
    btn.addEventListener('click', () => { state.calendarSelectedDay = btn.dataset.calDay; triggerRender(); });
  });
  container.querySelector('#cal-day-add-btn').addEventListener('click', () => callbacks.openPlannerModal(null, selected));
  container.querySelector('#cal-open-today-btn')?.addEventListener('click', () => {
    state.selectedDay = selected;
    navigateTo('today', 'today');
  });
  container.querySelector('#cal-mem-btn').addEventListener('click', () => callbacks.openMemoryModal(selected));
  container.querySelectorAll('[data-cal-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => togglePlannerItemToCloud(btn.dataset.calToggle));
  });
  container.querySelectorAll('[data-cal-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const it = state.plannerItems.find((x) => x.id === btn.dataset.calEdit);
      if (it) callbacks.openPlannerModal(it, it.date);
    });
  });
  container.querySelectorAll('[data-cal-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const it = state.plannerItems.find((x) => x.id === btn.dataset.calDel);
      if (!it) return;
      const ok = await confirmAction({ title: 'Excluir item da agenda?', message: `"${it.title}" será removido do calendário.` });
      if (!ok) return;
      await deletePlannerItemFromCloud(it.id);
      showToast('Item removido', '#FB7185');
    });
  });
}
