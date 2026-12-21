import { THEMES, toHtmlLang } from '../config/constants.js';
import { DOM } from '../utils/dom.js';

export class SubtitleOverlay {
  constructor(config) {
    this.config = config;
    this.container = DOM.el('div', 'ywc-sub-container');
    this.box = DOM.el('div', 'ywc-sub-box');
    this.container.appendChild(this.box);
    this.hlLayer = DOM.el('div', 'ywc-hl-layer');
    this.box.appendChild(this.hlLayer);
    this.currentText = '';
    this.applyStyles(config);
    ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach(t => {
      this.container.addEventListener(t, e => e.stopPropagation());
    });
  }

  setTheme(theme) {
    this.container.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
  }

  applyStyles(cfg) {
    this.config = cfg;
    const th = Object.hasOwn(THEMES, cfg.theme) ? THEMES[cfg.theme] : THEMES.youtube;
    this.setTheme(cfg.theme);
    this.box.lang = toHtmlLang(cfg.studyLang);
    this.box.style.fontSize = `${cfg.fontSize}px`;
    this.box.style.fontFamily = cfg.fontFamily;
    this.box.style.background = `rgba(${th.subRgb}, ${cfg.bgOpacity / 100})`;
    this.box.style.color = th.subFg;
    this.container.style.bottom = `${cfg.bottomOffset}px`;
  }

  highlightSelection(sel) {
    this.clearHighlight();
    try {
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      if (!this.box.contains(range.startContainer) || !this.box.contains(range.endContainer)) return;
      const boxRect = this.box.getBoundingClientRect();
      const rawRects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
      if (!rawRects.length) return;

      const lines = [];
      rawRects.forEach(r => {
        const prev = lines[lines.length - 1];
        if (prev && Math.abs(r.top - prev.top) < 6) {
          prev.left = Math.min(prev.left, r.left);
          prev.right = Math.max(prev.right, r.right);
          prev.top = Math.min(prev.top, r.top);
          prev.bottom = Math.max(prev.bottom, r.bottom);
          prev.width = prev.right - prev.left;
          prev.height = prev.bottom - prev.top;
        } else {
          lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height });
        }
      });

      lines.forEach(r => {
        const d = DOM.el('div', 'ywc-hl');
        const padX = 2, padY = 1;
        d.style.left = `${r.left - boxRect.left - padX}px`;
        d.style.top = `${r.top - boxRect.top - padY}px`;
        d.style.width = `${r.width + (padX * 2)}px`;
        d.style.height = `${r.height + (padY * 2)}px`;
        this.hlLayer.appendChild(d);
      });
    } catch {}
  }

  clearHighlight() { this.hlLayer.textContent = ''; }

  render(lines, isFrozen) {
    if (isFrozen) return;
    const combined = lines.join('\n');
    if (combined === this.currentText) return;
    this.currentText = combined;
    this.box.textContent = '';
    this.box.appendChild(this.hlLayer);
    if (!lines.length) { this.container.style.display = 'none'; return; }

    const IS_WORD = /^[\p{L}\p{N}\p{M}]/u;
    lines.forEach((line, i) => {
      if (i > 0) this.box.appendChild(document.createElement('br'));
      const tokens = DOM.tokenize(line, this.config.studyLang);
      tokens.forEach(token => {
        if (IS_WORD.test(token)) {
          this.box.appendChild(DOM.el('span', 'ywc-w', token));
        } else {
          this.box.appendChild(document.createTextNode(token));
        }
      });
    });
    this.container.style.display = 'block';
  }

  reset() {
    this.currentText = '';
    this.clearHighlight();
    this.box.textContent = '';
    this.box.appendChild(this.hlLayer);
    this.container.style.display = 'none';
  }
}
