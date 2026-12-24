import { HABIT_ICON_KEYS, PALETTE, PRESETS, WEEKDAYS_MON_FIRST } from '../constants.js';
import { flameSvg, iconSvg } from '../icons.js';
import { navigateTo, state, toneColor, triggerRender } from '../state.js';
import {
  DAYS_UNTIL_TODAY, TODAY_STR, addDays, clearFieldError, daysUntilDate, escapeHtml,
  formatBRL, formatShortDatePt, habitStreak, hexToRgba, isDone, isDue, scheduleLabel,
  showFieldError
} from '../utils.js';
import { deleteGoalFromCloud, deleteHabitFromCloud, ensureSignedIn, saveHabitToCloud, toggleGoalPinned } from '../cloud.js';
import { confirmAction, showToast } from '../ui/feedback.js';
import { bindSegmentedBar, renderSegmentedBar } from '../ui/segmentedBar.js';

export function renderGoalsTabView(container, callbacks) {
  const sub = state.subTab.goals;
  const totalSavedR$ = state.goals
    .filter((g) => g.unit === 'R$')
    .reduce((s, g) => s + Number(g.currentAmount || 0), 0);
  const activeGoals = state.goals.filter((g) => Number(g.currentAmount || 0) < Number(g.targetAmount || 1)).length;

  container.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      ${renderSegmentedBar('goals-seg', [
        { id: 'habits', label: 'Hábitos', icon: 'list' },
        { id: 'dreams', label: 'Sonhos e Metas', icon: 'target' }
      ], sub, 'Alternar entre Hábitos e Sonhos')}
      <div class="flex items-center gap-2">
        ${sub === 'dreams' ? `
          <button type="button" id="goals-new-dream-btn" class="liquid-btn-primary">
            ${iconSvg('plus', 'w-4 h-4')}
            <span>Nova meta</span>
          </button>
        ` : `
          <button type="button" id="goals-new-habit-btn" class="liquid-btn-primary">
            ${iconSvg('plus', 'w-4 h-4')}
            <span>Novo hábito</span>
          </button>
        `}
      </div>
    </div>

    <div class="grid grid-cols-3 gap-2.5 sm:gap-3.5 mb-5">
      <div class="hl-card rounded-2xl p-3.5">
        <div class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Hábitos ativos</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-0.5">${state.habits.length}</div>
      </div>
      <div class="hl-card rounded-2xl p-3.5">
        <div class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Metas em curso</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-0.5" style="color: var(--hl-peach-text);">${activeGoals}</div>
      </div>
      <div class="hl-card rounded-2xl p-3.5">
        <div class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Guardado em sonhos</div>
        <div class="text-base sm:text-2xl font-extrabold tnum mt-0.5 truncate" style="color: var(--hl-mint-text);">${formatBRL(totalSavedR$, false)}</div>
      </div>
    </div>

    <div id="goals-sub-content"></div>
  `;

  bindSegmentedBar(container, 'goals-seg', (nextSub) => {
    navigateTo('goals', nextSub);
  });

  container.querySelector('#goals-new-dream-btn')?.addEventListener('click', () => callbacks.openGoalModal(null));
  container.querySelector('#goals-new-habit-btn')?.addEventListener('click', () => callbacks.openHabitModal(null));

  const slot = container.querySelector('#goals-sub-content');
  if (sub === 'dreams') renderDreamsView(slot, callbacks);
  else renderHabitsManagementView(slot, callbacks);
}

// =========================================================================
// SHARED HABIT FORM BUILDER (inline on Metas > Hábitos & inside Habit Modal)
// =========================================================================
export let formDraft = null;

export function resetFormDraft(habit = null) {
  if (habit) {
    formDraft = {
      id: habit.id,
      name: habit.name,
      period: habit.period,
      mode: habit.mode,
      target: habit.target,
      unit: habit.unit || (habit.mode === 'timer' ? 'min' : ''),
      color: habit.color,
      icon: habit.icon,
      days: [...habit.days],
      goalId: habit.goalId || ''
    };
  } else {
    formDraft = {
      id: null,
      name: '',
      period: 'MANHÃ',
      mode: 'binary',
      target: 1,
      unit: '',
      color: '#A3E635',
      icon: 'walk',
      days: [1, 2, 3, 4, 5, 6, 0],
      goalId: ''
    };
  }
}

export function renderHabitFormInto(targetEl, isModal = false, onClose = () => {}) {
  if (!formDraft) resetFormDraft(null);
  const d = formDraft;
  const previewName = d.name.trim() || 'Caminhada longa';
  const previewMeta = `${d.period} · ${scheduleLabel(d.days)}`;
  const previewBottom = d.mode === 'binary' ? 'Concluído' : `${d.target} / ${d.target} ${d.unit || (d.mode === 'timer' ? 'min' : 'unid.')}`;

  targetEl.innerHTML = `
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-base font-extrabold">${d.id ? 'Editar hábito' : 'Novo hábito'}</h2>
      ${isModal ? `
        <button type="button" data-close-habit-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar modal">
          ${iconSvg('close', 'w-4 h-4')}
        </button>
      ` : (d.id ? `<button type="button" data-cancel-edit class="liquid-chip !min-h-[30px] !px-2.5">Cancelar edição</button>` : '')}
    </div>

    <div class="rounded-2xl p-4 mb-4 transition-colors duration-200 flex flex-col justify-between min-h-[120px]" style="background-color: ${d.color}; color: #0f1115;">
      <div class="flex items-center justify-between">
        <span class="w-8 h-8 rounded-xl flex items-center justify-center" style="background: rgba(15,17,21,0.88); color: ${d.color};">${iconSvg(d.icon, 'w-4 h-4')}</span>
        <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full" style="background: rgba(15,17,21,0.14);">PRÉVIA AO VIVO</span>
      </div>
      <div class="flex items-end justify-between gap-2 mt-4">
        <div>
          <div class="text-[10px] font-bold uppercase tracking-wider opacity-75">${escapeHtml(previewMeta)}</div>
          <div id="live-preview-name" class="text-base font-extrabold leading-tight">${escapeHtml(previewName)}</div>
          <div class="text-xs font-semibold opacity-80 mt-0.5">${escapeHtml(previewBottom)}</div>
        </div>
        <span class="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style="background: #0f1115; color: ${d.color};">${iconSvg('check', 'w-4 h-4')}</span>
      </div>
    </div>

    ${!d.id ? `
      <div class="mb-4">
        <div class="text-[11px] font-semibold uppercase tracking-wider mb-2" style="color: var(--hl-text-muted);">Sugestões rápidas</div>
        <div class="flex flex-wrap gap-1.5">
          ${PRESETS.map((p, idx) => `
            <button type="button" data-preset="${idx}" class="liquid-chip !min-h-[30px] !px-2.5 !text-[11px]">${escapeHtml(p.name)}</button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="space-y-3.5">
      <div>
        <label for="hf-name" class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Nome do hábito *</label>
        <input id="hf-name" type="text" value="${escapeHtml(d.name)}" placeholder="Ex: Caminhada longa" maxlength="60" class="hl-input" />
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label for="hf-period" class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Período</label>
          <select id="hf-period" class="hl-input !text-xs font-semibold">
            ${['MANHÃ', 'DIA', 'NOITE', 'TODO O DIA'].map((p) => `<option value="${p}" ${d.period === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="hf-mode" class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Tipo</label>
          <select id="hf-mode" class="hl-input !text-xs font-semibold">
            <option value="binary" ${d.mode === 'binary' ? 'selected' : ''}>Marcar (Sim/Não)</option>
            <option value="timer" ${d.mode === 'timer' ? 'selected' : ''}>Timer (minutos)</option>
            <option value="counter" ${d.mode === 'counter' ? 'selected' : ''}>Contador (meta)</option>
          </select>
        </div>
      </div>

      ${d.mode !== 'binary' ? `
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label for="hf-target" class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Meta diária</label>
            <input id="hf-target" type="number" min="1" max="1000" value="${d.target}" class="hl-input tnum !text-xs font-semibold" />
          </div>
          <div>
            <label for="hf-unit" class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Unidade</label>
            <input id="hf-unit" type="text" value="${escapeHtml(d.unit)}" placeholder="${d.mode === 'timer' ? 'min' : 'copos'}" maxlength="24" class="hl-input !text-xs font-semibold" />
          </div>
        </div>
      ` : ''}

      <div>
        <label for="hf-goal" class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Vincular a uma meta/sonho (opcional)</label>
        <select id="hf-goal" class="hl-input !text-xs font-semibold">
          <option value="">Sem vínculo</option>
          ${state.goals.map((g) => `<option value="${escapeHtml(g.id)}" ${d.goalId === g.id ? 'selected' : ''}>${escapeHtml(g.title)}</option>`).join('')}
        </select>
      </div>

      <div>
        <div class="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Ícone</div>
        <div class="grid grid-cols-6 gap-1.5">
          ${HABIT_ICON_KEYS.map((ik) => `
            <button type="button" data-pick-icon="${ik}" aria-label="Ícone ${ik}" aria-pressed="${d.icon === ik ? 'true' : 'false'}"
              class="h-10 rounded-xl flex items-center justify-center transition-all"
              style="${d.icon === ik ? `background-color: ${d.color}; color: #0f1115;` : 'background-color: var(--hl-surface-2); color: var(--hl-text-muted); border: 1px solid var(--hl-border);'}">
              ${iconSvg(ik, 'w-4 h-4')}
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <div class="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Cor</div>
        <div class="grid grid-cols-5 sm:grid-cols-10 gap-2 justify-items-center">
          ${PALETTE.map((c) => `
            <button type="button" data-pick-color="${c.hex}" aria-label="Cor ${c.name}" aria-pressed="${d.color === c.hex ? 'true' : 'false'}" title="${c.name}"
              class="w-7 h-7 rounded-full transition-transform hover:scale-110 flex items-center justify-center"
              style="background-color: ${c.hex}; ${d.color === c.hex ? 'box-shadow: 0 0 0 2px var(--hl-surface), 0 0 0 4px ' + c.hex + ';' : ''}">
              ${d.color === c.hex ? iconSvg('check', 'w-3.5 h-3.5 text-[#0f1115]') : ''}
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <div class="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Frequência</div>
        <div class="grid grid-cols-7 gap-1.5">
          ${WEEKDAYS_MON_FIRST.map((wd) => {
            const on = d.days.includes(wd.dow);
            return `
              <button type="button" data-toggle-dow="${wd.dow}" aria-pressed="${on ? 'true' : 'false'}"
                class="min-h-[38px] rounded-xl text-xs font-bold transition-all"
                style="${on ? 'background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);' : 'background-color: var(--hl-surface-2); color: var(--hl-text-muted); border: 1px solid var(--hl-border);'}">
                ${wd.short}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <button type="button" id="hf-submit" class="liquid-btn-primary w-full mt-2">
        ${d.id ? 'Salvar alterações' : (state.user ? 'Adicionar hábito' : 'Entrar com Google e salvar hábito')}
      </button>
    </div>
  `;

  const rerenderForm = () => renderHabitFormInto(targetEl, isModal, onClose);
  targetEl.querySelector('[data-close-habit-modal]')?.addEventListener('click', onClose);
  targetEl.querySelector('[data-cancel-edit]')?.addEventListener('click', () => { state.editingHabitId = null; resetFormDraft(null); rerenderForm(); });

  targetEl.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[Number(btn.dataset.preset)];
      formDraft = { ...formDraft, ...p, days: [1, 2, 3, 4, 5, 6, 0] };
      rerenderForm();
    });
  });

  const nameInput = targetEl.querySelector('#hf-name');
  nameInput.addEventListener('input', () => {
    formDraft.name = nameInput.value;
    if (formDraft.name.trim()) clearFieldError(nameInput);
    const prev = targetEl.querySelector('#live-preview-name');
    if (prev) prev.textContent = formDraft.name.trim() || 'Caminhada longa';
  });

  targetEl.querySelector('#hf-period').addEventListener('change', (e) => { formDraft.period = e.target.value; rerenderForm(); });
  targetEl.querySelector('#hf-mode').addEventListener('change', (e) => {
    formDraft.mode = e.target.value;
    if (formDraft.mode === 'binary') { formDraft.target = 1; formDraft.unit = ''; }
    else if (formDraft.mode === 'timer') { formDraft.target = Math.max(5, formDraft.target === 1 ? 15 : formDraft.target); formDraft.unit = 'min'; }
    else { formDraft.target = Math.max(2, formDraft.target === 1 ? 5 : formDraft.target); formDraft.unit = formDraft.unit || 'vezes'; }
    rerenderForm();
  });
  targetEl.querySelector('#hf-goal').addEventListener('change', (e) => { formDraft.goalId = e.target.value; });

  const targetIn = targetEl.querySelector('#hf-target');
  if (targetIn) targetIn.addEventListener('input', () => { formDraft.target = Math.max(1, Number(targetIn.value) || 1); });
  const unitIn = targetEl.querySelector('#hf-unit');
  if (unitIn) unitIn.addEventListener('input', () => { formDraft.unit = unitIn.value; });

  targetEl.querySelectorAll('[data-pick-icon]').forEach((btn) => {
    btn.addEventListener('click', () => { formDraft.icon = btn.dataset.pickIcon; rerenderForm(); });
  });
  targetEl.querySelectorAll('[data-pick-color]').forEach((btn) => {
    btn.addEventListener('click', () => { formDraft.color = btn.dataset.pickColor; rerenderForm(); });
  });
  targetEl.querySelectorAll('[data-toggle-dow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dow = Number(btn.dataset.toggleDow);
      if (formDraft.days.includes(dow)) {
        if (formDraft.days.length > 1) formDraft.days = formDraft.days.filter((x) => x !== dow);
      } else formDraft.days.push(dow);
      rerenderForm();
    });
  });

  targetEl.querySelector('#hf-submit').addEventListener('click', async () => {
    const cleanName = formDraft.name.trim();
    if (!cleanName) {
      showFieldError(nameInput, 'Digite um nome para o hábito.');
      nameInput.focus();
      return;
    }
    const payload = {
      name: cleanName,
      period: formDraft.period,
      mode: formDraft.mode,
      target: formDraft.mode === 'binary' ? 1 : Math.max(1, Math.min(1000, Number(formDraft.target) || 1)),
      unit: formDraft.mode === 'binary' ? '' : (formDraft.unit.trim() || (formDraft.mode === 'timer' ? 'min' : 'x')),
      color: formDraft.color,
      icon: formDraft.icon,
      days: [...formDraft.days],
      goalId: formDraft.goalId || ''
    };
    const editingRealId = state.user && formDraft.id ? formDraft.id : null;
    const ok = await saveHabitToCloud(payload, editingRealId);
    if (!ok) return;

    showToast(editingRealId ? `"${payload.name}" atualizado` : `"${payload.name}" adicionado`, payload.color);
    state.editingHabitId = null;
    resetFormDraft(null);
    if (isModal) onClose();
    else rerenderForm();
  });
}

function renderHabitsManagementView(container, callbacks) {
  const last7Days = [];
  for (let i = 6; i >= 0; i--) last7Days.push(addDays(TODAY_STR, -i));
  const barcodeWidth = 156;
  const goalMap = new Map(state.goals.map((g) => [g.id, g]));

  const rowsHtml = state.habits.map((h, i) => {
    const col = toneColor(h.color);
    const streak = habitStreak(state.log, h, TODAY_STR);
    let dueYear = 0, doneYear = 0;
    for (const d of DAYS_UNTIL_TODAY) {
      if (!isDue(h, d)) continue;
      dueYear++;
      if (isDone(state.log, h, d)) doneYear++;
    }
    const yearPct = dueYear > 0 ? Math.round((doneYear / dueYear) * 100) : 0;
    const linkedGoal = h.goalId ? goalMap.get(h.goalId) : null;

    const dotsHtml = last7Days.map((d) => {
      const done = isDone(state.log, h, d);
      const due = isDue(h, d);
      return `<span class="w-2.5 h-2.5 rounded-full inline-block shrink-0" title="${formatShortDatePt(d)}"
        style="background-color: ${done ? col : (due ? 'rgba(139,147,162,0.25)' : 'transparent')}; border: ${!done && !due ? '1px dashed rgba(139,147,162,0.3)' : 'none'};"></span>`;
    }).join('');

    const bucketCount = 52;
    const bucketSize = Math.max(1, Math.floor(DAYS_UNTIL_TODAY.length / bucketCount));
    let barsSvg = '';
    for (let b = 0; b < bucketCount; b++) {
      const slice = DAYS_UNTIL_TODAY.slice(b * bucketSize, (b + 1) * bucketSize);
      let sDue = 0, sDone = 0;
      for (const d of slice) { if (!isDue(h, d)) continue; sDue++; if (isDone(state.log, h, d)) sDone++; }
      const ratio = sDue > 0 ? sDone / sDue : 0;
      const opacity = ratio === 0 ? 0.16 : (0.35 + ratio * 0.65);
      barsSvg += `<rect x="${b * 3}" y="2" width="2" height="14" rx="1" fill="${ratio > 0 ? col : '#85858E'}" fill-opacity="${opacity.toFixed(2)}"></rect>`;
    }

    return `
      <div class="p-3.5 sm:px-5 sm:py-4 border-t first:border-t-0 transition-colors" style="border-color: var(--hl-border);">
        <div class="flex items-center justify-between gap-2.5 min-w-0">
          <div class="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <span class="text-xs font-mono tnum w-4 text-right shrink-0" style="color: var(--hl-text-dim);">${i + 1}</span>
            <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style="background: ${hexToRgba(col, 0.16)}; color: ${col}; border: 1px solid ${hexToRgba(col, 0.28)};">${iconSvg(h.icon, 'w-4 h-4')}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-sm font-bold truncate">${escapeHtml(h.name)}</span>
                ${linkedGoal ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold" style="background: ${hexToRgba(linkedGoal.color, 0.16)}; color: var(--hl-text);">${iconSvg('link', 'w-2.5 h-2.5')}${escapeHtml(linkedGoal.title)}</span>` : ''}
              </div>
              <div class="text-[10px] font-semibold uppercase tracking-wider truncate" style="color: var(--hl-text-muted);">
                ${escapeHtml(h.period)} · ${scheduleLabel(h.days)}${h.mode !== 'binary' ? ` · ${h.target} ${escapeHtml(h.unit)}` : ''}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            <span class="text-xs font-extrabold tnum">${yearPct}%</span>
            <span class="inline-flex items-center gap-1 text-xs font-bold tnum">
              <span style="color: #FB923C;">${flameSvg('w-3.5 h-3.5')}</span>
              <span>${streak}</span>
            </span>
            <div class="inline-flex items-center gap-0.5">
              <button type="button" data-edit-habit="${h.id}" class="p-2 rounded-lg opacity-75 hover:opacity-100" aria-label="Editar ${escapeHtml(h.name)}">${iconSvg('edit', 'w-3.5 h-3.5')}</button>
              <button type="button" data-delete-habit="${h.id}" class="p-2 rounded-lg opacity-75 hover:opacity-100" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(h.name)}">${iconSvg('trash', 'w-3.5 h-3.5')}</button>
            </div>
          </div>
        </div>
        <div class="mt-2.5 pl-6 sm:pl-7 flex items-center justify-between gap-3">
          <div class="flex items-center gap-1.5 shrink-0" title="Últimos 7 dias">
            <span class="text-[10px] font-semibold uppercase tracking-wider" style="color: var(--hl-text-dim);">7d</span>
            <div class="flex items-center gap-1">${dotsHtml}</div>
          </div>
          <div class="flex-1 min-w-0 max-w-[200px] sm:max-w-[240px]" title="Atividade no ano">
            <svg viewBox="0 0 ${barcodeWidth} 18" preserveAspectRatio="none" class="w-full h-4 block" aria-hidden="true">${barsSvg}</svg>
          </div>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="flex items-end justify-between gap-4 mb-4">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Hábitos</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Metas diárias recorrentes vinculadas aos seus sonhos e sequências</p>
      </div>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div class="lg:col-span-8 hl-card rounded-[1.25rem] overflow-hidden">
        ${rowsHtml || `<div class="py-10 px-4 text-center text-sm" style="color: var(--hl-text-muted);">Nenhum hábito cadastrado. Adicione o primeiro ao lado!</div>`}
      </div>
      <div id="habits-inline-form" class="lg:col-span-4 hl-card rounded-[1.25rem] p-5"></div>
    </div>
  `;

  if (!formDraft) resetFormDraft(null);
  renderHabitFormInto(container.querySelector('#habits-inline-form'), false);

  container.querySelectorAll('[data-edit-habit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const h = state.habits.find((x) => x.id === btn.dataset.editHabit);
      if (!h) return;
      state.editingHabitId = h.id;
      resetFormDraft(h);
      renderHabitFormInto(container.querySelector('#habits-inline-form'), false);
      container.querySelector('#habits-inline-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  container.querySelectorAll('[data-delete-habit]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const h = state.habits.find((x) => x.id === btn.dataset.deleteHabit);
      if (!h) return;
      if (!state.user) { await ensureSignedIn(); return; }
      const ok = await confirmAction({
        title: `Excluir "${h.name}"?`,
        message: 'O hábito e todos os seus check-ins registrados serão removidos permanentemente.'
      });
      if (!ok) return;
      await deleteHabitFromCloud(h.id);
      if (state.yearFilter === h.id) state.yearFilter = 'all';
      if (state.insightsFilter === h.id) state.insightsFilter = 'all';
      showToast(`"${h.name}" removido`, '#FB7185');
    });
  });
}

// =========================================================================
// SUB-VIEW: SONHOS & METAS (PROGRESS RINGS, APORTES, LINKED HABITS)
// =========================================================================
function renderDreamsView(container, callbacks) {
  const formatVal = (amount, unit) => unit === 'R$' ? formatBRL(amount, false) : `${Number(amount || 0).toLocaleString('pt-BR')} ${escapeHtml(unit)}`;

  const cardsHtml = state.goals.map((g) => {
    const col = toneColor(g.color);
    const cur = Number(g.currentAmount || 0);
    const tgt = Math.max(1, Number(g.targetAmount || 1));
    const pct = Math.min(100, Math.round((cur / tgt) * 100));
    const done = cur >= tgt;
    const r = 40, circ = 2 * Math.PI * r, off = circ * (1 - pct / 100);
    const linkedHabits = state.habits.filter((h) => h.goalId === g.id);
    const daysLeft = g.deadline ? daysUntilDate(g.deadline) : null;

    return `
      <article class="hl-card rounded-[1.25rem] p-5 flex flex-col justify-between gap-4 relative overflow-hidden">
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background: ${hexToRgba(col, 0.16)}; color: ${col}; border: 1px solid ${hexToRgba(col, 0.28)};">
              ${iconSvg(g.icon || 'target', 'w-5 h-5')}
            </span>
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">${escapeHtml(g.category)}</div>
              <h3 class="text-base font-extrabold leading-snug truncate">${escapeHtml(g.title)}</h3>
            </div>
          </div>
          <button type="button" data-pin-goal="${g.id}" aria-pressed="${g.pinned ? 'true' : 'false'}"
            aria-label="${g.pinned ? 'Desafixar' : 'Fixar'} ${escapeHtml(g.title)} no mural de sonhos"
            title="${g.pinned ? 'Fixado no mural' : 'Fixar no mural'}"
            class="w-9 h-9 rounded-full flex items-center justify-center shrink-0 border transition-colors"
            style="${g.pinned ? `background: ${hexToRgba(col, 0.2)}; color: ${col}; border-color: ${hexToRgba(col, 0.4)};` : 'background: var(--hl-surface-2); color: var(--hl-text-muted); border-color: var(--hl-border);'}">
            ${iconSvg('pin', 'w-4 h-4')}
          </button>
        </div>

        <div class="flex items-center gap-4">
          <div class="relative w-24 h-24 flex items-center justify-center shrink-0">
            <svg class="w-24 h-24 -rotate-90" viewBox="0 0 100 100" role="img" aria-label="${pct}% concluído">
              <circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(139,147,162,0.18)" stroke-width="8"></circle>
              <circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="transition: stroke-dashoffset 0.5s ease;"></circle>
            </svg>
            <span class="absolute text-lg font-extrabold tnum">${pct}%</span>
          </div>
          <div class="min-w-0 space-y-1">
            <div class="text-lg font-extrabold tnum leading-tight">${formatVal(cur, g.unit)}</div>
            <div class="text-xs tnum" style="color: var(--hl-text-muted);">de ${formatVal(tgt, g.unit)}</div>
            ${done
              ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold" style="background: rgba(163,230,53,0.16); color: var(--hl-lime-text);">${iconSvg('check', 'w-3 h-3')}Conquistado!</span>`
              : (daysLeft !== null ? `<div class="text-[11px] font-semibold tnum" style="color: ${daysLeft < 0 ? 'var(--hl-danger-text)' : 'var(--hl-text-muted)'};">${daysLeft < 0 ? 'Prazo expirado' : `${daysLeft} dias restantes`}</div>` : '')
            }
          </div>
        </div>

        ${g.description ? `<p class="text-xs leading-relaxed" style="color: var(--hl-text-muted);">${escapeHtml(g.description)}</p>` : ''}

        ${linkedHabits.length ? `
          <div class="flex flex-wrap gap-1.5">
            ${linkedHabits.map((h) => `
              <span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold" style="background: var(--hl-surface-2); border: 1px solid var(--hl-border);">
                ${iconSvg(h.icon, 'w-3 h-3')}
                <span>${escapeHtml(h.name)}</span>
                <span class="inline-flex items-center gap-0.5 tnum" style="color: #FB923C;">${flameSvg('w-2.5 h-2.5')}${habitStreak(state.log, h, TODAY_STR)}</span>
              </span>
            `).join('')}
          </div>
        ` : ''}

        <div class="flex items-center gap-2 pt-2 border-t" style="border-color: var(--hl-border);">
          <button type="button" data-aporte-goal="${g.id}" class="liquid-btn-primary flex-1 !min-h-[40px]">
            ${iconSvg('plus', 'w-3.5 h-3.5')}
            <span>${g.unit === 'R$' ? 'Aportar' : 'Atualizar'}</span>
          </button>
          <button type="button" data-edit-goal="${g.id}" class="liquid-btn-icon !w-10 !h-10" aria-label="Editar ${escapeHtml(g.title)}">${iconSvg('edit', 'w-4 h-4')}</button>
          <button type="button" data-del-goal="${g.id}" class="liquid-btn-icon !w-10 !h-10" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(g.title)}">${iconSvg('trash', 'w-4 h-4')}</button>
        </div>
      </article>
    `;
  }).join('');

  container.innerHTML = `
    <div class="flex items-end justify-between gap-4 mb-4">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Sonhos e Metas</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Acompanhe anéis de progresso, faça aportes e conecte hábitos diários aos seus maiores planos</p>
      </div>
    </div>
    ${state.goals.length ? `
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">${cardsHtml}</div>
    ` : `
      <div class="hl-card rounded-[1.25rem] p-8 text-center space-y-3">
        <div class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center" style="background: rgba(255,122,69,0.16); color: var(--hl-peach-text);">${iconSvg('target', 'w-6 h-6')}</div>
        <h2 class="text-base font-extrabold">Nenhuma meta ou sonho criado</h2>
        <p class="text-xs sm:text-sm max-w-md mx-auto" style="color: var(--hl-text-muted);">Crie seu primeiro sonho com valor-alvo, prazo e hábitos vinculados.</p>
        <button type="button" id="empty-dream-btn" class="liquid-btn-primary">Criar primeira meta</button>
      </div>
    `}
  `;

  container.querySelector('#empty-dream-btn')?.addEventListener('click', () => callbacks.openGoalModal(null));
  container.querySelectorAll('[data-pin-goal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await toggleGoalPinned(btn.dataset.pinGoal);
      if (ok) showToast('Mural de sonhos atualizado', '#FACC48');
    });
  });
  container.querySelectorAll('[data-aporte-goal]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.openAporteModal(btn.dataset.aporteGoal));
  });
  container.querySelectorAll('[data-edit-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const g = state.goals.find((x) => x.id === btn.dataset.editGoal);
      if (g) callbacks.openGoalModal(g);
    });
  });
  container.querySelectorAll('[data-del-goal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const g = state.goals.find((x) => x.id === btn.dataset.delGoal);
      if (!g) return;
      if (!state.user) { await ensureSignedIn(); return; }
      const ok = await confirmAction({ title: `Excluir "${g.title}"?`, message: 'Esta meta será removida do seu painel e mural de sonhos.' });
      if (!ok) return;
      await deleteGoalFromCloud(g.id);
      showToast('Meta removida', '#FB7185');
    });
  });
}
