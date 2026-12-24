import { iconSvg } from '../icons.js';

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
      <span class="liquid-segment-pill" aria-hidden="true"></span>
      ${btns}
    </div>
  `;
}

export function bindSegmentedBar(container, id, onChange) {
  const bar = container.querySelector(`#${id}`);
  if (!bar) return;

  const positionPill = (animate) => {
    const pill = bar.querySelector('.liquid-segment-pill');
    const activeBtn = bar.querySelector('.liquid-segment-btn.is-active');
    if (!pill || !activeBtn) return;
    if (!animate) pill.classList.remove('is-ready');
    pill.style.width = `${activeBtn.offsetWidth}px`;
    pill.style.height = `${activeBtn.offsetHeight}px`;
    pill.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
    if (!animate) {
      pill.style.opacity = '1';
      requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add('is-ready')));
    } else {
      pill.classList.add('is-ready');
    }
  };

  positionPill(false);

  const buttons = Array.from(bar.querySelectorAll('.liquid-segment-btn'));
  buttons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const nextId = btn.dataset.segId;
      buttons.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
      positionPill(true);
      onChange(nextId);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[nextIdx].focus();
      buttons[nextIdx].click();
    });
  });

  bar.dataset.segBound = '1';
}

export function refreshAllSegmentPills() {
  document.querySelectorAll('.liquid-segment').forEach((bar) => {
    const pill = bar.querySelector('.liquid-segment-pill');
    const activeBtn = bar.querySelector('.liquid-segment-btn.is-active');
    if (!pill || !activeBtn) return;
    pill.style.width = `${activeBtn.offsetWidth}px`;
    pill.style.height = `${activeBtn.offsetHeight}px`;
    pill.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
    pill.classList.add('is-ready');
  });
}
