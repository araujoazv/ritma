import {
  auth,
  db,
  isFirebaseReady,
  OperationType,
  handleFirestoreError,
  isPopupFallbackError,
  signInWithGoogle,
  collection,
  doc,
  query,
  where,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp
} from './firebase.js';
import { DEFAULT_HABITS, XP } from './constants.js';
import { DEMO } from './seed.js';
import { state, triggerRender, resetToDemoState } from './state.js';
import { checkinDocId, csvCell, dayStat, isDone, keyOf, TODAY_STR } from './utils.js';
import { showToast, launchConfetti } from './ui/feedback.js';

let unsubscribers = [];

export function detachAllListeners() {
  for (const unsub of unsubscribers) {
    try { unsub(); } catch { /* ignore */ }
  }
  unsubscribers = [];
}

function makeId(prefix, uid) {
  return `${uid}_${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function attachCloudListeners(user) {
  detachAllListeners();
  state.user = user;
  state.authReady = true;

  if (!user) {
    resetToDemoState();
    triggerRender();
    return;
  }

  state.showPopupFallback = false;
  state.popupFallbackMsg = '';
  state.habits = [];
  state.log = {};
  state.checkinDocIds = new Map();
  state.goals = [];
  state.transactions = [];
  state.annualBills = [];
  state.plannerItems = [];
  state.journalEntries = [];
  state.memories = [];
  state.reminders = [];

  let habitsReady = false;
  let checkinsReady = false;
  const markReady = () => {
    state.cloudLoaded = habitsReady && checkinsReady;
    triggerRender();
  };

  const watch = (colName, onData, label) => {
    const q = query(collection(db, colName), where('ownerId', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = [];
        snap.forEach((docSnap) => list.push({ id: docSnap.id, ...docSnap.data() }));
        onData(list);
      },
      (err) => {
        showToast(`Erro ao carregar ${label}`, '#FB7185');
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    );
    unsubscribers.push(unsub);
  };

  watch('habits', (list) => {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    state.habits = list;
    habitsReady = true;
    markReady();
  }, 'hábitos');

  watch('checkins', (list) => {
    const nextLog = {};
    const nextIds = new Map();
    for (const d of list) {
      if (d.habitId && d.day && typeof d.value === 'number' && d.value > 0) {
        const k = keyOf(d.habitId, d.day);
        nextLog[k] = d.value;
        nextIds.set(k, d.id);
      }
    }
    state.log = nextLog;
    state.checkinDocIds = nextIds;
    checkinsReady = true;
    markReady();
  }, 'check-ins');

  watch('goals', (list) => {
    list.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || String(a.title).localeCompare(String(b.title), 'pt-BR'));
    state.goals = list;
    triggerRender();
  }, 'metas');

  watch('transactions', (list) => {
    list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    state.transactions = list;
    triggerRender();
  }, 'transações');

  watch('annualBills', (list) => {
    list.sort((a, b) => (a.dueMonth ?? 1) - (b.dueMonth ?? 1));
    state.annualBills = list;
    triggerRender();
  }, 'contas anuais');

  watch('plannerItems', (list) => {
    list.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || '99:99').localeCompare(String(b.time || '99:99')));
    state.plannerItems = list;
    triggerRender();
  }, 'agenda');

  watch('journalEntries', (list) => {
    list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    state.journalEntries = list;
    triggerRender();
  }, 'diário');

  watch('memories', (list) => {
    list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    state.memories = list;
    triggerRender();
  }, 'memórias');

  watch('reminders', (list) => {
    list.sort((a, b) => String(a.time).localeCompare(String(b.time)));
    state.reminders = list;
    triggerRender();
  }, 'lembretes');

  // userSettings keyed by uid (query keeps consistency with ownerId rules)
  const settingsUnsub = onSnapshot(
    doc(db, 'userSettings', user.uid),
    (snap) => {
      if (snap.exists()) {
        const s = snap.data();
        if (s.theme === 'dark' || s.theme === 'light' || s.theme === 'system') state.theme = s.theme;
        if (typeof s.reduceTransparency === 'boolean') state.reduceTransparency = s.reduceTransparency;
        if (typeof s.planYear === 'number') state.planYear = s.planYear;
        if (typeof s.yearMotto === 'string') state.yearMotto = s.yearMotto;
        if (typeof s.yearWord === 'string') state.yearWord = s.yearWord;
        if (typeof s.monthlyIncomeBaseline === 'number') state.monthlyIncomeBaseline = s.monthlyIncomeBaseline;
        triggerRender();
      }
    },
    (err) => {
      // Ignore permission errors only if not signed in
      if (auth.currentUser) {
        console.warn('userSettings listener error:', err);
      }
    }
  );
  unsubscribers.push(settingsUnsub);
}

export async function ensureSignedIn() {
  if (isFirebaseReady() && auth.currentUser) return auth.currentUser;
  try {
    return await signInWithGoogle();
  } catch (err) {
    if (err?.message === 'firebase-unavailable') {
      showToast('Conexão com Firebase indisponível neste ambiente — modo demonstração ativo.', '#FACC48');
    } else if (isPopupFallbackError(err)) {
      state.showPopupFallback = true;
      state.popupFallbackMsg = 'O login em janela pop-up foi bloqueado ou fechado. Abra o Ritma diretamente no navegador para entrar com Google.';
      triggerRender();
      showToast('Abra no navegador para concluir o login', '#FACC48');
    } else {
      showToast('Não foi possível entrar agora. Tente novamente.', '#FB7185');
    }
    return null;
  }
}

// =========================================================================
// HABITS & CHECK-INS
// =========================================================================
export async function seedDefaultHabitsForUser(user) {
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
      goalId: '',
      createdAt: serverTimestamp()
    };
    batch.set(ref, payload);
    created.push({ id, ...payload });
  }
  if (!created.length) return [];
  try {
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'habits');
  }
}

export async function seedStarterPackForUser(user) {
  const batch = writeBatch(db);
  const now = serverTimestamp();

  // Habits
  const existingHabitIds = new Set(state.habits.map((x) => x.id));
  for (const h of DEFAULT_HABITS) {
    const id = `${user.uid}_${h.slug}`;
    if (existingHabitIds.has(id)) continue;
    batch.set(doc(db, 'habits', id), {
      ownerId: user.uid, name: h.name, period: h.period, mode: h.mode, target: h.target,
      unit: h.unit, color: h.color, icon: h.icon, days: [...h.days], order: h.order,
      goalId: '', createdAt: now
    });
  }

  // Starter goals (only if empty)
  if (state.goals.length === 0) {
    for (const g of DEMO.goals.slice(0, 3)) {
      const id = makeId('goal', user.uid);
      batch.set(doc(db, 'goals', id), {
        ownerId: user.uid, title: g.title, description: g.description, category: g.category,
        targetAmount: g.targetAmount, currentAmount: 0, unit: g.unit, deadline: g.deadline || '',
        color: g.color, icon: g.icon, pinned: g.pinned, createdAt: now, updatedAt: now
      });
    }
  }

  // Starter reminders (only if empty)
  if (state.reminders.length === 0) {
    for (const r of DEMO.reminders) {
      const id = makeId('rem', user.uid);
      batch.set(doc(db, 'reminders', id), {
        ownerId: user.uid, title: r.title, time: r.time, category: r.category,
        active: r.active, days: [...r.days], createdAt: now, updatedAt: now
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'starterPack');
  }
}

export async function saveHabitToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('hab', user.uid);
  const existing = existingId ? state.habits.find((x) => x.id === existingId) : null;
  const docData = {
    ownerId: user.uid,
    name: String(payload.name).trim().slice(0, 60),
    period: payload.period,
    mode: payload.mode,
    target: Math.max(1, Math.min(1000, Number(payload.target) || 1)),
    unit: String(payload.unit || '').slice(0, 24),
    color: payload.color,
    icon: payload.icon,
    days: payload.days,
    order: existing ? (existing.order ?? 0) : state.habits.length,
    goalId: String(payload.goalId || '').slice(0, 100),
    createdAt: existing?.createdAt || serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'habits', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `habits/${id}`);
  }
}

export async function deleteHabitFromCloud(habitId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'habits', habitId));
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
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `habits/${habitId}`);
  }
}

export async function mutateHabitValue(habitId, day, newVal, clickEvent = null) {
  const wasSignedOut = !auth.currentUser;
  const user = await ensureSignedIn();
  if (!user) return;

  let targetHabitId = habitId;
  let h = state.habits.find((x) => x.id === habitId);

  if (wasSignedOut && !h) {
    const demoHabit = DEMO.habits.find((x) => x.id === habitId);
    if (demoHabit) {
      const seeded = await seedDefaultHabitsForUser(user);
      const match = seeded.find((x) => x.id === `${user.uid}_${demoHabit.slug}`);
      if (match) { h = match; targetHabitId = match.id; }
      showToast('Sua conta Ritma foi criada com os 7 hábitos iniciais!', '#A3E635');
    }
  }
  if (!h) return;

  const wasDone = isDone(state.log, h, day);
  const wasDayPerfect = dayStat(state.habits, state.log, day).perfect;
  const clamped = Math.max(0, Math.min(10000, Number(newVal) || 0));
  const docId = checkinDocId(user.uid, targetHabitId, day);
  if (clamped === 0 && !state.checkinDocIds.has(keyOf(targetHabitId, day))) return;

  try {
    if (clamped === 0) await deleteDoc(doc(db, 'checkins', docId));
    else {
      await setDoc(doc(db, 'checkins', docId), {
        ownerId: user.uid, habitId: targetHabitId, day, value: clamped, updatedAt: serverTimestamp()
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

export async function toggleHabit(habitId, day, clickEvent = null) {
  const h = state.habits.find((x) => x.id === habitId);
  if (!h) return;
  await mutateHabitValue(habitId, day, isDone(state.log, h, day) ? 0 : h.target, clickEvent);
}

export async function clearCheckinsFromCloud() {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const docId of state.checkinDocIds.values()) {
      batch.delete(doc(db, 'checkins', docId));
      count++;
      if (count >= 450) break;
    }
    if (count > 0) await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'checkins');
  }
}

// =========================================================================
// GOALS & DREAMS (METAS & SONHOS)
// =========================================================================
export async function saveGoalToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('goal', user.uid);
  const existing = existingId ? state.goals.find((x) => x.id === existingId) : null;
  const docData = {
    ownerId: user.uid,
    title: String(payload.title).trim().slice(0, 80),
    description: String(payload.description || '').trim().slice(0, 300),
    category: payload.category,
    targetAmount: Math.max(0.01, Math.min(100000000, Number(payload.targetAmount) || 1)),
    currentAmount: Math.max(0, Math.min(100000000, Number(payload.currentAmount) || 0)),
    unit: String(payload.unit || 'R$').trim().slice(0, 20) || 'R$',
    deadline: String(payload.deadline || '').slice(0, 10),
    color: payload.color,
    icon: payload.icon,
    pinned: Boolean(payload.pinned),
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'goals', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `goals/${id}`);
  }
}

export async function addGoalContribution(goalId, amount, recordInFinance = false, dateStr = TODAY_STR) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return false;
  const nextAmount = Math.max(0, Math.min(100000000, Number(g.currentAmount || 0) + Number(amount || 0)));
  const batch = writeBatch(db);
  batch.set(doc(db, 'goals', goalId), {
    ownerId: user.uid,
    title: g.title,
    description: g.description || '',
    category: g.category,
    targetAmount: g.targetAmount,
    currentAmount: nextAmount,
    unit: g.unit,
    deadline: g.deadline || '',
    color: g.color,
    icon: g.icon,
    pinned: Boolean(g.pinned),
    createdAt: g.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  if (recordInFinance && g.unit === 'R$' && amount > 0) {
    const txId = makeId('tx', user.uid);
    batch.set(doc(db, 'transactions', txId), {
      ownerId: user.uid,
      title: `Aporte: ${g.title}`.slice(0, 80),
      amount: Math.min(100000000, Number(amount)),
      type: 'expense',
      bucket: 'savings',
      category: 'Sonhos',
      date: dateStr,
      notes: 'Aporte vinculado à meta',
      goalId,
      createdAt: serverTimestamp()
    });
  }

  try {
    await batch.commit();
    if (nextAmount >= g.targetAmount && (g.currentAmount || 0) < g.targetAmount) {
      launchConfetti(window.innerWidth / 2, window.innerHeight * 0.35, true, g.color);
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `goals/${goalId}`);
  }
}

export async function toggleGoalPinned(goalId) {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return false;
  return saveGoalToCloud({ ...g, pinned: !g.pinned }, g.id);
}

export async function deleteGoalFromCloud(goalId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'goals', goalId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `goals/${goalId}`);
  }
}

// =========================================================================
// FINANÇAS — TRANSACTIONS & ANNUAL BILLS (÷12)
// =========================================================================
export async function saveTransactionToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('tx', user.uid);
  const existing = existingId ? state.transactions.find((x) => x.id === existingId) : null;
  const type = payload.type === 'income' ? 'income' : 'expense';
  const bucket = type === 'income' ? 'income' : (['needs', 'wants', 'savings'].includes(payload.bucket) ? payload.bucket : 'needs');
  const docData = {
    ownerId: user.uid,
    title: String(payload.title).trim().slice(0, 80),
    amount: Math.max(0.01, Math.min(100000000, Number(payload.amount))),
    type,
    bucket,
    category: String(payload.category || 'Outros').slice(0, 40),
    date: payload.date,
    notes: String(payload.notes || '').trim().slice(0, 240),
    goalId: String(payload.goalId || '').slice(0, 100),
    createdAt: existing?.createdAt || serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'transactions', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `transactions/${id}`);
  }
}

export async function deleteTransactionFromCloud(txId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'transactions', txId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `transactions/${txId}`);
  }
}

export async function saveAnnualBillToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('bill', user.uid);
  const existing = existingId ? state.annualBills.find((x) => x.id === existingId) : null;
  const docData = {
    ownerId: user.uid,
    title: String(payload.title).trim().slice(0, 80),
    annualAmount: Math.max(0.01, Math.min(10000000, Number(payload.annualAmount))),
    savedAmount: Math.max(0, Math.min(10000000, Number(payload.savedAmount) || 0)),
    dueMonth: Math.max(1, Math.min(12, Math.round(Number(payload.dueMonth) || 1))),
    category: String(payload.category || 'Outros').slice(0, 40),
    paid: Boolean(payload.paid),
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'annualBills', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `annualBills/${id}`);
  }
}

export async function reserveAnnualBillMonth(billId, recordTx = true) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const b = state.annualBills.find((x) => x.id === billId);
  if (!b) return false;
  const monthly = Math.round((Number(b.annualAmount) / 12) * 100) / 100;
  const nextSaved = Math.min(Number(b.annualAmount), Math.round((Number(b.savedAmount || 0) + monthly) * 100) / 100);
  const batch = writeBatch(db);
  batch.set(doc(db, 'annualBills', billId), {
    ownerId: user.uid,
    title: b.title,
    annualAmount: b.annualAmount,
    savedAmount: nextSaved,
    dueMonth: Math.round(b.dueMonth),
    category: b.category,
    paid: Boolean(b.paid),
    createdAt: b.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  if (recordTx) {
    batch.set(doc(db, 'transactions', makeId('tx', user.uid)), {
      ownerId: user.uid,
      title: `Reserva ÷12: ${b.title}`.slice(0, 80),
      amount: monthly,
      type: 'expense',
      bucket: 'savings',
      category: 'Reserva',
      date: TODAY_STR,
      notes: 'Provisão mensal de conta anual',
      goalId: '',
      createdAt: serverTimestamp()
    });
  }
  try {
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `annualBills/${billId}`);
  }
}

export async function deleteAnnualBillFromCloud(billId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'annualBills', billId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `annualBills/${billId}`);
  }
}

// =========================================================================
// PLANNER ITEMS (TAREFAS & EVENTOS)
// =========================================================================
export async function savePlannerItemToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('pi', user.uid);
  const existing = existingId ? state.plannerItems.find((x) => x.id === existingId) : null;
  const docData = {
    ownerId: user.uid,
    title: String(payload.title).trim().slice(0, 100),
    date: payload.date,
    time: String(payload.time || '').slice(0, 5),
    type: payload.type === 'event' ? 'event' : 'task',
    done: Boolean(payload.done),
    color: payload.color || '#B197FC',
    notes: String(payload.notes || '').trim().slice(0, 300),
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'plannerItems', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `plannerItems/${id}`);
  }
}

export async function togglePlannerItemToCloud(itemId) {
  const item = state.plannerItems.find((x) => x.id === itemId);
  if (!item) return false;
  return savePlannerItemToCloud({ ...item, done: !item.done }, item.id);
}

export async function deletePlannerItemFromCloud(itemId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'plannerItems', itemId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `plannerItems/${itemId}`);
  }
}

// =========================================================================
// JOURNAL (DIÁRIO)
// =========================================================================
export async function saveJournalEntryToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('je', user.uid);
  const existing = existingId ? state.journalEntries.find((x) => x.id === existingId) : null;
  const tags = Array.isArray(payload.tags) ? payload.tags.slice(0, 8).map((t) => String(t).trim().slice(0, 24)).filter(Boolean) : [];
  const docData = {
    ownerId: user.uid,
    date: payload.date,
    mood: payload.mood,
    title: String(payload.title).trim().slice(0, 100),
    content: String(payload.content).trim().slice(0, 4000),
    tags,
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'journalEntries', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `journalEntries/${id}`);
  }
}

export async function deleteJournalEntryFromCloud(entryId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'journalEntries', entryId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `journalEntries/${entryId}`);
  }
}

// =========================================================================
// MEMORIES (1 PER DAY)
// =========================================================================
export async function saveMemoryToCloud(payload) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const dateStr = payload.date || TODAY_STR;
  const id = `${user.uid}_${dateStr}`;
  const existing = state.memories.find((x) => x.date === dateStr || x.id === id);
  const docData = {
    ownerId: user.uid,
    date: dateStr,
    caption: String(payload.caption).trim().slice(0, 240),
    mood: payload.mood,
    location: String(payload.location || '').trim().slice(0, 80),
    photoDataUrl: String(payload.photoDataUrl || '').slice(0, 350000),
    accentColor: payload.accentColor || '#FF6B9D',
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'memories', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `memories/${id}`);
  }
}

export async function deleteMemoryFromCloud(memoryId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'memories', memoryId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `memories/${memoryId}`);
  }
}

// =========================================================================
// REMINDERS
// =========================================================================
export async function saveReminderToCloud(payload, existingId = null) {
  const user = await ensureSignedIn();
  if (!user) return false;
  const id = existingId || makeId('rem', user.uid);
  const existing = existingId ? state.reminders.find((x) => x.id === existingId) : null;
  const days = Array.isArray(payload.days) && payload.days.length ? [...new Set(payload.days)] : [1,2,3,4,5,6,0];
  const docData = {
    ownerId: user.uid,
    title: String(payload.title).trim().slice(0, 80),
    time: payload.time,
    category: payload.category,
    active: Boolean(payload.active),
    days,
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'reminders', id), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `reminders/${id}`);
  }
}

export async function toggleReminderToCloud(remId) {
  const r = state.reminders.find((x) => x.id === remId);
  if (!r) return false;
  return saveReminderToCloud({ ...r, active: !r.active }, r.id);
}

export async function deleteReminderFromCloud(remId) {
  const user = await ensureSignedIn();
  if (!user) return false;
  try {
    await deleteDoc(doc(db, 'reminders', remId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reminders/${remId}`);
  }
}

