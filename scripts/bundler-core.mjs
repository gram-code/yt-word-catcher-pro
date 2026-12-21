/**
 * Zero-dependency deterministic ES module bundler shared across userscript
 * and browser extension targets (Chrome MV3, Firefox MV3, Safari Web Extension).
 */
import fs from 'node:fs';
import path from 'node:path';

const IMPORT_RE = /^import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
const TOP_LEVEL_DECL_RE = /^(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/;
const TOP_LEVEL_DESTRUCT_RE = /^(?:const|let|var)\s*[\[{]([^\]}]+)[\]}]/;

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

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'case', 'throw', 'typeof', 'void', 'delete',
  'in', 'instanceof', 'of', 'new', 'else', 'do', 'yield', 'await',
]);
const CONTROL_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with']);
const REGEX_PREV_PUNCT = new Set([
  '(', '[', '{', ',', ';', ':', '?', '=', '!', '&', '|', '^', '~', '+', '-', '*', '%', '<', '>',
]);

/**
 * Computes which lines start in normal top-level JS code (depth 0, outside
 * strings, template literals, regex literals, and block comments) so regex
 * transforms never corrupt multiline template strings, comments, or regexes
 * containing quotes/braces.
 */
function findTopLevelLineMask(src) {
  const lines = src.split('\n');
  const mask = new Array(lines.length).fill(false);
  let state = 'code'; // 'code' | 'single' | 'double' | 'template' | 'blockComment' | 'regex'
  let regexInClass = false;
  let braceDepth = 0;
  const tplBraceStack = [];
  const parenIsControlStack = [];
  let lastWord = '';
  let canStartRegex = true;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    mask[lineIdx] = (state === 'code' && braceDepth === 0);

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const next = line[i + 1] || '';

      if (state === 'blockComment') {
        if (ch === '*' && next === '/') {
          state = 'code';
          i++;
        }
        continue;
      }
      if (state === 'single') {
        if (ch === '\\') { i++; continue; }
        if (ch === "'") { state = 'code'; canStartRegex = false; lastWord = ''; }
        continue;
      }
      if (state === 'double') {
        if (ch === '\\') { i++; continue; }
        if (ch === '"') { state = 'code'; canStartRegex = false; lastWord = ''; }
        continue;
      }
      if (state === 'regex') {
        if (ch === '\\') { i++; continue; }
        if (regexInClass) {
          if (ch === ']') regexInClass = false;
          continue;
        }
        if (ch === '[') { regexInClass = true; continue; }
        if (ch === '/') {
          state = 'code';
          canStartRegex = false;
          lastWord = '';
          // Consume trailing regex flags (g, i, m, s, u, v, y, d)
          while (i + 1 < line.length && /[a-z]/i.test(line[i + 1])) i++;
        }
        continue;
      }
      if (state === 'template') {
        if (ch === '\\') { i++; continue; }
        if (ch === '`') { state = 'code'; canStartRegex = false; lastWord = ''; continue; }
        if (ch === '$' && next === '{') {
          tplBraceStack.push(braceDepth);
          braceDepth++;
          state = 'code';
          canStartRegex = true;
          lastWord = '';
          i++;
        }
        continue;
      }

      // state === 'code'
      if (/\s/.test(ch)) continue;
      if (ch === '/' && next === '/') break;
      if (ch === '/' && next === '*') { state = 'blockComment'; i++; continue; }
      if (ch === '/' && canStartRegex) { state = 'regex'; regexInClass = false; lastWord = ''; continue; }
      if (ch === "'") { state = 'single'; lastWord = ''; continue; }
      if (ch === '"') { state = 'double'; lastWord = ''; continue; }
      if (ch === '`') { state = 'template'; lastWord = ''; continue; }
      if (ch === '{') { braceDepth++; canStartRegex = true; lastWord = ''; continue; }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        lastWord = '';
        if (tplBraceStack.length && braceDepth === tplBraceStack[tplBraceStack.length - 1]) {
          tplBraceStack.pop();
          state = 'template';
        } else {
          canStartRegex = true;
        }
        continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        let end = i + 1;
        while (end < line.length && /[\w$]/.test(line[end])) end++;
        const word = line.slice(i, end);
        lastWord = word;
        canStartRegex = REGEX_PREV_KEYWORDS.has(word);
        i = end - 1;
        continue;
      }
      if (/[0-9]/.test(ch)) {
        let end = i + 1;
        while (end < line.length && /[\w.]/.test(line[end])) end++;
        canStartRegex = false;
        lastWord = '';
        i = end - 1;
        continue;
      }
      if (ch === '(') {
        parenIsControlStack.push(CONTROL_PAREN_KEYWORDS.has(lastWord));
        lastWord = '';
        canStartRegex = true;
        continue;
      }
      if (ch === ')') {
        canStartRegex = parenIsControlStack.pop() === true;
        lastWord = '';
        continue;
      }
      if (ch === ']') {
        canStartRegex = false;
        lastWord = '';
        continue;
      }
      if (ch === '/' && !canStartRegex) {
        canStartRegex = true;
        lastWord = '';
        continue;
      }
      if (REGEX_PREV_PUNCT.has(ch)) {
        canStartRegex = true;
        lastWord = '';
      } else {
        lastWord = '';
      }
    }
    // Single-line regex literals cannot cross unescaped line breaks
    if (state === 'regex') {
      state = 'code';
      regexInClass = false;
    }
  }
  return mask;
}

function stripModuleSyntax(rel, src) {
  for (const m of src.matchAll(IMPORT_RE)) {
    const specifiers = m[1];
    if (/\bas\b/.test(specifiers)) {
      throw new Error(`Aliased import syntax ("as") is not supported in zero-dep bundler (${rel})`);
    }
  }

  let body = src.replace(IMPORT_RE, '');
  const lines = body.split('\n');
  const topMask = findTopLevelLineMask(body);

  const outLines = lines.map((line, idx) => {
    if (!topMask[idx]) return line;
    if (/^\s*import\s/.test(line)) {
      throw new Error(`Unsupported import syntax in ${rel}`);
    }
    if (/^\s*export\s+(default|\*|\{)/.test(line)) {
      throw new Error(`Unsupported export syntax in ${rel} (use named inline exports)`);
    }
    return line.replace(/^export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/, '');
  });

  return outLines.join('\n').trim();
}

function collectTopLevelIdentifiers(cleaned) {
  const names = [];
  const lines = cleaned.split('\n');
  const topMask = findTopLevelLineMask(cleaned);

  for (let i = 0; i < lines.length; i++) {
    if (!topMask[i]) continue;
    const line = lines[i];
    const m = line.match(TOP_LEVEL_DECL_RE);
    if (m) {
      names.push(m[1]);
      continue;
    }
    const dm = line.match(TOP_LEVEL_DESTRUCT_RE);
    if (dm) {
      dm[1].split(',').forEach(part => {
        const cleanedPart = part.replace(/=[\s\S]*$/, '').replace(/^\.\.\./, '').trim();
        const alias = cleanedPart.includes(':') ? cleanedPart.split(':').pop().trim() : cleanedPart;
        if (/^[A-Za-z_$][\w$]*$/.test(alias)) names.push(alias);
      });
    }
  }
  return names;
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
      walk(resolveImport(rootDir, filePath, match[2]));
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
    for (const name of collectTopLevelIdentifiers(cleaned)) {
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
