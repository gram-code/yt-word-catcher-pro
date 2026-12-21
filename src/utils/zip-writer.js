export class ZipWriter {
  static _crc32Table = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  constructor() {
    this.files = [];
  }

  add(filename, content, { method = 0, compressedData = null } = {}) {
    const data = content instanceof Uint8Array
      ? content
      : new TextEncoder().encode(String(content ?? ''));
    const nameBytes = new TextEncoder().encode(filename);
    const payload = (method === 8 && compressedData instanceof Uint8Array) ? compressedData : data;
    const finalMethod = (method === 8 && compressedData instanceof Uint8Array) ? 8 : 0;
    this.files.push({ nameBytes, data, payload, method: finalMethod });
  }

  static crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = this._crc32Table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  toBlob() {
    const fileParts = [];
    const cdParts = [];
    let offset = 0;
    // Valid deterministic DOS date: 1980-01-01 (day=1, month=1, year=0 -> 0x0021).
    const dosTime = 0x0000;
    const dosDate = 0x0021;

    for (const f of this.files) {
      const crc = ZipWriter.crc32(f.data);
      const rawSize = f.data.length;
      const compSize = f.payload.length;

      const lh = new Uint8Array(30);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, f.method, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, compSize, true);
      lv.setUint32(22, rawSize, true);
      lv.setUint16(26, f.nameBytes.length, true);

      fileParts.push(lh, f.nameBytes, f.payload);

      const cd = new Uint8Array(46);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
      cv.setUint16(10, f.method, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, compSize, true);
      cv.setUint32(24, rawSize, true);
      cv.setUint16(28, f.nameBytes.length, true);
      cv.setUint32(42, offset, true);

      cdParts.push(cd, f.nameBytes);
      offset += 30 + f.nameBytes.length + compSize;
    }

    const cdOffset = offset;
    let cdSize = 0;
    for (const p of cdParts) cdSize += p.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, this.files.length, true);
    ev.setUint16(10, this.files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, cdOffset, true);

    return new Blob([...fileParts, ...cdParts, eocd], { type: 'application/zip' });
  }
}
