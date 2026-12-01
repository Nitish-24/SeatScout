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
  Compass, 
  Train, 
  X,
  Sparkles,
  Search,
  ArrowRight,
  Smartphone,
  Check,
  Share2,
  MessageCircle,
  Copy,
  Send,
  Download,
  Image as ImageIcon
} from 'lucide-react';
import { ServerRadarJob, MonitoredTrainStatus } from '../types';
import { RadarApiService } from '../services/radarApiService';
import { PhoneNotificationClient } from '../services/phoneNotificationClient';
import { PushNotificationService } from '../services/pushNotification';
import { POPULAR_STATIONS, CLASS_LABELS, QUOTA_DETAILS } from '../data/trainData';
import { playSeatAlertSound, sendDesktopNotification, isInIframe } from '../utils/audioAlert';
import { getCachedStation } from '../services/stationService';
import { renderRadarShareImageDataUrl, renderRadarShareImageBlob } from '../utils/radarShareImage';
import { buildSeatScoutShareLinks } from '../utils/publicUrl';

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
  sharedRadar?: ServerRadarJob | null;
  isLoadingSharedRadar?: boolean;
  isTrackingSharedRadar?: boolean;
  onRefreshSharedRadar?: (radar: ServerRadarJob) => void;
  onTrackSharedRadar?: (radar: ServerRadarJob) => void;
  onDismissSharedRadar?: () => void;
  onRefreshRadars: () => void;
  onNavigateToSearch: () => void;
  soundEnabled?: boolean;
  highlightRadarId?: string | null;
  hasAlertDetailsSaved?: boolean;
  onOpenPhoneModal?: () => void;
  onDeleteRadar?: (id: string) => void;
  onDeleteBatch?: (ids: string[]) => void;
  onDeleteAll?: (type: 'ACTIVE' | 'HISTORY' | 'ALL') => void;
  onPauseAll?: () => void;
  onOpenAlertModal?: (radar: ServerRadarJob) => void;
}

