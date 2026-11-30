// 纯 Node 生成应用图标（手写 PNG 编码 + SDF 抗锯齿），不依赖 Chrome / 图像库
// 主题：一张唱片封套，右侧压着一条红色侧标（帯 / obi）
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BUILD = path.join(ROOT, 'build');
const S = 1024;

/* ---------------- PNG 编码 ---------------- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------------- 形状（SDF 抗锯齿） ---------------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = e => { const t = clamp(0.5 - e, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdCircle(px, py, cx, cy, r) { return Math.hypot(px - cx, py - cy) - r; }

function blend(dst, i, r, g, b, a) {
  if (a <= 0) return;
  const ia = 1 - a;
  dst[i]     = Math.round(r * a + dst[i] * ia);
  dst[i + 1] = Math.round(g * a + dst[i + 1] * ia);
  dst[i + 2] = Math.round(b * a + dst[i + 2] * ia);
  dst[i + 3] = Math.round(255 * a + dst[i + 3] * ia);
}

/* ---------------- 配色 ---------------- */
const BG_TOP = [42, 56, 80];      // 深夜蓝（上）
const BG_BOT = [16, 22, 33];      // 深夜蓝（下）
const PAPER  = [247, 241, 230];   // 封套纸色
const SUN_HI = [245, 146, 78];    // 落日晚霞（上）
const SUN_LO = [226, 84, 63];     // 落日（下）
const INK    = [24, 32, 44];      // 城市剪影 / 地平线
const OBI_HI = [214, 66, 47];     // 侧标红（上）
const OBI_LO = [168, 42, 32];     // 侧标红（下）
const WHITE  = [255, 255, 255];

/* ---------------- 版面 ---------------- */
const cx = S / 2, cy = S / 2;
const PLATE_R = 228;

const JX = 470, JY = 512, JHW = 292, JHH = 292, JR = 16;   // 封套
const SUNX = 428, SUNY = 470, SUNR = 138;                   // 封套内的落日
const HORIZON = 566;                                        // 地平线
const OX = 736, OY = 512, OHW = 54, OHH = 296, OR = 5;      // 侧标

const px = Buffer.alloc(S * S * 4, 0);

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const fx = x + 0.5, fy = y + 0.5;

    // ---- 圆角底板（渐深夜色） ----
    const aPlate = smooth(sdRoundRect(fx, fy, cx, cy, S / 2, S / 2, PLATE_R));
    if (aPlate <= 0) continue;
    const tb = clamp(fy / S, 0, 1);
    blend(px, i, lerp(BG_TOP[0], BG_BOT[0], tb), lerp(BG_TOP[1], BG_BOT[1], tb), lerp(BG_TOP[2], BG_BOT[2], tb), aPlate);

    // ---- 封套 ----
    const aJ = smooth(sdRoundRect(fx, fy, JX, JY, JHW, JHH, JR));
    let inJ = 0;
    if (aJ > 0) {
      blend(px, i, PAPER[0], PAPER[1], PAPER[2], aJ * aPlate);
      inJ = aJ * aPlate;

      // 落日
      const aS = smooth(sdCircle(fx, fy, SUNX, SUNY, SUNR));
      if (aS > 0) {
        const tt = clamp((fy - (SUNY - SUNR)) / (SUNR * 2), 0, 1);
        blend(px, i, lerp(SUN_HI[0], SUN_LO[0], tt), lerp(SUN_HI[1], SUN_LO[1], tt), lerp(SUN_HI[2], SUN_LO[2], tt), aS * inJ);
      }

      // 地平线下的海面 / 地面
      const aH = smooth(sdRoundRect(fx, fy, JX, HORIZON + 160, JHW + 10, 160, 0));
      if (aH > 0) blend(px, i, INK[0], INK[1], INK[2], aH * inJ);

      // 城市剪影（三栋楼，压在地平线上）
      const towers = [
        [JX - 190, HORIZON, 34, 96],
        [JX - 118, HORIZON, 26, 62],
        [JX - 62,  HORIZON, 30, 78],
        [JX + 6,   HORIZON, 22, 48],
        [JX + 62,  HORIZON, 28, 70]
      ];
      for (const [tx, ty, tw, th] of towers) {
        const aT = smooth(sdRoundRect(fx, fy, tx, ty - th / 2, tw, th / 2, 2));
        if (aT > 0) blend(px, i, INK[0], INK[1], INK[2], aT * inJ);
      }

      // 封套内细边（环带，避免出现断续的斜线）
      const dOut = sdRoundRect(fx, fy, JX, JY, JHW - 18, JHH - 18, JR);
      const dIn = sdRoundRect(fx, fy, JX, JY, JHW - 20, JHH - 20, JR);
      const aEdge = Math.max(0, smooth(dOut) - smooth(dIn));
      if (aEdge > 0) blend(px, i, 208, 196, 178, aEdge * inJ * 0.9);
    }

    // ---- 侧标（盖住封套右缘） ----
    const aO = smooth(sdRoundRect(fx, fy, OX, OY, OHW, OHH, OR));
    if (aO > 0) {
      const to = clamp((fy - (OY - OHH)) / (OHH * 2), 0, 1);
      blend(px, i, lerp(OBI_HI[0], OBI_LO[0], to), lerp(OBI_HI[1], OBI_LO[1], to), lerp(OBI_HI[2], OBI_LO[2], to), aO * aPlate);

      const onO = aO * aPlate;
      // 侧标上的竖排「文字」：几道白短线
      for (const ly of [286, 342, 398, 454, 510]) {
        const aL = smooth(sdRoundRect(fx, fy, OX, ly, 30, 6, 3));
        if (aL > 0) blend(px, i, WHITE[0], WHITE[1], WHITE[2], aL * onO * 0.94);
      }
      // 侧标顶部：一个短标记（品类色条）
      const aTop = smooth(sdRoundRect(fx, fy, OX, 250, 33, 5, 2));
      if (aTop > 0) blend(px, i, 255, 232, 190, aTop * onO * 0.9);
      // 侧标底部：厂牌小方块
      const aLogo = smooth(sdRoundRect(fx, fy, OX, 726, 25, 25, 3));
      if (aLogo > 0) blend(px, i, WHITE[0], WHITE[1], WHITE[2], aLogo * onO * 0.92);
      const aLogo2 = smooth(sdRoundRect(fx, fy, OX, 726, 13, 13, 2));
      if (aLogo2 > 0) blend(px, i, lerp(OBI_HI[0], OBI_LO[0], 0.5), lerp(OBI_HI[1], OBI_LO[1], 0.5), lerp(OBI_HI[2], OBI_LO[2], 0.5), aLogo2 * onO);
    }
  }
}

fs.mkdirSync(BUILD, { recursive: true });
const out = path.join(BUILD, 'icon.png');
fs.writeFileSync(out, encodePNG(S, S, px));
console.log('已生成', out, fs.statSync(out).size, 'bytes');

console.log('四角 alpha:', px[3], px[(S - 1) * 4 + 3], px[((S - 1) * S) * 4 + 3], px[(S * S - 1) * 4 + 3]);
console.log('中心 alpha:', px[((S / 2 | 0) * S + (S / 2 | 0)) * 4 + 3]);
console.log('侧标处 RGB:', px[((512 | 0) * S + 736) * 4], px[((512 | 0) * S + 736) * 4 + 1], px[((512 | 0) * S + 736) * 4 + 2]);
