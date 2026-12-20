import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE_PATH = path.join(ROOT, 'yt-word-catcher-pro.user.js');

describe('Built userscript bundle invariants', () => {
  const code = fs.readFileSync(BUNDLE_PATH, 'utf8');

  it('parses cleanly as valid JavaScript', () => {
    assert.doesNotThrow(() => new Function(code));
  });

  it('preserves @name and @namespace for seamless upgrades and bumps @version to 10.0', () => {
    assert.match(code, /^\/\/ @name\s+YT Word Catcher Pro$/m);
    assert.match(code, /^\/\/ @namespace\s+https:\/\/github\.com\/gram-code\/yt-word-catcher-pro$/m);
    assert.match(code, /^\/\/ @version\s+10\.0$/m);
  });

  it('contains no forbidden security/policy patterns or unprefixed CSS custom properties', () => {
    const forbidden = [
      /innerHTML/,
      /outerHTML/,
      /insertAdjacentHTML/,
      /\beval\(/,
      /unsafeWindow/,
      /\bconfirm\(/,
      /@updateURL/,
      /@downloadURL/,
      /:root\b/,
      /\bSRS\b/i,
      /Google Cloud/,
    ];
    for (const pat of forbidden) {
      assert.equal(pat.test(code), false, `Forbidden pattern found in bundle: ${pat}`);
    }

    const cssVars = [...new Set(code.match(/--[a-zA-Z][a-zA-Z0-9_-]*/g) || [])];
    const nonYwc = cssVars.filter(v => !v.startsWith('--ywc-'));
    assert.deepEqual(nonYwc, []);
  });

  it('uses a single GM_xmlhttpRequest call site with anonymous: true', () => {
    // 1 in @grant header + 1 in HttpClient constructor
    const gmXhrMatches = code.match(/GM_xmlhttpRequest/g) || [];
    assert.equal(gmXhrMatches.length, 2);
    assert.match(code, /anonymous:\s*true/);
  });

  it('has no residual ES module import/export statements', () => {
    assert.equal(/^\s*import\s/m.test(code), false);
    assert.equal(/^\s*export\s/m.test(code), false);
  });
});
