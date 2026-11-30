// Draws the app icons from code, so the repo needs no binary design files and no image library.
// Run with: npm run icons   (output: public/icons/*.png + cutline.ico)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'icons');

const BG_TOP = [13, 17, 23];
const BG_BOTTOM = [20, 29, 44];
const ACCENT = [77, 141, 255];
const INK = [240, 245, 255];

const insideRoundRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

const insideTriangle = (x, y, ax, ay, bx, by, cx, cy) => {
  const d1 = (x - bx) * (ay - by) - (ax - bx) * (y - by);
  const d2 = (x - cx) * (by - cy) - (bx - cx) * (y - cy);
  const d3 = (x - ax) * (cy - ay) - (cx - ax) * (y - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
};

/** Returns [r, g, b, a] for a point in the unit square. */
function sample(u, v, maskable) {
  const radius = maskable ? 0 : 0.2;
  if (!insideRoundRect(u, v, 0, 0, 1, 1, radius)) return [0, 0, 0, 0];

  const t = v;
  const bg = [
    BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t,
    BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t,
    BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t,
  ];

  const inset = maskable ? 0.19 : 0.13;
  const outer = insideRoundRect(u, v, inset, inset, 1 - inset, 1 - inset, 0.11);
  const inner = insideRoundRect(u, v, inset + 0.035, inset + 0.035, 1 - inset - 0.035, 1 - inset - 0.035, 0.09);
  if (outer && !inner) return [...ACCENT, 1];

  const play = maskable
    ? insideTriangle(u, v, 0.42, 0.36, 0.42, 0.64, 0.66, 0.5)
    : insideTriangle(u, v, 0.4, 0.34, 0.4, 0.66, 0.68, 0.5);
  if (play) return [...INK, 1];

  return [bg[0], bg[1], bg[2], 1];
}

function renderRgba(size, maskable) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const u = (x + (sx + 0.5) / sub) / size;
          const v = (y + (sy + 0.5) / sub) / size;
          const pixel = sample(u, v, maskable);
          const alpha = pixel[3]; // 0..1 in this file's sample()
          r += pixel[0] * alpha;
          g += pixel[1] * alpha;
          b += pixel[2] * alpha;
          a += alpha;
        }
      }
      const samples = sub * sub;
      const index = (y * size + x) * 4;
      rgba[index] = Math.round(a ? r / a : 0);
      rgba[index + 1] = Math.round(a ? g / a : 0);
      rgba[index + 2] = Math.round(a ? b / a : 0);
      rgba[index + 3] = Math.round((a / samples) * 255);
    }
  }
  return rgba;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function toPng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Windows .ico holding one PNG-compressed 256 px image (Vista and later). */
function toIco(png, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = entry[0];
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, png]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
];

const pngCache = new Map();
for (const target of targets) {
  const png = toPng(target.size, renderRgba(target.size, target.maskable));
  fs.writeFileSync(path.join(OUT_DIR, target.file), png);
  pngCache.set(target.size, png);
  console.log(`[icons] ${target.file} (${target.size}px, ${(png.length / 1024).toFixed(1)} kB)`);
}

const png256 = pngCache.get(512) ? toPng(256, renderRgba(256, false)) : null;
fs.writeFileSync(path.join(OUT_DIR, 'cutline.ico'), toIco(png256, 256));
console.log('[icons] cutline.ico (256px)');
