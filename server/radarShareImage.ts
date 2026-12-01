import zlib from 'zlib';
import { RadarJob } from './radarTypes.js';

const WIDTH = 1200;
const HEIGHT = 630;

// Clean 5x7 uppercase/ASCII bitmap glyphs (each row is 5 bits, 7 rows)
const FONT_5X7: Record<string, number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  'A': [14, 17, 17, 31, 17, 17, 17],
  'B': [30, 17, 17, 30, 17, 17, 30],
  'C': [14, 17, 16, 16, 16, 17, 14],
  'D': [30, 17, 17, 17, 17, 17, 30],
  'E': [31, 16, 16, 30, 16, 16, 31],
  'F': [31, 16, 16, 30, 16, 16, 16],
  'G': [14, 17, 16, 23, 17, 17, 15],
  'H': [17, 17, 17, 31, 17, 17, 17],
  'I': [14, 4, 4, 4, 4, 4, 14],
  'J': [7, 2, 2, 2, 18, 18, 12],
  'K': [17, 18, 20, 24, 20, 18, 17],
  'L': [16, 16, 16, 16, 16, 16, 31],
  'M': [17, 27, 21, 21, 17, 17, 17],
  'N': [17, 25, 21, 19, 17, 17, 17],
  'O': [14, 17, 17, 17, 17, 17, 14],
  'P': [30, 17, 17, 30, 16, 16, 16],
  'Q': [14, 17, 17, 17, 21, 18, 13],
  'R': [30, 17, 17, 30, 20, 18, 17],
  'S': [15, 16, 16, 14, 1, 1, 30],
  'T': [31, 4, 4, 4, 4, 4, 4],
  'U': [17, 17, 17, 17, 17, 17, 14],
  'V': [17, 17, 17, 17, 17, 10, 4],
  'W': [17, 17, 17, 21, 21, 27, 17],
  'X': [17, 17, 10, 4, 10, 17, 17],
  'Y': [17, 17, 10, 4, 4, 4, 4],
  'Z': [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 6, 8, 16, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '>': [16, 8, 4, 2, 4, 8, 16],
  '<': [2, 4, 8, 16, 8, 4, 2],
  ':': [0, 4, 4, 0, 4, 4, 0],
  '.': [0, 0, 0, 0, 0, 4, 4],
  ',': [0, 0, 0, 0, 4, 4, 8],
  '/': [1, 2, 2, 4, 8, 8, 16],
  '(': [2, 4, 8, 8, 8, 4, 2],
  ')': [8, 4, 2, 2, 2, 4, 8],
  '|': [4, 4, 4, 4, 4, 4, 4],
  '+': [0, 4, 4, 31, 4, 4, 0],
  '_': [0, 0, 0, 0, 0, 0, 31],
  '#': [10, 31, 10, 10, 31, 10, 0],
  '&': [12, 18, 20, 8, 21, 18, 13],
  '%': [25, 25, 2, 4, 8, 19, 19],
  '*': [0, 21, 14, 31, 14, 21, 0]
};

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

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function blendPixel(
  pixels: Uint8Array,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number
) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT || a <= 0) return;
  const idx = (y * WIDTH + x) * 4;
  if (a >= 1) {
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    pixels[idx + 3] = 255;
    return;
  }
  const inv = 1 - a;
  pixels[idx] = Math.round(pixels[idx] * inv + r * a);
  pixels[idx + 1] = Math.round(pixels[idx + 1] * inv + g * a);
  pixels[idx + 2] = Math.round(pixels[idx + 2] * inv + b * a);
  pixels[idx + 3] = 255;
}

function fillRect(
  pixels: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
  a = 1
) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(WIDTH, Math.ceil(x + w));
  const y1 = Math.min(HEIGHT, Math.ceil(y + h));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      blendPixel(pixels, px, py, r, g, b, a);
    }
  }
}

