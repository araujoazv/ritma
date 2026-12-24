import { DARK_MUTED_MAP, HASH_ROUTES, TAB_SUB_TO_HASH } from './constants.js';
import { DEMO } from './seed.js';
import { TODAY_MONTH, TODAY_STR } from './utils.js';

export const state = {
  user: null,
  authReady: false,
  cloudLoaded: false,

  // Preferences (persisted in Firestore userSettings; no domain data in localStorage)
  theme: DEMO.settings.theme, // 'dark' | 'light' | 'system'
  reduceTransparency: DEMO.settings.reduceTransparency,
  planYear: DEMO.settings.planYear,
  yearMotto: DEMO.settings.yearMotto,
  yearWord: DEMO.settings.yearWord,
  monthlyIncomeBaseline: DEMO.settings.monthlyIncomeBaseline,

  // Navigation
  tab: 'today',
  subTab: {
    today: 'today',      // 'today' | 'monthly'
    goals: 'habits',     // 'habits' | 'dreams'
    finance: 'budget',   // 'budget' | 'transactions' | 'annual'
    journey: 'plan'      // 'plan' | 'journal' | 'memories' | 'insights'
  },

  // Selected periods & filters
  selectedDay: TODAY_STR,
  calendarMonth: TODAY_MONTH,
  calendarSelectedDay: TODAY_STR,
  financeMonth: TODAY_MONTH,
  txSearch: '',
  txTypeFilter: 'all',
  txBucketFilter: 'all',
  journalSearch: '',
  journalMoodFilter: 'all',
  memoriesMonth: TODAY_MONTH,
  memoriesView: 'calendar', // 'calendar' | 'grid'
  yearFilter: 'all',
  insightsFilter: 'all',
  insightsRange: '12w',
  editingHabitId: null,
  lastAnimatedHabitId: null,
  _preserveScrollOnRender: true,

  // Auth banner
  showPopupFallback: window.self !== window.top,
  popupFallbackMsg: '',

  // Unified datasets
  habits: DEMO.habits,
  log: DEMO.log,
  checkinDocIds: new Map(),
  goals: DEMO.goals,
  transactions: DEMO.transactions,
  annualBills: DEMO.annualBills,
  plannerItems: DEMO.plannerItems,
  journalEntries: DEMO.journalEntries,
  memories: DEMO.memories,
  reminders: DEMO.reminders
};

let onRenderFn = () => {};
export function registerRenderer(fn) {
  onRenderFn = fn;
}
export function triggerRender() {
  onRenderFn();
}

export function resolveEffectiveTheme() {
  if (state.theme === 'light') return 'light';
  if (state.theme === 'dark') return 'dark';
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function toneColor(hex) {
  if (!hex || resolveEffectiveTheme() === 'light') return hex;
  return DARK_MUTED_MAP[hex.toUpperCase()] || hex;
}

export function syncHashFromState() {
  const key = `${state.tab}:${state.subTab[state.tab]}`;
  const hash = TAB_SUB_TO_HASH[key] || '#hoje';
  if (window.location.hash !== hash) {
    history.replaceState(null, '', hash);
  }
}

export function applyHashToState() {
  const route = HASH_ROUTES[(window.location.hash || '').toLowerCase()];
  if (!route) return false;
  state.tab = route.tab;
  state.subTab[route.tab] = route.sub;
  return true;
}

export function navigateTo(tab, sub = null) {
  const nextSub = sub || state.subTab[tab];
  const changed = state.tab !== tab || state.subTab[tab] !== nextSub;
  state.tab = tab;
  if (sub) state.subTab[tab] = sub;
  syncHashFromState();
  state._preserveScrollOnRender = !changed;
  triggerRender();
  if (changed) window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function resetToDemoState() {
  state.cloudLoaded = false;
  state.habits = DEMO.habits;
  state.log = DEMO.log;
  state.checkinDocIds = new Map();
  state.goals = DEMO.goals;
  state.transactions = DEMO.transactions;
  state.annualBills = DEMO.annualBills;
  state.plannerItems = DEMO.plannerItems;
  state.journalEntries = DEMO.journalEntries;
  state.memories = DEMO.memories;
  state.reminders = DEMO.reminders;
  state.theme = DEMO.settings.theme;
  state.reduceTransparency = DEMO.settings.reduceTransparency;
  state.planYear = DEMO.settings.planYear;
  state.yearMotto = DEMO.settings.yearMotto;
  state.yearWord = DEMO.settings.yearWord;
  state.monthlyIncomeBaseline = DEMO.settings.monthlyIncomeBaseline;
}
