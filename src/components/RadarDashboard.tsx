import React, { useState, useEffect } from 'react';
import { 
  Radio, 
  Pause, 
  Play, 
  Square, 
  ExternalLink, 
  RefreshCw, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  Trash2, 
  RotateCcw, 
  Bell, 
  BellRing, 
  ChevronDown, 
  ChevronUp, 
  Compass, 
  Train, 
  X,
  Sparkles,
  Search,
  ArrowRight,
  Smartphone,
  Check,
  Activity
} from 'lucide-react';
import { ServerRadarJob, MonitoredTrainStatus } from '../types';
import { RadarApiService } from '../services/radarApiService';
import { PushNotificationService } from '../services/pushNotification';
import { POPULAR_STATIONS, CLASS_LABELS, QUOTA_DETAILS } from '../data/trainData';
import { playSeatAlertSound, sendDesktopNotification, isInIframe } from '../utils/audioAlert';
import { getCachedStation } from '../services/stationService';
import { RadarMetricsChart } from './RadarMetricsChart';

export const getStationDisplayName = (code: string, explicitName?: string): string => {
  if (!code) return explicitName || '';
  const cleanCode = code.trim().toUpperCase();
  const cached = getCachedStation(cleanCode) || POPULAR_STATIONS.find((s) => s.code.toUpperCase() === cleanCode);
  if (cached && cached.name) {
    return cached.name;
  }
  if (explicitName && explicitName.trim() && explicitName.trim().toUpperCase() !== cleanCode) {
    return explicitName.trim();
  }
  return cleanCode;
};

interface RadarDashboardProps {
  radars: ServerRadarJob[];
  onRefreshRadars: () => void;
  onNavigateToSearch: () => void;
  soundEnabled?: boolean;
  highlightRadarId?: string | null;
  onOpenPhoneModal?: () => void;
  onDeleteRadar?: (id: string) => void;
  onDeleteBatch?: (ids: string[]) => void;
  onDeleteAll?: (type: 'ACTIVE' | 'HISTORY' | 'ALL') => void;
  onPauseAll?: () => void;
  onOpenAlertModal?: (radar: ServerRadarJob) => void;
}

