import React, { useState, useEffect, useMemo } from 'react';
import { 
  ArrowRight, 
  ArrowLeftRight,
  Clock, 
  Users,
  Search,
  RefreshCw,
  ChevronDown,
  Radio,
  Train,
  AlertCircle
} from 'lucide-react';
import { 
  Station, 
  TrainClass, 
  QuotaType, 
  SeatScoutWatch, 
  TrainSchedule,
  ServerRadarJob
} from '../types';
import { POPULAR_STATIONS, POPULAR_ROUTES, CLASS_LABELS } from '../data/trainData';
import { DatePickerCalendar, formatDateISO } from './DatePickerCalendar';
import { TrainAvailabilityStrip } from './TrainAvailabilityStrip';
import { ChartingCountdownWidget } from './ChartingCountdownWidget';
import { calculateEstimatedChartingTime } from '../utils/chartingTime';
import { fetchLiveTrains } from '../services/railwayApi';
import { TrainSortAndFilterBar } from './TrainSortAndFilterBar';
import { StationAutocomplete } from './StationAutocomplete';
import { getCachedStation } from '../services/stationService';
import { RadarApiService } from '../services/radarApiService';
import { PushNotificationService } from '../services/pushNotification';
import { triggerInAppNotification } from '../utils/audioAlert';
import { HeroTrainCrossing } from './HeroTrainCrossing';
import {
  TimeSlotId,
  TimeSlotTarget,
  SortOptionId,
  filterAndSortTrains
} from '../utils/trainFilterUtils';

interface CreateWatchScreenProps {
  onStartWatch: (watch: SeatScoutWatch) => void;
  onViewActiveWatch?: () => void;
  hasActiveWatches?: boolean;
  activeRadars?: ServerRadarJob[];
  onRefreshRadars?: () => void;
}

