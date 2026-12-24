import { DAILY_QUOTES, MONTHS_PT, MONTHS_CAP, MONTHS_SHORT, WEEKDAYS_LONG, MOODS, XP } from './constants.js';

export const NOW = new Date();
export const YEAR = NOW.getFullYear();
export const TODAY_STR = formatDateStr(NOW);
export const TODAY_MONTH = TODAY_STR.slice(0, 7);

export function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, delta) {
  const dt = parseDate(dateStr);
  dt.setDate(dt.getDate() + delta);
  return formatDateStr(dt);
}

export function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS_CAP[(m || 1) - 1]} ${y}`;
}

export function getMonthGridDays(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  const leadEmpty = (first.getDay() + 6) % 7; // Monday first
  const cells = Array(leadEmpty).fill(null);
  for (let d = 1; d <= last.getDate(); d++) {
    cells.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function daysUntilDate(dateStr) {
  const target = parseDate(dateStr);
  const today = parseDate(TODAY_STR);
  return Math.ceil((target - today) / 86400000);
}

export function getWeekNumber(dateStr) {
  const d = parseDate(dateStr);
  const start = new Date(d.getFullYear(), 0, 1);
  const diff = Math.floor((d - start) / 86400000);
  return Math.floor((diff + start.getDay()) / 7) + 1;
}

export function getAllYearDays(year) {
  const days = [];
  const d = new Date(year, 0, 1);
  while (d.getFullYear() === year) {
    days.push(formatDateStr(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}

export const YEAR_DAYS = getAllYearDays(YEAR);
export const DAYS_UNTIL_TODAY = YEAR_DAYS.filter((d) => d <= TODAY_STR);

export function formatLongDatePt(dayStr) {
  const dt = parseDate(dayStr);
  return `${WEEKDAYS_LONG[dt.getDay()]}, ${dt.getDate()} de ${MONTHS_PT[dt.getMonth()]}`;
}

export function formatShortDatePt(dayStr) {
  const dt = parseDate(dayStr);
  return `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function formatDayMonthPt(dayStr) {
  const dt = parseDate(dayStr);
  return `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]}`;
}

export function formatNumberPt(n) {
  return Number(n || 0).toLocaleString('pt-BR');
}

export function formatBRL(value, showCents = true) {
  const n = Number(value) || 0;
  return n.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: showCents ? 2 : 0,
    maximumFractionDigits: showCents ? 2 : 0
  });
}

// Forgiving pt-BR currency parser: accepts "1.250,50", "1250.50", "R$ 300", etc.
export function parseBRLInput(raw) {
  if (typeof raw === 'number') return raw;
  const cleaned = String(raw || '').replace(/[R$\s]/g, '').trim();
  if (!cleaned) return NaN;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let norm = cleaned;
  if (hasComma && hasDot) {
    norm = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (hasComma) {
    norm = cleaned.replace(',', '.');
  }
  const n = Number(norm);
  return Number.isFinite(n) ? n : NaN;
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (s) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[s]));
}

export function hexToRgba(hex, alpha) {
  if (!hex || typeof hex !== 'string') return `rgba(163, 230, 53, ${alpha})`;
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.substring(0, 2), 16) || 163;
  const g = parseInt(full.substring(2, 4), 16) || 230;
  const b = parseInt(full.substring(4, 6), 16) || 53;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getMoodMeta(moodId) {
  return MOODS.find((m) => m.id === moodId) || MOODS[3];
}

// Habit engine
export function keyOf(id, day) {
  return `${id}|${day}`;
}

export function checkinDocId(uid, habitId, day) {
  return `${uid}_${habitId}_${day}`;
}

export function got(log, h, day) {
  return log[keyOf(h.id, day)] || 0;
}

export function isDue(h, day) {
  const dow = parseDate(day).getDay();
  return Array.isArray(h.days) && h.days.includes(dow);
}

export function isDone(log, h, day) {
  return got(log, h, day) >= h.target;
}

