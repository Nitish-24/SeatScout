import express from 'express';
import { RadarStore } from './radarStore.js';
import { PushService } from './pushService.js';
import { RadarScheduler } from './radarScheduler.js';
import { RadarJob, RadarMode, MonitoredTrainStatus, AvailableTrainAlertItem } from './radarTypes.js';
import { fetchRealIrctcTrains } from './realIrctcService.js';
import { getStationByCodeSync } from './stationService.js';
import { RadarMetricsStore } from './radarMetricsStore.js';
import { MetaWhatsappService } from './metaWhatsappService.js';
import { phoneStore } from './phoneNotificationService.js';
import { renderRadarSharePngBuffer } from './radarShareImage.js';
import { encodeShortRadarSlug } from './shortLink.js';

export const radarRouter = express.Router();

/**
 * GET /api/radar/vapid-public-key
 * Returns VAPID public key so client can subscribe to browser push notifications
 */
radarRouter.get('/vapid-public-key', (req, res) => {
  res.json({
    publicKey: PushService.getPublicKey()
  });
});

/**
 * POST /api/radar/push/subscribe
 * Register Web Push subscription for a client device
 */
radarRouter.post('/push/subscribe', (req, res) => {
  const { clientId, subscription } = req.body;
  if (!clientId || !subscription || !subscription.endpoint || !subscription.keys) {
    return res.status(400).json({ error: 'Invalid subscription payload. clientId and subscription with keys required.' });
  }

  RadarStore.saveSubscription({
    clientId,
    endpoint: subscription.endpoint,
    keys: {
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth
    },
    createdAt: new Date().toISOString(),
    lastUsedAt: new Date().toISOString()
  });

  console.log(`[RadarAPI] Registered push subscription for client ${clientId}`);
  res.json({ success: true, message: 'Push subscription registered successfully' });
});

/**
 * POST /api/radar/push/test
 * Test web push notifications directly
 */
radarRouter.post('/push/test', async (req, res) => {
  const { clientId } = req.body;
  if (!clientId) {
    return res.status(400).json({ error: 'clientId required' });
  }

  const success = await PushService.sendTestNotification(clientId);
  res.json({ success, message: success ? 'Test push notification delivered' : 'Failed to deliver test push. Check subscription or device permissions.' });
});

/**
 * GET /api/radar/list
 * Get all radars for client device
 */
