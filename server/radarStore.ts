import fs from 'fs';
import path from 'path';
import { RadarJob, PushSubscriptionItem } from './radarTypes.js';
import { RADAR_CONFIG } from './radarConfig.js';

const DATA_DIR = path.resolve(process.cwd(), RADAR_CONFIG.DATA_DIR);
const RADARS_FILE = path.resolve(process.cwd(), RADAR_CONFIG.RADARS_FILE);
const SUBS_FILE = path.resolve(process.cwd(), RADAR_CONFIG.SUBSCRIPTIONS_FILE);

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function safeReadJson<T>(filePath: string, fallback: T): T {
  try {
    ensureDataDir();
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), 'utf-8');
      return fallback;
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[RadarStore] Failed to read ${filePath}, returning fallback:`, err);
    return fallback;
  }
}

function safeWriteJson<T>(filePath: string, data: T): void {
  try {
    ensureDataDir();
    const tempPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    console.error(`[RadarStore] Failed to write ${filePath}:`, err);
  }
}

export class RadarStore {
  private static radarsCache: Map<string, RadarJob> | null = null;
  private static subscriptionsCache: Map<string, PushSubscriptionItem> | null = null;

  private static loadRadars(): Map<string, RadarJob> {
    if (!this.radarsCache) {
      const list = safeReadJson<RadarJob[]>(RADARS_FILE, []);
      this.radarsCache = new Map();
      for (const r of list) {
        this.radarsCache.set(r.id, r);
      }
    }
    return this.radarsCache;
  }

  private static persistRadars(): void {
    if (!this.radarsCache) return;
    const array = Array.from(this.radarsCache.values());
    safeWriteJson(RADARS_FILE, array);
  }

  private static loadSubscriptions(): Map<string, PushSubscriptionItem> {
    if (!this.subscriptionsCache) {
      const list = safeReadJson<PushSubscriptionItem[]>(SUBS_FILE, []);
      this.subscriptionsCache = new Map();
      for (const s of list) {
        this.subscriptionsCache.set(s.endpoint, s);
      }
    }
    return this.subscriptionsCache;
  }

  private static persistSubscriptions(): void {
    if (!this.subscriptionsCache) return;
    const array = Array.from(this.subscriptionsCache.values());
    safeWriteJson(SUBS_FILE, array);
  }

  // --- Radar Operations ---

  public static getAllRadars(): RadarJob[] {
    const map = this.loadRadars();
    return Array.from(map.values());
  }

  public static getRadarsByClient(clientId: string): RadarJob[] {
    const all = this.getAllRadars();
    if (!clientId) return all;
    return all.filter((r) => r.clientId === clientId);
  }

  public static getActiveRadars(): RadarJob[] {
    const all = this.getAllRadars();
    // Both ACTIVE and SEAT_FOUND jobs must be polled continuously so route changes, seat count fluctuations, and current booking releases are detected 24/7
    return all.filter((r) => r.status === 'ACTIVE' || r.status === 'SEAT_FOUND');
  }

  public static getRadarById(id: string): RadarJob | null {
    const map = this.loadRadars();
    return map.get(id) || null;
  }

  /**
   * Find existing matching active or paused radar to prevent duplicate creation
   */
  public static findDuplicateRadar(params: {
    clientId: string;
    mode: 'TRAIN' | 'ROUTE';
    trainNumber?: string;
    fromCode: string;
    toCode: string;
    journeyDate: string;
    travelClass: string;
    quota: string;
  }): RadarJob | null {
    const all = this.getAllRadars();
    return all.find((r) => {
      // Must match client and date/class/quota
      if (r.clientId !== params.clientId) return false;
      if (r.journeyDate !== params.journeyDate) return false;
      if (r.travelClass !== params.travelClass) return false;
      if (r.quota !== params.quota) return false;
      if (r.status === 'STOPPED' || r.status === 'EXPIRED') return false;

      if (params.mode === 'TRAIN') {
        return r.mode === 'TRAIN' && r.trainNumber === params.trainNumber;
      } else {
        return r.mode === 'ROUTE' && r.fromCode === params.fromCode && r.toCode === params.toCode;
      }
    }) || null;
  }

  /**
   * Find best matching radar across all clients by ID or route/train parameters for shared link previews
   */
  public static findMatchingPublicRadar(params: {
    radarId?: string;
    mode?: string;
    trainNumber?: string;
    fromCode?: string;
    toCode?: string;
    journeyDate?: string;
    travelClass?: string;
    quota?: string;
  }): RadarJob | null {
    if (params.radarId) {
      const byId = this.getRadarById(params.radarId);
      if (byId) return byId;
    }

    const from = (params.fromCode || '').trim().toUpperCase();
    const to = (params.toCode || '').trim().toUpperCase();
    if (!from || !to) return null;

    const train = (params.trainNumber || '').trim();
    const mode = (params.mode || (train ? 'TRAIN' : 'ROUTE')).toUpperCase();
    const date = (params.journeyDate || '').trim();
    const cls = (params.travelClass || '').trim().toUpperCase();
    const quota = (params.quota || '').trim().toUpperCase();

    const candidates = this.getAllRadars().filter((r) => {
      if (r.fromCode.toUpperCase() !== from || r.toCode.toUpperCase() !== to) return false;
      if (date && r.journeyDate !== date) return false;
      if (mode === 'TRAIN' && train) {
        return r.mode === 'TRAIN' && r.trainNumber === train;
      }
      return r.mode === 'ROUTE';
    });

    if (candidates.length === 0) return null;

    const score = (r: RadarJob) => {
      let s = r.status === 'SEAT_FOUND' ? 300 : r.status === 'ACTIVE' ? 200 : r.status === 'PAUSED' ? 100 : 0;
      if (cls && r.travelClass.toUpperCase() === cls) s += 20;
      if (quota && r.quota.toUpperCase() === quota) s += 10;
      if (r.foundSeatInfo) s += 50;
      if ((r.monitoredTrains?.length || 0) > 0) s += 15;
      return s;
    };

    candidates.sort((a, b) => {
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return candidates[0];
  }

  public static saveRadar(radar: RadarJob): RadarJob {
    const map = this.loadRadars();
    map.set(radar.id, radar);
    this.persistRadars();
    return radar;
  }

  public static updateRadar(id: string, updates: Partial<RadarJob>): RadarJob | null {
    const map = this.loadRadars();
    const existing = map.get(id);
    if (!existing) return null;

    const updated: RadarJob = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString()
    };
    map.set(id, updated);
    this.persistRadars();
    return updated;
  }

  /**
   * Pause all active and seat-found radars to save bandwidth without deleting the jobs
   */
  public static pauseAllRadars(clientId?: string): number {
    const map = this.loadRadars();
    let count = 0;
    const nowIso = new Date().toISOString();
    for (const [id, radar] of Array.from(map.entries())) {
      if (clientId && radar.clientId && radar.clientId !== clientId) continue;

      // Only pause jobs that are currently actively being monitored
      if (radar.status === 'ACTIVE' || radar.status === 'SEAT_FOUND') {
        radar.status = 'PAUSED';
        radar.updatedAt = nowIso;
        radar.lastStatusText = 'Paused by user (Bandwidth saver)';
        map.set(id, radar);
        count++;
      }
    }
    if (count > 0) {
      this.persistRadars();
    }
    return count;
  }

  /**
   * Toggle Smart Interval for all radars belonging to a client
   */
  public static setSmartIntervalAll(enabled: boolean, clientId?: string): number {
    const map = this.loadRadars();
    let count = 0;
    const nowIso = new Date().toISOString();
    for (const [id, radar] of Array.from(map.entries())) {
      if (clientId && radar.clientId && radar.clientId !== clientId) continue;
      radar.smartIntervalEnabled = enabled;
      radar.updatedAt = nowIso;
      map.set(id, radar);
      count++;
    }
    if (count > 0) {
      this.persistRadars();
    }
    return count;
  }

  public static deleteRadar(id: string): boolean {
    if (!id) return false;
    const cleanId = id.trim();
    const map = this.loadRadars();
    let deleted = map.delete(cleanId);
    if (!deleted) {
      for (const [key] of map.entries()) {
        if (key.trim().toLowerCase() === cleanId.toLowerCase()) {
          deleted = map.delete(key);
          break;
        }
      }
    }
    if (deleted) {
      this.persistRadars();
    }
    return deleted;
  }

  public static deleteRadarsBatch(ids: string[]): number {
    if (!ids || !Array.isArray(ids) || ids.length === 0) return 0;
    const map = this.loadRadars();
    let count = 0;
    for (const id of ids) {
      if (!id) continue;
      const cleanId = id.trim();
      let deleted = map.delete(cleanId);
      if (!deleted) {
        for (const [key] of map.entries()) {
          if (key.trim().toLowerCase() === cleanId.toLowerCase()) {
            if (map.delete(key)) deleted = true;
            break;
          }
        }
      }
      if (deleted) count++;
    }
    if (count > 0) {
      this.persistRadars();
    }
    return count;
  }

  public static deleteAllRadarsForClient(clientId?: string, type: 'ACTIVE' | 'HISTORY' | 'ALL' = 'ALL'): number {
    const map = this.loadRadars();
    let count = 0;
    for (const [id, radar] of Array.from(map.entries())) {
      if (clientId && radar.clientId && radar.clientId !== clientId) continue;

      const isActive = radar.status === 'ACTIVE' || radar.status === 'PAUSED' || radar.status === 'SEAT_FOUND';
      const isHistory = radar.status === 'STOPPED' || radar.status === 'EXPIRED';

      if (type === 'ACTIVE' && !isActive) continue;
      if (type === 'HISTORY' && !isHistory) continue;

      if (map.delete(id)) {
        count++;
      }
    }
    if (count > 0) {
      this.persistRadars();
    }
    return count;
  }

  // --- Push Subscription Operations ---

  public static saveSubscription(sub: PushSubscriptionItem): void {
    const map = this.loadSubscriptions();
    map.set(sub.endpoint, sub);
    this.persistSubscriptions();
  }

  public static getSubscriptionsForClient(clientId: string): PushSubscriptionItem[] {
    const map = this.loadSubscriptions();
    return Array.from(map.values()).filter((s) => s.clientId === clientId);
  }

  public static getAllSubscriptions(): PushSubscriptionItem[] {
    const map = this.loadSubscriptions();
    return Array.from(map.values());
  }

  public static deleteSubscription(endpoint: string): void {
    const map = this.loadSubscriptions();
    if (map.delete(endpoint)) {
      this.persistSubscriptions();
    }
  }
}
