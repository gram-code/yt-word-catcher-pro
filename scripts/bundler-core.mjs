/**
 * Zero-dependency deterministic ES module bundler shared across userscript
 * and browser extension targets (Chrome MV3, Firefox MV3, Safari Web Extension).
 */
import fs from 'node:fs';
import path from 'node:path';

const NAMED_IMPORT_RE = /^\s*import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?\s*$/;
const TOP_LEVEL_FN_CLASS_RE = /^\s*(?:async\s+)?(?:function\s*\*?|class)\s+([A-Za-z_$][\w$]*)/;
const TOP_LEVEL_VAR_RE = /^\s*(const|let|var)\b/;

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
 * strings, template literals, regex literals, and block comments) so transforms
 * never corrupt multiline template strings, comments, or regexes containing
 * quotes/braces/keywords.
 */
function findTopLevelLineMask(src) {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const mask = new Array(lines.length).fill(false);
  let state = 'code'; // 'code' | 'single' | 'double' | 'template' | 'blockComment' | 'regex'
  let regexInClass = false;
  let braceDepth = 0;
  const tplBraceStack = [];
  const parenIsControlStack = [];
  let lastWord = '';
  let afterDot = false;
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
        if (ch === "'") { state = 'code'; canStartRegex = false; lastWord = ''; afterDot = false; }
        continue;
      }
      if (state === 'double') {
        if (ch === '\\') { i++; continue; }
        if (ch === '"') { state = 'code'; canStartRegex = false; lastWord = ''; afterDot = false; }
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
          afterDot = false;
          // Consume trailing regex flags (g, i, m, s, u, v, y, d)
          while (i + 1 < line.length && /[a-z]/i.test(line[i + 1])) i++;
        }
        continue;
      }
      if (state === 'template') {
        if (ch === '\\') { i++; continue; }
        if (ch === '`') { state = 'code'; canStartRegex = false; lastWord = ''; afterDot = false; continue; }
        if (ch === '$' && next === '{') {
          tplBraceStack.push(braceDepth);
          braceDepth++;
          state = 'code';
          canStartRegex = true;
          lastWord = '';
          afterDot = false;
          i++;
        }
        continue;
      }

      // state === 'code'
      if (/\s/.test(ch)) continue;
      if (ch === '/' && next === '/') break;
      if (ch === '/' && next === '*') { state = 'blockComment'; i++; continue; }
      if (ch === '/' && canStartRegex) { state = 'regex'; regexInClass = false; lastWord = ''; afterDot = false; continue; }
      if (ch === '.') { afterDot = true; lastWord = ''; canStartRegex = false; continue; }
      if (ch === "'") { state = 'single'; lastWord = ''; afterDot = false; continue; }
      if (ch === '"') { state = 'double'; lastWord = ''; afterDot = false; continue; }
      if (ch === '`') { state = 'template'; lastWord = ''; afterDot = false; continue; }
      if (ch === '{') { braceDepth++; canStartRegex = true; lastWord = ''; afterDot = false; continue; }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        lastWord = '';
        afterDot = false;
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
        if (afterDot) {
          // Member property access (e.g. obj.return / 2): never treated as a keyword.
          lastWord = '';
          canStartRegex = false;
          afterDot = false;
        } else {
          lastWord = word;
          canStartRegex = REGEX_PREV_KEYWORDS.has(word);
        }
        i = end - 1;
        continue;
      }
      if (/[0-9]/.test(ch)) {
        let end = i + 1;
        while (end < line.length && /[\w.]/.test(line[end])) end++;
        canStartRegex = false;
        lastWord = '';
        afterDot = false;
        i = end - 1;
        continue;
      }
      if (ch === '(') {
        parenIsControlStack.push(CONTROL_PAREN_KEYWORDS.has(lastWord));
        lastWord = '';
        afterDot = false;
        canStartRegex = true;
        continue;
      }
      if (ch === ')') {
        canStartRegex = parenIsControlStack.pop() === true;
        lastWord = '';
        afterDot = false;
        continue;
      }
      if (ch === ']') {
        canStartRegex = false;
        lastWord = '';
        afterDot = false;
        continue;
      }
      if (ch === '/' && !canStartRegex) {
        canStartRegex = true;
        lastWord = '';
        afterDot = false;
        continue;
      }
      afterDot = false;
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

/**
 * Extracts and strips ONLY top-level ES import statements (ignoring code-like
 * lines inside multiline template literals and block comments).
 */
