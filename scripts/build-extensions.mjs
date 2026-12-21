#!/usr/bin/env node
/**
 * Multi-target zero-dependency browser extension builder.
 * Emits unpacked MV3 extensions in dist/chrome and dist/firefox
 * from the shared src/ core + extension/ platform layer.
 * Pass --target=chrome|firefox|all and optional --pack to emit .zip packages.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ZipWriter } from '../src/utils/zip-writer.js';
import { bundleEntry } from './bundler-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT_DIR = path.join(ROOT, 'extension');
const SHARED_DIR = path.join(EXT_DIR, 'shared');
const TARGETS_DIR = path.join(EXT_DIR, 'targets');
const DIST_DIR = path.join(ROOT, 'dist');
const VALID_TARGETS = ['chrome', 'firefox'];

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function parseArgs(argv) {
  let targetArg = 'all';
  let pack = false;
  for (const arg of argv) {
    if (arg.startsWith('--target=')) targetArg = arg.slice('--target='.length);
    else if (arg === '--pack') pack = true;
  }
  const targets = targetArg === 'all' ? VALID_TARGETS : targetArg.split(',').map(s => s.trim()).filter(Boolean);
  for (const t of targets) {
    if (!VALID_TARGETS.includes(t)) {
      throw new Error(`Unknown extension target "${t}". Valid targets: ${VALID_TARGETS.join(', ')}, all`);
    }
  }
  return { targets, pack };
}

function copyDirRecursive(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.name !== '.DS_Store') {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function collectFiles(baseDir, currentDir = baseDir, out = []) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(baseDir, full, out);
    } else {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      out.push({ rel, full });
    }
  }
  return out;
}

async function packDirectoryToZip(dirPath, zipOutPath) {
  const zip = new ZipWriter();
  const files = collectFiles(dirPath).sort((a, b) => a.rel.localeCompare(b.rel));
  for (const { rel, full } of files) {
    const raw = new Uint8Array(fs.readFileSync(full));
    const deflated = new Uint8Array(zlib.deflateRawSync(raw, { level: 9 }));
    if (deflated.byteLength < raw.byteLength) {
      zip.add(rel, raw, { method: 8, compressedData: deflated });
    } else {
      zip.add(rel, raw);
    }
  }
  const blob = zip.toBlob();
  const buf = Buffer.from(await blob.arrayBuffer());
  fs.mkdirSync(path.dirname(zipOutPath), { recursive: true });
  fs.writeFileSync(zipOutPath, buf);
  return buf.byteLength;
}

async function main() {
  const { targets, pack } = parseArgs(process.argv.slice(2));

  const contentBundle = bundleEntry({
    entryPath: path.join(EXT_DIR, 'src', 'content-entry.js'),
    rootDir: ROOT,
    banner: `// YT Word Catcher Pro v${pkg.version} — Extension Content Script`,
  });
  const backgroundBundle = bundleEntry({
    entryPath: path.join(EXT_DIR, 'src', 'background.js'),
    rootDir: ROOT,
    banner: `// YT Word Catcher Pro v${pkg.version} — Extension Background Worker`,
  });
  const popupBundle = bundleEntry({
    entryPath: path.join(EXT_DIR, 'src', 'popup.js'),
    rootDir: ROOT,
    banner: `// YT Word Catcher Pro v${pkg.version} — Extension Toolbar Popup`,
  });
  const optionsBundle = bundleEntry({
    entryPath: path.join(EXT_DIR, 'src', 'options.js'),
    rootDir: ROOT,
    banner: `// YT Word Catcher Pro v${pkg.version} — Extension Options & Vocabulary Page`,
  });

  for (const target of targets) {
    const outDir = path.join(DIST_DIR, target);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });

    // Copy shared static assets (popup/options HTML & CSS, _locales, PNG icons)
    fs.copyFileSync(path.join(SHARED_DIR, 'popup.html'), path.join(outDir, 'popup.html'));
    fs.copyFileSync(path.join(SHARED_DIR, 'popup.css'), path.join(outDir, 'popup.css'));
    fs.copyFileSync(path.join(SHARED_DIR, 'options.html'), path.join(outDir, 'options.html'));
    copyDirRecursive(path.join(SHARED_DIR, '_locales'), path.join(outDir, '_locales'));
    const iconsDst = path.join(outDir, 'icons');
    fs.mkdirSync(iconsDst, { recursive: true });
    for (const file of fs.readdirSync(path.join(SHARED_DIR, 'icons'))) {
      if (file.endsWith('.png')) {
        fs.copyFileSync(path.join(SHARED_DIR, 'icons', file), path.join(iconsDst, file));
      }
    }

    // Emit bundled scripts
    fs.writeFileSync(path.join(outDir, 'content.js'), contentBundle.code, 'utf8');
    fs.writeFileSync(path.join(outDir, 'background.js'), backgroundBundle.code, 'utf8');
    fs.writeFileSync(path.join(outDir, 'popup.js'), popupBundle.code, 'utf8');
    fs.writeFileSync(path.join(outDir, 'options.js'), optionsBundle.code, 'utf8');

    // Verify source manifest version matches package.json (same strict check as userscript)
    const manifestPath = path.join(TARGETS_DIR, target, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.version !== pkg.version) {
      throw new Error(
        `Version mismatch: package.json is ${pkg.version} but ${path.relative(ROOT, manifestPath)} version is ${manifest.version}`
      );
    }
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

    console.log(
      `Built dist/${target} (content: ${contentBundle.moduleCount} mods, bg: ${backgroundBundle.moduleCount} mods, popup: ${popupBundle.moduleCount} mods, options: ${optionsBundle.moduleCount} mods)`
    );

    if (pack) {
      const packagesDir = path.join(DIST_DIR, 'packages');
      if (fs.existsSync(packagesDir)) {
        const prefix = `yt-word-catcher-pro-${target}-v`;
        for (const existing of fs.readdirSync(packagesDir)) {
          if (existing.startsWith(prefix) && existing.endsWith('.zip')) {
            fs.rmSync(path.join(packagesDir, existing), { force: true });
          }
        }
      }
      const zipPath = path.join(packagesDir, `yt-word-catcher-pro-${target}-v${pkg.version}.zip`);
      const bytes = await packDirectoryToZip(outDir, zipPath);
      console.log(`Packed ${path.relative(ROOT, zipPath)} (${bytes} bytes)`);
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
