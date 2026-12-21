import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  normalizeLocalhostUrl,
  isPopupFallbackError,
  signInWithGoogle,
  signOut,
  onAuthStateChanged,
  collection,
  doc,
  query,
  where,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp
} from './firebase.js';

// Normalize 127.0.0.1 -> localhost for Google Sign-In compatibility
normalizeLocalhostUrl();

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// =========================================================================
// CONSTANTS & METADATA
// =========================================================================
const NOW = new Date();
const YEAR = NOW.getFullYear();
const TODAY_STR = formatDateStr(NOW);
const XP = { habit: 10, perfect: 20 };

const PALETTE = [
  { id: 'gold',   hex: '#FACC48', name: 'Dourado' },
  { id: 'violet', hex: '#B197FC', name: 'Lavanda' },
  { id: 'coral',  hex: '#FF7A45', name: 'Coral' },
  { id: 'pink',   hex: '#FF6B9D', name: 'Rosa' },
  { id: 'lime',   hex: '#A3E635', name: 'Lima' },
  { id: 'mint',   hex: '#34D399', name: 'Menta' },
  { id: 'sky',    hex: '#38BDF8', name: 'Céu' },
  { id: 'amber',  hex: '#FB923C', name: 'Âmbar' },
  { id: 'teal',   hex: '#2DD4BF', name: 'Turquesa' },
  { id: 'rose',   hex: '#FB7185', name: 'Framboesa' }
];

const ICONS = {
  sunrise: '<path d="M12 2v4M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2M8 18a4 4 0 0 1 8 0"/><path d="M12 6l-2 2h4l-2-2z"/>',
  lotus: '<circle cx="12" cy="12" r="9"/><path d="M12 7c2 2.5 2 5.5 0 8-2-2.5-2-5.5 0-8z"/><path d="M7.5 13.5c2.2-.8 4 .5 4.5 1.5M16.5 13.5c-2.2-.8-4 .5-4.5 1.5"/>',
  pulse: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  lang: '<path d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1"/><path d="M22 22l-5-10-5 10M14 18h6"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  drop: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  walk: '<circle cx="13" cy="4" r="2"/><path d="M13 7l-2 5 3 3 1 6M10 12l-3 5-2 4M11 8l-4 2-1 3"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>',
  coffee: '<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>',
  dumbbell: '<path d="M6.5 6.5l11 11M21 21l-1-1M3 3l1 1M18 22l4-4M2 6l4-4M3 10l7-7M14 21l7-7"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
};

const PRESETS = [
  { name: 'Alongar 10 min', period: 'MANHÃ', mode: 'timer', target: 10, unit: 'min', icon: 'walk', color: '#A3E635' },
  { name: 'Escrever 500 palavras', period: 'NOITE', mode: 'binary', target: 1, unit: '', icon: 'pen', color: '#34D399' },
  { name: 'Sem cafeína', period: 'TODO O DIA', mode: 'binary', target: 1, unit: '', icon: 'coffee', color: '#FB923C' },
  { name: 'Banho frio', period: 'MANHÃ', mode: 'binary', target: 1, unit: '', icon: 'drop', color: '#38BDF8' },
  { name: 'Caminhar 10k passos', period: 'DIA', mode: 'counter', target: 10, unit: 'k passos', icon: 'walk', color: '#FACC48' },
  { name: 'Dormir antes das 23h', period: 'NOITE', mode: 'binary', target: 1, unit: '', icon: 'moon', color: '#B197FC' }
];

const DEFAULT_HABITS = [
  { slug: 'wake',    name: 'Acordar às 6:30',   period: 'MANHÃ',      mode: 'binary',  target: 1,  unit: '',       color: '#FACC48', icon: 'sunrise', days: [1,2,3,4,5,6,0], order: 0 },
  { slug: 'med',     name: 'Meditar',           period: 'MANHÃ',      mode: 'timer',   target: 10, unit: 'min',    color: '#B197FC', icon: 'lotus',   days: [1,2,3,4,5,6,0], order: 1 },
  { slug: 'move',    name: 'Mexer-se 30 min',   period: 'DIA',        mode: 'timer',   target: 30, unit: 'min',    color: '#FF7A45', icon: 'pulse',   days: [1,2,3,4,5,6,0], order: 2 },
  { slug: 'spanish', name: 'Aula de Espanhol',  period: 'DIA',        mode: 'binary',  target: 1,  unit: '',       color: '#FF6B9D', icon: 'lang',    days: [1,2,3,4,5,6,0], order: 3 },
  { slug: 'read',    name: 'Ler 20 páginas',    period: 'NOITE',      mode: 'binary',  target: 1,  unit: '',       color: '#A3E635', icon: 'book',    days: [1,2,3,4,5,6,0], order: 4 },
  { slug: 'journal', name: 'Diário',            period: 'NOITE',      mode: 'binary',  target: 1,  unit: '',       color: '#34D399', icon: 'pen',     days: [1,2,3,4,5,6,0], order: 5 },
  { slug: 'water',   name: 'Beber água',        period: 'TODO O DIA', mode: 'counter', target: 8,  unit: 'copos',  color: '#38BDF8', icon: 'drop',    days: [1,2,3,4,5,6,0], order: 6 }
];

const MONTHS_PT = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const MONTHS_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const WEEKDAYS_LONG = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const WEEKDAYS_SHORT = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const WEEKDAYS_MON_FIRST = [
  { dow: 1, short: 'Seg', letter: 'S' },
  { dow: 2, short: 'Ter', letter: 'T' },
  { dow: 3, short: 'Qua', letter: 'Q' },
  { dow: 4, short: 'Qui', letter: 'Q' },
  { dow: 5, short: 'Sex', letter: 'S' },
  { dow: 6, short: 'Sáb', letter: 'S' },
  { dow: 0, short: 'Dom', letter: 'D' }
];

// =========================================================================
// DATE & HABIT ENGINE
// =========================================================================
function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, delta) {
  const dt = parseDate(dateStr);
  dt.setDate(dt.getDate() + delta);
  return formatDateStr(dt);
}

function getWeekNumber(dateStr) {
  const d = parseDate(dateStr);
  const start = new Date(d.getFullYear(), 0, 1);
  const diff = Math.floor((d - start) / 86400000);
  return Math.floor((diff + start.getDay()) / 7) + 1;
}

function getAllYearDays(year) {
  const days = [];
  const d = new Date(year, 0, 1);
  while (d.getFullYear() === year) {
    days.push(formatDateStr(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}

const YEAR_DAYS = getAllYearDays(YEAR);
const DAYS_UNTIL_TODAY = YEAR_DAYS.filter((d) => d <= TODAY_STR);

function keyOf(id, day) {
  return `${id}|${day}`;
}

function checkinDocId(uid, habitId, day) {
  return `${uid}_${habitId}_${day}`;
}

function got(log, h, day) {
  return log[keyOf(h.id, day)] || 0;
}

function isDue(h, day) {
  const dow = parseDate(day).getDay();
  return Array.isArray(h.days) && h.days.includes(dow);
}

function isDone(log, h, day) {
  return got(log, h, day) >= h.target;
}

function dayStat(habits, log, day) {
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

function scheduleLabel(days) {
  if (days.length === 7) return 'DIÁRIO';
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'SEG–SEX';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return 'FIM DE SEMANA';
  return `${days.length}× SEMANA`;
}

function habitStreak(log, h, upToDay) {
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

function perfectDayStats(habits, log, upToDay) {
  let activeStreak = 0;
  let cur = upToDay;
  const todaySt = dayStat(habits, log, cur);
  if (!todaySt.perfect) {
    cur = addDays(cur, -1);
  }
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
    if (xpRem >= need) {
      xpRem -= need;
      level++;
    } else {
      return {
        activeStreak,
        bestStreak,
        perfectDays,
        partialDays,
        activeDays: perfectDays + partialDays,
        totalCheckins,
        totalXP,
        level,
        xpInLevel: xpRem,
        xpForNext: need
      };
    }
  }
}

// Deterministic demo preview data (read-only showcase before sign-in)
function mulberry32(seed) {
  let a = seed;
  return function () {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildDemoPreview() {
  const habits = DEFAULT_HABITS.map((h) => ({ ...h, id: h.slug, days: [...h.days] }));
  const rng = mulberry32(20261221);
  const log = {};
  const baseRate = { wake: 0.87, med: 0.93, move: 0.84, spanish: 0.88, read: 0.94, journal: 0.86, water: 0.92 };

  for (const day of DAYS_UNTIL_TODAY) {
    if (day === TODAY_STR) continue;
    const dt = parseDate(day);
    const dow = dt.getDay();
    const daysBefore = Math.round((parseDate(TODAY_STR) - dt) / 86400000);
    if (daysBefore >= 1 && daysBefore <= 8) {
      for (const h of habits) log[keyOf(h.id, day)] = h.target;
      continue;
    }
    const weekendPenalty = (dow === 0 || dow === 6) ? -0.06 : 0.03;
    const busyDay = rng() < 0.08;
    const strongDay = !busyDay && rng() < 0.60;
    for (const h of habits) {
      if (strongDay || rng() < Math.min(0.97, Math.max(0.25, (baseRate[h.id] || 0.85) + weekendPenalty - (busyDay ? 0.35 : 0)))) {
        log[keyOf(h.id, day)] = h.target;
      } else if (h.mode === 'counter' && rng() < 0.6) {
        log[keyOf(h.id, day)] = Math.max(1, Math.floor(rng() * (h.target - 1)) + 1);
      }
    }
  }
  log[keyOf('wake', TODAY_STR)] = 1;
  log[keyOf('med', TODAY_STR)] = 10;
  log[keyOf('move', TODAY_STR)] = 30;
  log[keyOf('spanish', TODAY_STR)] = 1;
  log[keyOf('water', TODAY_STR)] = 6;
  return { habits, log };
}

const DEMO = buildDemoPreview();

// =========================================================================
// RUNTIME STATE (Synced with Firebase Auth + Firestore)
// =========================================================================
const state = {
  user: null,
  authReady: false,
  cloudLoaded: false,
  theme: 'dark',
  tab: 'today',
  selectedDay: TODAY_STR,
  habits: DEMO.habits,
  log: DEMO.log,
  checkinDocIds: new Map(), // keyOf(habitId, day) -> docId
  yearFilter: 'all',
  insightsFilter: 'all',
  insightsRange: '12w',
  editingHabitId: null,
  showPopupFallback: window.self !== window.top,
  popupFallbackMsg: ''
};

let unsubHabits = null;
let unsubCheckins = null;
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById('btn-pwa-install');
  if (btn) btn.classList.remove('hidden');
});

// =========================================================================
// FIRESTORE REAL-TIME LISTENERS (Gated strictly inside onAuthStateChanged)
// =========================================================================
function detachListeners() {
  if (unsubHabits) { unsubHabits(); unsubHabits = null; }
  if (unsubCheckins) { unsubCheckins(); unsubCheckins = null; }
}

onAuthStateChanged(auth, (user) => {
  detachListeners();
  state.user = user;
  state.authReady = true;

  if (!user) {
    state.cloudLoaded = false;
    state.habits = DEMO.habits;
    state.log = DEMO.log;
    state.checkinDocIds = new Map();
    renderAll();
    return;
  }

  state.showPopupFallback = false;
  state.popupFallbackMsg = '';
  state.habits = [];
  state.log = {};
  state.checkinDocIds = new Map();

  let habitsReady = false;
  let checkinsReady = false;

  const habitsQ = query(collection(db, 'habits'), where('ownerId', '==', user.uid));
  unsubHabits = onSnapshot(
    habitsQ,
    (snap) => {
      const list = [];
      snap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      state.habits = list;
      habitsReady = true;
      state.cloudLoaded = habitsReady && checkinsReady;
      renderAll();
    },
    (err) => {
      showToast('Erro de permissão ao carregar hábitos', '#FB7185');
      handleFirestoreError(err, OperationType.LIST, 'habits');
    }
  );

  const checkinsQ = query(collection(db, 'checkins'), where('ownerId', '==', user.uid));
  unsubCheckins = onSnapshot(
    checkinsQ,
    (snap) => {
      const nextLog = {};
      const nextIds = new Map();
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d && d.habitId && d.day && typeof d.value === 'number' && d.value > 0) {
          const k = keyOf(d.habitId, d.day);
          nextLog[k] = d.value;
          nextIds.set(k, docSnap.id);
        }
      });
      state.log = nextLog;
      state.checkinDocIds = nextIds;
      checkinsReady = true;
      state.cloudLoaded = habitsReady && checkinsReady;
      renderAll();
    },
    (err) => {
      showToast('Erro de permissão ao carregar check-ins', '#FB7185');
      handleFirestoreError(err, OperationType.LIST, 'checkins');
    }
  );
});

// =========================================================================
// AUTH & CLOUD WRITE HELPERS (Deferred Sign-In on Save — No localStorage)
// =========================================================================
async function ensureSignedIn() {
  if (auth.currentUser) return auth.currentUser;
  try {
    const user = await signInWithGoogle();
    return user;
  } catch (err) {
    if (isPopupFallbackError(err)) {
      state.showPopupFallback = true;
      state.popupFallbackMsg = 'O login em janela pop-up foi bloqueado ou fechado. Abra o Ritma diretamente no navegador para entrar com Google.';
      renderAuthBanner();
      showToast('Abra no navegador para concluir o login', '#FACC48');
    } else {
      showToast('Não foi possível entrar agora. Tente novamente.', '#FB7185');
    }
    return null;
  }
}

async function seedDefaultHabitsForUser(user) {
  const existingIds = new Set(state.habits.map((x) => x.id));
  const batch = writeBatch(db);
  const created = [];
  for (const h of DEFAULT_HABITS) {
    const id = `${user.uid}_${h.slug}`;
    if (existingIds.has(id)) continue;
    const ref = doc(db, 'habits', id);
    const payload = {
      ownerId: user.uid,
      name: h.name,
      period: h.period,
      mode: h.mode,
      target: h.target,
      unit: h.unit,
      color: h.color,
      icon: h.icon,
      days: [...h.days],
      order: h.order,
      createdAt: serverTimestamp()
    };
    batch.set(ref, payload);
    created.push({ id, ...payload });
  }
  if (created.length === 0) return [];
  try {
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'habits');
  }
}

