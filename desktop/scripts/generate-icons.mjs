import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopRoot, '..');
const outDir = path.join(desktopRoot, 'build-resources');
const sourceLogoPath = path.join(
  repoRoot,
  'public',
  'assets',
  'aistudio',
  'EASYFIRMS_software_logo___3_Dec_2026__11.03_am_11fccc06.png',
);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(pngBuf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!pngBuf.subarray(0, 8).equals(sig)) {
    throw new Error('Invalid PNG signature');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatParts = [];

  while (offset + 8 <= pngBuf.length) {
    const length = pngBuf.readUInt32BE(offset);
    const type = pngBuf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = pngBuf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType})`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
  const recon = Buffer.alloc(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const inRow = y * (stride + 1);
    const filterType = inflated[inRow];
    const outRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let i = 0; i < stride; i++) {
      const x = inflated[inRow + 1 + i];
      const a = i >= bpp ? recon[outRow + i - bpp] : 0;
      const b = y > 0 ? recon[prevRow + i] : 0;
      const c = y > 0 && i >= bpp ? recon[prevRow + i - bpp] : 0;

      let val = x;
      if (filterType === 1) val = (x + a) & 0xff;
      else if (filterType === 2) val = (x + b) & 0xff;
      else if (filterType === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      recon[outRow + i] = val;
    }
  }

  const rgba = Buffer.alloc(width * height * 4);
  if (bpp === 4) {
    recon.copy(rgba);
  } else {
    for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
      rgba[j] = recon[i];
      rgba[j + 1] = recon[i + 1];
      rgba[j + 2] = recon[i + 2];
      rgba[j + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function resizeRgbaWithRoundedCorners(src, targetSize, roundCorners = true) {
  const out = Buffer.alloc(targetSize * targetSize * 4);
  const scaleX = src.width / targetSize;
  const scaleY = src.height / targetSize;
  const radius = roundCorners ? targetSize * 0.18 : 0;

  for (let y = 0; y < targetSize; y++) {
    const sy = Math.min(src.height - 1, (y + 0.5) * scaleY);
    const y0 = Math.floor(sy);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const wy = sy - y0;

    for (let x = 0; x < targetSize; x++) {
      const sx = Math.min(src.width - 1, (x + 0.5) * scaleX);
      const x0 = Math.floor(sx);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const wx = sx - x0;

      const idx00 = (y0 * src.width + x0) * 4;
      const idx10 = (y0 * src.width + x1) * 4;
      const idx01 = (y1 * src.width + x0) * 4;
      const idx11 = (y1 * src.width + x1) * 4;

      const dstIdx = (y * targetSize + x) * 4;
      for (let ch = 0; ch < 4; ch++) {
        const top = src.rgba[idx00 + ch] * (1 - wx) + src.rgba[idx10 + ch] * wx;
        const bot = src.rgba[idx01 + ch] * (1 - wx) + src.rgba[idx11 + ch] * wx;
        out[dstIdx + ch] = Math.round(top * (1 - wy) + bot * wy);
      }

      if (roundCorners && radius > 0) {
        const cx = x < radius ? radius - x - 0.5 : x >= targetSize - radius ? x - (targetSize - radius) + 0.5 : 0;
        const cy = y < radius ? radius - y - 0.5 : y >= targetSize - radius ? y - (targetSize - radius) + 0.5 : 0;
        if (cx > 0 && cy > 0) {
          const dist = Math.hypot(cx, cy);
          if (dist > radius + 0.5) {
            out[dstIdx + 3] = 0;
          } else if (dist > radius - 0.5) {
            const cov = Math.max(0, Math.min(1, radius + 0.5 - dist));
            out[dstIdx + 3] = Math.round(out[dstIdx + 3] * cov);
          }
        }
      }
    }
  }
  return out;
}

function buildFallbackRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = Math.max(2, Math.floor(size * 0.2));
  const stroke = Math.max(2, Math.floor(size * 0.14));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inInner = x >= pad && x < size - pad && y >= pad && y < size - pad;
      const isWhite =
        inInner &&
        (x < pad + stroke ||
          y < pad + stroke ||
          y >= size - pad - stroke ||
          (Math.abs(y - Math.floor(size / 2)) <= Math.floor(stroke / 2) && x < size - pad - Math.floor(stroke * 0.5)));
      if (isWhite) {
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
        rgba[idx + 3] = 255;
      } else {
        rgba[idx] = 29;
        rgba[idx + 1] = 78;
        rgba[idx + 2] = 216;
        rgba[idx + 3] = 255;
      }
    }
  }
  return rgba;
}

function buildIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICON
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;
  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(entry.png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += entry.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

function buildIcnsFromPngs(chunks) {
  const bodyParts = chunks.map(({ type, png }) => {
    const hdr = Buffer.alloc(8);
    hdr.write(type, 0, 4, 'ascii');
    hdr.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([hdr, png]);
  });
  const totalLen = 8 + bodyParts.reduce((s, b) => s + b.length, 0);
  const rootHdr = Buffer.alloc(8);
  rootHdr.write('icns', 0, 4, 'ascii');
  rootHdr.writeUInt32BE(totalLen, 4);
  return Buffer.concat([rootHdr, ...bodyParts]);
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });

  let srcImage = null;
  if (fs.existsSync(sourceLogoPath)) {
    try {
      srcImage = decodePngToRgba(fs.readFileSync(sourceLogoPath));
    } catch (err) {
      console.warn('Could not decode source brand PNG, falling back to procedural icon:', err.message);
    }
  }

  const renderPng = (size, roundCorners = true) => {
    const rgba = srcImage ? resizeRgbaWithRoundedCorners(srcImage, size, roundCorners) : buildFallbackRgba(size);
    return encodeRgbaToPng(size, size, rgba);
  };

  const png32 = renderPng(32, true);
  const png512 = renderPng(512, true);
  fs.writeFileSync(path.join(outDir, 'tray-icon.png'), png32);
  fs.writeFileSync(path.join(outDir, 'icon.png'), png512);

  const icoEntries = [16, 32, 48, 64, 128, 256].map((size) => ({
    size,
    png: renderPng(size, true),
  }));
  fs.writeFileSync(path.join(outDir, 'icon.ico'), buildIcoFromPngs(icoEntries));

  const icnsChunks = [
    { type: 'ic07', png: renderPng(128, true) },
    { type: 'ic08', png: renderPng(256, true) },
    { type: 'ic09', png: png512 },
    { type: 'ic10', png: renderPng(1024, true) },
  ];
  fs.writeFileSync(path.join(outDir, 'icon.icns'), buildIcnsFromPngs(icnsChunks));

  console.log('Generated EASYFIRMS desktop icons (icon.png, tray-icon.png, icon.ico, icon.icns)');
}

main();