radarRouter.get('/list', (req, res) => {
  const clientId = (req.query.clientId as string) || '';
  const status = (req.query.status as string) || '';

  let list = clientId ? RadarStore.getRadarsByClient(clientId) : RadarStore.getAllRadars();

  if (status) {
    const statuses = status.split(',');
    list = list.filter((r) => statuses.includes(r.status));
  }

  // Sort: ACTIVE and SEAT_FOUND first, then by updatedAt descending
  list.sort((a, b) => {
    const priority = (s: string) => (s === 'SEAT_FOUND' ? 1 : s === 'ACTIVE' ? 2 : s === 'PAUSED' ? 3 : 4);
    if (priority(a.status) !== priority(b.status)) {
      return priority(a.status) - priority(b.status);
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  res.json({
    radars: list,
    activeCount: list.filter((r) => r.status === 'ACTIVE').length,
    seatFoundCount: list.filter((r) => r.status === 'SEAT_FOUND').length
  });
});

/**
 * Short-lived cache for public live lookups & OG share card PNG rendering (45s TTL)
 */
const livePublicRadarCache = new Map<string, { radar: RadarJob; expiresAt: number }>();

async function resolveLiveRadarFromQuery(params: {
  radarId?: string;
  mode?: string;
  from: string;
  to: string;
  date?: string;
  travelClass?: string;
  quota?: string;
  train?: string;
}): Promise<RadarJob | null> {
  const rawFrom = params.from.trim().toUpperCase();
  const rawTo = params.to.trim().toUpperCase();
  if (!rawFrom || !rawTo) return null;

  const rawTrain = (params.train || '').trim();
  const modeParam = (params.mode || '').trim().toUpperCase();
  const mode: RadarMode = (modeParam === 'TRAIN' || (modeParam !== 'ROUTE' && Boolean(rawTrain))) ? 'TRAIN' : 'ROUTE';
  const journeyDate = (params.date || '').trim() || new Date().toISOString().split('T')[0];
  const travelClass = (params.travelClass || '').trim().toUpperCase() || (mode === 'ROUTE' ? 'ANY' : '3A');
  const quota = (params.quota || '').trim().toUpperCase() || 'GN';

  const cacheKey = `${mode}|${rawFrom}|${rawTo}|${journeyDate}|${travelClass}|${quota}|${rawTrain}`;
  const cached = livePublicRadarCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.radar;
  }

  const fromStn = getStationByCodeSync(rawFrom);
  const toStn = getStationByCodeSync(rawTo);
  const nowIso = new Date().toISOString();

  let corridorTrains: any[] = [];
  try {
    corridorTrains = await fetchRealIrctcTrains(rawFrom, rawTo, journeyDate, quota, false);
  } catch (err) {
    console.warn('[RadarAPI] live lookup corridor fetch warning:', err);
  }

  if (mode === 'TRAIN' && rawTrain) {
    const matchedCorridor = corridorTrains.find((t) => String(t.trainNumber) === rawTrain);
    const queryResult = await RadarScheduler.queryTrainAvailabilityWithDeduplication(
      rawTrain,
      rawFrom,
      rawTo,
      travelClass,
      quota,
      journeyDate,
      false
    ).catch(() => null);

    const parsed = queryResult?.result;
    const isAvail = Boolean(parsed?.isAvailable);
    const resolvedTrainName = matchedCorridor?.trainName || `Train ${rawTrain}`;
    const depTime = matchedCorridor?.departureTime || '12:00';
    const arrTime = matchedCorridor?.arrivalTime || '--:--';
    const dur = matchedCorridor?.duration || '--';

    const monitored: MonitoredTrainStatus[] = [
      {
        trainNumber: rawTrain,
        trainName: resolvedTrainName,
        departureTime: depTime,
        arrivalTime: arrTime,
        duration: dur,
        classes: matchedCorridor?.classes || [travelClass],
        lastStatus: parsed?.isCurrAvbl
          ? 'CURR_AVBL'
          : (isAvail ? 'AVAILABLE' : (parsed?.isDeparted ? 'DEPARTED' : 'NOT_AVAILABLE')),
        seatsCount: parsed?.seatsCount || 0,
        statusText: parsed?.statusText || 'Checking live availability...',
        matchedClass: travelClass,
        fare: parsed?.fare,
        lastCheckedAt: nowIso,
        bookingUrl: 'https://www.irctc.co.in/nget/train-search'
      }
    ];

    const liveRadar: RadarJob = {
      id: params.radarId || `shared_${rawFrom}_${rawTo}_${rawTrain}`,
      clientId: 'shared_public',
      mode: 'TRAIN',
      trainNumber: rawTrain,
      trainName: resolvedTrainName,
      fromCode: rawFrom,
      fromName: fromStn?.name || rawFrom,
      toCode: rawTo,
      toName: toStn?.name || rawTo,
      journeyDate,
      travelClass,
      quota,
      departureTime: depTime,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastCheckedAt: nowIso,
      status: isAvail ? 'SEAT_FOUND' : 'ACTIVE',
      checkCount: 1,
      failureCount: 0,
      lastStatusText: parsed?.statusText || `Live availability for ${rawTrain}`,
      monitoredTrains: monitored,
      foundSeatInfo: isAvail && parsed ? {
        trainNumber: rawTrain,
        trainName: resolvedTrainName,
        availableBerths: parsed.seatsCount || 1,
        availabilityCode: parsed.statusText,
        detectedAt: nowIso,
        bookingUrl: 'https://www.irctc.co.in/nget/train-search',
        travelClass,
        quota,
        departureTime: depTime,
        arrivalTime: arrTime,
        duration: dur,
        estimatedFare: parsed.fare
      } : undefined
    };

    livePublicRadarCache.set(cacheKey, { radar: liveRadar, expiresAt: Date.now() + 45_000 });
    return liveRadar;
  }

  const monitoredTrains: MonitoredTrainStatus[] = [];
  const availableTrainsList: AvailableTrainAlertItem[] = [];

  for (const train of corridorTrains) {
    const trainNo = String(train.trainNumber || '').trim();
    if (!trainNo || trainNo === 'undefined') continue;
    const trainName = train.trainName || `Train ${trainNo}`;
    const classes = train.classes || (travelClass !== 'ANY' && travelClass !== 'ALL' ? [travelClass] : ['3A', 'SL', 'CC', '2S', '2A']);

    let bestResult: ReturnType<typeof RadarScheduler.parseSeatStatus> | null = null;
    let matchedClass = travelClass;

    if (train.avaiblitycache && Object.keys(train.avaiblitycache).length > 0) {
      if (travelClass === 'ALL' || travelClass === 'ANY') {
        for (const [cls, cacheItem] of Object.entries(train.avaiblitycache)) {
          const parsed = RadarScheduler.parseSeatStatus(cacheItem);
          if (parsed.isAvailable) {
            if (!bestResult || (!bestResult.isCurrAvbl && parsed.isCurrAvbl) || (parsed.seatsCount > bestResult.seatsCount)) {
              bestResult = parsed;
              matchedClass = cls;
            }
          }
        }
        if (!bestResult) {
          const firstItem = Object.values(train.avaiblitycache)[0];
          bestResult = RadarScheduler.parseSeatStatus(firstItem);
        }
      } else {
        const cacheItem = train.avaiblitycache[travelClass] || Object.values(train.avaiblitycache)[0];
        if (cacheItem) {
          bestResult = RadarScheduler.parseSeatStatus(cacheItem);
        }
      }
    }

    const lastStatus: MonitoredTrainStatus['lastStatus'] = bestResult
      ? (bestResult.isCurrAvbl
          ? 'CURR_AVBL'
          : (bestResult.isAvailable ? 'AVAILABLE' : (bestResult.isDeparted ? 'DEPARTED' : 'NOT_AVAILABLE')))
      : 'CHECKING';

    monitoredTrains.push({
      trainNumber: trainNo,
      trainName,
      departureTime: train.departureTime || '12:00',
      arrivalTime: train.arrivalTime || '--:--',
      duration: train.duration || '--',
      classes,
      lastStatus,
      seatsCount: bestResult?.seatsCount || 0,
      statusText: bestResult?.statusText || 'Checking live status',
      matchedClass,
      fare: bestResult?.fare,
      lastCheckedAt: nowIso,
      bookingUrl: 'https://www.irctc.co.in/nget/train-search'
    });

    if (bestResult?.isAvailable) {
      availableTrainsList.push({
        trainNumber: trainNo,
        trainName,
        departureTime: train.departureTime,
        arrivalTime: train.arrivalTime,
        duration: train.duration,
        travelClass: matchedClass,
        fare: bestResult.fare,
        seatsCount: bestResult.seatsCount,
        statusCode: bestResult.statusCode,
        statusText: bestResult.statusText,
        bookingUrl: 'https://www.irctc.co.in/nget/train-search'
      });
    }
  }

  const primary = availableTrainsList[0];
  const routeRadar: RadarJob = {
    id: params.radarId || `shared_${rawFrom}_${rawTo}_${journeyDate}`,
    clientId: 'shared_public',
    mode: 'ROUTE',
    fromCode: rawFrom,
    fromName: fromStn?.name || rawFrom,
    toCode: rawTo,
    toName: toStn?.name || rawTo,
    journeyDate,
    travelClass,
    quota,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastCheckedAt: nowIso,
    status: availableTrainsList.length > 0 ? 'SEAT_FOUND' : 'ACTIVE',
    checkCount: 1,
    failureCount: 0,
    lastStatusText: availableTrainsList.length > 0
      ? `${availableTrainsList.length} train(s) have seats available!`
      : (monitoredTrains.length > 0
          ? `Monitoring ${monitoredTrains.length} trains on ${rawFrom} -> ${rawTo}`
          : `Live SeatScout radar active for ${rawFrom} -> ${rawTo}`),
    monitoredTrains,
    foundSeatInfo: primary ? {
      trainNumber: primary.trainNumber,
      trainName: primary.trainName,
      availableBerths: primary.seatsCount,
      availabilityCode: primary.statusText,
      detectedAt: nowIso,
      bookingUrl: 'https://www.irctc.co.in/nget/train-search',
      travelClass: primary.travelClass || travelClass,
      quota,
      departureTime: primary.departureTime,
      arrivalTime: primary.arrivalTime,
      duration: primary.duration,
      estimatedFare: primary.fare,
      allAvailableTrains: availableTrainsList
    } : undefined
  };

  if (monitoredTrains.length > 0) {
    livePublicRadarCache.set(cacheKey, { radar: routeRadar, expiresAt: Date.now() + 45_000 });
  }
  return routeRadar;
}

/**
 * GET /api/radar/public-lookup
 * Universal cross-device radar resolver:
 * 1) Looks up radarId across all devices (no clientId restriction)
 * 2) Falls back to live IRCTC lookup using URL route/train params if radarId came from another environment
 */
radarRouter.get('/public-lookup', async (req, res) => {
  try {
    const radarId = typeof req.query.radarId === 'string' ? req.query.radarId.trim() : '';
    const existing = radarId ? RadarStore.getRadarById(radarId) : undefined;
    if (existing) {
      return res.json({
        success: true,
        source: 'radar_store',
        radar: existing
      });
    }

    const rawFrom = typeof req.query.from === 'string' ? req.query.from.trim().toUpperCase() : '';
    const rawTo = typeof req.query.to === 'string' ? req.query.to.trim().toUpperCase() : '';
    const rawTrain = typeof req.query.train === 'string'
      ? req.query.train.trim()
      : (typeof req.query.trainNumber === 'string' ? req.query.trainNumber.trim() : '');

    if (!rawFrom || !rawTo) {
      return res.status(404).json({
        success: false,
        error: 'Shared radar not found and missing route parameters'
      });
    }

    const modeParam = typeof req.query.mode === 'string' ? req.query.mode.trim().toUpperCase() : '';
    const mode: RadarMode = (modeParam === 'TRAIN' || (modeParam !== 'ROUTE' && Boolean(rawTrain))) ? 'TRAIN' : 'ROUTE';
    const journeyDate = (typeof req.query.date === 'string' && req.query.date.trim())
      ? req.query.date.trim()
      : new Date().toISOString().split('T')[0];
    const travelClass = (typeof req.query.class === 'string' && req.query.class.trim())
      ? req.query.class.trim().toUpperCase()
      : (mode === 'ROUTE' ? 'ANY' : '3A');
    const quota = (typeof req.query.quota === 'string' && req.query.quota.trim())
      ? req.query.quota.trim().toUpperCase()
      : 'GN';

    const fromStn = getStationByCodeSync(rawFrom);
    const toStn = getStationByCodeSync(rawTo);
    const nowIso = new Date().toISOString();

    let corridorTrains: any[] = [];
    try {
      corridorTrains = await fetchRealIrctcTrains(rawFrom, rawTo, journeyDate, quota, false);
    } catch (err) {
      console.warn('[RadarAPI] public-lookup corridor fetch warning:', err);
    }

    if (mode === 'TRAIN' && rawTrain) {
      const matchedCorridor = corridorTrains.find((t) => String(t.trainNumber) === rawTrain);
      const queryResult = await RadarScheduler.queryTrainAvailabilityWithDeduplication(
        rawTrain,
        rawFrom,
        rawTo,
        travelClass,
        quota,
        journeyDate,
        false
      ).catch(() => null);

      const parsed = queryResult?.result;
      const isAvail = Boolean(parsed?.isAvailable);
      const resolvedTrainName = matchedCorridor?.trainName || `Train ${rawTrain}`;
      const depTime = matchedCorridor?.departureTime || '12:00';
      const arrTime = matchedCorridor?.arrivalTime || '--:--';
      const dur = matchedCorridor?.duration || '--';

      const monitored: MonitoredTrainStatus[] = [
        {
          trainNumber: rawTrain,
          trainName: resolvedTrainName,
          departureTime: depTime,
          arrivalTime: arrTime,
          duration: dur,
          classes: matchedCorridor?.classes || [travelClass],
          lastStatus: parsed?.isCurrAvbl
            ? 'CURR_AVBL'
            : (isAvail ? 'AVAILABLE' : (parsed?.isDeparted ? 'DEPARTED' : 'NOT_AVAILABLE')),
          seatsCount: parsed?.seatsCount || 0,
          statusText: parsed?.statusText || 'Checking live availability...',
          matchedClass: travelClass,
          fare: parsed?.fare,
          lastCheckedAt: nowIso,
          bookingUrl: 'https://www.irctc.co.in/nget/train-search'
        }
      ];

      const liveRadar: RadarJob = {
        id: radarId || `shared_${rawFrom}_${rawTo}_${rawTrain}`,
        clientId: 'shared_public',
        mode: 'TRAIN',
        trainNumber: rawTrain,
        trainName: resolvedTrainName,
        fromCode: rawFrom,
        fromName: fromStn?.name || rawFrom,
        toCode: rawTo,
        toName: toStn?.name || rawTo,
        journeyDate,
        travelClass,
        quota,
        departureTime: depTime,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastCheckedAt: nowIso,
        status: isAvail ? 'SEAT_FOUND' : 'ACTIVE',
        checkCount: 1,
        failureCount: 0,
        lastStatusText: parsed?.statusText || `Live availability for ${rawTrain}`,
        monitoredTrains: monitored,
        foundSeatInfo: isAvail && parsed ? {
          trainNumber: rawTrain,
          trainName: resolvedTrainName,
          availableBerths: parsed.seatsCount || 1,
          availabilityCode: parsed.statusText,
          detectedAt: nowIso,
          bookingUrl: 'https://www.irctc.co.in/nget/train-search',
          travelClass,
          quota,
          departureTime: depTime,
          arrivalTime: arrTime,
          duration: dur,
          estimatedFare: parsed.fare
        } : undefined
      };

      return res.json({
        success: true,
        source: 'live_lookup',
        radar: liveRadar
      });
    }

    // ROUTE mode live lookup
    const monitoredTrains: MonitoredTrainStatus[] = [];
    const availableTrainsList: AvailableTrainAlertItem[] = [];

    for (const train of corridorTrains) {
      const trainNo = String(train.trainNumber || '').trim();
      if (!trainNo || trainNo === 'undefined') continue;
      const trainName = train.trainName || `Train ${trainNo}`;
      const classes = train.classes || (travelClass !== 'ANY' && travelClass !== 'ALL' ? [travelClass] : ['3A', 'SL', 'CC', '2S', '2A']);

      let bestResult: ReturnType<typeof RadarScheduler.parseSeatStatus> | null = null;
      let matchedClass = travelClass;

      if (train.avaiblitycache && Object.keys(train.avaiblitycache).length > 0) {
        if (travelClass === 'ALL' || travelClass === 'ANY') {
          for (const [cls, cacheItem] of Object.entries(train.avaiblitycache)) {
            const parsed = RadarScheduler.parseSeatStatus(cacheItem);
            if (parsed.isAvailable) {
              if (!bestResult || (!bestResult.isCurrAvbl && parsed.isCurrAvbl) || (parsed.seatsCount > bestResult.seatsCount)) {
                bestResult = parsed;
                matchedClass = cls;
              }
            }
          }
          if (!bestResult) {
            const firstItem = Object.values(train.avaiblitycache)[0];
            bestResult = RadarScheduler.parseSeatStatus(firstItem);
          }
        } else {
          const cacheItem = train.avaiblitycache[travelClass] || Object.values(train.avaiblitycache)[0];
          if (cacheItem) {
            bestResult = RadarScheduler.parseSeatStatus(cacheItem);
          }
        }
      }

      const lastStatus: MonitoredTrainStatus['lastStatus'] = bestResult
        ? (bestResult.isCurrAvbl
            ? 'CURR_AVBL'
            : (bestResult.isAvailable ? 'AVAILABLE' : (bestResult.isDeparted ? 'DEPARTED' : 'NOT_AVAILABLE')))
        : 'CHECKING';

      monitoredTrains.push({
        trainNumber: trainNo,
        trainName,
        departureTime: train.departureTime || '12:00',
        arrivalTime: train.arrivalTime || '--:--',
        duration: train.duration || '--',
        classes,
        lastStatus,
        seatsCount: bestResult?.seatsCount || 0,
        statusText: bestResult?.statusText || 'Checking live status',
        matchedClass,
        fare: bestResult?.fare,
        lastCheckedAt: nowIso,
        bookingUrl: 'https://www.irctc.co.in/nget/train-search'
      });

      if (bestResult?.isAvailable) {
        availableTrainsList.push({
          trainNumber: trainNo,
          trainName,
          departureTime: train.departureTime,
          arrivalTime: train.arrivalTime,
          duration: train.duration,
          travelClass: matchedClass,
          fare: bestResult.fare,
          seatsCount: bestResult.seatsCount,
          statusCode: bestResult.statusCode,
          statusText: bestResult.statusText,
          bookingUrl: 'https://www.irctc.co.in/nget/train-search'
        });
      }
    }

    const primary = availableTrainsList[0];
    const routeRadar: RadarJob = {
      id: radarId || `shared_${rawFrom}_${rawTo}_${journeyDate}`,
      clientId: 'shared_public',
      mode: 'ROUTE',
      fromCode: rawFrom,
      fromName: fromStn?.name || rawFrom,
      toCode: rawTo,
      toName: toStn?.name || rawTo,
      journeyDate,
      travelClass,
      quota,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastCheckedAt: nowIso,
      status: availableTrainsList.length > 0 ? 'SEAT_FOUND' : 'ACTIVE',
      checkCount: 1,
      failureCount: 0,
      lastStatusText: availableTrainsList.length > 0
        ? `${availableTrainsList.length} train(s) have seats available!`
        : `Checked ${monitoredTrains.length} trains on ${rawFrom} -> ${rawTo}`,
      monitoredTrains,
      foundSeatInfo: primary ? {
        trainNumber: primary.trainNumber,
        trainName: primary.trainName,
        availableBerths: primary.seatsCount,
        availabilityCode: primary.statusText,
        detectedAt: nowIso,
        bookingUrl: 'https://www.irctc.co.in/nget/train-search',
        travelClass: primary.travelClass || travelClass,
        quota,
        departureTime: primary.departureTime,
        arrivalTime: primary.arrivalTime,
        duration: primary.duration,
        estimatedFare: primary.fare,
        allAvailableTrains: availableTrainsList
      } : undefined
    };

    return res.json({
      success: true,
      source: 'live_lookup',
      radar: routeRadar
    });
  } catch (err: any) {
    console.error('[RadarAPI] public-lookup error:', err);
    return res.status(500).json({
      success: false,
      error: 'Failed to resolve shared radar',
      details: err?.message
    });
  }
});

/**
 * POST /api/radar/create
 * Create a new Train Radar or Route Radar
 */
radarRouter.post('/create', async (req, res) => {
  try {
    const {
      clientId,
      mode,
      trainNumber,
      trainName,
      fromCode,
      toCode,
      journeyDate,
      travelClass,
      quota = 'GN',
      departureTime
    } = req.body;

    if (!clientId || !mode || !fromCode || !toCode || !journeyDate || !travelClass) {
      return res.status(400).json({
        error: 'Missing required radar parameters (clientId, mode, fromCode, toCode, journeyDate, travelClass)'
      });
    }

    const cleanMode: RadarMode = mode === 'ROUTE' ? 'ROUTE' : 'TRAIN';
    const cleanFrom = fromCode.trim().toUpperCase();
    const cleanTo = toCode.trim().toUpperCase();
    const cleanDate = journeyDate.trim();
    const cleanClass = travelClass.trim().toUpperCase();
    const cleanQuota = quota.trim().toUpperCase();
    const cleanTrainNo = trainNumber ? String(trainNumber).trim() : undefined;

    // 1. Check duplicate prevention
    const existing = RadarStore.findDuplicateRadar({
      clientId,
      mode: cleanMode,
      trainNumber: cleanTrainNo,
      fromCode: cleanFrom,
      toCode: cleanTo,
      journeyDate: cleanDate,
      travelClass: cleanClass,
      quota: cleanQuota
    });

    if (existing) {
      console.log(`[RadarAPI] Duplicate radar request found for ${existing.id}. Returning existing instance.`);
      // If it was paused or stopped, resume it
      if (existing.status === 'PAUSED' || existing.status === 'STOPPED') {
        const resumed = RadarStore.updateRadar(existing.id, {
          status: 'ACTIVE',
          nextCheckAt: new Date().toISOString()
        });
        return res.json({ radar: resumed, isExisting: true, reactivated: true });
      }
      return res.json({ radar: existing, isExisting: true });
    }

    // 2. Fetch train details / route trains to seed monitoredTrains
    let monitoredTrains: any[] = [];
    if (Array.isArray(req.body.trains) && req.body.trains.length > 0) {
      monitoredTrains = req.body.trains
        .filter((t: any) => Boolean(t && (t.trainNumber || t.number) && String(t.trainNumber || t.number).trim() !== 'undefined'))
        .map((t: any) => {
          const num = String(t.trainNumber || t.number || '').trim();
          const name = t.trainName || t.name || `Train ${num}`;
          return {
            trainNumber: num,
            trainName: name,
            departureTime: t.departureTime || '12:00',
            arrivalTime: t.arrivalTime || '--:--',
            duration: t.duration || '--',
            classes: t.classes || [cleanClass],
            lastStatus: 'CHECKING' as const,
            seatsCount: 0,
            statusText: 'Initializing Radar...',
            lastCheckedAt: new Date().toISOString(),
            bookingUrl: 'https://www.irctc.co.in/nget/train-search'
          };
        });
    } else if (Array.isArray(req.body.monitoredTrains) && req.body.monitoredTrains.length > 0) {
      monitoredTrains = req.body.monitoredTrains.filter((t: any) => 
        Boolean(t && t.trainNumber && String(t.trainNumber).trim() !== 'undefined')
      );
    }

    if (cleanMode === 'ROUTE' && monitoredTrains.length === 0) {
      try {
        const routeTrains = await fetchRealIrctcTrains(cleanFrom, cleanTo, cleanDate, cleanQuota, false);
        if (routeTrains && routeTrains.length > 0) {
          monitoredTrains = routeTrains.map((t) => ({
            trainNumber: t.trainNumber,
            trainName: t.trainName,
            departureTime: t.departureTime,
            arrivalTime: t.arrivalTime,
            duration: t.duration,
            classes: t.classes || [cleanClass],
            lastStatus: 'CHECKING' as const,
            seatsCount: 0,
            statusText: 'Initializing Radar...',
            lastCheckedAt: new Date().toISOString(),
            bookingUrl: 'https://www.irctc.co.in/nget/train-search'
          }));
        }
      } catch (err) {
        console.warn('[RadarAPI] Route train fetch error:', err);
      }
    } else if (cleanMode === 'TRAIN' && monitoredTrains.length === 0) {
      monitoredTrains = [
        {
          trainNumber: cleanTrainNo || '12006',
          trainName: trainName || `Train ${cleanTrainNo}`,
          departureTime: departureTime || '18:00',
          arrivalTime: '--:--',
          duration: '--',
          classes: [cleanClass],
          lastStatus: 'CHECKING' as const,
          seatsCount: 0,
          statusText: 'Initializing Radar...',
          lastCheckedAt: new Date().toISOString(),
          bookingUrl: 'https://www.irctc.co.in/nget/train-search'
        }
      ];
    }

    const resolvedTrainName = trainName || (
      cleanTrainNo ? `Train ${cleanTrainNo}` : `${cleanFrom} → ${cleanTo} Express`
    );
    const cleanFromName =
      getStationByCodeSync(cleanFrom)?.name ||
      req.body.fromName ||
      cleanFrom;
    const cleanToName =
      getStationByCodeSync(cleanTo)?.name ||
      req.body.toName ||
      cleanTo;

    const nowIso = new Date().toISOString();
    const newRadar: RadarJob = {
      id: `radar_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      clientId,
      mode: cleanMode,
      trainNumber: cleanTrainNo,
      trainName: resolvedTrainName,
      fromCode: cleanFrom,
      fromName: cleanFromName,
      toCode: cleanTo,
      toName: cleanToName,
      journeyDate: cleanDate,
      travelClass: cleanClass,
      quota: cleanQuota,
      departureTime,
      createdAt: nowIso,
      updatedAt: nowIso,
      status: 'ACTIVE',
      lastCheckedAt: undefined,
      nextCheckAt: nowIso, // Immediate check
      checkCount: 0,
      failureCount: 0,
      successCount: 0,
      smartIntervalEnabled: req.body.smartIntervalEnabled !== false,
      effectiveIntervalMs: 25000,
      smartIntervalReason: 'Smart Interval Active · Initializing calibration...',
      specificSuccessRate: 100,
      lastStatusText: cleanMode === 'ROUTE' 
        ? `Monitoring all ${monitoredTrains.length || 'corridor'} trains on ${cleanFrom} → ${cleanTo}`
        : `Monitoring ${cleanTrainNo} (${cleanClass} · ${cleanQuota})`,
      monitoredTrains
    };

    RadarStore.saveRadar(newRadar);
    console.log(`[RadarAPI] Created ${cleanMode} Radar ${newRadar.id} for client ${clientId}`);

    // Rule: "If seats are already available when a Radar is started, immediately show/send the availability alert rather than waiting for the next polling cycle."
    // Trigger immediate scan asynchronously
    RadarScheduler.scanImmediately(newRadar.id).catch((err) => {
      console.error(`[RadarAPI] Immediate scan error for ${newRadar.id}:`, err);
    });

    // Fetch the updated radar after quick initial scan or return newly created
    const postScanRadar = RadarStore.getRadarById(newRadar.id) || newRadar;

    res.json({
      radar: postScanRadar,
      isExisting: false,
      message: `Started ${cleanMode} Radar. Monitoring 24/7 in backend.`
    });
  } catch (err: any) {
    console.error('[RadarAPI] Failed to create radar:', err);
    res.status(500).json({ error: 'Failed to create radar', details: err?.message });
  }
});

/**
 * POST /api/radar/pause-all
 * Pause all active radar jobs to save bandwidth without deleting the jobs
 */
radarRouter.post('/pause-all', (req, res) => {
  try {
    const { clientId } = req.body || {};
    const count = RadarStore.pauseAllRadars(clientId);
    console.log(`[RadarAPI] Paused all active radars${clientId ? ` for client ${clientId}` : ''}: ${count} jobs set to PAUSED`);
    res.json({ success: true, count });
  } catch (err: any) {
    console.error('[RadarAPI] Failed to pause all radars:', err);
    res.status(500).json({ error: 'Failed to pause all radars', details: err?.message });
  }
});

/**
 * POST /api/radar/smart-interval/all
 * Toggle AI-driven Smart Interval across all radars for client
 */
radarRouter.post('/smart-interval/all', (req, res) => {
  try {
    const { enabled, clientId } = req.body || {};
    const smartEnabled = enabled !== false;
    const count = RadarStore.setSmartIntervalAll(smartEnabled, clientId);
    console.log(`[RadarAPI] Set Smart Interval for all radars (${smartEnabled ? 'ENABLED' : 'DISABLED'}): ${count} radars updated`);
    res.json({ success: true, count, enabled: smartEnabled });
  } catch (err: any) {
    console.error('[RadarAPI] Failed to update smart interval globally:', err);
    res.status(500).json({ error: 'Failed to update smart interval globally', details: err?.message });
  }
});

/**
 * POST /api/radar/:id/pause
 */
radarRouter.post('/:id/pause', (req, res) => {
  const radar = RadarStore.getRadarById(req.params.id);
  if (!radar) return res.status(404).json({ error: 'Radar not found' });

  const updated = RadarStore.updateRadar(req.params.id, {
    status: 'PAUSED',
    lastStatusText: 'Radar paused by user'
  });
  res.json({ success: true, radar: updated });
});

/**
 * POST /api/radar/:id/resume
 */
radarRouter.post('/:id/resume', (req, res) => {
  const radar = RadarStore.getRadarById(req.params.id);
  if (!radar) return res.status(404).json({ error: 'Radar not found' });

  const updated = RadarStore.updateRadar(req.params.id, {
    status: 'ACTIVE',
    nextCheckAt: new Date().toISOString(),
    lastStatusText: 'Radar resumed. Monitoring active.'
  });

  // Trigger quick check
  RadarScheduler.scanImmediately(req.params.id).catch(() => {});

  res.json({ success: true, radar: updated });
});

/**
 * POST /api/radar/:id/stop
 */
radarRouter.post('/:id/stop', (req, res) => {
  const radar = RadarStore.getRadarById(req.params.id);
  if (!radar) return res.status(404).json({ error: 'Radar not found' });

  const updated = RadarStore.updateRadar(req.params.id, {
    status: 'STOPPED',
    lastStatusText: 'Radar stopped by user'
  });
  console.log(`[RadarAPI] Stopped monitoring radar ${req.params.id}`);
  res.json({ success: true, radar: updated });
});

/**
 * POST /api/radar/:id/smart-interval
 * Toggle AI-driven Smart Interval adaptive mode for a specific radar job
 */
radarRouter.post('/:id/smart-interval', (req, res) => {
  const radar = RadarStore.getRadarById(req.params.id);
  if (!radar) return res.status(404).json({ error: 'Radar not found' });

  const { enabled } = req.body || {};
  const smartEnabled = typeof enabled === 'boolean' ? enabled : !radar.smartIntervalEnabled;

  const totalChecks = radar.checkCount || 0;
  const successes = typeof radar.successCount === 'number'
    ? radar.successCount
    : Math.max(0, totalChecks - (radar.failureCount || 0));

  const smart = RadarScheduler.calculateSmartInterval({
    ...radar,
    successCount: successes,
    smartIntervalEnabled: smartEnabled
  });

  const nextCheckIso = new Date(Date.now() + smart.intervalMs).toISOString();

  const updated = RadarStore.updateRadar(req.params.id, {
    smartIntervalEnabled: smartEnabled,
    successCount: successes,
    effectiveIntervalMs: smart.intervalMs,
    smartIntervalReason: smart.reason,
    specificSuccessRate: smart.successRate,
    nextCheckAt: nextCheckIso
  });

  console.log(`[RadarAPI] Toggled Smart Interval for ${req.params.id}: ${smartEnabled ? 'ENABLED' : 'DISABLED'} (${Math.round(smart.intervalMs / 1000)}s)`);
  res.json({ success: true, radar: updated });
});

/**
 * POST /api/radar/:id/scan
 * Force immediate manual check
 */
radarRouter.post('/:id/scan', async (req, res) => {
  const radar = RadarStore.getRadarById(req.params.id);
  if (!radar) return res.status(404).json({ error: 'Radar not found' });

  const scanned = await RadarScheduler.scanImmediately(req.params.id);
  res.json({ success: true, radar: scanned });
});

/**
 * GET /api/radar/:id/trains
 * Get live monitored trains status for Route Radar
 */
radarRouter.get('/:id/trains', async (req, res) => {
  const radar = RadarStore.getRadarById(req.params.id);
  if (!radar) {
    const rawFrom = typeof req.query.from === 'string' ? req.query.from.trim().toUpperCase() : '';
    const rawTo = typeof req.query.to === 'string' ? req.query.to.trim().toUpperCase() : '';
    const journeyDate = (typeof req.query.date === 'string' && req.query.date.trim())
      ? req.query.date.trim()
      : new Date().toISOString().split('T')[0];
    const quota = (typeof req.query.quota === 'string' && req.query.quota.trim())
      ? req.query.quota.trim().toUpperCase()
      : 'GN';
    const travelClass = (typeof req.query.class === 'string' && req.query.class.trim())
      ? req.query.class.trim().toUpperCase()
      : 'ANY';

    if (rawFrom && rawTo) {
      try {
        const routeTrains = await fetchRealIrctcTrains(rawFrom, rawTo, journeyDate, quota, false);
        const mapped: MonitoredTrainStatus[] = routeTrains.map((t) => {
          let parsed: ReturnType<typeof RadarScheduler.parseSeatStatus> | null = null;
          let matchedClass = travelClass;
          if (t.avaiblitycache && Object.keys(t.avaiblitycache).length > 0) {
            if (travelClass === 'ANY' || travelClass === 'ALL') {
              for (const [cls, cacheItem] of Object.entries(t.avaiblitycache)) {
                const candidate = RadarScheduler.parseSeatStatus(cacheItem);
                if (candidate.isAvailable) {
                  if (!parsed || (!parsed.isCurrAvbl && candidate.isCurrAvbl) || (candidate.seatsCount > parsed.seatsCount)) {
                    parsed = candidate;
                    matchedClass = cls;
                  }
                }
              }
              if (!parsed) {
                parsed = RadarScheduler.parseSeatStatus(Object.values(t.avaiblitycache)[0]);
              }
            } else {
              const cacheItem = t.avaiblitycache[travelClass] || Object.values(t.avaiblitycache)[0];
              if (cacheItem) {
                parsed = RadarScheduler.parseSeatStatus(cacheItem);
              }
            }
          }
          return {
            trainNumber: t.trainNumber,
            trainName: t.trainName,
            departureTime: t.departureTime,
            arrivalTime: t.arrivalTime,
            duration: t.duration,
            classes: t.classes || [travelClass],
            lastStatus: parsed
              ? (parsed.isCurrAvbl ? 'CURR_AVBL' : (parsed.isAvailable ? 'AVAILABLE' : (parsed.isDeparted ? 'DEPARTED' : 'NOT_AVAILABLE')))
              : 'CHECKING',
            seatsCount: parsed?.seatsCount || 0,
            statusText: parsed?.statusText || 'Checking availability...',
            matchedClass,
            fare: parsed?.fare,
            lastCheckedAt: new Date().toISOString(),
            bookingUrl: 'https://www.irctc.co.in/nget/train-search'
          };
        });
        return res.json({
          radarId: req.params.id,
          mode: 'ROUTE',
          monitoredTrains: mapped,
          foundSeatInfo: undefined
        });
      } catch (err) {
        console.warn('[RadarAPI] Live /:id/trains fallback error:', err);
      }
    }
    return res.status(404).json({ error: 'Radar not found' });
  }

  if (radar.mode === 'ROUTE' && (!radar.monitoredTrains || radar.monitoredTrains.length === 0)) {
    try {
      const routeTrains = await fetchRealIrctcTrains(radar.fromCode, radar.toCode, radar.journeyDate, radar.quota, false);
      if (routeTrains && routeTrains.length > 0) {
        const mapped = routeTrains.map((t) => ({
          trainNumber: t.trainNumber,
          trainName: t.trainName,
          departureTime: t.departureTime,
          arrivalTime: t.arrivalTime,
          duration: t.duration,
          classes: t.classes || [radar.travelClass],
          lastStatus: 'CHECKING' as const,
          seatsCount: 0,
          statusText: 'Checking availability...',
          lastCheckedAt: new Date().toISOString(),
          bookingUrl: 'https://www.irctc.co.in/nget/train-search'
        }));
        RadarStore.updateRadar(radar.id, { monitoredTrains: mapped });
        radar.monitoredTrains = mapped;
      }
    } catch (err) {
      console.warn('[RadarAPI] Failed to auto-populate trains on query:', err);
    }
  }

  res.json({
    radarId: radar.id,
    mode: radar.mode,
    monitoredTrains: radar.monitoredTrains || [],
    foundSeatInfo: radar.foundSeatInfo
  });
});

/**
 * POST /api/radar/delete-batch
 * Delete multiple radars simultaneously by IDs
 */
radarRouter.post('/delete-batch', (req, res) => {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids)) {
    return res.status(400).json({ error: 'ids array required' });
  }
  const count = RadarStore.deleteRadarsBatch(ids);
  console.log(`[RadarAPI] Batch deleted ${count} radars`);
  res.json({ success: true, count });
});

/**
 * POST /api/radar/delete-all
 * Delete all radars for client (can filter by type: 'ACTIVE' | 'HISTORY' | 'ALL')
 */
radarRouter.post('/delete-all', (req, res) => {
  const { clientId, type = 'ALL' } = req.body;
  const count = RadarStore.deleteAllRadarsForClient(clientId, type);
  console.log(`[RadarAPI] Deleted all ${type} radars for client ${clientId}: ${count} deleted`);
  res.json({ success: true, count });
});

/**
 * DELETE /api/radar/:id
 */
radarRouter.delete('/:id', (req, res) => {
  const deleted = RadarStore.deleteRadar(req.params.id);
  res.json({ success: deleted });
});

/**
 * GET /api/radar/metrics
 * Telemetry endpoint for radar ping success rates, latency, and IRCTC health over time
 */
radarRouter.get('/metrics', (req, res) => {
  try {
    const timeframe = (req.query.timeframe as string) || '24h';
    const data = RadarMetricsStore.getMetrics(timeframe);
    res.json(data);
  } catch (err: any) {
    console.error('[RadarAPI] Failed to retrieve metrics:', err);
    res.status(500).json({ error: 'Failed to retrieve radar metrics', details: err?.message });
  }
});

/**
 * POST /api/radar/ping-test
 * Trigger an instant diagnostic ping to IRCTC gateway to measure latency & availability
 */
radarRouter.post('/ping-test', async (req, res) => {
  const startTime = Date.now();
  try {
    const testTrainNo = '12006';
    const testDate = new Date().toISOString().split('T')[0];
    
    // Quick probe to IRCTC route service
    const probe = await fetchRealIrctcTrains('NDLS', 'CDG', testDate, 'GN', false);
    const latencyMs = Date.now() - startTime;
    const isSuccess = Array.isArray(probe) && probe.length > 0;

    const recorded = RadarMetricsStore.recordPing({
      latencyMs,
      success: isSuccess,
      statusCode: isSuccess ? 200 : 504,
      target: 'IRCTC_GATEWAY',
      label: 'Manual Diagnostic Health Ping'
    });

    res.json({
      success: isSuccess,
      latencyMs,
      statusCode: isSuccess ? 200 : 504,
      message: isSuccess
        ? `IRCTC PRS gateway responded in ${latencyMs}ms (Optimal)`
        : `Upstream gateway delayed or timed out (${latencyMs}ms)`,
      ping: recorded
    });
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    const recorded = RadarMetricsStore.recordPing({
      latencyMs,
      success: false,
      statusCode: 502,
      target: 'IRCTC_GATEWAY',
      label: 'Manual Diagnostic Health Ping',
      error: err?.message || String(err)
    });

    res.json({
      success: false,
      latencyMs,
      statusCode: 502,
      message: `Probe failed: ${err?.message || 'IRCTC Gateway Unreachable'}`,
      ping: recorded
    });
  }
});

/**
 * POST /api/radar/metrics/clear
 */
radarRouter.post('/metrics/clear', (req, res) => {
  RadarMetricsStore.clearMetrics();
  res.json({ success: true, message: 'Metrics history reset' });
});

/**
 * GET /api/radar/whatsapp-status
 * Check whether Meta WhatsApp Cloud API integration is configured
 */
radarRouter.get('/whatsapp-status', (_req, res) => {
  const metaStatus = MetaWhatsappService.getIntegrationStatus();
  res.json({
    ...metaStatus,
    verifiedPhonesCount: phoneStore.getAllVerifiedPhones().length
  });
});

function buildFallbackRadarFromQuery(query: Record<string, any>): RadarJob {
  const fromCode = String(query.from || 'NDLS').toUpperCase();
  const toCode = String(query.to || 'CDG').toUpperCase();
  const mode = String(query.mode || (query.train ? 'TRAIN' : 'ROUTE')).toUpperCase() === 'TRAIN' ? 'TRAIN' : 'ROUTE';
  const fromStn = getStationByCodeSync(fromCode);
  const toStn = getStationByCodeSync(toCode);
  return {
    id: String(query.radarId || 'preview'),
    clientId: 'preview',
    mode,
    trainNumber: query.train ? String(query.train) : undefined,
    trainName: query.trainName ? String(query.trainName) : undefined,
    fromCode,
    fromName: fromStn?.name || fromCode,
    toCode,
    toName: toStn?.name || toCode,
    journeyDate: String(query.date || new Date().toISOString().split('T')[0]),
    travelClass: String(query.class || 'ANY'),
    quota: String(query.quota || 'GN'),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'ACTIVE',
    checkCount: 1,
    failureCount: 0,
    lastStatusText: 'Live SeatScout berth monitoring active',
    monitoredTrains: []
  };
}

async function resolveRadarForShareImage(query: Record<string, any>, paramId?: string): Promise<RadarJob> {
  const radarId = paramId || (typeof query.radarId === 'string' ? query.radarId : '');
  const fromCode = typeof query.from === 'string' ? query.from.trim().toUpperCase() : '';
  const toCode = typeof query.to === 'string' ? query.to.trim().toUpperCase() : '';
  const trainNumber = typeof query.train === 'string' ? query.train.trim() : '';
  const journeyDate = typeof query.date === 'string' ? query.date.trim() : '';
  const travelClass = typeof query.class === 'string' ? query.class.trim().toUpperCase() : '';
  const quota = typeof query.quota === 'string' ? query.quota.trim().toUpperCase() : '';
  const mode = typeof query.mode === 'string' ? query.mode.trim().toUpperCase() : '';

  const stored = RadarStore.findMatchingPublicRadar({
    radarId: radarId || undefined,
    mode: mode || undefined,
    trainNumber: trainNumber || undefined,
    fromCode: fromCode || undefined,
    toCode: toCode || undefined,
    journeyDate: journeyDate || undefined,
    travelClass: travelClass || undefined,
    quota: quota || undefined
  });

  if (stored && (stored.foundSeatInfo || (stored.monitoredTrains && stored.monitoredTrains.length > 0))) {
    return stored;
  }

  if (fromCode && toCode) {
    try {
      const liveRadar = await Promise.race<RadarJob | null>([
        resolveLiveRadarFromQuery({
          radarId: radarId || stored?.id,
          mode,
          from: fromCode,
          to: toCode,
          date: journeyDate,
          travelClass,
          quota,
          train: trainNumber
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
      ]);
      if (liveRadar) {
        return liveRadar;
      }
    } catch {
      // fall back cleanly below
    }
  }

  return stored || buildFallbackRadarFromQuery({ ...query, ...(radarId ? { radarId } : {}) });
}

/**
 * GET /api/radar/share-image.png
 * Dynamic PNG card for WhatsApp OpenGraph previews when sharing query-param or short links
 */
radarRouter.get('/share-image.png', async (req, res) => {
  try {
    const radar = await resolveRadarForShareImage(req.query as Record<string, any>);
    const pngBuffer = renderRadarSharePngBuffer(radar);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.send(pngBuffer);
  } catch (err) {
    console.error('[RadarAPI] Error rendering fallback share-image.png:', err);
    return res.status(500).send('Unable to render image');
  }
});

/**
 * GET /api/radar/:id/share-image.png
 * Dynamic PNG card embedding SeatScout branding + live radar details for WhatsApp link previews
 */
radarRouter.get('/:id/share-image.png', async (req, res) => {
  try {
    const radar = await resolveRadarForShareImage(req.query as Record<string, any>, req.params.id);
    const pngBuffer = renderRadarSharePngBuffer(radar);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=30');
    return res.send(pngBuffer);
  } catch (err) {
    console.error('[RadarAPI] Error rendering radar share-image.png:', err);
    return res.status(500).send('Unable to render image');
  }
});

/**
 * POST /api/radar/:id/share/whatsapp
 * Build and share current train availability link via configured Meta WhatsApp integration
 */
radarRouter.post('/:id/share/whatsapp', async (req, res) => {
  try {
    const radar = RadarStore.getRadarById(req.params.id);
    if (!radar) {
      return res.status(404).json({ success: false, error: 'Radar job not found' });
    }

    const { phone, availabilityUrl, customNote } = req.body || {};
    const configuredPublicOrigin = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    const isConfiguredSafeHttps =
      /^https:\/\//i.test(configuredPublicOrigin) &&
      !/^https:\/\/(ais-(?:dev|pre)-|localhost|127\.0\.0\.1)/i.test(configuredPublicOrigin);
    const reqHost = (req.get('host') || '').toLowerCase();
    const reqProto = ((req.headers['x-forwarded-proto'] as string) || req.protocol || 'http').split(',')[0].trim();
    const isPrivateOrInsecureHost =
      !reqHost ||
      reqHost.startsWith('ais-dev-') ||
      reqHost.startsWith('ais-pre-') ||
      reqHost.startsWith('localhost') ||
      reqHost.startsWith('127.0.0.1') ||
      reqProto !== 'https';
    const publicOrigin =
      (isConfiguredSafeHttps ? configuredPublicOrigin : '') ||
      (!isPrivateOrInsecureHost ? `${reqProto}://${reqHost}` : 'https://seatscout-90983624846.us-west1.run.app');

    const defaultRadarLink = `${publicOrigin}/r/${encodeShortRadarSlug(radar)}`;

    let liveLink = (typeof availabilityUrl === 'string' && availabilityUrl.trim())
      ? availabilityUrl.trim()
      : defaultRadarLink;
    liveLink = liveLink.replace(/^https?:\/\/(ais-(?:dev|pre)-[^/]+|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?|seatscout\.duckdns\.org)/i, publicOrigin);

    const fromLabel = radar.fromName && radar.fromName !== radar.fromCode
      ? `${radar.fromName} (${radar.fromCode})`
      : radar.fromCode;
    const toLabel = radar.toName && radar.toName !== radar.toCode
      ? `${radar.toName} (${radar.toCode})`
      : radar.toCode;

    const formatPrettyDate = (isoDate: string) => {
      try {
        const d = new Date(`${isoDate}T00:00:00`);
        if (Number.isNaN(d.getTime())) return isoDate;
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch {
        return isoDate;
      }
    };

    const classLabel = radar.travelClass === 'ANY' ? 'Any Class' : radar.travelClass;

    // Build clean, human-readable availability summary without fragile emojis
    let statusBlock = `Status: ${radar.lastStatusText || 'Monitoring live availability'}`;
    if (radar.foundSeatInfo) {
      const allAvail = radar.foundSeatInfo.allAvailableTrains || [];
      if (radar.mode === 'ROUTE' && allAvail.length > 0) {
        const trainLines = allAvail.slice(0, 4).map((t, idx) => {
          const seatWord = t.seatsCount === 1 ? 'seat' : 'seats';
          const extras: string[] = [];
          if (t.departureTime && t.departureTime !== '--:--') extras.push(`Dep ${t.departureTime}`);
          if (t.travelClass) extras.push(`Class ${t.travelClass}`);
          if (t.fare) extras.push(`Rs. ${t.fare}`);
          const detailLine = extras.length > 0 ? `   ${t.statusText} (${t.seatsCount} ${seatWord}) | ${extras.join(' | ')}` : `   ${t.statusText} (${t.seatsCount} ${seatWord})`;
          return `${idx + 1}. *${t.trainNumber} ${t.trainName}*\n${detailLine}`;
        });
        const moreLine = allAvail.length > 4 ? `\n   +${allAvail.length - 4} more trains open on SeatScout` : '';
        statusBlock = `*${allAvail.length} ${allAvail.length === 1 ? 'Train' : 'Trains'} With Available Seats:*\n${trainLines.join('\n')}${moreLine}`;
      } else {
        const f = radar.foundSeatInfo;
        const berthWord = f.availableBerths === 1 ? 'berth' : 'berths';
        const extras: string[] = [];
        if (f.departureTime && f.departureTime !== '--:--') extras.push(`Dep ${f.departureTime}`);
        if (f.travelClass && f.travelClass !== 'ANY') extras.push(`Class ${f.travelClass}`);
        if (f.estimatedFare) extras.push(`Rs. ${f.estimatedFare}`);
        statusBlock = `*Confirmed Seat Available:* ${f.availabilityCode} (${f.availableBerths} ${berthWord})${extras.length > 0 ? `\nDetails: ${extras.join(' | ')}` : ''}`;
      }
    } else if (radar.monitoredTrains && radar.monitoredTrains.length > 0) {
      const availTrains = radar.monitoredTrains.filter(
        (t) => t.lastStatus === 'AVAILABLE' || t.lastStatus === 'CURR_AVBL'
      );
      if (availTrains.length > 0) {
        const trainLines = availTrains.slice(0, 3).map((t, idx) => {
          const cnt = t.seatsCount || 0;
          const seatLabel = cnt > 0 ? ` (${cnt} ${cnt === 1 ? 'seat' : 'seats'})` : '';
          return `${idx + 1}. *${t.trainNumber} ${t.trainName}*\n   ${t.statusText || t.lastStatus}${seatLabel}`;
        });
        statusBlock = `*Available Now:*\n${trainLines.join('\n')}`;
      } else if (radar.mode === 'TRAIN') {
        statusBlock = `Status: ${radar.monitoredTrains[0]?.statusText || radar.lastStatusText || 'Monitoring live availability'}`;
      }
    }

    const headerTitle = radar.mode === 'TRAIN'
      ? `*SeatScout — ${radar.trainNumber || ''} ${radar.trainName || 'Train Alert'}*`.replace(/\s+/g, ' ').trim()
      : '*SeatScout — Live Route Seat Alert*';

    const messageLines = [
      headerTitle,
      `Route: ${fromLabel} -> ${toLabel}`,
      `Date: ${formatPrettyDate(radar.journeyDate)} | Class: ${classLabel} | Quota: ${radar.quota}`,
      '',
      statusBlock
    ];

    if (customNote && typeof customNote === 'string' && customNote.trim()) {
      messageLines.push('', `Note: ${customNote.trim()}`);
    }

    messageLines.push(
      '',
      '*Live Radar & Availability:*',
      liveLink,
      '',
      '*Book on IRCTC:*',
      'https://www.irctc.co.in/nget/train-search'
    );

    const messageText = messageLines.join('\n');
    const metaStatus = MetaWhatsappService.getIntegrationStatus();

    const shareImageParams = new URLSearchParams({
      from: radar.fromCode,
      to: radar.toCode,
      date: radar.journeyDate,
      class: radar.travelClass,
      quota: radar.quota,
      mode: radar.mode,
      ...(radar.trainNumber ? { train: radar.trainNumber } : {})
    });
    const shareImageUrl = `${publicOrigin}/api/radar/${encodeURIComponent(radar.id)}/share-image.png?${shareImageParams.toString()}`;

    // If no recipient phone provided, prepare universal wa.me share URL so user can select any contact/group
    if (!phone || !String(phone).trim()) {
      const whatsappDirectUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;
      return res.json({
        success: true,
        deliveredViaMetaApi: false,
        provider: 'WHATSAPP_DIRECT',
        whatsappDirectUrl,
        imageUrl: shareImageUrl,
        messageText,
        metaStatus,
        details: 'WhatsApp share link generated. Open WhatsApp to choose any contact or group.'
      });
    }

    const dispatchResult = await MetaWhatsappService.sendAvailabilityShareWhatsapp({
      toPhone: String(phone).trim(),
      message: messageText,
      previewUrl: true,
      imageUrl: shareImageUrl
    });

    if (dispatchResult.deliveredViaMetaApi) {
      phoneStore.addAlertToHistory(
        String(phone).trim(),
        'WHATSAPP',
        messageText,
        'delivered'
      );
    }

    return res.status(dispatchResult.success ? 200 : 400).json({
      ...dispatchResult,
      messageText,
      metaStatus
    });
  } catch (err: any) {
    console.error('[RadarAPI] Error sharing radar via WhatsApp:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Failed to share train availability via WhatsApp'
    });
  }
});
