import { ServerRadarJob } from '../types';

const DEFAULT_PUBLIC_APP_URL = 'http://seatscout.duckdns.org';

/**
 * Resolve a publicly reachable SeatScout origin for shared links.
 * Private AI Studio dev/pre preview tunnels (ais-dev-* / ais-pre-*) block external visitors
 * and WhatsApp link-preview crawlers with a 403 "Cookie check" page.
 */
export function getPublicAppOrigin(): string {
  const configured = (import.meta.env?.VITE_PUBLIC_APP_URL as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const isPrivatePreview =
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-') ||
      host === 'localhost' ||
      host === '127.0.0.1';

    if (!isPrivatePreview) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }

  return DEFAULT_PUBLIC_APP_URL;
}

export function buildSeatScoutShareLinks(radar: ServerRadarJob) {
  const origin = getPublicAppOrigin();

  const radarParams = new URLSearchParams({
    screen: 'monitoring',
    radarId: radar.id,
    mode: radar.mode,
    from: radar.fromCode,
    to: radar.toCode,
    date: radar.journeyDate,
    class: radar.travelClass,
    quota: radar.quota
  });
  if (radar.trainNumber) {
    radarParams.set('train', radar.trainNumber);
  }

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
    radarLink: `${origin}/?${radarParams.toString()}`,
    searchLink: `${origin}/?${searchParams.toString()}`,
    imageLink: `${origin}/api/radar/${encodeURIComponent(radar.id)}/share-image.png?${imageParams.toString()}`,
    irctcLink: 'https://www.irctc.co.in/nget/train-search'
  };
}