// =========================================================================
// USER SETTINGS & YEAR PLAN
// =========================================================================
export async function saveUserSettingsToCloud(partial) {
  // Always apply locally immediately so guests can preview themes/transparency
  Object.assign(state, partial);
  triggerRender();
  if (!isFirebaseReady() || !auth?.currentUser) return true;
  const user = auth.currentUser;
  const docData = {
    ownerId: user.uid,
    theme: state.theme,
    reduceTransparency: Boolean(state.reduceTransparency),
    planYear: Math.max(2024, Math.min(2035, Math.round(Number(state.planYear) || 2027))),
    yearMotto: String(state.yearMotto || '').slice(0, 180),
    yearWord: String(state.yearWord || '').slice(0, 40),
    monthlyIncomeBaseline: Math.max(0, Math.min(100000000, Number(state.monthlyIncomeBaseline) || 0)),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'userSettings', user.uid), docData);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userSettings/${user.uid}`);
  }
}

// =========================================================================
// EXPORTS (JSON & CSV)
// =========================================================================
export function exportFullJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'Ritma',
    settings: {
      theme: state.theme,
      reduceTransparency: state.reduceTransparency,
      planYear: state.planYear,
      yearMotto: state.yearMotto,
      yearWord: state.yearWord,
      monthlyIncomeBaseline: state.monthlyIncomeBaseline
    },
    habits: state.habits,
    checkins: state.log,
    goals: state.goals,
    transactions: state.transactions,
    annualBills: state.annualBills,
    plannerItems: state.plannerItems,
    journalEntries: state.journalEntries,
    memories: state.memories,
    reminders: state.reminders
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ritma-backup-${TODAY_STR}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Backup completo JSON baixado', '#38BDF8');
}

export function exportTransactionsCsv() {
  const header = ['Data', 'Título', 'Tipo', 'Grupo 50/30/20', 'Categoria', 'Valor (R$)', 'Notas'];
  const bucketPt = { income: 'Receita', needs: 'Essenciais (50%)', wants: 'Desejos (30%)', savings: 'Poupança & Sonhos (20%)' };
  const rows = state.transactions.map((t) => [
    csvCell(t.date),
    csvCell(t.title),
    csvCell(t.type === 'income' ? 'Receita' : 'Despesa'),
    csvCell(bucketPt[t.bucket] || t.bucket),
    csvCell(t.category),
    csvCell(Number(t.amount || 0).toFixed(2).replace('.', ',')),
    csvCell(t.notes || '')
  ].join(';'));
  const csv = '\uFEFF' + [header.map(csvCell).join(';'), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ritma-financas-${TODAY_STR}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('CSV financeiro baixado', '#34D399');
}
