import { iconSvg } from '../icons.js';
import { isReducedMotion } from '../utils.js';

// Remember last pill rect per segmented bar so switching sub-tabs across re-renders glides smoothly
const prevSegmentGeom = new Map();

export function renderSegmentedBar(id, items, activeId, ariaLabel = 'Subnavegação') {
  const btns = items.map((item) => {
    const active = item.id === activeId;
    return `
      <button type="button"
        role="tab"
        data-seg-id="${item.id}"
        aria-selected="${active ? 'true' : 'false'}"
        tabindex="${active ? '0' : '-1'}"
        class="liquid-segment-btn ${active ? 'is-active' : ''}">
        ${item.icon ? iconSvg(item.icon, 'w-3.5 h-3.5 shrink-0') : ''}
        <span>${item.label}</span>
      </button>
    `;
  }).join('');

  return `
    <div id="${id}" class="liquid-segment" role="tablist" aria-label="${ariaLabel}" data-glass-container="true" data-glass-style="regular" data-glass-interactive="true">
      <span class="liquid-segment-refract" aria-hidden="true"></span>
      <span class="liquid-segment-backdrop" aria-hidden="true"></span>
      <span class="liquid-segment-caustic" aria-hidden="true"></span>
      <span class="liquid-segment-pill" aria-hidden="true"></span>
      ${btns}
    </div>
  `;
}

