import { ServerRadarJob } from '../types';

const DEFAULT_PUBLIC_APP_URL = 'https://seatscout-90983624846.us-west1.run.app';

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

export function encodeShortRadarSlug(radar: Pick<
  ServerRadarJob,
  'mode' | 'trainNumber' | 'fromCode' | 'toCode' | 'journeyDate' | 'travelClass' | 'quota'
>): string {
  const from = radar.fromCode.trim().toUpperCase();
  const to = radar.toCode.trim().toUpperCase();
  const yymmdd = formatCompactDate(radar.journeyDate);
  const cls = (radar.travelClass || 'ANY').trim().toUpperCase();
  const quota = (radar.quota || 'GN').trim().toUpperCase();
  const train = radar.trainNumber ? String(radar.trainNumber).trim() : '';

  const parts = radar.mode === 'TRAIN' && train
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

/**
 * Resolve a publicly reachable HTTPS SeatScout origin for shared links.
 * Private AI Studio dev/pre preview tunnels (ais-dev-* / ais-pre-*) return 403 Cookie check,
 * and plain HTTP DuckDNS links fail on mobile browsers enforcing HTTPS or carrier DNS.
 */
function isReachablePublicHttpsOrigin(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl.trim());
    const h = u.hostname.toLowerCase();
    return (
      u.protocol === 'https:' &&
      !h.startsWith('ais-dev-') &&
      !h.startsWith('ais-pre-') &&
      h !== 'localhost' &&
      h !== '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export function getPublicAppOrigin(): string {
  const configured = (import.meta.env?.VITE_PUBLIC_APP_URL as string | undefined)?.trim();
  if (isReachablePublicHttpsOrigin(configured)) {
    return configured!.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && isReachablePublicHttpsOrigin(window.location.origin)) {
    return window.location.origin.replace(/\/+$/, '');
  }

  return DEFAULT_PUBLIC_APP_URL;
}

export function buildSeatScoutShareLinks(radar: ServerRadarJob) {
  const origin = getPublicAppOrigin();
  const shortSlug = encodeShortRadarSlug(radar);

  const searchParams = new URLSearchParams({
    from: radar.fromCode,
    to: radar.toCode,
    date: radar.journeyDate,
    class: radar.travelClass,
    quota: radar.quota
  });

  const imageParams = new URLSearchParams({
    from: radar.fromCode,
    to: radar.toCode,
    date: radar.journeyDate,
    class: radar.travelClass,
    quota: radar.quota,
    mode: radar.mode
  });
  if (radar.trainNumber) {
    imageParams.set('train', radar.trainNumber);
  }

  return {
    origin,
    radarLink: `${origin}/r/${shortSlug}`,
    searchLink: `${origin}/?${searchParams.toString()}`,
    imageLink: `${origin}/api/radar/${encodeURIComponent(radar.id)}/share-image.png?${imageParams.toString()}`,
    irctcLink: 'https://www.irctc.co.in/nget/train-search'
  };
}
