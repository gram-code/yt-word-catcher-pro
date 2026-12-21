import { DOM } from '../utils/dom.js';

export class StyleInjector {
  static _themeBlock(sel) {
    return `
${sel('classic')} {
  color-scheme: dark;
  --ywc-bg: rgba(24,24,27,.96); --ywc-panel:#27272a; --ywc-panel-h:#3f3f46; --ywc-fg:#f4f4f5; --ywc-mut:#a1a1aa;
  --ywc-acc:#ffd600; --ywc-acc-fg:#000; --ywc-brd:#3f3f46; --ywc-hov-bg:rgba(255,214,0,.25);
  --ywc-sel-bg:rgba(255,214,0,.35); --ywc-err:#f87171; --ywc-err-fg:#000; --ywc-ok:#4ade80; --ywc-sub-shadow: rgba(0,0,0,.5);
}
${sel('youtube')} {
  color-scheme: dark;
  --ywc-bg: rgba(15,15,15,.95); --ywc-panel:#212121; --ywc-panel-h:#3d3d3d; --ywc-fg:#f1f1f1; --ywc-mut:#aaa;
  --ywc-acc:#fff; --ywc-acc-fg:#0f0f0f; --ywc-brd:#303030; --ywc-hov-bg:rgba(255,255,255,.15);
  --ywc-sel-bg:rgba(255,255,255,.24); --ywc-err:#ff8f8f; --ywc-err-fg:#000; --ywc-ok:#7fd67f; --ywc-sub-shadow: rgba(0,0,0,.6);
}
${sel('light')} {
  color-scheme: light;
  --ywc-bg: rgba(255,255,255,.97); --ywc-panel:#f2f2f2; --ywc-panel-h:#e5e5e5; --ywc-fg:#0f0f0f; --ywc-mut:#606060;
  --ywc-acc:#065fd4; --ywc-acc-fg:#fff; --ywc-brd:#e0e0e0; --ywc-hov-bg:rgba(6,95,212,.12);
  --ywc-sel-bg:rgba(6,95,212,.18); --ywc-err:#c62828; --ywc-err-fg:#fff; --ywc-ok:#2e7d32; --ywc-sub-shadow: rgba(0,0,0,.25);
}
${sel('midnight')} {
  color-scheme: dark;
  --ywc-bg: rgba(0,0,0,.92); --ywc-panel:#101010; --ywc-panel-h:#1f1f1f; --ywc-fg:#eaeaea; --ywc-mut:#8a8a8a;
  --ywc-acc:#00e5a0; --ywc-acc-fg:#000; --ywc-brd:#242424; --ywc-hov-bg:rgba(0,229,160,.2);
  --ywc-sel-bg:rgba(0,229,160,.28); --ywc-err:#ff7070; --ywc-err-fg:#000; --ywc-ok:#5df5a2; --ywc-sub-shadow: rgba(0,0,0,.7);
}`;
  }

