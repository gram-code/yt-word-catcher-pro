import { isCaptionJunk, isNoSpaceLang, YT_SELECTORS } from '../config/constants.js';
import { DOM } from '../utils/dom.js';

/**
 * Encapsulates all YouTube-specific DOM selectors, SPA navigation hooks,
 * MutationObservers, caption extraction, and video playback control.
 */
export class YouTubeAdapter {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.ac = new AbortController();
    this.player = null;
    this.video = null;
    this.capBox = null;
    this.onPlayHandler = null;
    this.captionObserver = null;
    this.playerObserver = null;
    this.bootObserver = null;
    this.bootTimeout = null;
    this._customCaptionsActive = true;
    this._studyLang = 'en';
    this._destroyed = false;
    this._captionsScheduler = null;
    this._playerScheduler = null;
    this._lastRouteKey = '';
  }

  _getRouteKey() {
    if (typeof location === 'undefined') return '';
    return `${location.pathname || ''}${location.search || ''}`;
  }

  setStudyLang(lang) {
    this._studyLang = lang || 'en';
  }

  _makeScheduler() {
    let raf = 0;
    return {
      schedule: fn => {
        if (this._destroyed || raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!this._destroyed) fn();
        });
      },
      cancel: () => {
        if (raf) {
          if (typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(raf);
          }
          raf = 0;
        }
      },
    };
  }

  isPlayerRoute() {
    return typeof location !== 'undefined' && /^\/(watch|shorts|live|embed)\b/.test(location.pathname || '');
  }

  _isShortsRoute() {
    return typeof location !== 'undefined' && /^\/shorts\b/.test(location.pathname || '');
  }

  _isVisiblePlayer(el) {
    if (!el || el.hidden) return false;
    if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect && (rect.width === 0 || rect.height === 0)) return false;
    }
    return true;
  }

  _findPlayerContainer() {
    const queryAllFallback = () => (
      typeof document.querySelectorAll === 'function'
        ? [...document.querySelectorAll(YT_SELECTORS.PLAYER_FALLBACK)]
        : []
    );

    if (this._isShortsRoute()) {
      const shortsPlayer = document.getElementById(YT_SELECTORS.SHORTS_PLAYER_ID);
      if (shortsPlayer && this._isVisiblePlayer(shortsPlayer)) return shortsPlayer;
      const visible = queryAllFallback().find(el => this._isVisiblePlayer(el));
      if (visible) return visible;
      if (shortsPlayer) return shortsPlayer;
      const watchPlayer = document.getElementById(YT_SELECTORS.PLAYER_ID);
      return (watchPlayer && this._isVisiblePlayer(watchPlayer)) ? watchPlayer : null;
    }

    const mainPlayer = document.getElementById(YT_SELECTORS.PLAYER_ID);
    if (mainPlayer && this._isVisiblePlayer(mainPlayer)) return mainPlayer;
    const visible = queryAllFallback().find(el => this._isVisiblePlayer(el));
    if (visible) return visible;
    if (this.isPlayerRoute()) {
      return mainPlayer || document.querySelector(YT_SELECTORS.PLAYER_FALLBACK);
    }
    return null;
  }

  _stopBootObserver() {
    if (this.bootObserver) { this.bootObserver.disconnect(); this.bootObserver = null; }
    clearTimeout(this.bootTimeout);
    this.bootTimeout = null;
  }

  _startBootObserver(schedulePlayer) {
    if (this.bootObserver || !document.body || !this.isPlayerRoute()) return;
    this.bootObserver = new MutationObserver(() => schedulePlayer(() => this.checkPlayer()));
    this.bootObserver.observe(document.body, { childList: true, subtree: true });
    clearTimeout(this.bootTimeout);
    this.bootTimeout = setTimeout(() => this._stopBootObserver(), 15000);
  }

  _attachPlayerObserver(container, schedulePlayer) {
    if (this.playerObserver) this.playerObserver.disconnect();
    const el = n => (n.nodeType === 1 ? n : n.parentElement);
    const ignore = n => {
      const node = el(n);
      return node && node.closest(YT_SELECTORS.IGNORE_MUTATIONS);
    };
    this.playerObserver = new MutationObserver(ms => {
      if (ms.some(m => !ignore(m.target))) schedulePlayer(() => this.checkPlayer());
    });
    this.playerObserver.observe(container, { childList: true, subtree: true });
  }

  start() {
    this._destroyed = false;
    const { signal } = this.ac;
    this._captionsScheduler = this._makeScheduler();
    this._playerScheduler = this._makeScheduler();
    this._scheduleCaptions = this._captionsScheduler.schedule;
    this._schedulePlayer = this._playerScheduler.schedule;
    this.captionObserver = new MutationObserver(() => {
      this._scheduleCaptions(() => this.callbacks.onCaptionsChange(this.readCaptions()));
    });

    this._lastRouteKey = this._getRouteKey();

    const onNavigateFinish = () => {
      this._lastRouteKey = this._getRouteKey();
      this._stopBootObserver();
      this.checkPlayer();
      this.callbacks.onNavigate?.();
    };

    const onPageDataUpdated = () => {
      const nextRoute = this._getRouteKey();
      if (nextRoute !== this._lastRouteKey) {
        onNavigateFinish();
      } else {
        this.checkPlayer();
      }
    };

    window.addEventListener('yt-navigate-finish', onNavigateFinish, { signal });
    window.addEventListener('yt-page-data-updated', onPageDataUpdated, { signal });
    window.addEventListener('load', () => this.checkPlayer(), { signal });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && !this.player && this.isPlayerRoute()) {
          this.checkPlayer();
        }
      }, { signal });
    }
    this.checkPlayer();
  }

  _detachVideo() {
    if (this.video && this.onPlayHandler) {
      this.video.removeEventListener('play', this.onPlayHandler);
    }
    this.video = null;
    this.onPlayHandler = null;
  }

  checkPlayer() {
    if (this._destroyed) return;
    const playerContainer = this._findPlayerContainer();
    if (!playerContainer) {
      if (this.player) {
        this.player.classList.remove('ywc-on');
        this.player = null;
      }
      this._detachVideo();
      if (this.playerObserver) {
        this.playerObserver.disconnect();
        this.playerObserver = null;
      }
      if (this.capBox) {
        this.captionObserver?.disconnect();
        this.capBox = null;
      }
      this._startBootObserver(this._schedulePlayer);
      return;
    }
    this._stopBootObserver();
    if (playerContainer !== this.player) {
      if (this.player) this.player.classList.remove('ywc-on');
      this.player = playerContainer;
      this._attachPlayerObserver(playerContainer, this._schedulePlayer);
    }
    playerContainer.classList.toggle('ywc-on', Boolean(this._customCaptionsActive));
    this.callbacks.onPlayerSync(playerContainer);

    const v = playerContainer.querySelector('video');
    if (v && v !== this.video) {
      this._detachVideo();
      this.video = v;
      this.onPlayHandler = () => this.callbacks.onVideoPlay();
      v.addEventListener('play', this.onPlayHandler);
    } else if (!v && this.video) {
      this._detachVideo();
    }

    const box = playerContainer.querySelector(YT_SELECTORS.CAPTION_CONTAINER);
    if (box !== this.capBox) {
      this.captionObserver.disconnect();
      this.capBox = box;
      if (box) this.captionObserver.observe(box, { subtree: true, childList: true, characterData: true });
      this.callbacks.onCaptionsChange(this.readCaptions());
    }
  }

  setCustomCaptionsActive(enabled) {
    this._customCaptionsActive = Boolean(enabled);
    if (this.player) {
      this.player.classList.toggle('ywc-on', this._customCaptionsActive);
    }
  }

  readCaptions(lang = this._studyLang) {
    if (!this.capBox) return [];
    const lines = [...this.capBox.querySelectorAll(YT_SELECTORS.CAPTION_LINE)]
      .map(l => DOM.cleanCaptionLine(l.textContent, lang))
      .filter(t => t && !isCaptionJunk(t));
    if (lines.length) return lines;
    const segs = [...this.capBox.querySelectorAll(YT_SELECTORS.CAPTION_SEGMENT)]
      .map(s => DOM.cleanCaptionLine(s.textContent, lang))
      .filter(t => t && !isCaptionJunk(t));
    if (!segs.length) return [];
    const joined = DOM.cleanCaptionLine(segs.join(isNoSpaceLang(lang) ? '' : ' '), lang);
    return joined && !isCaptionJunk(joined) ? [joined] : [];
  }

  pauseIfPlaying() {
    if (this.video && !this.video.paused) {
      this.video.pause();
      return true;
    }
    return false;
  }

  resumeVideo() {
    if (this.video) {
      this.video.play().catch(() => {});
    }
  }

  getCurrentVideoUrl() {
    const rawV = new URLSearchParams(location.search).get('v');
    let vidId = (rawV && /^[a-zA-Z0-9_-]{11}$/.test(rawV)) ? rawV : '';
    if (!vidId) {
      const match = location.pathname.match(/\/(shorts|embed|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
      if (match) vidId = match[2];
    }
    const sec = Math.max(0, Math.floor(Number(this.video?.currentTime) || 0));
    return vidId
      ? `https://youtu.be/${vidId}?t=${sec}`
      : `${location.origin}${location.pathname}`;
  }

  destroy() {
    this._destroyed = true;
    this.ac.abort();
    this._captionsScheduler?.cancel();
    this._playerScheduler?.cancel();
    this._stopBootObserver();
    this._detachVideo();
    if (this.captionObserver) { this.captionObserver.disconnect(); this.captionObserver = null; }
    if (this.playerObserver) { this.playerObserver.disconnect(); this.playerObserver = null; }
    if (this.player) {
      this.player.classList.remove('ywc-on');
      this.player = null;
    }
  }
}
