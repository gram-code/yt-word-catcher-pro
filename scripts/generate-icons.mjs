#!/usr/bin/env node
/**
 * Zero-dependency supersampled RGBA PNG icon generator for browser extensions.
 * Draws the YT Word Catcher Pro badge (dark rounded tile + golden open book)
 * at 16, 32, 48, and 128 px into extension/shared/icons/.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ZipWriter } from '../src/utils/zip-writer.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'extension', 'shared', 'icons');
const SIZES = [16, 32, 48, 128];

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(ZipWriter.crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdfRoundedBox(px, py, cx, cy, hx, hy, r) {
  const dx = Math.abs(px - cx) - hx + r;
  const dy = Math.abs(py - cy) - hy + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

// Evaluates RGBA [0..255] at normalized icon coordinate u, v in [0, 1].
function sampleIcon(u, v) {
  // Rounded dark square badge with subtle border
  const dOuter = sdfRoundedBox(u, v, 0.5, 0.5, 0.465, 0.465, 0.21);
  if (dOuter > 0) return [0, 0, 0, 0];

  let r = 24, g = 24, b = 27, a = 255; // #18181b
  if (dOuter > -0.032) {
    r = 63; g = 63; b = 70; // #3f3f46 border
  }

  // Stylized open book centered in [0.18..0.82] x [0.25..0.77]
  // Symmetric pages with a gentle curved spine dip at u = 0.5
  const s = Math.abs(u - 0.5); // distance from spine [0..0.5]
  if (s <= 0.325) {
    const t = s / 0.325; // 0 at spine, 1 at outer edge
    // Smooth curve higher away from spine, dipping gently at center spine
    const arch = 0.055 * (1 - Math.pow(1 - t, 2.2));
    const topY = 0.315 - arch;
    const botY = 0.755 - arch;

    if (v >= topY && v <= botY) {
      const inOuterBook = true;
      const spineThickness = 0.022;
      const borderX = 0.055;
      const borderY = 0.072;
      // Hollow page cutout on the right page (matching Material book icon look), solid left page
      const isRightPage = u > 0.5;
      const inRightHollow = isRightPage
        && s > spineThickness + 0.038
        && s < 0.325 - borderX
        && v > topY + borderY
        && v < botY - borderY;

      // Subtle central spine notch
      const inSpineGap = s < 0.012 && (v < topY + 0.045 || v > botY - 0.03);

      // Subtle ruled text lines on right hollow page for extra legibility at 48/128px
      const inPageLine = inRightHollow
        && s > 0.09 && s < 0.245
        && (Math.abs(v - (topY + 0.165)) < 0.022 || Math.abs(v - (topY + 0.265)) < 0.022);

      if (inOuterBook && !inSpineGap && (!inRightHollow || inPageLine)) {
        r = 255; g = 214; b = 0; // #ffd600 gold
      }
    }
  }

  return [r, g, b, a];
}

function renderIcon(size) {
  const aa = size <= 32 ? 6 : 4;
  const rgba = Buffer.alloc(size * size * 4);
  const samples = aa * aa;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < aa; sy++) {
        for (let sx = 0; sx < aa; sx++) {
          const u = (x + (sx + 0.5) / aa) / size;
          const v = (y + (sy + 0.5) / aa) / size;
          const [r, g, b, a] = sampleIcon(u, v);
          sr += r * (a / 255);
          sg += g * (a / 255);
          sb += b * (a / 255);
          sa += a;
        }
      }
      const alpha = sa / samples;
      const idx = (y * size + x) * 4;
      if (alpha > 0.5) {
        const norm = alpha / 255;
        rgba[idx] = Math.min(255, Math.round(sr / samples / norm));
        rgba[idx + 1] = Math.min(255, Math.round(sg / samples / norm));
        rgba[idx + 2] = Math.min(255, Math.round(sb / samples / norm));
        rgba[idx + 3] = Math.min(255, Math.round(alpha));
      }
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const outPath = path.join(OUT_DIR, `icon-${size}.png`);
  const png = renderIcon(size);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${path.relative(ROOT, outPath)} (${size}x${size}, ${png.byteLength} bytes)`);
}
