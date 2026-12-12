// Generates VANTA brand assets (SVG, PNG and ICO) without external dependencies.
// Usage: node scripts/generate-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Geometry in a 0..1 unit square.
const TILE_RADIUS = 0.23;
const MARK = [
  [0.2, 0.27],
  [0.355, 0.27],
  [0.5, 0.635],
  [0.645, 0.27],
  [0.8, 0.27],
  [0.565, 0.78],
  [0.435, 0.78],
];
const TILE_TOP = [0x17, 0x17, 0x1c];
const TILE_BOTTOM = [0x0c, 0x0c, 0x0f];
const BORDER = [0x2c, 0x2c, 0x34];
const MARK_TOP = [0xc4, 0xb5, 0xfd];
const MARK_BOTTOM = [0x7c, 0x3a, 0xed];

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function insideRoundedRect(x, y, inset, r) {
  const lo = inset;
  const hi = 1 - inset;
  if (x < lo || x > hi || y < lo || y > hi) return false;
  const cx = Math.min(Math.max(x, lo + r), hi - r);
  const cy = Math.min(Math.max(y, lo + r), hi - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function insidePolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function render(size, { tile = true } = {}) {
  const ss = size <= 32 ? 6 : 4;
  const px = Buffer.alloc(size * size * 4);
  const borderW = Math.max(1 / size, 0.012);
  for (let py = 0; py < size; py++) {
    for (let pxi = 0; pxi < size; pxi++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (pxi + (sx + 0.5) / ss) / size;
          const y = (py + (sy + 0.5) / ss) / size;
          let c = null;
          if (insidePolygon(x, y, MARK)) {
            c = lerp(MARK_TOP, MARK_BOTTOM, (y - 0.27) / 0.51);
          } else if (tile && insideRoundedRect(x, y, 0, TILE_RADIUS)) {
            c = insideRoundedRect(x, y, borderW, TILE_RADIUS - borderW)
              ? lerp(TILE_TOP, TILE_BOTTOM, y)
              : BORDER;
          }
          if (c) {
            r += c[0];
            g += c[1];
            b += c[2];
            a += 255;
          }
        }
      }
      const n = ss * ss;
      const o = (py * size + pxi) * 4;
      const alpha = a / n;
      const cov = a / 255 || 1;
      px[o] = Math.round(r / cov);
      px[o + 1] = Math.round(g / cov);
      px[o + 2] = Math.round(b / cov);
      px[o + 3] = Math.round(alpha);
    }
  }
  return px;
}

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const pts = MARK.map(([x, y]) => `${(x * 64).toFixed(2)},${(y * 64).toFixed(2)}`).join(" ");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17171c"/><stop offset="1" stop-color="#0c0c0f"/></linearGradient>
    <linearGradient id="m" x1="0" y1="${0.27 * 64}" x2="0" y2="${0.78 * 64}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#c4b5fd"/><stop offset="1" stop-color="#7c3aed"/></linearGradient>
  </defs>
  <rect x="0.5" y="0.5" width="63" height="63" rx="${TILE_RADIUS * 64}" fill="url(#t)" stroke="#2c2c34"/>
  <polygon points="${pts}" fill="url(#m)"/>
</svg>
`;
const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs><linearGradient id="m" x1="0" y1="${0.27 * 64}" x2="0" y2="${0.78 * 64}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#c4b5fd"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>
  <polygon points="${pts}" fill="url(#m)"/>
</svg>
`;

function write(rel, data) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log("wrote", rel, data.length, "bytes");
}

const icoSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
write("assets/brand/vanta.ico", ico(icoSizes.map((s) => ({ size: s, data: png(s, render(s)) }))));
write("assets/brand/vanta.svg", svg);
write("assets/brand/vanta-mark.svg", markSvg);
write("assets/brand/vanta-512.png", png(512, render(512)));
write("apps/web/public/favicon.svg", svg);
write("apps/web/public/apple-touch-icon.png", png(180, render(180)));
write("apps/web/public/icon-192.png", png(192, render(192)));
write("apps/web/public/icon-512.png", png(512, render(512)));
