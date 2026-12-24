import {
  ANNUAL_BILL_CATEGORIES, EXPENSE_CATEGORIES, GOAL_CATEGORIES, GOAL_ICON_KEYS,
  INCOME_CATEGORIES, MOODS, MONTHS_CAP, PALETTE, REMINDER_CATEGORIES, WEEKDAYS_MON_FIRST
} from '../constants.js';
import { iconSvg } from '../icons.js';
import { state, toneColor } from '../state.js';
import {
  TODAY_STR, clearFieldError, compressImageToDataUrl, escapeHtml, formatBRL,
  formatLongDatePt, getMoodMeta, hexToRgba, memoryGradientBg, parseBRLInput,
  popModalFocus, pushModalFocus, showFieldError, validateFields
} from '../utils.js';
import {
  addGoalContribution, deleteMemoryFromCloud, deleteReminderFromCloud, ensureSignedIn,
  mutateHabitValue, saveAnnualBillToCloud, saveGoalToCloud, saveJournalEntryToCloud,
  saveMemoryToCloud, savePlannerItemToCloud, saveReminderToCloud, saveTransactionToCloud,
  saveUserSettingsToCloud, toggleReminderToCloud
} from '../cloud.js';
import { confirmAction, showToast } from '../ui/feedback.js';
import { renderHabitFormInto, resetFormDraft } from '../views/goalsView.js';

// =========================================================================
// GENERIC ACCESSIBLE MODAL SHELL
// =========================================================================
export function openDynamicModal(html, ariaLabel = 'Formulário', maxWidthCls = 'max-w-lg') {
  const modal = document.getElementById('dynamic-modal');
  const body = document.getElementById('dynamic-modal-body');
  if (!modal || !body) return null;
  modal.setAttribute('aria-label', ariaLabel);
  body.className = `liquid-sheet w-full ${maxWidthCls} max-h-[90dvh] overflow-y-auto hl-scroll rounded-3xl p-5 sm:p-6 my-auto`;
  body.innerHTML = html;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  pushModalFocus(modal);
  modal.onclick = (e) => { if (e.target === modal) closeDynamicModal(); };
  body.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeDynamicModal));
  return body;
}

export function closeDynamicModal() {
  const modal = document.getElementById('dynamic-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  popModalFocus(modal);
}

// =========================================================================
// HABIT MODAL
// =========================================================================
export function openHabitModal(habit = null) {
  resetFormDraft(habit);
  const modal = document.getElementById('habit-modal');
  const body = document.getElementById('habit-modal-body');
  renderHabitFormInto(body, true, closeHabitModal);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  pushModalFocus(modal);
}

export function closeHabitModal() {
  const modal = document.getElementById('habit-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  popModalFocus(modal);
}

// =========================================================================
// QUICK-ADD SHEET (CENTER + FAB)
// =========================================================================
export function openQuickAddSheet(callbacks) {
  const actions = [
    { id: 'habit',  title: 'Novo hábito',      desc: 'Check-in, timer ou contador', color: '#A3E635', icon: 'checkCircle' },
    { id: 'goal',   title: 'Meta ou sonho',    desc: 'Anel de progresso e aportes', color: '#FF7A45', icon: 'target' },
    { id: 'tx',     title: 'Transação (R$)',   desc: 'Receita ou gasto 50/30/20',   color: '#34D399', icon: 'wallet' },
    { id: 'plan',   title: 'Tarefa ou evento', desc: 'Agendar no calendário',       color: '#B197FC', icon: 'calendarPlain' },
    { id: 'journal',title: 'Diário',           desc: 'Escrever reflexão e humor',   color: '#38BDF8', icon: 'bookOpen' },
    { id: 'memory', title: 'Memória do dia',   desc: 'Guarde um momento para recordar', color: '#FF6B9D', icon: 'memory' }
  ];

  const body = openDynamicModal(`
    <div class="flex items-center justify-between mb-4">
      <div>
        <h2 class="text-lg font-extrabold tracking-tight">Adição rápida</h2>
        <p class="text-xs" style="color: var(--hl-text-muted);">Escolha o que registrar agora</p>
      </div>
      <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      ${actions.map((a) => `
        <button type="button" data-qa="${a.id}" class="qa-tile">
          <span class="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style="background: ${hexToRgba(a.color, 0.18)}; color: ${a.color}; border: 1px solid ${hexToRgba(a.color, 0.3)};">
            ${iconSvg(a.icon, 'w-5 h-5')}
          </span>
          <div class="min-w-0">
            <div class="text-sm font-extrabold">${a.title}</div>
            <div class="text-[11px]" style="color: var(--hl-text-muted);">${a.desc}</div>
          </div>
        </button>
      `).join('')}
    </div>
  `, 'Adição rápida', 'max-w-lg');

  body.querySelectorAll('[data-qa]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.qa;
      closeDynamicModal();
      if (id === 'habit') callbacks.openHabitModal(null);
      else if (id === 'goal') callbacks.openGoalModal(null);
      else if (id === 'tx') callbacks.openTransactionModal(null);
      else if (id === 'plan') callbacks.openPlannerModal(null, state.selectedDay);
      else if (id === 'journal') callbacks.openJournalModal(null);
      else if (id === 'memory') callbacks.openMemoryModal(state.selectedDay);
    });
  });
}