export function dayStat(habits, log, day) {
  let due = 0, done = 0, part = 0;
  for (const h of habits) {
    if (!isDue(h, day)) continue;
    due++;
    const v = got(log, h, day);
    if (v >= h.target) done++;
    else if (v > 0) part++;
  }
  return { due, done, part, perfect: due > 0 && done === due };
}

export function scheduleLabel(days) {
  if (!Array.isArray(days) || days.length === 7) return 'DIÁRIO';
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'SEG–SEX';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return 'FIM DE SEMANA';
  return `${days.length}× SEMANA`;
}

export function habitStreak(log, h, upToDay) {
  let streak = 0;
  let cur = upToDay;
  if (isDue(h, cur) && !isDone(log, h, cur)) {
    cur = addDays(cur, -1);
  }
  for (let i = 0; i < 400; i++) {
    if (cur < `${YEAR}-01-01`) break;
    if (!isDue(h, cur)) {
      cur = addDays(cur, -1);
      continue;
    }
    if (isDone(log, h, cur)) {
      streak++;
      cur = addDays(cur, -1);
    } else {
      break;
    }
  }
  return streak;
}

export function perfectDayStats(habits, log, upToDay) {
  let activeStreak = 0;
  let cur = upToDay;
  const todaySt = dayStat(habits, log, cur);
  if (!todaySt.perfect) cur = addDays(cur, -1);
  for (let i = 0; i < 400; i++) {
    if (cur < `${YEAR}-01-01`) break;
    const st = dayStat(habits, log, cur);
    if (st.due === 0) { cur = addDays(cur, -1); continue; }
    if (st.perfect) { activeStreak++; cur = addDays(cur, -1); }
    else break;
  }

  let bestStreak = 0, run = 0, perfectDays = 0, partialDays = 0, totalCheckins = 0;
  for (const d of YEAR_DAYS) {
    if (d > TODAY_STR) break;
    const st = dayStat(habits, log, d);
    totalCheckins += st.done;
    if (st.perfect) {
      perfectDays++;
      run++;
      if (run > bestStreak) bestStreak = run;
    } else {
      if (st.done > 0 || st.part > 0) partialDays++;
      run = 0;
    }
  }

  const totalXP = totalCheckins * XP.habit + perfectDays * XP.perfect;
  let level = 1;
  let xpRem = totalXP;
  while (true) {
    const need = 350 + level * 60;
    if (xpRem >= need) { xpRem -= need; level++; }
    else {
      return {
        activeStreak, bestStreak, perfectDays, partialDays,
        activeDays: perfectDays + partialDays,
        totalCheckins, totalXP, level,
        xpInLevel: xpRem, xpForNext: need
      };
    }
  }
}

export function shadeForRatio(ratio, baseHex) {
  if (ratio <= 0) return 'var(--hl-empty-cell)';
  if (ratio < 0.3) return hexToRgba(baseHex, 0.25);
  if (ratio < 0.6) return hexToRgba(baseHex, 0.50);
  if (ratio < 0.99) return hexToRgba(baseHex, 0.76);
  return baseHex;
}