function parseTopLevelImports(rel, rawSrc) {
  const src = rawSrc.replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  const topMask = findTopLevelLineMask(src);
  const imports = [];
  const keptLines = [];

  for (let i = 0; i < lines.length; i++) {
    if (!topMask[i] || !/^\s*import\b/.test(lines[i])) {
      keptLines.push(lines[i]);
      continue;
    }

    // Collect single-line or multiline named import block starting at top-level line i
    let block = lines[i];
    let endIdx = i;
    let match = block.match(NAMED_IMPORT_RE);
    while (!match && endIdx + 1 < lines.length && !/from\s+['"][^'"]+['"]\s*;?\s*$/.test(block)) {
      endIdx++;
      block += '\n' + lines[endIdx];
      match = block.match(NAMED_IMPORT_RE);
    }

    if (!match) {
      throw new Error(`Unsupported import syntax in ${rel}`);
    }
    const specifiers = match[1];
    if (/\bas\b/.test(specifiers)) {
      throw new Error(`Aliased import syntax ("as") is not supported in zero-dep bundler (${rel})`);
    }
    imports.push(match[2]);
    i = endIdx;
  }

  return { imports, body: keptLines.join('\n') };
}

function stripModuleSyntax(rel, rawSrc) {
  const { body } = parseTopLevelImports(rel, rawSrc);
  const lines = body.split('\n');
  const topMask = findTopLevelLineMask(body);

  const outLines = lines.map((line, idx) => {
    if (!topMask[idx]) return line;
    if (/^\s*import\b/.test(line)) {
      throw new Error(`Unsupported import syntax in ${rel}`);
    }
    if (/^\s*export\s+(default|\*|\{)/.test(line)) {
      throw new Error(`Unsupported export syntax in ${rel} (use named inline exports)`);
    }
    return line.replace(/^(\s*)export\s+(?=(?:async\s+)?(?:function\s*\*?|class|const|let|var)\b)/, '$1');
  });

  return outLines.join('\n').trim();
}

function splitTopLevelItems(inner) {
  const parts = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') { depth++; continue; }
    if (ch === '}' || ch === ']' || ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (ch === ',' && depth === 0) {
      parts.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(inner.slice(start));
  return parts;
}

function findTopLevelChar(str, target) {
  let depth = 0;
  let quote = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') { depth++; continue; }
    if (ch === '}' || ch === ']' || ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (depth === 0 && ch === target) return i;
  }
  return -1;
}

function extractBindingNames(pattern, out) {
  const trimmed = pattern.trim().replace(/^\.\.\./, '').trim();
  if (!trimmed) return;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const inner = trimmed.slice(1, -1);
    for (const rawPart of splitTopLevelItems(inner)) {
      const part = rawPart.trim();
      if (!part) continue;
      if (part.startsWith('...')) {
        extractBindingNames(part.slice(3), out);
        continue;
      }
      const colonIdx = findTopLevelChar(part, ':');
      const rhs = colonIdx >= 0 ? part.slice(colonIdx + 1) : part;
      const eqIdx = findTopLevelChar(rhs, '=');
      const binding = (eqIdx >= 0 ? rhs.slice(0, eqIdx) : rhs).trim();
      extractBindingNames(binding, out);
    }
    return;
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1);
    for (const rawPart of splitTopLevelItems(inner)) {
      const part = rawPart.trim();
      if (!part) continue;
      const eqIdx = findTopLevelChar(part, '=');
      const binding = (eqIdx >= 0 ? part.slice(0, eqIdx) : part).trim();
      extractBindingNames(binding, out);
    }
    return;
  }
  if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) {
    out.push(trimmed);
  }
}

/**
 * Extracts all bound identifier names from a top-level `const` / `let` / `var`
 * declaration starting at `startOffset` in `src` (handling comma-separated
 * declarators as well as multiline and nested destructuring patterns).
 */
