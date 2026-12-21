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
        'const shadow = 1;',
        'export const notAnExport = 2;',
        '`;',
        '/*',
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
    });
  });

  it('rejects aliased imports, external imports, circular dependencies, and duplicate destructured identifiers', () => {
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
  });
});
