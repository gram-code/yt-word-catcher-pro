import { isNoSpaceLang } from '../config/constants.js';

const YOUTUBE_VIDEO_HOSTS = new Set([
  'youtu.be',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
]);

const CJK_GAP_RE = /([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu;

export class DOM {
  static el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  static icons = {
    book: 'M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z',
  };

  static svg(paths, viewBox = '0 0 24 24', size = 26) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.style.width = `${size}px`;
    svg.style.height = `${size}px`;
    svg.style.display = 'block';
    const pathList = Array.isArray(paths) ? paths : [paths];
    pathList.forEach(d => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'currentColor');
      svg.appendChild(path);
    });
    return svg;
  }

  static escapeRegex(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  static escapeHtml(str) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return String(str || '').replace(/[&<>"']/g, m => map[m]);
  }

  static parseSafeHttpUrl(raw) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw.replace(/[\t\r\n]+/g, '').trim();
    if (!cleaned) return '';
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {}
    return '';
  }

  static parseSafeVideoUrl(raw) {
    const safe = this.parseSafeHttpUrl(raw);
    if (!safe) return '';
    try {
      const parsed = new URL(safe);
      if (parsed.protocol === 'https:' && YOUTUBE_VIDEO_HOSTS.has(parsed.hostname.toLowerCase())) {
        return parsed.href;
      }
    } catch {}
    return '';
  }

  static normalizeQuery(text, lang) {
    let out = String(text || '').replace(/\s+/g, ' ').trim();
    if (isNoSpaceLang(lang)) {
      // Collapse artificial spaces introduced across caption line breaks or segments between CJK glyphs.
      let prev;
      do {
        prev = out;
        out = out.replace(CJK_GAP_RE, '$1$2');
      } while (out !== prev);
    }
    return out;
  }

  static joinLines(lines, lang) {
    const sep = isNoSpaceLang(lang) ? '' : ' ';
    return (Array.isArray(lines) ? lines : []).filter(Boolean).join(sep).trim();
  }

  // Cache Intl.Segmenter instances per CJK language to avoid repeated allocation.
  static _segmenters = new Map();

  static _tokenizeLatin(text) {
    const re = /[\p{L}\p{N}\p{M}][\p{L}\p{N}\p{M}'’\-]*|[^\p{L}\p{N}\p{M}]+/gu;
    return Array.from(text.matchAll(re)).map(m => m[0]);
  }

  static tokenize(text, lang) {
    const cjkLangs = ['ja', 'zh', 'ko'];
    if (cjkLangs.includes(lang) && typeof Intl !== 'undefined' && Intl.Segmenter) {
      let seg = this._segmenters.get(lang);
      if (!seg) {
        try {
          seg = new Intl.Segmenter(lang, { granularity: 'word' });
          this._segmenters.set(lang, seg);
        } catch {
          return this._tokenizeLatin(text);
        }
      }
      try {
        return Array.from(seg.segment(text)).map(s => s.segment);
      } catch {
        return this._tokenizeLatin(text);
      }
    }
    return this._tokenizeLatin(text);
  }

  static snapSelectionToTokens(box, sel) {
    try {
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (range.collapsed) return;
      const inside = n => n === box || box.contains(n);
      if (!inside(range.startContainer) || !inside(range.endContainer)) return;

      const tokenIndex = node => {
        let cur = node;
        while (cur && cur.parentNode !== box) cur = cur.parentNode;
        if (!cur) return -1;
        let i = 0, n = box.firstChild;
        while (n && n !== cur) { i++; n = n.nextSibling; }
        return n ? i : -1;
      };

      const edge = (node, offset, isStart) => {
        if (node === box) return Math.min(offset, box.childNodes.length);
        const t = tokenIndex(node);
        if (t < 0) return isStart ? 0 : box.childNodes.length;
        const atStart = offset === 0;
        const atEnd = node.nodeType === Node.TEXT_NODE
          ? offset >= node.data.length
          : offset >= node.childNodes.length;
        if (isStart) return atEnd ? t + 1 : t;
        return atStart ? t : t + 1;
      };

      const minIdx = box.firstChild && box.firstChild.classList && box.firstChild.classList.contains('ywc-hl-layer') ? 1 : 0;
      const s = Math.max(minIdx, edge(range.startContainer, range.startOffset, true));
      let e = edge(range.endContainer, range.endOffset, false);
      if (s < minIdx || e < minIdx) return;
      if (e <= s) e = Math.min(s + 1, box.childNodes.length);
      if (e <= s) return;
      sel.setBaseAndExtent(box, s, box, e);
    } catch {}
  }

  static formatAnkiContext(ctx, word) {
    if (!ctx) return '';
    if (!word || !word.trim()) return this.escapeHtml(ctx);
    const escaped = this.escapeRegex(word.trim());
    const parts = ctx.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map(part => {
      if (part.toLowerCase() === word.trim().toLowerCase()) {
        return `<b>${this.escapeHtml(part)}</b>`;
      }
      return this.escapeHtml(part);
    }).join('');
  }

  static safeHighlight(container, text, word) {
    container.textContent = '';
    if (!text || !word || !word.trim()) return;
    const escaped = this.escapeRegex(word.trim());
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    parts.forEach(part => {
      if (part.toLowerCase() === word.trim().toLowerCase()) {
        container.appendChild(DOM.el('b', null, part));
      } else if (part) {
        container.appendChild(document.createTextNode(part));
      }
    });
  }

  static today() {
    return new Date().toISOString().slice(0, 10);
  }
}