function parseVarStatementBindings(src, startOffset, names) {
  let i = startOffset;
  const len = src.length;

  const skipWsAndComments = () => {
    while (i < len) {
      if (/\s/.test(src[i])) { i++; continue; }
      if (src[i] === '/' && src[i + 1] === '/') {
        while (i < len && src[i] !== '\n') i++;
        continue;
      }
      if (src[i] === '/' && src[i + 1] === '*') {
        i += 2;
        while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      break;
    }
  };

  // Skip `const` / `let` / `var`
  const kwMatch = src.slice(i).match(/^\s*(?:const|let|var)\b/);
  if (!kwMatch) return;
  i += kwMatch[0].length;

  while (i < len) {
    skipWsAndComments();
    if (i >= len) break;

    const patStart = i;
    if (src[i] === '{' || src[i] === '[') {
      const open = src[i];
      const close = open === '{' ? '}' : ']';
      let depth = 0;
      let quote = '';
      while (i < len) {
        const ch = src[i];
        if (quote) {
          if (ch === '\\') { i += 2; continue; }
          if (ch === quote) quote = '';
          i++;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i++; continue; }
        if (ch === open) depth++;
        else if (ch === close) {
          depth--;
          if (depth === 0) { i++; break; }
        }
        i++;
      }
      extractBindingNames(src.slice(patStart, i), names);
    } else if (/[A-Za-z_$]/.test(src[i])) {
      while (i < len && /[\w$]/.test(src[i])) i++;
      names.push(src.slice(patStart, i));
    } else {
      break;
    }

    skipWsAndComments();
    if (i < len && src[i] === '=') {
      i++;
      // Advance through initializer expression until top-level `,` or `;` or ASI newline.
      let depth = 0;
      let state = 'code';
      let regexInClass = false;
      const tplStack = [];
      let lastNonWs = '=';
      while (i < len) {
        const ch = src[i];
        const next = src[i + 1] || '';
        if (state === 'blockComment') {
          if (ch === '*' && next === '/') { state = 'code'; i += 2; continue; }
          i++; continue;
        }
        if (state === 'lineComment') {
          if (ch === '\n') { state = 'code'; continue; }
          i++; continue;
        }
        if (state === 'single' || state === 'double') {
          if (ch === '\\') { i += 2; continue; }
          if ((state === 'single' && ch === "'") || (state === 'double' && ch === '"')) {
            state = 'code';
            lastNonWs = ch;
          }
          i++; continue;
        }
        if (state === 'regex') {
          if (ch === '\\') { i += 2; continue; }
          if (regexInClass) { if (ch === ']') regexInClass = false; i++; continue; }
          if (ch === '[') { regexInClass = true; i++; continue; }
          if (ch === '/' || ch === '\n') { state = 'code'; lastNonWs = '/'; }
          i++; continue;
        }
        if (state === 'template') {
          if (ch === '\\') { i += 2; continue; }
          if (ch === '`') { state = 'code'; lastNonWs = '`'; i++; continue; }
          if (ch === '$' && next === '{') {
            tplStack.push(depth);
            depth++;
            state = 'code';
            lastNonWs = '{';
            i += 2;
            continue;
          }
          i++; continue;
        }

        if (ch === '/' && next === '/') { state = 'lineComment'; i += 2; continue; }
        if (ch === '/' && next === '*') { state = 'blockComment'; i += 2; continue; }
        if (ch === "'") { state = 'single'; i++; continue; }
        if (ch === '"') { state = 'double'; i++; continue; }
        if (ch === '`') { state = 'template'; i++; continue; }
        if (ch === '/' && REGEX_PREV_PUNCT.has(lastNonWs)) {
          state = 'regex'; regexInClass = false; i++; continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') { depth++; lastNonWs = ch; i++; continue; }
        if (ch === ')' || ch === ']' || ch === '}') {
          depth = Math.max(0, depth - 1);
          if (ch === '}' && tplStack.length && depth === tplStack[tplStack.length - 1]) {
            tplStack.pop();
            state = 'template';
          }
          lastNonWs = ch;
          i++;
          continue;
        }
        if (depth === 0) {
          if (ch === ';') return;
          if (ch === ',') { i++; break; }
          if (ch === '\n') {
            const rest = src.slice(i + 1);
            const continuesPrev = /[=+\-*/%&|^?:,.(]$/.test(lastNonWs);
            const continuesNext = /^\s*(?:[.?:\],)]|&&|\|\||\?\?|[+\-*/%&|^])/.test(rest);
            if (!continuesPrev && !continuesNext) return;
          }
        }
        if (!/\s/.test(ch)) lastNonWs = ch;
        i++;
      }
      if (i >= len || src[i - 1] !== ',') return;
      continue;
    }

    if (i < len && src[i] === ',') {
      i++;
      continue;
    }
    break;
  }
}

function collectTopLevelIdentifiers(cleaned) {
  const src = cleaned.replace(/\r\n/g, '\n');
  const names = [];
  const lines = src.split('\n');
  const topMask = findTopLevelLineMask(src);
  const lineOffsets = [];
  let pos = 0;
  for (const line of lines) {
    lineOffsets.push(pos);
    pos += line.length + 1;
  }

  for (let i = 0; i < lines.length; i++) {
    if (!topMask[i]) continue;
    const line = lines[i];
    const fnOrClass = line.match(TOP_LEVEL_FN_CLASS_RE);
    if (fnOrClass) {
      names.push(fnOrClass[1]);
      continue;
    }
    if (TOP_LEVEL_VAR_RE.test(line)) {
      parseVarStatementBindings(src, lineOffsets[i], names);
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
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const { imports } = parseTopLevelImports(rel, src);
    for (const spec of imports) {
      walk(resolveImport(rootDir, filePath, spec));
    }
    visiting.delete(filePath);
    visited.add(filePath);
    ordered.push({ filePath, rel, src });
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
