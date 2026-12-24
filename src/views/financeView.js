import { BUDGET_BUCKETS, MONTHS_SHORT } from '../constants.js';
import { iconSvg } from '../icons.js';
import { navigateTo, state, triggerRender } from '../state.js';
import {
  clearFieldError, escapeHtml, formatBRL, formatMonthLabel, formatShortDatePt,
  hexToRgba, parseBRLInput, shiftMonth, showFieldError
} from '../utils.js';
import {
  deleteAnnualBillFromCloud, deleteTransactionFromCloud, ensureSignedIn,
  exportTransactionsCsv, reserveAnnualBillMonth, saveAnnualBillToCloud, saveUserSettingsToCloud
} from '../cloud.js';
import { confirmAction, showToast } from '../ui/feedback.js';
import { bindSegmentedBar, renderSegmentedBar } from '../ui/segmentedBar.js';

export function renderFinanceTabView(container, callbacks) {
  const sub = state.subTab.finance;
  const monthKey = state.financeMonth;

  container.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
      ${renderSegmentedBar('finance-seg', [
        { id: 'budget', label: '50/30/20', icon: 'barChart' },
        { id: 'transactions', label: 'Transações', icon: 'list' },
        { id: 'annual', label: 'Anuais ÷12', icon: 'repeat' }
      ], sub, 'Seções de Finanças')}

      <div class="flex flex-wrap items-center gap-2">
        ${sub !== 'annual' ? `
          <div class="flex items-center gap-1.5">
            <button type="button" id="fin-prev-month" class="liquid-btn-icon !w-9 !h-9" aria-label="Mês anterior">${iconSvg('chevronLeft', 'w-4 h-4')}</button>
            <span class="px-3 py-1.5 rounded-full text-xs font-extrabold min-w-[116px] text-center" style="background: var(--hl-surface); border: 1px solid var(--hl-border);">${formatMonthLabel(monthKey)}</span>
            <button type="button" id="fin-next-month" class="liquid-btn-icon !w-9 !h-9" aria-label="Próximo mês">${iconSvg('chevronRight', 'w-4 h-4')}</button>
          </div>
        ` : ''}
        <button type="button" id="fin-primary-cta" class="liquid-btn-primary">
          ${iconSvg('plus', 'w-4 h-4')}
          <span>${sub === 'annual' ? 'Nova conta anual' : 'Nova transação'}</span>
        </button>
      </div>
    </div>
    <div id="finance-sub-content"></div>
  `;

  container.querySelector('#fin-prev-month')?.addEventListener('click', () => { state.financeMonth = shiftMonth(state.financeMonth, -1); triggerRender(); });
  container.querySelector('#fin-next-month')?.addEventListener('click', () => { state.financeMonth = shiftMonth(state.financeMonth, 1); triggerRender(); });
  container.querySelector('#fin-primary-cta').addEventListener('click', () => {
    if (sub === 'annual') callbacks.openAnnualBillModal(null);
    else callbacks.openTransactionModal(null);
  });

  const slot = container.querySelector('#finance-sub-content');
  if (sub === 'transactions') renderTransactionsView(slot, callbacks);
  else if (sub === 'annual') renderAnnualBillsView(slot, callbacks);
  else renderBudget503020View(slot, callbacks);

  bindSegmentedBar(container, 'finance-seg', (nextSub) => navigateTo('finance', nextSub));
}

function renderBudget503020View(container, callbacks) {
  const monthKey = state.financeMonth;
  const monthTx = state.transactions.filter((t) => String(t.date || '').startsWith(monthKey));
  const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
  const expenses = monthTx.filter((t) => t.type === 'expense');
  const totalExpense = expenses.reduce((s, t) => s + Number(t.amount || 0), 0);
  const balance = income - totalExpense;
  const monthlyProvision = state.annualBills.filter((b) => !b.paid).reduce((s, b) => s + Number(b.annualAmount || 0) / 12, 0);

  const baseIncome = income > 0 ? income : Math.max(0, Number(state.monthlyIncomeBaseline || 0));

  const bucketStats = BUDGET_BUCKETS.map((b) => {
    const spent = expenses.filter((t) => t.bucket === b.id).reduce((s, t) => s + Number(t.amount || 0), 0);
    const target = baseIncome * (b.pct / 100);
    const ratio = target > 0 ? (spent / target) * 100 : 0;
    const shareOfIncome = baseIncome > 0 ? (spent / baseIncome) * 100 : 0;
    let status = { label: 'Dentro da meta', icon: 'checkCircle', color: 'var(--hl-lime-text)', bg: 'rgba(163,230,53,0.14)' };
    if (b.id !== 'savings') {
      if (ratio > 100) status = { label: 'Acima da meta', icon: 'alertCircle', color: 'var(--hl-danger-text)', bg: 'var(--hl-danger-bg)' };
      else if (ratio > 85) status = { label: 'Atenção', icon: 'clock', color: 'var(--hl-warn-text)', bg: 'rgba(250,204,72,0.14)' };
    } else {
      if (ratio < 60 && baseIncome > 0) status = { label: 'Abaixo da meta', icon: 'clock', color: 'var(--hl-warn-text)', bg: 'rgba(250,204,72,0.14)' };
      else if (ratio >= 100) status = { label: 'Meta batida', icon: 'checkCircle', color: 'var(--hl-mint-text)', bg: 'rgba(52,211,153,0.16)' };
    }
    return { ...b, spent, target, ratio, shareOfIncome, status };
  });

  // Category breakdown
  const catMap = new Map();
  for (const t of expenses) {
    const key = t.category || 'Outros';
    catMap.set(key, (catMap.get(key) || 0) + Number(t.amount || 0));
  }
  const topCats = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);

  container.innerHTML = `
    <div class="mb-5">
      <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Finanças · 50/30/20</h1>
      <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Clareza mensal em R$, metas de orçamento e reserva para contas anuais</p>
    </div>

    <!-- KPI Cards -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
      <div class="hl-card rounded-[1.25rem] p-4">
        <div class="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">
          <span>Receitas</span>
          <span style="color: var(--hl-mint-text);">${iconSvg('arrowDownLeft', 'w-4 h-4')}</span>
        </div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1.5" style="color: var(--hl-mint-text);">${formatBRL(income)}</div>
      </div>
      <div class="hl-card rounded-[1.25rem] p-4">
        <div class="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">
          <span>Despesas</span>
          <span style="color: var(--hl-peach-text);">${iconSvg('arrowUpRight', 'w-4 h-4')}</span>
        </div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1.5">${formatBRL(totalExpense)}</div>
      </div>
      <div class="hl-card rounded-[1.25rem] p-4">
        <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Saldo do mês</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1.5" style="color: ${balance >= 0 ? 'var(--hl-lime-text)' : 'var(--hl-danger-text)'};">${formatBRL(balance)}</div>
      </div>
      <div class="hl-card rounded-[1.25rem] p-4">
        <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Provisão anual ÷12</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1.5" style="color: var(--hl-sky-text);">${formatBRL(monthlyProvision)}</div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <!-- 50/30/20 Breakdown -->
      <section class="lg:col-span-7 hl-card rounded-[1.25rem] p-5 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-extrabold">Orçamento 50/30/20</h2>
            <p class="text-xs tnum" style="color: var(--hl-text-muted);">Base de cálculo: <strong>${formatBRL(baseIncome)}</strong> ${income > 0 ? '(receitas do mês)' : '(renda planejada)'}</p>
          </div>
          <button type="button" id="edit-income-base-btn" class="liquid-btn liquid-btn-sm">Ajustar renda base</button>
        </div>

        <div id="income-base-editor" class="hidden p-3.5 rounded-2xl space-y-2" style="background: var(--hl-surface-2); border: 1px solid var(--hl-border);">
          <label for="income-base-input" class="block text-xs font-bold">Renda mensal planejada (R$)</label>
          <div class="flex gap-2">
            <input id="income-base-input" type="text" inputmode="decimal" value="${String(state.monthlyIncomeBaseline || 0)}" class="hl-input tnum" placeholder="Ex: 8500,00" />
            <button type="button" id="save-income-base-btn" class="liquid-btn-primary shrink-0">Salvar</button>
          </div>
        </div>

        <div class="space-y-4">
          ${bucketStats.map((b) => `
            <div class="p-3.5 rounded-2xl space-y-2.5" style="background: var(--hl-surface-2); border: 1px solid var(--hl-border);">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full" aria-hidden="true" style="background: ${b.color};"></span>
                    <span class="text-sm font-extrabold">${b.label} (${b.pct}%)</span>
                  </div>
                  <p class="text-[11px] mt-0.5" style="color: var(--hl-text-muted);">${b.desc}</p>
                </div>
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold" style="background: ${b.status.bg}; color: ${b.status.color};">
                  ${iconSvg(b.status.icon, 'w-3.5 h-3.5')}
                  <span>${b.status.label}</span>
                </span>
              </div>
              <div class="w-full h-2.5 rounded-full overflow-hidden" style="background: rgba(139,147,162,0.18);">
                <div class="h-full rounded-full transition-all duration-500" style="width: ${Math.min(100, Math.round(b.ratio))}%; background: ${b.color};"></div>
              </div>
              <div class="flex flex-wrap items-center justify-between text-xs tnum" style="color: var(--hl-text-muted);">
                <span>Realizado: <strong style="color: var(--hl-text);">${formatBRL(b.spent)}</strong> (${b.shareOfIncome.toFixed(1)}%)</span>
                <span>Meta: <strong>${formatBRL(b.target)}</strong></span>
              </div>
            </div>
          `).join('')}
        </div>

        <!-- Accessible Summary Table -->
        <div class="overflow-x-auto pt-2">
          <table class="w-full text-xs text-left tnum">
            <caption class="sr-only">Resumo do orçamento 50/30/20 em reais</caption>
            <thead>
              <tr class="border-b" style="border-color: var(--hl-border); color: var(--hl-text-muted);">
                <th scope="col" class="py-2 pr-3 font-bold">Grupo</th>
                <th scope="col" class="py-2 px-3 font-bold text-right">Meta</th>
                <th scope="col" class="py-2 px-3 font-bold text-right">Realizado</th>
                <th scope="col" class="py-2 pl-3 font-bold text-right">Diferença</th>
              </tr>
            </thead>
            <tbody>
              ${bucketStats.map((b) => {
                const diff = b.target - b.spent;
                return `
                  <tr class="border-b last:border-b-0" style="border-color: var(--hl-border);">
                    <th scope="row" class="py-2.5 pr-3 font-semibold">${b.label}</th>
                    <td class="py-2.5 px-3 text-right">${formatBRL(b.target)}</td>
                    <td class="py-2.5 px-3 text-right font-bold">${formatBRL(b.spent)}</td>
                    <td class="py-2.5 pl-3 text-right font-bold" style="color: ${diff >= 0 ? 'var(--hl-mint-text)' : 'var(--hl-danger-text)'};">${diff >= 0 ? '+' : ''}${formatBRL(diff)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <!-- Categories + Export -->
      <aside class="lg:col-span-5 space-y-4">
        <div class="hl-card rounded-[1.25rem] p-5 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-extrabold uppercase tracking-wider" style="color: var(--hl-text-muted);">Maiores categorias</h2>
            <button type="button" id="fin-export-csv-btn" class="liquid-btn liquid-btn-sm">${iconSvg('download', 'w-3.5 h-3.5')}<span>CSV</span></button>
          </div>
          ${topCats.length ? topCats.map(([cat, val]) => {
            const pct = totalExpense > 0 ? Math.round((val / totalExpense) * 100) : 0;
            return `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs tnum">
                  <span class="font-bold">${escapeHtml(cat)}</span>
                  <span><strong>${formatBRL(val)}</strong> <span style="color: var(--hl-text-muted);">(${pct}%)</span></span>
                </div>
                <div class="w-full h-2 rounded-full overflow-hidden" style="background: var(--hl-surface-2);">
                  <div class="h-full rounded-full" style="width: ${pct}%; background: linear-gradient(90deg, #38BDF8, #34D399);"></div>
                </div>
              </div>
            `;
          }).join('') : `<p class="text-xs py-4 text-center" style="color: var(--hl-text-muted);">Sem despesas neste mês.</p>`}
        </div>

        <div class="hl-card rounded-[1.25rem] p-5 flex items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-extrabold">Últimos lançamentos</h3>
            <p class="text-xs" style="color: var(--hl-text-muted);">${monthTx.length} transações em ${formatMonthLabel(monthKey)}</p>
          </div>
          <button type="button" id="fin-goto-tx-btn" class="liquid-btn liquid-btn-sm">Ver todas →</button>
        </div>
      </aside>
    </div>
  `;

  container.querySelector('#edit-income-base-btn').addEventListener('click', () => {
    container.querySelector('#income-base-editor').classList.toggle('hidden');
  });
  container.querySelector('#save-income-base-btn').addEventListener('click', async () => {
    const inp = container.querySelector('#income-base-input');
    const val = parseBRLInput(inp.value);
    if (!Number.isFinite(val) || val < 0) {
      showFieldError(inp, 'Informe um valor válido em reais.');
      inp.focus();
      return;
    }
    clearFieldError(inp);
    await saveUserSettingsToCloud({ monthlyIncomeBaseline: val });
    showToast('Renda base atualizada', '#34D399');
  });
  container.querySelector('#fin-export-csv-btn').addEventListener('click', exportTransactionsCsv);
  container.querySelector('#fin-goto-tx-btn').addEventListener('click', () => navigateTo('finance', 'transactions'));
}

function renderTransactionsView(container, callbacks) {
  const monthKey = state.financeMonth;
  const search = state.txSearch.trim().toLowerCase();
  const filtered = state.transactions.filter((t) => {
    if (!String(t.date || '').startsWith(monthKey)) return false;
    if (state.txTypeFilter !== 'all' && t.type !== state.txTypeFilter) return false;
    if (state.txBucketFilter !== 'all' && t.bucket !== state.txBucketFilter) return false;
    if (search) {
      const hay = `${t.title} ${t.category} ${t.notes || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const bucketLabel = { income: 'Receita', needs: 'Essenciais 50%', wants: 'Desejos 30%', savings: 'Poupança 20%' };
  const bucketColor = { income: '#34D399', needs: '#38BDF8', wants: '#FF7A45', savings: '#A3E635' };

  container.innerHTML = `
    <div class="flex flex-wrap items-end justify-between gap-4 mb-4">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Transações</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">${filtered.length} lançamentos em ${formatMonthLabel(monthKey)}</p>
      </div>
      <button type="button" id="tx-csv-btn" class="liquid-btn liquid-btn-sm">${iconSvg('download', 'w-3.5 h-3.5')}<span>Exportar CSV</span></button>
    </div>

    <div class="hl-card rounded-[1.25rem] p-4 mb-4 space-y-3">
      <div class="relative">
        <label for="tx-search-input" class="sr-only">Buscar transações</label>
        <span class="absolute left-3.5 top-1/2 -translate-y-1/2" style="color: var(--hl-text-muted);">${iconSvg('search', 'w-4 h-4')}</span>
        <input id="tx-search-input" type="search" value="${escapeHtml(state.txSearch)}" placeholder="Buscar por título, categoria ou nota..." class="hl-input !pl-10" />
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${[
          { id: 'all', label: 'Todas' },
          { id: 'income', label: 'Receitas' },
          { id: 'expense', label: 'Despesas' }
        ].map((f) => `<button type="button" data-tx-type="${f.id}" class="liquid-chip ${state.txTypeFilter === f.id ? 'is-active' : ''}">${f.label}</button>`).join('')}
        <span class="w-px h-6 mx-1 self-center" style="background: var(--hl-border-strong);" aria-hidden="true"></span>
        ${[
          { id: 'all', label: 'Todos grupos' },
          { id: 'needs', label: 'Essenciais' },
          { id: 'wants', label: 'Desejos' },
          { id: 'savings', label: 'Poupança' }
        ].map((f) => `<button type="button" data-tx-bucket="${f.id}" class="liquid-chip ${state.txBucketFilter === f.id ? 'is-active' : ''}">${f.label}</button>`).join('')}
      </div>
    </div>

    <div class="hl-card rounded-[1.25rem] overflow-hidden">
      ${filtered.length ? filtered.map((t) => {
        const isInc = t.type === 'income';
        const col = bucketColor[t.bucket] || '#38BDF8';
        return `
          <div class="flex items-center justify-between gap-3 px-4 py-3.5 border-t first:border-t-0" style="border-color: var(--hl-border);">
            <div class="flex items-center gap-3 min-w-0 flex-1">
              <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background: ${hexToRgba(col, 0.16)}; color: ${col};">
                ${iconSvg(isInc ? 'arrowDownLeft' : 'arrowUpRight', 'w-4 h-4')}
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-sm font-bold truncate">${escapeHtml(t.title)}</div>
                <div class="text-[11px] flex flex-wrap items-center gap-1.5" style="color: var(--hl-text-muted);">
                  <span>${formatShortDatePt(t.date)}</span>
                  <span>·</span>
                  <span>${escapeHtml(t.category)}</span>
                  <span>·</span>
                  <span class="px-1.5 py-0.5 rounded-full font-semibold" style="background: var(--hl-surface-2);">${bucketLabel[t.bucket] || t.bucket}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="text-sm font-extrabold tnum" style="color: ${isInc ? 'var(--hl-mint-text)' : 'var(--hl-text)'};">
                ${isInc ? '+' : '−'} ${formatBRL(t.amount)}
              </span>
              <button type="button" data-edit-tx="${t.id}" class="p-2 rounded-lg opacity-75 hover:opacity-100" aria-label="Editar ${escapeHtml(t.title)}">${iconSvg('edit', 'w-3.5 h-3.5')}</button>
              <button type="button" data-del-tx="${t.id}" class="p-2 rounded-lg opacity-75 hover:opacity-100" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(t.title)}">${iconSvg('trash', 'w-3.5 h-3.5')}</button>
            </div>
          </div>
        `;
      }).join('') : `<div class="p-8 text-center text-sm" style="color: var(--hl-text-muted);">Nenhuma transação encontrada para os filtros selecionados.</div>`}
    </div>
  `;

  const searchIn = container.querySelector('#tx-search-input');
  searchIn.addEventListener('input', () => {
    state.txSearch = searchIn.value;
    const pos = searchIn.selectionStart;
    renderTransactionsView(container, callbacks);
    const nextIn = container.querySelector('#tx-search-input');
    if (nextIn) { nextIn.focus(); nextIn.setSelectionRange(pos, pos); }
  });
  container.querySelectorAll('[data-tx-type]').forEach((b) => b.addEventListener('click', () => { state.txTypeFilter = b.dataset.txType; triggerRender(); }));
  container.querySelectorAll('[data-tx-bucket]').forEach((b) => b.addEventListener('click', () => { state.txBucketFilter = b.dataset.txBucket; triggerRender(); }));
  container.querySelector('#tx-csv-btn').addEventListener('click', exportTransactionsCsv);
  container.querySelectorAll('[data-edit-tx]').forEach((b) => b.addEventListener('click', () => {
    const t = state.transactions.find((x) => x.id === b.dataset.editTx);
    if (t) callbacks.openTransactionModal(t);
  }));
  container.querySelectorAll('[data-del-tx]').forEach((b) => b.addEventListener('click', async () => {
    const t = state.transactions.find((x) => x.id === b.dataset.delTx);
    if (!t) return;
    if (!state.user) { await ensureSignedIn(); return; }
    const ok = await confirmAction({ title: `Excluir "${t.title}"?`, message: `Valor de ${formatBRL(t.amount)} será removido do histórico.` });
    if (!ok) return;
    await deleteTransactionFromCloud(t.id);
    showToast('Transação excluída', '#FB7185');
  }));
}

function renderAnnualBillsView(container, callbacks) {
  const totalAnnual = state.annualBills.reduce((s, b) => s + Number(b.annualAmount || 0), 0);
  const totalMonthly = totalAnnual / 12;
  const totalSaved = state.annualBills.reduce((s, b) => s + Number(b.savedAmount || 0), 0);

  container.innerHTML = `
    <div class="mb-4">
      <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Contas Anuais ÷12</h1>
      <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Dilua gastos grandes (IPVA, seguro, viagens) em pequenas reservas mensais previsíveis</p>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-5">
      <div class="hl-card rounded-2xl p-4">
        <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Total anual</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1">${formatBRL(totalAnnual)}</div>
      </div>
      <div class="hl-card rounded-2xl p-4">
        <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Provisão mensal (÷12)</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1" style="color: var(--hl-sky-text);">${formatBRL(totalMonthly)}/mês</div>
      </div>
      <div class="hl-card rounded-2xl p-4">
        <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Total já reservado</div>
        <div class="text-xl sm:text-2xl font-extrabold tnum mt-1" style="color: var(--hl-mint-text);">${formatBRL(totalSaved)}</div>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${state.annualBills.map((b) => {
        const monthly = Number(b.annualAmount || 0) / 12;
        const pct = Math.min(100, Math.round((Number(b.savedAmount || 0) / Math.max(1, Number(b.annualAmount || 1))) * 100));
        return `
          <article class="hl-card rounded-[1.25rem] p-5 space-y-3.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">
                  <span>${escapeHtml(b.category)}</span>
                  <span>·</span>
                  <span>Vence em ${MONTHS_SHORT[(Math.max(1, Math.min(12, b.dueMonth)) - 1)]}</span>
                </div>
                <h3 class="text-base font-extrabold mt-0.5">${escapeHtml(b.title)}</h3>
              </div>
              <span class="px-2.5 py-1 rounded-full text-xs font-extrabold tnum shrink-0" style="background: rgba(56,189,248,0.16); color: var(--hl-sky-text);">
                ${formatBRL(monthly)}/mês
              </span>
            </div>

            <div class="space-y-1.5">
              <div class="w-full h-2.5 rounded-full overflow-hidden" style="background: var(--hl-surface-2);">
                <div class="h-full rounded-full transition-all duration-500" style="width: ${pct}%; background: ${b.paid ? '#A3E635' : '#38BDF8'};"></div>
              </div>
              <div class="flex items-center justify-between text-xs tnum" style="color: var(--hl-text-muted);">
                <span>Reservado: <strong style="color: var(--hl-text);">${formatBRL(b.savedAmount)}</strong> (${pct}%)</span>
                <span>Total: <strong>${formatBRL(b.annualAmount)}</strong></span>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-2 border-t" style="border-color: var(--hl-border);">
              <button type="button" data-reserve-bill="${b.id}" class="liquid-btn-primary !min-h-[40px] flex-1" ${pct >= 100 ? 'disabled style="opacity:0.5;"' : ''}>
                ${iconSvg('plus', 'w-3.5 h-3.5')}
                <span>Reservar mês</span>
              </button>
              <button type="button" data-toggle-paid="${b.id}" aria-pressed="${b.paid ? 'true' : 'false'}" class="liquid-chip ${b.paid ? 'is-active' : ''}">
                ${iconSvg('check', 'w-3.5 h-3.5')}
                <span>${b.paid ? 'Pago' : 'Marcar pago'}</span>
              </button>
              <button type="button" data-edit-bill="${b.id}" class="liquid-btn-icon !w-10 !h-10" aria-label="Editar ${escapeHtml(b.title)}">${iconSvg('edit', 'w-4 h-4')}</button>
              <button type="button" data-del-bill="${b.id}" class="liquid-btn-icon !w-10 !h-10" style="color: var(--hl-danger-text);" aria-label="Excluir ${escapeHtml(b.title)}">${iconSvg('trash', 'w-4 h-4')}</button>
            </div>
          </article>
        `;
      }).join('') || `<div class="md:col-span-2 hl-card rounded-[1.25rem] p-8 text-center text-sm" style="color: var(--hl-text-muted);">Nenhuma conta anual cadastrada ainda.</div>`}
    </div>
  `;

  container.querySelectorAll('[data-reserve-bill]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await reserveAnnualBillMonth(btn.dataset.reserveBill, true);
      if (ok) showToast('Reserva mensal lançada em Poupança (20%)!', '#34D399');
    });
  });
  container.querySelectorAll('[data-toggle-paid]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const b = state.annualBills.find((x) => x.id === btn.dataset.togglePaid);
      if (!b) return;
      const ok = await saveAnnualBillToCloud({ ...b, paid: !b.paid }, b.id);
      if (ok) showToast(b.paid ? 'Marcado como em aberto' : 'Conta anual marcada como paga!', '#A3E635');
    });
  });
  container.querySelectorAll('[data-edit-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const b = state.annualBills.find((x) => x.id === btn.dataset.editBill);
      if (b) callbacks.openAnnualBillModal(b);
    });
  });
  container.querySelectorAll('[data-del-bill]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const b = state.annualBills.find((x) => x.id === btn.dataset.delBill);
      if (!b) return;
      if (!state.user) { await ensureSignedIn(); return; }
      const ok = await confirmAction({ title: `Excluir "${b.title}"?`, message: 'A conta anual e sua provisão serão removidas.' });
      if (!ok) return;
      await deleteAnnualBillFromCloud(b.id);
      showToast('Conta anual removida', '#FB7185');
    });
  });
}