export const RadarDashboard: React.FC<RadarDashboardProps> = ({
  radars,
  sharedRadar = null,
  isLoadingSharedRadar = false,
  isTrackingSharedRadar = false,
  onRefreshSharedRadar,
  onTrackSharedRadar,
  onDismissSharedRadar,
  onRefreshRadars,
  onNavigateToSearch,
  soundEnabled = true,
  highlightRadarId = null,
  hasAlertDetailsSaved = false,
  onOpenPhoneModal,
  onDeleteRadar,
  onDeleteBatch,
  onDeleteAll,
  onPauseAll,
  onOpenAlertModal
}) => {
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [viewTrainsModalRadar, setViewTrainsModalRadar] = useState<ServerRadarJob | null>(null);
  const [shareModalRadar, setShareModalRadar] = useState<ServerRadarJob | null>(null);
  const [isScanningId, setIsScanningId] = useState<string | null>(null);
  const [isPausingAll, setIsPausingAll] = useState(false);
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
      return (
        localStorage.getItem('seatscout_push_banner_dismissed') === 'true' ||
        sessionStorage.getItem('seatscout_push_banner_dismissed') === 'true'
      );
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

  const persistBannerDismissed = () => {
    setIsPushBannerDismissed(true);
    try {
      localStorage.setItem('seatscout_push_banner_dismissed', 'true');
      sessionStorage.setItem('seatscout_push_banner_dismissed', 'true');
    } catch {}
  };

  const handleEnablePush = async () => {
    if (isEmbedded) {
      window.open(window.location.href, '_blank');
      persistBannerDismissed();
      return;
    }

    setIsEnablingPush(true);
    try {
      const res = await PushNotificationService.enablePushNotifications();
      const status = await PushNotificationService.getStatus();
      setPushStatus(status);
      if (res.success || status.permission === 'granted') {
        persistBannerDismissed();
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
    persistBannerDismissed();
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

  // If opened via a universal shared link from another device, show sharedRadar unless already in local radars
  const displaySharedRadar =
    sharedRadar && !radars.some((r) => r.id === sharedRadar.id)
      ? sharedRadar
      : null;
  const allShareableRadars = displaySharedRadar ? [displaySharedRadar, ...radars] : radars;

  // Actively polling radars that are currently consuming bandwidth (status ACTIVE or SEAT_FOUND)
  const activelyRunningRadars = activeRadars.filter(
    (r) => r.status === 'ACTIVE' || r.status === 'SEAT_FOUND'
  );

  const currentTabRadars = activeTab === 'ACTIVE' ? activeRadars : historyRadars;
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

  const hasSavedDetails =
    hasAlertDetailsSaved ||
    Boolean(PhoneNotificationClient.getSavedPhone() || PhoneNotificationClient.getSavedEmail());

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      
      {/* Push Notification Banner (hidden once user has saved alert details or enabled/dismissed push) */}
      {pushStatus.supported &&
        (!pushStatus.subscribed || pushStatus.permission !== 'granted') &&
        !isPushBannerDismissed &&
        !hasSavedDetails && (
        <div className="bg-gradient-to-r from-blue-50 via-white to-blue-50 dark:from-blue-900/40 dark:via-slate-900 dark:to-blue-950/40 border border-blue-200 dark:border-blue-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg relative">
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
                onClick={persistBannerDismissed}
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

          {allShareableRadars.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const preferred =
                  displaySharedRadar ||
                  radars.find((r) => r.status === 'SEAT_FOUND') ||
                  activeRadars[0] ||
                  radars[0];
                if (preferred) setShareModalRadar(preferred);
              }}
              className="px-3.5 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 hover:text-emerald-200 text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
              title="Share current train availability link via WhatsApp (Meta WhatsApp integration)"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Share</span>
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

      {/* Notice Banner for Pause */}
      {pauseBannerNotice && (
        <div className="border rounded-2xl p-3.5 text-xs flex items-center justify-between shadow-sm animate-in fade-in duration-200 bg-amber-500/10 border-amber-500/30 text-amber-200">
          <div className="flex items-center space-x-2.5">
            <Pause className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{pauseBannerNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPauseBannerNotice(null)}
            className="p-1 cursor-pointer text-amber-400 hover:text-amber-200"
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
          {/* Shared Radar resolved from Universal Deep-Link */}
          {displaySharedRadar && (
            <RadarCard
              key={`shared-${displaySharedRadar.id}`}
              radar={displaySharedRadar}
              isHighlighted={true}
              isScanning={isLoadingSharedRadar}
              isSharedPreview={true}
              isTrackingShared={isTrackingSharedRadar}
              onTrackShared={onTrackSharedRadar ? () => onTrackSharedRadar(displaySharedRadar) : undefined}
              onDismissShared={onDismissSharedRadar}
              onViewTrains={() => setViewTrainsModalRadar(displaySharedRadar)}
              onTogglePause={() => {}}
              onStop={() => {}}
              onForceScan={() => {
                if (onRefreshSharedRadar) {
                  onRefreshSharedRadar(displaySharedRadar);
                } else {
                  handleForceScan(displaySharedRadar.id);
                }
              }}
              onDelete={() => {}}
              onShare={() => setShareModalRadar(displaySharedRadar)}
              onOpenAlertModal={onOpenAlertModal ? () => onOpenAlertModal(displaySharedRadar) : undefined}
            />
          )}

          {isLoadingSharedRadar && !displaySharedRadar && activeRadars.length === 0 ? (
            <div className="text-center py-16 bg-slate-900/60 border border-slate-800 rounded-3xl p-8 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center mx-auto text-blue-400">
                <RefreshCw className="w-6 h-6 animate-spin" />
              </div>
              <h3 className="text-base font-bold text-white">Loading Shared SeatScout Radar...</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Fetching live IRCTC berth availability and route status for this shared link.
              </p>
            </div>
          ) : activeRadars.length === 0 && !displaySharedRadar ? (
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
                onToggleSelect={() => handleToggleSelectOne(radar.id)}
                onViewTrains={() => setViewTrainsModalRadar(radar)}
                onTogglePause={() => handleTogglePause(radar)}
                onStop={() => handleStopRadar(radar.id)}
                onForceScan={() => handleForceScan(radar.id)}
                onDelete={() => handleDeleteRadar(radar.id)}
                onShare={() => setShareModalRadar(radar)}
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
            if (displaySharedRadar && viewTrainsModalRadar.id === displaySharedRadar.id && onRefreshSharedRadar) {
              onRefreshSharedRadar(displaySharedRadar);
            } else {
              handleForceScan(viewTrainsModalRadar.id);
            }
          }}
        />
      )}

      {/* Share via Meta WhatsApp Modal */}
      {shareModalRadar && (
        <ShareWhatsappModal
          radar={shareModalRadar}
          allRadars={allShareableRadars}
          onSelectRadar={(selected) => setShareModalRadar(selected)}
          onClose={() => setShareModalRadar(null)}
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
  isSharedPreview?: boolean;
  isTrackingShared?: boolean;
  onTrackShared?: () => void;
  onDismissShared?: () => void;
  onToggleSelect?: () => void;
  onViewTrains: () => void;
  onTogglePause: () => void;
  onStop: () => void;
  onForceScan: () => void;
  onDelete: () => void;
  onShare?: () => void;
  onOpenAlertModal?: () => void;
}

const RadarCard: React.FC<RadarCardProps> = ({
  radar,
  isHighlighted,
  isScanning,
  isSelected = false,
  isSharedPreview = false,
  isTrackingShared = false,
  onTrackShared,
  onDismissShared,
  onToggleSelect,
  onViewTrains,
  onTogglePause,
  onStop,
  onForceScan,
  onDelete,
  onShare,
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
          {/* Checkbox for batch select (hidden on cross-device shared preview) */}
          {!isSharedPreview && onToggleSelect && (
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

          {isSharedPreview && (
            <span className="px-2 py-0.5 rounded-md bg-blue-500/10 dark:bg-blue-500/15 border border-blue-500/35 text-blue-700 dark:text-blue-300 text-[10px] font-bold uppercase tracking-wider">
              Shared Link
            </span>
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

        {/* Status Message Line & Last 3 Query Run Times */}
        <div className="text-xs text-slate-400 font-mono bg-slate-950/40 rounded-xl px-3 py-2 border border-slate-800/80 space-y-1.5">
          <div className="flex items-center justify-between">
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

          {(() => {
            const recentTimes = (
              radar.recentCheckTimes && radar.recentCheckTimes.length > 0
                ? radar.recentCheckTimes
                : radar.lastCheckedAt
                ? [radar.lastCheckedAt]
                : []
            ).slice(0, 3);

            if (recentTimes.length === 0) return null;

            return (
              <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200 dark:border-slate-800/70 font-sans text-[11px] text-slate-400">
                <span className="text-slate-500 font-medium">Last {recentTimes.length} checks:</span>
                {recentTimes.map((iso, idx) => (
                  <span
                    key={`${iso}-${idx}`}
                    className={`px-2 py-0.5 rounded-md font-mono text-[10px] border ${
                      idx === 0
                        ? 'bg-blue-50 dark:bg-slate-800 border-blue-200 dark:border-slate-700 text-blue-800 dark:text-slate-100 font-semibold'
                        : 'bg-slate-100 dark:bg-slate-900 border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-400'
                    }`}
                  >
                    {new Date(iso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </span>
                ))}
              </div>
            );
          })()}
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

            {/* Share via WhatsApp */}
            {onShare && (
              <button
                type="button"
                onClick={onShare}
                className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 hover:text-emerald-200 font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm"
                title="Share current train availability link via WhatsApp"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Share</span>
              </button>
            )}
          </div>

          <div className="flex items-center space-x-2">
            {isSharedPreview ? (
              <>
                {onTrackShared && (
                  <button
                    type="button"
                    onClick={onTrackShared}
                    disabled={isTrackingShared}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center space-x-1.5 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>{isTrackingShared ? 'Saving...' : 'Track on This Device'}</span>
                  </button>
                )}
                {onDismissShared && (
                  <button
                    type="button"
                    onClick={onDismissShared}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-400 hover:text-white transition-colors cursor-pointer"
                    title="Close shared preview"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            ) : (
              <>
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
              </>
            )}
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
      const res = await RadarApiService.getRadarTrains(radar.id, {
        from: radar.fromCode,
        to: radar.toCode,
        date: radar.journeyDate,
        travelClass: radar.travelClass,
        quota: radar.quota
      });
      if (res.monitoredTrains && res.monitoredTrains.length > 0) {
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

function buildAvailabilityShareUrl(radar: ServerRadarJob): string {
  return buildSeatScoutShareLinks(radar).radarLink;
}

function formatShareDate(isoDate: string): string {
  try {
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return isoDate;
  }
}

function buildAvailabilityPreviewText(
  radar: ServerRadarJob,
  availabilityUrl: string,
  customNote: string
): string {
  const fromDisplay = getStationDisplayName(radar.fromCode, radar.fromName);
  const toDisplay = getStationDisplayName(radar.toCode, radar.toName);
  const fromLabel = fromDisplay !== radar.fromCode ? `${fromDisplay} (${radar.fromCode})` : radar.fromCode;
  const toLabel = toDisplay !== radar.toCode ? `${toDisplay} (${radar.toCode})` : radar.toCode;
  const classLabel = radar.travelClass === 'ANY' ? 'Any Class' : radar.travelClass;

  const headerTitle = radar.mode === 'TRAIN'
    ? `*SeatScout — ${radar.trainNumber || ''} ${radar.trainName || 'Train Alert'}*`.replace(/\s+/g, ' ').trim()
    : '*SeatScout — Live Route Seat Alert*';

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
        const detailLine = extras.length > 0
          ? `   ${t.statusText} (${t.seatsCount} ${seatWord}) | ${extras.join(' | ')}`
          : `   ${t.statusText} (${t.seatsCount} ${seatWord})`;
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

  const lines = [
    headerTitle,
    `Route: ${fromLabel} -> ${toLabel}`,
    `Date: ${formatShareDate(radar.journeyDate)} | Class: ${classLabel} | Quota: ${radar.quota}`,
    '',
    statusBlock
  ];

  if (customNote.trim()) {
    lines.push('', `Note: ${customNote.trim()}`);
  }

  lines.push(
    '',
    '*Live Radar & Availability:*',
    availabilityUrl,
    '',
    '*Book on IRCTC:*',
    'https://www.irctc.co.in/nget/train-search'
  );

  return lines.join('\n');
}

function buildDirectWhatsappHref(phone: string, text: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const cleanPhone = digits.length === 10 ? `91${digits}` : digits;
  if (cleanPhone.length >= 10) {
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

interface ShareWhatsappModalProps {
  radar: ServerRadarJob;
  allRadars: ServerRadarJob[];
  onSelectRadar: (radar: ServerRadarJob) => void;
  onClose: () => void;
}

const ShareWhatsappModal: React.FC<ShareWhatsappModalProps> = ({
  radar,
  allRadars,
  onSelectRadar,
  onClose
}) => {
  const [phone, setPhone] = useState<string>(() => PhoneNotificationClient.getSavedPhone() || '');
  const [customNote, setCustomNote] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [cardImageDataUrl, setCardImageDataUrl] = useState<string | null>(null);
  const [cardImageBlob, setCardImageBlob] = useState<Blob | null>(null);
  const [isGeneratingCard, setIsGeneratingCard] = useState<boolean>(true);
  const [copiedImage, setCopiedImage] = useState<boolean>(false);
  const [imageActionNotice, setImageActionNotice] = useState<string | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [metaStatus, setMetaStatus] = useState<{
    isConfigured: boolean;
    isLikelyRealToken: boolean;
    hasTemplate: boolean;
    verifiedPhonesCount: number;
  } | null>(null);
  const [sendResult, setSendResult] = useState<{
    success: boolean;
    deliveredViaMetaApi: boolean;
    messageId?: string;
    whatsappDirectUrl: string;
    error?: string;
    details?: string;
  } | null>(null);

  useEffect(() => {
    RadarApiService.getWhatsappStatus().then(setMetaStatus).catch(() => {});
  }, []);

  useEffect(() => {
    setSendResult(null);
    setImageActionNotice(null);
  }, [radar.id]);

  // Generate dynamic SeatScout + Radar Share Card PNG & Blob whenever radar or note changes
  useEffect(() => {
    let cancelled = false;
    setIsGeneratingCard(true);
    const timer = setTimeout(() => {
      Promise.all([
        renderRadarShareImageDataUrl(radar, customNote),
        renderRadarShareImageBlob(radar, customNote)
      ])
        .then(([url, blob]) => {
          if (!cancelled) {
            setCardImageDataUrl(url);
            setCardImageBlob(blob);
            setIsGeneratingCard(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsGeneratingCard(false);
        });
    }, 80);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [radar, customNote]);

  const availabilityUrl = buildAvailabilityShareUrl(radar);
  const previewMessage = buildAvailabilityPreviewText(radar, availabilityUrl, customNote);
  const instantWhatsappUrl = buildDirectWhatsappHref(phone, previewMessage);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(availabilityUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      console.warn('Clipboard copy failed:', err);
    }
  };

  const triggerPngDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `seatscout-${radar.fromCode}-${radar.toCode}-${radar.journeyDate}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadCardImage = async () => {
    try {
      const blob = cardImageBlob || (await renderRadarShareImageBlob(radar, customNote));
      triggerPngDownload(blob);
      setImageActionNotice('SeatScout radar image downloaded! Attach it in WhatsApp along with the alert.');
    } catch {
      setImageActionNotice('Could not download image. Try copying or opening WhatsApp directly.');
    }
  };

  const handleCopyCardImage = async () => {
    try {
      const blobPromise = cardImageBlob
        ? Promise.resolve(cardImageBlob)
        : renderRadarShareImageBlob(radar, customNote);

      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const blob = await blobPromise;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImage(true);
        setImageActionNotice('SeatScout radar image copied! Paste (Ctrl+V) right into any WhatsApp chat.');
        setTimeout(() => setCopiedImage(false), 3000);
      } else {
        await handleDownloadCardImage();
      }
    } catch {
      await handleDownloadCardImage();
    }
  };

  const handleShareImageAndText = async () => {
    try {
      const blob = cardImageBlob || (await renderRadarShareImageBlob(radar, customNote));
      const file = new File(
        [blob],
        `seatscout-${radar.fromCode}-${radar.toCode}-${radar.journeyDate}.png`,
        { type: 'image/png' }
      );
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `SeatScout · ${radar.fromCode} -> ${radar.toCode}`,
          text: previewMessage
        });
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }

    // Desktop fallback: copy pre-rendered PNG blob immediately (keeping user gesture) & open WhatsApp
    let copied = false;
    try {
      const blob = cardImageBlob || (await renderRadarShareImageBlob(radar, customNote));
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        copied = true;
        setCopiedImage(true);
        setImageActionNotice('Image copied to clipboard and WhatsApp opened — press Ctrl+V in chat to attach the card.');
        setTimeout(() => setCopiedImage(false), 4000);
      }
    } catch {
      copied = false;
    }

    if (!copied && cardImageBlob) {
      triggerPngDownload(cardImageBlob);
      setImageActionNotice('Image saved as PNG and WhatsApp opened — attach the downloaded image or wait 2s for the link preview card.');
    }

    window.open(instantWhatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSendViaMetaWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setSendResult(null);
    try {
      const res = await RadarApiService.shareRadarViaWhatsapp(radar.id, {
        phone: phone.trim() || undefined,
        availabilityUrl,
        customNote: customNote.trim() || undefined
      });
      setSendResult({
        success: res.success,
        deliveredViaMetaApi: res.deliveredViaMetaApi,
        messageId: res.messageId,
        whatsappDirectUrl: res.whatsappDirectUrl || instantWhatsappUrl,
        error: res.error,
        details: res.details
      });
    } catch (err: any) {
      setSendResult({
        success: false,
        deliveredViaMetaApi: false,
        whatsappDirectUrl: instantWhatsappUrl,
        error: err?.message || 'Unable to send via Meta WhatsApp API'
      });
    } finally {
      setIsSending(false);
    }
  };

  const fromName = getStationDisplayName(radar.fromCode, radar.fromName);
  const toName = getStationDisplayName(radar.toCode, radar.toName);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center space-x-2">
                <span>Share Availability via WhatsApp</span>
              </h2>
              <div className="flex items-center space-x-2 mt-0.5">
                {metaStatus?.isConfigured && metaStatus.isLikelyRealToken ? (
                  <span className="text-[11px] font-bold text-emerald-400">
                    Meta WhatsApp Cloud API Ready
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    SeatScout Share Card & Direct WhatsApp Ready
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close share modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSendViaMetaWhatsapp} className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Radar Selector when multiple radars exist */}
          {allRadars.length > 1 && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Select Train / Route Radar to Share
              </label>
              <select
                value={radar.id}
                onChange={(e) => {
                  const found = allRadars.find((r) => r.id === e.target.value);
                  if (found) onSelectRadar(found);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
              >
                {allRadars.map((r) => {
                  const title = r.mode === 'ROUTE'
                    ? `Route: ${r.fromCode} -> ${r.toCode}`
                    : `${r.trainNumber} ${r.trainName}`;
                  return (
                    <option key={r.id} value={r.id}>
                      {title} ({r.journeyDate} · {r.travelClass}/{r.quota}) — {r.status}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* SeatScout Branded Radar Share Image Card */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                <span>SeatScout Radar Image Card (Included on Share)</span>
              </label>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                1200 x 630 PNG
              </span>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-slate-700/70 bg-[#030816] aspect-[1200/630] shadow-lg">
              {cardImageDataUrl ? (
                <img
                  src={cardImageDataUrl}
                  alt={`SeatScout Radar Card for ${fromName} to ${toName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover block"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center space-y-2 bg-gradient-to-br from-[#030816] to-[#0a1a3a]">
                  <RefreshCw className={`w-5 h-5 text-blue-400 ${isGeneratingCard ? 'animate-spin' : ''}`} />
                  <span className="text-xs font-semibold text-slate-300">
                    Rendering SeatScout radar card...
                  </span>
                </div>
              )}
            </div>

            {/* Image Share / Copy / Download Controls */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleShareImageAndText}
                className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white-always font-bold text-[11px] flex items-center justify-center space-x-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Share Image</span>
              </button>

              <button
                type="button"
                onClick={handleCopyCardImage}
                className={`px-3 py-2 rounded-xl border font-bold text-[11px] flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                  copiedImage
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-800 hover:bg-slate-750 border-slate-700 text-slate-200'
                }`}
              >
                {copiedImage ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{copiedImage ? 'Image Copied' : 'Copy Image'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCardImage}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-200 font-bold text-[11px] flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Save PNG</span>
              </button>
            </div>

            {imageActionNotice && (
              <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium px-1">
                {imageActionNotice}
              </p>
            )}
          </div>

          {/* Live Availability Link + Copy */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Live Radar Link (Includes Image Preview)
            </label>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={availabilityUrl}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shrink-0 ${
                  copiedLink
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-800 hover:bg-slate-750 border-slate-700 text-slate-200'
                }`}
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          {/* Recipient Phone & Optional Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Recipient WhatsApp Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210 (optional)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Custom Note (Optional)
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="e.g. Grab 2 lower berths!"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Live Message Preview */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              WhatsApp Message Preview
            </label>
            <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 font-sans whitespace-pre-wrap break-words max-h-36 overflow-y-auto leading-relaxed">
              {previewMessage}
            </pre>
          </div>

          {/* Delivery Result Feedback */}
          {sendResult && (
            <div className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
              sendResult.deliveredViaMetaApi
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
            }`}>
              <div className="flex items-start space-x-2">
                {sendResult.deliveredViaMetaApi ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 flex-1">
                  <div className="font-bold">
                    {sendResult.deliveredViaMetaApi
                      ? 'Sent directly via Meta WhatsApp Cloud API!'
                      : 'Meta Cloud API could not deliver directly — use the WhatsApp share link below:'}
                  </div>
                  {sendResult.messageId && (
                    <div className="text-[11px] text-emerald-300/90 font-mono">
                      Message ID: {sendResult.messageId}
                    </div>
                  )}
                  {(sendResult.details || sendResult.error) && (
                    <div className="text-[11px] opacity-90">
                      {sendResult.details || sendResult.error}
                    </div>
                  )}
                </div>
              </div>

              <a
                href={sendResult.whatsappDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (cardImageBlob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                    navigator.clipboard.write([new ClipboardItem({ 'image/png': cardImageBlob })]).catch(() => {});
                  }
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Open in WhatsApp</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
            <a
              href={instantWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (cardImageBlob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                  navigator.clipboard.write([new ClipboardItem({ 'image/png': cardImageBlob })]).catch(() => {});
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-emerald-300 font-bold text-xs flex items-center space-x-1.5 transition-all"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Open WhatsApp App</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
              >
                Close
              </button>

              <button
                type="submit"
                disabled={isSending}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-all shadow-md shadow-emerald-950/40 cursor-pointer disabled:opacity-50"
              >
                {isSending ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{isSending ? 'Sending...' : 'Send via Meta WhatsApp'}</span>
              </button>
            </div>
          </div>
        </form>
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
