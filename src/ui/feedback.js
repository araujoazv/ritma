import { escapeHtml, hexToRgba, isReducedMotion, pushModalFocus, popModalFocus } from '../utils.js';

let toastTimer = null;

export function showToast(text, accent = '#A3E635') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  clearTimeout(toastTimer);
  container.innerHTML = `
    <div class="toast-in pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full shadow-2xl border text-xs sm:text-sm font-semibold whitespace-nowrap max-w-[92vw]"
         style="background: #14171d; color: #f5f7fa; border-color: ${hexToRgba(accent, 0.5)}; box-shadow: 0 14px 36px rgba(0,0,0,0.45);">
      <span class="w-2.5 h-2.5 rounded-full shrink-0" aria-hidden="true" style="background: ${accent}; box-shadow: 0 0 10px ${accent};"></span>
      <span class="truncate">${escapeHtml(text)}</span>
    </div>
  `;
  toastTimer = setTimeout(() => { container.innerHTML = ''; }, 3400);
}

// Confetti celebration (honors prefers-reduced-motion)
let confettiParticles = [];
let confettiAnimId = null;

export function initConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const resize = () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  };
  window.addEventListener('resize', resize);
  resize();
}

export function launchConfetti(originX, originY, big = false, accentColor = null) {
  if (isReducedMotion()) return;
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const colors = accentColor
    ? [accentColor, '#FFFFFF', '#FACC48', '#A3E635']
    : ['#FACC48', '#B197FC', '#FF7A45', '#FF6B9D', '#A3E635', '#34D399', '#38BDF8'];
  const count = big ? 95 : 26;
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
      decay: big ? 0.012 + Math.random() * 0.008 : 0.025 + Math.random() * 0.015,
      shape: Math.random() > 0.4 ? 'rect' : 'circle'
    });
  }
  if (!confettiAnimId) animateConfetti();
}

function animateConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) { confettiAnimId = null; return; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  confettiParticles = confettiParticles.filter((p) => p.life > 0);
  for (const p of confettiParticles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.22;
    p.vx *= 0.985;
    p.rot += p.vrot;
    p.life -= p.decay;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
    else { ctx.beginPath(); ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  if (confettiParticles.length > 0) confettiAnimId = requestAnimationFrame(animateConfetti);
  else confettiAnimId = null;
}

// Accessible confirmation modal for destructive actions
let confirmResolver = null;

export function confirmAction({ title = 'Confirmar exclusão', message = 'Esta ação não pode ser desfeita.', confirmLabel = 'Excluir', cancelLabel = 'Cancelar' }) {
  const modal = document.getElementById('confirm-modal');
  const body = document.getElementById('confirm-modal-body');
  if (!modal || !body) return Promise.resolve(false);

  return new Promise((resolve) => {
    confirmResolver = resolve;
    body.innerHTML = `
      <div class="space-y-4">
        <div>
          <h3 id="confirm-modal-title" class="text-lg font-extrabold tracking-tight">${escapeHtml(title)}</h3>
          <p class="text-sm mt-1.5 leading-relaxed" style="color: var(--hl-text-muted);">${escapeHtml(message)}</p>
        </div>
        <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
          <button type="button" id="confirm-cancel-btn" class="liquid-btn">${escapeHtml(cancelLabel)}</button>
          <button type="button" id="confirm-ok-btn" class="liquid-btn-danger font-extrabold">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    pushModalFocus(modal);

    const finish = (ans) => {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      popModalFocus(modal);
      const r = confirmResolver;
      confirmResolver = null;
      if (r) r(ans);
    };

    body.querySelector('#confirm-cancel-btn').addEventListener('click', () => finish(false));
    body.querySelector('#confirm-ok-btn').addEventListener('click', () => finish(true));
    modal.onclick = (e) => { if (e.target === modal) finish(false); };
  });
}

export function dismissConfirmModalIfOpen() {
  if (!confirmResolver) return false;
  const modal = document.getElementById('confirm-modal');
  if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); popModalFocus(modal); }
  const r = confirmResolver;
  confirmResolver = null;
  r(false);
  return true;
}

// Reminder scheduler (fires in-app toast + browser Notification if permitted)
let reminderTimer = null;
const firedKeys = new Set();

export function startReminderLoop(getReminders) {
  if (reminderTimer) clearInterval(reminderTimer);
  const tick = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const hm = `${hh}:${mm}`;
    const dow = now.getDay();
    const dayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    const list = getReminders() || [];
    for (const r of list) {
      if (!r.active || r.time !== hm) continue;
      if (Array.isArray(r.days) && !r.days.includes(dow)) continue;
      const fireId = `${r.id}|${dayKey}|${hm}`;
      if (firedKeys.has(fireId)) continue;
      firedKeys.add(fireId);
      showToast(`Lembrete: ${r.title}`, '#FACC48');
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('Ritma · Lembrete', { body: r.title, icon: '/icon-192.png' }); } catch { /* ignore */ }
      }
    }
  };
  tick();
  reminderTimer = setInterval(tick, 30000);
}
