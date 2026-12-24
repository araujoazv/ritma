import { DEFAULT_HABITS } from './constants.js';
import { DAYS_UNTIL_TODAY, TODAY_STR, TODAY_MONTH, addDays, keyOf, parseDate } from './utils.js';

function mulberry32(seed) {
  let a = seed;
  return function () {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildDemoHabitsAndLog() {
  const goalLinks = { move: 'demo_goal_saude', read: 'demo_goal_educ', spanish: 'demo_goal_viagem' };
  const habits = DEFAULT_HABITS.map((h) => ({
    ...h,
    id: h.slug,
    days: [...h.days],
    goalId: goalLinks[h.slug] || ''
  }));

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

const mDate = (dayNum) => {
  const [y, m] = TODAY_MONTH.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const clamped = Math.max(1, Math.min(last, dayNum));
  return `${TODAY_MONTH}-${String(clamped).padStart(2, '0')}`;
};

export function buildDemoPreview() {
  const { habits, log } = buildDemoHabitsAndLog();

  const goals = [
    {
      id: 'demo_goal_viagem',
      title: 'Viagem para Lisboa',
      description: '10 dias de outono, passeios a pé e cafés tranquilos.',
      category: 'Viagem',
      targetAmount: 14000,
      currentAmount: 8400,
      unit: 'R$',
      deadline: '2027-09-15',
      color: '#FF7A45',
      icon: 'plane',
      pinned: true
    },
    {
      id: 'demo_goal_reserva',
      title: 'Reserva de tranquilidade',
      description: '6 meses de despesas essenciais guardados com segurança.',
      category: 'Reserva',
      targetAmount: 30000,
      currentAmount: 21500,
      unit: 'R$',
      deadline: '2027-06-30',
      color: '#34D399',
      icon: 'shield',
      pinned: true
    },
    {
      id: 'demo_goal_saude',
      title: 'Correr primeira meia maratona',
      description: 'Completar 21 km com consistência e sem lesões.',
      category: 'Saúde',
      targetAmount: 21,
      currentAmount: 14,
      unit: 'km',
      deadline: '2027-05-10',
      color: '#A3E635',
      icon: 'dumbbell',
      pinned: true
    },
    {
      id: 'demo_goal_educ',
      title: 'Biblioteca pessoal 2027',
      description: 'Ler 24 livros marcantes ao longo do próximo ano.',
      category: 'Educação',
      targetAmount: 24,
      currentAmount: 9,
      unit: 'livros',
      deadline: '2027-12-31',
      color: '#B197FC',
      icon: 'book',
      pinned: false
    }
  ];

  const transactions = [
    { id: 'demo_tx_1', title: 'Salário mensal', amount: 7200, type: 'income', bucket: 'income', category: 'Salário', date: mDate(5), notes: 'Pagamento principal' },
    { id: 'demo_tx_2', title: 'Projeto freelance', amount: 1400, type: 'income', bucket: 'income', category: 'Freelance', date: mDate(14), notes: 'Consultoria de design' },
    { id: 'demo_tx_3', title: 'Aluguel e condomínio', amount: 2450, type: 'expense', bucket: 'needs', category: 'Moradia', date: mDate(6), notes: '' },
    { id: 'demo_tx_4', title: 'Supermercado do mês', amount: 980, type: 'expense', bucket: 'needs', category: 'Mercado', date: mDate(9), notes: 'Compras quinzenais' },
    { id: 'demo_tx_5', title: 'Energia, água e internet', amount: 460, type: 'expense', bucket: 'needs', category: 'Contas', date: mDate(10), notes: '' },
    { id: 'demo_tx_6', title: 'Transporte e mobilidade', amount: 280, type: 'expense', bucket: 'needs', category: 'Transporte', date: mDate(12), notes: '' },
    { id: 'demo_tx_7', title: 'Jantar de comemoração', amount: 240, type: 'expense', bucket: 'wants', category: 'Alimentação', date: mDate(11), notes: 'Com amigos' },
    { id: 'demo_tx_8', title: 'Assinaturas e streaming', amount: 145, type: 'expense', bucket: 'wants', category: 'Assinaturas', date: mDate(8), notes: '' },
    { id: 'demo_tx_9', title: 'Livros e papelaria', amount: 195, type: 'expense', bucket: 'wants', category: 'Compras', date: mDate(15), notes: '' },
    { id: 'demo_tx_10', title: 'Cinema e café de domingo', amount: 160, type: 'expense', bucket: 'wants', category: 'Lazer', date: addDays(TODAY_STR, -2), notes: '' },
    { id: 'demo_tx_11', title: 'Aporte: Viagem para Lisboa', amount: 850, type: 'expense', bucket: 'savings', category: 'Sonhos', date: mDate(7), notes: 'Meta 20%', goalId: 'demo_goal_viagem' },
    { id: 'demo_tx_12', title: 'Reserva de tranquilidade', amount: 750, type: 'expense', bucket: 'savings', category: 'Reserva', date: mDate(7), notes: 'CDB liquidez diária', goalId: 'demo_goal_reserva' }
  ];

  const annualBills = [
    { id: 'demo_bill_1', title: 'IPVA e licenciamento', annualAmount: 2400, savedAmount: 1800, dueMonth: 1, category: 'Impostos', paid: false },
    { id: 'demo_bill_2', title: 'Seguro do carro', annualAmount: 2880, savedAmount: 1920, dueMonth: 4, category: 'Seguros', paid: false },
    { id: 'demo_bill_3', title: 'Revisão odontológica', annualAmount: 1200, savedAmount: 900, dueMonth: 6, category: 'Saúde', paid: false },
    { id: 'demo_bill_4', title: 'Renovação de softwares', annualAmount: 960, savedAmount: 640, dueMonth: 9, category: 'Assinaturas', paid: false }
  ];

  const plannerItems = [
    { id: 'demo_pi_1', title: 'Revisar orçamento 50/30/20', date: TODAY_STR, time: '09:30', type: 'task', done: true, color: '#34D399', notes: 'Checar metas de reserva' },
    { id: 'demo_pi_2', title: 'Caminhada leve ao fim da tarde', date: TODAY_STR, time: '18:00', type: 'event', done: false, color: '#FF7A45', notes: 'Parque próximo' },
    { id: 'demo_pi_3', title: 'Planejar roteiro da semana', date: TODAY_STR, time: '20:30', type: 'task', done: false, color: '#B197FC', notes: '' },
    { id: 'demo_pi_4', title: 'Consulta de rotina', date: addDays(TODAY_STR, 2), time: '10:00', type: 'event', done: false, color: '#38BDF8', notes: 'Levar exames' },
    { id: 'demo_pi_5', title: 'Separar reserva das contas anuais', date: addDays(TODAY_STR, 3), time: '', type: 'task', done: false, color: '#FACC48', notes: 'Provisão ÷12' },
    { id: 'demo_pi_6', title: 'Café com família', date: addDays(TODAY_STR, -2), time: '16:00', type: 'event', done: true, color: '#FF6B9D', notes: '' },
    { id: 'demo_pi_7', title: 'Enviar relatório mensal', date: addDays(TODAY_STR, -4), time: '14:00', type: 'task', done: true, color: '#A3E635', notes: '' }
  ];

  const journalEntries = [
    {
      id: 'demo_je_1',
      date: TODAY_STR,
      mood: 'focado',
      title: 'Ritmo leve antes do ano novo',
      content: 'Consegui organizar as prioridades de 2027 sem pressa. Manter os hábitos pequenos e constantes tem feito muito mais diferença do que buscar dias perfeitos.',
      tags: ['planejamento', 'constância']
    },
    {
      id: 'demo_je_2',
      date: addDays(TODAY_STR, -1),
      mood: 'grato',
      title: 'Tarde tranquila e boa leitura',
      content: 'Fechei o computador mais cedo, caminhei sem olhar o celular e li vinte páginas com calma. Pequenos rituais mudam completamente o fim do dia.',
      tags: ['leitura', 'descanso']
    },
    {
      id: 'demo_je_3',
      date: addDays(TODAY_STR, -3),
      mood: 'radiante',
      title: 'Meta de reserva avançando',
      content: 'Ver o anel da viagem para Lisboa passar de 60% deu uma sensação ótima de progresso real. Cada aporte pequeno importa.',
      tags: ['finanças', 'sonhos']
    },
    {
      id: 'demo_je_4',
      date: addDays(TODAY_STR, -5),
      mood: 'calmo',
      title: 'Respirar e desacelerar',
      content: 'Dez minutos de meditação pela manhã ajudaram a manter a serenidade durante uma semana mais cheia.',
      tags: ['meditação']
    },
    {
      id: 'demo_je_5',
      date: addDays(TODAY_STR, -8),
      mood: 'cansado',
      title: 'Dia longo, mas concluído',
      content: 'A energia esteve baixa à noite, então fiz apenas o essencial e fui dormir mais cedo. Respeitar o limite também faz parte do ritmo.',
      tags: ['autocuidado']
    }
  ];

  const memories = [
    {
      id: 'demo_mem_1',
      date: TODAY_STR,
      caption: 'Café quente na janela e o caderno aberto para planejar 2027 com calma.',
      mood: 'calmo',
      location: 'Casa',
      photoDataUrl: '',
      accentColor: '#34D399'
    },
    {
      id: 'demo_mem_2',
      date: addDays(TODAY_STR, -2),
      caption: 'Pôr do sol dourado durante a caminhada no parque.',
      mood: 'radiante',
      location: 'Parque Municipal',
      photoDataUrl: '',
      accentColor: '#FACC48'
    },
    {
      id: 'demo_mem_3',
      date: addDays(TODAY_STR, -4),
      caption: 'Rindo à toa no encontro de fim de ano com amigos queridos.',
      mood: 'grato',
      location: 'Bistrô do Centro',
      photoDataUrl: '',
      accentColor: '#FF6B9D'
    },
    {
      id: 'demo_mem_4',
      date: addDays(TODAY_STR, -6),
      caption: 'Sessão de foco profundo e mais um capítulo finalizado.',
      mood: 'focado',
      location: 'Mesa de estudos',
      photoDataUrl: '',
      accentColor: '#B197FC'
    }
  ];

  const reminders = [
    { id: 'demo_rem_1', title: 'Beber água e começar a manhã', time: '08:00', category: 'hábito', active: true, days: [1,2,3,4,5,6,0] },
    { id: 'demo_rem_2', title: 'Registrar gastos do dia', time: '20:00', category: 'finanças', active: true, days: [1,2,3,4,5] },
    { id: 'demo_rem_3', title: 'Guardar a memória de hoje', time: '21:30', category: 'memória', active: true, days: [1,2,3,4,5,6,0] }
  ];

  const settings = {
    theme: 'dark',
    reduceTransparency: false,
    planYear: 2027,
    yearMotto: 'Um ritual diário leve, com constância nos hábitos e clareza no que importa.',
    yearWord: 'Presença',
    monthlyIncomeBaseline: 8600
  };

  return { habits, log, goals, transactions, annualBills, plannerItems, journalEntries, memories, reminders, settings };
}

export const DEMO = buildDemoPreview();
