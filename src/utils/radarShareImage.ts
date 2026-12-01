import { ServerRadarJob } from '../types';
import seatScoutBrandImg from '../assets/images/seatscout_brand_card_1796132520725.jpg';

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;

function formatPrettyDate(isoDate: string): string {
  try {
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return isoDate;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped.trim()}...`;
}

function loadBrandImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderRadarShareCanvas(
  radar: ServerRadarJob,
  customNote?: string
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas context');
  }

  // 1. Base obsidian-navy background
  const baseGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  baseGrad.addColorStop(0, '#030816');
  baseGrad.addColorStop(1, '#07142e');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 2. Draw SeatScout branded train & radar artwork cleanly on the canvas
  const brandImg = await loadBrandImage(seatScoutBrandImg);
  if (brandImg) {
    ctx.save();
    ctx.globalAlpha = 0.88;
    // Cover-fit image slightly shifted right so train & radar arcs frame the right half beautifully
    const scale = Math.max(CARD_WIDTH / brandImg.width, CARD_HEIGHT / brandImg.height);
    const drawW = brandImg.width * scale;
    const drawH = brandImg.height * scale;
    const offsetX = (CARD_WIDTH - drawW) / 2 + 120;
    const offsetY = (CARD_HEIGHT - drawH) / 2;
    ctx.drawImage(brandImg, offsetX, offsetY, drawW, drawH);
    ctx.restore();
  } else {
    // Fallback architectural radar rings
    ctx.save();
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.25)';
    ctx.lineWidth = 2;
    for (const r of [90, 150, 210, 270]) {
      ctx.beginPath();
      ctx.arc(960, 320, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Contrast gradient scrim so left/bottom radar info is razor sharp
  const scrimH = ctx.createLinearGradient(0, 0, CARD_WIDTH, 0);
  scrimH.addColorStop(0, 'rgba(3, 8, 22, 0.96)');
  scrimH.addColorStop(0.55, 'rgba(3, 8, 22, 0.86)');
  scrimH.addColorStop(1, 'rgba(3, 8, 22, 0.35)');
  ctx.fillStyle = scrimH;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const scrimV = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  scrimV.addColorStop(0, 'rgba(3, 8, 22, 0.65)');
  scrimV.addColorStop(0.45, 'rgba(3, 8, 22, 0.15)');
  scrimV.addColorStop(1, 'rgba(3, 8, 22, 0.9)');
  ctx.fillStyle = scrimV;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Outer card frame border
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.35)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 18, 18, CARD_WIDTH - 36, CARD_HEIGHT - 36, 26);
  ctx.stroke();

  const padX = 54;

  // 4. Top Brand Lockup (SeatScout icon + wordmark) & Status Badge
  // Blue radar emblem
  const logoGrad = ctx.createLinearGradient(padX, 46, padX + 46, 92);
  logoGrad.addColorStop(0, '#1d4ed8');
  logoGrad.addColorStop(1, '#3b82f6');
  ctx.fillStyle = logoGrad;
  drawRoundedRect(ctx, padX, 46, 46, 46, 13);
  ctx.fill();

  // Radar arcs inside logo box
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(padX + 23, 69, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + 23, 69, 10, -Math.PI * 0.75, Math.PI * 0.25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + 23, 69, 16, -Math.PI * 0.85, Math.PI * 0.15);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Seat', padX + 60, 74);
  const seatWidth = ctx.measureText('Seat').width;
  ctx.fillStyle = '#60a5fa';
  ctx.fillText('Scout', padX + 60 + seatWidth, 74);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('LIVE IRCTC BERTH & CURRENT BOOKING RADAR', padX + 60, 96);

  // Right status badge
  const isSeatFound = radar.status === 'SEAT_FOUND';
  const isPaused = radar.status === 'PAUSED' || radar.status === 'STOPPED';
  const statusLabel = isSeatFound
    ? 'SEATS AVAILABLE'
    : isPaused
      ? 'RADAR PAUSED'
      : '24/7 RADAR ACTIVE';

  const statusBg = isSeatFound
    ? 'rgba(16, 185, 129, 0.22)'
    : isPaused
      ? 'rgba(245, 158, 11, 0.2)'
      : 'rgba(37, 99, 235, 0.24)';
  const statusBorder = isSeatFound
    ? '#34d399'
    : isPaused
      ? '#fbbf24'
      : '#60a5fa';
  const statusTextCol = isSeatFound
    ? '#6ee7b7'
    : isPaused
      ? '#fcd34d'
      : '#93c5fd';

  ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
  const badgeW = ctx.measureText(statusLabel).width + 44;
  const badgeX = CARD_WIDTH - padX - badgeW;
  ctx.fillStyle = statusBg;
  ctx.strokeStyle = statusBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, badgeX, 50, badgeW, 38, 19);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = statusTextCol;
  ctx.fillText(statusLabel, badgeX + 22, 74);

  // 5. Primary Route / Train Title
  const fromFull = radar.fromName && radar.fromName !== radar.fromCode
    ? `${radar.fromName} (${radar.fromCode})`
    : radar.fromCode;
  const toFull = radar.toName && radar.toName !== radar.toCode
    ? `${radar.toName} (${radar.toCode})`
    : radar.toCode;

  ctx.fillStyle = '#ffffff';
  if (radar.mode === 'ROUTE') {
    ctx.font = '800 48px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${radar.fromCode}  ->  ${radar.toCode}`, padX, 168);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `${fromFull} to ${toFull}`, 740), padX, 200);
  } else {
    const trainHeader = `#${radar.trainNumber || ''} ${radar.trainName || 'Train Radar'}`.trim();
    ctx.font = '800 40px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, trainHeader, 760), padX, 164);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `${fromFull} -> ${toFull}`, 760), padX, 198);
  }

  // 6. Compact Metadata Strip (Date · Class · Quota · Mode)
  const metaItems = [
    { label: 'JOURNEY DATE', value: formatPrettyDate(radar.journeyDate) },
    { label: 'CLASS', value: radar.travelClass === 'ANY' ? 'ANY ATTACHED' : radar.travelClass },
    { label: 'QUOTA', value: radar.quota },
    {
      label: 'RADAR SCOPE',
      value: radar.mode === 'ROUTE'
        ? `${radar.monitoredTrains?.length || 1} Trains Tracked`
        : 'Direct Train Monitor'
    }
  ];

  let metaX = padX;
  const metaY = 224;
  const boxGap = 14;
  const boxW = 186;
  const boxH = 66;
  for (const item of metaItems) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, metaX, metaY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(item.label, metaX + 14, metaY + 23);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, item.value, boxW - 28), metaX + 14, metaY + 49);

    metaX += boxW + boxGap;
  }

  // 7. Live Radar Findings Box (Trains with availability or live status)
  const panelY = 312;
  const panelW = 786;
  const panelH = customNote?.trim() ? 202 : 226;

  ctx.fillStyle = 'rgba(7, 14, 32, 0.86)';
  ctx.strokeStyle = isSeatFound ? 'rgba(52, 211, 153, 0.45)' : 'rgba(59, 130, 246, 0.35)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, padX, panelY, panelW, panelH, 16);
  ctx.fill();
  ctx.stroke();

  const allAvail = radar.foundSeatInfo?.allAvailableTrains || [];
  const monitoredAvail = (radar.monitoredTrains || []).filter(
    (t) => t.lastStatus === 'AVAILABLE' || t.lastStatus === 'CURR_AVBL'
  );

  // Build normalized rows
  interface ShareRow {
    title: string;
    detail: string;
    badge: string;
  }
  const rows: ShareRow[] = [];

  if (allAvail.length > 0) {
    for (const t of allAvail.slice(0, 3)) {
      const seatWord = t.seatsCount === 1 ? 'seat' : 'seats';
      const parts: string[] = [];
      if (t.departureTime && t.departureTime !== '--:--') parts.push(`Dep ${t.departureTime}`);
      if (t.travelClass) parts.push(`Class ${t.travelClass}`);
      if (t.fare) parts.push(`Rs. ${t.fare}`);
      rows.push({
        title: `${t.trainNumber} ${t.trainName}`,
        detail: parts.length > 0 ? parts.join('  ·  ') : 'Confirmed Berth Detected',
        badge: `${t.statusText} (${t.seatsCount} ${seatWord})`
      });
    }
  } else if (radar.foundSeatInfo) {
    const f = radar.foundSeatInfo;
    const seatWord = f.availableBerths === 1 ? 'berth' : 'berths';
    const parts: string[] = [];
    if (f.departureTime && f.departureTime !== '--:--') parts.push(`Dep ${f.departureTime}`);
    if (f.travelClass) parts.push(`Class ${f.travelClass}`);
    if (f.estimatedFare) parts.push(`Rs. ${f.estimatedFare}`);
    rows.push({
      title: `${f.trainNumber} ${f.trainName}`,
      detail: parts.length > 0 ? parts.join('  ·  ') : 'Confirmed Berth Detected',
      badge: `${f.availabilityCode} (${f.availableBerths} ${seatWord})`
    });
  } else if (monitoredAvail.length > 0) {
    for (const t of monitoredAvail.slice(0, 3)) {
      const cnt = t.seatsCount || 0;
      const seatWord = cnt === 1 ? 'seat' : 'seats';
      const parts: string[] = [];
      if (t.departureTime && t.departureTime !== '--:--') parts.push(`Dep ${t.departureTime}`);
      if (t.matchedClass) parts.push(`Class ${t.matchedClass}`);
      if (t.fare) parts.push(`Rs. ${t.fare}`);
      rows.push({
        title: `${t.trainNumber} ${t.trainName}`,
        detail: parts.join('  ·  ') || 'Live Availability',
        badge: cnt > 0 ? `${t.statusText || t.lastStatus} (${cnt} ${seatWord})` : (t.statusText || 'AVAILABLE')
      });
    }
  }

  ctx.fillStyle = isSeatFound ? '#6ee7b7' : '#93c5fd';
  ctx.font = '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
  const sectionHeading = rows.length > 0
    ? (allAvail.length > 3
      ? `LIVE AVAILABILITY (${allAvail.length} TRAINS OPEN · TOP 3 SHOWN)`
      : `LIVE AVAILABILITY (${rows.length} ${rows.length === 1 ? 'TRAIN' : 'TRAINS'} OPEN)`)
    : 'RADAR MONITORING STATUS';
  ctx.fillText(sectionHeading, padX + 20, panelY + 28);

  if (rows.length > 0) {
    let rowY = panelY + 46;
    const rowH = customNote?.trim() ? 46 : 52;
    for (const row of rows) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      drawRoundedRect(ctx, padX + 16, rowY, panelW - 32, rowH - 6, 10);
      ctx.fill();

      // Badge on right
      ctx.font = '800 13px "Space Grotesk", monospace';
      const bW = Math.min(250, ctx.measureText(row.badge).width + 24);
      const bX = padX + panelW - 28 - bW;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.5)';
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, bX, rowY + 8, bW, rowH - 22, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#6ee7b7';
      ctx.fillText(truncateText(ctx, row.badge, bW - 16), bX + 12, rowY + (rowH - 6) / 2 + 4);

      const textMaxW = bX - (padX + 42);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, row.title, textMaxW), padX + 28, rowY + 20);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, row.detail, textMaxW), padX + 28, rowY + 37);

      rowY += rowH;
    }
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, radar.lastStatusText || '24/7 Server Radar actively scanning Indian Railways...', panelW - 44),
      padX + 20,
      panelY + 74
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
    const checkMeta = radar.lastCheckedAt
      ? `Last verified at ${new Date(radar.lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · Total scans: ${radar.checkCount}`
      : `Checks completed: ${radar.checkCount} · Instant alerts enabled`;
    ctx.fillText(checkMeta, padX + 20, panelY + 108);
  }

  // Optional custom note line
  if (customNote && customNote.trim()) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `Note: ${customNote.trim()}`, panelW), padX, 540);
  }

  // 8. Footer Strip
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 560);
  ctx.lineTo(CARD_WIDTH - padX, 560);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Shared via SeatScout · Instant IRCTC Seat & Charting Radar', padX, 590);

  ctx.fillStyle = '#60a5fa';
  ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
  const footerRight = 'Book directly on irctc.co.in';
  const rW = ctx.measureText(footerRight).width;
  ctx.fillText(footerRight, CARD_WIDTH - padX - rW, 590);

  return canvas;
}

export async function renderRadarShareImageDataUrl(
  radar: ServerRadarJob,
  customNote?: string
): Promise<string> {
  const canvas = await renderRadarShareCanvas(radar, customNote);
  return canvas.toDataURL('image/png');
}

export async function renderRadarShareImageBlob(
  radar: ServerRadarJob,
  customNote?: string
): Promise<Blob> {
  const canvas = await renderRadarShareCanvas(radar, customNote);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG image'));
    }, 'image/png');
  });
}
