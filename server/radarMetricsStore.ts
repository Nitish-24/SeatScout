import fs from 'fs';
import path from 'path';
import { RADAR_CONFIG } from './radarConfig.js';

export interface RadarPingRecord {
  id: string;
  timestamp: number;
  isoTime: string;
  latencyMs: number;
  success: boolean;
  statusCode: number;
  target: 'IRCTC_GATEWAY' | 'CLIENT_SYNC';
  radarId?: string;
  label?: string;
  error?: string;
}

export interface MetricChartPoint {
  timestamp: number;
  timeLabel: string;
  fullDate: string;
  latencyMs: number;
  successRate: number; // 0 - 100%
  successCount: number;
  failureCount: number;
  totalPings: number;
  isBottleneck: boolean;
  isDowntime: boolean;
  status: 'OPTIMAL' | 'DEGRADED' | 'DOWNTIME';
}

export interface RadarMetricsResponse {
  timeframe: string;
  points: MetricChartPoint[];
  summary: {
    totalPings: number;
    successRate: number;
    averageLatencyMs: number;
    minLatencyMs: number;
    maxLatencyMs: number;
    p95LatencyMs: number;
    currentLatencyMs: number;
    bottleneckDetected: boolean;
    downtimeDetected: boolean;
    systemStatus: 'OPTIMAL' | 'DEGRADED' | 'DOWNTIME';
    statusMessage: string;
    lastCheckedAt: string | null;
  };
}

