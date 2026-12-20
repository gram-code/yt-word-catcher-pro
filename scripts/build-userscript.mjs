#!/usr/bin/env node
/**
 * Zero-dependency deterministic userscript bundler.
 * Resolves the local ES module dependency graph starting from src/main.js
 * and emits a clean, unminified, GreasyFork-ready yt-word-catcher-pro.user.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = path.join(ROOT, 'src', 'main.js');
const META = path.join(ROOT, 'src', 'meta.user.js');
const OUT = path.join(ROOT, 'yt-word-catcher-pro.user.js');

const IMPORT_RE = /^import\s+\{[\s\S]*?\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
const TOP_LEVEL_DECL_RE = /^(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;

const visited = new Set();
const visiting = new Set();
const ordered = [];

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) {
    throw new Error(`External import "${spec}" in ${path.relative(ROOT, fromFile)} is not allowed in zero-dep userscript build.`);
  }
  const resolved = path.resolve(path.dirname(fromFile), spec);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Cannot resolve import "${spec}" from ${path.relative(ROOT, fromFile)}`);
  }
  return resolved;
}

function walk(filePath) {
  if (visited.has(filePath)) return;
  if (visiting.has(filePath)) {
    throw new Error(`Circular dependency detected involving ${path.relative(ROOT, filePath)}`);
  }
  visiting.add(filePath);
  const src = fs.readFileSync(filePath, 'utf8');
  for (const match of src.matchAll(IMPORT_RE)) {
    walk(resolveImport(filePath, match[1]));
  }
  visiting.delete(filePath);
  visited.add(filePath);
  ordered.push({ filePath, rel: path.relative(ROOT, filePath).replace(/\\/g, '/'), src });
}

function stripModuleSyntax(rel, src) {
  let body = src.replace(IMPORT_RE, '');
  // Reject any leftover import/re-export statements the regex didn't recognize.
  if (/^\s*import\s/m.test(body)) {
    throw new Error(`Unsupported import syntax in ${rel}`);
  }
  if (/^\s*export\s+(default|\*|\{)/m.test(body)) {
    throw new Error(`Unsupported export syntax in ${rel} (use named inline exports)`);
  }
  body = body.replace(/^export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm, '');
  return body.trim();
}

function indent(block, spaces = 2) {
  const pad = ' '.repeat(spaces);
  return block
    .split('\n')
    .map(line => (line.length ? pad + line : ''))
    .join('\n');
}

walk(ENTRY);

const metaBanner = fs.readFileSync(META, 'utf8').trimEnd();
const topLevelDecls = new Map();
const chunks = ordered.map(({ rel, src }) => {
  const cleaned = stripModuleSyntax(rel, src);
  for (const match of cleaned.matchAll(TOP_LEVEL_DECL_RE)) {
    const name = match[1];
    if (topLevelDecls.has(name)) {
      throw new Error(`Duplicate top-level identifier "${name}" in ${topLevelDecls.get(name)} and ${rel}`);
    }
    topLevelDecls.set(name, rel);
  }
  const header = `// --- ${rel} ---`;
  return `${indent(header)}\n\n${indent(cleaned)}`;
});

const bundle = `${metaBanner}\n\n(() => {\n  'use strict';\n\n${chunks.join('\n\n')}\n})();\n`;
fs.writeFileSync(OUT, bundle, 'utf8');

console.log(`Built ${path.relative(ROOT, OUT)} from ${ordered.length} modules (${bundle.split('\n').length} lines, ${Buffer.byteLength(bundle, 'utf8')} bytes).`);
