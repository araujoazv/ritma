# Ritma — Hábitos, Metas, Finanças e Memórias

Planner pessoal e rastreador de hábitos PWA com estética **Liquid Glass** (dock flutuante com pílula deslizante com física de mola, barras segmentadas e botões translúcidos), unificando as funções do **Ritma** e do **Lume** em uma arquitetura web leve e **sem etapa de build** (HTML/CSS/JS ES modules + servidor Node nativo sem dependências).

**App ao vivo:** https://meu-ritma.cloud.run

## Navegação e Recursos

- **Hoje** (`Hoje` | `Mensal`)
  - **Hoje:** grade de cartões com preenchimento animado e onda líquida para hábitos de contagem, mini-barra semanal, timer de foco, confete em dias perfeitos, XP/níveis e seção **Ritual do dia** (tarefas/eventos do dia, memória/humor do dia e pulso rápido de saldo e sonho principal).
  - **Mensal:** calendário mensal (`Seg`–`Dom`) com marcadores de hábitos, tarefas/eventos e memórias, painel de detalhes do dia e CRUD completo.
- **Metas** (`Hábitos` | `Sonhos e Metas`) — *hub unificado*
  - **Hábitos:** lista responsiva com histórico de 7 dias, barra anual de 52 semanas, criador/editor com prévia ao vivo e vínculo opcional a um sonho/meta.
  - **Sonhos e Metas:** cartões com anéis de progresso SVG, prazo, hábitos vinculados com sequência ao vivo, mural fixável e botão **Aportar** (com lançamento opcional em Finanças · Poupança 20%).
- **Adição rápida (`+` no dock):** folha central com acesso em 1 toque para Hábito, Meta/Sonho, Transação (R$), Tarefa/Evento, Diário e Memória do dia.
- **Finanças** (`50/30/20` | `Transações` | `Anuais ÷12`)
  - **50/30/20:** KPIs em R$, barras de orçamento para Essenciais (50%), Desejos (30%) e Poupança & Sonhos (20%), renda base editável, tabela acessível e maiores categorias.
  - **Transações:** busca ao vivo, filtros por tipo e grupo 50/30/20, ícones direcionais e exportação CSV.
  - **Anuais ÷12:** contas anuais (IPVA, seguro, etc.) com cálculo automático de provisão mensal (`÷12`), botão **Reservar mês** e controle de pagamento.
- **Jornada** (`Plano` | `Diário` | `Memórias` | `Insights`)
  - **Plano:** bento do ano (lema, palavra do ano, contagem regressiva e progresso geral), mural de sonhos, mural anual heatmap do Ritma com **Reproduzir ano** e marcos de conquistas.
  - **Diário:** entradas com 6 humores em ícones SVG (sem emojis), busca e tags.
  - **Memórias:** uma memória por dia com foto comprimida automaticamente, calendário visual e galeria com lightbox.
  - **Insights:** taxa de conclusão, tendência histórica, dias da semana, desempenho por hábito, humor predominante e taxa de poupança do mês.
- **Recursos transversais:** Lembretes com notificações do navegador, Timer de Foco, tema **Escuro / Claro / Sistema**, **Reduzir transparência**, respeito a **Reduzir movimento**, atalhos de teclado (`←`/`→`, `1`–`9`, `T`, `N`, `Esc`), exportação completa em **JSON** e **CSV**, confirmações antes de excluir e sincronização em tempo real com **Firebase Auth (Google)** + **Firestore (`ritma-db`)**.

## Desenvolvimento local

```bash
cp firebase-applet-config.example.json firebase-applet-config.json
npm run check
node server.js   # http://localhost:8080
```
