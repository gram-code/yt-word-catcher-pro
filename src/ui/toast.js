import { THEMES } from '../config/constants.js';
import { DOM } from '../utils/dom.js';
import { StyleInjector } from './styles.js';

let activeToastCleanup = null;

export function dismissToast() {
  if (activeToastCleanup) {
    activeToastCleanup();
    activeToastCleanup = null;
  }
}

export function showToast(message, duration = 12000, theme = 'youtube', variant = 'warn') {
  try {
    dismissToast();
    if (typeof document === 'undefined') return null;
    const doc = document;
    const host = DOM.el('div', 'ywc-toast-host');
    host.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = DOM.el('style');
    style.textContent = StyleInjector.getToastCss();
    const toast = DOM.el('div', variant === 'info' ? 'ywc-toast ywc-toast-info' : 'ywc-toast', message);
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    shadow.append(style, toast);

    const mount = () => {
      const target = doc.fullscreenElement || doc.body;
      if (target && host.parentNode !== target) target.appendChild(host);
    };
    mount();
    if (!host.isConnected) return null;

    const onFullscreen = () => {
      if (host.isConnected) mount();
    };
    if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('fullscreenchange', onFullscreen);
    }

    const cleanup = () => {
      clearTimeout(timer);
      if (typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('fullscreenchange', onFullscreen);
      }
      if (host.isConnected) host.remove();
      if (activeToastCleanup === cleanup) activeToastCleanup = null;
    };

    const timer = setTimeout(cleanup, duration);
    activeToastCleanup = cleanup;
    return cleanup;
  } catch {
    return null;
  }
}
