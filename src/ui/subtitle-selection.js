import { DOM } from '../utils/dom.js';

/**
 * Handles pointer drag-selection, word clicks, token snapping, selection
 * highlight syncing, and Escape-to-unfreeze on the subtitle overlay.
 */
export class SubtitleSelectionController {
  constructor({ overlay, isFrozen, isModalOpen, onFreeze, onUnfreeze, onLookup }) {
    this.overlay = overlay;
    this.isFrozen = isFrozen;
    this.isModalOpen = isModalOpen;
    this.onFreeze = onFreeze;
    this.onUnfreeze = onUnfreeze;
    this.onLookup = onLookup;
    this.ac = null;
    this._hlRaf = 0;
    this._downCoords = null;
    this._lastSelTime = 0;
  }

  start() {
    if (this.ac) this.destroy();
    this.ac = new AbortController();
    const { signal } = this.ac;

    this.overlay.container.addEventListener('mousedown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      this._downCoords = { x: e.clientX, y: e.clientY };
      this.overlay.clearHighlight();
      this.onFreeze(true);
    }, { signal });

    // Freeze immediately on touchstart so captions do not advance mid-tap on touchscreens.
    this.overlay.container.addEventListener('touchstart', () => {
      this.overlay.clearHighlight();
      this.onFreeze(true);
    }, { passive: true, signal });

    this.overlay.container.addEventListener('touchcancel', () => {
      if (this.isFrozen() && !this.isModalOpen()) {
        this.overlay.clearHighlight();
        this.onUnfreeze(true);
      }
    }, { passive: true, signal });

    document.addEventListener('selectionchange', () => {
      if (!this.isFrozen() || this._hlRaf) return;
      this._hlRaf = requestAnimationFrame(() => {
        this._hlRaf = 0;
        this.overlay.highlightSelection(window.getSelection());
      });
    }, { signal });

    window.addEventListener('mouseup', e => {
      if (!this._downCoords) return;
      if (e.button !== undefined && e.button !== 0) return;
      const dist = Math.hypot(e.clientX - this._downCoords.x, e.clientY - this._downCoords.y);
      this._downCoords = null;
      const sel = window.getSelection();
      const snapped = DOM.snapSelectionToTokens(this.overlay.box, sel);
      if (!snapped) {
        if (
          sel && !sel.isCollapsed
          && (this.overlay.container.contains(sel.anchorNode) || this.overlay.container.contains(sel.focusNode))
        ) {
          try { sel.removeAllRanges?.(); } catch {}
        }
        this.overlay.clearHighlight();
        // If the user dragged off the subtitle box and released outside without selecting a word, unfreeze.
        if (e.target && !this.overlay.box.contains(e.target)) {
          this.onUnfreeze(true);
        }
        return;
      }
      this.overlay.highlightSelection(sel);
      const selText = sel ? sel.toString().trim() : '';
      // Trigger lookup for drags, double-clicks, AND jittery 1-5px clicks that snapped onto a valid word token.
      if (selText.length > 0 && DOM.hasWordChar(selText) && (dist > 5 || e.detail >= 2 || !sel.isCollapsed)) {
        if (this.overlay.container.contains(sel.anchorNode) || this.overlay.container.contains(sel.focusNode)) {
          this._lastSelTime = Date.now();
          this.onLookup(selText);
        }
      }
    }, { capture: true, signal });

    this.overlay.box.addEventListener('click', e => {
      if (Date.now() - this._lastSelTime < 250) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
      const wordEl = e.target && typeof e.target.closest === 'function' ? e.target.closest('.ywc-w') : null;
      if (wordEl) {
        const wordText = String(wordEl.textContent || '').trim();
        if (!DOM.hasWordChar(wordText)) return;
        const r = document.createRange();
        r.selectNode(wordEl);
        const s = window.getSelection();
        if (s) {
          s.removeAllRanges();
          s.addRange(r);
          this.overlay.highlightSelection(s);
        }
        this.onLookup(wordText);
      } else {
        this.onUnfreeze(true);
      }
    }, { signal });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isFrozen() && !this.isModalOpen()) {
        e.preventDefault?.();
        e.stopPropagation?.();
        this.onUnfreeze(true);
      }
    }, { signal });
  }

  destroy() {
    if (this._hlRaf) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this._hlRaf);
      }
      this._hlRaf = 0;
    }
    if (this.ac) {
      this.ac.abort();
      this.ac = null;
    }
    this._downCoords = null;
  }
}