async function saveHabitToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;

  const id = existingId || `${user.uid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'habits', id);
  const existing = existingId ? state.habits.find((x) => x.id === existingId) : null;

  const docData = {
    ownerId: user.uid,
    name: payload.name.slice(0, 60),
    period: payload.period,
    mode: payload.mode,
    target: Math.max(1, Math.min(1000, Number(payload.target) || 1)),
    unit: (payload.unit || '').slice(0, 24),
    color: payload.color,
    icon: payload.icon,
    days: payload.days,
    order: existing ? (existing.order ?? 0) : state.habits.length,
    createdAt: existing?.createdAt || serverTimestamp()
  };

  try {
    await setDoc(ref, docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `habits/${id}`);
  }
}

async function deleteHabitFromCloud(habitId) {
  const user = await ensureSignedIn();
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'habits', habitId));
    // Also clean up associated checkins in a batch
    const batch = writeBatch(db);
    let count = 0;
    for (const [k, docId] of state.checkinDocIds.entries()) {
      if (k.startsWith(`${habitId}|`)) {
        batch.delete(doc(db, 'checkins', docId));
        count++;
        if (count >= 450) break;
      }
    }
    if (count > 0) await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `habits/${habitId}`);
  }
}

async function mutateHabitValue(habitId, day, newVal, clickEvent = null) {
  const wasSignedOut = !auth.currentUser;
  const user = await ensureSignedIn();
  if (!user) return;

  let targetHabitId = habitId;
  let h = state.habits.find((x) => x.id === habitId);

  // If user just signed in from the demo showcase and has no habits yet, seed the 7 starter habits seamlessly
  if (wasSignedOut && !h) {
    const demoHabit = DEMO.habits.find((x) => x.id === habitId);
    if (demoHabit) {
      const seeded = await seedDefaultHabitsForUser(user);
      const match = seeded.find((x) => x.id === `${user.uid}_${demoHabit.slug}`);
      if (match) {
        h = match;
        targetHabitId = match.id;
      }
      showToast('Sua conta Ritma foi criada com os 7 hábitos iniciais!', '#A3E635');
    }
  }

  if (!h) return;

  const wasDone = isDone(state.log, h, day);
  const wasDayPerfect = dayStat(state.habits, state.log, day).perfect;
  const clamped = Math.max(0, Math.min(10000, Number(newVal) || 0));
  const docId = checkinDocId(user.uid, targetHabitId, day);
  if (clamped === 0 && !state.checkinDocIds.has(keyOf(targetHabitId, day))) return;
  const ref = doc(db, 'checkins', docId);

  try {
    if (clamped === 0) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        habitId: targetHabitId,
        day,
        value: clamped,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, clamped === 0 ? OperationType.DELETE : OperationType.WRITE, `checkins/${docId}`);
  }

  const nextLog = { ...state.log };
  if (clamped === 0) delete nextLog[keyOf(targetHabitId, day)];
  else nextLog[keyOf(targetHabitId, day)] = clamped;

  const nowDone = clamped >= h.target;
  const nowDayPerfect = dayStat(state.habits.length ? state.habits : [h], nextLog, day).perfect;

  const cx = clickEvent ? clickEvent.clientX : window.innerWidth / 2;
  const cy = clickEvent ? clickEvent.clientY : window.innerHeight / 2;

  if (!wasDayPerfect && nowDayPerfect) {
    launchConfetti(window.innerWidth / 2, window.innerHeight * 0.35, true);
    showToast(`Dia perfeito! +${XP.perfect} XP bônus`, '#A3E635');
  } else if (!wasDone && nowDone) {
    launchConfetti(cx, cy, false, h.color);
    showToast(`${h.name} concluído · +${XP.habit} XP`, h.color);
  }
}

async function toggleHabit(habitId, day, clickEvent = null) {
  const h = state.habits.find((x) => x.id === habitId);
  if (!h) return;
  const done = isDone(state.log, h, day);
  await mutateHabitValue(habitId, day, done ? 0 : h.target, clickEvent);
}

// =========================================================================
// SVG & UI HELPERS
// =========================================================================
function iconSvg(name, cls = 'w-4 h-4') {
  return `<svg class="${cls} la-icon la-${name || 'sparkle'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.sparkle}</svg>`;
}