// =========================================================================
// GOAL / DREAM MODAL
// =========================================================================
export function openGoalModal(goal = null) {
  let color = goal?.color || '#FF7A45';
  let icon = goal?.icon || 'plane';
  let pinned = goal ? Boolean(goal.pinned) : true;

  const body = openDynamicModal(`
    <form id="goal-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-extrabold">${goal ? 'Editar meta / sonho' : 'Nova meta ou sonho'}</h2>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div>
        <label for="gf-title" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Título *</label>
        <input id="gf-title" type="text" maxlength="80" value="${escapeHtml(goal?.title || '')}" placeholder="Ex: Viagem para Lisboa" class="hl-input" />
      </div>
      <div>
        <label for="gf-desc" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Descrição (opcional)</label>
        <textarea id="gf-desc" rows="2" maxlength="300" placeholder="Por que este sonho importa?" class="hl-input">${escapeHtml(goal?.description || '')}</textarea>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label for="gf-cat" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Categoria</label>
          <select id="gf-cat" class="hl-input !text-xs font-semibold">
            ${GOAL_CATEGORIES.map((c) => `<option value="${c}" ${(goal?.category || 'Viagem') === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="gf-unit" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Unidade *</label>
          <input id="gf-unit" type="text" maxlength="20" value="${escapeHtml(goal?.unit || 'R$')}" placeholder="R$, km, livros..." class="hl-input !text-xs font-semibold" />
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label for="gf-target" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Valor-alvo *</label>
          <input id="gf-target" type="text" inputmode="decimal" value="${goal ? String(goal.targetAmount) : ''}" placeholder="Ex: 10000" class="hl-input tnum" />
        </div>
        <div>
          <label for="gf-current" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Atual</label>
          <input id="gf-current" type="text" inputmode="decimal" value="${goal ? String(goal.currentAmount) : '0'}" class="hl-input tnum" />
        </div>
      </div>
      <div>
        <label for="gf-deadline" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Prazo (opcional)</label>
        <input id="gf-deadline" type="date" value="${escapeHtml(goal?.deadline || '')}" class="hl-input" />
      </div>
      <div>
        <div class="text-[11px] font-bold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Ícone</div>
        <div class="grid grid-cols-6 gap-1.5" id="gf-icons">
          ${GOAL_ICON_KEYS.map((ik) => `<button type="button" data-g-icon="${ik}" class="h-10 rounded-xl flex items-center justify-center border" style="${icon === ik ? `background:${color}; color:#0f1115; border-color:transparent;` : 'background:var(--hl-surface-2); color:var(--hl-text-muted); border-color:var(--hl-border);'}">${iconSvg(ik, 'w-4 h-4')}</button>`).join('')}
        </div>
      </div>
      <div>
        <div class="text-[11px] font-bold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Cor</div>
        <div class="flex flex-wrap gap-2" id="gf-colors">
          ${PALETTE.map((p) => `<button type="button" data-g-col="${p.hex}" aria-label="${p.name}" class="w-7 h-7 rounded-full flex items-center justify-center" style="background:${p.hex}; ${color === p.hex ? `box-shadow:0 0 0 2px var(--hl-surface),0 0 0 4px ${p.hex};` : ''}">${color === p.hex ? iconSvg('check', 'w-3.5 h-3.5 text-[#0f1115]') : ''}</button>`).join('')}
        </div>
      </div>
      <label class="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
        <input id="gf-pinned" type="checkbox" ${pinned ? 'checked' : ''} class="w-4 h-4 accent-lime-400" />
        <span>Fixar no Mural de Sonhos (Plano do Ano)</span>
      </label>
      <button type="submit" class="liquid-btn-primary w-full">${goal ? 'Salvar alterações' : 'Criar meta / sonho'}</button>
    </form>
  `, goal ? 'Editar meta' : 'Nova meta');

  const repaintPickers = () => {
    body.querySelectorAll('[data-g-icon]').forEach((b) => {
      const on = b.dataset.gIcon === icon;
      b.style.cssText = on ? `background:${color}; color:#0f1115; border-color:transparent;` : 'background:var(--hl-surface-2); color:var(--hl-text-muted); border-color:var(--hl-border);';
    });
    body.querySelectorAll('[data-g-col]').forEach((b) => {
      const on = b.dataset.gCol === color;
      b.style.boxShadow = on ? `0 0 0 2px var(--hl-surface), 0 0 0 4px ${b.dataset.gCol}` : 'none';
      b.innerHTML = on ? iconSvg('check', 'w-3.5 h-3.5 text-[#0f1115]') : '';
    });
  };
  body.querySelectorAll('[data-g-icon]').forEach((b) => b.addEventListener('click', () => { icon = b.dataset.gIcon; repaintPickers(); }));
  body.querySelectorAll('[data-g-col]').forEach((b) => b.addEventListener('click', () => { color = b.dataset.gCol; repaintPickers(); }));

  const form = body.querySelector('#goal-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateFields(form, [
      { id: 'gf-title', test: (el) => el.value.trim().length > 0, msg: 'Informe um título para a meta.' },
      { id: 'gf-unit', test: (el) => el.value.trim().length > 0, msg: 'Informe a unidade (ex: R$, km).' },
      { id: 'gf-target', test: (el) => parseBRLInput(el.value) > 0, msg: 'Informe um valor-alvo maior que zero.' }
    ]);
    if (!ok) return;
    const saved = await saveGoalToCloud({
      title: form.querySelector('#gf-title').value,
      description: form.querySelector('#gf-desc').value,
      category: form.querySelector('#gf-cat').value,
      unit: form.querySelector('#gf-unit').value,
      targetAmount: parseBRLInput(form.querySelector('#gf-target').value),
      currentAmount: Math.max(0, parseBRLInput(form.querySelector('#gf-current').value) || 0),
      deadline: form.querySelector('#gf-deadline').value,
      color, icon,
      pinned: form.querySelector('#gf-pinned').checked
    }, goal?.id || null);
    if (saved) {
      closeDynamicModal();
      showToast(goal ? 'Meta atualizada!' : 'Meta criada com sucesso!', color);
    }
  });
}

