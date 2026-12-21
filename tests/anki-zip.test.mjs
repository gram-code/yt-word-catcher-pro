import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AnkiExporter } from '../src/utils/anki-exporter.js';
import { ZipWriter } from '../src/utils/zip-writer.js';

describe('AnkiExporter & ZipWriter', () => {
  it('escapes HTML, strips TSV control characters, and rejects unsafe URLs', () => {
    const safeLine = AnkiExporter.entryToLine({
      w: '<img src=x\tonerror=1>',
      tr: 'line1\nline2\tcol',
      read: '<b>read</b>',
      ctx: 'Use <img src=x onerror=1> here',
      url: 'javascript:alert(1)',
    }, 'Video link');

    const cols = safeLine.split('\t');
    assert.equal(cols.length, 2);
    assert.equal(safeLine.includes('\n'), false);
    assert.equal(safeLine.includes('<img'), false);
    assert.equal(safeLine.includes('javascript:'), false);
    assert.ok(cols[0].includes('&lt;img'));

    const withExternalUrl = AnkiExporter.entryToLine({
      w: 'phish',
      tr: 'test',
      read: '',
      ctx: '',
      url: 'https://evil.example/steal',
    }, '▶ Video');
    assert.equal(withExternalUrl.includes('evil.example'), false);

    const withValidUrl = AnkiExporter.entryToLine({
      w: 'cat',
      tr: 'кот',
      read: '',
      ctx: 'black cat',
      url: 'https://youtu.be/dQw4w9WgXcQ?t=42\n\t',
    }, '▶ Video');
    assert.ok(withValidUrl.includes('href="https://youtu.be/dQw4w9WgXcQ?t=42"'));
    assert.ok(withValidUrl.includes('<b>cat</b>'));
  });

  it('prevents Zip Slip by filtering invalid pair keys and sets UTF-8 bit flag 0x0800', async () => {
    assert.equal(AnkiExporter.safeDeckFilename('../../evil'), 'anki-deck.txt');
    assert.equal(AnkiExporter.safeDeckFilename('ja-ru'), 'anki-ja-ru.txt');

    const { blob, totalCount } = AnkiExporter.buildBackupZip({
      '../../evil': [{ w: 'pwn', tr: 'bad' }],
      'en-ru': [{ w: 'hello', tr: 'привет', read: '', ctx: '', url: '' }],
    }, '▶ Video');

    assert.equal(totalCount, 1);
    assert.ok(blob);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dv = new DataView(bytes.buffer);
    // Local file header signature + UTF-8 flag (0x0800) at offset 6
    assert.equal(dv.getUint32(0, true), 0x04034b50);
    assert.equal(dv.getUint16(6, true), 0x0800);

    const text = new TextDecoder().decode(bytes);
    assert.equal(text.includes('evil'), false);
    assert.ok(text.includes('anki-en-ru.txt'));
  });

  it('respects studyLang for word boundaries, CJK substrings, and Turkish case in Anki export and backup ZIP', async () => {
    const enLine = AnkiExporter.entryToLine({
      w: 'is',
      tr: 'есть',
      read: '',
      ctx: 'This is an island',
      url: '',
    }, 'Video', 'en');
    assert.ok(enLine.includes('<i>This <b>is</b> an island</i>'));

    const jaLine = AnkiExporter.entryToLine({
      w: '猫',
      tr: 'cat',
      read: 'neko',
      ctx: '今日は猫が好きです',
      url: '',
    }, 'Video', 'ja');
    assert.ok(jaLine.includes('<i>今日は<b>猫</b>が好きです</i>'));

    const { blob, totalCount } = AnkiExporter.buildBackupZip({
      'tr-en': [{ w: 'istanbul', tr: 'Istanbul', read: '', ctx: 'İstanbul çok güzel', url: '' }],
      'en-ru': [{ w: 'is', tr: 'является', read: '', ctx: 'This is an island', url: '' }],
    }, 'Video');
    assert.equal(totalCount, 2);
    const text = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
    assert.ok(text.includes('<b>İstanbul</b> çok güzel'));
    assert.ok(text.includes('This <b>is</b> an island'));
  });

  it('computes standard IEEE CRC32', () => {
    const crc = ZipWriter.crc32(new TextEncoder().encode('123456789'));
    assert.equal(crc, 0xcbf43926);
  });

  it('escapes leading # in Anki front field and emits valid DOS dates & optional Deflate entries in ZipWriter', async () => {
    const hashLine = AnkiExporter.entryToLine({ w: '#shorts', tr: 'шортс', read: '', ctx: '#shorts clip', url: '' }, 'Video', 'en');
    assert.ok(hashLine.startsWith('&#35;shorts\t'));

    const { deflateRawSync } = await import('node:zlib');
    const raw = new TextEncoder().encode('hello '.repeat(100));
    const comp = new Uint8Array(deflateRawSync(raw, { level: 9 }));
    const zip = new ZipWriter();
    zip.add('compressed.txt', raw, { method: 8, compressedData: comp });
    const bytes = new Uint8Array(await zip.toBlob().arrayBuffer());
    const dv = new DataView(bytes.buffer);
    assert.equal(dv.getUint16(8, true), 8);      // Deflate method
    assert.equal(dv.getUint16(12, true), 0x0021); // Valid DOS date 1980-01-01
    assert.equal(dv.getUint32(18, true), comp.length);
    assert.equal(dv.getUint32(22, true), raw.length);
  });
});