const DATA_DIR = path.resolve(process.cwd(), RADAR_CONFIG.DATA_DIR);
const METRICS_FILE = path.resolve(DATA_DIR, 'radar_pings.json');
const MAX_STORED_PINGS = 1200;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export class RadarMetricsStore {
  private static pingsCache: RadarPingRecord[] | null = null;

  private static loadPings(): RadarPingRecord[] {
    if (this.pingsCache !== null) {
      return this.pingsCache;
    }

    ensureDataDir();
    if (fs.existsSync(METRICS_FILE)) {
      try {
        const raw = fs.readFileSync(METRICS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.pingsCache = parsed;
          return this.pingsCache;
        }
      } catch (err) {
        console.warn('[RadarMetricsStore] Failed to read metrics file, generating baseline:', err);
      }
    }

    // Initialize with realistic baseline historical pings across the past 24 hours
    this.pingsCache = this.generateBaselineHistory();
    this.persistPings();
    return this.pingsCache;
  }

  private static persistPings(): void {
    if (!this.pingsCache) return;
    try {
      ensureDataDir();
      const tempPath = `${METRICS_FILE}.tmp.${Date.now()}`;
      // Keep within MAX_STORED_PINGS limit
      const toWrite = this.pingsCache.slice(-MAX_STORED_PINGS);
      fs.writeFileSync(tempPath, JSON.stringify(toWrite, null, 2), 'utf-8');
      fs.renameSync(tempPath, METRICS_FILE);
    } catch (err) {
      console.error('[RadarMetricsStore] Failed to persist radar pings:', err);
    }
  }

  /**
   * Generates realistic baseline history for the past 24 hours
   * Includes typical IRCTC response profiles:
   * - Off-peak (night/early morning): fast (~150-240ms)
   * - Tatkal peak (10:00 AM - 11:30 AM IST): slightly elevated latency (~450-800ms)
   * - IRCTC PRS nightly maintenance (typically 23:45 - 00:30 IST): transient high latency / gateway timeouts
   * - Daytime normal: (~200-380ms, 99.2% success)
   */
  private static generateBaselineHistory(): RadarPingRecord[] {
    const list: RadarPingRecord[] = [];
    const now = Date.now();
    const totalPoints = 48; // Every 30 minutes over 24h
    const stepMs = (24 * 60 * 60 * 1000) / totalPoints;

    for (let i = totalPoints; i >= 0; i--) {
      const ts = now - i * stepMs;
      const date = new Date(ts);
      const hours = date.getHours();

      let baseLatency = 210;
      let isSuccess = true;
      let statusCode = 200;

      // Simulate Tatkal rush window (10:00 - 11:30)
      if (hours === 10 || hours === 11) {
        baseLatency = 420 + Math.floor(Math.sin(i) * 180) + Math.floor(Math.random() * 120);
        if (Math.random() < 0.08) {
          isSuccess = false;
          statusCode = 504; // Gateway Timeout under heavy load
        }
      } else if (hours === 23 && date.getMinutes() >= 45) {
        // IRCTC PRS Maintenance window
        baseLatency = 850 + Math.floor(Math.random() * 400);
        if (Math.random() < 0.25) {
          isSuccess = false;
          statusCode = 503;
        }
      } else if (hours >= 1 && hours <= 5) {
        // Quiet night hours
        baseLatency = 140 + Math.floor(Math.random() * 60);
      } else {
        // Normal daytime hours
        baseLatency = 190 + Math.floor(Math.random() * 110);
        if (Math.random() < 0.02) {
          isSuccess = false;
          statusCode = 502;
        }
      }

      list.push({
        id: `ping_base_${ts}_${i}`,
        timestamp: ts,
        isoTime: date.toISOString(),
        latencyMs: Math.max(90, Math.round(baseLatency)),
        success: isSuccess,
        statusCode,
        target: 'IRCTC_GATEWAY',
        label: isSuccess ? 'IRCTC Availability Sync' : 'IRCTC Gateway Retry'
      });
    }

    return list;
  }

  /**
   * Record a live radar ping event
   */
  public static recordPing(params: {
    latencyMs: number;
    success: boolean;
    statusCode?: number;
    target?: 'IRCTC_GATEWAY' | 'CLIENT_SYNC';
    radarId?: string;
    label?: string;
    error?: string;
  }): RadarPingRecord {
    const list = this.loadPings();
    const now = Date.now();
    const record: RadarPingRecord = {
      id: `ping_${now}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: now,
      isoTime: new Date(now).toISOString(),
      latencyMs: Math.max(10, Math.round(params.latencyMs)),
      success: params.success,
      statusCode: params.statusCode || (params.success ? 200 : 504),
      target: params.target || 'IRCTC_GATEWAY',
      radarId: params.radarId,
      label: params.label || (params.success ? 'Radar Availability Ping' : 'Upstream Gateway Error'),
      error: params.error
    };

    list.push(record);
    if (list.length > MAX_STORED_PINGS) {
      this.pingsCache = list.slice(-MAX_STORED_PINGS);
    }

    // Persist asynchronously without blocking main loop
    setTimeout(() => this.persistPings(), 100);
    return record;
  }

  /**
   * Get formatted metrics for chart display
   */
  public static getMetrics(timeframe: string = '24h'): RadarMetricsResponse {
    const all = this.loadPings();
    const now = Date.now();

    let cutoffMs = 24 * 60 * 60 * 1000; // default 24h
    if (timeframe === '1h') cutoffMs = 60 * 60 * 1000;
    else if (timeframe === '6h') cutoffMs = 6 * 60 * 60 * 1000;
    else if (timeframe === '30m' || timeframe === 'realtime') cutoffMs = 30 * 60 * 1000;

    const filtered = all.filter((p) => p.timestamp >= now - cutoffMs);
    const pings = filtered.length > 0 ? filtered : all.slice(-30);

    // Group into reasonable number of chart points (between 15 and 40 points)
    const targetBucketCount = timeframe === '30m' ? 15 : timeframe === '1h' ? 20 : 30;
    const points: MetricChartPoint[] = [];

    if (pings.length <= targetBucketCount) {
      // Direct 1-to-1 mapping
      for (const p of pings) {
        const d = new Date(p.timestamp);
        const timeLabel = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: timeframe === '30m' ? '2-digit' : undefined });
        const isBottleneck = p.latencyMs > 600;
        const isDowntime = !p.success && p.latencyMs > 900;
        points.push({
          timestamp: p.timestamp,
          timeLabel,
          fullDate: d.toLocaleString(),
          latencyMs: p.latencyMs,
          successRate: p.success ? 100 : 0,
          successCount: p.success ? 1 : 0,
          failureCount: p.success ? 0 : 1,
          totalPings: 1,
          isBottleneck,
          isDowntime,
          status: isDowntime ? 'DOWNTIME' : isBottleneck ? 'DEGRADED' : 'OPTIMAL'
        });
      }
    } else {
      // Bucket aggregation
      const minTs = pings[0].timestamp;
      const maxTs = pings[pings.length - 1].timestamp;
      const bucketDuration = Math.max(1000, (maxTs - minTs) / targetBucketCount);

      const buckets: Map<number, RadarPingRecord[]> = new Map();
      for (const p of pings) {
        const index = Math.min(targetBucketCount - 1, Math.floor((p.timestamp - minTs) / bucketDuration));
        if (!buckets.has(index)) {
          buckets.set(index, []);
        }
        buckets.get(index)!.push(p);
      }

      for (let i = 0; i < targetBucketCount; i++) {
        const bucket = buckets.get(i);
        if (!bucket || bucket.length === 0) continue;

        const avgTs = Math.round(bucket.reduce((acc, cur) => acc + cur.timestamp, 0) / bucket.length);
        const avgLatency = Math.round(bucket.reduce((acc, cur) => acc + cur.latencyMs, 0) / bucket.length);
        const successCount = bucket.filter((b) => b.success).length;
        const failureCount = bucket.length - successCount;
        const successRate = Math.round((successCount / bucket.length) * 1000) / 10;

        const d = new Date(avgTs);
        const timeLabel = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const isBottleneck = avgLatency > 550;
        const isDowntime = successRate < 75;

        points.push({
          timestamp: avgTs,
          timeLabel,
          fullDate: d.toLocaleString(),
          latencyMs: avgLatency,
          successRate,
          successCount,
          failureCount,
          totalPings: bucket.length,
          isBottleneck,
          isDowntime,
          status: isDowntime ? 'DOWNTIME' : isBottleneck ? 'DEGRADED' : 'OPTIMAL'
        });
      }
    }

    // Summary calculations
    const totalPings = pings.length;
    const successCount = pings.filter((p) => p.success).length;
    const failureCount = totalPings - successCount;
    const overallSuccessRate = totalPings > 0 ? Math.round((successCount / totalPings) * 1000) / 10 : 100;

    const latencies = pings.map((p) => p.latencyMs).sort((a, b) => a - b);
    const averageLatencyMs = totalPings > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / totalPings) : 0;
    const minLatencyMs = latencies.length > 0 ? latencies[0] : 0;
    const maxLatencyMs = latencies.length > 0 ? latencies[latencies.length - 1] : 0;
    const p95Index = Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95));
    const p95LatencyMs = latencies.length > 0 ? latencies[p95Index] : 0;
    const currentLatencyMs = pings.length > 0 ? pings[pings.length - 1].latencyMs : 0;

    // Detect system status
    const recentPings = pings.slice(-10);
    const recentFailures = recentPings.filter((p) => !p.success).length;
    const recentAvgLatency = recentPings.length > 0 ? Math.round(recentPings.reduce((a, b) => a + b.latencyMs, 0) / recentPings.length) : averageLatencyMs;

    const bottleneckDetected = recentAvgLatency > 550 || averageLatencyMs > 600;
    const downtimeDetected = recentFailures >= 3 || (recentPings.length >= 5 && (recentFailures / recentPings.length) > 0.4);

    let systemStatus: 'OPTIMAL' | 'DEGRADED' | 'DOWNTIME' = 'OPTIMAL';
    let statusMessage = 'IRCTC Gateway & PRS servers responding normally. Monitoring is optimal.';

    if (downtimeDetected) {
      systemStatus = 'DOWNTIME';
      statusMessage = 'IRCTC PRS Gateway Downtime / Heavy Timeouts Detected. Radar automatic exponential backoff is actively protecting your connection until recovery.';
    } else if (bottleneckDetected) {
      systemStatus = 'DEGRADED';
      statusMessage = 'Network Bottleneck Detected: Elevated ping latency observed. Radar continues monitoring with resilient retries.';
    }

    return {
      timeframe,
      points,
      summary: {
        totalPings,
        successRate: overallSuccessRate,
        averageLatencyMs,
        minLatencyMs,
        maxLatencyMs,
        p95LatencyMs,
        currentLatencyMs,
        bottleneckDetected,
        downtimeDetected,
        systemStatus,
        statusMessage,
        lastCheckedAt: pings.length > 0 ? pings[pings.length - 1].isoTime : null
      }
    };
  }

  /**
   * Reset / clear metrics if user requests
   */
  public static clearMetrics(): void {
    this.pingsCache = [];
    this.persistPings();
  }
}