// =========================================================================
// APORTE MODAL (CONTRIBUTION TO GOAL)
// =========================================================================
export function openAporteModal(goalId) {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return;
  const isMoney = g.unit === 'R$';
  const chips = isMoney ? [100, 250, 500, 1000] : [1, 2, 5, 10];

  const body = openDynamicModal(`
    <form id="aporte-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-lg font-extrabold">${isMoney ? 'Novo aporte' : 'Atualizar progresso'}</h2>
          <p class="text-xs" style="color: var(--hl-text-muted);">${escapeHtml(g.title)}</p>
        </div>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div class="p-3.5 rounded-2xl flex items-center justify-between text-xs tnum" style="background: var(--hl-surface-2);">
        <span>Atual: <strong>${isMoney ? formatBRL(g.currentAmount) : `${g.currentAmount} ${escapeHtml(g.unit)}`}</strong></span>
        <span>Meta: <strong>${isMoney ? formatBRL(g.targetAmount) : `${g.targetAmount} ${escapeHtml(g.unit)}`}</strong></span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${chips.map((v) => `<button type="button" data-chip-val="${v}" class="liquid-chip">+ ${isMoney ? formatBRL(v, false) : `${v} ${escapeHtml(g.unit)}`}</button>`).join('')}
      </div>
      <div>
        <label for="ap-amount" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Valor a adicionar (${escapeHtml(g.unit)}) *</label>
        <input id="ap-amount" type="text" inputmode="decimal" placeholder="${isMoney ? 'Ex: 500,00' : 'Ex: 2'}" class="hl-input tnum" />
      </div>
      ${isMoney ? `
        <label class="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
          <input id="ap-finance" type="checkbox" checked class="w-4 h-4 accent-emerald-400" />
          <span>Registrar também em Finanças (20% Poupança & Sonhos)</span>
        </label>
      ` : ''}
      <button type="submit" class="liquid-btn-primary w-full">Confirmar ${isMoney ? 'aporte' : 'atualização'}</button>
    </form>
  `, 'Registrar aporte', 'max-w-md');

  const input = body.querySelector('#ap-amount');
  body.querySelectorAll('[data-chip-val]').forEach((b) => {
    b.addEventListener('click', () => { input.value = b.dataset.chipVal; clearFieldError(input); });
  });
  body.querySelector('#aporte-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = parseBRLInput(input.value);
    if (!Number.isFinite(val) || val <= 0) {
      showFieldError(input, 'Informe um valor maior que zero.');
      input.focus();
      return;
    }
    const recFin = Boolean(body.querySelector('#ap-finance')?.checked);
    const ok = await addGoalContribution(g.id, val, recFin, TODAY_STR);
    if (ok) {
      closeDynamicModal();
      showToast(`Progresso adicionado a "${g.title}"!`, g.color);
    }
  });
}

