import { PAIR_RE } from '../config/constants.js';
import { DOM } from './dom.js';
import { ZipWriter } from './zip-writer.js';
import { isValidWord, studyLangFromPair } from '../domain/schema.js';

export class AnkiExporter {
  static entryToLine(x, videoLinkLabel, studyLang = '') {
    const cleanWord = String(x.w || '').replace(/[\t\r\n]+/g, ' ').trim();
    const cleanTr = String(x.tr || '').replace(/[\t\r\n]+/g, ' ').trim();
    const cleanRead = String(x.read || '').replace(/[\t\r\n]+/g, ' ').trim();
    const cleanCtx = String(x.ctx || '').replace(/[\t\r\n]+/g, ' ').trim();
    // Prevent Anki from treating lines starting with '#' as comments/directives.
    const safeWord = DOM.escapeHtml(cleanWord).replace(/^#/, '&#35;');
    const safeTr = DOM.escapeHtml(cleanTr);
    const safeRead = DOM.escapeHtml(cleanRead);
    const ctxHtml = DOM.formatAnkiContext(cleanCtx, cleanWord, studyLang);
    const safeUrl = DOM.parseSafeVideoUrl(x.url);

    let back = '';
    if (safeRead) back += `<span style="color:#a1a1aa;">[${safeRead}]</span><br>`;
    back += safeTr;
    if (ctxHtml) back += `<br><br><i>${ctxHtml}</i>`;
    if (safeUrl) back += `<br><a href="${DOM.escapeHtml(safeUrl)}">${DOM.escapeHtml(videoLinkLabel)}</a>`;
    return `${safeWord}\t${back}`;
  }

  static buildDeckText(entries, videoLinkLabel, studyLang = '') {
    const lines = ['#separator:tab', '#html:true'];
    (Array.isArray(entries) ? entries : []).forEach(x => {
      if (isValidWord(x)) lines.push(this.entryToLine(x, videoLinkLabel, studyLang));
    });
    return lines.join('\n');
  }

  static safeDeckFilename(pair) {
    const safePair = PAIR_RE.test(pair) ? pair : 'deck';
    return `anki-${safePair}.txt`;
  }

  static buildBackupZip(wordsMap, videoLinkLabel) {
    const zip = new ZipWriter();
    let totalCount = 0;
    const map = (wordsMap && typeof wordsMap === 'object' && !Array.isArray(wordsMap)) ? wordsMap : {};

    Object.keys(map).sort().forEach(pair => {
      if (!PAIR_RE.test(pair)) return;
      const entries = Array.isArray(map[pair]) ? map[pair].filter(x => isValidWord(x)) : [];
      if (!entries.length) return;
      totalCount += entries.length;
      zip.add(`anki-${pair}.txt`, this.buildDeckText(entries, videoLinkLabel, studyLangFromPair(pair)));
    });

    return { blob: totalCount > 0 ? zip.toBlob() : null, totalCount };
  }
}
