import { isNoSpaceLang } from '../config/constants.js';

const YOUTUBE_VIDEO_HOSTS = new Set([
  'youtu.be',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
]);

const CJK_GAP_RE = /([\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\u3001-\u303F\uFF01-\uFF60])\s+([\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\u3001-\u303F\uFF01-\uFF60])/gu;
const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
const HAS_WORD_CHAR_RE = /\p{L}|\p{N}/u;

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

  static _stripSpeakerMarkers(text) {
    return String(text || '').replace(/\s*>{2,}\s*/g, ' ');
  }

  static _collapseCjkSpaces(text) {
    let out = text;
    let prev;
    do {
      prev = out;
      out = out.replace(CJK_GAP_RE, '$1$2');
    } while (out !== prev);
    return out;
  }

  static cleanCaptionLine(text, lang) {
    let out = this._stripSpeakerMarkers(text).replace(/\s+/g, ' ').trim();
    if (out && isNoSpaceLang(lang)) {
      // Collapse artificial spaces introduced across caption line breaks or segments between CJK glyphs.
      out = this._collapseCjkSpaces(out);
    }
    return out;
  }

  static normalizeQuery(text, lang) {
    return this.cleanCaptionLine(text, lang);
  }

  static hasWordChar(text) {
    return HAS_WORD_CHAR_RE.test(String(text || ''));
  }

  static joinLines(lines, lang) {
    const sep = isNoSpaceLang(lang) ? '' : ' ';
    return (Array.isArray(lines) ? lines : []).filter(Boolean).join(sep).trim();
  }

  // Cache Intl.Segmenter instances per CJK language to avoid repeated allocation.
  static _segmenters = new Map();

  static _tokenizeLatin(text) {
    const re = /[\p{L}\p{N}\p{M}]+(?:['’\-][\p{L}\p{N}\p{M}]+)*|[^\p{L}\p{N}\p{M}]+/gu;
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
      if (!sel || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);
      if (range.collapsed) return false;
      const inside = n => Boolean(n) && (n === box || box.contains(n));
      const startInside = inside(range.startContainer);
      const endInside = inside(range.endContainer);
      if (!startInside && !endInside) return false;

      const children = box.childNodes;
      const len = children.length;

      const tokenIndex = node => {
        let cur = node;
        while (cur && cur.parentNode !== box) cur = cur.parentNode;
        if (!cur) return -1;
        for (let i = 0; i < len; i++) {
          if (children[i] === cur) return i;
        }
        return -1;
      };

      const edge = (node, offset, isStart) => {
        if (node === box) return Math.min(offset, len);
        const t = tokenIndex(node);
        if (t < 0) return isStart ? 0 : len;
        const atStart = offset === 0;
        const isText = node.nodeType === 3;
        const nodeLen = isText
          ? (typeof node.data === 'string' ? node.data.length : String(node.textContent || '').length)
          : (node.childNodes ? node.childNodes.length : 0);
        const atEnd = offset >= nodeLen;
        if (isStart) return atEnd ? t + 1 : t;
        return atStart ? t : t + 1;
      };

      const isWordNode = n => Boolean(n && n.nodeType === 1 && n.classList && n.classList.contains('ywc-w'));
      const minIdx = len > 0 && children[0].classList && children[0].classList.contains('ywc-hl-layer') ? 1 : 0;
      let s = startInside ? Math.max(minIdx, edge(range.startContainer, range.startOffset, true)) : minIdx;
      let e = endInside ? Math.min(len, edge(range.endContainer, range.endOffset, false)) : len;
      while (s < e && !isWordNode(children[s])) s++;
      while (e > s && !isWordNode(children[e - 1])) e--;
      if (s >= e) return false;
      sel.setBaseAndExtent(box, s, box, e);
      return true;
    } catch {
      return false;
    }
  }

  static _toLowerLocale(str, lang) {
    try {
      return str.toLocaleLowerCase(lang || 'en');
    } catch {
      return str.toLowerCase();
    }
  }

  static _findHighlightSegments(text, word, lang = '') {
    if (!text) return [];
    const src = String(text).normalize('NFC');
    const rawWord = String(word || '').normalize('NFC').trim();
    if (!rawWord) return [{ text: src, match: false }];

    const wordCps = Array.from(rawWord);
    const spaced = !isNoSpaceLang(lang);
    const needLeftBoundary = spaced && WORD_CHAR_RE.test(wordCps[0]);
    const needRightBoundary = spaced && WORD_CHAR_RE.test(wordCps[wordCps.length - 1]);

    const prevCodePoint = i => {
      if (i <= 0) return '';
      const code = src.charCodeAt(i - 1);
      if (code >= 0xDC00 && code <= 0xDFFF && i >= 2) return src.slice(i - 2, i);
      return src[i - 1];
    };
    const nextCodePoint = i => {
      if (i >= src.length) return '';
      const code = src.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < src.length) return src.slice(i, i + 2);
      return src[i];
    };
    const isBoundaryOk = (idx, end) => {
      if (needLeftBoundary) {
        const left = prevCodePoint(idx);
        if (left && WORD_CHAR_RE.test(left)) return false;
      }
      if (needRightBoundary) {
        const right = nextCodePoint(end);
        if (right && WORD_CHAR_RE.test(right)) return false;
      }
      return true;
    };

    const segments = [];
    let lastPos = 0;

    const lowerWord = this._toLowerLocale(rawWord, lang);
    if (!lowerWord) return [{ text: src, match: false }];

    // Build locale-lowercased text with an exact per-UTF-16-unit offset map back into `src`
    // so length-changing characters (e.g. İ in non-Turkish, ß/ẞ, ligatures, surrogate pairs)
    // never degrade locale-aware matching across the rest of the sentence.
    let lowerSrc = '';
    const origStart = [];
    const origEnd = [];
    for (let i = 0; i < src.length; ) {
      const code = src.charCodeAt(i);
      const step = (code >= 0xD800 && code <= 0xDBFF && i + 1 < src.length) ? 2 : 1;
      const cp = src.slice(i, i + step);
      const low = this._toLowerLocale(cp, lang);
      for (let k = 0; k < low.length; k++) {
        origStart.push(i);
        origEnd.push(i + step);
      }
      lowerSrc += low;
      i += step;
    }

    let searchPos = 0;
    const wLen = lowerWord.length;
    while (searchPos <= lowerSrc.length - wLen) {
      const mStart = lowerSrc.indexOf(lowerWord, searchPos);
      if (mStart < 0) break;
      const mEnd = mStart + wLen;
      const alignedStart = mStart === 0 || origStart[mStart] !== origStart[mStart - 1];
      const alignedEnd = mEnd === lowerSrc.length || origEnd[mEnd - 1] !== origEnd[mEnd];
      if (alignedStart && alignedEnd) {
        const idx = origStart[mStart];
        const end = origEnd[mEnd - 1];
        if (idx >= lastPos && isBoundaryOk(idx, end)) {
          if (idx > lastPos) segments.push({ text: src.slice(lastPos, idx), match: false });
          segments.push({ text: src.slice(idx, end), match: true });
          lastPos = end;
          searchPos = mEnd;
          continue;
        }
      }
      searchPos = mStart + 1;
    }

    if (lastPos < src.length) {
      segments.push({ text: src.slice(lastPos), match: false });
    }
    return segments;
  }

  static formatAnkiContext(ctx, word, lang = '') {
    if (!ctx) return '';
    return this._findHighlightSegments(ctx, word, lang)
      .map(seg => (seg.match ? `<b>${this.escapeHtml(seg.text)}</b>` : this.escapeHtml(seg.text)))
      .join('');
  }

  static safeHighlight(container, text, word, lang = '') {
    container.textContent = '';
    if (!text) return;
    this._findHighlightSegments(text, word, lang).forEach(seg => {
      if (!seg.text) return;
      if (seg.match) {
        container.appendChild(DOM.el('b', null, seg.text));
      } else {
        container.appendChild(document.createTextNode(seg.text));
      }
    });
  }

  static today() {
    return new Date().toISOString().slice(0, 10);
  }
}
