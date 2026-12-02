import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  SeatScoutWatch, 
  NotificationSettings, 
  AlertHistoryItem,
  PingLogEntry,
  AvailableTrainAlertItem
} from './types';
import { 
  getInitialWatches, 
  saveWatches, 
  getStoredSettings, 
  saveStoredSettings, 
  getAlertHistory, 
  saveAlertHistory,
  getStoredTheme,
  saveStoredTheme,
  AppTheme
} from './utils/storage';
import { playSeatAlertSound, sendDesktopNotification, requestNotificationPermission, triggerInAppNotification } from './utils/audioAlert';
import { PhoneNotificationModal } from './components/PhoneNotificationModal';
import { BrowserSettingsGuidanceModal } from './components/BrowserSettingsGuidanceModal';
import { InAppNotificationToast } from './components/InAppNotificationToast';
import { SeatAvailableModal } from './components/SeatAvailableModal';
import { PhoneNotificationClient } from './services/phoneNotificationClient';
import { 
  fetchLiveAvailability, 
  fetchLiveAvailabilityDetailed,
  fetchLiveTrains,
  fetchNetworkHealth 
} from './services/railwayApi';
import { 
  calculateAdaptivePolling, 
  recordNetworkObservation,
  updateGatewayHealth 
} from './services/adaptivePollingService';

import { SimpleHeader } from './components/SimpleHeader';
import { CreateWatchScreen } from './components/CreateWatchScreen';
import { HowItWorksScreen } from './components/HowItWorksScreen';
import { HistoryScreen } from './components/HistoryScreen';
import { RadarDashboard } from './components/RadarDashboard';
import { AmbientRailwayBackground } from './components/AmbientRailwayBackground';
import { RadarApiService } from './services/radarApiService';
import { ServerRadarJob, TrainClass, QuotaType } from './types';
import { decodeShortRadarSlug } from './utils/publicUrl';