export const CreateWatchScreen: React.FC<CreateWatchScreenProps> = ({
  onStartWatch,
  onViewActiveWatch,
  hasActiveWatches,
  activeRadars = [],
  onRefreshRadars
}) => {
  // Optional deep-link query params from shared links (/?from=CDG&to=NDLS&date=...&class=...&quota=...)
  const initialQueryParams = useMemo(() => {
    try {
      if (typeof window === 'undefined') return null;
      return new URLSearchParams(window.location.search);
    } catch {
      return null;
    }
  }, []);

  // Dynamic initial date: Tomorrow (or shared URL date)
  const defaultJourneyDate = useMemo(() => {
    const qDate = initialQueryParams?.get('date');
    if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
      return qDate;
    }
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return formatDateISO(d);
  }, [initialQueryParams]);

  // Form State
  const [fromStation, setFromStation] = useState<Station>(() => {
    const code = (initialQueryParams?.get('from') || 'CDG').trim().toUpperCase();
    return (
      getCachedStation(code) ||
      POPULAR_STATIONS.find((s) => s.code === code) ||
      (code === 'CDG'
        ? { code: 'CDG', name: 'Chandigarh Junction', city: 'Chandigarh', state: 'Punjab' }
        : { code, name: code, city: code, state: '' })
    );
  });
  const [toStation, setToStation] = useState<Station>(() => {
    const code = (initialQueryParams?.get('to') || 'NDLS').trim().toUpperCase();
    return (
      getCachedStation(code) ||
      POPULAR_STATIONS.find((s) => s.code === code) ||
      (code === 'NDLS'
        ? { code: 'NDLS', name: 'New Delhi Railway Station', city: 'New Delhi', state: 'Delhi' }
        : { code, name: code, city: code, state: '' })
    );
  });
  const fromStationCode = fromStation.code;
  const toStationCode = toStation.code;
  const [journeyDate, setJourneyDate] = useState<string>(defaultJourneyDate);
  const [quota, setQuota] = useState<QuotaType>(() => {
    const qQuota = (initialQueryParams?.get('quota') || '').trim().toUpperCase();
    return (['GN', 'TQ', 'PT', 'LD', 'SS'].includes(qQuota) ? qQuota : 'GN') as QuotaType;
  });
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>(() => {
    const qClass = (initialQueryParams?.get('class') || '').trim().toUpperCase();
    if (!qClass || qClass === 'ANY' || qClass === 'ALL') return 'ALL';
    return qClass;
  });
  const [trainQuery, setTrainQuery] = useState<string>('');
  const [isLoadingTrains, setIsLoadingTrains] = useState<boolean>(true);
  const [trainsList, setTrainsList] = useState<TrainSchedule[]>([]);
  const [trainSelectedClasses, setTrainSelectedClasses] = useState<Record<string, TrainClass>>({});

  // Sort & Time Category Filter States
  const [selectedSlots, setSelectedSlots] = useState<TimeSlotId[]>([]);
  const [slotTarget, setSlotTarget] = useState<TimeSlotTarget>('departure');
  const [sortBy, setSortBy] = useState<SortOptionId>('departure_asc');

  const handleToggleSlot = (slot: TimeSlotId) => {
    setSelectedSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  };

  const handleSelectAllSlots = () => {
    setSelectedSlots([]);
  };

  // Filtered and Sorted Trains
  const filteredTrains = useMemo(() => {
    let list = trainsList;
    if (selectedClassFilter !== 'ALL') {
      list = list.filter((t) => t.classes && t.classes.includes(selectedClassFilter as TrainClass));
    }
    return filterAndSortTrains(list, {
      selectedSlots,
      slotTarget,
      sortBy,
      searchQuery: trainQuery
    });
  }, [trainsList, selectedSlots, slotTarget, sortBy, trainQuery, selectedClassFilter]);

  const handleManualSearch = async () => {
    setIsLoadingTrains(true);
    try {
      const res = await fetchLiveTrains(fromStationCode, toStationCode, journeyDate, quota, trainQuery, true);
      if (res && Array.isArray(res.trains)) {
        setTrainsList(res.trains);
      } else {
        setTrainsList([]);
      }
    } catch {
      setTrainsList([]);
    } finally {
      setIsLoadingTrains(false);
    }
  };

  // Fetch live trains whenever from/to/date/quota changes
  useEffect(() => {
    let isCancelled = false;
    setIsLoadingTrains(true);

    const load = async () => {
      try {
        const res = await fetchLiveTrains(fromStationCode, toStationCode, journeyDate, quota, trainQuery);
        if (!isCancelled) {
          if (res && Array.isArray(res.trains)) {
            setTrainsList(res.trains);
          } else {
            setTrainsList([]);
          }
        }
      } catch {
        if (!isCancelled) {
          setTrainsList([]);
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingTrains(false);
        }
      }
    };

    load();

    return () => {
      isCancelled = true;
    };
  }, [fromStationCode, toStationCode, journeyDate, quota, trainQuery]);

  const [isStartingRouteRadar, setIsStartingRouteRadar] = useState<boolean>(false);

  // Active route radar for current corridor & date
  const activeRouteRadar = activeRadars.find(
    (r) =>
      r.mode === 'ROUTE' &&
      r.fromCode === fromStationCode &&
      r.toCode === toStationCode &&
      r.journeyDate === journeyDate &&
      (r.status === 'ACTIVE' || r.status === 'SEAT_FOUND')
  );

  const handleStartRouteRadar = async () => {
    if (activeRouteRadar) {
      onViewActiveWatch?.();
      return;
    }
    setIsStartingRouteRadar(true);
    try {
      await PushNotificationService.enablePushNotifications();
      const chosenClass = selectedClassFilter === 'ALL' ? 'ANY' : selectedClassFilter;
      await RadarApiService.createRadar({
        mode: 'ROUTE',
        fromCode: fromStation.code,
        fromName: fromStation.name,
        toCode: toStation.code,
        toName: toStation.name,
        journeyDate: journeyDate,
        travelClass: chosenClass,
        quota: quota,
        trains: trainsList.map((t) => ({
          trainNumber: (t as any).trainNumber || t.number,
          trainName: (t as any).trainName || t.name,
          departureTime: t.departureTime,
          arrivalTime: t.arrivalTime,
          duration: t.duration,
          classes: t.classes
        }))
      });

      // Register client-side watch for reactive in-app Monitoring screen
      const newRouteWatch: SeatScoutWatch = {
        id: `watch-route-${Date.now()}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        fromStation,
        toStation,
        journeyDate,
        trainNumber: 'ALL',
        trainName: `All Trains on Route (${trainsList.length || 'corridor'} trains)`,
        departureTime: trainsList[0]?.departureTime || '06:00',
        estimatedChartingTime: new Date().toISOString(),
        travelClass: (selectedClassFilter === 'ALL' ? 'ANY' : selectedClassFilter) as any,
        quota,
        status: 'monitoring',
        lastCheckedAt: new Date().toISOString(),
        checkIntervalSeconds: 15,
        checkCount: 1,
        notifySound: true,
        notifyPush: true,
        pingLogs: [
          {
            id: `log-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            statusText: `Route Radar active for ${fromStation.code} → ${toStation.code} (${trainsList.length} trains).`,
            availabilityCode: 'RADAR_ACTIVE',
            trainNumber: 'ALL'
          }
        ]
      };
      onStartWatch?.(newRouteWatch);

      // Immediate top-right screen pop-up confirmation
      triggerInAppNotification({
        title: `📡 Route Radar Active: ${fromStation.code} → ${toStation.code}`,
        body: `Watching all ${trainsList.length || 'corridor'} trains for ${journeyDate} (${selectedClassFilter === 'ALL' ? 'All Classes' : selectedClassFilter}). Top-right display pop-ups will alert you the moment seats are found!`,
        fromCode: fromStation.code,
        toCode: toStation.code,
        journeyDate: journeyDate,
        travelClass: chosenClass,
        quota: quota,
        type: 'RADAR_ACTIVE'
      });

      onRefreshRadars?.();
      if (onViewActiveWatch) {
        onViewActiveWatch();
      }
    } catch (err) {
      console.error('Failed to create route radar', err);
    } finally {
      setIsStartingRouteRadar(false);
    }
  };

  // Quick Common Route Selection
  const handleSelectRoute = (from: string, to: string) => {
    const fStn = getCachedStation(from) || POPULAR_STATIONS.find(s => s.code === from) || { code: from, name: `${from} Station`, city: from, state: '' };
    const tStn = getCachedStation(to) || POPULAR_STATIONS.find(s => s.code === to) || { code: to, name: `${to} Station`, city: to, state: '' };
    setFromStation(fStn);
    setToStation(tStn);
  };

  // Swap Stations
  const handleSwapStations = () => {
    const temp = fromStation;
    setFromStation(toStation);
    setToStation(temp);
  };

  // Quick Watch Trigger from Live Availability Strip
  const handleStartWatchForTrain = async (
    trainNumber: string,
    trainName: string,
    travelClass: TrainClass,
    targetDate: string,
    departureTime?: string,
    trainFromCode?: string,
    trainFromName?: string,
    trainToCode?: string,
    trainToName?: string
  ) => {
    const depTime = departureTime || '18:00';
    const jDate = targetDate || journeyDate;
    const finalFromCode = (trainFromCode || fromStation.code).trim().toUpperCase();
    const finalToCode = (trainToCode || toStation.code).trim().toUpperCase();
    const finalFromName = getCachedStation(finalFromCode)?.name || trainFromName || fromStation.name;
    const finalToName = getCachedStation(finalToCode)?.name || trainToName || toStation.name;
    const { chartingDate } = calculateEstimatedChartingTime(jDate, depTime);

    // 1. Create Server-Side Radar job so it monitors 24/7 in background even when page closes
    try {
      await PushNotificationService.enablePushNotifications();
      await RadarApiService.createRadar({
        mode: 'TRAIN',
        trainNumber: trainNumber,
        trainName: trainName,
        fromCode: finalFromCode,
        fromName: finalFromName,
        toCode: finalToCode,
        toName: finalToName,
        journeyDate: jDate,
        travelClass: travelClass,
        quota: quota,
        departureTime: depTime
      });

      // Immediate top-right screen pop-up confirmation
      triggerInAppNotification({
        title: `📡 Train Radar Active: ${trainNumber} ${trainName}`,
        body: `Watching ${finalFromCode} → ${finalToCode} (${jDate}, ${travelClass}). You will receive immediate top-right display pop-ups when seats open!`,
        trainNumber,
        trainName,
        fromCode: finalFromCode,
        toCode: finalToCode,
        journeyDate: jDate,
        travelClass,
        quota,
        type: 'RADAR_ACTIVE'
      });

      onRefreshRadars?.();
    } catch (err) {
      console.warn('Server radar trigger notice:', err);
    }

    // 2. Also register client-side watch for in-app reactive UI
    const resolvedFrom: Station = getCachedStation(finalFromCode) || {
      code: finalFromCode,
      name: finalFromName,
      city: finalFromName.split(' ')[0] || finalFromCode,
      state: ''
    };
    const resolvedTo: Station = getCachedStation(finalToCode) || {
      code: finalToCode,
      name: finalToName,
      city: finalToName.split(' ')[0] || finalToCode,
      state: ''
    };

    const newWatch: SeatScoutWatch = {
      id: `watch-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      fromStation: resolvedFrom,
      toStation: resolvedTo,
      journeyDate: jDate,
      trainNumber: trainNumber,
      trainName: trainName,
      departureTime: depTime,
      estimatedChartingTime: chartingDate.toISOString(),
      travelClass: travelClass,
      quota: quota,
      status: 'monitoring',
      lastCheckedAt: new Date().toISOString(),
      checkIntervalSeconds: 15,
      checkCount: 1,
      notifySound: true,
      notifyPush: true,
      pingLogs: [
        {
          id: `ping-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          statusText: `24/7 Radar backend monitoring active for ${trainNumber} ${trainName} (${travelClass}, ${quota})`,
          availabilityCode: 'SCAN_ACTIVE',
          trainNumber
        }
      ]
    };

    onStartWatch(newWatch);
  };

  return (
    <div className="max-w-4xl mx-auto py-5 sm:py-8 px-4 space-y-6">
      
      {/* Animated Hero Stage & Concept Header */}
      <div className="text-center space-y-4">
        <HeroTrainCrossing />

        <div className="space-y-2">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 tracking-wide">
            Live IRCTC Berth Availability <span aria-hidden="true">·</span> Current Booking Radar
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight text-balance max-w-2xl mx-auto">
            Search Trains & Check Real-Time Availability
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm max-w-xl mx-auto leading-relaxed">
            Explore real-time seat availability across Indian Railways. Watch for Current Booking berths that open immediately after chart preparation.
          </p>
        </div>
      </div>

      {/* Primary Search Bar Box */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-xl shadow-slate-950/40 space-y-6">
        
        {/* Common Routes */}
        <div>
          <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
            Common Routes
          </label>
          <div className="flex flex-wrap gap-2">
            {POPULAR_ROUTES.slice(0, 6).map((r) => {
              const isSelected = fromStationCode === r.from && toStationCode === r.to;
              return (
                <button
                  key={`${r.from}-${r.to}`}
                  type="button"
                  onClick={() => handleSelectRoute(r.from, r.to)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white font-bold shadow-md shadow-blue-500/20'
                      : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Station Selectors with Autocomplete across all 9,000+ Indian Railway Stations */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          
          <div className="sm:col-span-5">
            <StationAutocomplete
              id="watch-from-station"
              label="Origin Station (From)"
              value={fromStationCode}
              disabledCode={toStationCode}
              onChange={(s) => setFromStation(s)}
              placeholder="Search station or city (e.g. NDLS, Gorakhpur)..."
            />
          </div>

          <div className="sm:col-span-2 flex justify-center pb-0.5">
            <button
              type="button"
              onClick={handleSwapStations}
              title="Swap stations"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer border border-slate-700"
            >
              <ArrowLeftRight className="w-4 h-4 rotate-90 sm:rotate-0" />
            </button>
          </div>

          <div className="sm:col-span-5">
            <StationAutocomplete
              id="watch-to-station"
              label="Destination Station (To)"
              value={toStationCode}
              disabledCode={fromStationCode}
              onChange={(s) => setToStation(s)}
              placeholder="Search destination station or city..."
            />
          </div>

        </div>

        {/* Date, Class & Quota Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          
          <div>
            <DatePickerCalendar
              value={journeyDate}
              onChange={(newDate) => setJourneyDate(newDate)}
              label="Journey Date"
            />
          </div>

          {/* Travel Class Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Travel Class
              </label>
              {selectedClassFilter === 'ALL' ? (
                <span className="text-[10px] font-semibold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 rounded-md">
                  All Classes (Default)
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md font-mono">
                  {selectedClassFilter} Selected
                </span>
              )}
            </div>
            <div className="relative">
              <select
                id="select-travel-class"
                value={selectedClassFilter}
                onChange={(e) => setSelectedClassFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-750 rounded-xl pl-3.5 pr-10 py-3 text-sm text-white font-medium focus:border-emerald-500 focus:outline-none appearance-none cursor-pointer"
              >
                <option value="ALL">All Classes (Search & Radar All)</option>
                <option value="3A">AC 3-Tier (3A)</option>
                <option value="2A">AC 2-Tier (2A)</option>
                <option value="1A">AC First Class (1A)</option>
                <option value="3E">AC 3-Tier Economy (3E)</option>
                <option value="CC">AC Chair Car (CC)</option>
                <option value="EC">Executive Chair Car (EC)</option>
                <option value="SL">Sleeper Class (SL)</option>
                <option value="2S">Second Sitting (2S)</option>
              </select>
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                <ChevronDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              {selectedClassFilter === 'ALL'
                ? 'Monitors availability across all AC, Chair Car & Sleeper coaches.'
                : (CLASS_LABELS[selectedClassFilter]?.description || 'Filtered travel class')}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Booking Quota
              </label>
              {quota === 'GN' ? (
                <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                  Default (General)
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                  Special Quota Active
                </span>
              )}
            </div>
            <div className="relative">
              <select
                value={quota}
                onChange={(e) => setQuota(e.target.value as QuotaType)}
                className="w-full bg-slate-950 border border-slate-750 rounded-xl pl-3.5 pr-10 py-3 text-sm text-white font-medium focus:border-emerald-500 focus:outline-none appearance-none cursor-pointer"
              >
                <option value="GN">General (GN) — Standard Public (Default)</option>
                <option value="TQ">Tatkal (TQ) — Emergency Short-Notice Quota</option>
                <option value="SS">Senior Citizen (SS) — Lower Berth Quota</option>
                <option value="LD">Ladies (LD) — Solo Female Quota</option>
                <option value="HP">Physically Handicapped (HP) — Divyangjan</option>
              </select>
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                <ChevronDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              {quota === 'GN' && 'Standard open booking for all passengers across all classes.'}
              {quota === 'TQ' && 'Emergency Tatkal quota (opens at 10 AM for AC, 11 AM for Non-AC).'}
              {quota === 'SS' && 'Lower berth priority for male passengers 60+ and female 45+.'}
              {quota === 'LD' && 'Reserved berths for solo female travelers and mothers with children.'}
              {quota === 'HP' && 'Reserved berths for Divyangjan concession certificate holders.'}
            </p>
          </div>
        </div>

        {/* Train Query & Explicit Search Action */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={trainQuery}
              onChange={(e) => setTrainQuery(e.target.value)}
              placeholder="Optional: Filter by train number (e.g. 12012) or name..."
              className="w-full bg-slate-950 border border-slate-750 rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            {trainQuery && (
              <button
                type="button"
                onClick={() => setTrainQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleManualSearch}
            disabled={isLoadingTrains}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center space-x-2 shadow-md shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            {isLoadingTrains ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            <span>Search for Results</span>
          </button>
        </div>

      </div>

      {/* ================= CORRIDOR TRAINS & LIVE AVAILABILITY STRIPS ================= */}
      <div className="space-y-4">
        
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center space-x-2">
              <span>Available Trains ({trainsList.length} Trains Found)</span>
              {isLoadingTrains && <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin" />}
            </h2>
            <p className="text-xs text-slate-400">
              {fromStation.name} ({fromStation.code}) → {toStation.name} ({toStation.code}) on {journeyDate} · {quota} Quota
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Watch Entire Route Action */}
            <button
              type="button"
              onClick={handleStartRouteRadar}
              disabled={isStartingRouteRadar || trainsList.length === 0}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer shadow-md ${
                activeRouteRadar
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white ring-2 ring-emerald-400/40 shadow-emerald-900/30'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/30 active:scale-95'
              }`}
            >
              {isStartingRouteRadar ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Radio className={`w-3.5 h-3.5 ${activeRouteRadar ? 'animate-pulse text-emerald-200' : 'text-blue-200'}`} />
              )}
              <span>
                {activeRouteRadar
                  ? `Route Radar Active (${activeRouteRadar.monitoredTrains?.length || trainsList.length} Trains)`
                  : `Watch Entire Route (${trainsList.length} Trains · ${selectedClassFilter === 'ALL' ? 'All Classes' : selectedClassFilter})`}
              </span>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] bg-black/30 text-white font-mono uppercase">
                24/7 Radar
              </span>
            </button>

            <div className="hidden md:flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Official Indian Railways Live Timetable</span>
            </div>
          </div>
        </div>

        {/* 4 Time Slots & Sort Controls */}
        <TrainSortAndFilterBar
          trains={trainsList}
          selectedSlots={selectedSlots}
          onToggleSlot={handleToggleSlot}
          onSelectAllSlots={handleSelectAllSlots}
          slotTarget={slotTarget}
          onChangeSlotTarget={setSlotTarget}
          sortBy={sortBy}
          onChangeSortBy={setSortBy}
          totalFilteredCount={filteredTrains.length}
        />

        {/* Empty State when no trains operate on route */}
        {trainsList.length === 0 && !isLoadingTrains && (
          <div className="text-center py-12 bg-slate-900/60 border border-slate-800 rounded-3xl p-8 space-y-4 shadow-lg">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400">
              <Train className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-base font-bold text-white">
                No Direct Trains Found on Indian Railways
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                There are no scheduled direct trains operating between <span className="font-semibold text-slate-200">{fromStation.name} ({fromStation.code})</span> and <span className="font-semibold text-slate-200">{toStation.name} ({toStation.code})</span> on {journeyDate}.
              </p>
            </div>
            <div className="text-xs text-slate-400 bg-slate-950/80 border border-slate-800/80 rounded-2xl p-4 max-w-lg mx-auto text-left space-y-1.5">
              <p className="font-semibold text-emerald-400 flex items-center space-x-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Travel Tip for Smaller Railway Stations:</span>
              </p>
              <p className="text-[11px] text-slate-400">
                Smaller stations often connect via nearby junction hubs. Try searching to or from a nearby major junction (such as <span className="text-slate-300 font-mono">NDLS</span> New Delhi, <span className="text-slate-300 font-mono">UMB</span> Ambala Cantt, or <span className="text-slate-300 font-mono">MB</span> Moradabad) to find express connecting services.
              </p>
            </div>
          </div>
        )}

        {/* Empty State when filters yield zero trains */}
        {trainsList.length > 0 && filteredTrains.length === 0 && (
          <div className="text-center py-10 bg-slate-900/60 border border-slate-800 rounded-3xl p-6 space-y-3">
            <p className="text-sm font-semibold text-slate-300">
              {selectedClassFilter !== 'ALL'
                ? `No trains found offering travel class "${selectedClassFilter}" (${CLASS_LABELS[selectedClassFilter]?.name || selectedClassFilter}) for the selected time slot.`
                : `No trains found matching the selected ${slotTarget} time category.`}
            </p>
            <p className="text-xs text-slate-500">
              There are {trainsList.length} total trains available on this route.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {selectedClassFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedClassFilter('ALL')}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer transition-all inline-flex items-center space-x-1.5"
                >
                  <span>Reset to All Classes</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSelectAllSlots}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs cursor-pointer transition-all inline-flex items-center space-x-1.5"
              >
                <span>View All {trainsList.length} Trains</span>
              </button>
            </div>
          </div>
        )}

        {filteredTrains.map((train) => {
          const isTrainWatching = activeRadars.some(
            (r) =>
              (r.status === 'ACTIVE' || r.status === 'SEAT_FOUND') &&
              r.journeyDate === journeyDate &&
              (r.mode === 'ROUTE' || r.trainNumber === train.number)
          );

          return (
            <div
              key={train.number}
              className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-lg hover:border-slate-700 transition-all"
            >
              {/* Train Header Info */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-extrabold text-white">
                      {train.number} - {train.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-emerald-400 font-mono text-[11px] font-bold">
                      {train.type}
                    </span>
                    {train.isNearby && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
                        Nearby Station Route ({train.fromCode} → {train.toCode})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center space-x-3 text-xs text-slate-400">
                    <span className="font-semibold text-slate-200">{train.departureTime} ({train.fromCode || fromStation.code})</span>
                    <span>→</span>
                    <span className="font-semibold text-slate-200">{train.arrivalTime} ({train.toCode || toStation.code})</span>
                    <span>•</span>
                    <span>{train.duration}</span>
                    <span>•</span>
                    <span>Runs: {train.runsOn?.join(', ') || 'All Days'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ChartingCountdownWidget
                    compact
                    journeyDate={journeyDate}
                    departureTime={train.departureTime}
                  />
                  {train.chartingTimeNote && (
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-3 py-1 rounded-xl flex items-center space-x-1.5 font-medium">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{train.chartingTimeNote}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Multi-Day Availability Strip Component */}
              <div>
                <TrainAvailabilityStrip
                  trainNumber={train.number}
                  trainName={train.name}
                  fromCode={train.fromCode || fromStation.code}
                  toCode={train.toCode || toStation.code}
                  availableClasses={train.classes}
                  selectedClass={
                    trainSelectedClasses[train.number] ||
                    (selectedClassFilter !== 'ALL' && train.classes.includes(selectedClassFilter as TrainClass)
                      ? (selectedClassFilter as TrainClass)
                      : train.classes[0]) ||
                    'CC'
                  }
                  onClassChange={(newCls) => {
                    setTrainSelectedClasses((prev) => ({
                      ...prev,
                      [train.number]: newCls
                    }));
                  }}
                  quota={quota}
                  startDate={journeyDate}
                  initialAvailability={train.liveAvailability}
                  isWatching={isTrainWatching}
                  onSelectDateForWatch={(dateStr, cls) => {
                    if (isTrainWatching) {
                      onViewActiveWatch?.();
                    } else {
                      handleStartWatchForTrain(
                        train.number,
                        train.name,
                        cls,
                        dateStr,
                        train.departureTime,
                        train.fromCode,
                        train.fromStnName,
                        train.toCode,
                        train.toStnName
                      );
                    }
                  }}
                />
              </div>

            </div>
          );
        })}

      </div>

    </div>
  );
};
