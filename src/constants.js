export const XP = { habit: 10, perfect: 20 };

export const PALETTE = [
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

export const DARK_MUTED_MAP = {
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

export const PRESETS = [
  { name: 'Alongar 10 min', period: 'MANHÃ', mode: 'timer', target: 10, unit: 'min', icon: 'walk', color: '#A3E635' },
  { name: 'Escrever 500 palavras', period: 'NOITE', mode: 'binary', target: 1, unit: '', icon: 'pen', color: '#34D399' },
  { name: 'Sem cafeína', period: 'TODO O DIA', mode: 'binary', target: 1, unit: '', icon: 'coffee', color: '#FB923C' },
  { name: 'Banho frio', period: 'MANHÃ', mode: 'binary', target: 1, unit: '', icon: 'drop', color: '#38BDF8' },
  { name: 'Caminhar 10k passos', period: 'DIA', mode: 'counter', target: 10, unit: 'k passos', icon: 'walk', color: '#FACC48' },
  { name: 'Dormir antes das 23h', period: 'NOITE', mode: 'binary', target: 1, unit: '', icon: 'moon', color: '#B197FC' }
];

export const DEFAULT_HABITS = [
  { slug: 'wake',    name: 'Acordar às 6:30',   period: 'MANHÃ',      mode: 'binary',  target: 1,  unit: '',       color: '#FACC48', icon: 'sunrise', days: [1,2,3,4,5,6,0], order: 0 },
  { slug: 'med',     name: 'Meditar',           period: 'MANHÃ',      mode: 'timer',   target: 10, unit: 'min',    color: '#B197FC', icon: 'lotus',   days: [1,2,3,4,5,6,0], order: 1 },
  { slug: 'move',    name: 'Mexer-se 30 min',   period: 'DIA',        mode: 'timer',   target: 30, unit: 'min',    color: '#FF7A45', icon: 'pulse',   days: [1,2,3,4,5,6,0], order: 2 },
  { slug: 'spanish', name: 'Aula de Espanhol',  period: 'DIA',        mode: 'binary',  target: 1,  unit: '',       color: '#FF6B9D', icon: 'lang',    days: [1,2,3,4,5,6,0], order: 3 },
  { slug: 'read',    name: 'Ler 20 páginas',    period: 'NOITE',      mode: 'binary',  target: 1,  unit: '',       color: '#A3E635', icon: 'book',    days: [1,2,3,4,5,6,0], order: 4 },
  { slug: 'journal', name: 'Diário',            period: 'NOITE',      mode: 'binary',  target: 1,  unit: '',       color: '#34D399', icon: 'pen',     days: [1,2,3,4,5,6,0], order: 5 },
  { slug: 'water',   name: 'Beber água',        period: 'TODO O DIA', mode: 'counter', target: 8,  unit: 'copos',  color: '#38BDF8', icon: 'drop',    days: [1,2,3,4,5,6,0], order: 6 }
];

export const MONTHS_PT = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
export const MONTHS_CAP = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
export const MONTHS_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
export const WEEKDAYS_LONG = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
export const WEEKDAYS_SHORT = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
export const WEEKDAYS_MON_FIRST = [
  { dow: 1, short: 'Seg', letter: 'S' },
  { dow: 2, short: 'Ter', letter: 'T' },
  { dow: 3, short: 'Qua', letter: 'Q' },
  { dow: 4, short: 'Qui', letter: 'Q' },
  { dow: 5, short: 'Sex', letter: 'S' },
  { dow: 6, short: 'Sáb', letter: 'S' },
  { dow: 0, short: 'Dom', letter: 'D' }
];

export const MOODS = [
  { id: 'radiante', label: 'Radiante', color: '#FACC48', textVar: 'var(--hl-warn-text)', icon: 'moodRadiante' },
  { id: 'grato',    label: 'Grato',    color: '#FF6B9D', textVar: 'var(--hl-rose-text)', icon: 'moodGrato' },
  { id: 'focado',   label: 'Focado',   color: '#B197FC', textVar: 'var(--hl-periwinkle-text)', icon: 'moodFocado' },
  { id: 'calmo',    label: 'Calmo',    color: '#34D399', textVar: 'var(--hl-mint-text)', icon: 'moodCalmo' },
  { id: 'cansado',  label: 'Cansado',  color: '#FB923C', textVar: 'var(--hl-peach-text)', icon: 'moodCansado' },
  { id: 'ansioso',  label: 'Ansioso',  color: '#38BDF8', textVar: 'var(--hl-sky-text)', icon: 'moodAnsioso' }
];

export const BUDGET_BUCKETS = [
  { id: 'needs',   label: 'Essenciais',          pct: 50, color: '#38BDF8', textVar: 'var(--hl-sky-text)',        desc: 'Moradia, mercado, contas fixas e saúde' },
  { id: 'wants',   label: 'Desejos',             pct: 30, color: '#FF7A45', textVar: 'var(--hl-peach-text)',      desc: 'Lazer, restaurantes, compras e bem-estar' },
  { id: 'savings', label: 'Poupança & Sonhos',   pct: 20, color: '#34D399', textVar: 'var(--hl-mint-text)',       desc: 'Reserva, investimentos e aportes para metas' }
];

export const EXPENSE_CATEGORIES = [
  'Moradia', 'Mercado', 'Transporte', 'Saúde', 'Contas', 'Lazer',
  'Alimentação', 'Assinaturas', 'Compras', 'Educação', 'Sonhos', 'Reserva', 'Impostos', 'Outros'
];

export const INCOME_CATEGORIES = ['Salário', 'Freelance', 'Rendimentos', 'Reembolso', 'Bônus', 'Outros'];

export const GOAL_CATEGORIES = ['Viagem', 'Reserva', 'Casa', 'Carreira', 'Saúde', 'Educação', 'Experiência', 'Outro'];

export const ANNUAL_BILL_CATEGORIES = ['Impostos', 'Seguros', 'Educação', 'Viagem', 'Saúde', 'Assinaturas', 'Manutenção', 'Outros'];

export const REMINDER_CATEGORIES = [
  { id: 'hábito',   label: 'Hábito',   color: '#A3E635', icon: 'checkCircle' },
  { id: 'finanças', label: 'Finanças', color: '#34D399', icon: 'wallet' },
  { id: 'diário',   label: 'Diário',   color: '#B197FC', icon: 'bookOpen' },
  { id: 'memória',  label: 'Memória',  color: '#FF6B9D', icon: 'camera' },
  { id: 'geral',    label: 'Geral',    color: '#FACC48', icon: 'bell' }
];

export const HABIT_ICON_KEYS = ['sunrise', 'lotus', 'pulse', 'lang', 'book', 'pen', 'drop', 'walk', 'sparkle', 'coffee', 'dumbbell', 'moon'];
export const GOAL_ICON_KEYS = ['plane', 'shield', 'home', 'target', 'heart', 'book', 'star', 'wallet', 'sparkle', 'dumbbell', 'compass', 'sun'];

export const HASH_ROUTES = {
  '#hoje':       { tab: 'today',    sub: 'today' },
  '#mensal':     { tab: 'today',    sub: 'monthly' },
  '#habitos':    { tab: 'goals',    sub: 'habits' },
  '#sonhos':     { tab: 'goals',    sub: 'dreams' },
  '#metas':      { tab: 'goals',    sub: 'habits' },
  '#financas':   { tab: 'finance',  sub: 'budget' },
  '#transacoes': { tab: 'finance',  sub: 'transactions' },
  '#anuais':     { tab: 'finance',  sub: 'annual' },
  '#plano':      { tab: 'journey',  sub: 'plan' },
  '#diario':     { tab: 'journey',  sub: 'journal' },
  '#memorias':   { tab: 'journey',  sub: 'memories' },
  '#insights':   { tab: 'journey',  sub: 'insights' }
};

export const TAB_SUB_TO_HASH = {
  'today:today':          '#hoje',
  'today:monthly':        '#mensal',
  'goals:habits':         '#habitos',
  'goals:dreams':         '#sonhos',
  'finance:budget':       '#financas',
  'finance:transactions': '#transacoes',
  'finance:annual':       '#anuais',
  'journey:plan':         '#plano',
  'journey:journal':      '#diario',
  'journey:memories':     '#memorias',
  'journey:insights':     '#insights'
};

export const DAILY_QUOTES = [
  { text: 'Pequenos rituais diários constroem transformações silenciosas e duradouras.', author: 'Provérbio moderno' },
  { text: 'Constância vence intensidade todas as vezes que o objetivo importa.', author: 'Ritma' },
  { text: 'Você não precisa controlar o ano inteiro hoje; basta cuidar deste próximo passo.', author: 'Ritma' },
  { text: 'A disciplina mais leve é aquela que respeita o seu ritmo e mantém a direção.', author: 'Ritma' },
  { text: 'O que você repete com calma molda quem você se torna ao longo dos meses.', author: 'Ritma' },
  { text: 'Clareza traz tranquilidade; escolha o essencial e faça bem feito hoje.', author: 'Ritma' },
  { text: 'Um dia imperfeito ainda vale muito mais do que um dia abandonado.', author: 'Ritma' },
  { text: 'Comece com o tempo e a energia que você tem agora, não com o cenário ideal.', author: 'Ritma' },
  { text: 'Hábitos são votos diários na pessoa que você decidiu construir.', author: 'James Clear' },
  { text: 'Não subestime o poder de dez minutos dedicados ao que faz bem para você.', author: 'Ritma' },
  { text: 'A calma também é produtividade: ela protege seu foco do que não importa.', author: 'Ritma' },
  { text: 'Progresso real costuma parecer comum no dia a dia e extraordinário em retrospectiva.', author: 'Ritma' },
  { text: 'Atenção plena ao presente é a forma mais simples de viver um dia inteiro.', author: 'Ritma' },
  { text: 'Cuidar da mente, do corpo e do bolso cria liberdade para sonhar maior.', author: 'Ritma' },
  { text: 'Quando o caminho parecer longo, olhe para o próximo check-in, não para a montanha.', author: 'Ritma' },
  { text: 'A motivação abre a porta, mas é o ritmo que mantém você em movimento.', author: 'Ritma' },
  { text: 'Guardar espaço para o descanso faz parte de sustentar bons hábitos.', author: 'Ritma' },
  { text: 'Toda grande meta financeira começa com uma escolha consciente hoje.', author: 'Ritma' },
  { text: 'A gratidão transforma um dia comum em uma memória que vale guardar.', author: 'Ritma' },
  { text: 'Feito com presença supera perfeito que nunca saiu do papel.', author: 'Ritma' },
  { text: 'Você está construindo prova real de que pode confiar em si mesmo.', author: 'Ritma' },
  { text: 'Simplicidade é manter apenas o que apoia sua paz e seus planos.', author: 'Ritma' },
  { text: 'Cada hábito concluído hoje reduz o peso das decisões de amanhã.', author: 'Ritma' },
  { text: 'Respire fundo antes de começar; a pressa raramente melhora a direção.', author: 'Ritma' },
  { text: 'A consistência silenciosa sempre deixa marcas mais fortes do que promessas.', author: 'Ritma' },
  { text: 'Se ontem não saiu como queria, hoje é uma página limpa esperando seu primeiro gesto.', author: 'Ritma' },
  { text: 'Planejar o futuro é um ato de cuidado com a pessoa que você será amanhã.', author: 'Ritma' },
  { text: 'Escrever seus pensamentos organiza a mente e devolve leveza ao dia.', author: 'Ritma' },
  { text: 'Seu ambiente ajuda seu ritmo quando as boas escolhas ficam mais fáceis.', author: 'Ritma' },
  { text: 'Celebre pequenos avanços: o cérebro repete aquilo que reconhece como bom.', author: 'Ritma' },
  { text: 'Menos ruído, mais intenção. Esse é o segredo de um dia bem vivido.', author: 'Ritma' },
  { text: 'A força de uma rotina está em sustentar você também nos dias nublados.', author: 'Ritma' },
  { text: 'O tempo passa de qualquer jeito; que passe levando você na direção certa.', author: 'Ritma' },
  { text: 'Aprender algo novo todos os dias mantém o horizonte sempre aberto.', author: 'Ritma' },
  { text: 'Gentileza consigo mesmo não é indulgência — é combustível para continuar.', author: 'Ritma' },
  { text: 'Honre o compromisso mais simples de hoje e deixe o efeito composto trabalhar.', author: 'Ritma' }
];

