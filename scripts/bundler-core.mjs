/**
 * Zero-dependency deterministic ES module bundler shared across userscript
 * and browser extension targets (Chrome MV3, Firefox MV3, Safari Web Extension).
 */
import fs from 'node:fs';
import path from 'node:path';

const IMPORT_RE = /^import\s+\{[\s\S]*?\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
const TOP_LEVEL_DECL_RE = /^(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;

function resolveImport(rootDir, fromFile, spec) {
  if (!spec.startsWith('.')) {
    throw new Error(`External import "${spec}" in ${path.relative(rootDir, fromFile)} is not allowed in zero-dep build.`);
  }
  const resolved = path.resolve(path.dirname(fromFile), spec);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Cannot resolve import "${spec}" from ${path.relative(rootDir, fromFile)}`);
  }
  return resolved;
}

function stripModuleSyntax(rel, src) {
  let body = src.replace(IMPORT_RE, '');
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

export function bundleEntry({ entryPath, rootDir, banner = '' }) {
  const visited = new Set();
  const visiting = new Set();
  const ordered = [];

  function walk(filePath) {
    if (visited.has(filePath)) return;
    if (visiting.has(filePath)) {
      throw new Error(`Circular dependency detected involving ${path.relative(rootDir, filePath)}`);
    }
    visiting.add(filePath);
    const src = fs.readFileSync(filePath, 'utf8');
    for (const match of src.matchAll(IMPORT_RE)) {
      walk(resolveImport(rootDir, filePath, match[1]));
    }
    visiting.delete(filePath);
    visited.add(filePath);
    ordered.push({
      filePath,
      rel: path.relative(rootDir, filePath).replace(/\\/g, '/'),
      src,
    });
  }

  walk(entryPath);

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

  const prefix = banner ? `${banner.trimEnd()}\n\n` : '';
  const code = `${prefix}(() => {\n  'use strict';\n\n${chunks.join('\n\n')}\n})();\n`;
  return {
    code,
    moduleCount: ordered.length,
    modules: ordered.map(m => m.rel),
  };
}
