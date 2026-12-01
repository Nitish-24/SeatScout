export interface DecodedShortRadarLink {
  radarId?: string;
  mode: 'TRAIN' | 'ROUTE';
  fromCode: string;
  toCode: string;
  journeyDate: string;
  travelClass: string;
  quota: string;
  trainNumber?: string;
}

function formatCompactDate(isoDate: string): string {
  const clean = (isoDate || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[1].slice(2)}${match[2]}${match[3]}`;
  }
  const now = new Date();
  const yy = String(now.getFullYear()).slice(2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function parseCompactDate(raw: string): string | null {
  if (/^\d{6}$/.test(raw)) {
    return `20${raw.slice(0, 2)}-${raw.slice(2, 4)}-${raw.slice(4, 6)}`;
  }
  if (/^\d{8}$/.test(raw)) {
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  }
  return null;
}

export function encodeShortRadarSlug(params: {
  mode: 'TRAIN' | 'ROUTE';
  trainNumber?: string;
  fromCode: string;
  toCode: string;
  journeyDate: string;
  travelClass?: string;
  quota?: string;
}): string {
  const from = params.fromCode.trim().toUpperCase();
  const to = params.toCode.trim().toUpperCase();
  const yymmdd = formatCompactDate(params.journeyDate);
  const cls = (params.travelClass || 'ANY').trim().toUpperCase();
  const quota = (params.quota || 'GN').trim().toUpperCase();
  const train = params.trainNumber ? String(params.trainNumber).trim() : '';

  const parts = params.mode === 'TRAIN' && train
    ? [train, from, to, yymmdd]
    : [from, to, yymmdd];

  if (quota !== 'GN') {
    parts.push(cls, quota);
  } else if (cls !== 'ANY') {
    parts.push(cls);
  }

  return parts.join('-');
}

export function decodeShortRadarSlug(rawSlug: string): DecodedShortRadarLink | null {
  const slug = decodeURIComponent(rawSlug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!slug) return null;

  const parts = slug.split('-').filter(Boolean);
  if (parts.length < 3) return null;

  // Train mode: <trainNo>-<from>-<to>-<yymmdd>[-<class>[-<quota>]]
  if (/^\d{4,6}$/.test(parts[0]) && parts.length >= 4) {
    const trainNumber = parts[0];
    const fromCode = parts[1].toUpperCase();
    const toCode = parts[2].toUpperCase();
    const journeyDate = parseCompactDate(parts[3]);
    if (!journeyDate || !/^[A-Z0-9]{1,6}$/.test(fromCode) || !/^[A-Z0-9]{1,6}$/.test(toCode)) {
      return null;
    }
    return {
      mode: 'TRAIN',
      trainNumber,
      fromCode,
      toCode,
      journeyDate,
      travelClass: (parts[4] || 'ANY').toUpperCase(),
      quota: (parts[5] || 'GN').toUpperCase()
    };
  }

  // Route mode: <from>-<to>-<yymmdd>[-<class>[-<quota>]]
  const fromCode = parts[0].toUpperCase();
  const toCode = parts[1].toUpperCase();
  const journeyDate = parseCompactDate(parts[2]);
  if (!journeyDate || !/^[A-Z0-9]{1,6}$/.test(fromCode) || !/^[A-Z0-9]{1,6}$/.test(toCode)) {
    return null;
  }

  return {
    mode: 'ROUTE',
    fromCode,
    toCode,
    journeyDate,
    travelClass: (parts[3] || 'ANY').toUpperCase(),
    quota: (parts[4] || 'GN').toUpperCase()
  };
}