function fillRoundedRect(
  pixels: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  r: number,
  g: number,
  b: number,
  a = 1
) {
  const rad = Math.min(radius, w / 2, h / 2);
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(WIDTH, Math.ceil(x + w));
  const y1 = Math.min(HEIGHT, Math.ceil(y + h));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      let dx = 0;
      let dy = 0;
      if (px < x + rad) dx = x + rad - px;
      else if (px > x + w - rad) dx = px - (x + w - rad);
      if (py < y + rad) dy = y + rad - py;
      else if (py > y + h - rad) dy = py - (y + h - rad);
      if (dx * dx + dy * dy <= rad * rad) {
        blendPixel(pixels, px, py, r, g, b, a);
      }
    }
  }
}

function strokeRoundedRect(
  pixels: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  thickness: number,
  r: number,
  g: number,
  b: number,
  a = 1
) {
  const rad = Math.min(radius, w / 2, h / 2);
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(WIDTH, Math.ceil(x + w));
  const y1 = Math.min(HEIGHT, Math.ceil(y + h));
  const innerX = x + thickness;
  const innerY = y + thickness;
  const innerW = w - thickness * 2;
  const innerH = h - thickness * 2;
  const innerRad = Math.max(0, rad - thickness);

  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      let dx = 0;
      let dy = 0;
      if (px < x + rad) dx = x + rad - px;
      else if (px > x + w - rad) dx = px - (x + w - rad);
      if (py < y + rad) dy = y + rad - py;
      else if (py > y + h - rad) dy = py - (y + h - rad);
      if (dx * dx + dy * dy > rad * rad) continue;

      let idx = 0;
      let idy = 0;
      if (px < innerX + innerRad) idx = innerX + innerRad - px;
      else if (px > innerX + innerW - innerRad) idx = px - (innerX + innerW - innerRad);
      if (py < innerY + innerRad) idy = innerY + innerRad - py;
      else if (py > innerY + innerH - innerRad) idy = py - (innerY + innerH - innerRad);
      const insideInner =
        px >= innerX &&
        px <= innerX + innerW &&
        py >= innerY &&
        py <= innerY + innerH &&
        idx * idx + idy * idy <= innerRad * innerRad;
      if (!insideInner) {
        blendPixel(pixels, px, py, r, g, b, a);
      }
    }
  }
}

function drawCircleRing(
  pixels: Uint8Array,
  cx: number,
  cy: number,
  radius: number,
  thickness: number,
  r: number,
  g: number,
  b: number,
  a: number
) {
  const rMin = (radius - thickness / 2) ** 2;
  const rMax = (radius + thickness / 2) ** 2;
  const x0 = Math.max(0, Math.floor(cx - radius - thickness));
  const x1 = Math.min(WIDTH - 1, Math.ceil(cx + radius + thickness));
  const y0 = Math.max(0, Math.floor(cy - radius - thickness));
  const y1 = Math.min(HEIGHT - 1, Math.ceil(cy + radius + thickness));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dist2 = (px - cx) ** 2 + (py - cy) ** 2;
      if (dist2 >= rMin && dist2 <= rMax) {
        blendPixel(pixels, px, py, r, g, b, a);
      }
    }
  }
}

function drawText(
  pixels: Uint8Array,
  text: string,
  x: number,
  y: number,
  scale: number,
  r: number,
  g: number,
  b: number,
  maxWidth = 1080,
  a = 1
): number {
  const upper = text.toUpperCase();
  const charStep = 6 * scale;
  const maxChars = Math.max(1, Math.floor(maxWidth / charStep));
  const display = upper.length > maxChars && maxChars > 3
    ? `${upper.slice(0, maxChars - 3).trim()}...`
    : upper.slice(0, maxChars);

  let curX = Math.round(x);
  for (let i = 0; i < display.length; i++) {
    const ch = display[i];
    const glyph = FONT_5X7[ch] || FONT_5X7[' '];
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (bits & (1 << (4 - col))) {
          fillRect(
            pixels,
            curX + col * scale,
            Math.round(y) + row * scale,
            scale,
            scale,
            r,
            g,
            b,
            a
          );
        }
      }
    }
    curX += charStep;
  }
  return curX - Math.round(x);
}

