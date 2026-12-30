import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x1c, 0x20, 0x23, 0xff];
const ROAD = [0x2f, 0x5a, 0x47, 0xff];
const CAR = [0xd9, 0x9b, 0x26, 0xff];
const HERO = [0xf5, 0xf3, 0xec, 0xff];

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function renderPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      let col = BG;
      if (ny > 0.24 && ny < 0.42) {
        col = ROAD;
        if (nx > 0.16 && nx < 0.44 && ny > 0.28 && ny < 0.38) col = CAR;
        if (nx > 0.62 && nx < 0.86 && ny > 0.28 && ny < 0.38) col = CAR;
      } else if (ny > 0.56 && ny < 0.74) {
        col = ROAD;
        if (nx > 0.28 && nx < 0.58 && ny > 0.60 && ny < 0.70) col = CAR;
      } else if (ny > 0.78 && ny < 0.90 && nx > 0.43 && nx < 0.57) {
        col = HERO;
      }
      const off = row + 1 + x * 4;
      raw[off] = col[0]; raw[off + 1] = col[1]; raw[off + 2] = col[2]; raw[off + 3] = col[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

for (const size of [180, 192, 512]) {
  writeFileSync(new URL(`../icons/app-${size}.png`, import.meta.url), renderPng(size));
}
