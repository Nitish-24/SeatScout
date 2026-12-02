import React from 'react';
import { Radio, Volume2, VolumeX, History, HelpCircle, Search, Sun, Moon, Bell, MessageCircle } from 'lucide-react';
import { NotificationSettings } from '../types';
import { isInIframe } from '../utils/audioAlert';

interface SimpleHeaderProps {
  currentScreen: 'create' | 'monitoring' | 'history' | 'how_it_works';
  onNavigate: (screen: 'create' | 'monitoring' | 'history' | 'how_it_works') => void;
  activeWatchCount: number;
  settings: NotificationSettings;
  onToggleSound: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenPhoneModal?: () => void;
  isPhoneVerified?: boolean;
  onRequestNotificationPermission?: () => void;
  notificationPermission?: NotificationPermission;
}

export const SimpleHeader: React.FC<SimpleHeaderProps> = ({
  currentScreen,
  onNavigate,
  activeWatchCount,
  settings,
  onToggleSound,
  theme,
  onToggleTheme,
  onOpenPhoneModal,
  isPhoneVerified,
  onRequestNotificationPermission,
  notificationPermission
}) => {
  const isDark = theme === 'dark';
  const canPromptPush =
    Boolean(onRequestNotificationPermission) &&
    notificationPermission === 'default' &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    window.isSecureContext &&
    !isInIframe();

  return (
    <header className="border-b border-blue-100 dark:border-white/[0.08] bg-white/90 dark:bg-[#090b10]/85 backdrop-blur-xl sticky top-0 z-40 transition-colors duration-200">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
        
        {/* Brand Logo */}
        <button
          onClick={() => onNavigate('create')}
          className="flex items-center space-x-2.5 focus:outline-none group text-left cursor-pointer shrink-0"
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-700 via-blue-600 to-sky-500 flex items-center justify-center shadow-sm shadow-sky-500/25 group-hover:scale-105 transition-transform">
            <Radio className="w-4 h-4 text-white stroke-[2.5]" />
          </div>
          <span className="font-extrabold tracking-tight text-slate-900 dark:text-white text-base whitespace-nowrap shrink-0">
            SeatScout
          </span>
        </button>

        {/* Screen Switcher Nav */}
        <nav className="flex items-center space-x-1 sm:space-x-1.5">
          <button
            onClick={() => onNavigate('create')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              currentScreen === 'create'
                ? 'bg-blue-600 text-white font-bold shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </button>

          <button
            onClick={() => onNavigate('monitoring')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              currentScreen === 'monitoring'
                ? 'bg-blue-50 dark:bg-sky-500/15 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-sky-400/30 font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Radio className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            <span>Radar</span>
            {activeWatchCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-blue-600 dark:bg-sky-500 text-white text-[10px] font-mono font-bold tabular-nums">
                {activeWatchCount}
              </span>
            )}
          </button>

          <button
            onClick={() => onNavigate('history')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer ${
              currentScreen === 'history'
                ? 'bg-blue-100 dark:bg-sky-500/15 text-blue-900 dark:text-sky-300 font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden md:inline">History</span>
          </button>

          <button
            onClick={() => onNavigate('how_it_works')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer ${
              currentScreen === 'how_it_works'
                ? 'bg-blue-100 dark:bg-sky-500/15 text-blue-900 dark:text-sky-300 font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Guide</span>
          </button>
        </nav>

        {/* Right Tools: Alerts + Push + Theme + Audio */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
          {onOpenPhoneModal && (
            <button
              onClick={onOpenPhoneModal}
              title="Configure WhatsApp & Email alerts"
              className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPhoneVerified
                  ? 'bg-emerald-50 dark:bg-sky-500/12 border-emerald-300 dark:border-sky-400/35 text-emerald-700 dark:text-sky-300 hover:bg-emerald-100 dark:hover:bg-sky-500/20'
                  : 'bg-slate-50 dark:bg-[#141926] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-sky-400" />
              <span className="hidden sm:inline">{isPhoneVerified ? 'Alerts On' : 'Alerts'}</span>
            </button>
          )}

          {canPromptPush && (
            <button
              onClick={onRequestNotificationPermission}
              title="Enable browser desktop notifications"
              className="hidden lg:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Push</span>
            </button>
          )}

          {/* THEME TOGGLE BUTTON */}
          <button
            onClick={onToggleTheme}
            type="button"
            id="theme-toggle-btn"
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer select-none ${
              isDark
                ? 'bg-[#141926] hover:bg-[#1b2234] text-amber-300 border-white/10 hover:border-sky-400/40'
                : 'bg-white hover:bg-blue-50 text-blue-700 border-blue-200 shadow-sm shadow-blue-500/10 hover:border-blue-300'
            }`}
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-amber-300 transition-transform hover:rotate-45" />
                <span className="hidden sm:inline font-semibold text-slate-100 text-[11px]">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-blue-700 transition-transform hover:-rotate-12" />
                <span className="hidden sm:inline font-semibold text-blue-800 text-[11px]">Dark</span>
              </>
            )}
          </button>

          {/* Audio Mute / Sound toggle */}
          <button
            onClick={onToggleSound}
            title={settings.soundEnabled ? 'Audio alerts ON' : 'Audio alerts MUTED'}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              settings.soundEnabled
                ? 'border-blue-200 dark:border-white/10 bg-blue-50 dark:bg-[#141926] text-blue-700 dark:text-sky-400 hover:border-blue-400 dark:hover:border-sky-400/40'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#141926] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
            }`}
          >
            {settings.soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

        </div>

      </div>
    </header>
  );
};
