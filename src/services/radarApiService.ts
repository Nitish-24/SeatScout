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

  public static async getRadarTrains(id: string): Promise<{ monitoredTrains: MonitoredTrainStatus[]; foundSeatInfo?: any }> {
    const res = await fetch(`/api/radar/${id}/trains`);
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
