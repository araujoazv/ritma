/*
 * Web optical engine approximating Apple's iOS 26 Liquid Glass (`UIGlassEffect` / `UIGlassContainerEffect`).
 *
 * `expo-glass-effect` only renders native Liquid Glass inside React Native / Expo iOS 26+ builds and is a no-op
 * in standard web browsers. Here we synthesize physically inspired Snell-Descartes convex squircle displacement
 * maps on offscreen canvases (zero external assets, neutral interior so text/content never wobbles) paired with
 * subtle diagonal specular sheen pointer tracking.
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
let filtersInitialized = false;

function buildCapsuleDisplacementMap(width, height, bezelW, ior = 1.5) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const data = img.data;

  const squircleHeight = (u) => Math.pow(Math.max(0, 1 - Math.pow(1 - u, 4)), 0.25);

  // Precompute normalized Snell-Descartes deflection profile across bezel depth [0..1]
  const samples = 128;
  const rawProfile = new Float32Array(samples);
  let maxDisp = 0;
  for (let i = 0; i < samples; i++) {
    const t = Math.max(0.001, Math.min(0.999, i / (samples - 1)));
    const h1 = squircleHeight(Math.max(0.001, t - 0.002));
    const h2 = squircleHeight(Math.min(0.999, t + 0.002));
    const slope = (h2 - h1) / 0.004;
    const theta1 = Math.atan(slope);
    const theta2 = Math.asin(Math.min(0.99, Math.sin(theta1) / ior));
    const rawDisp = Math.tan(theta1 - theta2) * (0.35 + squircleHeight(t));
    rawProfile[i] = rawDisp;
    if (Math.abs(rawDisp) > maxDisp) maxDisp = Math.abs(rawDisp);
  }
  const invMax = maxDisp > 0 ? 1 / maxDisp : 0;

  const halfW = width / 2;
  const halfH = height / 2;
  const R = halfH;
  const halfStraight = Math.max(0, halfW - R);

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - halfH;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - halfW;
      const cx = Math.max(-halfStraight, Math.min(halfStraight, px));
      const vx = px - cx;
      const vy = py;
      const distFromSpine = Math.hypot(vx, vy);
      const d = R - distFromSpine;
      const offset = (y * width + x) * 4;

      if (d <= 0 || d >= bezelW || distFromSpine < 0.001) {
        data[offset] = 128;
        data[offset + 1] = 128;
        data[offset + 2] = 128;
        data[offset + 3] = 255;
        continue;
      }

      const t = d / bezelW;
      const idx = Math.max(0, Math.min(samples - 1, Math.round(t * (samples - 1))));
      const edgeRamp = Math.min(1, t / 0.18);
      const innerRamp = Math.pow(1 - t, 1.35);
      const normDisp = rawProfile[idx] * invMax * edgeRamp * innerRamp;
      const nx = -vx / distFromSpine;
      const ny = -vy / distFromSpine;

      data[offset] = Math.max(0, Math.min(255, Math.round(128 + nx * normDisp * 127)));
      data[offset + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * normDisp * 127)));
      data[offset + 2] = 128;
      data[offset + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export function initAppleGlassFilters() {
  if (filtersInitialized || typeof document === 'undefined') return;
  const pillImg = document.getElementById('apple-glass-pill-img');
  const loupeImg = document.getElementById('apple-glass-loupe-img');
  if (!pillImg || !loupeImg) return;

  try {
    const pillUrl = buildCapsuleDisplacementMap(320, 64, 10, 1.5);
    const loupeUrl = buildCapsuleDisplacementMap(180, 56, 10, 1.5);
    if (pillUrl) {
      pillImg.setAttribute('href', pillUrl);
      pillImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', pillUrl);
    }
    if (loupeUrl) {
      loupeImg.setAttribute('href', loupeUrl);
      loupeImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', loupeUrl);
    }
    filtersInitialized = true;
  } catch {
    // Graceful fallback to CSS backdrop-filter if canvas generation is blocked
  }
}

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