function flameSvg(cls = 'w-3.5 h-3.5') {
  return `<svg class="${cls} la-flame" viewBox="0 0 24 24" fill="currentColor"><path d="M12.7 2.2c.2 2.4-.9 4.2-2.4 5.8C8.9 9.5 7.5 11 7.5 13.5a4.5 4.5 0 0 0 9 0c0-1.9-.9-3.4-1.8-4.6-.3 1.2-1 2.1-2 2.5.4-1.8.8-4.7 0-9.2zM12 22a6.5 6.5 0 0 1-6.5-6.5c0-3.3 2-5.4 3.7-7.2 1.2-1.3 2.2-2.5 2.1-4.6 0-.5.6-.8 1-.5 2.4 1.7 3.8 4.4 3.4 7 .8-.5 1.3-1.2 1.5-2 .1-.5.8-.6 1.1-.2 1.3 1.7 2.2 3.8 2.2 6.5A6.5 6.5 0 0 1 12 22z"/></svg>`;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatLongDatePt(dayStr) {
  const dt = parseDate(dayStr);
  return `${WEEKDAYS_LONG[dt.getDay()]}, ${dt.getDate()} de ${MONTHS_PT[dt.getMonth()]}`;
}

function formatShortDatePt(dayStr) {
  const dt = parseDate(dayStr);
  return `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

function formatNumberPt(n) {
  return n.toLocaleString('pt-BR');
}

// =========================================================================
// TOAST & CONFETTI CELEBRATIONS
// =========================================================================
let toastTimer = null;
function showToast(text, accent = '#A3E635') {
  const container = document.getElementById('toast-container');
  clearTimeout(toastTimer);
  container.innerHTML = `
    <div class="toast-in pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full shadow-2xl border text-xs sm:text-sm font-semibold whitespace-nowrap"
         style="background: #14171d; color: #f5f7fa; border-color: ${hexToRgba(accent, 0.5)}; box-shadow: 0 14px 36px rgba(0,0,0,0.45);">
      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background: ${accent}; box-shadow: 0 0 10px ${accent};"></span>
      <span>${escapeHtml(text)}</span>
    </div>
  `;
  toastTimer = setTimeout(() => { container.innerHTML = ''; }, 3200);
}

const confettiCanvas = document.getElementById('confetti-canvas');
const confettiCtx = confettiCanvas.getContext('2d');
let confettiParticles = [];
let confettiAnimId = null;

function resizeConfetti() {
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeConfetti);
resizeConfetti();

function launchConfetti(originX, originY, big = false, accentColor = null) {
  const colors = accentColor
    ? [accentColor, '#FFFFFF', '#FACC48', '#A3E635']
    : ['#FACC48', '#B197FC', '#FF7A45', '#FF6B9D', '#A3E635', '#34D399', '#38BDF8'];
  const count = big ? 110 : 28;
  for (let i = 0; i < count; i++) {
    const angle = big ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    const speed = big ? 4 + Math.random() * 10 : 2.5 + Math.random() * 5.5;
    confettiParticles.push({
      x: originX, y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (big ? 3.5 : 2),
      size: big ? 5 + Math.random() * 6 : 4 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      life: 1,
      decay: big ? 0.011 + Math.random() * 0.008 : 0.025 + Math.random() * 0.015,
      shape: Math.random() > 0.4 ? 'rect' : 'circle'
    });
  }
  if (!confettiAnimId) animateConfetti();
}

function animateConfetti() {
  confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  confettiParticles = confettiParticles.filter((p) => p.life > 0);
  for (const p of confettiParticles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.22;
    p.vx *= 0.985;
    p.rot += p.vrot;
    p.life -= p.decay;
    confettiCtx.save();
    confettiCtx.globalAlpha = Math.max(0, p.life);
    confettiCtx.translate(p.x, p.y);
    confettiCtx.rotate(p.rot);
    confettiCtx.fillStyle = p.color;
    if (p.shape === 'rect') confettiCtx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
    else { confettiCtx.beginPath(); confettiCtx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2); confettiCtx.fill(); }
    confettiCtx.restore();
  }
  if (confettiParticles.length > 0) confettiAnimId = requestAnimationFrame(animateConfetti);
  else confettiAnimId = null;
}

// =========================================================================
// TOP BAR & AUTH BANNER RENDER
// =========================================================================
const DARK_MUTED_MAP = {
  '#FACC48': '#E0BE63',
  '#B197FC': '#A895DE',
  '#FF7A45': '#D98152',
  '#FF6B9D': '#DA7E9D',
  '#A3E635': '#9BCB5A',
  '#34D399': '#56BE98',
  '#38BDF8': '#63B0D9',
  '#FB923C': '#D98A54',
  '#2DD4BF': '#53B9AE',
  '#FB7185': '#D97E8D'
};

function toneColor(hex) {
  if (!hex || state.theme === 'light') return hex;
  return DARK_MUTED_MAP[hex.toUpperCase()] || hex;
}

function applyTheme() {
  const isLight = state.theme === 'light';
  document.body.classList.toggle('hl-light', isLight);
  const appEl = document.getElementById('app');
  appEl.classList.toggle('hl-light', isLight);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isLight ? '#F6F4F0' : '#17171B');
  const btn = document.getElementById('topbar-theme-btn');
  if (btn) {
    btn.innerHTML = !isLight
      ? '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  }
  const darkBtn = document.getElementById('btn-theme-dark');
  const lightBtn = document.getElementById('btn-theme-light');
  if (darkBtn && lightBtn) {
    darkBtn.style.backgroundColor = !isLight ? 'var(--hl-pill-active-bg)' : 'transparent';
    darkBtn.style.color = !isLight ? 'var(--hl-pill-active-text)' : 'var(--hl-text-muted)';
    lightBtn.style.backgroundColor = isLight ? 'var(--hl-pill-active-bg)' : 'transparent';
    lightBtn.style.color = isLight ? 'var(--hl-pill-active-text)' : 'var(--hl-text-muted)';
  }
}

function renderAuthBanner() {
  const banner = document.getElementById('auth-banner');
  if (!state.user && (state.showPopupFallback || state.popupFallbackMsg)) {
    const standaloneUrl = window.location.href;
    banner.classList.remove('hidden');
    banner.innerHTML = `
      <div class="hl-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm" style="border-color: rgba(250,204,72,0.35);">
        <span style="color: var(--hl-text);">${escapeHtml(state.popupFallbackMsg || 'Para entrar com sua conta Google e salvar seu progresso, abra o Ritma em uma aba do navegador.')}</span>
        <a href="${escapeHtml(standaloneUrl)}" target="_blank" rel="noopener noreferrer"
           class="px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0" style="background: #FACC48; color: #0f1115;">
          Abrir no navegador para entrar
        </a>
      </div>
    `;
  } else {
    banner.classList.add('hidden');
    banner.innerHTML = '';
  }
}

let dockMounted = false;

function updateDockPill(animate = true) {
  const nav = document.getElementById('main-tabs');
  const pill = document.getElementById('liquid-dock-pill');
  if (!nav || !pill) return;
  const activeBtn = nav.querySelector(`button[data-tab="${state.tab}"]`);
  if (!activeBtn) return;

  if (!animate) {
    pill.classList.remove('is-ready');
  }
  pill.style.width = `${activeBtn.offsetWidth}px`;
  pill.style.height = `${activeBtn.offsetHeight}px`;
  pill.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;

  if (!animate) {
    pill.style.opacity = '1';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        pill.classList.add('is-ready');
      });
    });
  } else {
    pill.classList.add('is-ready');
  }
}

window.addEventListener('resize', () => updateDockPill(false));

function renderTopBar() {
  const tabs = [
    { id: 'today', label: 'Hoje', icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path class="la-cal-check" d="M9 16l2 2 4-4"/>' },
    { id: 'habits', label: 'Hábitos', icon: '<path class="la-list-line" d="M10 6h11"/><path class="la-list-line" d="M10 12h11"/><path class="la-list-line" d="M10 18h11"/><path d="M3 6l1.5 1.5L7 5"/><path d="M3 12l1.5 1.5L7 11"/><path d="M3 18l1.5 1.5L7 17"/>' },
    { id: 'year', label: 'Ano', icon: '<rect class="la-grid-cell" x="3" y="3" width="7" height="7" rx="1.2"/><rect class="la-grid-cell" x="14" y="3" width="7" height="7" rx="1.2"/><rect class="la-grid-cell" x="14" y="14" width="7" height="7" rx="1.2"/><rect class="la-grid-cell" x="3" y="14" width="7" height="7" rx="1.2"/>' },
    { id: 'insights', label: 'Insights', icon: '<line class="la-chart-bar" x1="6" y1="20" x2="6" y2="14"/><line class="la-chart-bar" x1="12" y1="20" x2="12" y2="4"/><line class="la-chart-bar" x1="18" y1="20" x2="18" y2="10"/>' }
  ];

  const nav = document.getElementById('main-tabs');
  if (!dockMounted) {
    const renderTabBtn = (t) => `
      <button data-tab="${t.id}" class="liquid-tab" aria-current="false">
        <svg class="w-4 h-4 shrink-0 la-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>
        <span>${t.label}</span>
      </button>
    `;

    const centerAddBtn = `
      <button id="dock-new-btn" class="liquid-dock-add" title="Nova meta (N)" aria-label="Nova meta">
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
    `;

    nav.innerHTML =
      `<span id="liquid-dock-pill" class="liquid-dock-pill" aria-hidden="true"></span>` +
      [renderTabBtn(tabs[0]), renderTabBtn(tabs[1]), centerAddBtn, renderTabBtn(tabs[2]), renderTabBtn(tabs[3])].join('');

    nav.querySelectorAll('button[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.tab === btn.dataset.tab) return;
        stopYearReplay();
        state.tab = btn.dataset.tab;
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    nav.querySelector('#dock-new-btn').addEventListener('click', () => openHabitModal(null));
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

  const st = dayStat(state.habits, state.log, TODAY_STR);
  const pct = st.due > 0 ? st.done / st.due : 0;
  const r = 7;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);

  document.getElementById('topbar-progress').innerHTML = `
    <svg class="w-4 h-4 -rotate-90" viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="${r}" fill="none" stroke="rgba(139,147,162,0.25)" stroke-width="2.6"></circle>
      <circle cx="10" cy="10" r="${r}" fill="none" stroke="${st.perfect ? '#A3E635' : '#FACC48'}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
    </svg>
    <span><strong>${st.done}/${st.due}</strong> <span style="color:var(--hl-text-muted)">hoje</span></span>
  `;

  const pStats = perfectDayStats(state.habits, state.log, TODAY_STR);
  document.getElementById('topbar-streak').innerHTML = `
    <span class="text-orange-400">${flameSvg('w-3.5 h-3.5')}</span>
    <span>${pStats.activeStreak} <span class="font-normal" style="color:var(--hl-text-muted)">dias perfeitos</span></span>
  `;

  // Auth slot
  const authSlot = document.getElementById('topbar-auth');
  if (state.user) {
    const initial = (state.user.displayName || state.user.email || 'U')[0].toUpperCase();
    authSlot.innerHTML = state.user.photoURL
      ? `<button id="avatar-btn" class="w-8 h-8 rounded-full overflow-hidden border shrink-0" style="border-color: var(--hl-border-strong);" title="${escapeHtml(state.user.email || '')}">
           <img src="${escapeHtml(state.user.photoURL)}" alt="Conta" class="w-full h-full object-cover" referrerpolicy="no-referrer" />
         </button>`
      : `<button id="avatar-btn" class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0" style="background: #A3E635; color: #0f1115;" title="${escapeHtml(state.user.email || '')}">${escapeHtml(initial)}</button>`;
    authSlot.querySelector('#avatar-btn').addEventListener('click', openSettingsModal);
  } else {
    authSlot.innerHTML = `
      <button id="topbar-signin-btn" class="px-3 py-1.5 rounded-full text-xs font-bold transition-all hover:opacity-90 active:scale-95 whitespace-nowrap"
        style="background: rgba(163, 230, 53, 0.16); color: #A3E635; border: 1px solid rgba(163, 230, 53, 0.35);">
        Entrar
      </button>
    `;
    authSlot.querySelector('#topbar-signin-btn').addEventListener('click', () => ensureSignedIn());
  }

  // Footer & settings status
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
    note.textContent = 'Modo demonstração · Entre com Google para salvar e sincronizar no celular';
    acctLabel.textContent = 'Entre com Google para sincronizar seus hábitos entre dispositivos.';
    signOutBtn.classList.add('hidden');
  }

  renderAuthBanner();
}