function formatPrettyDate(isoDate: string): string {
  try {
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).toUpperCase();
  } catch {
    return isoDate;
  }
}

export function renderRadarSharePngBuffer(radar: RadarJob): Buffer {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);

  // 1. Background vertical & radial gradient (deep obsidian to royal navy)
  for (let y = 0; y < HEIGHT; y++) {
    const ty = y / HEIGHT;
    for (let x = 0; x < WIDTH; x++) {
      const tx = x / WIDTH;
      const distRadar = Math.hypot(x - 980, y - 300);
      const glow = Math.max(0, 1 - distRadar / 420);
      const r = Math.min(255, Math.round(3 + tx * 8 + glow * 14));
      const g = Math.min(255, Math.round(8 + ty * 8 + glow * 34));
      const b = Math.min(255, Math.round(22 + tx * 24 + glow * 85));
      const idx = (y * WIDTH + x) * 4;
      pixels[idx] = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = 255;
    }
  }

  // 2. Stylized concentric radar arcs & express train silhouette on right
  for (const radius of [75, 130, 185, 240, 295]) {
    drawCircleRing(pixels, 995, 295, radius, 2, 59, 130, 246, 0.28);
  }
  // Glowing blue track lines running diagonally into the right background
  for (let x = 760; x < 1180; x++) {
    const y1 = Math.round(470 - (x - 760) * 0.24);
    const y2 = y1 + 14;
    fillRect(pixels, x, y1, 2, 2, 96, 165, 250, 0.45);
    fillRect(pixels, x, y2, 2, 2, 59, 130, 246, 0.3);
  }
  // Stylized streamlined express train icon silhouette on right
  fillRoundedRect(pixels, 880, 315, 240, 44, 14, 37, 99, 235, 0.72);
  fillRoundedRect(pixels, 896, 326, 32, 16, 4, 191, 219, 254, 0.85);
  fillRoundedRect(pixels, 938, 326, 32, 16, 4, 191, 219, 254, 0.85);
  fillRoundedRect(pixels, 980, 326, 32, 16, 4, 191, 219, 254, 0.85);
  fillRoundedRect(pixels, 1022, 326, 32, 16, 4, 191, 219, 254, 0.85);
  fillRoundedRect(pixels, 1070, 325, 36, 18, 6, 15, 23, 42, 0.85);
  fillRect(pixels, 882, 348, 232, 4, 147, 197, 253, 0.9);

  // Outer card frame border
  strokeRoundedRect(pixels, 18, 18, WIDTH - 36, HEIGHT - 36, 24, 2, 59, 130, 246, 0.42);

  // 3. Brand header ("SEATSCOUT" + emblem)
  const padX = 52;
  fillRoundedRect(pixels, padX, 46, 48, 48, 12, 37, 99, 235, 1);
  drawCircleRing(pixels, padX + 24, 70, 6, 2.5, 255, 255, 255, 1);
  drawCircleRing(pixels, padX + 24, 70, 14, 2, 219, 234, 254, 0.9);

  const wSeat = drawText(pixels, 'SEAT', padX + 64, 52, 4, 255, 255, 255, 300);
  drawText(pixels, 'SCOUT', padX + 64 + wSeat, 52, 4, 96, 165, 250, 300);
  drawText(pixels, 'LIVE IRCTC BERTH & CURRENT BOOKING RADAR', padX + 64, 86, 2, 148, 163, 184, 620);

  // Status badge on top-right
  const isSeatFound = radar.status === 'SEAT_FOUND';
  const isPaused = radar.status === 'PAUSED' || radar.status === 'STOPPED';
  const statusBadgeText = isSeatFound
    ? 'SEATS AVAILABLE'
    : isPaused
      ? 'RADAR PAUSED'
      : '24/7 RADAR ACTIVE';
  const badgeW = statusBadgeText.length * 12 + 44;
  const badgeX = WIDTH - padX - badgeW;
  if (isSeatFound) {
    fillRoundedRect(pixels, badgeX, 50, badgeW, 38, 18, 16, 185, 129, 0.25);
    strokeRoundedRect(pixels, badgeX, 50, badgeW, 38, 18, 2, 52, 211, 153, 0.85);
    drawText(pixels, statusBadgeText, badgeX + 22, 62, 2, 110, 231, 183, badgeW);
  } else if (isPaused) {
    fillRoundedRect(pixels, badgeX, 50, badgeW, 38, 18, 245, 158, 11, 0.22);
    strokeRoundedRect(pixels, badgeX, 50, badgeW, 38, 18, 2, 251, 191, 36, 0.8);
    drawText(pixels, statusBadgeText, badgeX + 22, 62, 2, 252, 211, 77, badgeW);
  } else {
    fillRoundedRect(pixels, badgeX, 50, badgeW, 38, 18, 37, 99, 235, 0.25);
    strokeRoundedRect(pixels, badgeX, 50, badgeW, 38, 18, 2, 96, 165, 250, 0.85);
    drawText(pixels, statusBadgeText, badgeX + 22, 62, 2, 147, 197, 253, badgeW);
  }

  // 4. Primary Route or Train Title
  const fromFull = radar.fromName && radar.fromName !== radar.fromCode
    ? `${radar.fromName} (${radar.fromCode})`
    : radar.fromCode;
  const toFull = radar.toName && radar.toName !== radar.toCode
    ? `${radar.toName} (${radar.toCode})`
    : radar.toCode;

  if (radar.mode === 'ROUTE') {
    drawText(pixels, `${radar.fromCode} -> ${radar.toCode}`, padX, 128, 6, 255, 255, 255, 760);
    drawText(pixels, `${fromFull} TO ${toFull}`, padX, 184, 2, 203, 213, 225, 760);
  } else {
    const trainTitle = `#${radar.trainNumber || ''} ${radar.trainName || 'TRAIN RADAR'}`.trim();
    drawText(pixels, trainTitle, padX, 130, 5, 255, 255, 255, 760);
    drawText(pixels, `${fromFull} -> ${toFull}`, padX, 182, 2, 203, 213, 225, 760);
  }

  // 5. Metadata Boxes (Date, Class, Quota, Mode)
  const metaBoxes = [
    { label: 'JOURNEY DATE', val: formatPrettyDate(radar.journeyDate) },
    { label: 'CLASS', val: radar.travelClass === 'ANY' ? 'ANY CLASS' : radar.travelClass },
    { label: 'QUOTA', val: radar.quota },
    { label: 'SCOPE', val: radar.mode === 'ROUTE' ? `${radar.monitoredTrains?.length || 1} TRAINS` : 'SINGLE TRAIN' }
  ];

  let mx = padX;
  const my = 222;
  const mw = 186;
  const mh = 66;
  for (const m of metaBoxes) {
    fillRoundedRect(pixels, mx, my, mw, mh, 12, 15, 23, 42, 0.85);
    strokeRoundedRect(pixels, mx, my, mw, mh, 12, 1, 59, 130, 246, 0.35);
    drawText(pixels, m.label, mx + 14, my + 13, 1.5 > 1 ? 2 : 2, 148, 163, 184, mw - 24);
    drawText(pixels, m.val, mx + 14, my + 38, 2, 248, 250, 252, mw - 24);
    mx += mw + 14;
  }

  // 6. Live Availability Panel
  const panelY = 310;
  const panelW = 786;
  const panelH = 228;
  fillRoundedRect(pixels, padX, panelY, panelW, panelH, 16, 7, 14, 32, 0.88);
  strokeRoundedRect(
    pixels,
    padX,
    panelY,
    panelW,
    panelH,
    16,
    2,
    isSeatFound ? 52 : 59,
    isSeatFound ? 211 : 130,
    isSeatFound ? 153 : 246,
    0.45
  );

  const allAvail = radar.foundSeatInfo?.allAvailableTrains || [];
  const monitoredAvail = (radar.monitoredTrains || []).filter(
    (t) => t.lastStatus === 'AVAILABLE' || t.lastStatus === 'CURR_AVBL'
  );

  interface LineInfo {
    left: string;
    right: string;
  }
  const rows: LineInfo[] = [];

  if (allAvail.length > 0) {
    for (const t of allAvail.slice(0, 3)) {
      const seatWord = t.seatsCount === 1 ? 'SEAT' : 'SEATS';
      const clsStr = t.travelClass ? ` (${t.travelClass})` : '';
      rows.push({
        left: `${t.trainNumber} ${t.trainName}${clsStr}`,
        right: `${t.statusText} (${t.seatsCount} ${seatWord})`
      });
    }
  } else if (radar.foundSeatInfo) {
    const f = radar.foundSeatInfo;
    const seatWord = f.availableBerths === 1 ? 'BERTH' : 'BERTHS';
    rows.push({
      left: `${f.trainNumber} ${f.trainName}`,
      right: `${f.availabilityCode} (${f.availableBerths} ${seatWord})`
    });
  } else if (monitoredAvail.length > 0) {
    for (const t of monitoredAvail.slice(0, 3)) {
      const cnt = t.seatsCount || 0;
      const seatWord = cnt === 1 ? 'SEAT' : 'SEATS';
      rows.push({
        left: `${t.trainNumber} ${t.trainName}`,
        right: cnt > 0 ? `${t.statusText || t.lastStatus} (${cnt} ${seatWord})` : (t.statusText || 'AVAILABLE')
      });
    }
  }

  const secTitle = rows.length > 0
    ? `LIVE AVAILABILITY (${allAvail.length > 0 ? allAvail.length : rows.length} OPEN)`
    : 'RADAR MONITORING STATUS';
  drawText(
    pixels,
    secTitle,
    padX + 22,
    panelY + 18,
    2,
    isSeatFound ? 110 : 147,
    isSeatFound ? 231 : 197,
    isSeatFound ? 183 : 253,
    panelW - 44
  );

  if (rows.length > 0) {
    let ry = panelY + 52;
    for (const row of rows) {
      fillRoundedRect(pixels, padX + 18, ry, panelW - 36, 48, 10, 15, 23, 42, 0.78);
      const rightW = Math.min(265, row.right.length * 12 + 28);
      const rightX = padX + panelW - 28 - rightW;
      fillRoundedRect(pixels, rightX, ry + 8, rightW, 32, 8, 16, 185, 129, 0.22);
      strokeRoundedRect(pixels, rightX, ry + 8, rightW, 32, 8, 1, 52, 211, 153, 0.55);
      drawText(pixels, row.right, rightX + 14, ry + 17, 2, 110, 231, 183, rightW - 20);
      drawText(pixels, row.left, padX + 30, ry + 17, 2, 248, 250, 252, rightX - (padX + 46));
      ry += 56;
    }
  } else {
    drawText(
      pixels,
      radar.lastStatusText || '24/7 RADAR ACTIVELY MONITORING SEATS',
      padX + 22,
      panelY + 72,
      2,
      248,
      250,
      252,
      panelW - 44
    );
    drawText(
      pixels,
      `TOTAL CHECKS: ${radar.checkCount} | INSTANT WHATSAPP & PUSH ALERTS`,
      padX + 22,
      panelY + 114,
      2,
      148,
      163,
      184,
      panelW - 44
    );
  }

  // 7. Footer bar
  fillRect(pixels, padX, 560, WIDTH - padX * 2, 1, 148, 163, 184, 0.25);
  drawText(pixels, 'SHARED VIA SEATSCOUT | BOOK ON IRCTC.CO.IN', padX, 580, 2, 148, 163, 184, 960);

  // Encode valid PNG
  const stride = WIDTH * 4 + 1;
  const raw = Buffer.alloc(stride * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    raw[y * stride] = 0; // filter type 0
    Buffer.from(pixels.buffer, y * WIDTH * 4, WIDTH * 4).copy(raw, y * stride + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}