  static getLightDomCss() {
    return `
${this._themeBlock(name => `[data-ywc-theme="${name}"]`)}
.ywc-on .ytp-caption-window-container { opacity: 0 !important; pointer-events: none !important; }
.ywc-sub-container {
  position: absolute; left: 50%; transform: translateX(-50%); width: max-content; max-width: 90%; z-index: 2147483000;
  display: none; text-align: center; user-select: text; -webkit-user-select: text; pointer-events: auto; cursor: text;
}
.ywc-sub-box {
  display: inline-block; padding: 4px 12px; border-radius: 8px; line-height: 1.35; font-weight: 500;
  box-shadow: 0 4px 14px var(--ywc-sub-shadow); position: relative; z-index: 0;
}
.ywc-sub-box:lang(ko), .ywc-pop [lang="ko"] { word-break: keep-all; }
.ywc-sub-box::selection, .ywc-sub-box *::selection { background: transparent !important; color: inherit !important; }
.ywc-hl-layer { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
.ywc-hl { position: absolute; background: var(--ywc-sel-bg); border-radius: 5px; }
.ywc-w { cursor: pointer; border-radius: 4px; }
.ywc-w:hover { background: var(--ywc-hov-bg); }
.ywc-pop {
  position: absolute; top: 8px; left: 50%; transform: translateX(-50%); width: min(90%, 460px);
  max-height: min(65%, calc(100% - 90px)); overflow-y: auto; overscroll-behavior: contain; z-index: 2147483002; display: none;
  background: var(--ywc-bg); backdrop-filter: blur(8px); color: var(--ywc-fg); border-radius: 12px;
  padding: 12px 14px; text-align: left; font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 8px 30px rgba(0,0,0,0.7); border: 1px solid var(--ywc-brd); box-sizing: border-box;
}
.ywc-pop.ywc-open { display: block; }
.ywc-pop .ywc-head { display: flex; align-items: center; gap: 6px; }
.ywc-pop .ywc-src { flex: 1; font-weight: 600; color: var(--ywc-acc); font-size: 16px; word-break: break-word; }
.ywc-pop .ywc-read { font-size: 13px; color: var(--ywc-mut); margin: -2px 0 6px; }
.ywc-pop .ywc-tr { font-size: 18px; font-weight: 500; margin: 8px 0 6px; color: var(--ywc-fg); cursor: pointer; transition: color .15s ease; border-radius: 4px; }
.ywc-pop .ywc-tr:hover { color: var(--ywc-acc); }
.ywc-pop .ywc-tr.ywc-tr-static { cursor: default; }
.ywc-pop .ywc-tr.ywc-tr-static:hover { color: var(--ywc-fg); }
.ywc-pop .ywc-tr:focus-visible, .ywc-pop .ywc-btn:focus-visible { outline: 2px solid var(--ywc-acc); outline-offset: 2px; }
.ywc-pop .ywc-btn {
  background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px; min-width: 32px;
  height: 32px; font-size: 15px; cursor: pointer; display: inline-flex; align-items: center;
  justify-content: center; transition: all .15s ease; padding: 0 12px;
}
.ywc-pop .ywc-btn:hover { background: var(--ywc-panel-h); }
.ywc-pop .ywc-btn.ywc-dim { filter: grayscale(1); opacity: .65; }
.ywc-pop .ywc-dict { font-size: 13px; color: var(--ywc-mut); border-top: 1px solid var(--ywc-brd); padding-top: 6px; margin-top: 6px; }
.ywc-pop .ywc-dict-row { margin-top: 3px; }
.ywc-pop .ywc-dict-pos { color: var(--ywc-fg); font-weight: 600; }
.ywc-pop .ywc-foot { margin-top: 10px; display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; }
.ywc-pop .ywc-badge { font-size: 11px; color: var(--ywc-mut); background: var(--ywc-panel); padding: 3px 8px; border-radius: 4px; border: 1px solid var(--ywc-brd); }
.ywc-ytp-btn {
  width: 46px !important; min-width: 46px !important; height: 100% !important; border: none !important;
  background: transparent !important; padding: 0 !important; margin: 0 !important; cursor: pointer !important;
  display: inline-flex !important; align-items: center !important; justify-content: center !important;
  vertical-align: top !important; color: #fff !important; opacity: 0.9 !important;
  transition: opacity 0.15s ease, transform 0.15s ease !important; box-sizing: border-box !important;
}
.ywc-ytp-btn:hover { opacity: 1 !important; transform: scale(1.08) !important; }
.ywc-ytp-btn svg { width: 26px !important; height: 26px !important; display: block !important; pointer-events: none !important; }
`;
  }