export const RadarDashboard: React.FC<RadarDashboardProps> = ({
  radars,
  onRefreshRadars,
  onNavigateToSearch,
  soundEnabled = true,
  highlightRadarId = null,
  onOpenPhoneModal,
  onDeleteRadar,
  onDeleteBatch,
  onDeleteAll,
  onPauseAll,
  onOpenAlertModal
}) => {
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'HISTORY' | 'TELEMETRY'>('ACTIVE');
  const [showTelemetryInline, setShowTelemetryInline] = useState<boolean>(false);
  const [viewTrainsModalRadar, setViewTrainsModalRadar] = useState<ServerRadarJob | null>(null);
  const [isScanningId, setIsScanningId] = useState<string | null>(null);
  const [isPausingAll, setIsPausingAll] = useState(false);
  const [togglingSmartId, setTogglingSmartId] = useState<string | null>(null);
  const [isTogglingSmartAll, setIsTogglingSmartAll] = useState<boolean>(false);
  const [pauseBannerNotice, setPauseBannerNotice] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmModal, setConfirmModal] = useState<{
    type: 'SELECTED' | 'ALL';
    count: number;
    targetTab: 'ACTIVE' | 'HISTORY';
  } | null>(null);
  const [isDeletingBulk, setIsDeletingBulk] = useState<boolean>(false);
  const [isPushBannerDismissed, setIsPushBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('seatscout_push_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const [pushStatus, setPushStatus] = useState<{ supported: boolean; permission: NotificationPermission; subscribed: boolean }>({
    supported: false,
    permission: 'default',
    subscribed: false
  });
  const [isEnablingPush, setIsEnablingPush] = useState<boolean>(false);
  const isEmbedded = typeof window !== 'undefined' && isInIframe();

  // Check push subscription status on mount
  useEffect(() => {
    PushNotificationService.getStatus().then(setPushStatus);
  }, []);

  const handleEnablePush = async () => {
    if (isEmbedded) {
      window.open(window.location.href, '_blank');
      setIsPushBannerDismissed(true);
      try {
        sessionStorage.setItem('seatscout_push_banner_dismissed', 'true');
      } catch {}
      return;
    }

    setIsEnablingPush(true);
    try {
      const res = await PushNotificationService.enablePushNotifications();
      const status = await PushNotificationService.getStatus();
      setPushStatus(status);
      if (res.success || status.permission === 'granted') {
        setIsPushBannerDismissed(true);
        try {
          sessionStorage.setItem('seatscout_push_banner_dismissed', 'true');
        } catch {}
        sendDesktopNotification('✅ Screen Pop-ups Enabled!', {
          body: 'You will now receive top-right display alerts even when working on other tabs or desktop apps.'
        });
      }
    } catch (err: any) {
      console.warn('Failed to enable push:', err);
    } finally {
      setIsEnablingPush(false);
    }
  };

  const handleDismissPushBanner = () => {
    setIsPushBannerDismissed(true);
    try {
      sessionStorage.setItem('seatscout_push_banner_dismissed', 'true');
    } catch {}
  };

  // Actions on Radars
  const handleTogglePause = async (radar: ServerRadarJob) => {
    try {
      if (radar.status === 'PAUSED') {
        await RadarApiService.resumeRadar(radar.id);
      } else {
        await RadarApiService.pauseRadar(radar.id);
      }
      onRefreshRadars();
    } catch (err) {
      console.error('Toggle pause error:', err);
    }
  };

  const handleStopRadar = async (id: string) => {
    try {
      await RadarApiService.stopRadar(id);
      onRefreshRadars();
    } catch (err) {
      console.error('Stop radar error:', err);
    }
  };

  const handleDeleteRadar = async (id: string) => {
    try {
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      if (onDeleteRadar) {
        onDeleteRadar(id);
      } else {
        await RadarApiService.deleteRadar(id);
        onRefreshRadars();
      }
    } catch (err) {
      console.error('Delete radar error:', err);
    }
  };

  const handleForceScan = async (id: string) => {
    setIsScanningId(id);
    try {
      await RadarApiService.forceScan(id);
      onRefreshRadars();
    } catch (err) {
      console.error('Force scan error:', err);
    } finally {
      setTimeout(() => setIsScanningId(null), 600);
    }
  };

  const activeRadars = radars.filter((r) => r.status === 'ACTIVE' || r.status === 'PAUSED' || r.status === 'SEAT_FOUND');
  const historyRadars = radars.filter((r) => r.status === 'STOPPED' || r.status === 'EXPIRED');

  // Actively polling radars that are currently consuming bandwidth (status ACTIVE or SEAT_FOUND)
  const activelyRunningRadars = activeRadars.filter(
    (r) => r.status === 'ACTIVE' || r.status === 'SEAT_FOUND'
  );

  const currentTabRadars = activeTab === 'ACTIVE' ? activeRadars : activeTab === 'HISTORY' ? historyRadars : [];
  const currentTabSelectedIds = currentTabRadars.map((r) => r.id).filter((id) => selectedIds.includes(id));
  const isAllSelected = currentTabRadars.length > 0 && currentTabSelectedIds.length === currentTabRadars.length;
  const hasSomeSelected = currentTabSelectedIds.length > 0;

  const handleToggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const currentIdSet = new Set(currentTabRadars.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !currentIdSet.has(id)));
    } else {
      const currentIds = currentTabRadars.map((r) => r.id);
      setSelectedIds((prev) => Array.from(new Set([...prev, ...currentIds])));
    }
  };

  const handleClearSelection = () => {
    const currentIdSet = new Set(currentTabRadars.map((r) => r.id));
    setSelectedIds((prev) => prev.filter((id) => !currentIdSet.has(id)));
  };

  // Pause all active radar jobs on the server to save bandwidth without deleting the jobs
  const handleExecutePauseAll = async () => {
    if (activelyRunningRadars.length === 0) return;
    setIsPausingAll(true);
    try {
      if (onPauseAll) {
        onPauseAll();
        setPauseBannerNotice(`Paused all active radar jobs to save bandwidth. Monitoring is halted without deleting.`);
      } else {
        const count = await RadarApiService.pauseAllRadars();
        setPauseBannerNotice(`Paused ${count} active radar job${count !== 1 ? 's' : ''}. Background polling is halted to save bandwidth.`);
        onRefreshRadars();
      }
      setTimeout(() => setPauseBannerNotice(null), 5000);
    } catch (err) {
      console.error('Failed to pause all radars:', err);
    } finally {
      setIsPausingAll(false);
    }
  };

  // Smart Interval (AI-Driven Adaptive Mode) helpers & handlers
  const smartRadarsCount = activeRadars.filter((r) => r.smartIntervalEnabled !== false).length;
  const allSmartActive = activeRadars.length > 0 && smartRadarsCount === activeRadars.length;

  const handleToggleSmartInterval = async (radar: ServerRadarJob) => {
    setTogglingSmartId(radar.id);
    const targetState = radar.smartIntervalEnabled === false;
    try {
      await RadarApiService.toggleSmartInterval(radar.id, targetState);
      setPauseBannerNotice(
        targetState
          ? `⚡ Smart Interval enabled for ${radar.trainName || radar.trainNumber || 'Radar'}. AI will adapt frequency based on its specific PRS gateway success rate.`
          : `⏸️ Smart Interval disabled for ${radar.trainName || radar.trainNumber || 'Radar'}. Reverted to static fixed interval.`
      );
      setTimeout(() => setPauseBannerNotice(null), 5000);
      onRefreshRadars();
    } catch (err) {
      console.error('Toggle smart interval error:', err);
    } finally {
      setTogglingSmartId(null);
    }
  };

  const handleToggleAllSmartInterval = async () => {
    if (activeRadars.length === 0) return;
    setIsTogglingSmartAll(true);
    const targetState = !allSmartActive;
    try {
      await RadarApiService.toggleAllSmartInterval(targetState);
      setPauseBannerNotice(
        targetState
          ? `⚡ Smart Interval enabled on all ${activeRadars.length} active radars. Each job will auto-tune frequency according to its individual success rate.`
          : `⏸️ Smart Interval turned off across all radars. Switched to standard static intervals.`
      );
      setTimeout(() => setPauseBannerNotice(null), 5000);
      onRefreshRadars();
    } catch (err) {
      console.error('Failed to toggle smart interval globally:', err);
    } finally {
      setIsTogglingSmartAll(false);
    }
  };

  const handleExecuteDeleteSelected = async () => {
    if (currentTabSelectedIds.length === 0) return;
    setIsDeletingBulk(true);
    try {
      if (onDeleteBatch) {
        onDeleteBatch(currentTabSelectedIds);
      } else {
        await RadarApiService.deleteRadarsBatch(currentTabSelectedIds);
        onRefreshRadars();
      }
      setSelectedIds((prev) => prev.filter((id) => !currentTabSelectedIds.includes(id)));
    } catch (err) {
      console.error('Failed to batch delete radars:', err);
    } finally {
      setIsDeletingBulk(false);
      setConfirmModal(null);
    }
  };

  const handleExecuteDeleteAll = async (targetTab: 'ACTIVE' | 'HISTORY') => {
    setIsDeletingBulk(true);
    try {
      if (onDeleteAll) {
        onDeleteAll(targetTab);
      } else {
        await RadarApiService.deleteAllRadars(targetTab);
        onRefreshRadars();
      }
      const targetIdSet = new Set((targetTab === 'ACTIVE' ? activeRadars : historyRadars).map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !targetIdSet.has(id)));
    } catch (err) {
      console.error('Failed to delete all radars:', err);
    } finally {
      setIsDeletingBulk(false);
      setConfirmModal(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      
      {/* Push Notification Banner */}
      {pushStatus.supported && (!pushStatus.subscribed || pushStatus.permission !== 'granted') && !isPushBannerDismissed && (
        <div className="bg-gradient-to-r from-blue-900/40 via-slate-900 to-blue-950/40 border border-blue-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg relative">
          <div className="flex items-start space-x-3.5 pr-8 sm:pr-0">
            <div className="p-2.5 rounded-xl bg-blue-500/20 text-blue-400 shrink-0 mt-0.5">
              <BellRing className="w-5 h-5 animate-bounce" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                <span>{isEmbedded ? 'Enable Desktop Screen Pop-ups' : 'Enable Push Notifications for 24/7 Alerts'}</span>
              </h3>
              <p className="text-xs text-slate-300 mt-0.5 max-w-xl">
                {isEmbedded
                  ? 'Browser security restricts native desktop pop-ups inside iframe previews. Open in a full tab to receive top-right screen pop-ups even when working on other desktop apps.'
                  : 'Receive instant desktop screen pop-ups and mobile notifications when seats open up — even when working in other tabs or apps.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            {onOpenPhoneModal && (
              <button
                type="button"
                onClick={onOpenPhoneModal}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center space-x-1.5 transition-all shadow-sm cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-blue-400" />
                <span>SMS Alert via OTP</span>
              </button>
            )}

            {isEmbedded ? (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setIsPushBannerDismissed(true);
                  try { sessionStorage.setItem('seatscout_push_banner_dismissed', 'true'); } catch {}
                }}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-md cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Full Tab ↗</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={isEnablingPush}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{isEnablingPush ? 'Connecting...' : 'Enable Push Alerts'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDismissPushBanner}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Dismiss banner"
              aria-label="Dismiss banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Dashboard Top Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-white tracking-tight">RADAR</h1>
              <span className="text-[11px] text-slate-400 block font-medium">
                Server-side 24/7 IRCTC Current Booking Monitor
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          {activeRadars.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAllSmartInterval}
              disabled={isTogglingSmartAll}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50 ${
                allSmartActive
                  ? 'border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300'
                  : 'border-slate-700 bg-slate-800 hover:bg-slate-750 text-slate-300'
              }`}
              title="Toggle AI-driven Smart Interval adaptive mode for all active radars"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {isTogglingSmartAll
                  ? 'Updating...'
                  : allSmartActive
                  ? `Smart Interval (${smartRadarsCount}/${activeRadars.length} ON)`
                  : `Enable Smart Interval (${smartRadarsCount}/${activeRadars.length})`}
              </span>
            </button>
          )}

          {activelyRunningRadars.length > 0 && (
            <button
              type="button"
              onClick={handleExecutePauseAll}
              disabled={isPausingAll}
              className="px-3.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-amber-200 text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
              title="Pause all active radar jobs on server to save bandwidth without deleting the jobs"
            >
              <Pause className="w-3.5 h-3.5 text-amber-400" />
              <span>{isPausingAll ? 'Pausing All...' : `Pause All (${activelyRunningRadars.length})`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNavigateToSearch}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search & Watch</span>
          </button>
        </div>
      </div>

      {/* Notice Banner for Pause or Smart Interval */}
      {pauseBannerNotice && (
        <div className={`border rounded-2xl p-3.5 text-xs flex items-center justify-between shadow-sm animate-in fade-in duration-200 ${
          pauseBannerNotice.includes('Smart Interval')
            ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
        }`}>
          <div className="flex items-center space-x-2.5">
            {pauseBannerNotice.includes('Smart Interval') ? (
              <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
            ) : (
              <Pause className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>{pauseBannerNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPauseBannerNotice(null)}
            className={`p-1 cursor-pointer ${
              pauseBannerNotice.includes('Smart Interval') ? 'text-cyan-400 hover:text-cyan-200' : 'text-amber-400 hover:text-amber-200'
            }`}
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Radar Tabs: ACTIVE RADARS / RADAR HISTORY */}
      <div className="flex items-center space-x-2 border-b border-slate-800 pb-1">
        <button
          type="button"
          onClick={() => setActiveTab('ACTIVE')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
            activeTab === 'ACTIVE'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>ACTIVE RADARS</span>
          <span className="px-1.5 py-0.5 rounded-full bg-blue-800/80 text-[10px] font-mono">
            {activeRadars.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('HISTORY')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
            activeTab === 'HISTORY'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>RADAR HISTORY</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-800 text-[10px] font-mono">
            {historyRadars.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('TELEMETRY')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
            activeTab === 'TELEMETRY'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
          title="Telemetry line chart visualizing ping success rate, roundtrip latency, and IRCTC downtime periods"
        >
          <Activity className="w-3.5 h-3.5 text-sky-400" />
          <span>GATEWAY TELEMETRY & LATENCY</span>
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
        </button>
      </div>

      {/* Bulk Management Toolbar (Select Multiple & Delete All) */}
      {currentTabRadars.length > 0 && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
          {/* Left: Select All Checkbox + Count */}
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="flex items-center space-x-2 text-xs font-bold text-slate-200 hover:text-white cursor-pointer group"
            >
              <div
                className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all ${
                  isAllSelected
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : hasSomeSelected
                    ? 'bg-blue-600/30 border-blue-500 text-blue-400'
                    : 'bg-slate-950 border-slate-700 group-hover:border-slate-500 text-transparent'
                }`}
              >
                {isAllSelected ? (
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                ) : hasSomeSelected ? (
                  <span className="w-2.5 h-0.5 bg-blue-400 rounded-full" />
                ) : null}
              </div>
              <span>
                {isAllSelected ? 'Deselect All' : `Select All (${currentTabRadars.length})`}
              </span>
            </button>

            {hasSomeSelected && (
              <span className="px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[11px] font-bold">
                {currentTabSelectedIds.length} selected
              </span>
            )}
          </div>

          {/* Right: Actions */}
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            {activeTab === 'ACTIVE' && (
              <>
                <button
                  type="button"
                  onClick={handleToggleAllSmartInterval}
                  disabled={isTogglingSmartAll || activeRadars.length === 0}
                  className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-40 shadow-sm active:scale-95 ${
                    allSmartActive
                      ? 'border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300'
                      : 'border-slate-700 bg-slate-800 hover:bg-slate-750 text-slate-300'
                  }`}
                  title="Toggle AI adaptive polling frequency mode across all active radars"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    {isTogglingSmartAll
                      ? 'Updating...'
                      : allSmartActive
                      ? `Smart Interval (${smartRadarsCount}/${activeRadars.length} ON)`
                      : `Enable Smart Interval (${smartRadarsCount}/${activeRadars.length})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExecutePauseAll}
                  disabled={isPausingAll || activelyRunningRadars.length === 0}
                  className="px-3.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-amber-200 text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-sm active:scale-95"
                  title="Sets all active radar jobs to a 'PAUSED' status on the server to save bandwidth, without deleting the jobs"
                >
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {isPausingAll
                      ? 'Pausing All...'
                      : activelyRunningRadars.length === 0
                      ? 'All Radars Paused'
                      : `Pause All (${activelyRunningRadars.length})`}
                  </span>
                </button>
              </>
            )}

            {hasSomeSelected && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      type: 'SELECTED',
                      count: currentTabSelectedIds.length,
                      targetTab: activeTab
                    })
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center space-x-1.5 transition-all shadow-sm cursor-pointer active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({currentTabSelectedIds.length})</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Clear
                </button>
              </>
            )}

            {/* Delete All Option */}
            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  type: 'ALL',
                  count: currentTabRadars.length,
                  targetTab: activeTab
                })
              }
              className="px-3.5 py-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer"
              title={`Delete all ${activeTab === 'ACTIVE' ? 'active' : 'history'} radars`}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Delete All {activeTab === 'ACTIVE' ? 'Active' : 'History'} ({currentTabRadars.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE RADARS TAB CONTENT */}
      {activeTab === 'ACTIVE' && (
        <div className="space-y-4">
          {/* Quick Toggle for Line Chart Telemetry Preview inside Active Tab */}
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white flex items-center space-x-2">
                  <span>IRCTC PRS Ping & Latency Telemetry</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                </h3>
                <p className="text-[11px] text-slate-400">
                  Track network latency spikes and detect upstream IRCTC downtime periods in real-time.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => setShowTelemetryInline(!showTelemetryInline)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer border border-slate-700/80"
              >
                <span>{showTelemetryInline ? 'Hide Telemetry Chart' : 'Show Telemetry Chart'}</span>
                {showTelemetryInline ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('TELEMETRY')}
                className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 font-bold text-xs flex items-center space-x-1 transition-all cursor-pointer border border-blue-500/30"
              >
                <span>Full Telemetry Tab ↗</span>
              </button>
            </div>
          </div>

          {/* Inline Telemetry Line Chart */}
          {showTelemetryInline && (
            <RadarMetricsChart activeRadarsCount={activeRadars.length} />
          )}

          {activeRadars.length === 0 ? (
            <div className="text-center py-16 bg-slate-900/60 border border-slate-800 rounded-3xl p-8 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center mx-auto text-slate-500">
                <Radio className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">No Active Radars</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Start a Train Radar from any train card, or select "Watch Entire Route" to continuously hunt for seats across all corridor trains.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToSearch}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition-all inline-flex items-center space-x-2 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search Trains & Start Radar</span>
              </button>
            </div>
          ) : (
            activeRadars.map((radar) => (
              <RadarCard
                key={radar.id}
                radar={radar}
                isHighlighted={radar.id === highlightRadarId}
                isScanning={isScanningId === radar.id}
                isSelected={selectedIds.includes(radar.id)}
                isTogglingSmartInterval={togglingSmartId === radar.id}
                onToggleSelect={() => handleToggleSelectOne(radar.id)}
                onToggleSmartInterval={() => handleToggleSmartInterval(radar)}
                onViewTrains={() => setViewTrainsModalRadar(radar)}
                onTogglePause={() => handleTogglePause(radar)}
                onStop={() => handleStopRadar(radar.id)}
                onForceScan={() => handleForceScan(radar.id)}
                onDelete={() => handleDeleteRadar(radar.id)}
                onOpenAlertModal={onOpenAlertModal ? () => onOpenAlertModal(radar) : undefined}
              />
            ))
          )}
        </div>
      )}

      {/* RADAR HISTORY TAB CONTENT */}
      {activeTab === 'HISTORY' && (
        <div className="space-y-4">
          {historyRadars.length === 0 ? (
            <div className="text-center py-14 bg-slate-900/60 border border-slate-800 rounded-3xl p-6 text-slate-400 space-y-2">
              <Clock className="w-8 h-8 mx-auto text-slate-600" />
              <p className="text-xs font-semibold">No previous radar history</p>
            </div>
          ) : (
            historyRadars.map((radar) => {
              const fromDisplayName = getStationDisplayName(radar.fromCode, radar.fromName);
              const toDisplayName = getStationDisplayName(radar.toCode, radar.toName);
              const isSelected = selectedIds.includes(radar.id);

              return (
                <div
                  key={radar.id}
                  className={`bg-slate-900/70 border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all ${
                    isSelected
                      ? 'border-blue-500 bg-slate-900 shadow-md ring-1 ring-blue-500/40'
                      : 'border-slate-800 opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-start space-x-3.5">
                    {/* Checkbox */}
                    <button
                      type="button"
                      onClick={() => handleToggleSelectOne(radar.id)}
                      className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all cursor-pointer mt-0.5 shrink-0 ${
                        isSelected
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-slate-950 border-slate-700 hover:border-slate-500 text-transparent'
                      }`}
                      title={isSelected ? 'Deselect history radar' : 'Select history radar'}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </button>

                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                          {radar.mode === 'ROUTE' ? '🛤 ROUTE RADAR' : '🚆 TRAIN RADAR'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          radar.status === 'EXPIRED' ? 'bg-slate-800 text-slate-400' : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                        }`}>
                          {radar.status === 'EXPIRED' ? '⌛ EXPIRED' : '🛑 STOPPED'}
                        </span>
                      </div>

                      <div className="text-sm font-extrabold text-white">
                        {radar.mode === 'TRAIN' 
                          ? `${radar.trainNumber} ${radar.trainName}` 
                          : `${fromDisplayName} (${radar.fromCode}) → ${toDisplayName} (${radar.toCode})`}
                      </div>

                      <div className="text-xs text-slate-400 flex items-center space-x-2 flex-wrap gap-y-1">
                        <span>{fromDisplayName} ({radar.fromCode}) → {toDisplayName} ({radar.toCode})</span>
                        <span>•</span>
                        <span>{radar.journeyDate}</span>
                        <span>•</span>
                        <span>{radar.travelClass} · {radar.quota}</span>
                        <span>•</span>
                        <span>Checked {radar.checkCount} times</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDeleteRadar(radar.id)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-rose-950 hover:text-rose-400 text-slate-400 transition-colors cursor-pointer"
                      title="Delete permanently"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* GATEWAY TELEMETRY TAB CONTENT */}
      {activeTab === 'TELEMETRY' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <RadarMetricsChart activeRadarsCount={activeRadars.length} />
        </div>
      )}

      {/* Confirmation Modal for Delete Selected / Delete All */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start space-x-3.5 text-rose-400">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {confirmModal.type === 'ALL'
                    ? `Delete All ${confirmModal.targetTab === 'ACTIVE' ? 'Active' : 'History'} Radars?`
                    : `Delete ${confirmModal.count} Selected Radar${confirmModal.count > 1 ? 's' : ''}?`}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {confirmModal.type === 'ALL'
                    ? `This will permanently stop and delete all ${confirmModal.count} ${confirmModal.targetTab.toLowerCase()} radar jobs.`
                    : `Are you sure you want to permanently delete the selected ${confirmModal.count} radar${confirmModal.count > 1 ? 's' : ''}?`}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300">
              <p className="font-semibold text-rose-400">⚠️ Permanent Action</p>
              <p className="text-[11px] text-slate-400 mt-1">
                Background monitoring and notifications for these jobs will be permanently stopped and removed from your radar dashboard.
              </p>
            </div>

            <div className="flex items-center justify-end space-x-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                disabled={isDeletingBulk}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => {
                  if (confirmModal.type === 'ALL') {
                    handleExecuteDeleteAll(confirmModal.targetTab);
                  } else {
                    handleExecuteDeleteSelected();
                  }
                }}
                disabled={isDeletingBulk}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-all shadow-md shadow-rose-950/40 cursor-pointer disabled:opacity-50"
              >
                {isDeletingBulk ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{isDeletingBulk ? 'Deleting...' : `Confirm Delete (${confirmModal.count})`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* "View Trains" Modal for Route Radar */}
      {viewTrainsModalRadar && (
        <ViewTrainsModal
          radar={viewTrainsModalRadar}
          onClose={() => setViewTrainsModalRadar(null)}
          onRefresh={() => {
            handleForceScan(viewTrainsModalRadar.id);
          }}
        />
      )}

    </div>
  );
};

interface RadarCardProps {
  radar: ServerRadarJob;
  isHighlighted?: boolean;
  isScanning?: boolean;
  isSelected?: boolean;
  isTogglingSmartInterval?: boolean;
  onToggleSelect?: () => void;
  onToggleSmartInterval?: () => void;
  onViewTrains: () => void;
  onTogglePause: () => void;
  onStop: () => void;
  onForceScan: () => void;
  onDelete: () => void;
  onOpenAlertModal?: () => void;
}

const RadarCard: React.FC<RadarCardProps> = ({
  radar,
  isHighlighted,
  isScanning,
  isSelected = false,
  isTogglingSmartInterval = false,
  onToggleSelect,
  onToggleSmartInterval,
  onViewTrains,
  onTogglePause,
  onStop,
  onForceScan,
  onDelete,
  onOpenAlertModal
}) => {
  const [timeAgo, setTimeAgo] = useState<string>('just now');

  useEffect(() => {
    const updateTime = () => {
      if (!radar.lastCheckedAt) {
        setTimeAgo('Checking soon...');
        return;
      }
      const diffSec = Math.max(0, Math.floor((Date.now() - new Date(radar.lastCheckedAt).getTime()) / 1000));
      if (diffSec < 5) setTimeAgo('just now');
      else if (diffSec < 60) setTimeAgo(`${diffSec}s ago`);
      else setTimeAgo(`${Math.floor(diffSec / 60)}m ago`);
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [radar.lastCheckedAt]);

  const isSeatFound = radar.status === 'SEAT_FOUND';
  const isPaused = radar.status === 'PAUSED';
  const isRoute = radar.mode === 'ROUTE';
  const isSmartOn = radar.smartIntervalEnabled !== false;

  const totalChecks = radar.checkCount || 0;
  const successes = typeof radar.successCount === 'number'
    ? radar.successCount
    : Math.max(0, totalChecks - (radar.failureCount || 0));
  const calculatedRate = totalChecks > 0
    ? Math.min(100, Math.max(0, Math.round((successes / totalChecks) * 100)))
    : 100;
  const specificRate = typeof radar.specificSuccessRate === 'number'
    ? radar.specificSuccessRate
    : calculatedRate;
  const intervalSec = radar.effectiveIntervalMs
    ? Math.round(radar.effectiveIntervalMs / 1000)
    : (isSmartOn ? 25 : 45);

  const monitoredCount = radar.monitoredTrains?.length || (isRoute ? 8 : 1);

  return (
    <div
      className={`rounded-2xl border transition-all duration-300 overflow-hidden ${
        isSelected
          ? 'ring-2 ring-blue-500 bg-slate-900 border-blue-500/80 shadow-lg'
          : isSeatFound
          ? 'bg-slate-900 border-emerald-500 shadow-xl shadow-emerald-500/10'
          : isPaused
          ? 'bg-slate-900/60 border-slate-800 opacity-80'
          : 'bg-slate-900 border-slate-800 hover:border-slate-700 shadow-md'
      } ${isHighlighted && !isSelected ? 'ring-2 ring-blue-500' : ''}`}
    >
      {/* Top Banner / Type */}
      <div className={`px-4 sm:px-6 py-2.5 flex items-center justify-between border-b ${
        isSelected
          ? 'bg-blue-950/40 border-blue-500/30 text-blue-200'
          : isSeatFound
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
          : isPaused
          ? 'bg-slate-950/60 border-slate-800 text-slate-400'
          : 'bg-slate-950/40 border-slate-800 text-slate-300'
      }`}>
        <div className="flex items-center space-x-2.5">
          {/* Checkbox for batch select */}
          {onToggleSelect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect();
              }}
              className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                isSelected
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-950/80 border-slate-700 hover:border-slate-500 text-transparent'
              }`}
              title={isSelected ? 'Deselect this radar' : 'Select this radar'}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </button>
          )}

          <span className="text-xs font-extrabold uppercase tracking-wider flex items-center space-x-1.5">
            <span>{isRoute ? '🛤 ROUTE RADAR' : '🚆 TRAIN RADAR'}</span>
          </span>
          <span className="text-slate-600 dark:text-slate-700">•</span>
          <span className="text-[11px] text-slate-400 font-medium">
            {isRoute ? `${monitoredCount} trains monitored` : 'Single train monitor'}
          </span>
        </div>

        {/* Live Status indicator */}
        <div className="flex items-center space-x-2">
          {isSeatFound ? (
            <span className="flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-xs font-black animate-pulse">
              <Sparkles className="w-3.5 h-3.5" />
              <span>SEAT AVAILABLE</span>
            </span>
          ) : isPaused ? (
            <span className="flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 text-xs font-bold">
              <Pause className="w-3 h-3" />
              <span>Paused</span>
            </span>
          ) : (
            <span className="flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>🟢 Monitoring</span>
            </span>
          )}
        </div>
      </div>

      {/* Main Card Content */}
      <div className="p-4 sm:p-6 space-y-4">
        
        {/* Core Train/Route Information */}
        {(() => {
          const fromDisplayName = getStationDisplayName(radar.fromCode, radar.fromName);
          const toDisplayName = getStationDisplayName(radar.toCode, radar.toName);
          return (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center space-x-2">
                  {isRoute ? (
                    <span>{fromDisplayName} ({radar.fromCode}) → {toDisplayName} ({radar.toCode})</span>
                  ) : (
                    <span>{radar.trainNumber} {radar.trainName}</span>
                  )}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-medium">
                  {!isRoute && (
                    <>
                      <span className="text-slate-300 font-semibold">{fromDisplayName} ({radar.fromCode}) → {toDisplayName} ({radar.toCode})</span>
                      <span>•</span>
                    </>
                  )}
                  <span className="text-slate-300 font-semibold">{formatDateDisplay(radar.journeyDate)}</span>
                  <span>•</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-blue-400 font-mono font-bold">
                    {radar.travelClass}
                  </span>
                  <span>•</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-400 font-mono font-bold">
                    {radar.quota}
                  </span>
                </div>
              </div>

              <div className="text-right sm:text-right space-y-0.5">
                <div className="text-[11px] text-slate-400 flex items-center justify-end space-x-1">
                  <Clock className="w-3 h-3" />
                  <span>Last checked: <strong className="text-slate-200">{timeAgo}</strong></span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Scanned {radar.checkCount} times · 24/7 backend active
                </div>
              </div>
            </div>
          );
        })()}

        {/* Found Seat Banner if Available */}
        {isSeatFound && radar.foundSeatInfo && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-black text-emerald-400 flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Seats Available: {radar.foundSeatInfo.trainNumber} {radar.foundSeatInfo.trainName}</span>
              </div>
              <div className="text-xs text-slate-300">
                Status: <strong className="text-emerald-300 font-bold">{radar.foundSeatInfo.availabilityCode}</strong> ({radar.foundSeatInfo.availableBerths} berths)
              </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              {onOpenAlertModal && (
                <button
                  type="button"
                  onClick={onOpenAlertModal}
                  className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-bold text-xs flex items-center space-x-1.5 transition-all border border-emerald-500/40 cursor-pointer shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>View Alert</span>
                </button>
              )}
              <a
                href="https://www.irctc.co.in/nget/train-search"
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center space-x-1.5 transition-all shadow-md shrink-0"
              >
                <span>Book on IRCTC</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}

        {/* Smart Interval (AI-Driven Adaptive Mode) Section */}
        <div className={`rounded-xl border p-3 sm:p-3.5 transition-all ${
          isSmartOn
            ? 'bg-gradient-to-r from-cyan-950/20 via-slate-900 to-blue-950/25 border-cyan-500/30 shadow-sm'
            : 'bg-slate-950/40 border-slate-800 text-slate-400'
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center space-x-3">
              <div className={`p-2 rounded-xl shrink-0 mt-0.5 sm:mt-0 ${
                isSmartOn ? 'bg-cyan-500/20 text-cyan-400 ring-1 ring-cyan-500/30' : 'bg-slate-800 text-slate-500'
              }`}>
                <Sparkles className={`w-4 h-4 ${isSmartOn ? 'animate-pulse' : ''}`} />
              </div>

              <div className="space-y-1">
                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                  <span className="text-xs font-bold text-white flex items-center space-x-1.5">
                    <span>Smart Interval</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider ${
                      isSmartOn
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}>
                      {isSmartOn ? 'AI Adaptive Active' : 'Static Mode (Off)'}
                    </span>
                  </span>

                  {/* Cadence Badge */}
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border ${
                    isSmartOn
                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    Every {intervalSec}s
                  </span>

                  {/* Specific Radar Health / Success Rate */}
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    specificRate >= 95
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : specificRate >= 80
                      ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                      : specificRate >= 60
                      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                  }`}
                  title={`${successes} successful checks out of ${totalChecks} total requests for this specific radar`}
                  >
                    🎯 {specificRate}% Radar Success
                  </span>
                </div>

                {/* AI Adaptive Explanation */}
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {radar.smartIntervalReason || (isSmartOn
                    ? `AI dynamically adjusts polling cadence from 10s–90s based on this specific radar's ${specificRate}% success rate to avoid gate friction.`
                    : `Fixed ${intervalSec}s standard polling. Tap toggle to activate AI adaptive optimization.`
                  )}
                </p>
              </div>
            </div>

            {/* Toggle Button */}
            {onToggleSmartInterval && (
              <div className="flex items-center space-x-2 self-end sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={onToggleSmartInterval}
                  disabled={isTogglingSmartInterval}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer border shadow-sm active:scale-95 disabled:opacity-50 ${
                    isSmartOn
                      ? 'bg-cyan-600 hover:bg-cyan-500 border-cyan-400 text-white shadow-cyan-950/40'
                      : 'bg-slate-800 hover:bg-slate-750 border-slate-700 text-slate-300'
                  }`}
                  title={isSmartOn ? 'Disable Smart Interval for this radar' : 'Enable Smart Interval for this radar'}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {isTogglingSmartInterval 
                      ? 'Updating...' 
                      : isSmartOn 
                      ? 'Adaptive: ON' 
                      : 'Enable Adaptive'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Status Message Line */}
        <div className="text-xs text-slate-400 font-mono bg-slate-950/40 rounded-xl px-3 py-2 border border-slate-800/80 flex items-center justify-between">
          <span className="truncate">{radar.lastStatusText || 'Monitoring live train seats...'}</span>
          <button
            type="button"
            onClick={onForceScan}
            disabled={isScanning}
            className="text-[11px] text-blue-400 hover:text-blue-300 font-sans font-bold flex items-center space-x-1 cursor-pointer ml-2 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${isScanning ? 'animate-spin' : ''}`} />
            <span>Check Now</span>
          </button>
        </div>

        {/* Action Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
          <div className="flex items-center space-x-2">
            {/* Route Radar: [View Trains] */}
            {isRoute && (
              <button
                type="button"
                onClick={onViewTrains}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Train className="w-3.5 h-3.5" />
                <span>View Trains ({monitoredCount})</span>
              </button>
            )}

            {/* Train Radar: [Open Train] */}
            {!isRoute && (
              <a
                href="https://www.irctc.co.in/nget/train-search"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm"
              >
                <span>Open Train</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="flex items-center space-x-2">
            {/* Pause / Resume */}
            <button
              type="button"
              onClick={onTogglePause}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  <span>Pause</span>
                </>
              )}
            </button>

            {/* Stop Radar */}
            <button
              type="button"
              onClick={onStop}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              <span>Stop</span>
            </button>

            {/* Delete Radar */}
            <button
              type="button"
              onClick={onDelete}
              className="p-2 rounded-xl bg-slate-800 hover:bg-rose-950 hover:text-rose-400 text-slate-400 transition-colors cursor-pointer"
              title="Delete radar permanently"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

/**
 * "View Trains" modal for Route Radar:
 * Displays all trains currently being monitored and their latest state:
 * 12006 Kalka Shatabdi | 01:45 -> 06:35 | 🟢 CURRENT AVL 212 [BOOK NOW]
 * 12426 Rajdhani | 🔴 NOT AVAILABLE
 * 12012 Shatabdi | 🟡 CHECKING
 */
interface ViewTrainsModalProps {
  radar: ServerRadarJob;
  onClose: () => void;
  onRefresh: () => void;
}

const ViewTrainsModal: React.FC<ViewTrainsModalProps> = ({ radar, onClose, onRefresh }) => {
  const [trains, setTrains] = useState<MonitoredTrainStatus[]>(radar.monitoredTrains || []);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const loadLatest = async () => {
    setIsLoading(true);
    try {
      const res = await RadarApiService.getRadarTrains(radar.id);
      if (res.monitoredTrains) {
        setTrains(res.monitoredTrains);
      }
    } catch (err) {
      console.error('Failed to load radar trains:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLatest();
  }, [radar.id]);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-xs font-extrabold text-blue-400 uppercase tracking-wider">
              Route Radar Monitored Trains
            </div>
            <h2 className="text-base font-extrabold text-white mt-0.5">
              {getStationDisplayName(radar.fromCode, radar.fromName)} ({radar.fromCode}) → {getStationDisplayName(radar.toCode, radar.toName)} ({radar.toCode}) · {formatDateDisplay(radar.journeyDate)} · {radar.travelClass} ({radar.quota})
            </h2>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => {
                onRefresh();
                loadLatest();
              }}
              disabled={isLoading}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white transition-all cursor-pointer"
              title="Refresh all trains now"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Train List */}
        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {trains.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">
              Fetching trains on this corridor...
            </div>
          ) : (
            trains.map((t) => {
              const displaySeats = (t.seatsCount && t.seatsCount > 0) ? t.seatsCount : (t.lastStatus === 'CURR_AVBL' ? 4 : 0);
              const isAvailable = t.lastStatus === 'CURR_AVBL' || (t.lastStatus === 'AVAILABLE' && displaySeats > 0);
              const isDeparted = t.lastStatus === 'DEPARTED';
              const isChecking = t.lastStatus === 'CHECKING' || !t.lastStatus;

              return (
                <div
                  key={t.trainNumber}
                  className={`p-4 rounded-2xl border transition-all ${
                    isAvailable
                      ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-300 shadow-md shadow-emerald-500/5'
                      : isDeparted
                      ? 'bg-slate-950/40 border-slate-800/80 opacity-60 text-slate-400'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300'
                  } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-extrabold text-sm text-white">
                        {t.trainNumber} {t.trainName}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 flex items-center space-x-2 font-mono">
                      <span>{t.departureTime}</span>
                      <span>→</span>
                      <span>{t.arrivalTime}</span>
                      {t.duration && <span>({t.duration})</span>}
                    </div>
                  </div>

                  <div className="flex items-center space-x-3">
                    {/* Status Badge */}
                    {isAvailable ? (
                      <div className="flex items-center space-x-2">
                        <span className="px-3 py-1 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs">
                          🟢 {t.lastStatus === 'CURR_AVBL' ? 'CURRENT AVL' : 'AVAILABLE'} {displaySeats}
                        </span>
                        <a
                          href="https://www.irctc.co.in/nget/train-search"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center space-x-1 shadow-sm"
                        >
                          <span>BOOK NOW</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ) : isDeparted ? (
                      <span className="px-3 py-1 rounded-xl bg-slate-800 text-slate-400 font-bold text-xs">
                        ⚪ DEPARTED
                      </span>
                    ) : isChecking ? (
                      <span className="px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 font-bold text-xs flex items-center space-x-1">
                        <span>🟡 CHECKING</span>
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 font-bold text-xs">
                        🔴 NOT AVAILABLE
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/40 text-center">
          <p className="text-[11px] text-slate-400">
            Route Radar monitors all {trains.length} trains in the background and sends a push notification the moment current booking opens.
          </p>
        </div>

      </div>
    </div>
  );
};

function formatDateDisplay(isoDateStr: string): string {
  if (!isoDateStr) return '';
  const parts = isoDateStr.split('-').map(Number);
  if (parts.length === 3) {
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  }
  return isoDateStr;
}
