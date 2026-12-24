/*
 * Web optical equivalent of Expo's `expo-glass-effect` (iOS 26+ native UIGlassEffect / UIGlassContainerEffect).
 *
 * `expo-glass-effect` only renders native Liquid Glass inside React Native / Expo iOS 26+ builds and is a no-op
 * in standard web browsers. This module provides the interactive Web counterpart matching the same model:
 *   - GlassContainer grouping (`data-glass-container="true"`)
 *   - Material styles (`data-glass-style="regular" | "clear"`)
 *   - Interactive caustic pointer bloom & spring press feedback (`data-glass-interactive` + buttons/bars)
 *   - Accessible `hl-reduce-transparency` and `prefers-reduced-motion` bypass
 */
import { isReducedMotion } from '../utils.js';

const INTERACTIVE_SELECTOR = [
  '[data-glass-interactive]',
  '.liquid-btn',
  '.liquid-btn-primary',
  '.liquid-btn-lime',
  '.liquid-btn-icon',
  '.liquid-btn-danger',
  '.liquid-chip',
  '.liquid-circle-btn',
  '.liquid-segment',
  '.liquid-status-pill'
].join(', ');

let glassBound = false;

function isGlassEffectsDisabled() {
  return isReducedMotion() || document.body.classList.contains('hl-reduce-transparency');
}

function setPointerCoords(el, clientX, clientY) {
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
  const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
  el.style.setProperty('--glass-x', `${x.toFixed(1)}px`);
  el.style.setProperty('--glass-y', `${y.toFixed(1)}px`);
}

export function bindGlassInteractions() {
  if (glassBound) return;
  glassBound = true;

  let activeHot = null;
  let activePressed = null;

  const clearHot = (el) => {
    if (!el) return;
    el.classList.remove('is-glass-hot');
    if (el === activeHot) activeHot = null;
  };

  const clearPressed = (el) => {
    if (!el) return;
    el.classList.remove('is-glass-pressed');
    if (el === activePressed) activePressed = null;
  };

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || isGlassEffectsDisabled()) {
      clearHot(activeHot);
      return;
    }
    const target = e.target?.closest?.(INTERACTIVE_SELECTOR) || null;
    if (target !== activeHot) {
      clearHot(activeHot);
      activeHot = target;
      if (activeHot) activeHot.classList.add('is-glass-hot');
    }
    if (activeHot) setPointerCoords(activeHot, e.clientX, e.clientY);
  }, { passive: true });

  document.addEventListener('pointerdown', (e) => {
    if (isGlassEffectsDisabled()) return;
    const target = e.target?.closest?.(INTERACTIVE_SELECTOR) || null;
    if (!target) return;
    setPointerCoords(target, e.clientX, e.clientY);
    target.classList.add('is-glass-hot', 'is-glass-pressed');
    activeHot = target;
    activePressed = target;
  }, { passive: true });

  const releasePressed = () => {
    if (activePressed) {
      const prev = activePressed;
      setTimeout(() => clearPressed(prev), 90);
      activePressed = null;
    }
  };

  document.addEventListener('pointerup', releasePressed, { passive: true });
  document.addEventListener('pointercancel', () => {
    clearPressed(activePressed);
    clearHot(activeHot);
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    if (!activeHot) return;
    if (e.relatedTarget && activeHot.contains(e.relatedTarget)) return;
    if (e.target === activeHot || activeHot.contains(e.target)) {
      clearHot(activeHot);
    }
  }, { passive: true });
}