// =========================================================================
// TRANSACTION MODAL
// =========================================================================
export function openTransactionModal(tx = null) {
  let type = tx?.type || 'expense';
  let bucket = tx?.bucket || (type === 'income' ? 'income' : 'needs');

  const renderForm = (body) => {
    const cats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    body.innerHTML = `
      <form id="tx-form" novalidate class="space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-extrabold">${tx ? 'Editar transação' : 'Nova transação'}</h2>
          <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" data-tx-t="expense" class="liquid-chip !min-h-[42px] justify-center ${type === 'expense' ? 'is-active' : ''}">${iconSvg('arrowUpRight', 'w-4 h-4')}<span>Despesa</span></button>
          <button type="button" data-tx-t="income" class="liquid-chip !min-h-[42px] justify-center ${type === 'income' ? 'is-active' : ''}">${iconSvg('arrowDownLeft', 'w-4 h-4')}<span>Receita</span></button>
        </div>
        <div>
          <label for="tf-title" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Descrição *</label>
          <input id="tf-title" type="text" maxlength="80" value="${escapeHtml(tx?.title || '')}" placeholder="Ex: Supermercado" class="hl-input" />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label for="tf-amount" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Valor (R$) *</label>
            <input id="tf-amount" type="text" inputmode="decimal" value="${tx ? String(tx.amount) : ''}" placeholder="0,00" class="hl-input tnum" />
          </div>
          <div>
            <label for="tf-date" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Data *</label>
            <input id="tf-date" type="date" value="${escapeHtml(tx?.date || TODAY_STR)}" class="hl-input" />
          </div>
        </div>
        ${type === 'expense' ? `
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Grupo 50/30/20</label>
            <div class="grid grid-cols-3 gap-1.5">
              ${[
                { id: 'needs', label: 'Essenciais 50%' },
                { id: 'wants', label: 'Desejos 30%' },
                { id: 'savings', label: 'Poupança 20%' }
              ].map((b) => `<button type="button" data-tx-b="${b.id}" class="liquid-chip !text-[11px] !px-2 justify-center ${bucket === b.id ? 'is-active' : ''}">${b.label}</button>`).join('')}
            </div>
          </div>
        ` : ''}
        <div>
          <label for="tf-cat" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Categoria</label>
          <select id="tf-cat" class="hl-input !text-xs font-semibold">
            ${cats.map((c) => `<option value="${c}" ${(tx?.category || cats[0]) === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="tf-notes" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Notas (opcional)</label>
          <input id="tf-notes" type="text" maxlength="240" value="${escapeHtml(tx?.notes || '')}" placeholder="Detalhes adicionais..." class="hl-input" />
        </div>
        <button type="submit" class="liquid-btn-primary w-full">${tx ? 'Salvar alterações' : 'Registrar transação'}</button>
      </form>
    `;
    body.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeDynamicModal));
    body.querySelectorAll('[data-tx-t]').forEach((b) => b.addEventListener('click', () => {
      type = b.dataset.txT;
      bucket = type === 'income' ? 'income' : 'needs';
      renderForm(body);
    }));
    body.querySelectorAll('[data-tx-b]').forEach((b) => b.addEventListener('click', () => {
      bucket = b.dataset.txB;
      renderForm(body);
    }));
    const form = body.querySelector('#tx-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = validateFields(form, [
        { id: 'tf-title', test: (el) => el.value.trim().length > 0, msg: 'Informe uma descrição.' },
        { id: 'tf-amount', test: (el) => parseBRLInput(el.value) > 0, msg: 'Informe um valor maior que zero.' },
        { id: 'tf-date', test: (el) => /^\d{4}-\d{2}-\d{2}$/.test(el.value), msg: 'Escolha uma data válida.' }
      ]);
      if (!ok) return;
      const saved = await saveTransactionToCloud({
        title: form.querySelector('#tf-title').value,
        amount: parseBRLInput(form.querySelector('#tf-amount').value),
        date: form.querySelector('#tf-date').value,
        type, bucket,
        category: form.querySelector('#tf-cat').value,
        notes: form.querySelector('#tf-notes').value
      }, tx?.id || null);
      if (saved) {
        closeDynamicModal();
        showToast(tx ? 'Transação atualizada' : 'Transação registrada', type === 'income' ? '#34D399' : '#38BDF8');
      }
    });
  };

  const body = openDynamicModal('', tx ? 'Editar transação' : 'Nova transação', 'max-w-md');
  renderForm(body);
}

// =========================================================================
// ANNUAL BILL MODAL
// =========================================================================
export function openAnnualBillModal(bill = null) {
  const body = openDynamicModal(`
    <form id="bill-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-extrabold">${bill ? 'Editar conta anual' : 'Nova conta anual ÷12'}</h2>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div>
        <label for="bf-title" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Descrição *</label>
        <input id="bf-title" type="text" maxlength="80" value="${escapeHtml(bill?.title || '')}" placeholder="Ex: IPVA, Seguro..." class="hl-input" />
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label for="bf-annual" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Valor anual (R$) *</label>
          <input id="bf-annual" type="text" inputmode="decimal" value="${bill ? String(bill.annualAmount) : ''}" placeholder="2400,00" class="hl-input tnum" />
        </div>
        <div>
          <label for="bf-saved" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Já reservado (R$)</label>
          <input id="bf-saved" type="text" inputmode="decimal" value="${bill ? String(bill.savedAmount) : '0'}" class="hl-input tnum" />
        </div>
      </div>
      <p id="bf-preview-monthly" class="text-xs font-bold tnum" style="color: var(--hl-sky-text);">Provisão mensal automática (÷12): ${formatBRL((bill?.annualAmount || 0) / 12)}/mês</p>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label for="bf-month" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Mês de vencimento</label>
          <select id="bf-month" class="hl-input !text-xs font-semibold">
            ${MONTHS_CAP.map((m, idx) => `<option value="${idx + 1}" ${(bill?.dueMonth || 1) === idx + 1 ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="bf-cat" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Categoria</label>
          <select id="bf-cat" class="hl-input !text-xs font-semibold">
            ${ANNUAL_BILL_CATEGORIES.map((c) => `<option value="${c}" ${(bill?.category || 'Impostos') === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
      </div>
      <button type="submit" class="liquid-btn-primary w-full">${bill ? 'Salvar alterações' : 'Criar conta anual'}</button>
    </form>
  `, bill ? 'Editar conta anual' : 'Nova conta anual', 'max-w-md');

  const annualIn = body.querySelector('#bf-annual');
  const prevEl = body.querySelector('#bf-preview-monthly');
  annualIn.addEventListener('input', () => {
    const v = parseBRLInput(annualIn.value);
    prevEl.textContent = `Provisão mensal automática (÷12): ${formatBRL(Number.isFinite(v) && v > 0 ? v / 12 : 0)}/mês`;
  });

  const form = body.querySelector('#bill-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateFields(form, [
      { id: 'bf-title', test: (el) => el.value.trim().length > 0, msg: 'Informe o nome da conta.' },
      { id: 'bf-annual', test: (el) => parseBRLInput(el.value) > 0, msg: 'Informe um valor anual maior que zero.' }
    ]);
    if (!ok) return;
    const saved = await saveAnnualBillToCloud({
      title: form.querySelector('#bf-title').value,
      annualAmount: parseBRLInput(annualIn.value),
      savedAmount: Math.max(0, parseBRLInput(form.querySelector('#bf-saved').value) || 0),
      dueMonth: Number(form.querySelector('#bf-month').value),
      category: form.querySelector('#bf-cat').value,
      paid: Boolean(bill?.paid)
    }, bill?.id || null);
    if (saved) {
      closeDynamicModal();
      showToast(bill ? 'Conta anual atualizada' : 'Conta anual criada', '#38BDF8');
    }
  });
}

// =========================================================================
// PLANNER ITEM MODAL (TASK / EVENT)
// =========================================================================
export function openPlannerModal(item = null, defaultDate = TODAY_STR) {
  let color = item?.color || '#B197FC';
  const body = openDynamicModal(`
    <form id="pi-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-extrabold">${item ? 'Editar compromisso' : 'Nova tarefa ou evento'}</h2>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div>
        <label for="pf-title" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Título *</label>
        <input id="pf-title" type="text" maxlength="100" value="${escapeHtml(item?.title || '')}" placeholder="Ex: Consulta de rotina" class="hl-input" />
      </div>
      <div class="grid grid-cols-3 gap-2">
        <div>
          <label for="pf-type" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Tipo</label>
          <select id="pf-type" class="hl-input !text-xs font-semibold">
            <option value="task" ${(item?.type || 'task') === 'task' ? 'selected' : ''}>Tarefa</option>
            <option value="event" ${item?.type === 'event' ? 'selected' : ''}>Evento</option>
          </select>
        </div>
        <div>
          <label for="pf-date" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Data *</label>
          <input id="pf-date" type="date" value="${escapeHtml(item?.date || defaultDate)}" class="hl-input !text-xs" />
        </div>
        <div>
          <label for="pf-time" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Horário</label>
          <input id="pf-time" type="time" value="${escapeHtml(item?.time || '')}" class="hl-input !text-xs tnum" />
        </div>
      </div>
      <div>
        <div class="text-[11px] font-bold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Cor</div>
        <div class="flex flex-wrap gap-2">
          ${PALETTE.slice(0, 7).map((p) => `<button type="button" data-pi-col="${p.hex}" aria-label="${p.name}" class="w-7 h-7 rounded-full flex items-center justify-center" style="background:${p.hex}; ${color === p.hex ? `box-shadow:0 0 0 2px var(--hl-surface),0 0 0 4px ${p.hex};` : ''}">${color === p.hex ? iconSvg('check', 'w-3.5 h-3.5 text-[#0f1115]') : ''}</button>`).join('')}
        </div>
      </div>
      <div>
        <label for="pf-notes" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Notas</label>
        <textarea id="pf-notes" rows="2" maxlength="300" class="hl-input">${escapeHtml(item?.notes || '')}</textarea>
      </div>
      <button type="submit" class="liquid-btn-primary w-full">${item ? 'Salvar alterações' : 'Adicionar à agenda'}</button>
    </form>
  `, 'Tarefa ou evento', 'max-w-md');

  body.querySelectorAll('[data-pi-col]').forEach((b) => {
    b.addEventListener('click', () => {
      color = b.dataset.piCol;
      body.querySelectorAll('[data-pi-col]').forEach((x) => {
        const on = x.dataset.piCol === color;
        x.style.boxShadow = on ? `0 0 0 2px var(--hl-surface), 0 0 0 4px ${x.dataset.piCol}` : 'none';
        x.innerHTML = on ? iconSvg('check', 'w-3.5 h-3.5 text-[#0f1115]') : '';
      });
    });
  });

  const form = body.querySelector('#pi-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateFields(form, [
      { id: 'pf-title', test: (el) => el.value.trim().length > 0, msg: 'Informe um título.' },
      { id: 'pf-date', test: (el) => /^\d{4}-\d{2}-\d{2}$/.test(el.value), msg: 'Selecione uma data válida.' }
    ]);
    if (!ok) return;
    const saved = await savePlannerItemToCloud({
      title: form.querySelector('#pf-title').value,
      type: form.querySelector('#pf-type').value,
      date: form.querySelector('#pf-date').value,
      time: form.querySelector('#pf-time').value,
      color,
      done: Boolean(item?.done),
      notes: form.querySelector('#pf-notes').value
    }, item?.id || null);
    if (saved) { closeDynamicModal(); showToast(item ? 'Compromisso atualizado' : 'Adicionado à agenda', color); }
  });
}

// =========================================================================
// JOURNAL MODAL
// =========================================================================
export function openJournalModal(entry = null) {
  let mood = entry?.mood || 'calmo';
  const body = openDynamicModal(`
    <form id="je-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-extrabold">${entry ? 'Editar entrada' : 'Nova página no diário'}</h2>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div>
        <div class="text-[11px] font-bold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Como você se sente?</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${MOODS.map((m) => `<button type="button" data-je-mood="${m.id}" class="liquid-chip !min-h-[38px] justify-center ${mood === m.id ? 'is-active' : ''}">${iconSvg(m.icon, 'w-3.5 h-3.5')}<span>${m.label}</span></button>`).join('')}
        </div>
      </div>
      <div class="grid grid-cols-3 gap-2.5">
        <div class="col-span-2">
          <label for="jf-title" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Título *</label>
          <input id="jf-title" type="text" maxlength="100" value="${escapeHtml(entry?.title || '')}" placeholder="Ex: Uma tarde leve" class="hl-input" />
        </div>
        <div>
          <label for="jf-date" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Data *</label>
          <input id="jf-date" type="date" value="${escapeHtml(entry?.date || TODAY_STR)}" class="hl-input !text-xs" />
        </div>
      </div>
      <div>
        <label for="jf-content" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Reflexão *</label>
        <textarea id="jf-content" rows="5" maxlength="4000" placeholder="Escreva livremente..." class="hl-input">${escapeHtml(entry?.content || '')}</textarea>
      </div>
      <div>
        <label for="jf-tags" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Tags (separadas por vírgula)</label>
        <input id="jf-tags" type="text" value="${escapeHtml((entry?.tags || []).join(', '))}" placeholder="gratidão, foco, descanso" class="hl-input" />
      </div>
      <button type="submit" class="liquid-btn-primary w-full">${entry ? 'Salvar alterações' : 'Guardar no diário'}</button>
    </form>
  `, 'Diário');

  body.querySelectorAll('[data-je-mood]').forEach((b) => {
    b.addEventListener('click', () => {
      mood = b.dataset.jeMood;
      body.querySelectorAll('[data-je-mood]').forEach((x) => x.classList.toggle('is-active', x.dataset.jeMood === mood));
    });
  });

  const form = body.querySelector('#je-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateFields(form, [
      { id: 'jf-title', test: (el) => el.value.trim().length > 0, msg: 'Informe um título.' },
      { id: 'jf-content', test: (el) => el.value.trim().length > 0, msg: 'Escreva um pouco sobre o seu dia.' },
      { id: 'jf-date', test: (el) => /^\d{4}-\d{2}-\d{2}$/.test(el.value), msg: 'Selecione uma data válida.' }
    ]);
    if (!ok) return;
    const tags = form.querySelector('#jf-tags').value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8);
    const saved = await saveJournalEntryToCloud({
      date: form.querySelector('#jf-date').value,
      mood,
      title: form.querySelector('#jf-title').value,
      content: form.querySelector('#jf-content').value,
      tags
    }, entry?.id || null);
    if (saved) { closeDynamicModal(); showToast('Página salva no diário', '#B197FC'); }
  });
}

// =========================================================================
// MEMORY MODAL (1/DAY WITH CLIENT-SIDE PHOTO COMPRESSION)
// =========================================================================
export function openMemoryModal(dateStr = TODAY_STR, initialMood = null) {
  const existing = state.memories.find((m) => m.date === dateStr) || null;
  let mood = initialMood || existing?.mood || 'grato';
  let photoDataUrl = existing?.photoDataUrl || '';
  let accentColor = existing?.accentColor || getMoodMeta(mood).color;

  const body = openDynamicModal(`
    <form id="mem-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-lg font-extrabold">${existing ? 'Editar memória' : 'Guardar memória'}</h2>
          <p class="text-xs" style="color: var(--hl-text-muted);">${formatLongDatePt(dateStr)}</p>
        </div>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div id="mem-preview-box" class="relative rounded-2xl overflow-hidden aspect-[16/9] flex items-center justify-center border"
        style="border-color: var(--hl-border-strong); background: ${memoryGradientBg(accentColor)};">
        ${photoDataUrl ? `<img id="mem-preview-img" src="${escapeHtml(photoDataUrl)}" alt="Prévia da memória" class="w-full h-full object-cover" />` : `<div class="text-center text-[#F2EFEA]/75 px-4"><div class="flex justify-center mb-1">${iconSvg('camera', 'w-7 h-7')}</div><span class="text-xs font-semibold">Opcional: adicione uma foto (comprimida automaticamente)</span></div>`}
      </div>
      <div class="flex flex-wrap gap-2">
        <label class="liquid-btn liquid-btn-sm cursor-pointer">
          ${iconSvg('upload', 'w-3.5 h-3.5')}
          <span>Escolher foto</span>
          <input id="mem-file-input" type="file" accept="image/*" class="sr-only" />
        </label>
        <button type="button" id="mem-clear-photo" class="liquid-chip ${photoDataUrl ? '' : 'hidden'}">Remover foto</button>
      </div>
      <div>
        <div class="text-[11px] font-bold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Humor</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${MOODS.map((m) => `<button type="button" data-mem-mood="${m.id}" class="liquid-chip !min-h-[36px] justify-center ${mood === m.id ? 'is-active' : ''}">${iconSvg(m.icon, 'w-3.5 h-3.5')}<span>${m.label}</span></button>`).join('')}
        </div>
      </div>
      <div>
        <label for="mf-caption" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Legenda da memória *</label>
        <textarea id="mf-caption" rows="2" maxlength="240" placeholder="O que tornou este dia especial?" class="hl-input">${escapeHtml(existing?.caption || '')}</textarea>
      </div>
      <div>
        <label for="mf-loc" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Local (opcional)</label>
        <input id="mf-loc" type="text" maxlength="80" value="${escapeHtml(existing?.location || '')}" placeholder="Ex: Parque Municipal" class="hl-input" />
      </div>
      <button type="submit" class="liquid-btn-primary w-full">${existing ? 'Atualizar memória' : 'Guardar memória'}</button>
    </form>
  `, 'Memória do dia');

  const previewBox = body.querySelector('#mem-preview-box');
  const clearPhotoBtn = body.querySelector('#mem-clear-photo');
  const updatePreview = () => {
    previewBox.style.background = memoryGradientBg(accentColor);
    previewBox.innerHTML = photoDataUrl
      ? `<img src="${escapeHtml(photoDataUrl)}" alt="Prévia da memória" class="w-full h-full object-cover" />`
      : `<div class="text-center text-[#F2EFEA]/75 px-4"><div class="flex justify-center mb-1">${iconSvg('camera', 'w-7 h-7')}</div><span class="text-xs font-semibold">Opcional: adicione uma foto</span></div>`;
    clearPhotoBtn.classList.toggle('hidden', !photoDataUrl);
  };

  body.querySelector('#mem-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      photoDataUrl = await compressImageToDataUrl(file);
      updatePreview();
      showToast('Foto pronta e otimizada!', '#34D399');
    } catch (err) {
      showToast(err.message || 'Erro ao processar foto', '#FB7185');
    }
  });
  clearPhotoBtn.addEventListener('click', () => { photoDataUrl = ''; updatePreview(); });
  body.querySelectorAll('[data-mem-mood]').forEach((b) => {
    b.addEventListener('click', () => {
      mood = b.dataset.memMood;
      accentColor = getMoodMeta(mood).color;
      body.querySelectorAll('[data-mem-mood]').forEach((x) => x.classList.toggle('is-active', x.dataset.memMood === mood));
      updatePreview();
    });
  });

  const form = body.querySelector('#mem-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateFields(form, [
      { id: 'mf-caption', test: (el) => el.value.trim().length > 0, msg: 'Escreva uma legenda curta para esta memória.' }
    ]);
    if (!ok) return;
    const saved = await saveMemoryToCloud({
      date: dateStr,
      caption: form.querySelector('#mf-caption').value,
      mood,
      location: form.querySelector('#mf-loc').value,
      photoDataUrl,
      accentColor
    });
    if (saved) { closeDynamicModal(); showToast('Memória guardada com carinho!', '#FF6B9D'); }
  });
}

export function openMemoryLightbox(memoryId) {
  const m = state.memories.find((x) => x.id === memoryId);
  if (!m) return;
  const mm = getMoodMeta(m.mood);
  const body = openDynamicModal(`
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold" style="background:${hexToRgba(mm.color, 0.16)}; color:${mm.textVar};">${iconSvg(mm.icon, 'w-3 h-3')}${mm.label}</span>
          <h2 class="text-base font-extrabold mt-1">${formatLongDatePt(m.date)}</h2>
        </div>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div class="rounded-2xl overflow-hidden aspect-[4/3] flex items-center justify-center" style="background:${memoryGradientBg(m.accentColor)};">
        ${m.photoDataUrl ? `<img src="${escapeHtml(m.photoDataUrl)}" alt="${escapeHtml(m.caption)}" class="w-full h-full object-cover" />` : `<div class="text-[#F2EFEA]/70">${iconSvg(mm.icon, 'w-14 h-14')}</div>`}
      </div>
      <p class="text-sm leading-relaxed font-medium">${escapeHtml(m.caption)}</p>
      ${m.location ? `<div class="text-xs flex items-center gap-1.5" style="color: var(--hl-text-muted);">${iconSvg('mapPin', 'w-3.5 h-3.5')}${escapeHtml(m.location)}</div>` : ''}
      <div class="flex items-center gap-2 pt-2 border-t" style="border-color: var(--hl-border);">
        <button type="button" id="lb-edit-btn" class="liquid-btn flex-1">${iconSvg('edit', 'w-4 h-4')}<span>Editar</span></button>
        <button type="button" id="lb-del-btn" class="liquid-btn-danger">${iconSvg('trash', 'w-4 h-4')}<span>Excluir</span></button>
      </div>
    </div>
  `, 'Visualizar memória', 'max-w-lg');

  body.querySelector('#lb-edit-btn').addEventListener('click', () => { closeDynamicModal(); openMemoryModal(m.date); });
  body.querySelector('#lb-del-btn').addEventListener('click', async () => {
    if (!state.user) { await ensureSignedIn(); return; }
    const ok = await confirmAction({ title: 'Excluir memória?', message: `A memória de ${formatLongDatePt(m.date)} será removida.` });
    if (!ok) return;
    await deleteMemoryFromCloud(m.id);
    closeDynamicModal();
    showToast('Memória excluída', '#FB7185');
  });
}

// =========================================================================
// YEAR PLAN MODAL
// =========================================================================
export function openYearPlanModal() {
  const body = openDynamicModal(`
    <form id="yp-form" novalidate class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-extrabold">Editar Plano do Ano</h2>
        <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label for="yp-year" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Ano foco</label>
          <select id="yp-year" class="hl-input !text-sm font-bold">
            ${[2026, 2027, 2028].map((y) => `<option value="${y}" ${state.planYear === y ? 'selected' : ''}>${y}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="yp-word" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Palavra do ano</label>
          <input id="yp-word" type="text" maxlength="40" value="${escapeHtml(state.yearWord)}" placeholder="Ex: Presença" class="hl-input" />
        </div>
      </div>
      <div>
        <label for="yp-motto" class="block text-[11px] font-bold uppercase tracking-wider mb-1" style="color: var(--hl-text-muted);">Lema do ano</label>
        <textarea id="yp-motto" rows="3" maxlength="180" class="hl-input">${escapeHtml(state.yearMotto)}</textarea>
      </div>
      <button type="submit" class="liquid-btn-primary w-full">Salvar plano</button>
    </form>
  `, 'Plano do ano', 'max-w-md');

  body.querySelector('#yp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveUserSettingsToCloud({
      planYear: Number(body.querySelector('#yp-year').value),
      yearWord: body.querySelector('#yp-word').value.trim(),
      yearMotto: body.querySelector('#yp-motto').value.trim()
    });
    closeDynamicModal();
    showToast('Plano do ano atualizado!', '#FACC48');
  });
}

// =========================================================================
// REMINDERS MODAL
// =========================================================================
export function openRemindersModal() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';

  const paint = (body) => {
    body.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-lg font-extrabold">Lembretes</h2>
            <p class="text-xs" style="color: var(--hl-text-muted);">Rituais suaves para manter seu ritmo</p>
          </div>
          <button type="button" data-close-modal class="liquid-btn-icon !w-9 !h-9" aria-label="Fechar">${iconSvg('close', 'w-4 h-4')}</button>
        </div>

        ${perm === 'default' ? `
          <button type="button" id="rem-enable-notif" class="liquid-btn w-full justify-center">
            ${iconSvg('bell', 'w-4 h-4')}<span>Ativar notificações do navegador</span>
          </button>
        ` : (perm === 'granted' ? `<p class="text-xs font-semibold flex items-center gap-1.5" style="color: var(--hl-mint-text);">${iconSvg('checkCircle', 'w-4 h-4')}Notificações do navegador ativas</p>` : '')}

        <div class="space-y-2 max-h-56 overflow-y-auto hl-scroll pr-1">
          ${state.reminders.map((r) => {
            const cat = REMINDER_CATEGORIES.find((c) => c.id === r.category) || REMINDER_CATEGORIES[4];
            return `
              <div class="flex items-center justify-between gap-2.5 p-3 rounded-2xl border" style="background: var(--hl-surface-2); border-color: var(--hl-border);">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="px-2 py-1 rounded-xl text-xs font-extrabold tnum shrink-0" style="background: ${hexToRgba(cat.color, 0.16)}; color: ${toneColor(cat.color)};">${escapeHtml(r.time)}</span>
                  <div class="min-w-0">
                    <div class="text-xs font-bold truncate ${r.active ? '' : 'opacity-50'}">${escapeHtml(r.title)}</div>
                    <div class="text-[10px] uppercase font-semibold" style="color: var(--hl-text-muted);">${cat.label}</div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button type="button" data-rem-toggle="${r.id}" aria-pressed="${r.active ? 'true' : 'false'}" class="liquid-chip !min-h-[30px] !px-2.5 !text-[10px] ${r.active ? 'is-active' : ''}">${r.active ? 'Ativo' : 'Pausado'}</button>
                  <button type="button" data-rem-del="${r.id}" class="p-1.5 rounded-lg" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(r.title)}">${iconSvg('trash', 'w-3.5 h-3.5')}</button>
                </div>
              </div>
            `;
          }).join('') || `<p class="text-xs text-center py-3" style="color: var(--hl-text-muted);">Nenhum lembrete criado.</p>`}
        </div>

        <form id="rem-form" novalidate class="space-y-3 pt-3 border-t" style="border-color: var(--hl-border);">
          <div class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Novo lembrete</div>
          <div class="grid grid-cols-3 gap-2">
            <div class="col-span-2">
              <label for="rf-title" class="sr-only">Título do lembrete</label>
              <input id="rf-title" type="text" maxlength="80" placeholder="Ex: Hora do diário" class="hl-input !text-xs" />
            </div>
            <div>
              <label for="rf-time" class="sr-only">Horário</label>
              <input id="rf-time" type="time" value="21:00" class="hl-input !text-xs tnum" />
            </div>
          </div>
          <div class="flex items-center gap-2">
            <label for="rf-cat" class="sr-only">Categoria</label>
            <select id="rf-cat" class="hl-input !text-xs font-semibold flex-1">
              ${REMINDER_CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('')}
            </select>
            <button type="submit" class="liquid-btn-primary shrink-0">Adicionar</button>
          </div>
        </form>
      </div>
    `;

    body.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeDynamicModal));
    body.querySelector('#rem-enable-notif')?.addEventListener('click', async () => {
      try {
        const res = await Notification.requestPermission();
        if (res === 'granted') showToast('Notificações ativadas!', '#34D399');
        paint(body);
      } catch { /* ignore */ }
    });
    body.querySelectorAll('[data-rem-toggle]').forEach((b) => b.addEventListener('click', async () => {
      await toggleReminderToCloud(b.dataset.remToggle);
      paint(body);
    }));
    body.querySelectorAll('[data-rem-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!state.user) { await ensureSignedIn(); return; }
      const ok = await confirmAction({ title: 'Excluir lembrete?', message: 'Este lembrete será removido.' });
      if (!ok) return;
      await deleteReminderFromCloud(b.dataset.remDel);
      paint(body);
    }));
    const form = body.querySelector('#rem-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = validateFields(form, [
        { id: 'rf-title', test: (el) => el.value.trim().length > 0, msg: 'Digite o texto do lembrete.' },
        { id: 'rf-time', test: (el) => /^([01]\d|2[0-3]):[0-5]\d$/.test(el.value), msg: 'Horário inválido.' }
      ]);
      if (!ok) return;
      const saved = await saveReminderToCloud({
        title: form.querySelector('#rf-title').value,
        time: form.querySelector('#rf-time').value,
        category: form.querySelector('#rf-cat').value,
        active: true,
        days: WEEKDAYS_MON_FIRST.map((w) => w.dow)
      });
      if (saved) { showToast('Lembrete criado!', '#FACC48'); paint(body); }
    });
  };

  const body = openDynamicModal('', 'Lembretes', 'max-w-md');
  paint(body);
}

// =========================================================================
// FOCUS TIMER MODAL (RITMA)
// =========================================================================
const timerState = { habitId: null, totalSeconds: 600, remainingSeconds: 600, running: false, interval: null };

export function openTimerModal(preferredHabitId = null) {
  const timedHabits = state.habits.filter((h) => h.mode === 'timer');
  const targetHabit = state.habits.find((h) => h.id === preferredHabitId) || timedHabits[0] || state.habits[0];
  if (!targetHabit) { showToast('Adicione um hábito primeiro', '#FACC48'); return; }
  selectTimerHabit(targetHabit.id);
  const modal = document.getElementById('timer-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  pushModalFocus(modal);
}

export function closeTimerModal() {
  pauseTimer();
  const modal = document.getElementById('timer-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  popModalFocus(modal);
}

function selectTimerHabit(habitId) {
  pauseTimer();
  const h = state.habits.find((x) => x.id === habitId);
  if (!h) return;
  const mins = h.mode === 'timer' ? h.target : 15;
  timerState.habitId = h.id;
  timerState.totalSeconds = mins * 60;
  timerState.remainingSeconds = mins * 60;
  updateTimerUI();
}

function pauseTimer() {
  timerState.running = false;
  if (timerState.interval) { clearInterval(timerState.interval); timerState.interval = null; }
}

export function toggleTimerRunning() {
  if (timerState.running) { pauseTimer(); updateTimerUI(); return; }
  if (timerState.remainingSeconds <= 0) timerState.remainingSeconds = timerState.totalSeconds;
  timerState.running = true;
  timerState.interval = setInterval(() => {
    timerState.remainingSeconds--;
    if (timerState.remainingSeconds <= 0) { timerState.remainingSeconds = 0; pauseTimer(); completeTimerHabit(); }
    updateTimerUI();
  }, 1000);
  updateTimerUI();
}

export function resetTimer() {
  pauseTimer();
  timerState.remainingSeconds = timerState.totalSeconds;
  updateTimerUI();
}

export function addOneMinuteTimer() {
  timerState.totalSeconds += 60;
  timerState.remainingSeconds += 60;
  updateTimerUI();
}

export async function completeTimerHabit() {
  const h = state.habits.find((x) => x.id === timerState.habitId);
  if (!h) return;
  closeTimerModal();
  await mutateHabitValue(h.id, state.selectedDay, h.target);
}

function updateTimerUI() {
  const h = state.habits.find((x) => x.id === timerState.habitId) || state.habits[0];
  if (!h) return;
  const col = toneColor(h.color);
  const iconBox = document.getElementById('timer-habit-icon');
  iconBox.style.background = hexToRgba(col, 0.16);
  iconBox.style.color = col;
  iconBox.innerHTML = iconSvg(h.icon, 'w-5 h-5');
  document.getElementById('timer-habit-title').textContent = h.name;

  const picker = document.getElementById('timer-habit-picker');
  picker.innerHTML = state.habits.map((item) => `
    <button type="button" data-timer-pick="${item.id}" class="liquid-chip !min-h-[32px] !px-2.5 !text-[11px] ${item.id === h.id ? 'is-active' : ''}">${escapeHtml(item.name)}</button>
  `).join('');
  picker.querySelectorAll('[data-timer-pick]').forEach((btn) => btn.addEventListener('click', () => selectTimerHabit(btn.dataset.timerPick)));

  const mm = String(Math.floor(timerState.remainingSeconds / 60)).padStart(2, '0');
  const ss = String(timerState.remainingSeconds % 60).padStart(2, '0');
  document.getElementById('timer-clock').textContent = `${mm}:${ss}`;
  document.getElementById('timer-substatus').textContent = timerState.running ? 'Foco em andamento...' : (timerState.remainingSeconds < timerState.totalSeconds ? 'Pausado' : 'Pronto para começar');

  const ring = document.getElementById('timer-ring');
  const circ = 2 * Math.PI * 86;
  const pct = timerState.totalSeconds > 0 ? timerState.remainingSeconds / timerState.totalSeconds : 0;
  ring.style.stroke = col;
  ring.style.strokeDashoffset = (circ * (1 - pct)).toFixed(2);
  const toggleBtn = document.getElementById('timer-toggle-btn');
  toggleBtn.style.backgroundColor = col;
  toggleBtn.textContent = timerState.running ? 'Pausar' : 'Iniciar';
}

// =========================================================================
// SETTINGS MODAL
// =========================================================================
export function openSettingsModal() {
  const modal = document.getElementById('settings-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  pushModalFocus(modal);
}

export function closeSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  popModalFocus(modal);
}
