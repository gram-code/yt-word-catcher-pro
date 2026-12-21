#!/usr/bin/env node
/**
 * Zero-dependency deterministic userscript bundler.
 * Resolves the local ES module dependency graph starting from src/main.js
 * and emits a clean, unminified, GreasyFork-ready yt-word-catcher-pro.user.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleEntry } from './bundler-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = path.join(ROOT, 'src', 'main.js');
const META = path.join(ROOT, 'src', 'meta.user.js');
const OUT = path.join(ROOT, 'yt-word-catcher-pro.user.js');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const banner = fs.readFileSync(META, 'utf8');
const metaVerMatch = banner.match(/^\/\/ @version\s+(\S+)\s*$/m);
if (!metaVerMatch || metaVerMatch[1] !== pkg.version) {
  throw new Error(
    `Version mismatch: package.json is ${pkg.version} but src/meta.user.js @version is ${metaVerMatch ? metaVerMatch[1] : 'missing'}`
  );
}
const { code, moduleCount } = bundleEntry({
  entryPath: ENTRY,
  rootDir: ROOT,
  banner,
});

fs.writeFileSync(OUT, code, 'utf8');
console.log(`Built ${path.relative(ROOT, OUT)} from ${moduleCount} modules (${code.split('\n').length} lines, ${Buffer.byteLength(code, 'utf8')} bytes).`);