// =========================================================================
// VIEW 1: HOJE
// =========================================================================
function renderTodayView(container) {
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
    ? `Prévia interativa · <strong>Toque em qualquer hábito para entrar com Google e salvar seu progresso.</strong>`
    : (state.habits.length === 0
      ? 'Sua rotina está vazia. Crie seu primeiro hábito ou carregue os 7 hábitos recomendados.'
      : (remaining.length === 0 && st.due > 0
        ? `<span class="text-lime-400 font-semibold">Dia perfeito!</span> Todos os ${st.due} hábitos concluídos.`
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
        <button data-pick-day="${d}" class="flex flex-col items-center justify-between w-11 py-2 px-1 rounded-2xl transition-all shadow-md shrink-0"
          style="background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);">
          <span class="text-[10px] font-bold uppercase tracking-wide opacity-75">${WEEKDAYS_SHORT[dt.getDay()]}</span>
          <span class="text-sm font-extrabold tnum my-0.5">${dt.getDate()}</span>
          <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${dSt.perfect ? '#65a30d' : 'currentColor'}; opacity: ${dSt.perfect ? '1' : '0.45'};"></span>
        </button>
      `;
    }

    const ringColor = dSt.perfect ? '#34D399' : (ratio > 0 ? '#FACC48' : 'rgba(139,147,162,0.22)');
    const r = 13;
    const circ = 2 * Math.PI * r;
    const off = circ * (1 - ratio);

    return `
      <button data-pick-day="${d}" class="flex flex-col items-center gap-1 w-10 py-1.5 rounded-2xl transition-colors hover:opacity-90 shrink-0" title="${formatLongDatePt(d)} (${dSt.done}/${dSt.due})">
        <span class="text-[10px] font-semibold uppercase" style="color: ${isToday ? 'var(--hl-text)' : 'var(--hl-text-muted)'};">${WEEKDAYS_SHORT[dt.getDay()]}</span>
        <div class="relative w-8 h-8 flex items-center justify-center">
          <svg class="w-8 h-8 -rotate-90" viewBox="0 0 32 32">
            <circle cx="16" cy="16" r="${r}" fill="none" stroke="rgba(139,147,162,0.18)" stroke-width="2.5"></circle>
            <circle cx="16" cy="16" r="${r}" fill="none" stroke="${ringColor}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"></circle>
          </svg>
          <span class="absolute text-xs font-bold tnum" style="color: var(--hl-text);">${dt.getDate()}</span>
        </div>
      </button>
    `;
  }).join('');

  // Empty state for newly signed-in users with 0 habits
  const emptyOnboardingHtml = state.user && state.cloudLoaded && state.habits.length === 0 ? `
    <div class="sm:col-span-2 md:col-span-3 lg:col-span-4 hl-card rounded-[1.25rem] p-6 sm:p-8 text-center">
      <div class="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center" style="background: linear-gradient(135deg, #facc48 0%, #ff7a45 55%, #a3e635 100%);">
        <svg class="w-6 h-6 text-[#0f1115]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round">
          <line x1="5" y1="15" x2="5" y2="19"></line><line x1="9.7" y1="10" x2="9.7" y2="19"></line>
          <line x1="14.3" y1="6" x2="14.3" y2="19"></line><line x1="19" y1="11" x2="19" y2="19"></line>
        </svg>
      </div>
      <h2 class="text-lg font-extrabold">Bem-vindo ao seu Ritma!</h2>
      <p class="text-xs sm:text-sm mt-1.5 max-w-md mx-auto" style="color: var(--hl-text-muted);">
        Comece com a rotina recomendada de 7 hábitos (acordar cedo, meditar, exercício, idiomas, leitura, diário e água) ou crie seus próprios hábitos do zero.
      </p>
      <div class="flex flex-wrap items-center justify-center gap-2.5 mt-5">
        <button id="empty-seed-btn" class="px-5 py-2.5 rounded-full text-xs sm:text-sm font-extrabold transition-transform active:scale-95" style="background: #A3E635; color: #0f1115;">
          Carregar 7 hábitos recomendados
        </button>
        <button id="empty-create-btn" class="px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold" style="background: var(--hl-surface-2); border: 1px solid var(--hl-border-strong); color: var(--hl-text);">
          + Criar primeiro hábito
        </button>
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

    const last7 = [];
    for (let i = 6; i >= 0; i--) last7.push(isDone(state.log, h, addDays(day, -i)));

    const miniBars = last7.map((hit) => {
      if (done) return `<span class="flex-1 h-1.5 rounded-full" style="background: ${hit ? 'rgba(23,23,27,0.72)' : 'rgba(23,23,27,0.18)'};"></span>`;
      if (isPartialLiquid) return `<span class="flex-1 h-1.5 rounded-full" style="background: ${hit ? 'rgba(23,23,27,0.62)' : 'rgba(23,23,27,0.18)'};"></span>`;
      return `<span class="flex-1 h-1.5 rounded-full" style="background: ${hit ? col : 'rgba(139,147,162,0.24)'};"></span>`;
    }).join('');

    const liquidHtml = isPartialLiquid ? `
      <div class="liquid-container" style="height: ${Math.max(22, pct)}%; background: ${col};">
        <svg class="liquid-wave-svg" viewBox="0 0 1200 40" preserveAspectRatio="none">
          <path d="M0,20 C150,38 300,2 450,20 C600,38 750,2 900,20 C1050,38 1125,10 1200,20 L1200,40 L0,40 Z" fill="${col}"></path>
        </svg>
      </div>
    ` : '';

    let bottomLeft = '';
    let bottomRight = '';

    if (!due) {
      bottomLeft = `<span class="text-xs font-medium opacity-60">Folga hoje</span>`;
    } else if (h.mode === 'binary') {
      bottomLeft = done
        ? `<span class="text-xs font-bold" style="color: var(--hl-ink-on-fill);">Concluído</span>`
        : `<span class="text-xs" style="color: var(--hl-text-muted);">Toque ao concluir</span>`;
      bottomRight = done
        ? `<span class="w-8 h-8 rounded-full flex items-center justify-center shadow-sm" style="background: #17171B; color: ${col};">
             <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
           </span>`
        : `<span class="w-8 h-8 rounded-full flex items-center justify-center border opacity-45" style="border-color: var(--hl-border-strong);">
             <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
           </span>`;
    } else if (h.mode === 'timer') {
      bottomLeft = `
        <div class="flex items-baseline gap-1 tnum" style="color: ${done ? 'var(--hl-ink-on-fill)' : 'var(--hl-text)'};">
          <span class="text-xl font-extrabold leading-none">${val}</span>
          <span class="text-xs font-medium opacity-75">/ ${h.target} ${escapeHtml(h.unit || 'min')}</span>
        </div>`;
      bottomRight = `
        <div class="flex items-center gap-1.5">
          <button data-open-timer="${h.id}" class="w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
            style="${done ? 'background: rgba(23,23,27,0.16); color: #17171B;' : 'background: var(--hl-surface-2); color: var(--hl-text); border: 1px solid var(--hl-border-strong);'}"
            title="Iniciar timer de foco">
            <svg class="w-3.5 h-3.5 ml-0.5" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
          </button>
          <span class="w-8 h-8 rounded-full flex items-center justify-center"
            style="${done ? `background: #17171B; color: ${col};` : 'border: 1px solid var(--hl-border-strong); color: var(--hl-text-muted);'}">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
        </div>`;
    } else {
      const inkOnCard = done || isPartialLiquid;
      bottomLeft = `
        <div class="flex items-baseline gap-1 tnum" style="color: ${inkOnCard ? '#17171B' : 'var(--hl-text)'};">
          <span class="text-xl font-extrabold leading-none">${val}</span>
          <span class="text-xs font-semibold opacity-75">/ ${h.target} ${escapeHtml(h.unit)}</span>
        </div>`;
      bottomRight = `
        <div class="flex items-center gap-1.5">
          <button data-step-habit="${h.id}" data-step="-1" class="w-8 h-8 rounded-full flex items-center justify-center font-bold text-base transition-transform hover:scale-105 active:scale-95"
            style="${inkOnCard ? 'background: rgba(246,244,240,0.9); color: #17171B;' : 'background: var(--hl-surface-2); color: var(--hl-text); border: 1px solid var(--hl-border-strong);'}"
            aria-label="Diminuir">−</button>
          <button data-step-habit="${h.id}" data-step="1" class="w-8 h-8 rounded-full flex items-center justify-center font-bold text-base transition-transform hover:scale-105 active:scale-95"
            style="${done ? `background: #17171B; color: ${col};` : (inkOnCard ? 'background: rgba(23,23,27,0.18); color: #17171B;' : `background: ${hexToRgba(col, 0.22)}; color: ${col};`)}"
            aria-label="Aumentar">+</button>
        </div>`;
    }

    const cardBgStyle = done
      ? `background-color: ${col}; color: var(--hl-ink-on-fill); --tile-glow: ${hexToRgba(col, 0.42)};`
      : `--tile-glow: ${hexToRgba(col, 0.22)};`;
    const textIsDarkOnLiquid = isPartialLiquid && pct >= 55;
    const mainTextStyle = done || textIsDarkOnLiquid ? 'color: #17171B;' : 'color: var(--hl-text);';
    const subTextStyle = done ? 'color: rgba(23,23,27,0.72);' : (textIsDarkOnLiquid ? 'color: rgba(23,23,27,0.72);' : 'color: var(--hl-text-muted);');

    return `
      <div data-habit-tile="${h.id}" class="habit-tile ${done ? 'is-done' : ''} ${!due ? 'opacity-50' : ''} p-4 flex flex-col justify-between min-h-[196px] sm:min-h-[212px]" style="${cardBgStyle}">
        ${!done && !isPartialLiquid ? `<div class="tile-glow-bottom" style="opacity: ${state.theme === 'dark' ? '0.14' : '0.20'}; background: radial-gradient(circle at 50% 115%, ${col}, transparent 72%);"></div>` : ''}
        ${liquidHtml}
        <div class="relative z-10 flex items-start justify-between gap-2">
          <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style="${done
              ? `background: rgba(23,23,27,0.88); color: ${col};`
              : `background: ${hexToRgba(col, 0.16)}; color: ${col}; border: 1px solid ${hexToRgba(col, 0.25)};`}">
            ${iconSvg(h.icon, 'w-4 h-4')}
          </span>
          <div class="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold tnum"
            style="${done ? 'background: rgba(23,23,27,0.14); color: #17171B;' : 'background: rgba(23,23,27,0.45); color: #F2EFEA;'}">
            <span style="color: ${done ? '#17171B' : 'var(--hl-accent)'};">${flameSvg('w-3 h-3')}</span>
            <span>${streak}</span>
          </div>
        </div>
        <div class="relative z-10 mt-5 mb-3.5">
          <div class="flex items-center gap-1 mb-3" title="Últimos 7 dias">${miniBars}</div>
          <div class="flex items-center justify-between gap-1 mb-1">
            <span class="text-[10px] font-bold uppercase tracking-wider" style="${subTextStyle}">
              ${escapeHtml(h.period)} · ${scheduleLabel(h.days)}
            </span>
            ${idx < 9 ? `<span class="text-[10px] font-mono opacity-45 hidden sm:inline" style="${subTextStyle}">#${idx + 1}</span>` : ''}
          </div>
          <h3 class="text-[15px] font-extrabold tracking-tight leading-snug" style="${mainTextStyle}">${escapeHtml(h.name)}</h3>
        </div>
        <div class="relative z-10 flex items-center justify-between gap-2 pt-1">
          ${bottomLeft}
          ${bottomRight}
        </div>
      </div>
    `;
  }).join('');

  const addTileHtml = state.habits.length > 0 ? `
    <button id="today-add-tile" class="rounded-[1.15rem] min-h-[196px] sm:min-h-[212px] p-4 flex flex-col items-center justify-center gap-2.5 border-2 border-dashed transition-all hover:scale-[1.01] group"
      style="border-color: var(--hl-border-strong); background-color: transparent; color: var(--hl-text-muted);">
      <span class="w-10 h-10 rounded-full flex items-center justify-center transition-transform group-hover:scale-110"
        style="background-color: var(--hl-surface); border: 1px solid var(--hl-border-strong); color: var(--hl-text);">
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </span>
      <span class="text-xs font-semibold">Novo hábito</span>
    </button>
  ` : '';

  const segCount = Math.max(1, dueHabits.length);
  const radius = 64, cx = 84, cy = 84, circ = 2 * Math.PI * radius;
  const gap = segCount > 1 ? 8 : 0;
  const segLen = Math.max(4, (circ - segCount * gap) / segCount);

  const donutSegments = dueHabits.map((h, i) => {
    const done = isDone(state.log, h, day);
    const partial = !done && got(state.log, h, day) > 0;
    const rot = -90 + (360 / segCount) * i + (gap / circ) * 180;
    const strokeCol = done ? h.color : (partial ? hexToRgba(h.color, 0.45) : 'rgba(139,147,162,0.18)');
    return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${strokeCol}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${segLen.toFixed(2)} ${(circ - segLen).toFixed(2)}" transform="rotate(${rot.toFixed(2)} ${cx} ${cy})" style="transition: stroke 0.35s ease;" />`;
  }).join('');

  const habitPillsHtml = dueHabits.map((h) => {
    const done = isDone(state.log, h, day);
    return `
      <button data-pill-toggle="${h.id}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all hover:opacity-90"
        style="${done ? `background-color: ${h.color}; color: #0f1115;` : `background-color: var(--hl-surface-2); color: var(--hl-text-muted); border: 1px solid var(--hl-border);`}">
        <span class="w-1.5 h-1.5 rounded-full" style="background: ${done ? '#0f1115' : h.color};"></span>
        <span class="truncate max-w-[120px]">${escapeHtml(h.name)}</span>
      </button>
    `;
  }).join('');

  const milestoneTargets = [10, 30, 50, 100, 200, 250, 365];
  const nextMilestone = milestoneTargets.find((m) => pStats.perfectDays < m) || 365;
  const milestonePct = Math.min(100, Math.round((pStats.perfectDays / nextMilestone) * 100));
  const xpPct = Math.min(100, Math.round((pStats.xpInLevel / pStats.xpForNext) * 100));

  container.innerHTML = `
    <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
      <div>
        <div class="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest mb-1.5" style="color: var(--hl-text-muted);">
          <span>SEMANA ${weekNum}</span>
          <span>·</span>
          <span>${day === TODAY_STR ? 'HOJE' : formatShortDatePt(day).toUpperCase()}</span>
          ${day !== TODAY_STR ? `<button id="jump-today-btn" class="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold" style="background: rgba(163,230,53,0.16); color: #a3e635;">Voltar para hoje</button>` : ''}
        </div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">${formatLongDatePt(day)}</h1>
        <p class="text-xs sm:text-sm mt-1.5" style="color: var(--hl-text-muted);">${subtitleHtml}</p>
      </div>
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 hl-scroll">
        <button id="prev-day-btn" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style="background: var(--hl-surface); border: 1px solid var(--hl-border); color: var(--hl-text-muted);" title="Dia anterior (←)">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div class="flex items-center gap-1.5">${stripHtml}</div>
        <button id="next-day-btn" class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${day >= TODAY_STR ? 'opacity-35 pointer-events-none' : ''}" style="background: var(--hl-surface); border: 1px solid var(--hl-border); color: var(--hl-text-muted);" title="Próximo dia (→)">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <section class="xl:col-span-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-3.5">
        ${emptyOnboardingHtml}
        ${tilesHtml}
        ${addTileHtml}
      </section>

      <aside class="xl:col-span-4 space-y-3.5">
        <div class="hl-card rounded-[1.25rem] p-5">
          <div class="flex flex-col items-center">
            <div class="relative w-[168px] h-[168px] flex items-center justify-center">
              <svg class="w-[168px] h-[168px]" viewBox="0 0 168 168">${donutSegments}</svg>
              <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
                <div class="text-3xl font-extrabold tracking-tight tnum">
                  <span>${st.done}</span><span class="text-lg font-semibold" style="color: var(--hl-text-muted);">/${st.due}</span>
                </div>
                <span class="text-[11px] font-medium mt-0.5" style="color: ${st.perfect ? '#A3E635' : 'var(--hl-text-muted)'};">
                  ${st.perfect ? 'Dia perfeito!' : 'feitos no dia'}
                </span>
              </div>
            </div>
            <div class="flex flex-wrap justify-center gap-1.5 mt-4">${habitPillsHtml}</div>
          </div>
        </div>

        <div class="hl-card rounded-[1.25rem] p-4 flex items-center gap-4">
          <div class="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0" style="background: rgba(251, 146, 60, 0.14); color: #fb923c; border: 1px solid rgba(251, 146, 60, 0.25);">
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
            <span>+${XP.habit} XP/hábito · +${XP.perfect} XP dia perfeito</span>
            <span>Faltam ${formatNumberPt(pStats.xpForNext - pStats.xpInLevel)} XP</span>
          </div>
        </div>

        <div class="hl-card rounded-[1.25rem] p-4">
          <div class="flex items-center justify-between gap-2 mb-2.5">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-xl flex items-center justify-center" style="background: rgba(163, 230, 53, 0.14); color: #A3E635;">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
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

  container.querySelectorAll('[data-pick-day]').forEach((btn) => {
    btn.addEventListener('click', () => { state.selectedDay = btn.dataset.pickDay; renderAll(); });
  });

  const jumpToday = container.querySelector('#jump-today-btn');
  if (jumpToday) jumpToday.addEventListener('click', () => { state.selectedDay = TODAY_STR; renderAll(); });

  container.querySelector('#prev-day-btn').addEventListener('click', () => {
    const prev = addDays(state.selectedDay, -1);
    if (prev >= `${YEAR}-01-01`) { state.selectedDay = prev; renderAll(); }
  });
  container.querySelector('#next-day-btn').addEventListener('click', () => {
    const next = addDays(state.selectedDay, 1);
    if (next <= TODAY_STR) { state.selectedDay = next; renderAll(); }
  });

  const emptySeedBtn = container.querySelector('#empty-seed-btn');
  if (emptySeedBtn) {
    emptySeedBtn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      await seedDefaultHabitsForUser(user);
      showToast('7 hábitos iniciais adicionados!', '#A3E635');
    });
  }
  const emptyCreateBtn = container.querySelector('#empty-create-btn');
  if (emptyCreateBtn) emptyCreateBtn.addEventListener('click', () => openHabitModal(null));

  container.querySelectorAll('[data-habit-tile]').forEach((tile) => {
    tile.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const hid = tile.dataset.habitTile;
      const h = state.habits.find((x) => x.id === hid);
      if (!h || !isDue(h, state.selectedDay)) return;
      if (h.mode === 'counter') {
        const cur = got(state.log, h, state.selectedDay);
        mutateHabitValue(hid, state.selectedDay, cur >= h.target ? 0 : cur + 1, e);
      } else {
        toggleHabit(hid, state.selectedDay, e);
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
      const cur = got(state.log, h, state.selectedDay);
      mutateHabitValue(hid, state.selectedDay, Math.min(h.target + 4, Math.max(0, cur + delta)), e);
    });
  });

  container.querySelectorAll('[data-open-timer]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); openTimerModal(btn.dataset.openTimer); });
  });

  container.querySelectorAll('[data-pill-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => toggleHabit(btn.dataset.pillToggle, state.selectedDay, e));
  });

  const addTile = container.querySelector('#today-add-tile');
  if (addTile) addTile.addEventListener('click', () => openHabitModal(null));
}