export default function App() {
  const [watches, setWatches] = useState<SeatScoutWatch[]>(() => {
    const loaded = getInitialWatches();
    return loaded.map((w) => ({
      ...w,
      adaptivePolling: calculateAdaptivePolling(w)
    }));
  });
  const [settings, setSettings] = useState<NotificationSettings>(() => getStoredSettings());
  const [history, setHistory] = useState<AlertHistoryItem[]>(() => getAlertHistory());
  const [theme, setTheme] = useState<AppTheme>(() => getStoredTheme());
  const inFlightScansRef = useRef<Set<string>>(new Set());

  // 24/7 Backend Server Radars State
  const [serverRadars, setServerRadars] = useState<ServerRadarJob[]>([]);
  const [highlightRadarId, setHighlightRadarId] = useState<string | null>(null);
  const [sharedRadar, setSharedRadar] = useState<ServerRadarJob | null>(null);
  const [isLoadingSharedRadar, setIsLoadingSharedRadar] = useState<boolean>(false);
  const [isTrackingSharedRadar, setIsTrackingSharedRadar] = useState<boolean>(false);

  // Screen State: 'create' | 'monitoring' | 'history' | 'how_it_works'
  const [currentScreen, setCurrentScreen] = useState<'create' | 'monitoring' | 'history' | 'how_it_works'>('create');
  const [activeWatchId, setActiveWatchId] = useState<string | null>(() => {
    const initial = getInitialWatches();
    return initial.length > 0 ? initial[0].id : null;
  });

  // Active Alert Modal State (Celebratory Confetti & Actionable Booking Portal)
  const [activeModalRadar, setActiveModalRadar] = useState<ServerRadarJob | null>(null);
  const [activeModalWatch, setActiveModalWatch] = useState<SeatScoutWatch | null>(null);

  // Track notified radar events so alerts trigger reliably on new seat release
  const notifiedRadarFingerprintsRef = useRef<Map<string, string>>(new Map());

  // Phone & Alert Notification State
  const [isPhoneModalOpen, setIsPhoneModalOpen] = useState<boolean>(false);
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(() => PhoneNotificationClient.getSavedPhone());
  const [hasSavedAlertDetails, setHasSavedAlertDetails] = useState<boolean>(() =>
    Boolean(PhoneNotificationClient.getSavedPhone() || PhoneNotificationClient.getSavedEmail())
  );
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'default';
  });

  // Helper to determine if notification permission has been explicitly denied by browser or user
  const isPermissionDenied = (perm?: NotificationPermission): boolean => {
    const current = perm !== undefined ? perm : notificationPermission;
    return current === 'denied';
  };

  const [showDeniedGuidance, setShowDeniedGuidance] = useState<boolean>(false);

  const handleRequestNotificationPermission = async () => {
    const res = await requestNotificationPermission();
    setNotificationPermission(res.permission);

    if (isPermissionDenied(res.permission)) {
      console.log('[App] Notification permission is "denied". Guiding user toward manual browser settings.');
      setShowDeniedGuidance(true);
    } else if (res.isIframeBlocked || res.permission !== 'granted') {
      setIsPhoneModalOpen(true);
    }
  };

  const handleRecheckNotificationPermission = async () => {
    const res = await requestNotificationPermission();
    setNotificationPermission(res.permission);
    if (res.permission === 'granted') {
      setShowDeniedGuidance(false);
      sendDesktopNotification('✅ Screen Pop-ups Enabled!', {
        body: 'Browser notifications are now unblocked and active for live IRCTC seat alerts.'
      });
    }
  };

  // Exponential Backoff Auto-Retry Configuration for Radar Polling
  const RADAR_BASE_POLL_INTERVAL_MS = 3500;
  const RADAR_MAX_BACKOFF_INTERVAL_MS = 30000;
  const RADAR_BACKOFF_MULTIPLIER = 1.8;

  const consecutiveFailuresRef = useRef<number>(0);
  const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isPollingInProgressRef = useRef<boolean>(false);

  // Helper to compute exponential backoff delay with jitter
  const calculateBackoffDelay = (failures: number): number => {
    if (failures <= 0) return RADAR_BASE_POLL_INTERVAL_MS;
    // Exponential formula: base * (multiplier ^ failures) + random jitter (0-500ms)
    const exponential = RADAR_BASE_POLL_INTERVAL_MS * Math.pow(RADAR_BACKOFF_MULTIPLIER, failures);
    const jitter = Math.floor(Math.random() * 500);
    return Math.min(Math.round(exponential + jitter), RADAR_MAX_BACKOFF_INTERVAL_MS);
  };

  // Fetch and poll server radars with resilient exponential backoff
  const refreshServerRadars = useCallback(async (isManualTrigger = false): Promise<void> => {
    // Avoid multiple overlapping network calls
    if (isPollingInProgressRef.current) return;
    isPollingInProgressRef.current = true;

    // Clear any pending poll timer before running
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }

    try {
      const res = await RadarApiService.listRadars();
      if (res && res.radars) {
        setServerRadars(res.radars);

        // Detailed console logger tracking the JSON response body structure for radar monitoring & seat notifications
        console.groupCollapsed(
          `%c[RadarSync] 🛰️ Server Response: ${res.radars.length} radar(s) received | Active: ${res.activeCount ?? 0} | Seat Found: ${res.seatFoundCount ?? 0}`,
          'color: #3b82f6; font-weight: bold;'
        );
        console.log('[RadarSync:RawResponse] Full JSON payload:', res);

        res.radars.forEach((radar, index) => {
          const availableTrains = (radar.monitoredTrains || []).filter(
            (t) => t.lastStatus === 'CURR_AVBL' || (t.lastStatus === 'AVAILABLE' && (t.seatsCount || 0) > 0)
          );
          const hasSeatsNotificationTrigger =
            (radar.status === 'SEAT_FOUND' && Boolean(radar.foundSeatInfo)) || availableTrains.length > 0;

          console.group(
            `%c[RadarSync:Job #${index + 1}] ID: ${radar.id} | Mode: ${radar.mode} | Status: ${radar.status} | Trigger Notification: ${hasSeatsNotificationTrigger ? '🔔 YES' : '⏳ NO'}`,
            hasSeatsNotificationTrigger
              ? 'color: #10b981; font-weight: bold;'
              : 'color: #6366f1; font-weight: bold;'
          );

          console.log('[RadarSync:Job:Metadata]', {
            id: radar.id,
            clientId: radar.clientId,
            mode: radar.mode,
            status: radar.status,
            trainNumber: radar.trainNumber,
            trainName: radar.trainName,
            route: `${radar.fromCode} -> ${radar.toCode}`,
            journeyDate: radar.journeyDate,
            travelClass: radar.travelClass,
            quota: radar.quota,
            checkCount: radar.checkCount,
            lastCheckedAt: radar.lastCheckedAt,
            nextCheckAt: radar.nextCheckAt,
            lastStatusText: radar.lastStatusText,
            lastError: radar.lastError,
          });

          console.log('[RadarSync:Job:SeatFoundInfo]', {
            hasFoundSeatInfo: Boolean(radar.foundSeatInfo),
            foundSeatInfo: radar.foundSeatInfo || null,
          });

          console.log('[RadarSync:Job:MonitoredTrains]', {
            totalTrains: radar.monitoredTrains?.length || 0,
            trains: (radar.monitoredTrains || []).map((t) => ({
              trainNumber: t.trainNumber,
              trainName: t.trainName,
              lastStatus: t.lastStatus,
              seatsCount: t.seatsCount,
              statusText: t.statusText,
              isAvailable: (t as any).isAvailable ?? (t.lastStatus === 'CURR_AVBL' || t.lastStatus === 'AVAILABLE'),
              lastCheckedAt: t.lastCheckedAt,
            })),
            qualifyingAvailableTrains: availableTrains,
          });

          console.log('[RadarSync:Job:TriggerDiagnostics]', {
            radarStatus: radar.status,
            isSeatFoundStatus: radar.status === 'SEAT_FOUND',
            hasFoundSeatInfo: Boolean(radar.foundSeatInfo),
            seatFoundConditionMet: radar.status === 'SEAT_FOUND' && Boolean(radar.foundSeatInfo),
            qualifyingAvailableTrainsCount: availableTrains.length,
            willTriggerNotification: hasSeatsNotificationTrigger,
            rawJobObject: radar,
          });

          console.groupEnd();
        });

        console.groupEnd();
      } else {
        console.warn('[RadarSync] Received empty or unexpected radar response structure:', res);
      }

      // If recovering from a previous network drop, log recovery
      if (consecutiveFailuresRef.current > 0) {
        console.log(
          `%c[RadarSync] Connection restored after ${consecutiveFailuresRef.current} failed attempt(s). Resetting poll interval to ${RADAR_BASE_POLL_INTERVAL_MS}ms.`,
          'color: #10b981; font-weight: bold;'
        );
      }
      consecutiveFailuresRef.current = 0;

      // Reschedule next normal poll
      pollTimeoutRef.current = setTimeout(() => {
        refreshServerRadars();
      }, RADAR_BASE_POLL_INTERVAL_MS);
    } catch (err: any) {
      consecutiveFailuresRef.current += 1;
      const nextDelay = calculateBackoffDelay(consecutiveFailuresRef.current);

      console.warn(
        `%c[RadarSync] Radar request failed (failure #${consecutiveFailuresRef.current}). Rescheduling retry with exponential backoff in ${(nextDelay / 1000).toFixed(1)}s:`,
        'color: #f59e0b; font-weight: bold;',
        err?.message || err
      );

      // Reschedule retry using exponential backoff delay
      pollTimeoutRef.current = setTimeout(() => {
        refreshServerRadars();
      }, nextDelay);
    } finally {
      isPollingInProgressRef.current = false;
    }
  }, []);

  useEffect(() => {
    // Initial immediate poll on mount
    refreshServerRadars();

    // Instant recovery when device reconnects to Wi-Fi/Internet
    const handleOnline = () => {
      console.log('[RadarSync] Network online event detected! Instantly reconnecting radar monitor...');
      consecutiveFailuresRef.current = 0;
      refreshServerRadars(true);
    };

    // Re-check radar status when tab becomes visible again
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshServerRadars(true);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current);
        pollTimeoutRef.current = null;
      }
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshServerRadars]);

  // Monitor server radars (both Route Radar and Train Radar) for seat release events:
  // Plays instant audio chime, broadcasts in-app popup toast, desktop notification, and opens celebratory modal!
  useEffect(() => {
    if (!serverRadars || serverRadars.length === 0) return;

    serverRadars.forEach((radar) => {
      const availableTrains = (radar.monitoredTrains || []).filter(
        (t) => t.lastStatus === 'CURR_AVBL' || (t.lastStatus === 'AVAILABLE' && (t.seatsCount || 0) > 0)
      );

      const hasSeats = (radar.status === 'SEAT_FOUND' && Boolean(radar.foundSeatInfo)) || availableTrains.length > 0;

      if (hasSeats) {
        const primary = radar.foundSeatInfo || {
          trainNumber: availableTrains[0]?.trainNumber || radar.trainNumber || '12006',
          trainName: availableTrains[0]?.trainName || radar.trainName || 'Express',
          availableBerths: availableTrains[0]?.seatsCount || 4,
          availabilityCode: availableTrains[0]?.statusText || 'CURR_AVBL',
          detectedAt: new Date().toISOString(),
          bookingUrl: 'https://www.irctc.co.in/nget/train-search',
          travelClass: availableTrains[0]?.matchedClass || radar.travelClass,
          quota: radar.quota,
          departureTime: availableTrains[0]?.departureTime,
          arrivalTime: availableTrains[0]?.arrivalTime,
          duration: availableTrains[0]?.duration,
          estimatedFare: availableTrains[0]?.fare,
          allAvailableTrains: availableTrains.map((at) => ({
            trainNumber: at.trainNumber,
            trainName: at.trainName,
            departureTime: at.departureTime,
            arrivalTime: at.arrivalTime,
            duration: at.duration,
            travelClass: at.matchedClass || (radar.travelClass !== 'ANY' && radar.travelClass !== 'ALL' ? radar.travelClass : undefined),
            fare: at.fare,
            seatsCount: at.seatsCount || 4,
            statusCode: at.lastStatus === 'CURR_AVBL' ? 'CURR_AVBL' : 'AVAILABLE',
            statusText: at.statusText || 'CURR_AVBL',
            bookingUrl: 'https://www.irctc.co.in/nget/train-search'
          }))
        };

        const fingerprint = `${radar.id}_${primary.trainNumber}_${primary.availableBerths}_${primary.availabilityCode}_${(primary.allAvailableTrains || []).length}`;

        const lastFingerprint = notifiedRadarFingerprintsRef.current.get(radar.id);

        if (lastFingerprint !== fingerprint) {
          notifiedRadarFingerprintsRef.current.set(radar.id, fingerprint);

          // 1. Play the audio chime alert immediately
          if (settings.soundEnabled) {
            playSeatAlertSound('chime', settings.volume);
          }

          // 2. Format informative title & body
          const isRoute = radar.mode === 'ROUTE';
          const trains = primary.allAvailableTrains || [];

          const title = isRoute
            ? `🎉 Current Booking Seats Available on ${radar.fromCode} → ${radar.toCode}!`
            : `🎉 Confirmed Berth on ${primary.trainNumber} ${primary.trainName}!`;

          let body = '';
          if (isRoute && trains.length > 1) {
            const trainList = trains.slice(0, 3).map((t) => `${t.trainNumber} ${t.trainName} (${t.seatsCount} seats)`).join(', ');
            body = `Seats released on ${trains.length} trains: ${trainList}. Tap to view and book on IRCTC!`;
          } else {
            body = `${primary.availableBerths} berth(s) available on ${primary.trainNumber} ${primary.trainName} for ${radar.journeyDate} (${primary.travelClass || radar.travelClass}). Tap to book on IRCTC!`;
          }

          // 3. Trigger In-App Notification Toast Popup (Top-Right of screen)
          triggerInAppNotification({
            title,
            body,
            trainNumber: primary.trainNumber,
            trainName: primary.trainName,
            availableBerths: primary.availableBerths,
            fromCode: radar.fromCode,
            toCode: radar.toCode,
            journeyDate: radar.journeyDate,
            travelClass: primary.travelClass || radar.travelClass,
            quota: radar.quota,
            bookingUrl: primary.bookingUrl || 'https://www.irctc.co.in/nget/train-search',
            radarId: radar.id,
            mode: radar.mode,
            type: 'SEAT_FOUND',
            radarRef: radar
          });

          // 4. Trigger Native Desktop Push (Top-Right Pop-up on display when on other tabs/apps)
          sendDesktopNotification(title, {
            body,
            data: {
              radarId: radar.id,
              trainNumber: primary.trainNumber,
              url: typeof window !== 'undefined' ? `${window.location.origin}/?screen=monitoring&radarId=${radar.id}` : '/?screen=monitoring'
            }
          });

          // 5. Open the celebration and booking modal popup (clear any stale watch modal so Route Radar details display)
          setActiveModalWatch(null);
          setActiveModalRadar(radar);

          // 5. Record to alert history
          const newHistItem: AlertHistoryItem = {
            id: `hist-${radar.id}-${Date.now()}`,
            watchId: radar.id,
            timestamp: new Date().toISOString(),
            trainNumber: primary.trainNumber,
            trainName: primary.trainName,
            fromCode: radar.fromCode,
            toCode: radar.toCode,
            journeyDate: radar.journeyDate,
            travelClass: radar.travelClass as TrainClass,
            quota: radar.quota as QuotaType,
            availableBerths: primary.availableBerths,
            actionTaken: 'viewed'
          };
          setHistory((prev) => [newHistItem, ...prev.filter((h) => h.id !== newHistItem.id)]);
        }
      }
    });
  }, [serverRadars, settings.soundEnabled, settings.volume]);

  // Handle universal deep-links from WhatsApp shares (/r/:slug or ?screen=monitoring) or push notifications
  useEffect(() => {
    try {
      const pathMatch = window.location.pathname.match(/^\/r\/([^/]+)/i);
      const shortSlug = pathMatch ? pathMatch[1] : '';
      const decodedShort = shortSlug ? decodeShortRadarSlug(shortSlug) : null;

      const params = new URLSearchParams(window.location.search);
      const screenParam = params.get('screen');
      const radarIdParam = params.get('radarId') || (shortSlug && !decodedShort ? shortSlug : null);
      const modeParam = params.get('mode') || decodedShort?.mode || null;
      const fromParam = params.get('from') || decodedShort?.fromCode || null;
      const toParam = params.get('to') || decodedShort?.toCode || null;
      const dateParam = params.get('date') || decodedShort?.journeyDate || null;
      const classParam = params.get('class') || decodedShort?.travelClass || null;
      const quotaParam = params.get('quota') || decodedShort?.quota || null;
      const trainParam = params.get('train') || params.get('trainNumber') || decodedShort?.trainNumber || null;

      const hasRouteParams = Boolean(fromParam && toParam);
      if (shortSlug || screenParam === 'monitoring' || screenParam === 'radar' || radarIdParam) {
        setCurrentScreen('monitoring');
        if (radarIdParam) {
          setHighlightRadarId(radarIdParam);
        }

        if (radarIdParam || hasRouteParams) {
          let cancelled = false;
          setIsLoadingSharedRadar(true);
          RadarApiService.lookupSharedRadar({
            radarId: radarIdParam,
            mode: modeParam,
            from: fromParam,
            to: toParam,
            date: dateParam,
            travelClass: classParam,
            quota: quotaParam,
            train: trainParam
          })
            .then((resolved) => {
              if (!cancelled && resolved?.radar) {
                setSharedRadar(resolved.radar);
                setHighlightRadarId(resolved.radar.id);
              }
            })
            .catch((err) => {
              console.warn('[App] Universal shared radar lookup failed:', err);
            })
            .finally(() => {
              if (!cancelled) setIsLoadingSharedRadar(false);
            });

          return () => {
            cancelled = true;
          };
        }
      }
    } catch {
      // Ignore URL parsing error
    }
  }, []);

  // Theme synchronization with html element and storage
  useEffect(() => {
    saveStoredTheme(theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Sync to local storage
  useEffect(() => {
    saveWatches(watches);
  }, [watches]);

  useEffect(() => {
    saveStoredSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveAlertHistory(history);
  }, [history]);

  // Find currently active watch
  const currentActiveWatch = watches.find((w) => w.id === activeWatchId) || (watches.length > 0 ? watches[0] : null);

  // Toggle Sound globally
  const handleToggleSound = () => {
    setSettings((prev) => {
      const nextVal = !prev.soundEnabled;
      if (nextVal) {
        playSeatAlertSound('chime', prev.volume);
      }
      return { ...prev, soundEnabled: nextVal };
    });
  };

  // Start new watch from create screen
  const handleStartWatch = (newWatch: SeatScoutWatch) => {
    const adaptive = calculateAdaptivePolling(newWatch);
    const watchWithAdaptive: SeatScoutWatch = {
      ...newWatch,
      adaptivePolling: adaptive,
      nextCheckAt: new Date(Date.now() + adaptive.effectiveIntervalSeconds * 1000).toISOString()
    };
    setWatches((prev) => [watchWithAdaptive, ...prev.filter((w) => w.id !== newWatch.id)]);
    setActiveWatchId(newWatch.id);
    setCurrentScreen('monitoring');
  };

  // Trigger Seat Available Alert (The Core Magical Moment)
  const triggerSeatAvailableAlert = useCallback((
    watchId: string,
    customBerths = 4,
    detected?: {
      trainNumber?: string;
      trainName?: string;
      availabilityCode?: string;
      travelClass?: TrainClass;
      departureTime?: string;
      arrivalTime?: string;
      duration?: string;
      estimatedFare?: number;
      allAvailableTrains?: AvailableTrainAlertItem[];
    }
  ) => {
    setWatches((prevWatches) => {
      let targetFoundWatch: SeatScoutWatch | null = null;

      const updated = prevWatches.map((w) => {
        if (w.id !== watchId) return w;

        const resolvedTrainNumber = detected?.trainNumber || (w.trainNumber === 'ALL' ? '' : w.trainNumber) || '12012';
        const resolvedTrainName =
          detected?.trainName ||
          (w.trainName && !w.trainName.startsWith('All Trains on Route') ? w.trainName : '') ||
          `Train ${resolvedTrainNumber}`;
        const resolvedClass = detected?.travelClass || w.travelClass;
        const resolvedCode = detected?.availabilityCode || `CURR_AVBL ${String(customBerths).padStart(4, '0')}`;

        const foundInfo = {
          trainNumber: resolvedTrainNumber,
          trainName: resolvedTrainName,
          availableBerths: customBerths,
          availabilityCode: resolvedCode,
          detectedAt: new Date().toISOString(),
          bookingUrl: 'https://www.irctc.co.in/nget/train-search',
          travelClass: resolvedClass,
          quota: w.quota,
          estimatedFare: detected?.estimatedFare,
          departureTime: detected?.departureTime || w.departureTime,
          arrivalTime: detected?.arrivalTime,
          duration: detected?.duration,
          allAvailableTrains: detected?.allAvailableTrains
        };

        const alertLogEntry: PingLogEntry = {
          id: `alert-log-${Date.now()}`,
          timestamp: new Date().toISOString(),
          statusText: `🎉 ${resolvedCode} (${customBerths} BERTHS CONFIRMED AVAILABLE)`,
          availabilityCode: resolvedCode.includes('CURR') ? 'CURR_AVBL' : 'AVAILABLE',
          seatsAvailable: customBerths,
          trainNumber: resolvedTrainNumber,
          adaptiveIntervalSeconds: w.adaptivePolling?.effectiveIntervalSeconds || w.checkIntervalSeconds || 15,
          latencyMs: 42,
          reason: '🚨 Instant Alert: IRCTC Current Booking released'
        };

        const updatedWatch: SeatScoutWatch = {
          ...w,
          status: 'seat_found',
          foundSeatInfo: foundInfo,
          lastCheckedAt: new Date().toISOString(),
          checkCount: w.checkCount + 1,
          pingLogs: [alertLogEntry, ...(w.pingLogs || []).slice(0, 29)]
        };

        targetFoundWatch = updatedWatch;
        return updatedWatch;
      });

      if (targetFoundWatch && targetFoundWatch.foundSeatInfo) {
        const info = targetFoundWatch.foundSeatInfo;
        // Trigger Audio Chime
        if (settings.soundEnabled) {
          playSeatAlertSound('chime', settings.volume);
        }

        // Trigger In-App Notification Toast Popup (Top-Right)
        triggerInAppNotification({
          title: `🎉 Seat Available: ${info.trainNumber} ${info.trainName}`,
          body: `${targetFoundWatch.fromStation.city} → ${targetFoundWatch.toStation.city} | ${targetFoundWatch.journeyDate} | ${info.travelClass} (${targetFoundWatch.quota}) | ${info.availabilityCode}`,
          trainNumber: info.trainNumber,
          trainName: info.trainName,
          availableBerths: customBerths,
          fromCode: targetFoundWatch.fromStation.code,
          toCode: targetFoundWatch.toStation.code,
          journeyDate: targetFoundWatch.journeyDate,
          travelClass: info.travelClass,
          quota: targetFoundWatch.quota,
          type: 'SEAT_FOUND'
        });

        // Trigger Desktop Push Notification
        sendDesktopNotification(`🎉 Seat Available: ${info.trainNumber} ${info.trainName}`, {
          body: `${targetFoundWatch.fromStation.city} → ${targetFoundWatch.toStation.city} | ${targetFoundWatch.journeyDate} | ${info.travelClass} (${targetFoundWatch.quota}) | ${info.availabilityCode}`
        });

        // Trigger SMS Notification if user verified phone number
        if (verifiedPhone) {
          PhoneNotificationClient.sendAlert({
            phone: verifiedPhone,
            trainNumber: info.trainNumber,
            trainName: info.trainName,
            fromStation: targetFoundWatch.fromStation.code,
            toStation: targetFoundWatch.toStation.code,
            journeyDate: targetFoundWatch.journeyDate,
            travelClass: info.travelClass,
            quota: targetFoundWatch.quota,
            availableBerths: customBerths,
            channel: 'BOTH'
          }).catch((err) => console.warn('Automatic SMS alert error:', err));
        }

        // Set active watch and open celebratory modal (preferring server radar if one already matches)
        setActiveWatchId(targetFoundWatch.id);
        setActiveModalWatch(targetFoundWatch);
        setCurrentScreen('monitoring');

        // Record in History
        const newHistItem: AlertHistoryItem = {
          id: `hist-${Date.now()}`,
          watchId: targetFoundWatch.id,
          timestamp: new Date().toISOString(),
          trainNumber: targetFoundWatch.trainNumber,
          trainName: targetFoundWatch.trainName,
          fromCode: targetFoundWatch.fromStation.code,
          toCode: targetFoundWatch.toStation.code,
          journeyDate: targetFoundWatch.journeyDate,
          travelClass: targetFoundWatch.travelClass,
          quota: targetFoundWatch.quota,
          availableBerths: customBerths,
          actionTaken: 'viewed'
        };
        setHistory((prev) => [newHistItem, ...prev]);
      }

      return updated;
    });
  }, [settings]);

  // Adaptive Polling Monitoring Engine:
  // Dynamically scales frequency according to network health/load and journey date proximity
  useEffect(() => {
    // Check baseline gateway latency on mount
    fetchNetworkHealth().then((health) => updateGatewayHealth(health)).catch(() => {});

    const interval = setInterval(() => {
      const now = Date.now();

      setWatches((prevWatches) => {
        let hasStateUpdates = false;

        const updatedList = prevWatches.map((watch) => {
          if (watch.status !== 'monitoring') return watch;

          // Compute latest adaptive polling metrics
          const adaptive = calculateAdaptivePolling(watch);
          const effectiveIntervalMs = adaptive.effectiveIntervalSeconds * 1000;
          const lastCheck = watch.lastCheckedAt ? new Date(watch.lastCheckedAt).getTime() : 0;

          // If dynamic interval elapsed and no request is currently in-flight for this watch
          if (now - lastCheck >= effectiveIntervalMs && !inFlightScansRef.current.has(watch.id)) {
            hasStateUpdates = true;
            inFlightScansRef.current.add(watch.id);

            // Execute live API query
            (async () => {
              const startT = performance.now();
              let durationMs = 0;
              try {
                if (watch.trainNumber === 'ALL') {
                  const searchRes = await fetchLiveTrains(
                    watch.fromStation.code,
                    watch.toStation.code,
                    watch.journeyDate,
                    watch.quota,
                    '',
                    true
                  );
                  durationMs = Math.round(performance.now() - startT);
                  recordNetworkObservation(durationMs, true);

                  const trains = searchRes?.trains || [];
                  const availableTrainsList: AvailableTrainAlertItem[] = [];
                  let availableTrainFound: any = null;
                  let foundSeatsCount = 0;
                  let statusText = `Monitoring all ${trains.length || 'corridor'} trains · Waiting for current booking`;
                  let avlCode = 'MONITORING';

                  for (const t of trains) {
                    const cache = (t as any).liveAvailability || (t as any).avaiblitycache;
                    if (cache && typeof cache === 'object') {
                      let bestForTrain: AvailableTrainAlertItem | null = null;
                      for (const [cls, item] of Object.entries(cache)) {
                        if (watch.travelClass !== 'ANY' && watch.travelClass !== 'ALL' && cls !== watch.travelClass) continue;
                        const displayRaw = String((item as any)?.availabilityDisplayName || (item as any)?.AvailabilityDisplayName || (item as any)?.availability || (item as any)?.Availability || '').trim();
                        const raw = displayRaw.toUpperCase();
                        if (raw.includes('CURR') || raw.includes('CURRENT') || raw.includes('AVAILABLE') || raw.includes('AVL')) {
                          const m = raw.match(/\d+/g);
                          const count = m ? parseInt(m[m.length - 1], 10) : (raw.includes('CURR') ? 4 : 1);
                          if (count > 0) {
                            const rawFare = Number((item as any)?.fare || (item as any)?.Fare);
                            const candidate: AvailableTrainAlertItem = {
                              trainNumber: String(t.number || (t as any).trainNumber || ''),
                              trainName: String(t.name || (t as any).trainName || ''),
                              departureTime: t.departureTime,
                              arrivalTime: t.arrivalTime,
                              duration: t.duration,
                              travelClass: cls,
                              fare: !isNaN(rawFare) && rawFare > 0 ? Math.round(rawFare) : undefined,
                              seatsCount: count,
                              statusCode: raw.includes('CURR') ? 'CURR_AVBL' : 'AVAILABLE',
                              statusText: displayRaw || (raw.includes('CURR') ? `CURR_AVBL ${count}` : `AVL ${count}`),
                              bookingUrl: 'https://www.irctc.co.in/nget/train-search'
                            };
                            if (!bestForTrain || (candidate.statusCode === 'CURR_AVBL' && bestForTrain.statusCode !== 'CURR_AVBL') || candidate.seatsCount > bestForTrain.seatsCount) {
                              bestForTrain = candidate;
                            }
                          }
                        }
                      }
                      if (bestForTrain) {
                        availableTrainsList.push(bestForTrain);
                        if (!availableTrainFound) {
                          availableTrainFound = bestForTrain;
                          foundSeatsCount = bestForTrain.seatsCount;
                          statusText = `🎉 ${bestForTrain.trainNumber} ${bestForTrain.trainName}: ${bestForTrain.statusText}`;
                          avlCode = bestForTrain.statusCode;
                        }
                      }
                    }
                  }

                  if (availableTrainFound) {
                    triggerSeatAvailableAlert(watch.id, foundSeatsCount || 4, {
                      trainNumber: availableTrainFound.trainNumber,
                      trainName: availableTrainFound.trainName,
                      availabilityCode: availableTrainFound.statusText,
                      travelClass: (availableTrainFound.travelClass || watch.travelClass) as TrainClass,
                      departureTime: availableTrainFound.departureTime,
                      arrivalTime: availableTrainFound.arrivalTime,
                      duration: availableTrainFound.duration,
                      estimatedFare: availableTrainFound.fare,
                      allAvailableTrains: availableTrainsList
                    });
                  }

                  const newPing: PingLogEntry = {
                    id: `ping-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    statusText,
                    availabilityCode: avlCode,
                    seatsAvailable: foundSeatsCount > 0 ? foundSeatsCount : undefined,
                    trainNumber: availableTrainFound ? (availableTrainFound.number || (availableTrainFound as any).trainNumber) : 'ALL',
                    adaptiveIntervalSeconds: adaptive.effectiveIntervalSeconds,
                    latencyMs: durationMs,
                    reason: adaptive.statusReason
                  };

                  setWatches((curr) =>
                    curr.map((w) => {
                      if (w.id !== watch.id) return w;
                      const nextAdaptive = calculateAdaptivePolling(w);
                      return {
                        ...w,
                        lastCheckedAt: new Date().toISOString(),
                        nextCheckAt: new Date(Date.now() + nextAdaptive.effectiveIntervalSeconds * 1000).toISOString(),
                        checkCount: w.checkCount + 1,
                        adaptivePolling: nextAdaptive,
                        pingLogs: [newPing, ...(w.pingLogs || []).slice(0, 19)]
                      };
                    })
                  );
                } else {
                  const liveDetailed = await fetchLiveAvailabilityDetailed(
                    watch.trainNumber || '12012',
                    watch.travelClass,
                    watch.quota,
                    watch.journeyDate,
                    watch.fromStation.code,
                    watch.toStation.code,
                    false
                  );
                  durationMs = Math.round(performance.now() - startT);

                  if (liveDetailed.success && liveDetailed.availability && liveDetailed.availability.length > 0) {
                    // Report success & latency to adapt frequency dynamically
                    recordNetworkObservation(durationMs, true);
                    const match = liveDetailed.availability.find((d) => d.dateStr === watch.journeyDate) || liveDetailed.availability[0];

                    const isSeatAvailable = match && (
                      match.statusCode === 'CURR_AVBL' || 
                      (match.statusCode === 'AVAILABLE' && (match.seatsCount || 0) > 0)
                    );

                    if (isSeatAvailable) {
                      triggerSeatAvailableAlert(watch.id, match.seatsCount || 4, {
                        trainNumber: watch.trainNumber,
                        trainName: watch.trainName,
                        availabilityCode: match.statusText,
                        travelClass: (liveDetailed.effectiveClass || watch.travelClass) as TrainClass,
                        departureTime: watch.departureTime,
                        estimatedFare: match.fare
                      });
                    }

                    const newPing: PingLogEntry = {
                      id: `ping-${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      statusText: match ? match.statusText : 'Adaptive scan OK',
                      availabilityCode: match ? match.statusCode : 'AVL',
                      seatsAvailable: match ? match.seatsCount : undefined,
                      trainNumber: watch.trainNumber,
                      adaptiveIntervalSeconds: adaptive.effectiveIntervalSeconds,
                      latencyMs: durationMs,
                      reason: adaptive.statusReason
                    };

                    setWatches((curr) =>
                      curr.map((w) => {
                        if (w.id !== watch.id) return w;
                        const nextAdaptive = calculateAdaptivePolling(w);
                        return {
                          ...w,
                          lastCheckedAt: new Date().toISOString(),
                          nextCheckAt: new Date(Date.now() + nextAdaptive.effectiveIntervalSeconds * 1000).toISOString(),
                          checkCount: w.checkCount + 1,
                          adaptivePolling: nextAdaptive,
                          pingLogs: [newPing, ...(w.pingLogs || []).slice(0, 19)]
                        };
                      })
                    );
                  } else {
                    // Service busy / returned error -> trigger backoff
                    recordNetworkObservation(durationMs, false, 503);
                    setWatches((curr) =>
                      curr.map((w) => {
                        if (w.id !== watch.id) return w;
                        const nextAdaptive = calculateAdaptivePolling(w);
                        return {
                          ...w,
                          lastCheckedAt: new Date().toISOString(),
                          nextCheckAt: new Date(Date.now() + nextAdaptive.effectiveIntervalSeconds * 1000).toISOString(),
                          checkCount: w.checkCount + 1,
                          adaptivePolling: nextAdaptive
                        };
                      })
                    );
                  }
                }
              } catch (err) {
                durationMs = Math.round(performance.now() - startT);
                recordNetworkObservation(durationMs, false, 500);
                setWatches((curr) =>
                  curr.map((w) => {
                    if (w.id !== watch.id) return w;
                    const nextAdaptive = calculateAdaptivePolling(w);
                    return {
                      ...w,
                      lastCheckedAt: new Date().toISOString(),
                      nextCheckAt: new Date(Date.now() + nextAdaptive.effectiveIntervalSeconds * 1000).toISOString(),
                      checkCount: w.checkCount + 1,
                      adaptivePolling: nextAdaptive
                    };
                  })
                );
              } finally {
                inFlightScansRef.current.delete(watch.id);
              }
            })();
          }

          // Keep adaptivePolling metadata continuously up to date in UI
          if (!watch.adaptivePolling || watch.adaptivePolling.effectiveIntervalSeconds !== adaptive.effectiveIntervalSeconds) {
            hasStateUpdates = true;
            return {
              ...watch,
              adaptivePolling: adaptive
            };
          }

          return watch;
        });

        return hasStateUpdates ? updatedList : prevWatches;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [triggerSeatAvailableAlert]);

  // Pause / Resume watch
  const handlePauseToggle = (watchId: string) => {
    setWatches((prev) =>
      prev.map((w) => {
        if (w.id !== watchId) return w;
        return { ...w, status: w.status === 'paused' ? 'monitoring' : 'paused' };
      })
    );
  };

  // Reset watch back to monitoring
  const handleResetWatch = (watchId: string) => {
    setWatches((prev) =>
      prev.map((w) => {
        if (w.id !== watchId) return w;
        return {
          ...w,
          status: 'monitoring',
          foundSeatInfo: undefined
        };
      })
    );
  };

  // Delete watch and delete any matching backend radar
  const handleDeleteWatch = (watchId: string) => {
    const targetWatch = watches.find((w) => w.id === watchId);
    setWatches((prev) => {
      const remaining = prev.filter((w) => w.id !== watchId);
      if (activeWatchId === watchId) {
        setActiveWatchId(remaining.length > 0 ? remaining[0].id : null);
      }
      if (remaining.length === 0) {
        setCurrentScreen('create');
      }
      return remaining;
    });

    const matchingServerRadar = serverRadars.find(
      (r) =>
        r.id === watchId ||
        (targetWatch && targetWatch.trainNumber && r.trainNumber === targetWatch.trainNumber) ||
        (targetWatch && r.fromCode === targetWatch.fromStation.code && r.toCode === targetWatch.toStation.code && r.journeyDate === targetWatch.journeyDate)
    );
    if (matchingServerRadar) {
      handleDeleteServerRadar(matchingServerRadar.id);
    }
  };

  // Force manual scan using real IRCTC live availability with adaptive feedback
  const handleForceScan = async (watchId: string) => {
    const targetWatch = watches.find((w) => w.id === watchId);
    if (!targetWatch) return;

    const startT = performance.now();
    try {
      const liveDetailed = await fetchLiveAvailabilityDetailed(
        targetWatch.trainNumber || '12012',
        targetWatch.travelClass,
        targetWatch.quota,
        targetWatch.journeyDate,
        targetWatch.fromStation.code,
        targetWatch.toStation.code,
        true
      );
      const durationMs = Math.round(performance.now() - startT);

      if (liveDetailed.success && liveDetailed.availability && liveDetailed.availability.length > 0) {
        recordNetworkObservation(durationMs, true);
        const match = liveDetailed.availability.find((d) => d.dateStr === targetWatch.journeyDate) || liveDetailed.availability[0];

        const isSeatAvailable = match && (
          match.statusCode === 'CURR_AVBL' || 
          (match.statusCode === 'AVAILABLE' && (match.seatsCount || 0) > 0)
        );

        if (isSeatAvailable) {
          triggerSeatAvailableAlert(targetWatch.id, match.seatsCount || 4, {
            trainNumber: targetWatch.trainNumber,
            trainName: targetWatch.trainName,
            availabilityCode: match.statusText,
            travelClass: (liveDetailed.effectiveClass || targetWatch.travelClass) as TrainClass,
            departureTime: targetWatch.departureTime,
            estimatedFare: match.fare
          });
        }

        const adaptive = calculateAdaptivePolling(targetWatch);
        const newPing: PingLogEntry = {
          id: `ping-${Date.now()}`,
          timestamp: new Date().toISOString(),
          statusText: match ? match.statusText : 'Manual refresh completed',
          availabilityCode: match ? match.statusCode : 'AVL',
          seatsAvailable: match ? match.seatsCount : undefined,
          trainNumber: targetWatch.trainNumber,
          adaptiveIntervalSeconds: adaptive.effectiveIntervalSeconds,
          latencyMs: durationMs,
          reason: 'Manual scan triggered by user'
        };

        setWatches((prev) =>
          prev.map((w) => {
            if (w.id !== watchId) return w;
            return {
              ...w,
              lastCheckedAt: new Date().toISOString(),
              nextCheckAt: new Date(Date.now() + adaptive.effectiveIntervalSeconds * 1000).toISOString(),
              checkCount: w.checkCount + 1,
              adaptivePolling: adaptive,
              pingLogs: [newPing, ...(w.pingLogs || []).slice(0, 19)]
            };
          })
        );
      } else {
        recordNetworkObservation(durationMs, false, 503);
      }
    } catch (err) {
      console.warn('Manual scan query failed', err);
      recordNetworkObservation(Math.round(performance.now() - startT), false, 500);
    }
  };

  // Update existing watch parameters
  const handleUpdateWatch = (updatedWatch: SeatScoutWatch) => {
    setWatches((prev) =>
      prev.map((w) => (w.id === updatedWatch.id ? updatedWatch : w))
    );
  };

  // Mark watch as booked
  const handleMarkBooked = (watchId: string) => {
    setWatches((prev) =>
      prev.map((w) => (w.id === watchId ? { ...w, status: 'booked' } : w))
    );
    setHistory((prev) =>
      prev.map((item) => (item.watchId === watchId ? { ...item, actionTaken: 'booked' } : item))
    );
  };

  // Permanently delete a server radar job and update navbar count instantaneously
  const handleDeleteServerRadar = async (id: string) => {
    setServerRadars((prev) => prev.filter((r) => r.id !== id));
    setWatches((prev) => prev.filter((w) => w.id !== id && !id.includes(w.id)));
    try {
      await RadarApiService.deleteRadar(id);
    } catch (err) {
      console.warn('Failed to delete radar from server:', err);
    }
    setTimeout(() => {
      refreshServerRadars();
    }, 300);
  };

  // Permanently delete multiple server radars at once
  const handleDeleteServerRadarsBatch = async (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    setServerRadars((prev) => prev.filter((r) => !idSet.has(r.id)));
    setWatches((prev) => prev.filter((w) => !idSet.has(w.id)));
    try {
      await RadarApiService.deleteRadarsBatch(ids);
    } catch (err) {
      console.warn('Failed to delete batch radars:', err);
    }
    setTimeout(() => {
      refreshServerRadars();
    }, 300);
  };

  // Permanently delete all radars (active, history, or all)
  const handleDeleteAllServerRadars = async (type: 'ACTIVE' | 'HISTORY' | 'ALL') => {
    if (type === 'ACTIVE') {
      setServerRadars((prev) => prev.filter((r) => r.status === 'STOPPED' || r.status === 'EXPIRED'));
      setWatches((prev) => prev.filter((w) => w.status !== 'monitoring' && w.status !== 'seat_found'));
    } else if (type === 'HISTORY') {
      setServerRadars((prev) => prev.filter((r) => r.status === 'ACTIVE' || r.status === 'PAUSED' || r.status === 'SEAT_FOUND'));
    } else {
      setServerRadars([]);
      setWatches([]);
    }
    try {
      await RadarApiService.deleteAllRadars(type);
    } catch (err) {
      console.warn('Failed to delete all radars:', err);
    }
    setTimeout(() => {
      refreshServerRadars();
    }, 300);
  };

  // Pause all active server radar jobs to save bandwidth without deleting the jobs
  const handlePauseAllServerRadars = async () => {
    // Optimistically update client state so UI reflects PAUSED state immediately
    setServerRadars((prev) =>
      prev.map((r) =>
        r.status === 'ACTIVE' || r.status === 'SEAT_FOUND'
          ? { ...r, status: 'PAUSED', lastStatusText: 'Paused by user (Bandwidth saver)' }
          : r
      )
    );
    try {
      await RadarApiService.pauseAllRadars();
    } catch (err) {
      console.warn('Failed to pause all radars on server:', err);
    }
    setTimeout(() => {
      refreshServerRadars();
    }, 300);
  };

  // Refresh a cross-device shared radar via universal public-lookup
  const handleRefreshSharedRadar = async (target: ServerRadarJob) => {
    setIsLoadingSharedRadar(true);
    try {
      const resolved = await RadarApiService.lookupSharedRadar({
        radarId: target.id,
        mode: target.mode,
        from: target.fromCode,
        to: target.toCode,
        date: target.journeyDate,
        travelClass: target.travelClass,
        quota: target.quota,
        train: target.trainNumber
      });
      if (resolved?.radar) {
        setSharedRadar(resolved.radar);
      }
    } catch (err) {
      console.warn('Failed to refresh shared radar:', err);
    } finally {
      setIsLoadingSharedRadar(false);
    }
  };

  // Save a shared radar onto the current device for 24/7 monitoring & alerts
  const handleTrackSharedRadar = async (target: ServerRadarJob) => {
    setIsTrackingSharedRadar(true);
    try {
      const res = await RadarApiService.createRadar({
        mode: target.mode,
        trainNumber: target.trainNumber,
        trainName: target.trainName,
        fromCode: target.fromCode,
        fromName: target.fromName,
        toCode: target.toCode,
        toName: target.toName,
        journeyDate: target.journeyDate,
        travelClass: target.travelClass,
        quota: target.quota,
        departureTime: target.departureTime,
        trains: target.monitoredTrains?.map((t) => ({
          trainNumber: t.trainNumber,
          trainName: t.trainName,
          departureTime: t.departureTime,
          arrivalTime: t.arrivalTime,
          duration: t.duration,
          classes: t.classes
        }))
      });
      if (res?.radar) {
        setHighlightRadarId(res.radar.id);
        setSharedRadar(null);
        await refreshServerRadars(true);
      }
    } catch (err) {
      console.warn('Failed to track shared radar on this device:', err);
    } finally {
      setIsTrackingSharedRadar(false);
    }
  };

  const handleDismissSharedRadar = () => {
    setSharedRadar(null);
    try {
      if (typeof window !== 'undefined' && window.location.search) {
        const cleanUrl = `${window.location.pathname}`;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {
      // Ignore history errors
    }
  };

  const activeWatchesCount = watches.filter((w) => w.status === 'monitoring' || w.status === 'seat_found').length;
  const activeServerRadarsCount = serverRadars.filter((r) => r.status === 'ACTIVE' || r.status === 'SEAT_FOUND').length;
  // Radar nav count strictly reflects active 24/7 backend radars
  const totalActiveRadarCount = activeServerRadarsCount;

  return (
    <div className={`relative min-h-screen flex flex-col font-sans transition-colors duration-200 ${
      theme === 'dark' 
        ? 'dark bg-[#090b10] text-slate-100 selection:bg-sky-500 selection:text-white' 
        : 'bg-[#f8faff] text-slate-900 selection:bg-blue-600 selection:text-white'
    }`}>
      
      {/* Subtle Ambient Train Animation Layer */}
      <AmbientRailwayBackground />

      {/* Top Header */}
      <SimpleHeader
        currentScreen={currentScreen}
        onNavigate={(screen) => setCurrentScreen(screen)}
        activeWatchCount={totalActiveRadarCount}
        settings={settings}
        onToggleSound={handleToggleSound}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenPhoneModal={() => setIsPhoneModalOpen(true)}
        isPhoneVerified={hasSavedAlertDetails || !!verifiedPhone}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        notificationPermission={notificationPermission}
      />

      {/* In-App Live Notification Toast Broadcast (Top Right Corner) */}
      <InAppNotificationToast
        onNavigateToRadar={(radarId) => {
          setCurrentScreen('monitoring');
          if (radarId) {
            setHighlightRadarId(radarId);
          }
        }}
        onOpenAlertModal={(radar) => {
          if (radar) setActiveModalRadar(radar);
        }}
      />

      {/* Seat Available Alert Celebration & Direct Booking Modal */}
      <SeatAvailableModal
        isOpen={Boolean(activeModalRadar || activeModalWatch)}
        radar={activeModalRadar}
        watch={activeModalWatch}
        onClose={() => {
          setActiveModalRadar(null);
          setActiveModalWatch(null);
        }}
        onMarkAsBooked={(id) => {
          if (id && activeModalWatch) {
            handleMarkBooked(id);
          }
          setActiveModalRadar(null);
          setActiveModalWatch(null);
        }}
      />

      {/* Phone & Alert Modal */}
      <PhoneNotificationModal
        isOpen={isPhoneModalOpen}
        onClose={() => setIsPhoneModalOpen(false)}
        onPhoneVerified={(p) => {
          setVerifiedPhone(p || null);
          setHasSavedAlertDetails(true);
        }}
        onAlertPreferencesChanged={(hasSaved, phone) => {
          setHasSavedAlertDetails(hasSaved);
          setVerifiedPhone(phone);
        }}
      />

      {/* Manual Browser Settings Guidance Modal when permission is 'denied' */}
      <BrowserSettingsGuidanceModal
        isOpen={showDeniedGuidance}
        onClose={() => setShowDeniedGuidance(false)}
        onRecheckPermission={handleRecheckNotificationPermission}
        onOpenPhoneModal={() => setIsPhoneModalOpen(true)}
      />

      {/* Main Screen Content (Screen-Wise) */}
      <main className="relative z-10 flex-1">
        
        {/* Screen 1: Create a Seat Alert */}
        {currentScreen === 'create' && (
          <CreateWatchScreen
            onStartWatch={handleStartWatch}
            onViewActiveWatch={() => setCurrentScreen('monitoring')}
            hasActiveWatches={totalActiveRadarCount > 0}
            activeRadars={serverRadars}
            onRefreshRadars={refreshServerRadars}
          />
        )}

        {/* Screen 2: Monitoring Radar Screen (24/7 Radar Dashboard) */}
        {currentScreen === 'monitoring' && (
          <RadarDashboard
            radars={serverRadars}
            sharedRadar={sharedRadar}
            isLoadingSharedRadar={isLoadingSharedRadar}
            isTrackingSharedRadar={isTrackingSharedRadar}
            onRefreshSharedRadar={handleRefreshSharedRadar}
            onTrackSharedRadar={handleTrackSharedRadar}
            onDismissSharedRadar={handleDismissSharedRadar}
            onRefreshRadars={refreshServerRadars}
            onNavigateToSearch={() => setCurrentScreen('create')}
            soundEnabled={settings.soundEnabled}
            highlightRadarId={highlightRadarId}
            hasAlertDetailsSaved={hasSavedAlertDetails}
            onOpenPhoneModal={() => setIsPhoneModalOpen(true)}
            onDeleteRadar={handleDeleteServerRadar}
            onDeleteBatch={handleDeleteServerRadarsBatch}
            onDeleteAll={handleDeleteAllServerRadars}
            onPauseAll={handlePauseAllServerRadars}
            onOpenAlertModal={(r) => {
              setActiveModalWatch(null);
              setActiveModalRadar(r);
            }}
          />
        )}

        {/* Screen 3: History */}
        {currentScreen === 'history' && (
          <HistoryScreen
            history={history}
            onClearHistory={() => setHistory([])}
            onCreateWatch={() => setCurrentScreen('create')}
          />
        )}

        {/* Screen 4: How It Works Guide */}
        {currentScreen === 'how_it_works' && (
          <HowItWorksScreen
            onStartWatch={() => setCurrentScreen('create')}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-blue-100 dark:border-white/[0.08] bg-white/95 dark:bg-[#090b10]/90 backdrop-blur-md py-6 text-center text-xs text-slate-500 dark:text-slate-400 transition-colors duration-200">
        <div className="max-w-4xl mx-auto px-4 space-y-1">
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            SeatScout · Current Booking (<span className="text-blue-600 dark:text-sky-400 font-mono font-bold">CURR_AVBL</span>) Radar for Indian Railways
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-500">
            SeatScout monitors vacant berths released at charting. All bookings are processed through the official IRCTC portal.
          </p>
        </div>
      </footer>

    </div>
  );
}
