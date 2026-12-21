# Ritma — Rastreador de Hábitos

Rastreador de hábitos PWA com cartões interativos, efeito de onda líquida em hábitos de contagem, sequências (*streaks*), timer de foco, mural anual com animação de replay, insights, modo claro/escuro e dock flutuante *liquid glass* com pílula deslizante com física de mola.

**App ao vivo:** https://meu-ritma.cloud.run

## Recursos
- **Hoje:** grade de cartões com preenchimento animado, onda líquida para hábitos de contagem, mini-barra semanal, timer de foco, confete em dias perfeitos e sistema de XP/níveis.
- **Hábitos:** lista responsiva com histórico de 7 dias, barra de atividade anual e criador/editor com prévia ao vivo.
- **Ano:** mural anual estilo heatmap com botão **Reproduzir ano** e marcos de conquistas.
- **Insights:** taxa de conclusão, tendência histórica, desempenho por dia da semana e destaques automáticos.
- **PWA & Nuvem:** instalável na tela inicial do celular (iPhone e Android) com login via Google (Firebase Auth) e sincronização em tempo real (Firestore).

## Desenvolvimento local

Copie o arquivo de exemplo e preencha com as credenciais do seu projeto Firebase (o arquivo real é ignorado pelo Git):

```bash
cp firebase-applet-config.example.json firebase-applet-config.json
npm install
npm run dev
```

Para build de produção e servidor Node.js:

```bash
npm run build
npm start
```