  static getModalCss() {
    return `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
${this._themeBlock(name => `:host([data-ywc-theme="${name}"])`)}
.ywc-overlay {
  position: fixed; inset: 0;
  z-index: 2147483640; background: rgba(0, 0, 0, 0.78); backdrop-filter: blur(5px);
  display: flex; align-items: center; justify-content: center; overscroll-behavior: contain;
}
.ywc-modal {
  background: var(--ywc-bg); color: var(--ywc-fg); border-radius: 12px; padding: 18px 20px; width: min(92vw, 560px);
  max-height: 88vh; overflow-y: auto; border: 1px solid var(--ywc-brd); box-shadow: 0 16px 40px rgba(0,0,0,0.8);
  font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  overscroll-behavior: contain; outline: none;
}
.ywc-modal-title { font-size: 18px; font-weight: 700; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.ywc-modal-title > span:first-child { flex: 1 1 auto; }
.ywc-modal-actions { display: flex; align-items: center; gap: 8px; }
.ywc-btn {
  background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px; min-width: 32px;
  height: 32px; font-size: 14px; font-family: inherit; cursor: pointer; display: inline-flex; align-items: center;
  justify-content: center; transition: all .15s ease; padding: 0 12px;
}
.ywc-btn:hover { background: var(--ywc-panel-h); }
.ywc-btn:disabled { opacity: .45; cursor: default; }
.ywc-btn.ywc-act { background: var(--ywc-acc); color: var(--ywc-acc-fg); border-color: var(--ywc-acc); font-weight: 700; }
.ywc-btn.ywc-btn-danger { background: var(--ywc-err); color: var(--ywc-err-fg); border-color: var(--ywc-err); font-weight: 700; }
.ywc-btn.ywc-btn-danger-ghost { color: var(--ywc-err); }
.ywc-btn.ywc-btn-danger-ghost:hover { border-color: var(--ywc-err); }
.ywc-btn-hdr-settings {
  font-size: 13px; padding: 0 12px; height: 32px;
  display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
}
.ywc-read { font-size: 13px; color: var(--ywc-mut); margin: -2px 0 6px; }
.ywc-foot { margin-top: 10px; display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; }
.ywc-badge { font-size: 11px; color: var(--ywc-mut); background: var(--ywc-panel); padding: 3px 8px; border-radius: 4px; border: 1px solid var(--ywc-brd); }
.ywc-badge-ok { color: var(--ywc-ok); border-color: var(--ywc-ok); background: transparent; }
.ywc-badge-def { color: var(--ywc-acc); border-color: var(--ywc-acc); background: transparent; }
.ywc-badge-status { flex: 0 0 auto; }
.ywc-pair-bar { display: flex; gap: 6px; overflow-x: auto; padding: 0 0 10px; margin-bottom: 12px; border-bottom: 1px solid var(--ywc-brd); scrollbar-width: none; }
.ywc-pair-bar::-webkit-scrollbar { display: none; }
.ywc-pair-pill {
  background: var(--ywc-panel); color: var(--ywc-mut); border: 1px solid var(--ywc-brd);
  border-radius: 20px; padding: 4px 12px; font-size: 12px; font-weight: 600; font-family: inherit;
  cursor: pointer; white-space: nowrap; transition: all .15s ease;
}
.ywc-pair-pill:hover { background: var(--ywc-panel-h); color: var(--ywc-fg); }
.ywc-pair-pill.active { background: var(--ywc-acc); color: var(--ywc-acc-fg); border-color: var(--ywc-acc); }
.ywc-section { margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--ywc-brd); }
.ywc-label { display: block; font-weight: 600; margin-bottom: 6px; color: var(--ywc-fg); margin-top: 10px; }
.ywc-section > .ywc-label:first-child { margin-top: 0; }
.ywc-desc { font-size: 12px; color: var(--ywc-mut); margin-bottom: 8px; }
.ywc-input, .ywc-select { width: 100%; background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px; padding: 8px 10px; font-size: 14px; font-family: inherit; }
.ywc-input:focus, .ywc-select:focus { border-color: var(--ywc-acc); }
.ywc-input:focus:not(:focus-visible), .ywc-select:focus:not(:focus-visible) { outline: none; }
.ywc-btn:focus-visible, .ywc-mini:focus-visible, .ywc-tab:focus-visible, .ywc-settings-tab:focus-visible, .ywc-pair-pill:focus-visible, .ywc-card-box:focus-visible, .ywc-link:focus-visible, .ywc-input:focus-visible, .ywc-select:focus-visible, .ywc-range:focus-visible, .ywc-toggle-input:focus-visible {
  outline: 2px solid var(--ywc-acc); outline-offset: 2px;
}
.ywc-narrow { max-width: 280px; }
.ywc-typography-row { display: flex; gap: 8px; align-items: center; width: 100%; }
.ywc-typography-row .ywc-font-family { flex: 1 1 auto; min-width: 0; }
.ywc-typography-row .ywc-font-size { flex: 0 0 95px; }
.ywc-range-row { display: flex; align-items: center; gap: 10px; max-width: 340px; }
.ywc-range { flex: 1 1 auto; accent-color: var(--ywc-acc); cursor: pointer; }
.ywc-range-val { min-width: 48px; text-align: right; font-size: 13px; color: var(--ywc-fg); font-variant-numeric: tabular-nums; }
.ywc-toggle-row {
  display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 8px;
  border: 1px solid var(--ywc-brd); background: var(--ywc-panel); margin-bottom: 12px; cursor: pointer;
}
.ywc-toggle-input { margin-top: 2px; width: 16px; height: 16px; accent-color: var(--ywc-acc); cursor: pointer; flex: 0 0 auto; }
.ywc-toggle-text { display: flex; flex-direction: column; gap: 2px; }
.ywc-toggle-title { font-weight: 600; color: var(--ywc-fg); font-size: 14px; }
.ywc-toggle-hint { font-size: 12px; color: var(--ywc-mut); }
.ywc-deepl-box {
  margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--ywc-brd);
  display: flex; flex-direction: column; gap: 6px;
}
.ywc-deepl-input-row { display: flex; align-items: center; gap: 6px; }
.ywc-deepl-input-row .ywc-input { flex: 1 1 auto; min-width: 0; }
.ywc-deepl-box .ywc-input { height: 32px; padding: 4px 8px; font-size: 12px; }
.ywc-deepl-link-row {
  display: flex; justify-content: space-between; align-items: center;
  flex-wrap: wrap; gap: 4px; font-size: 11px;
}
.ywc-deepl-link-row .ywc-desc { margin-bottom: 0; font-size: 11px; }
.ywc-deepl-err { font-size: 11px; color: var(--ywc-err); line-height: 1.35; }
.ywc-privacy-note { font-size: 11px; color: var(--ywc-mut); line-height: 1.35; opacity: .9; }
.ywc-mini-nav { display: flex; gap: 4px; margin-left: 6px; }
.ywc-mini {
  background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px;
  min-width: 28px; height: 28px; padding: 0 8px; font-size: 12px; font-family: inherit; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.ywc-mini:hover { background: var(--ywc-panel-h); }
.ywc-mini:disabled { opacity: .35; cursor: default; }
.ywc-provider-opt {
  display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ywc-brd);
  margin-bottom: 6px; transition: border-color .15s;
}
.ywc-provider-opt:first-child { border-color: var(--ywc-acc); }
.ywc-opt-head { display: flex; align-items: center; gap: 8px; }
.ywc-opt-name {
  font-weight: 600; color: var(--ywc-fg); flex: 1 1 auto; min-width: 0;
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
}
.ywc-lang-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
.ywc-link { color: var(--ywc-acc); text-decoration: none; font-weight: 600; }
.ywc-link:hover { text-decoration: underline; }
.ywc-settings-tabs { display: flex; gap: 4px; margin-bottom: 16px; border-bottom: 1px solid var(--ywc-brd); padding-bottom: 4px; }
.ywc-settings-tab {
  background: transparent; color: var(--ywc-mut); border: none; font-size: 13px; font-weight: 600; font-family: inherit;
  cursor: pointer; padding: 8px 14px; border-radius: 6px; transition: all .15s;
}
.ywc-settings-tab:hover { background: var(--ywc-panel); color: var(--ywc-fg); }
.ywc-settings-tab.active { background: var(--ywc-panel-h); color: var(--ywc-fg); }
.ywc-settings-content { display: none; }
.ywc-settings-content.active { display: block; }
.ywc-tabs { display: flex; gap: 8px; margin-bottom: 14px; border-bottom: 1px solid var(--ywc-brd); padding-bottom: 8px; }
.ywc-tab { background: transparent; color: var(--ywc-mut); border: none; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; padding: 6px 12px; border-radius: 6px; }
.ywc-tab:hover { background: var(--ywc-panel); color: var(--ywc-fg); }
.ywc-tab.active { background: var(--ywc-panel-h); color: var(--ywc-fg); }
.ywc-tab-content { display: none; }
.ywc-tab-content.active { display: block; }
.ywc-card-box {
  background: var(--ywc-panel); border: 1px solid var(--ywc-brd); border-radius: 12px; padding: 22px 20px;
  min-height: 200px; display: flex; flex-direction: column; justify-content: center; align-items: center;
  text-align: center; cursor: pointer; margin-bottom: 12px; user-select: none;
}
.ywc-card-word { font-size: 24px; font-weight: 700; color: var(--ywc-acc); margin-bottom: 8px; }
.ywc-card-box [lang="ko"] { word-break: keep-all; }
.ywc-card-tr { font-size: 18px; font-weight: 500; color: var(--ywc-fg); margin-bottom: 10px; }
.ywc-card-ctx { font-size: 13px; color: var(--ywc-mut); font-style: italic; max-width: 90%; margin-bottom: 12px; line-height: 1.4; }
.ywc-card-ctx b { color: var(--ywc-fg); }
.ywc-card-url { font-size: 12px; margin-bottom: 8px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; background: var(--ywc-hov-bg); border-radius: 6px; color: var(--ywc-fg); }
.ywc-card-hint { font-size: 11px; color: var(--ywc-mut); margin-top: 8px; }
.ywc-card-nav { display: flex; justify-content: center; align-items: center; gap: 10px; flex-wrap: wrap; }
.ywc-card-subhint { font-size: 11px; color: var(--ywc-mut); text-align: center; margin-top: 8px; }
.ywc-backup-warn {
  font-size: 11px; color: var(--ywc-acc); background: transparent;
  border: 1px solid var(--ywc-acc); padding: 8px 10px; border-radius: 8px;
  margin-top: 10px; text-align: center; opacity: .85;
}
.ywc-search-input { margin-bottom: 10px; }
.ywc-word-list { display: flex; flex-direction: column; gap: 8px; max-height: 46vh; overflow-y: auto; padding-right: 2px; }
.ywc-word-row {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
  background: var(--ywc-panel); border: 1px solid var(--ywc-brd); border-radius: 8px; padding: 10px 12px;
}
.ywc-word-row-main { flex: 1 1 auto; min-width: 0; }
.ywc-word-row-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
.ywc-word-row-w { font-weight: 700; color: var(--ywc-acc); font-size: 15px; word-break: break-word; }
.ywc-word-row-read { font-size: 12px; color: var(--ywc-mut); }
.ywc-word-row-tr { font-size: 14px; color: var(--ywc-fg); margin-top: 2px; word-break: break-word; }
.ywc-word-row-ctx { font-size: 12px; color: var(--ywc-mut); font-style: italic; margin-top: 4px; line-height: 1.35; }
.ywc-word-row-ctx b { color: var(--ywc-fg); }
.ywc-word-row-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
.ywc-list-more { width: 100%; margin-top: 4px; }
.ywc-import-status { font-size: 12px; margin-top: 8px; min-height: 16px; }
.ywc-import-ok { color: var(--ywc-ok); }
.ywc-import-err { color: var(--ywc-err); }
`;
  }

  static getToastCss() {
    return `
:host { all: initial; }
${this._themeBlock(name => `:host([data-ywc-theme="${name}"])`)}
.ywc-toast {
  position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
  width: max-content; max-width: min(90vw, 600px); background: #7c2d12; color: #fff;
  padding: 12px 16px; border-radius: 8px; font-size: 13px; line-height: 1.4;
  z-index: 2147483647; box-shadow: 0 4px 20px rgba(0,0,0,.5);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  animation: ywc-toast-in .25s ease;
}
.ywc-toast.ywc-toast-info {
  background: var(--ywc-bg); color: var(--ywc-fg); border: 1px solid var(--ywc-brd);
}
@keyframes ywc-toast-in {
  from { opacity: 0; transform: translate(-50%, 16px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
`;
  }

  static inject() {
    const style = DOM.el('style');
    style.id = 'ywc-light-styles';
    style.textContent = this.getLightDomCss();
    document.head.appendChild(style);
    return style;
  }
}