// =========================================================================
// HABIT FORM BUILDER
// =========================================================================
let formDraft = null;
function resetFormDraft(habit = null) {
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
      days: [...habit.days]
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
      days: [1, 2, 3, 4, 5, 6, 0]
    };
  }
}

function renderHabitFormInto(targetEl, isModal = false) {
  if (!formDraft) resetFormDraft(null);
  const d = formDraft;
  const previewName = d.name.trim() || 'Caminhada longa';
  const previewMeta = `${d.period} · ${scheduleLabel(d.days)}`;
  const previewBottom = d.mode === 'binary' ? 'Concluído' : `${d.target} / ${d.target} ${d.unit || (d.mode === 'timer' ? 'min' : 'unid.')}`;

  targetEl.innerHTML = `
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-base font-extrabold">${d.id ? 'Editar hábito' : 'Novo hábito'}</h2>
      ${isModal ? `
        <button data-close-habit-modal class="w-8 h-8 rounded-full flex items-center justify-center" style="background: var(--hl-surface-2); color: var(--hl-text-muted);">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      ` : (d.id ? `<button data-cancel-edit class="text-xs font-semibold px-2.5 py-1 rounded-full" style="background: var(--hl-surface-2); color: var(--hl-text-muted);">Cancelar edição</button>` : '')}
    </div>

    <div class="rounded-2xl p-4 mb-4 transition-colors duration-200 flex flex-col justify-between min-h-[126px]" style="background-color: ${d.color}; color: #0f1115;">
      <div class="flex items-center justify-between">
        <span class="w-8 h-8 rounded-xl flex items-center justify-center" style="background: rgba(15,17,21,0.88); color: ${d.color};">${iconSvg(d.icon, 'w-4 h-4')}</span>
        <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full" style="background: rgba(15,17,21,0.14);">PRÉVIA AO VIVO</span>
      </div>
      <div class="flex items-end justify-between gap-2 mt-4">
        <div>
          <div class="text-[10px] font-bold uppercase tracking-wider opacity-70">${escapeHtml(previewMeta)}</div>
          <div id="live-preview-name" class="text-base font-extrabold leading-tight">${escapeHtml(previewName)}</div>
          <div class="text-xs font-semibold opacity-75 mt-0.5">${escapeHtml(previewBottom)}</div>
        </div>
        <span class="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style="background: #0f1115; color: ${d.color};">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </span>
      </div>
    </div>

    ${!d.id ? `
      <div class="mb-4">
        <div class="text-[11px] font-semibold uppercase tracking-wider mb-2" style="color: var(--hl-text-muted);">Sugestões rápidas</div>
        <div class="flex flex-wrap gap-1.5">
          ${PRESETS.map((p, idx) => `
            <button type="button" data-preset="${idx}" class="px-2.5 py-1 rounded-full text-xs font-medium transition-colors hover:opacity-90"
              style="background-color: var(--hl-surface-2); border: 1px solid var(--hl-border); color: var(--hl-text);">
              ${escapeHtml(p.name)}
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="space-y-3.5">
      <div>
        <label class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Nome do hábito</label>
        <input id="hf-name" type="text" value="${escapeHtml(d.name)}" placeholder="Ex: Caminhada longa" maxlength="60"
          class="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
          style="background-color: var(--hl-surface-2); border: 1px solid var(--hl-border-strong); color: var(--hl-text);" />
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Período</label>
          <select id="hf-period" class="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
            style="background-color: var(--hl-surface-2); border: 1px solid var(--hl-border-strong); color: var(--hl-text);">
            ${['MANHÃ', 'DIA', 'NOITE', 'TODO O DIA'].map((p) => `<option value="${p}" ${d.period === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Tipo</label>
          <select id="hf-mode" class="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
            style="background-color: var(--hl-surface-2); border: 1px solid var(--hl-border-strong); color: var(--hl-text);">
            <option value="binary" ${d.mode === 'binary' ? 'selected' : ''}>Marcar (Sim/Não)</option>
            <option value="timer" ${d.mode === 'timer' ? 'selected' : ''}>Timer (minutos)</option>
            <option value="counter" ${d.mode === 'counter' ? 'selected' : ''}>Contador (meta)</option>
          </select>
        </div>
      </div>

      ${d.mode !== 'binary' ? `
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Meta diária</label>
            <input id="hf-target" type="number" min="1" max="1000" value="${d.target}"
              class="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none tnum"
              style="background-color: var(--hl-surface-2); border: 1px solid var(--hl-border-strong); color: var(--hl-text);" />
          </div>
          <div>
            <label class="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Unidade</label>
            <input id="hf-unit" type="text" value="${escapeHtml(d.unit)}" placeholder="${d.mode === 'timer' ? 'min' : 'copos'}" maxlength="24"
              class="w-full px-3 py-2 rounded-xl text-xs font-semibold outline-none"
              style="background-color: var(--hl-surface-2); border: 1px solid var(--hl-border-strong); color: var(--hl-text);" />
          </div>
        </div>
      ` : ''}

      <div>
        <div class="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--hl-text-muted);">Ícone</div>
        <div class="grid grid-cols-6 gap-1.5">
          ${Object.keys(ICONS).map((ik) => `
            <button type="button" data-pick-icon="${ik}" class="h-9 rounded-xl flex items-center justify-center transition-all"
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
            <button type="button" data-pick-color="${c.hex}" title="${c.name}" class="w-7 h-7 rounded-full transition-transform hover:scale-110 flex items-center justify-center"
              style="background-color: ${c.hex}; ${d.color === c.hex ? 'box-shadow: 0 0 0 2px var(--hl-surface), 0 0 0 4px ' + c.hex + ';' : ''}">
              ${d.color === c.hex ? '<svg class="w-3.5 h-3.5 text-[#0f1115]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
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
              <button type="button" data-toggle-dow="${wd.dow}" class="py-2 rounded-xl text-xs font-bold transition-all"
                style="${on ? 'background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);' : 'background-color: var(--hl-surface-2); color: var(--hl-text-muted); border: 1px solid var(--hl-border);'}">
                ${wd.short}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <button type="button" id="hf-submit" class="w-full py-3 rounded-xl text-sm font-bold transition-all hover:opacity-90 active:scale-[0.99] mt-2"
        style="background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);">
        ${d.id ? 'Salvar alterações' : (state.user ? 'Adicionar hábito' : 'Entrar com Google e salvar hábito')}
      </button>
    </div>
  `;

  const rerenderForm = () => renderHabitFormInto(targetEl, isModal);
  const closeBtn = targetEl.querySelector('[data-close-habit-modal]');
  if (closeBtn) closeBtn.addEventListener('click', closeHabitModal);
  const cancelEdit = targetEl.querySelector('[data-cancel-edit]');
  if (cancelEdit) cancelEdit.addEventListener('click', () => { state.editingHabitId = null; resetFormDraft(null); rerenderForm(); });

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
    if (!cleanName) { nameInput.focus(); showToast('Digite um nome para o hábito', '#FF7A45'); return; }
    const payload = {
      name: cleanName,
      period: formDraft.period,
      mode: formDraft.mode,
      target: formDraft.mode === 'binary' ? 1 : Math.max(1, Number(formDraft.target) || 1),
      unit: formDraft.mode === 'binary' ? '' : (formDraft.unit.trim() || (formDraft.mode === 'timer' ? 'min' : 'x')),
      color: formDraft.color,
      icon: formDraft.icon,
      days: [...formDraft.days]
    };

    const editingRealId = state.user && formDraft.id ? formDraft.id : null;
    const ok = await saveHabitToCloud(payload, editingRealId);
    if (!ok) return;

    showToast(editingRealId ? `"${payload.name}" atualizado` : `"${payload.name}" adicionado aos seus hábitos`, payload.color);
    state.editingHabitId = null;
    resetFormDraft(null);
    if (isModal) closeHabitModal();
    else rerenderForm();
  });
}

function openHabitModal(habit = null) {
  resetFormDraft(habit);
  const modal = document.getElementById('habit-modal');
  renderHabitFormInto(document.getElementById('habit-modal-body'), true);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeHabitModal() {
  const modal = document.getElementById('habit-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

// =========================================================================
// VIEW 2: HÁBITOS
// =========================================================================
function renderHabitsView(container) {
  const last7Days = [];
  for (let i = 6; i >= 0; i--) last7Days.push(addDays(TODAY_STR, -i));
  const barcodeWidth = 156;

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
      for (const d of slice) {
        if (!isDue(h, d)) continue;
        sDue++;
        if (isDone(state.log, h, d)) sDone++;
      }
      const ratio = sDue > 0 ? sDone / sDue : 0;
      const opacity = ratio === 0 ? 0.16 : (0.35 + ratio * 0.65);
      barsSvg += `<rect x="${b * 3}" y="2" width="2" height="14" rx="1" fill="${ratio > 0 ? col : '#85858E'}" fill-opacity="${opacity.toFixed(2)}"></rect>`;
    }

    return `
      <div class="p-3.5 sm:px-5 sm:py-4 border-t first:border-t-0 transition-colors" style="border-color: var(--hl-border);">
        <div class="flex items-center justify-between gap-2.5 min-w-0">
          <div class="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <span class="text-xs font-mono tnum w-4 text-right shrink-0" style="color: var(--hl-text-dim);">${i + 1}</span>
            <span class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0" style="background: ${hexToRgba(col, 0.16)}; color: ${col}; border: 1px solid ${hexToRgba(col, 0.28)};">${iconSvg(h.icon, 'w-4 h-4')}</span>
            <div class="min-w-0 flex-1">
              <div class="text-sm font-bold truncate">${escapeHtml(h.name)}</div>
              <div class="text-[10px] font-semibold uppercase tracking-wider truncate" style="color: var(--hl-text-muted);">
                ${escapeHtml(h.period)} · ${scheduleLabel(h.days)}${h.mode !== 'binary' ? ` · ${h.target} ${escapeHtml(h.unit)}` : ''}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            <span class="text-xs font-extrabold tnum">${yearPct}%</span>
            <span class="inline-flex items-center gap-1 text-xs font-bold tnum">
              <span style="color: var(--hl-accent);">${flameSvg('w-3.5 h-3.5')}</span>
              <span>${streak}</span>
            </span>
            <div class="inline-flex items-center gap-0.5">
              <button data-edit-habit="${h.id}" class="p-1.5 rounded-lg opacity-70 hover:opacity-100" style="color: var(--hl-text);" title="Editar">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button data-delete-habit="${h.id}" class="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-red-400" style="color: var(--hl-text);" title="Excluir">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </div>
        </div>

        <div class="mt-2.5 pl-6 sm:pl-7 flex items-center justify-between gap-3">
          <div class="flex items-center gap-1.5 shrink-0" title="Últimos 7 dias">
            <span class="text-[10px] font-semibold uppercase tracking-wider" style="color: var(--hl-text-dim);">7d</span>
            <div class="flex items-center gap-1">${dotsHtml}</div>
          </div>
          <div class="flex-1 min-w-0 max-w-[200px] sm:max-w-[240px]" title="Atividade no ano">
            <svg viewBox="0 0 ${barcodeWidth} 18" preserveAspectRatio="none" class="w-full h-4 block">${barsSvg}</svg>
          </div>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="flex items-end justify-between gap-4 mb-5">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Hábitos</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">${state.habits.length} hábitos ativos · Gerencie metas, cores e frequência</p>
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
      await deleteHabitFromCloud(h.id);
      if (state.yearFilter === h.id) state.yearFilter = 'all';
      if (state.insightsFilter === h.id) state.insightsFilter = 'all';
      showToast(`"${h.name}" removido`, '#FB7185');
    });
  });
}

// =========================================================================
// VIEW 3: ANO
// =========================================================================
let replayInterval = null;
function stopYearReplay() {
  if (replayInterval) { clearInterval(replayInterval); replayInterval = null; }
}

function shadeForRatio(ratio, baseHex) {
  if (ratio <= 0) return 'var(--hl-empty-cell)';
  if (ratio < 0.3) return hexToRgba(baseHex, 0.25);
  if (ratio < 0.6) return hexToRgba(baseHex, 0.50);
  if (ratio < 0.99) return hexToRgba(baseHex, 0.76);
  return baseHex;
}

function renderYearView(container) {
  const filterId = state.yearFilter;
  const filteredHabit = filterId === 'all' ? null : state.habits.find((h) => h.id === filterId);
  const accent = filteredHabit ? filteredHabit.color : '#A3E635';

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
      monthlyRates[m].due += st.due;
      monthlyRates[m].done += st.done;
      dayRatioMap[d] = st.due > 0 ? st.done / st.due : 0;
      if (st.perfect) { perfectCount++; run++; if (run > bestStreak) bestStreak = run; }
      else { if (st.done > 0 || st.part > 0) partialCount++; run = 0; }
    }
  }

  const activeStreak = filteredHabit
    ? habitStreak(state.log, filteredHabit, TODAY_STR)
    : perfectDayStats(state.habits, state.log, TODAY_STR).activeStreak;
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

  const filterPills = [
    `<button data-year-filter="all" class="px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap"
       style="${filterId === 'all' ? 'background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);' : 'background-color: var(--hl-surface); color: var(--hl-text-muted); border: 1px solid var(--hl-border);'}">Todos os hábitos</button>`,
    ...state.habits.map((h) => `
      <button data-year-filter="${h.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap"
        style="${filterId === h.id ? `background-color: ${h.color}; color: #0f1115;` : 'background-color: var(--hl-surface); color: var(--hl-text-muted); border: 1px solid var(--hl-border);'}">
        <span class="w-2 h-2 rounded-full" style="background: ${filterId === h.id ? '#0f1115' : h.color};"></span>
        <span>${escapeHtml(h.name)}</span>
      </button>
    `)
  ].join('');

  let weekColsHtml = '';
  for (let w = 0; w < totalWeeks; w++) {
    let colCells = '';
    for (let r = 0; r < 7; r++) {
      const d = paddedCells[w * 7 + r];
      if (!d) colCells += `<div class="w-[13px] h-[13px] rounded-[3.5px] opacity-0"></div>`;
      else {
        const future = d > TODAY_STR;
        const ratio = dayRatioMap[d] || 0;
        colCells += `<button data-wall-day="${d}" data-ratio="${ratio.toFixed(2)}" class="year-cell w-[13px] h-[13px] rounded-[3.5px] block ${future ? 'opacity-35 pointer-events-none' : ''}" style="background-color: ${future ? 'transparent' : shadeForRatio(ratio, accent)}; border: ${future ? '1px solid var(--hl-border)' : 'none'};"></button>`;
      }
    }
    weekColsHtml += `<div class="flex flex-col gap-[3.5px]">${colCells}</div>`;
  }

  let monthLabelsHtml = '';
  for (let w = 0; w < totalWeeks; w++) {
    const hit = monthCols.find((mc) => mc.col === w);
    monthLabelsHtml += `<div class="w-[13px] text-[10px] font-semibold overflow-visible whitespace-nowrap" style="color: var(--hl-text-muted);">${hit ? hit.label : ''}</div>`;
  }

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

  const allStats = perfectDayStats(state.habits, state.log, TODAY_STR);
  const achievements = [
    { title: 'Primeiro Dia', desc: '1 dia perfeito', cur: allStats.perfectDays, target: 1, color: '#FACC48' },
    { title: 'Semana Perfeita', desc: '7 dias seguidos', cur: allStats.bestStreak, target: 7, color: '#38BDF8' },
    { title: 'Mês de Ouro', desc: '30 dias seguidos', cur: allStats.bestStreak, target: 30, color: '#B197FC' },
    { title: 'Centenário', desc: '100 dias perfeitos', cur: allStats.perfectDays, target: 100, color: '#A3E635' },
    { title: 'Lenda Anual', desc: '250 dias perfeitos', cur: allStats.perfectDays, target: 250, color: '#FF7A45' },
    { title: 'Mil Check-ins', desc: '1.000 marcações', cur: allStats.totalCheckins, target: 1000, color: '#34D399' }
  ];

  const achievementsHtml = achievements.map((a) => {
    const pct = Math.min(100, Math.round((a.cur / a.target) * 100));
    const unlocked = a.cur >= a.target;
    return `
      <div class="hl-card rounded-2xl p-3.5 flex flex-col items-center text-center">
        <div class="w-11 h-11 rounded-full flex items-center justify-center mb-2 ${unlocked ? '' : 'opacity-45 grayscale'}"
          style="background: ${hexToRgba(a.color, 0.16)}; color: ${a.color}; border: 2px solid ${unlocked ? a.color : 'var(--hl-border)'};">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            ${unlocked ? '<polyline points="20 6 9 17 4 12"/>' : '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2 2"/>'}
          </svg>
        </div>
        <div class="text-xs font-bold leading-tight">${a.title}</div>
        <div class="text-[10px] mt-0.5 mb-2" style="color: var(--hl-text-muted);">${a.desc}</div>
        <div class="w-full h-1.5 rounded-full overflow-hidden" style="background: var(--hl-surface-2);">
          <div class="h-full rounded-full" style="width: ${pct}%; background: ${a.color};"></div>
        </div>
        <div class="text-[10px] font-bold tnum mt-1" style="color: ${unlocked ? a.color : 'var(--hl-text-dim)'};">
          ${unlocked ? 'Desbloqueado' : `${Math.min(a.cur, a.target)} / ${a.target}`}
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
      <div>
        <div class="flex items-center gap-3">
          <h1 class="text-3xl sm:text-4xl font-extrabold tracking-tight tnum">${YEAR}</h1>
          <span id="replay-date-badge" class="hidden px-2.5 py-1 rounded-full text-xs font-bold tnum" style="background: rgba(163,230,53,0.16); color: #A3E635;"></span>
        </div>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">
          ${perfectCount} ${filteredHabit ? 'dias concluídos' : 'dias perfeitos'} registrados · ${daysRemaining} dias restantes no ano
        </p>
      </div>
      <button id="replay-year-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs sm:text-sm font-extrabold transition-transform active:scale-95 self-start sm:self-auto shadow-lg"
        style="background-color: #A3E635; color: #0f1115; box-shadow: 0 10px 26px -8px rgba(163,230,53,0.5);">
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
        <span>Reproduzir ano</span>
      </button>
    </div>

    <div class="flex items-center gap-2 overflow-x-auto pb-2 mb-5 hl-scroll">${filterPills}</div>

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start mb-5">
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
          <div class="flex items-center justify-between text-xs"><span style="color: var(--hl-text-muted);">Sequência ativa</span><span class="font-extrabold text-sm tnum text-orange-400">${activeStreak} dias</span></div>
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
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">${achievementsHtml}</div>
    </div>
  `;

  container.querySelectorAll('[data-year-filter]').forEach((btn) => {
    btn.addEventListener('click', () => { stopYearReplay(); state.yearFilter = btn.dataset.yearFilter; renderAll(); });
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
      state.tab = 'today';
      renderAll();
    });
  });

  const replayBtn = container.querySelector('#replay-year-btn');
  replayBtn.addEventListener('click', () => {
    if (replayInterval) { stopYearReplay(); renderYearView(container); return; }
    const allCells = Array.from(container.querySelectorAll('[data-wall-day]'))
      .filter((c) => c.dataset.wallDay <= TODAY_STR)
      .sort((a, b) => a.dataset.wallDay.localeCompare(b.dataset.wallDay));
    const badge = container.querySelector('#replay-date-badge');
    const perfCounter = container.querySelector('#year-perfect-counter');
    badge.classList.remove('hidden');
    for (const c of allCells) { c.style.backgroundColor = 'var(--hl-empty-cell)'; c.classList.remove('replay-cursor'); }
    replayBtn.innerHTML = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg><span>Parar replay</span>`;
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
        replayBtn.innerHTML = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>Reproduzir ano</span>`;
        badge.textContent = 'Replay concluído!';
        launchConfetti(window.innerWidth / 2, window.innerHeight * 0.35, true, accent);
      }
    }, 24);
  });
}

// =========================================================================
// VIEW 4: INSIGHTS
// =========================================================================
function renderInsightsView(container) {
  const filterId = state.insightsFilter;
  const range = state.insightsRange;
  const filteredHabit = filterId === 'all' ? null : state.habits.find((h) => h.id === filterId);
  const accent = filteredHabit ? filteredHabit.color : '#A3E635';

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

  container.innerHTML = `
    <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight">Insights</h1>
        <p class="text-xs sm:text-sm mt-1" style="color: var(--hl-text-muted);">Padrões de consistência, tendência histórica e desempenho por hábito</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select id="insights-habit-select" class="px-3.5 py-2 rounded-full text-xs font-semibold outline-none"
          style="background-color: var(--hl-surface); border: 1px solid var(--hl-border-strong); color: var(--hl-text);">
          <option value="all" ${filterId === 'all' ? 'selected' : ''}>Todos os hábitos</option>
          ${state.habits.map((h) => `<option value="${h.id}" ${filterId === h.id ? 'selected' : ''}>${escapeHtml(h.name)}</option>`).join('')}
        </select>
        <div class="inline-flex p-1 rounded-full" style="background-color: var(--hl-pill-bg); border: 1px solid var(--hl-border);">
          ${[{ id: '4w', label: '4 sem' }, { id: '12w', label: '12 sem' }, { id: 'year', label: 'Ano' }].map((opt) => `
            <button data-ins-range="${opt.id}" class="px-3 py-1 rounded-full text-xs font-semibold transition-all"
              style="${range === opt.id ? 'background-color: var(--hl-pill-active-bg); color: var(--hl-pill-active-text);' : 'color: var(--hl-text-muted);'}">${opt.label}</button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
      <div class="hl-card rounded-[1.25rem] p-5 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-bold uppercase tracking-wider" style="color: var(--hl-text-muted);">Taxa de conclusão</span>
          <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" style="background: ${hexToRgba(accent, 0.16)}; color: ${accent};">${rangeDays.length} dias</span>
        </div>
        <div class="flex items-center justify-center py-2">
          <div class="relative w-36 h-36 flex items-center justify-center">
            <svg class="w-36 h-36 -rotate-90" viewBox="0 0 140 140">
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
          <span class="text-[11px] font-semibold" style="color: ${accent};">Melhor: ${bestDow?.short || '-'}</span>
        </div>
        <div class="flex items-end gap-2 h-36 pt-2">
          ${dowList.map((dw) => {
            const isBest = bestDow && dw.dow === bestDow.dow;
            return `
              <div class="flex-1 h-full flex flex-col items-center justify-end gap-1.5" title="${dw.short}: ${dw.pct}%">
                <span class="text-[10px] font-bold tnum" style="color: ${isBest ? accent : 'var(--hl-text-muted)'};">${dw.pct}%</span>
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
                  <span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style="background: ${hexToRgba(item.habit.color, 0.16)}; color: ${item.habit.color};">${iconSvg(item.habit.icon, 'w-3.5 h-3.5')}</span>
                  <span class="font-bold truncate">${escapeHtml(item.habit.name)}</span>
                </div>
                <div class="flex items-center gap-3 shrink-0 tnum">
                  <span class="inline-flex items-center gap-1 text-[11px] font-semibold" style="color: var(--hl-text-muted);"><span class="text-orange-400">${flameSvg('w-3 h-3')}</span>${item.streak}</span>
                  <span class="font-extrabold w-9 text-right">${item.pct}%</span>
                </div>
              </div>
              <div class="w-full h-2 rounded-full overflow-hidden" style="background-color: var(--hl-surface-2);">
                <div class="h-full rounded-full" style="width: ${item.pct}%; background-color: ${item.habit.color};"></div>
              </div>
            </div>
          `).join('') || `<p class="text-xs" style="color: var(--hl-text-muted);">Adicione hábitos para acompanhar o desempenho.</p>`}
        </div>
      </div>

      <div class="lg:col-span-5 hl-card rounded-[1.25rem] p-5 flex flex-col justify-between gap-5">
        <div>
          <h2 class="text-xs font-bold uppercase tracking-widest mb-4" style="color: var(--hl-text-muted);">Destaques automáticos</h2>
          <ul class="space-y-3 text-xs sm:text-sm leading-relaxed">
            ${strongest ? `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(163,230,53,0.16); color: #A3E635;">★</span><span><strong>${escapeHtml(strongest.habit.name)}</strong> é o seu hábito mais sólido, com <strong>${strongest.pct}%</strong> de conclusão e sequência atual de ${strongest.streak} dias.</span></li>` : ''}
            ${weakest && breakdown.length > 1 ? `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(255,122,69,0.16); color: #FF7A45;">!</span><span><strong>${escapeHtml(weakest.habit.name)}</strong> (${weakest.pct}%) tem a maior margem para ganho de consistência no período.</span></li>` : ''}
            ${bestDow && worstDow ? (() => {
              const dowPt = { 0: 'aos domingos', 1: 'às segundas', 2: 'às terças', 3: 'às quartas', 4: 'às quintas', 5: 'às sextas', 6: 'aos sábados' };
              return `<li class="flex items-start gap-2.5"><span class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background: rgba(56,189,248,0.16); color: #38BDF8;">↗</span><span>Você rende melhor <strong>${dowPt[bestDow.dow]} (${bestDow.pct}%)</strong> e tende a relaxar mais <strong>${dowPt[worstDow.dow]} (${worstDow.pct}%)</strong>.</span></li>`;
            })() : ''}
          </ul>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">Check-ins no ano</div><div class="text-lg font-extrabold tnum mt-0.5">${formatNumberPt(pStats.totalCheckins)}</div></div>
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">Dias perfeitos</div><div class="text-lg font-extrabold tnum mt-0.5" style="color: #A3E635;">${pStats.perfectDays}</div></div>
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">Média diária</div><div class="text-lg font-extrabold tnum mt-0.5">${(pStats.totalCheckins / Math.max(1, DAYS_UNTIL_TODAY.length)).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</div></div>
          <div class="hl-card-subtle rounded-2xl p-3"><div class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--hl-text-muted);">XP acumulado</div><div class="text-lg font-extrabold tnum mt-0.5">${formatNumberPt(pStats.totalXP)}</div></div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#insights-habit-select').addEventListener('change', (e) => { state.insightsFilter = e.target.value; renderAll(); });
  container.querySelectorAll('[data-ins-range]').forEach((btn) => {
    btn.addEventListener('click', () => { state.insightsRange = btn.dataset.insRange; renderAll(); });
  });
}

// =========================================================================
// FOCUS TIMER MODAL
// =========================================================================
const timerState = { habitId: null, totalSeconds: 600, remainingSeconds: 600, running: false, interval: null };

function openTimerModal(preferredHabitId = null) {
  const timedHabits = state.habits.filter((h) => h.mode === 'timer');
  const targetHabit = state.habits.find((h) => h.id === preferredHabitId) || timedHabits[0] || state.habits[0];
  if (!targetHabit) { showToast('Adicione um hábito primeiro', '#FACC48'); return; }
  selectTimerHabit(targetHabit.id);
  const modal = document.getElementById('timer-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeTimerModal() {
  pauseTimer();
  const modal = document.getElementById('timer-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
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

function toggleTimerRunning() {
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

async function completeTimerHabit() {
  const h = state.habits.find((x) => x.id === timerState.habitId);
  if (!h) return;
  closeTimerModal();
  await mutateHabitValue(h.id, state.selectedDay, h.target);
}

function updateTimerUI() {
  const h = state.habits.find((x) => x.id === timerState.habitId) || state.habits[0];
  if (!h) return;
  const iconBox = document.getElementById('timer-habit-icon');
  iconBox.style.background = hexToRgba(h.color, 0.16);
  iconBox.style.color = h.color;
  iconBox.innerHTML = iconSvg(h.icon, 'w-5 h-5');
  document.getElementById('timer-habit-title').textContent = h.name;

  const picker = document.getElementById('timer-habit-picker');
  picker.innerHTML = state.habits.map((item) => `
    <button data-timer-pick="${item.id}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style="${item.id === h.id ? `background: ${item.color}; color: #0f1115;` : 'background: var(--hl-surface-2); color: var(--hl-text-muted);'}">${escapeHtml(item.name)}</button>
  `).join('');
  picker.querySelectorAll('[data-timer-pick]').forEach((btn) => btn.addEventListener('click', () => selectTimerHabit(btn.dataset.timerPick)));

  const mm = String(Math.floor(timerState.remainingSeconds / 60)).padStart(2, '0');
  const ss = String(timerState.remainingSeconds % 60).padStart(2, '0');
  document.getElementById('timer-clock').textContent = `${mm}:${ss}`;
  document.getElementById('timer-substatus').textContent = timerState.running ? 'Foco em andamento...' : (timerState.remainingSeconds < timerState.totalSeconds ? 'Pausado' : 'Pronto para começar');

  const ring = document.getElementById('timer-ring');
  const circ = 2 * Math.PI * 86;
  const pct = timerState.totalSeconds > 0 ? timerState.remainingSeconds / timerState.totalSeconds : 0;
  ring.style.stroke = h.color;
  ring.style.strokeDashoffset = (circ * (1 - pct)).toFixed(2);
  const toggleBtn = document.getElementById('timer-toggle-btn');
  toggleBtn.style.backgroundColor = h.color;
  toggleBtn.textContent = timerState.running ? 'Pausar' : 'Iniciar';
}

// =========================================================================
// MASTER RENDER & GLOBAL BINDINGS
// =========================================================================
function renderAll() {
  applyTheme();
  renderTopBar();
  const main = document.getElementById('main-content');
  if (state.tab === 'today') renderTodayView(main);
  else if (state.tab === 'habits') renderHabitsView(main);
  else if (state.tab === 'year') renderYearView(main);
  else if (state.tab === 'insights') renderInsightsView(main);
}

const settingsModal = document.getElementById('settings-modal');
function openSettingsModal() {
  settingsModal.classList.remove('hidden');
  settingsModal.classList.add('flex');
}
function closeSettingsModal() {
  settingsModal.classList.add('hidden');
  settingsModal.classList.remove('flex');
}

document.getElementById('brand-btn').addEventListener('click', () => {
  stopYearReplay();
  state.tab = 'today';
  state.selectedDay = TODAY_STR;
  renderAll();
});
document.getElementById('topbar-timer-btn').addEventListener('click', () => openTimerModal(null));
document.getElementById('topbar-theme-btn').addEventListener('click', () => {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  renderAll();
});
document.getElementById('btn-theme-dark').addEventListener('click', () => {
  state.theme = 'dark';
  renderAll();
});
document.getElementById('btn-theme-light').addEventListener('click', () => {
  state.theme = 'light';
  renderAll();
});
document.getElementById('topbar-settings-btn').addEventListener('click', openSettingsModal);
document.getElementById('settings-close-btn').addEventListener('click', closeSettingsModal);
settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettingsModal(); });

document.getElementById('btn-pwa-install').addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById('btn-pwa-install').classList.add('hidden');
});

document.getElementById('btn-export-json').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ habits: state.habits, log: state.log }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ritma-backup-${TODAY_STR}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Backup JSON baixado', '#38BDF8');
});

document.getElementById('btn-seed-defaults').addEventListener('click', async () => {
  const user = await ensureSignedIn();
  if (!user) return;
  await seedDefaultHabitsForUser(user);
  closeSettingsModal();
  showToast('7 hábitos recomendados adicionados!', '#A3E635');
});

document.getElementById('btn-clear-logs').addEventListener('click', async () => {
  const user = await ensureSignedIn();
  if (!user) return;
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const docId of state.checkinDocIds.values()) {
      batch.delete(doc(db, 'checkins', docId));
      count++;
      if (count >= 450) break;
    }
    if (count > 0) await batch.commit();
    closeSettingsModal();
    showToast('Histórico de check-ins limpo', '#FACC48');
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'checkins');
  }
});

document.getElementById('btn-sign-out').addEventListener('click', async () => {
  await signOut(auth);
  closeSettingsModal();
  showToast('Você saiu da sua conta', '#FACC48');
});

document.getElementById('timer-close-btn').addEventListener('click', closeTimerModal);
document.getElementById('timer-modal').addEventListener('click', (e) => { if (e.target.id === 'timer-modal') closeTimerModal(); });
document.getElementById('timer-toggle-btn').addEventListener('click', toggleTimerRunning);
document.getElementById('timer-reset-btn').addEventListener('click', () => { pauseTimer(); timerState.remainingSeconds = timerState.totalSeconds; updateTimerUI(); });
document.getElementById('timer-add1-btn').addEventListener('click', () => { timerState.totalSeconds += 60; timerState.remainingSeconds += 60; updateTimerUI(); });
document.getElementById('timer-complete-btn').addEventListener('click', completeTimerHabit);
document.getElementById('habit-modal').addEventListener('click', (e) => { if (e.target.id === 'habit-modal') closeHabitModal(); });

document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { closeTimerModal(); closeHabitModal(); closeSettingsModal(); return; }
  if (e.key === 'ArrowLeft' && state.tab === 'today') {
    const prev = addDays(state.selectedDay, -1);
    if (prev >= `${YEAR}-01-01`) { state.selectedDay = prev; renderAll(); }
  } else if (e.key === 'ArrowRight' && state.tab === 'today') {
    const next = addDays(state.selectedDay, 1);
    if (next <= TODAY_STR) { state.selectedDay = next; renderAll(); }
  } else if (e.key.toLowerCase() === 't') {
    state.tab = 'today'; state.selectedDay = TODAY_STR; renderAll();
  } else if (e.key.toLowerCase() === 'n') {
    e.preventDefault(); openHabitModal(null);
  } else if (state.tab === 'today' && /^[1-9]$/.test(e.key)) {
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