// Memory image compression (JPEG <= 640px & < 300KB for Firestore rules)
export function compressImageToDataUrl(file, maxDim = 640, maxChars = 300000) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        for (const q of [0.8, 0.68, 0.55, 0.42]) {
          const url = canvas.toDataURL('image/jpeg', q);
          if (url.length <= maxChars) {
            resolve(url);
            return;
          }
        }
        // Final smaller resize
        const small = document.createElement('canvas');
        small.width = Math.max(1, Math.round(w * 0.65));
        small.height = Math.max(1, Math.round(h * 0.65));
        small.getContext('2d').drawImage(img, 0, 0, small.width, small.height);
        const finalUrl = small.toDataURL('image/jpeg', 0.5);
        if (finalUrl.length <= maxChars) resolve(finalUrl);
        else reject(new Error('A imagem ainda ficou muito grande. Tente outra foto menor.'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Inline accessible form validation
export function clearFieldError(inputEl) {
  if (!inputEl) return;
  inputEl.removeAttribute('aria-invalid');
  const errEl = inputEl.parentElement?.querySelector('.field-error[data-for="' + inputEl.id + '"]');
  if (errEl) errEl.remove();
}

export function showFieldError(inputEl, message) {
  if (!inputEl) return;
  inputEl.setAttribute('aria-invalid', 'true');
  const parent = inputEl.parentElement;
  if (!parent) return;
  const errId = `${inputEl.id}-err`;
  let errEl = parent.querySelector(`.field-error[data-for="${inputEl.id}"]`);
  if (!errEl) {
    errEl = document.createElement('p');
    errEl.id = errId;
    errEl.className = 'field-error';
    errEl.setAttribute('data-for', inputEl.id);
    errEl.setAttribute('role', 'alert');
    parent.appendChild(errEl);
  }
  errEl.textContent = message;
  inputEl.setAttribute('aria-describedby', errId);
}

export function clearAllFormErrors(formEl) {
  if (!formEl) return;
  formEl.querySelectorAll('.field-error').forEach((el) => el.remove());
  formEl.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
}

export function validateFields(formEl, checks) {
  clearAllFormErrors(formEl);
  let firstInvalid = null;
  for (const { id, test, msg } of checks) {
    const el = formEl.querySelector(`#${id}`);
    if (!el) continue;
    if (!test(el)) {
      showFieldError(el, msg);
      if (!firstInvalid) firstInvalid = el;
    }
  }
  if (firstInvalid) {
    firstInvalid.focus();
    return false;
  }
  return true;
}

// Accessible modal focus-trap & return-focus management
const modalStack = [];

export function getFocusable(container) {
  return Array.from(container.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((el) => el.offsetParent !== null);
}

export function pushModalFocus(modalEl) {
  const opener = document.activeElement;
  modalStack.push({ modalEl, opener });
  requestAnimationFrame(() => {
    const focusables = getFocusable(modalEl);
    if (focusables.length) focusables[0].focus({ preventScroll: true });
    else modalEl.focus({ preventScroll: true });
  });
}

export function popModalFocus(modalEl) {
  const idx = modalStack.findIndex((m) => m.modalEl === modalEl);
  if (idx === -1) return;
  const [{ opener }] = modalStack.splice(idx, 1);
  if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
    requestAnimationFrame(() => opener.focus({ preventScroll: true }));
  }
}

export function handleModalTabTrap(e) {
  if (e.key !== 'Tab' || !modalStack.length) return;
  const top = modalStack[modalStack.length - 1].modalEl;
  if (!top || top.classList.contains('hidden')) return;
  const focusables = getFocusable(top);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export function isReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Create decorative SVG gradient memory card preview (for demo showcase without fake URLs)
export function memoryGradientBg(accent = '#FF6B9D') {
  return `linear-gradient(145deg, ${hexToRgba(accent, 0.36)} 0%, rgba(23,23,27,0.88) 100%)`;
}

export function csvCell(v) {
  const s = String(v ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

export function getGreetingByHour(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function getUserFirstName(user) {
  const display = typeof user?.displayName === 'string' ? user.displayName.trim() : '';
  if (display) return display.split(/\s+/)[0];
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  if (email.includes('@')) {
    const local = email.split('@')[0];
    const token = local.split(/[._-]+/).find(Boolean);
    if (token) return token.charAt(0).toUpperCase() + token.slice(1);
  }
  return 'Visitante';
}

export function getDailyQuote(dateStr = null) {
  const targetStr = dateStr || formatDateStr(new Date());
  const dt = parseDate(targetStr);
  const startOfYear = new Date(dt.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((dt - startOfYear) / 86400000);
  const len = DAILY_QUOTES.length;
  const idx = (((dayOfYear - 1 + dt.getFullYear() * 7) % len) + len) % len;
  return DAILY_QUOTES[idx];
}

