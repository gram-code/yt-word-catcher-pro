import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundleEntry } from '../scripts/bundler-core.mjs';

function withTempWorkspace(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ywc-bundler-test-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('bundler-core', () => {
  it('bundles local ES modules cleanly and ignores code-like lines inside multiline template literals and block comments', () => {
    withTempWorkspace({
      'a.js': [
        'export const TEMPLATE = `',
        'import { bogus } from "./missing.js";',
        'const shadow = 1;',
        'export const notAnExport = 2;',
        '`;',
        '/*',
        'import { alsoBogus } from "./missing2.js";',
        'const commented = 3;',
        '*/',
      ].join('\n'),
      'entry.js': [
        "import { TEMPLATE } from './a.js';",
        'const shadow = 42;',
        'const result = [shadow, TEMPLATE.includes("export const notAnExport")];',
      ].join('\n'),
    }, dir => {
      const { code, moduleCount } = bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir });
      assert.equal(moduleCount, 2);
      assert.doesNotThrow(() => new Function(code));
      assert.ok(code.includes('export const notAnExport = 2;'));
      assert.ok(code.includes('import { bogus } from "./missing.js";'));
    });
  });

  it('handles RegExp literals containing quotes, braces, and comment tokens without corrupting subsequent exports or decl detection', () => {
    withTempWorkspace({
      'regex-heavy.js': [
        "const HTML_RE = /[&<>\"']/g;",
        "const WORD_RE = /[\\p{L}]+(?:['’\\-][\\p{L}]+)*/gu;",
        'const COMMENT_LIKE_RE = /\\/* not a block comment */g;',
        'const DIV = (10 + 2) / 2 / 3;',
        "const PROP_DIV = ({ return: 10 }).return / 2 + '/';",
        'function checkCtrl(ok, s) { if (ok) /[\'"]/g.test(s); return (10 + 2) / 2 === 6; }',
        'export const AFTER_REGEX = 123;',
        'export function afterRegexFn() { return HTML_RE.test("\'") && WORD_RE.test("a\'b") && COMMENT_LIKE_RE.source.length > 0 && DIV === 2 && PROP_DIV === "5/" && checkCtrl(true, "\'"); }',
      ].join('\n'),
      'entry.js': [
        "import { AFTER_REGEX, afterRegexFn } from './regex-heavy.js';",
        'if (AFTER_REGEX !== 123 || !afterRegexFn()) throw new Error("failed");',
      ].join('\n'),
    }, dir => {
      const { code } = bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir });
      assert.equal(/^\s*export\s/m.test(code), false);
      assert.doesNotThrow(() => new Function(code)());
    });

    // Duplicate top-level declaration AFTER a regex with quotes must still be caught
    withTempWorkspace({
      'a.js': [
        "const r = /['\"]/g;",
        'export const clash = r.source;',
      ].join('\n'),
      'entry.js': [
        "import { clash } from './a.js';",
        'const clash = 2;',
      ].join('\n'),
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /Duplicate top-level identifier "clash"/
      );
    });
  });

  it('rejects aliased imports, external imports, circular dependencies, and duplicate destructured/generator/comma identifiers', () => {
    withTempWorkspace({
      'a.js': 'export const foo = 1;\n',
      'entry.js': "import { foo as bar } from './a.js';\nconsole.log(bar);\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /Aliased import/
      );
    });

    withTempWorkspace({
      'entry.js': "import { readFile } from 'node:fs';\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /External import/
      );
    });

    withTempWorkspace({
      'a.js': "import { b } from './b.js';\nexport const a = b;\n",
      'b.js': "import { a } from './a.js';\nexport const b = a;\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'a.js'), rootDir: dir }),
        /Circular dependency/
      );
    });

    withTempWorkspace({
      'a.js': 'export const { dup } = { dup: 1 };\n',
      'entry.js': "import { dup } from './a.js';\nconst dup = 2;\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /Duplicate top-level identifier "dup"/
      );
    });

    withTempWorkspace({
      'a.js': 'export function* gen() { yield 1; }\n',
      'entry.js': "import { gen } from './a.js';\nfunction* gen() { yield 2; }\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /Duplicate top-level identifier "gen"/
      );
    });

    withTempWorkspace({
      'a.js': 'export const alpha = 1, beta = 2;\n',
      'entry.js': "import { alpha, beta } from './a.js';\nconst beta = 99;\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /Duplicate top-level identifier "beta"/
      );
    });

    withTempWorkspace({
      'a.js': 'export const {\n  nested: { deepVal = 1 },\n} = { nested: {} };\n',
      'entry.js': "import { deepVal } from './a.js';\nconst deepVal = 2;\n",
    }, dir => {
      assert.throws(
        () => bundleEntry({ entryPath: path.join(dir, 'entry.js'), rootDir: dir }),
        /Duplicate top-level identifier "deepVal"/
      );
    });
  });
});
