import { MOODS, MONTHS_SHORT, WEEKDAYS_MON_FIRST } from '../constants.js';
import { flameSvg, iconSvg } from '../icons.js';
import { navigateTo, state, toneColor, triggerRender } from '../state.js';
import {
  DAYS_UNTIL_TODAY, TODAY_STR, YEAR, YEAR_DAYS, dayStat, daysUntilDate, escapeHtml,
  formatBRL, formatLongDatePt, formatMonthLabel, formatNumberPt, formatShortDatePt,
  getMonthGridDays, getMoodMeta, got, habitStreak, hexToRgba, isDone, isDue,
  memoryGradientBg, parseDate, perfectDayStats, shadeForRatio, shiftMonth
} from '../utils.js';
import { deleteJournalEntryFromCloud, ensureSignedIn } from '../cloud.js';
import { confirmAction, launchConfetti, showToast } from '../ui/feedback.js';
import { bindSegmentedBar, renderSegmentedBar } from '../ui/segmentedBar.js';

let replayInterval = null;
export function stopYearReplay() {
  if (replayInterval) { clearInterval(replayInterval); replayInterval = null; }
}

export function renderJourneyTabView(container, callbacks) {
  const sub = state.subTab.journey;

  container.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      ${renderSegmentedBar('journey-seg', [
        { id: 'plan', label: 'Plano', icon: 'compass' },
        { id: 'journal', label: 'Diário', icon: 'bookOpen' },
        { id: 'memories', label: 'Memórias', icon: 'memory' },
        { id: 'insights', label: 'Insights', icon: 'barChart' }
      ], sub, 'Seções da Jornada')}
      ${sub === 'journal' ? `
        <button type="button" id="jrn-new-btn" class="liquid-btn-primary">${iconSvg('plus', 'w-4 h-4')}<span>Nova entrada</span></button>
      ` : (sub === 'memories' ? `
        <button type="button" id="mem-new-btn" class="liquid-btn-primary">${iconSvg('memory', 'w-4 h-4')}<span>Memória de hoje</span></button>
      ` : '')}
    </div>
    <div id="journey-sub-content"></div>
  `;

  container.querySelector('#jrn-new-btn')?.addEventListener('click', () => callbacks.openJournalModal(null));
  container.querySelector('#mem-new-btn')?.addEventListener('click', () => callbacks.openMemoryModal(TODAY_STR));

  const slot = container.querySelector('#journey-sub-content');
  if (sub === 'journal') renderJournalView(slot, callbacks);
  else if (sub === 'memories') renderMemoriesView(slot, callbacks);
  else if (sub === 'insights') renderInsightsView(slot);
  else renderPlanAndYearWallView(slot, callbacks);

  bindSegmentedBar(container, 'journey-seg', (nextSub) => {
    stopYearReplay();
    navigateTo('journey', nextSub);
  });
}

// =========================================================================
// SUB-VIEW 1: PLANO DO ANO (LUME BENTO) + MURAL ANUAL HEATMAP (RITMA)
// =========================================================================
function renderPlanAndYearWallView(container, callbacks) {
  const filterId = state.yearFilter;
  const filteredHabit = filterId === 'all' ? null : state.habits.find((h) => h.id === filterId);
  const accent = filteredHabit ? toneColor(filteredHabit.color) : '#A3E635';

  // Lume Bento metrics
  const pYear = state.planYear || 2027;
  const endOfYear = `${YEAR}-12-31`;
  const daysToTarget = pYear > YEAR ? Math.max(0, daysUntilDate(`${pYear}-01-01`)) : Math.max(0, daysUntilDate(endOfYear));
  const yearElapsedPct = Math.min(100, Math.round((DAYS_UNTIL_TODAY.length / YEAR_DAYS.length) * 100));

  const allStats = perfectDayStats(state.habits, state.log, TODAY_STR);
  const totalDreamPct = state.goals.length
    ? Math.round(state.goals.reduce((s, g) => s + Math.min(1, Number(g.currentAmount || 0) / Math.max(1, Number(g.targetAmount || 1))), 0) / state.goals.length * 100)
    : 0;
  const doneTasks = state.plannerItems.filter((i) => i.done).length;
  const taskPct = state.plannerItems.length ? Math.round((doneTasks / state.plannerItems.length) * 100) : 0;
  const habitYearRate = (() => {
    let due = 0, done = 0;
    for (const d of DAYS_UNTIL_TODAY) { const st = dayStat(state.habits, state.log, d); due += st.due; done += st.done; }
    return due > 0 ? Math.round((done / due) * 100) : 0;
  })();
  const overallPct = Math.round((habitYearRate * 0.45) + (totalDreamPct * 0.35) + (taskPct * 0.2));
  const pinnedGoals = state.goals.filter((g) => g.pinned).slice(0, 4);

  // Ritma Annual Heatmap math
  let bestStreak = 0, perfectCount = 0, partialCount = 0, run = 0;
  const monthlyRates = Array.from({ length: 12 }, () => ({ done: 0, due: 0 }));
  const dayRatioMap = {};
  for (const d of YEAR_DAYS) {
    if (d > TODAY_STR) { dayRatioMap[d] = -1; continue; }
    const m = Number(d.slice(5, 7)) - 1;
    if (filteredHabit) {
      if (!isDue(filteredHabit, d)) { dayRatioMap[d] = 0; continue; }
      monthlyRates[m].due++;
      const r = Math.min(1, got(state.log, filteredHabit, d) / filteredHabit.target);
      dayRatioMap[d] = r;
      if (r >= 1) { monthlyRates[m].done++; perfectCount++; run++; if (run > bestStreak) bestStreak = run; }
      else { if (r > 0) partialCount++; run = 0; }
    } else {
      const st = dayStat(state.habits, state.log, d);
      monthlyRates[m].due += st.due; monthlyRates[m].done += st.done;
      dayRatioMap[d] = st.due > 0 ? st.done / st.due : 0;
      if (st.perfect) { perfectCount++; run++; if (run > bestStreak) bestStreak = run; }
      else { if (st.done > 0 || st.part > 0) partialCount++; run = 0; }
    }
  }

  const activeStreak = filteredHabit ? habitStreak(state.log, filteredHabit, TODAY_STR) : allStats.activeStreak;
  const daysRemaining = YEAR_DAYS.length - DAYS_UNTIL_TODAY.length;

  const jan1 = new Date(YEAR, 0, 1);
  const startOffset = (jan1.getDay() + 6) % 7;
  const paddedCells = [...Array(startOffset).fill(null), ...YEAR_DAYS];
  while (paddedCells.length % 7 !== 0) paddedCells.push(null);
  const totalWeeks = paddedCells.length / 7;

  const monthCols = [];
  let lastMonth = -1;
  for (let w = 0; w < totalWeeks; w++) {
    const firstValid = paddedCells.slice(w * 7, w * 7 + 7).find(Boolean);
    if (firstValid) {
      const m = Number(firstValid.slice(5, 7)) - 1;
      if (m !== lastMonth) { monthCols.push({ col: w, label: MONTHS_SHORT[m] }); lastMonth = m; }
    }
  }

  let weekColsHtml = '';
  for (let w = 0; w < totalWeeks; w++) {
    let colCells = '';
    for (let r = 0; r < 7; r++) {
      const d = paddedCells[w * 7 + r];
      if (!d) colCells += `<div class="w-[13px] h-[13px] rounded-[3.5px] opacity-0"></div>`;
      else {
        const future = d > TODAY_STR;
        const ratio = dayRatioMap[d] || 0;
        colCells += `<button type="button" data-wall-day="${d}" data-ratio="${ratio.toFixed(2)}" aria-label="${formatShortDatePt(d)}" class="year-cell w-[13px] h-[13px] rounded-[3.5px] block ${future ? 'opacity-35 pointer-events-none' : ''}" style="background-color: ${future ? 'transparent' : shadeForRatio(ratio, accent)}; border: ${future ? '1px solid var(--hl-border)' : 'none'};"></button>`;
      }
    }
    weekColsHtml += `<div class="flex flex-col gap-[3.5px]">${colCells}</div>`;
  }

  let monthLabelsHtml = '';
  for (let w = 0; w < totalWeeks; w++) {
    const hit = monthCols.find((mc) => mc.col === w);
    monthLabelsHtml += `<div class="w-[13px] text-[10px] font-semibold overflow-visible whitespace-nowrap" style="color: var(--hl-text-muted);">${hit ? hit.label : ''}</div>`;
  }

  const filterPills = [
    `<button type="button" data-year-filter="all" class="liquid-chip ${filterId === 'all' ? 'is-active' : ''}">Todos os hábitos</button>`,
    ...state.habits.map((h) => `
      <button type="button" data-year-filter="${h.id}" class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap"
        style="${filterId === h.id ? `background-color: ${h.color}; color: #0f1115;` : 'background-color: var(--hl-surface); color: var(--hl-text-muted); border: 1px solid var(--hl-border);'}">
        <span class="w-2 h-2 rounded-full" aria-hidden="true" style="background: ${filterId === h.id ? '#0f1115' : h.color};"></span>
        <span>${escapeHtml(h.name)}</span>
      </button>
    `)
  ].join('');

  const monthlyBarsHtml = monthlyRates.map((m, idx) => {
    const pct = m.due > 0 ? Math.round((m.done / m.due) * 100) : 0;
    return `
      <div class="flex-1 flex flex-col items-center gap-1.5" title="${MONTHS_SHORT[idx]}: ${pct}%">
        <div class="w-full h-24 rounded-md flex items-end overflow-hidden" style="background-color: var(--hl-surface-2);">
          <div class="w-full rounded-t-md transition-all duration-500" style="height: ${Math.max(4, pct)}%; background-color: ${pct >= 80 ? accent : hexToRgba(accent, 0.55)};"></div>
        </div>
        <span class="text-[10px] font-semibold" style="color: var(--hl-text-muted);">${MONTHS_SHORT[idx][0]}</span>
      </div>
    `;
  }).join('');

  const achievements = [
    { title: 'Primeiro Dia', desc: '1 dia perfeito', cur: allStats.perfectDays, target: 1, color: '#FACC48' },
    { title: 'Semana Perfeita', desc: '7 dias seguidos', cur: allStats.bestStreak, target: 7, color: '#38BDF8' },
    { title: 'Mês de Ouro', desc: '30 dias seguidos', cur: allStats.bestStreak, target: 30, color: '#B197FC' },
    { title: 'Centenário', desc: '100 dias perfeitos', cur: allStats.perfectDays, target: 100, color: '#A3E635' },
    { title: 'Lenda Anual', desc: '250 dias perfeitos', cur: allStats.perfectDays, target: 250, color: '#FF7A45' },
    { title: 'Mil Check-ins', desc: '1.000 marcações', cur: allStats.totalCheckins, target: 1000, color: '#34D399' }
  ];

  container.innerHTML = `
    <!-- LUME PLANO DO ANO BENTO -->
    <section aria-label="Plano ${pYear}" class="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-6">
      <div class="lg:col-span-6 hl-card rounded-[1.25rem] p-5 flex flex-col justify-between gap-4 relative overflow-hidden"
        style="background: linear-gradient(135deg, rgba(217,129,82,0.14) 0%, var(--hl-surface) 60%);">
        <div class="flex items-start justify-between gap-3">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest" style="background: rgba(255,122,69,0.16); color: var(--hl-peach-text);">
              ${iconSvg('sparkle', 'w-3 h-3')} Plano ${pYear} · Palavra: ${escapeHtml(state.yearWord || 'Presença')}
            </span>
            <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug mt-3">
              “${escapeHtml(state.yearMotto || 'Um ritual diário leve.')}”
            </h1>
          </div>
          <button type="button" id="edit-plan-btn" class="liquid-btn-icon !w-10 !h-10 shrink-0" aria-label="Editar lema e ano do plano" title="Editar lema do ano">
            ${iconSvg('edit', 'w-4 h-4')}
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-xs" style="color: var(--hl-text-muted);">
          <span class="inline-flex items-center gap-1.5">${iconSvg('memory', 'w-3.5 h-3.5')} <strong class="tnum">${state.memories.length}</strong> memórias</span>
          <span class="inline-flex items-center gap-1.5">${iconSvg('bookOpen', 'w-3.5 h-3.5')} <strong class="tnum">${state.journalEntries.length}</strong> páginas no diário</span>
          <span class="inline-flex items-center gap-1.5">${iconSvg('target', 'w-3.5 h-3.5')} <strong class="tnum">${state.goals.length}</strong> sonhos</span>
        </div>
      </div>

      <div class="lg:col-span-3 hl-card rounded-[1.25rem] p-5 flex flex-col items-center justify-center text-center">
        <div class="text-[10px] font-bold uppercase tracking-widest mb-2" style="color: var(--hl-text-muted);">
          ${pYear > YEAR ? `Contagem para ${pYear}` : `Dias restantes em ${YEAR}`}
        </div>
        <div class="text-4xl font-extrabold tnum leading-none" style="color: var(--hl-peach-text);">${daysToTarget}</div>
        <div class="text-xs mt-1" style="color: var(--hl-text-muted);">dias · ${yearElapsedPct}% de ${YEAR} vivido</div>
        <div class="w-full h-1.5 rounded-full overflow-hidden mt-3" style="background: var(--hl-surface-2);">
          <div class="h-full rounded-full" style="width: ${yearElapsedPct}%; background: linear-gradient(90deg, #FACC48, #FF7A45);"></div>
        </div>
      </div>

      <div class="lg:col-span-3 hl-card rounded-[1.25rem] p-5 flex flex-col justify-between gap-2">
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-bold uppercase tracking-widest" style="color: var(--hl-text-muted);">Progresso geral</span>
          <span class="text-xl font-extrabold tnum" style="color: var(--hl-lime-text);">${overallPct}%</span>
        </div>
        <div class="space-y-2 text-[11px] tnum">
          <div><div class="flex justify-between mb-1"><span>Hábitos</span><strong>${habitYearRate}%</strong></div><div class="h-1.5 rounded-full overflow-hidden" style="background: var(--hl-surface-2);"><div class="h-full rounded-full" style="width:${habitYearRate}%; background:#A3E635;"></div></div></div>
          <div><div class="flex justify-between mb-1"><span>Sonhos</span><strong>${totalDreamPct}%</strong></div><div class="h-1.5 rounded-full overflow-hidden" style="background: var(--hl-surface-2);"><div class="h-full rounded-full" style="width:${totalDreamPct}%; background:#FF7A45;"></div></div></div>
          <div><div class="flex justify-between mb-1"><span>Agenda</span><strong>${taskPct}%</strong></div><div class="h-1.5 rounded-full overflow-hidden" style="background: var(--hl-surface-2);"><div class="h-full rounded-full" style="width:${taskPct}%; background:#B197FC;"></div></div></div>
        </div>
      </div>
    </section>

    <!-- Mural de Sonhos Strip -->
    ${pinnedGoals.length ? `
      <section aria-label="Mural de sonhos" class="mb-6">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-xs font-bold uppercase tracking-widest" style="color: var(--hl-text-muted);">Mural de sonhos</h2>
          <button type="button" id="plan-goto-dreams" class="text-xs font-bold hover:underline" style="color: var(--hl-peach-text);">Gerenciar todos →</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          ${pinnedGoals.map((g) => {
            const pct = Math.min(100, Math.round((Number(g.currentAmount || 0) / Math.max(1, Number(g.targetAmount || 1))) * 100));
            const col = toneColor(g.color);
            return `
              <button type="button" data-open-aporte="${g.id}" class="hl-card rounded-2xl p-4 text-left flex items-center gap-3 hover:opacity-95">
                <div class="relative w-12 h-12 flex items-center justify-center shrink-0">
                  <svg class="w-12 h-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                    <circle cx="24" cy="24" r="19" fill="none" stroke="rgba(139,147,162,0.2)" stroke-width="4"></circle>
                    <circle cx="24" cy="24" r="19" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="119.4" stroke-dashoffset="${(119.4 * (1 - pct / 100)).toFixed(1)}"></circle>
                  </svg>
                  <span class="absolute text-[10px] font-extrabold tnum">${pct}%</span>
                </div>
                <div class="min-w-0">
                  <div class="text-xs font-extrabold truncate">${escapeHtml(g.title)}</div>
                  <div class="text-[11px] tnum" style="color: var(--hl-text-muted);">${g.unit === 'R$' ? formatBRL(g.currentAmount, false) : `${g.currentAmount} ${escapeHtml(g.unit)}`}</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </section>
    ` : ''}

    <!-- RITMA MURAL ANUAL HEATMAP -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
      <div>
        <div class="flex items-center gap-3">
          <h2 class="text-2xl sm:text-3xl font-extrabold tracking-tight tnum">Mural ${YEAR}</h2>
          <span id="replay-date-badge" class="hidden px-2.5 py-1 rounded-full text-xs font-bold tnum" style="background: rgba(163,230,53,0.16); color: var(--hl-lime-text);"></span>
        </div>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">
          ${perfectCount} ${filteredHabit ? 'dias concluídos' : 'dias perfeitos'} · ${daysRemaining} dias restantes no ano
        </p>
      </div>
      <button type="button" id="replay-year-btn" class="liquid-btn-lime self-start sm:self-auto" data-glass-style="regular" data-glass-interactive="true">
        ${iconSvg('playSolid', 'w-3.5 h-3.5 shrink-0')}
        <span>Reproduzir ano</span>
      </button>
    </div>

    <div class="flex items-center gap-2 overflow-x-auto pb-2 mb-4 hl-scroll">${filterPills}</div>

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start mb-6">
      <div class="xl:col-span-9 hl-card rounded-[1.25rem] p-5 overflow-hidden">
        <div class="overflow-x-auto hl-scroll pb-2">
          <div class="inline-block min-w-max">
            <div class="flex gap-[3.5px] pl-8 mb-2">${monthLabelsHtml}</div>
            <div class="flex items-start">
              <div class="flex flex-col gap-[3.5px] pr-2.5 text-[10px] font-semibold" style="color: var(--hl-text-muted);">
                <span class="h-[13px] leading-[13px]">Seg</span><span class="h-[13px]"></span>
                <span class="h-[13px] leading-[13px]">Qua</span><span class="h-[13px]"></span>
                <span class="h-[13px] leading-[13px]">Sex</span><span class="h-[13px]"></span>
                <span class="h-[13px] leading-[13px]">Dom</span>
              </div>
              <div id="year-wall-grid" class="flex gap-[3.5px]">${weekColsHtml}</div>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t text-xs" style="border-color: var(--hl-border); color: var(--hl-text-muted);">
          <div class="flex items-center gap-1.5">
            <span>Menos</span>
            <span class="w-3 h-3 rounded-[3px]" style="background: var(--hl-empty-cell);"></span>
            <span class="w-3 h-3 rounded-[3px]" style="background: ${hexToRgba(accent, 0.25)};"></span>
            <span class="w-3 h-3 rounded-[3px]" style="background: ${hexToRgba(accent, 0.5)};"></span>
            <span class="w-3 h-3 rounded-[3px]" style="background: ${hexToRgba(accent, 0.76)};"></span>
            <span class="w-3 h-3 rounded-[3px]" style="background: ${accent};"></span>
            <span>Mais</span>
          </div>
          <span>Toque em qualquer dia para abrir no painel Hoje</span>
        </div>
      </div>

      <div class="xl:col-span-3 space-y-3.5">
        <div class="hl-card rounded-[1.25rem] p-4 space-y-3">
          <div class="flex items-center justify-between text-xs"><span style="color: var(--hl-text-muted);">Melhor sequência</span><span class="font-extrabold text-sm tnum">${bestStreak} dias</span></div>
          <div class="flex items-center justify-between text-xs"><span style="color: var(--hl-text-muted);">Sequência ativa</span><span class="font-extrabold text-sm tnum" style="color: #FB923C;">${activeStreak} dias</span></div>
          <div class="flex items-center justify-between text-xs"><span style="color: var(--hl-text-muted);">${filteredHabit ? 'Dias completos' : 'Dias perfeitos'}</span><span id="year-perfect-counter" class="font-extrabold text-sm tnum" style="color: ${accent};">${perfectCount}</span></div>
          <div class="flex items-center justify-between text-xs"><span style="color: var(--hl-text-muted);">Parciais / Ativos</span><span class="font-extrabold text-sm tnum">${partialCount} / ${perfectCount + partialCount}</span></div>
        </div>
        <div class="hl-card rounded-[1.25rem] p-4">
          <div class="text-[11px] font-bold uppercase tracking-wider mb-3" style="color: var(--hl-text-muted);">Consistência mensal</div>
          <div class="flex items-end gap-1.5">${monthlyBarsHtml}</div>
        </div>
      </div>
    </div>

    <div>
      <h2 class="text-xs font-bold uppercase tracking-widest mb-3" style="color: var(--hl-text-muted);">Marcos e Conquistas</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        ${achievements.map((a) => {
          const pct = Math.min(100, Math.round((a.cur / a.target) * 100));
          const unlocked = a.cur >= a.target;
          return `
            <div class="hl-card rounded-2xl p-3.5 flex flex-col items-center text-center">
              <div class="w-11 h-11 rounded-full flex items-center justify-center mb-2 ${unlocked ? '' : 'opacity-45 grayscale'}"
                style="background: ${hexToRgba(a.color, 0.16)}; color: ${a.color}; border: 2px solid ${unlocked ? a.color : 'var(--hl-border)'};">
                ${iconSvg(unlocked ? 'check' : 'clock', 'w-5 h-5')}
              </div>
              <div class="text-xs font-bold leading-tight">${a.title}</div>
              <div class="text-[10px] mt-0.5 mb-2" style="color: var(--hl-text-muted);">${a.desc}</div>
              <div class="w-full h-1.5 rounded-full overflow-hidden" style="background: var(--hl-surface-2);">
                <div class="h-full rounded-full" style="width: ${pct}%; background: ${a.color};"></div>
              </div>
              <div class="text-[10px] font-bold tnum mt-1" style="color: ${unlocked ? 'var(--hl-text)' : 'var(--hl-text-dim)'};">
                ${unlocked ? 'Desbloqueado' : `${Math.min(a.cur, a.target)} / ${a.target}`}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelector('#edit-plan-btn').addEventListener('click', () => callbacks.openYearPlanModal());
  container.querySelector('#plan-goto-dreams')?.addEventListener('click', () => navigateTo('goals', 'dreams'));
  container.querySelectorAll('[data-open-aporte]').forEach((b) => b.addEventListener('click', () => callbacks.openAporteModal(b.dataset.openAporte)));
  container.querySelectorAll('[data-year-filter]').forEach((btn) => {
    btn.addEventListener('click', () => { stopYearReplay(); state.yearFilter = btn.dataset.yearFilter; triggerRender(); });
  });

  const tooltip = document.getElementById('wall-tooltip');
  container.querySelectorAll('[data-wall-day]').forEach((cell) => {
    cell.addEventListener('mouseenter', () => {
      const d = cell.dataset.wallDay;
      const st = dayStat(state.habits, state.log, d);
      const rect = cell.getBoundingClientRect();
      const detail = filteredHabit
        ? `${got(state.log, filteredHabit, d)}/${filteredHabit.target} ${filteredHabit.unit || ''}`
        : `${st.done}/${st.due} hábitos ${st.perfect ? '· Dia perfeito!' : ''}`;
      tooltip.innerHTML = `<div class="font-bold">${formatShortDatePt(d)}</div><div class="opacity-80 mt-0.5">${escapeHtml(detail)}</div>`;
      tooltip.style.left = `${rect.left + rect.width / 2}px`;
      tooltip.style.top = `${rect.top - 8}px`;
      tooltip.style.opacity = '1';
    });
    cell.addEventListener('mouseleave', () => { tooltip.style.opacity = '0'; });
    cell.addEventListener('click', () => {
      tooltip.style.opacity = '0';
      stopYearReplay();
      state.selectedDay = cell.dataset.wallDay;
      navigateTo('today', 'today');
    });
  });

  const replayBtn = container.querySelector('#replay-year-btn');
  replayBtn.addEventListener('click', () => {
    if (replayInterval) { stopYearReplay(); renderPlanAndYearWallView(container, callbacks); return; }
    const allCells = Array.from(container.querySelectorAll('[data-wall-day]'))
      .filter((c) => c.dataset.wallDay <= TODAY_STR)
      .sort((a, b) => a.dataset.wallDay.localeCompare(b.dataset.wallDay));
    const badge = container.querySelector('#replay-date-badge');
    const perfCounter = container.querySelector('#year-perfect-counter');
    badge.classList.remove('hidden');
    for (const c of allCells) { c.style.backgroundColor = 'var(--hl-empty-cell)'; c.classList.remove('replay-cursor'); }
    replayBtn.innerHTML = `${iconSvg('pause', 'w-3.5 h-3.5 shrink-0')}<span>Parar replay</span>`;
    let idx = 0, runningPerfect = 0;
    replayInterval = setInterval(() => {
      if (idx > 0 && allCells[idx - 1]) allCells[idx - 1].classList.remove('replay-cursor');
      for (let step = 0; step < 2 && idx < allCells.length; step++) {
        const cell = allCells[idx];
        const ratio = Number(cell.dataset.ratio);
        cell.style.backgroundColor = shadeForRatio(ratio, accent);
        if (ratio >= 0.99) runningPerfect++;
        if (step === 1 || idx === allCells.length - 1) {
          cell.classList.add('replay-cursor');
          badge.textContent = formatShortDatePt(cell.dataset.wallDay);
          perfCounter.textContent = runningPerfect;
        }
        idx++;
      }
      if (idx >= allCells.length) {
        if (allCells[allCells.length - 1]) allCells[allCells.length - 1].classList.remove('replay-cursor');
        stopYearReplay();
        replayBtn.innerHTML = `${iconSvg('playSolid', 'w-3.5 h-3.5 shrink-0')}<span>Reproduzir ano</span>`;
        badge.textContent = 'Replay concluído!';
        launchConfetti(window.innerWidth / 2, window.innerHeight * 0.35, true, accent);
      }
    }, 24);
  });
}

// =========================================================================
// SUB-VIEW 2: DIÁRIO (6 MOODS + SEARCH)
// =========================================================================
function renderJournalView(container, callbacks) {
  const search = state.journalSearch.trim().toLowerCase();
  const filtered = state.journalEntries.filter((e) => {
    if (state.journalMoodFilter !== 'all' && e.mood !== state.journalMoodFilter) return false;
    if (search) {
      const hay = `${e.title} ${e.content} ${(e.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  // Mood summary bar
  const moodCounts = MOODS.map((m) => ({ ...m, count: state.journalEntries.filter((e) => e.mood === m.id).length }));

  container.innerHTML = `
    <div class="mb-4">
      <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Diário</h1>
      <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Reflexões leves com registro de humor e busca instantânea</p>
    </div>

    <div class="hl-card rounded-[1.25rem] p-4 mb-4 space-y-3">
      <div class="relative">
        <label for="jrn-search-input" class="sr-only">Buscar no diário</label>
        <span class="absolute left-3.5 top-1/2 -translate-y-1/2" style="color: var(--hl-text-muted);">${iconSvg('search', 'w-4 h-4')}</span>
        <input id="jrn-search-input" type="search" value="${escapeHtml(state.journalSearch)}" placeholder="Buscar por título, reflexão ou tag..." class="hl-input !pl-10" />
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button type="button" data-mood-filter="all" class="liquid-chip ${state.journalMoodFilter === 'all' ? 'is-active' : ''}">Todos (${state.journalEntries.length})</button>
        ${moodCounts.map((m) => `
          <button type="button" data-mood-filter="${m.id}" class="liquid-chip ${state.journalMoodFilter === m.id ? 'is-active' : ''}">
            ${iconSvg(m.icon, 'w-3.5 h-3.5')}
            <span>${m.label}</span>
            <span class="opacity-70 tnum">${m.count}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="space-y-3.5">
      ${filtered.length ? filtered.map((e) => {
        const m = getMoodMeta(e.mood);
        const col = toneColor(m.color);
        return `
          <article class="hl-card rounded-[1.25rem] p-5 space-y-2.5">
            <div class="flex items-start justify-between gap-3">
              <div class="space-y-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2 text-[11px]">
                  <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold" style="background: ${hexToRgba(col, 0.16)}; color: ${m.textVar};">
                    ${iconSvg(m.icon, 'w-3 h-3')}
                    <span>${m.label}</span>
                  </span>
                  <span style="color: var(--hl-text-muted);">${formatLongDatePt(e.date)}</span>
                </div>
                <h2 class="text-base font-extrabold leading-snug">${escapeHtml(e.title)}</h2>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" data-edit-je="${e.id}" class="p-2 rounded-lg opacity-75 hover:opacity-100" aria-label="Editar ${escapeHtml(e.title)}">${iconSvg('edit', 'w-4 h-4')}</button>
                <button type="button" data-del-je="${e.id}" class="p-2 rounded-lg opacity-75 hover:opacity-100" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(e.title)}">${iconSvg('trash', 'w-4 h-4')}</button>
              </div>
            </div>
            <p class="text-sm leading-relaxed max-w-[72ch]" style="color: var(--hl-text-muted);">${escapeHtml(e.content)}</p>
            ${Array.isArray(e.tags) && e.tags.length ? `
              <div class="flex flex-wrap gap-1.5 pt-1">
                ${e.tags.map((t) => `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--hl-surface-2); color: var(--hl-text-muted);">#${escapeHtml(t)}</span>`).join('')}
              </div>
            ` : ''}
          </article>
        `;
      }).join('') : `<div class="hl-card rounded-[1.25rem] p-8 text-center text-sm" style="color: var(--hl-text-muted);">Nenhuma entrada encontrada no diário.</div>`}
    </div>
  `;

  const searchIn = container.querySelector('#jrn-search-input');
  searchIn.addEventListener('input', () => {
    state.journalSearch = searchIn.value;
    const pos = searchIn.selectionStart;
    renderJournalView(container, callbacks);
    const nextIn = container.querySelector('#jrn-search-input');
    if (nextIn) { nextIn.focus(); nextIn.setSelectionRange(pos, pos); }
  });
  container.querySelectorAll('[data-mood-filter]').forEach((b) => b.addEventListener('click', () => { state.journalMoodFilter = b.dataset.moodFilter; triggerRender(); }));
  container.querySelectorAll('[data-edit-je]').forEach((b) => b.addEventListener('click', () => {
    const e = state.journalEntries.find((x) => x.id === b.dataset.editJe);
    if (e) callbacks.openJournalModal(e);
  }));
  container.querySelectorAll('[data-del-je]').forEach((b) => b.addEventListener('click', async () => {
    const e = state.journalEntries.find((x) => x.id === b.dataset.delJe);
    if (!e) return;
    if (!state.user) { await ensureSignedIn(); return; }
    const ok = await confirmAction({ title: `Excluir "${e.title}"?`, message: 'Esta página do diário será removida.' });
    if (!ok) return;
    await deleteJournalEntryFromCloud(e.id);
    showToast('Entrada removida', '#FB7185');
  }));
}

// =========================================================================
// SUB-VIEW 3: MEMÓRIAS (1/DAY CALENDAR + GALLERY)
// =========================================================================
function renderMemoriesView(container, callbacks) {
  const monthKey = state.memoriesMonth;
  const cells = getMonthGridDays(monthKey);
  const memoryMap = new Map(state.memories.map((m) => [m.date, m]));
  const monthMemories = state.memories.filter((m) => String(m.date || '').startsWith(monthKey));

  container.innerHTML = `
    <div class="flex flex-wrap items-end justify-between gap-4 mb-5">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Memórias</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Uma memória por dia para dar sentido ao ano planejado · ${state.memories.length} guardadas</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex items-center gap-1.5">
          <button type="button" id="mem-prev-btn" class="liquid-btn-icon !w-9 !h-9" aria-label="Mês anterior">${iconSvg('chevronLeft', 'w-4 h-4')}</button>
          <span class="px-3 py-1.5 rounded-full text-xs font-extrabold min-w-[116px] text-center" style="background: var(--hl-surface); border: 1px solid var(--hl-border);">${formatMonthLabel(monthKey)}</span>
          <button type="button" id="mem-next-btn" class="liquid-btn-icon !w-9 !h-9" aria-label="Próximo mês">${iconSvg('chevronRight', 'w-4 h-4')}</button>
        </div>
        <div class="flex gap-1">
          <button type="button" data-mem-view="calendar" class="liquid-chip ${state.memoriesView === 'calendar' ? 'is-active' : ''}">${iconSvg('calendarPlain', 'w-3.5 h-3.5')}<span>Calendário</span></button>
          <button type="button" data-mem-view="grid" class="liquid-chip ${state.memoriesView === 'grid' ? 'is-active' : ''}">${iconSvg('grid', 'w-3.5 h-3.5')}<span>Galeria</span></button>
        </div>
      </div>
    </div>

    ${state.memoriesView === 'calendar' ? `
      <div class="hl-card rounded-[1.25rem] p-4 sm:p-5">
        <div class="grid grid-cols-7 gap-2 mb-2 text-center">
          ${WEEKDAYS_MON_FIRST.map((w) => `<span class="text-[11px] font-bold uppercase" style="color: var(--hl-text-muted);">${w.short}</span>`).join('')}
        </div>
        <div class="grid grid-cols-7 gap-2">
          ${cells.map((d) => {
            if (!d) return `<div aria-hidden="true"></div>`;
            const mem = memoryMap.get(d);
            const dayNum = Number(d.slice(8, 10));
            const future = d > TODAY_STR;
            if (mem) {
              const mm = getMoodMeta(mem.mood);
              return `
                <button type="button" data-mem-open="${mem.id}" class="mem-day-btn group" aria-label="Ver memória de ${formatShortDatePt(d)}: ${escapeHtml(mem.caption)}"
                  style="background: ${escapeHtml(mem.photoDataUrl) ? '#111' : memoryGradientBg(mem.accentColor)};">
                  ${escapeHtml(mem.photoDataUrl) ? `<img src="${escapeHtml(mem.photoDataUrl)}" alt="${escapeHtml(mem.caption)}" class="w-full h-full object-cover" loading="lazy" />` : `<div class="absolute inset-0 flex items-center justify-center opacity-45 text-[#F2EFEA]">${iconSvg(mm.icon, 'w-6 h-6')}</div>`}
                  <div class="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25"></div>
                  <span class="absolute top-1.5 left-2 text-[11px] font-extrabold text-white tnum">${dayNum}</span>
                  <span class="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-full" style="background: ${mm.color};"></span>
                </button>
              `;
            }
            return `
              <button type="button" data-mem-create="${d}" ${future ? 'disabled' : ''}
                class="mem-day-btn flex flex-col items-center justify-center ${future ? 'opacity-30 pointer-events-none' : 'hover:opacity-90'}"
                aria-label="${future ? 'Data futura' : `Registrar memória de ${formatShortDatePt(d)}`}">
                <span class="text-xs sm:text-sm font-bold tnum" style="color: var(--hl-text-muted);">${dayNum}</span>
                ${!future ? `<span class="mt-0.5 text-[10px] opacity-50">${iconSvg('plus', 'w-3 h-3')}</span>` : ''}
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${(monthMemories.length ? monthMemories : state.memories).map((m) => {
          const mm = getMoodMeta(m.mood);
          return `
            <button type="button" data-mem-open="${m.id}" class="hl-card rounded-[1.25rem] overflow-hidden text-left group transition-transform hover:-translate-y-1">
              <div class="relative aspect-[4/3] w-full flex items-center justify-center overflow-hidden" style="background: ${memoryGradientBg(m.accentColor)};">
                ${m.photoDataUrl ? `<img src="${escapeHtml(m.photoDataUrl)}" alt="${escapeHtml(m.caption)}" class="w-full h-full object-cover" loading="lazy" />` : `<div class="text-[#F2EFEA]/70 flex flex-col items-center gap-2">${iconSvg(mm.icon, 'w-10 h-10')}<span class="text-[11px] font-bold uppercase tracking-wider">${mm.label}</span></div>`}
                <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold text-white tnum" style="background: rgba(15,17,21,0.62); backdrop-filter: blur(8px);">${formatShortDatePt(m.date)}</span>
              </div>
              <div class="p-4 space-y-1.5">
                <p class="text-sm font-semibold leading-snug line-clamp-2">${escapeHtml(m.caption)}</p>
                <div class="flex items-center gap-2 text-[11px]" style="color: var(--hl-text-muted);">
                  <span class="inline-flex items-center gap-1">${iconSvg(mm.icon, 'w-3 h-3')}${mm.label}</span>
                  ${m.location ? `<span>·</span><span class="inline-flex items-center gap-1 truncate">${iconSvg('mapPin', 'w-3 h-3')}${escapeHtml(m.location)}</span>` : ''}
                </div>
              </div>
            </button>
          `;
        }).join('') || `<div class="sm:col-span-2 lg:col-span-3 hl-card rounded-[1.25rem] p-8 text-center text-sm" style="color: var(--hl-text-muted);">Nenhuma memória guardada ainda.</div>`}
      </div>
    `}
  `;

  container.querySelector('#mem-prev-btn').addEventListener('click', () => { state.memoriesMonth = shiftMonth(state.memoriesMonth, -1); triggerRender(); });
  container.querySelector('#mem-next-btn').addEventListener('click', () => { state.memoriesMonth = shiftMonth(state.memoriesMonth, 1); triggerRender(); });
  container.querySelectorAll('[data-mem-view]').forEach((b) => b.addEventListener('click', () => { state.memoriesView = b.dataset.memView; triggerRender(); }));
  container.querySelectorAll('[data-mem-open]').forEach((b) => b.addEventListener('click', () => callbacks.openMemoryLightbox(b.dataset.memOpen)));
  container.querySelectorAll('[data-mem-create]').forEach((b) => b.addEventListener('click', () => callbacks.openMemoryModal(b.dataset.memCreate)));
}

// =========================================================================
// SUB-VIEW 4: INSIGHTS (RITMA + LUME CROSS-DOMAIN HIGHLIGHTS)
// =========================================================================
function renderInsightsView(container) {
  const filterId = state.insightsFilter;
  const range = state.insightsRange;
  const filteredHabit = filterId === 'all' ? null : state.habits.find((h) => h.id === filterId);
  const accent = filteredHabit ? toneColor(filteredHabit.color) : '#A3E635';
  const rangeDays = range === '4w' ? DAYS_UNTIL_TODAY.slice(-28) : (range === '12w' ? DAYS_UNTIL_TODAY.slice(-84) : DAYS_UNTIL_TODAY);

  let totalDue = 0, totalDone = 0, perfectInRange = 0;
  const dowBuckets = Array.from({ length: 7 }, () => ({ due: 0, done: 0 }));
  for (const d of rangeDays) {
    const dow = parseDate(d).getDay();
    if (filteredHabit) {
      if (!isDue(filteredHabit, d)) continue;
      totalDue++; dowBuckets[dow].due++;
      if (isDone(state.log, filteredHabit, d)) { totalDone++; dowBuckets[dow].done++; perfectInRange++; }
    } else {
      const st = dayStat(state.habits, state.log, d);
      totalDue += st.due; totalDone += st.done;
      dowBuckets[dow].due += st.due; dowBuckets[dow].done += st.done;
      if (st.perfect) perfectInRange++;
    }
  }

  const overallPct = totalDue > 0 ? Math.round((totalDone / totalDue) * 100) : 0;
  const numBars = range === '4w' ? 14 : 12;
  const chunkLen = Math.max(1, Math.ceil(rangeDays.length / numBars));
  const trendBars = [];
  for (let i = 0; i < numBars; i++) {
    const slice = rangeDays.slice(i * chunkLen, (i + 1) * chunkLen);
    if (!slice.length) continue;
    let sDue = 0, sDone = 0;
    for (const d of slice) {
      if (filteredHabit) { if (!isDue(filteredHabit, d)) continue; sDue++; if (isDone(state.log, filteredHabit, d)) sDone++; }
      else { const st = dayStat(state.habits, state.log, d); sDue += st.due; sDone += st.done; }
    }
    trendBars.push({ label: formatShortDatePt(slice[0]).slice(0, 6), pct: sDue > 0 ? Math.round((sDone / sDue) * 100) : 0 });
  }

  const dowList = WEEKDAYS_MON_FIRST.map((w) => {
    const b = dowBuckets[w.dow];
    return { ...w, pct: b.due > 0 ? Math.round((b.done / b.due) * 100) : 0 };
  });
  const bestDow = [...dowList].sort((a, b) => b.pct - a.pct)[0];
  const worstDow = [...dowList].sort((a, b) => a.pct - b.pct)[0];

  const breakdown = state.habits.map((h) => {
    let hDue = 0, hDone = 0;
    for (const d of rangeDays) { if (!isDue(h, d)) continue; hDue++; if (isDone(state.log, h, d)) hDone++; }
    return { habit: h, pct: hDue > 0 ? Math.round((hDone / hDue) * 100) : 0, streak: habitStreak(state.log, h, TODAY_STR) };
  }).sort((a, b) => b.pct - a.pct);

  const strongest = breakdown[0];
  const weakest = breakdown[breakdown.length - 1];
  const pStats = perfectDayStats(state.habits, state.log, TODAY_STR);
  const gR = 56, gCirc = 2 * Math.PI * gR, gOff = gCirc * (1 - overallPct / 100);

  // Lume cross-domain highlights
  const monthTx = state.transactions.filter((t) => String(t.date || '').startsWith(state.financeMonth));
  const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
  const savings = monthTx.filter((t) => t.type === 'expense' && t.bucket === 'savings').reduce((s, t) => s + Number(t.amount || 0), 0);
  const savingsRate = income > 0 ? Math.round((savings / income) * 100) : 0;

  const moodFreq = new Map();
  for (const e of state.journalEntries) moodFreq.set(e.mood, (moodFreq.get(e.mood) || 0) + 1);
  const topMoodEntry = Array.from(moodFreq.entries()).sort((a, b) => b[1] - a[1])[0];
  const topMood = topMoodEntry ? getMoodMeta(topMoodEntry[0]) : null;

  container.innerHTML = `
    <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Insights</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Consistência de hábitos, taxa de poupança e humor predominante</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <label for="insights-habit-select" class="sr-only">Filtrar por hábito</label>
        <select id="insights-habit-select" class="hl-input !w-auto !min-h-[38px] !py-1.5 !px-3.5 !rounded-full !text-xs font-semibold">
          <option value="all" ${filterId === 'all' ? 'selected' : ''}>Todos os hábitos</option>
          ${state.habits.map((h) => `<option value="${h.id}" ${filterId === h.id ? 'selected' : ''}>${escapeHtml(h.name)}</option>`).join('')}
        </select>
        <div class="flex gap-1">
          ${[{ id: '4w', label: '4 sem' }, { id: '12w', label: '12 sem' }, { id: 'year', label: 'Ano' }].map((opt) => `
            <button type="button" data-ins-range="${opt.id}" class="liquid-chip ${range === opt.id ? 'is-active' : ''}">${opt.label}</button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
      <div class="hl-card rounded-[1.25rem] p-5 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Taxa de conclusão</span>
          <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" style="background: ${hexToRgba(accent, 0.16)}; color: var(--hl-text);">${rangeDays.length} dias</span>
        </div>
        <div class="flex items-center justify-center py-2">
          <div class="relative w-36 h-36 flex items-center justify-center">
            <svg class="w-36 h-36 -rotate-90" viewBox="0 0 140 140" role="img" aria-label="${overallPct}% de conclusão">
              <circle cx="70" cy="70" r="${gR}" fill="none" stroke="rgba(139,147,162,0.16)" stroke-width="11"></circle>
              <circle cx="70" cy="70" r="${gR}" fill="none" stroke="${accent}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${gCirc.toFixed(1)}" stroke-dashoffset="${gOff.toFixed(1)}" style="transition: stroke-dashoffset 0.5s ease;"></circle>
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <span class="text-3xl font-extrabold tnum">${overallPct}%</span>
              <span class="text-[11px]" style="color: var(--hl-text-muted);">${totalDone}/${totalDue}</span>
            </div>
          </div>
        </div>
        <p class="text-xs text-center" style="color: var(--hl-text-muted);">${perfectInRange} ${filteredHabit ? 'dias completos' : 'dias perfeitos'} no período</p>
      </div>

      <div class="hl-card rounded-[1.25rem] p-5 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-4">
          <span class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Tendência histórica</span>
          <span class="text-[11px] tnum" style="color: var(--hl-text-muted);">Média ${overallPct}%</span>
        </div>
        <div class="flex items-end gap-1.5 h-36 pt-2">
          ${trendBars.map((tb) => `
            <div class="flex-1 h-full flex flex-col items-center justify-end gap-1" title="${tb.label}: ${tb.pct}%">
              <div class="w-full h-full flex items-end">
                <div class="w-full rounded-t-md" style="height: ${Math.max(6, tb.pct)}%; background-color: ${tb.pct >= 80 ? accent : hexToRgba(accent, 0.52)};"></div>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="flex justify-between text-[10px] font-semibold mt-2" style="color: var(--hl-text-dim);">
          <span>${trendBars[0]?.label || ''}</span><span>${trendBars[Math.floor(trendBars.length / 2)]?.label || ''}</span><span>${trendBars[trendBars.length - 1]?.label || ''}</span>
        </div>
      </div>

      <div class="hl-card rounded-[1.25rem] p-5 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-4">
          <span class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Por dia da semana</span>
          <span class="text-[11px] font-semibold" style="color: var(--hl-lime-text);">Melhor: ${bestDow?.short || '-'}</span>
        </div>
        <div class="flex items-end gap-2 h-36 pt-2">
          ${dowList.map((dw) => {
            const isBest = bestDow && dw.dow === bestDow.dow;
            return `
              <div class="flex-1 h-full flex flex-col items-center justify-end gap-1.5" title="${dw.short}: ${dw.pct}%">
                <span class="text-[10px] font-bold tnum" style="color: ${isBest ? 'var(--hl-lime-text)' : 'var(--hl-text-muted)'};">${dw.pct}%</span>
                <div class="w-full flex-1 flex items-end rounded-md overflow-hidden" style="background: var(--hl-surface-2);">
                  <div class="w-full rounded-t-md" style="height: ${Math.max(8, dw.pct)}%; background: ${isBest ? accent : hexToRgba(accent, 0.48)};"></div>
                </div>
                <span class="text-[11px] font-bold" style="color: ${isBest ? 'var(--hl-text)' : 'var(--hl-text-muted)'};">${dw.letter}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div class="lg:col-span-7 hl-card rounded-[1.25rem] p-5">
        <h2 class="text-xs font-bold uppercase tracking-widest mb-4" style="color: var(--hl-text-muted);">Desempenho por hábito</h2>
        <div class="space-y-3.5">
          ${breakdown.map((item) => `
            <div>
              <div class="flex items-center justify-between gap-2 text-xs mb-1.5">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style="background: ${hexToRgba(item.habit.color, 0.16)}; color: ${toneColor(item.habit.color)};">${iconSvg(item.habit.icon, 'w-3.5 h-3.5')}</span>
                  <span class="font-bold truncate">${escapeHtml(item.habit.name)}</span>
                </div>
                <div class="flex items-center gap-3 shrink-0 tnum">
                  <span class="inline-flex items-center gap-1 text-[11px] font-semibold" style="color: var(--hl-text-muted);"><span style="color: #FB923C;">${flameSvg('w-3 h-3')}</span>${item.streak}</span>
                  <span class="font-extrabold w-9 text-right">${item.pct}%</span>
                </div>
              </div>
              <div class="w-full h-2 rounded-full overflow-hidden" style="background-color: var(--hl-surface-2);">
                <div class="h-full rounded-full" style="width: ${item.pct}%; background-color: ${toneColor(item.habit.color)};"></div>
              </div>
            </div>
          `).join('') || `<p class="text-xs" style="color: var(--hl-text-muted);">Adicione hábitos para acompanhar o desempenho.</p>`}
        </div>
      </div>

      <div class="lg:col-span-5 hl-card rounded-[1.25rem] p-5 flex flex-col justify-between gap-5">
        <div>
          <h2 class="text-xs font-bold uppercase tracking-widest mb-4" style="color: var(--hl-text-muted);">Destaques integrados</h2>
          <ul class="space-y-3 text-xs sm:text-sm leading-relaxed">
            ${strongest ? `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(163,230,53,0.16); color: var(--hl-lime-text);">${iconSvg('star', 'w-3.5 h-3.5')}</span><span><strong>${escapeHtml(strongest.habit.name)}</strong> é o mais sólido (<strong>${strongest.pct}%</strong>, sequência ${strongest.streak}d).</span></li>` : ''}
            ${weakest && breakdown.length > 1 ? `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(255,122,69,0.16); color: var(--hl-peach-text);">${iconSvg('alertCircle', 'w-3.5 h-3.5')}</span><span><strong>${escapeHtml(weakest.habit.name)}</strong> (${weakest.pct}%) tem a maior margem para ganho de consistência.</span></li>` : ''}
            ${bestDow && worstDow ? (() => {
              const dowPt = { 0: 'aos domingos', 1: 'às segundas', 2: 'às terças', 3: 'às quartas', 4: 'às quintas', 5: 'às sextas', 6: 'aos sábados' };
              return `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(56,189,248,0.16); color: var(--hl-sky-text);">${iconSvg('trendingUp', 'w-3.5 h-3.5')}</span><span>Você rende melhor <strong>${dowPt[bestDow.dow]} (${bestDow.pct}%)</strong> e desacelera mais <strong>${dowPt[worstDow.dow]} (${worstDow.pct}%)</strong>.</span></li>`;
            })() : ''}
            ${topMood ? `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: ${hexToRgba(topMood.color, 0.16)}; color: ${topMood.textVar};">${iconSvg(topMood.icon, 'w-3.5 h-3.5')}</span><span>Humor predominante no diário: <strong>${topMood.label}</strong> (${topMoodEntry[1]} ${topMoodEntry[1] === 1 ? 'registro' : 'registros'}).</span></li>` : ''}
            <li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(52,211,153,0.16); color: var(--hl-mint-text);">${iconSvg('wallet', 'w-3.5 h-3.5')}</span><span>Taxa de poupança & sonhos no mês: <strong>${savingsRate}%</strong> (${formatBRL(savings, false)}).</span></li>
          </ul>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">Check-ins no ano</div><div class="text-lg font-extrabold tnum mt-0.5">${formatNumberPt(pStats.totalCheckins)}</div></div>
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">Dias perfeitos</div><div class="text-lg font-extrabold tnum mt-0.5" style="color: var(--hl-lime-text);">${pStats.perfectDays}</div></div>
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">Memórias</div><div class="text-lg font-extrabold tnum mt-0.5" style="color: var(--hl-rose-text);">${state.memories.length}</div></div>
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">XP acumulado</div><div class="text-lg font-extrabold tnum mt-0.5">${formatNumberPt(pStats.totalXP)}</div></div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#insights-habit-select').addEventListener('change', (e) => { state.insightsFilter = e.target.value; triggerRender(); });
  container.querySelectorAll('[data-ins-range]').forEach((btn) => {
    btn.addEventListener('click', () => { state.insightsRange = btn.dataset.insRange; triggerRender(); });
  });
}