export function bindSegmentedBar(container, id, onChange) {
  const bar = container.querySelector(`#${id}`);
  if (!bar) return;

  const pill = bar.querySelector('.liquid-segment-pill');
  const getButtons = () => Array.from(bar.querySelectorAll('.liquid-segment-btn'));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  let morphTimer = null;

  const snapPillToBtn = (btn, animate = true) => {
    if (!pill || !btn) return;
    if (!animate) pill.classList.remove('is-ready');
    pill.style.width = `${btn.offsetWidth}px`;
    pill.style.height = `${btn.offsetHeight}px`;
    pill.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
    if (!animate) {
      pill.style.opacity = '1';
      requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add('is-ready')));
    } else {
      pill.classList.add('is-ready');
    }
  };

  // Seamless spring glide across re-renders using previous geometry
  const activeBtn = bar.querySelector('.liquid-segment-btn.is-active');
  const saved = prevSegmentGeom.get(id);
  if (pill && activeBtn) {
    const moved = saved && (
      Math.abs(saved.left - activeBtn.offsetLeft) > 1 ||
      Math.abs(saved.width - activeBtn.offsetWidth) > 1
    );
    if (moved && !isReducedMotion()) {
      pill.classList.remove('is-ready');
      pill.style.width = `${saved.width}px`;
      pill.style.height = `${saved.height}px`;
      pill.style.transform = `translate3d(${saved.left}px, ${saved.top}px, 0)`;
      pill.style.opacity = '1';
      void pill.offsetWidth;
      requestAnimationFrame(() => {
        pill.classList.add('is-ready', 'is-morphing');
        pill.style.width = `${activeBtn.offsetWidth}px`;
        pill.style.height = `${activeBtn.offsetHeight}px`;
        pill.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
        if (morphTimer) clearTimeout(morphTimer);
        morphTimer = setTimeout(() => {
          pill.classList.remove('is-morphing');
          morphTimer = null;
        }, 280);
      });
    } else {
      snapPillToBtn(activeBtn, false);
    }
    prevSegmentGeom.set(id, {
      left: activeBtn.offsetLeft,
      top: activeBtn.offsetTop,
      width: activeBtn.offsetWidth,
      height: activeBtn.offsetHeight
    });
  }

  // Dock-matching hover lensing + draggable Liquid Glass loupe scrubbing
  let rafId = null;
  let lastPointer = null;
  let activePointerId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let vx = 0;
  let isScrubbing = false;
  let suppressClick = false;
  let hoveredBtn = null;
  let lastLoupeGeom = null;

  const applyProximity = (x, maxGain = 0.10, maxLift = 2.5) => {
    const rect = bar.getBoundingClientRect();
    const sigma2 = 2 * 56 * 56;
    for (const btn of getButtons()) {
      const bRect = btn.getBoundingClientRect();
      const center = bRect.left + bRect.width / 2 - rect.left;
      const dist = x - center;
      const influence = Math.exp(-(dist * dist) / sigma2);
      btn.style.setProperty('--lens-scale', (1 + influence * maxGain).toFixed(3));
      btn.style.setProperty('--lens-lift', `${(-influence * maxLift).toFixed(2)}px`);
    }
  };

  const resetLens = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    lastPointer = null;
    bar.style.setProperty('--lens-active', '0');
    for (const btn of getButtons()) {
      btn.style.setProperty('--lens-scale', '1');
      btn.style.setProperty('--lens-lift', '0px');
    }
  };

  const applyHoverLens = () => {
    rafId = null;
    if (!lastPointer || isReducedMotion() || isScrubbing) return;
    const rect = bar.getBoundingClientRect();
    const x = clamp(lastPointer.clientX - rect.left, 0, rect.width);
    const y = clamp(lastPointer.clientY - rect.top, 0, rect.height);
    bar.style.setProperty('--lens-x', `${x.toFixed(1)}px`);
    bar.style.setProperty('--lens-y', `${y.toFixed(1)}px`);
    bar.style.setProperty('--lens-active', '1');
    applyProximity(x, 0.10, 2.5);
  };

  const findNearestBtn = (localX) => {
    const rect = bar.getBoundingClientRect();
    let best = null;
    let bestDist = Infinity;
    for (const btn of getButtons()) {
      const bRect = btn.getBoundingClientRect();
      const center = bRect.left + bRect.width / 2 - rect.left;
      const d = Math.abs(localX - center);
      if (d < bestDist) {
        bestDist = d;
        best = btn;
      }
    }
    return best;
  };

  const updateScrubPosition = (clientX, clientY) => {
    if (!pill) return;
    const rect = bar.getBoundingClientRect();
    if (!rect.width) return;

    const pad = 12;
    const localX = clamp(clientX - rect.left, pad, rect.width - pad);
    const localY = clamp(clientY - rect.top, 0, rect.height);
    const nearest = findNearestBtn(localX);
    if (!nearest) return;

    if (nearest !== hoveredBtn) {
      if (hoveredBtn) hoveredBtn.classList.remove('is-scrub-target');
      nearest.classList.add('is-scrub-target');
      hoveredBtn = nearest;
    }

    const lensW = nearest.offsetWidth + 10;
    const lensH = nearest.offsetHeight + 8;
    const pillLeft = clamp(localX - lensW / 2, 4, Math.max(4, rect.width - lensW - 4));
    const pillTop = nearest.offsetTop - 4;

    const reduced = isReducedMotion();
    const sx = reduced ? 1 : 1 + Math.min(0.11, Math.abs(vx) * 0.018);
    const sy = reduced ? 1 : 1 - Math.min(0.05, Math.abs(vx) * 0.008);

    pill.style.width = `${lensW}px`;
    pill.style.height = `${lensH}px`;
    pill.style.transform = `translate3d(${pillLeft.toFixed(1)}px, ${pillTop.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    lastLoupeGeom = { left: pillLeft, top: pillTop, width: lensW, height: lensH };

    if (!reduced) {
      bar.style.setProperty('--lens-x', `${localX.toFixed(1)}px`);
      bar.style.setProperty('--lens-y', `${localY.toFixed(1)}px`);
      bar.style.setProperty('--lens-active', '1');
      applyProximity(localX, 0.12, 0);
    }
  };

  const finishScrub = (commit) => {
    const wasScrubbing = isScrubbing;
    const targetBtn = hoveredBtn;
    const targetId = targetBtn?.dataset?.segId || null;
    const currentActiveId = bar.querySelector('.liquid-segment-btn.is-active')?.dataset?.segId || null;
    const pid = activePointerId;

    if (pid !== null) {
      try {
        if (bar.hasPointerCapture && bar.hasPointerCapture(pid)) {
          bar.releasePointerCapture(pid);
        }
      } catch {
        // ignore release error
      }
    }

    activePointerId = null;
    isScrubbing = false;
    vx = 0;

    if (wasScrubbing) {
      bar.classList.remove('is-scrubbing');
      if (pill) pill.classList.remove('is-scrubbing');
      for (const b of getButtons()) b.classList.remove('is-scrub-target');
      hoveredBtn = null;
      resetLens();

      if (commit && targetId && targetId !== currentActiveId) {
        if (lastLoupeGeom) prevSegmentGeom.set(id, lastLoupeGeom);
        onChange(targetId);
      } else {
        const cur = bar.querySelector('.liquid-segment-btn.is-active');
        if (cur) snapPillToBtn(cur, true);
      }
      lastLoupeGeom = null;
      setTimeout(() => { suppressClick = false; }, 60);
    } else {
      resetLens();
    }
  };

  bar.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const originBtn = e.target.closest('.liquid-segment-btn');
    if (!originBtn) return;

    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastTime = performance.now();
    vx = 0;
    isScrubbing = false;
    hoveredBtn = originBtn;
    lastLoupeGeom = null;

    if (!isReducedMotion() && e.pointerType === 'touch') {
      const rect = bar.getBoundingClientRect();
      bar.style.setProperty('--lens-x', `${clamp(e.clientX - rect.left, 0, rect.width).toFixed(1)}px`);
      bar.style.setProperty('--lens-y', `${clamp(e.clientY - rect.top, 0, rect.height).toFixed(1)}px`);
      bar.style.setProperty('--lens-active', '1');
    }
  });

  bar.addEventListener('pointermove', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      const now = performance.now();
      const dt = Math.max(8, now - lastTime);
      const dx = e.clientX - lastX;
      vx = vx * 0.65 + (dx / dt) * 16 * 0.35;
      lastX = e.clientX;
      lastTime = now;

      if (!isScrubbing && Math.hypot(e.clientX - startX, e.clientY - startY) >= 4) {
        isScrubbing = true;
        suppressClick = true;
        if (morphTimer) { clearTimeout(morphTimer); morphTimer = null; }
        bar.classList.add('is-scrubbing');
        if (pill) {
          pill.classList.remove('is-morphing');
          pill.classList.add('is-ready', 'is-scrubbing');
        }
        try {
          bar.setPointerCapture(e.pointerId);
        } catch {
          // ignore capture error
        }
      }

      if (isScrubbing) {
        e.preventDefault();
        updateScrubPosition(e.clientX, e.clientY);
      }
      return;
    }

    if (e.pointerType === 'touch' || isReducedMotion()) return;
    lastPointer = { clientX: e.clientX, clientY: e.clientY };
    if (!rafId) rafId = requestAnimationFrame(applyHoverLens);
  });

  bar.addEventListener('pointerup', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      finishScrub(true);
    } else if (e.pointerType === 'touch') {
      resetLens();
    }
  });

  bar.addEventListener('pointercancel', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      finishScrub(false);
    } else {
      resetLens();
    }
  });

  bar.addEventListener('pointerleave', () => {
    if (!isScrubbing) resetLens();
  });

  const buttons = getButtons();
  buttons.forEach((btn, idx) => {
    btn.addEventListener('click', (e) => {
      if (suppressClick) {
        e.preventDefault();
        return;
      }
      const nextId = btn.dataset.segId;
      const curActive = bar.querySelector('.liquid-segment-btn.is-active');
      if (curActive) {
        prevSegmentGeom.set(id, {
          left: curActive.offsetLeft,
          top: curActive.offsetTop,
          width: curActive.offsetWidth,
          height: curActive.offsetHeight
        });
      }
      if (curActive === btn) return;

      buttons.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
      snapPillToBtn(btn, true);
      onChange(nextId);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[nextIdx].focus({ preventScroll: true });
      buttons[nextIdx].click();
    });
  });

  bar.dataset.segBound = '1';
}

export function refreshAllSegmentPills() {
  document.querySelectorAll('.liquid-segment').forEach((bar) => {
    if (bar.classList.contains('is-scrubbing')) return;
    const pill = bar.querySelector('.liquid-segment-pill');
    const activeBtn = bar.querySelector('.liquid-segment-btn.is-active');
    if (!pill || !activeBtn) return;
    pill.style.width = `${activeBtn.offsetWidth}px`;
    pill.style.height = `${activeBtn.offsetHeight}px`;
    pill.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
    pill.classList.add('is-ready');
    if (bar.id) {
      prevSegmentGeom.set(bar.id, {
        left: activeBtn.offsetLeft,
        top: activeBtn.offsetTop,
        width: activeBtn.offsetWidth,
        height: activeBtn.offsetHeight
      });
    }
  });
}
