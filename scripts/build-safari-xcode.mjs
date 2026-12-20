#!/usr/bin/env node
/**
 * Builds the Safari Web Extension bundle and generates an Xcode wrapper project
 * in dist/safari-xcode using Apple's safari-web-extension-converter (macOS only).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAFARI_WEB_EXT = path.join(ROOT, 'dist', 'safari');
const XCODE_OUT = path.join(ROOT, 'dist', 'safari-xcode');

if (process.platform !== 'darwin') {
  console.error('Safari Xcode project generation requires macOS with Xcode installed.');
  process.exit(1);
}

execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-extensions.mjs'), '--target=safari'], {
  cwd: ROOT,
  stdio: 'inherit',
});

fs.rmSync(XCODE_OUT, { recursive: true, force: true });
fs.mkdirSync(XCODE_OUT, { recursive: true });

execFileSync(
  'xcrun',
  [
    'safari-web-extension-converter',
    SAFARI_WEB_EXT,
    '--project-location', XCODE_OUT,
    '--app-name', 'YT Word Catcher Pro',
    '--bundle-identifier', 'com.gramcode.ytwordcatcherpro',
    '--swift',
    '--no-open',
    '--no-prompt',
    '--force',
  ],
  { cwd: ROOT, stdio: 'inherit' }
);

console.log(`Generated Safari Xcode project at ${path.relative(ROOT, XCODE_OUT)}`);
