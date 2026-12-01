import { ServerRadarJob, MonitoredTrainStatus } from '../types';
import { getClientId } from '../utils/clientId';

export interface CreateRadarParams {
  mode: 'TRAIN' | 'ROUTE';
  trainNumber?: string;
  trainName?: string;
  fromCode: string;
  fromName?: string;
  toCode: string;
  toName?: string;
  journeyDate: string;
  travelClass: string;
  quota: string;
  departureTime?: string;
  trains?: Array<{
    trainNumber: string;
    trainName: string;
    departureTime?: string;
    arrivalTime?: string;
    duration?: string;
    classes?: string[];
  }>;
}

export class RadarApiService {
  public static async listRadars(): Promise<{ radars: ServerRadarJob[]; activeCount: number; seatFoundCount: number }> {
    const clientId = getClientId();
    const res = await fetch(`/api/radar/list?clientId=${encodeURIComponent(clientId)}`);
    if (!res.ok) {
      throw new Error(`Failed to list radars: ${res.statusText}`);
    }
    return await res.json();
  }

  public static async createRadar(params: CreateRadarParams): Promise<{ radar: ServerRadarJob; isExisting: boolean; message?: string }> {
    const clientId = getClientId();
    const res = await fetch('/api/radar/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId,
        ...params
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Failed to create radar: ${res.statusText}`);
    }
    return await res.json();
  }

  public static async pauseRadar(id: string): Promise<ServerRadarJob> {
    const res = await fetch(`/api/radar/${id}/pause`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to pause radar');
    const data = await res.json();
    return data.radar;
  }

  public static async pauseAllRadars(): Promise<number> {
    const clientId = getClientId();
    const res = await fetch('/api/radar/pause-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId })
    });
    if (!res.ok) throw new Error('Failed to pause all radars');
    const data = await res.json();
    return data.count || 0;
  }

  public static async resumeRadar(id: string): Promise<ServerRadarJob> {
    const res = await fetch(`/api/radar/${id}/resume`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to resume radar');
    const data = await res.json();
    return data.radar;
  }

  public static async stopRadar(id: string): Promise<ServerRadarJob> {
    const res = await fetch(`/api/radar/${id}/stop`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to stop radar');
    const data = await res.json();
    return data.radar;
  }

  public static async forceScan(id: string): Promise<ServerRadarJob> {
    const res = await fetch(`/api/radar/${id}/scan`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to scan radar');
    const data = await res.json();
    return data.radar;
  }

  public static async toggleSmartInterval(id: string, enabled?: boolean): Promise<ServerRadarJob> {
    const res = await fetch(`/api/radar/${id}/smart-interval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled })
    });
    if (!res.ok) throw new Error('Failed to toggle smart interval');
    const data = await res.json();
    return data.radar;
  }

  public static async toggleAllSmartInterval(enabled: boolean): Promise<{ success: boolean; count: number; enabled: boolean }> {
    const clientId = getClientId();
    const res = await fetch('/api/radar/smart-interval/all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, clientId })
    });
    if (!res.ok) throw new Error('Failed to toggle smart interval globally');
    return await res.json();
  }

  public static async deleteRadar(id: string): Promise<boolean> {
    const res = await fetch(`/api/radar/${id}`, { method: 'DELETE' });
    if (!res.ok) return false;
    const data = await res.json();
    return !!data.success;
  }

  public static async deleteRadarsBatch(ids: string[]): Promise<number> {
    if (!ids || ids.length === 0) return 0;
    const res = await fetch('/api/radar/delete-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    if (!res.ok) return 0;
    const data = await res.json();
    return data.count || 0;
  }

  public static async deleteAllRadars(type: 'ACTIVE' | 'HISTORY' | 'ALL' = 'ALL'): Promise<number> {
    const clientId = getClientId();
    const res = await fetch('/api/radar/delete-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, type })
    });
    if (!res.ok) return 0;
    const data = await res.json();
    return data.count || 0;
  }

  public static async lookupSharedRadar(params: {
    radarId?: string | null;
    mode?: string | null;
    from?: string | null;
    to?: string | null;
    date?: string | null;
    travelClass?: string | null;
    quota?: string | null;
    train?: string | null;
  }): Promise<{ radar: ServerRadarJob; source: 'radar_store' | 'live_lookup' } | null> {
    const qs = new URLSearchParams();
    if (params.radarId) qs.set('radarId', params.radarId);
    if (params.mode) qs.set('mode', params.mode);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.date) qs.set('date', params.date);
    if (params.travelClass) qs.set('class', params.travelClass);
    if (params.quota) qs.set('quota', params.quota);
    if (params.train) qs.set('train', params.train);

    const res = await fetch(`/api/radar/public-lookup?${qs.toString()}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success || !data?.radar) return null;
    return { radar: data.radar, source: data.source || 'live_lookup' };
  }

  public static async getRadarTrains(
    id: string,
    fallback?: { from?: string; to?: string; date?: string; travelClass?: string; quota?: string }
  ): Promise<{ monitoredTrains: MonitoredTrainStatus[]; foundSeatInfo?: any }> {
    const qs = new URLSearchParams();
    if (fallback?.from) qs.set('from', fallback.from);
    if (fallback?.to) qs.set('to', fallback.to);
    if (fallback?.date) qs.set('date', fallback.date);
    if (fallback?.travelClass) qs.set('class', fallback.travelClass);
    if (fallback?.quota) qs.set('quota', fallback.quota);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`/api/radar/${id}/trains${suffix}`);
    if (!res.ok) throw new Error('Failed to fetch radar trains');
    return await res.json();
  }

  public static async getMetrics(timeframe = '24h'): Promise<import('../types').RadarMetricsResponse> {
    const res = await fetch(`/api/radar/metrics?timeframe=${encodeURIComponent(timeframe)}`);
    if (!res.ok) throw new Error('Failed to fetch radar metrics');
    return await res.json();
  }

  public static async pingTest(): Promise<{ success: boolean; latencyMs: number; message: string }> {
    const res = await fetch('/api/radar/ping-test', { method: 'POST' });
    if (!res.ok) throw new Error('Diagnostic ping failed');
    return await res.json();
  }

  public static async clearMetrics(): Promise<void> {
    const res = await fetch('/api/radar/metrics/clear', { method: 'POST' });
    if (!res.ok) throw new Error('Failed to reset metrics');
  }

  public static async getWhatsappStatus(): Promise<{
    isConfigured: boolean;
    isLikelyRealToken: boolean;
    hasTemplate: boolean;
    verifiedPhonesCount: number;
  }> {
    const res = await fetch('/api/radar/whatsapp-status');
    if (!res.ok) {
      return { isConfigured: false, isLikelyRealToken: false, hasTemplate: false, verifiedPhonesCount: 0 };
    }
    return await res.json();
  }

  public static async shareRadarViaWhatsapp(
    id: string,
    payload: {
      phone?: string;
      availabilityUrl: string;
      customNote?: string;
    }
  ): Promise<{
    success: boolean;
    deliveredViaMetaApi: boolean;
    provider: string;
    messageId?: string;
    whatsappDirectUrl: string;
    messageText: string;
    error?: string;
    details?: string;
    isOAuthError?: boolean;
    metaStatus?: {
      isConfigured: boolean;
      isLikelyRealToken: boolean;
      hasTemplate: boolean;
    };
  }> {
    const res = await fetch(`/api/radar/${id}/share/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok && !data.whatsappDirectUrl) {
      throw new Error(data.error || 'Failed to share via WhatsApp');
    }
    return data;
  }
}
