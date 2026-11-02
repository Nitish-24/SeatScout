import React, { useState, useEffect, useCallback, useId } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  ReferenceLine
} from 'recharts';
import {
  Activity,
  Zap,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Wifi,
  WifiOff,
  ChevronDown,
  ChevronUp,
  Info,
  Server,
  Sparkles
} from 'lucide-react';
import { MetricChartPoint, RadarMetricsResponse } from '../types';
import { RadarApiService } from '../services/radarApiService';

interface RadarMetricsChartProps {
  activeRadarsCount?: number;
}

export const RadarMetricsChart: React.FC<RadarMetricsChartProps> = ({ activeRadarsCount = 0 }) => {
  const [timeframe, setTimeframe] = useState<'30m' | '1h' | '6h' | '24h'>('24h');
  const [metricView, setMetricView] = useState<'ALL' | 'LATENCY' | 'SUCCESS'>('ALL');
  const [data, setData] = useState<RadarMetricsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPinging, setIsPinging] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [isInsightsOpen, setIsInsightsOpen] = useState<boolean>(false);
  const [pingFeedback, setPingFeedback] = useState<string | null>(null);

  // Unique IDs for SVG gradient fills
  const successGradientId = useId();
  const latencyGradientId = useId();

  const fetchMetrics = useCallback(async (selectedTimeframe = timeframe, silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await RadarApiService.getMetrics(selectedTimeframe);
      setData(res);
      setLastRefreshedAt(new Date());
    } catch (err) {
      console.error('[RadarMetrics] Error fetching telemetry metrics:', err);
    } finally {
      setIsLoading(false);
    }
  }, [timeframe]);

  useEffect(() => {
    fetchMetrics(timeframe);
  }, [timeframe, fetchMetrics]);

  // Periodic polling when auto-refresh is active
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchMetrics(timeframe, true);
    }, 8000); // 8s live refresh
    return () => clearInterval(interval);
  }, [autoRefresh, timeframe, fetchMetrics]);

  // Trigger manual probe
  const handleTriggerDiagnosticPing = async () => {
    if (isPinging) return;
    setIsPinging(true);
    setPingFeedback(null);
    try {
      const res = await RadarApiService.pingTest();
      setPingFeedback(
        res.success
          ? `🟢 Gateway ping successful: ${res.latencyMs}ms roundtrip response`
          : `⚠️ Gateway ping timed out (${res.latencyMs}ms)`
      );
      // Immediately refresh chart with new data point
      await fetchMetrics(timeframe, true);
      setTimeout(() => setPingFeedback(null), 4000);
    } catch (err: any) {
      setPingFeedback(`❌ Diagnostic ping failed: ${err?.message || 'Server error'}`);
    } finally {
      setIsPinging(false);
    }
  };

  const points = data?.points || [];
  const summary = data?.summary;

  // Custom Recharts Tooltip
  const renderCustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const point: MetricChartPoint = payload[0].payload;
      const isLatencyWarning = point.latencyMs > 600;
      const isFailure = point.successRate < 90;

      return (
        <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/80 rounded-2xl p-3.5 shadow-2xl text-xs space-y-2 min-w-[210px]">
          <div className="border-b border-slate-800 pb-1.5 flex items-center justify-between">
            <span className="font-extrabold text-white text-xs">{point.timeLabel}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                point.status === 'OPTIMAL'
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : point.status === 'DEGRADED'
                  ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
              }`}
            >
              {point.status}
            </span>
          </div>

          <div className="space-y-1.5 pt-0.5 font-medium">
            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                <span>Success Rate:</span>
              </span>
              <strong className={point.successRate >= 95 ? 'text-emerald-400' : 'text-amber-400'}>
                {point.successRate}%
              </strong>
            </div>

            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                <span>Ping Latency:</span>
              </span>
              <strong className={isLatencyWarning ? 'text-amber-400' : 'text-sky-300'}>
                {point.latencyMs} ms
              </strong>
            </div>

            {point.totalPings > 1 && (
              <div className="flex items-center justify-between text-slate-400 text-[11px]">
                <span>Sampled Checks:</span>
                <span className="text-slate-300">{point.totalPings} pings</span>
              </div>
            )}
          </div>

          {(isLatencyWarning || isFailure) && (
            <div className="pt-1.5 border-t border-slate-800 text-[10px] text-amber-300/90 flex items-start space-x-1">
              <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {isFailure
                  ? 'Upstream timeouts detected (possible PRS maintenance window).'
                  : 'Elevated latency detected (high IRCTC traffic or route congestion).'}
              </span>
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800/90 rounded-3xl p-5 sm:p-6 shadow-xl space-y-6 transition-all">
      {/* Header & Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight flex items-center space-x-2">
                <span>Radar Gateway Telemetry</span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-bold">
                  Live IRCTC Monitoring
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Visualizes ping response latency & success rate over time to detect PRS bottlenecks and downtime.
              </p>
            </div>
          </div>
        </div>

        {/* Right Action Tools: Timeframe & Diagnostic Ping */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Diagnostic Test Ping Button */}
          <button
            type="button"
            onClick={handleTriggerDiagnosticPing}
            disabled={isPinging}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-200 text-xs font-bold flex items-center space-x-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50 active:scale-95"
            title="Probe the IRCTC PRS Gateway now to measure round-trip latency"
          >
            <Zap className={`w-3.5 h-3.5 text-amber-400 ${isPinging ? 'animate-bounce' : ''}`} />
            <span>{isPinging ? 'Pinging Gateway...' : 'Test Ping Now'}</span>
          </button>

          {/* Timeframe Selector Pill Group */}
          <div className="flex items-center bg-slate-950/80 border border-slate-800 rounded-xl p-1 text-xs">
            {(['30m', '1h', '6h', '24h'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  timeframe === tf
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf === '30m' ? '30m (Live)' : tf === '1h' ? '1h' : tf === '6h' ? '6h' : '24h'}
              </button>
            ))}
          </div>

          {/* Live Auto-Refresh Toggle */}
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`p-1.5 rounded-xl border text-xs flex items-center space-x-1 transition-all cursor-pointer ${
              autoRefresh
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
            title={autoRefresh ? 'Live refresh active (updates every 8s)' : 'Auto refresh paused'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
          </button>
        </div>
      </div>

      {/* Ping Feedback Banner if triggered */}
      {pingFeedback && (
        <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-3 text-xs font-semibold text-slate-200 flex items-center justify-between shadow-md animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center space-x-2">
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{pingFeedback}</span>
          </div>
          <span className="text-[10px] text-slate-500">Updated telemetry</span>
        </div>
      )}

      {/* Health & Bottleneck Status Banner */}
      {summary && (
        <div
          className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs transition-all ${
            summary.systemStatus === 'DOWNTIME'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              : summary.systemStatus === 'DEGRADED'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
          }`}
        >
          <div className="flex items-start space-x-3">
            <div
              className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                summary.systemStatus === 'DOWNTIME'
                  ? 'bg-rose-500/20 text-rose-400'
                  : summary.systemStatus === 'DEGRADED'
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-emerald-500/20 text-emerald-400'
              }`}
            >
              {summary.systemStatus === 'DOWNTIME' ? (
                <WifiOff className="w-4 h-4" />
              ) : summary.systemStatus === 'DEGRADED' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <div>
              <div className="font-extrabold flex items-center space-x-2">
                <span>
                  {summary.systemStatus === 'DOWNTIME'
                    ? 'IRCTC PRS Downtime Detected'
                    : summary.systemStatus === 'DEGRADED'
                    ? 'Network Latency Bottleneck Detected'
                    : 'IRCTC PRS Gateway Operational'}
                </span>
                <span className="text-[10px] opacity-80 font-normal">
                  (Avg: {summary.averageLatencyMs}ms · Success: {summary.successRate}%)
                </span>
              </div>
              <p className="text-[11px] opacity-85 mt-0.5 leading-relaxed">
                {summary.statusMessage}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsInsightsOpen(!isInsightsOpen)}
            className="text-[11px] font-bold underline hover:opacity-80 flex items-center space-x-1 cursor-pointer shrink-0"
          >
            <span>{isInsightsOpen ? 'Hide IRCTC Schedule' : 'IRCTC Maintenance Hours'}</span>
            {isInsightsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      {/* IRCTC Routine Maintenance & Tatkal Info Drawer */}
      {isInsightsOpen && (
        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 text-xs text-slate-300 space-y-2.5 animate-in fade-in duration-150">
          <div className="flex items-center space-x-2 text-white font-bold text-xs">
            <Info className="w-4 h-4 text-blue-400" />
            <span>IRCTC Routine Gateway Downtime & High-Traffic Bottleneck Hours</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800 space-y-1">
              <span className="text-[11px] font-extrabold text-amber-400 block">🌙 Nightly PRS Downtime</span>
              <p className="text-[11px] text-slate-400">
                23:45 to 00:30 IST. IRCTC shuts down passenger reservation systems for nightly batch jobs. Radars apply adaptive backoff and auto-resume at 00:35.
              </p>
            </div>
            <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800 space-y-1">
              <span className="text-[11px] font-extrabold text-blue-400 block">⚡ Tatkal Rush Windows</span>
              <p className="text-[11px] text-slate-400">
                10:00 - 10:15 AM (AC) & 11:00 - 11:15 AM (Non-AC). High server load causes expected 400-800ms response latency spikes.
              </p>
            </div>
            <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800 space-y-1">
              <span className="text-[11px] font-extrabold text-emerald-400 block">🛡️ Adaptive Auto-Backoff</span>
              <p className="text-[11px] text-slate-400">
                Radar intelligently throttles request frequencies during upstream PRS delays to conserve bandwidth and prevent IP blocks.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Metric Stat Cards Grid */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Stat 1: Success Rate */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span className="font-semibold flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Success Rate</span>
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
                {summary.totalPings} checks
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white">
              {summary.successRate}%
            </div>
            <div className="text-[10px] text-slate-400 flex items-center space-x-1">
              <span className={summary.successRate >= 95 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                {summary.successRate >= 98 ? 'Optimal (Zero Drops)' : summary.successRate >= 90 ? 'Stable' : 'Elevated Retries'}
              </span>
            </div>
          </div>

          {/* Stat 2: Avg Ping Latency */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span className="font-semibold flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                <span>Avg Latency</span>
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
                min {summary.minLatencyMs}ms
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white flex items-baseline space-x-1">
              <span>{summary.averageLatencyMs}</span>
              <span className="text-xs font-semibold text-slate-400">ms</span>
            </div>
            <div className="text-[10px] text-slate-400">
              <span className={summary.averageLatencyMs < 400 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                {summary.averageLatencyMs < 300 ? 'Fast PRS Route' : summary.averageLatencyMs < 600 ? 'Normal Traffic' : 'High Gateway Load'}
              </span>
            </div>
          </div>

          {/* Stat 3: 95th Percentile Tail Latency */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span className="font-semibold flex items-center space-x-1.5">
                <Clock className="w-3 h-3 text-indigo-400" />
                <span>P95 Tail Latency</span>
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
                max {summary.maxLatencyMs}ms
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white flex items-baseline space-x-1">
              <span>{summary.p95LatencyMs}</span>
              <span className="text-xs font-semibold text-slate-400">ms</span>
            </div>
            <div className="text-[10px] text-slate-400">
              <span>95% of checks resolve within this delay</span>
            </div>
          </div>

          {/* Stat 4: Active Radars & Monitored Status */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-1 relative overflow-hidden">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span className="font-semibold flex items-center space-x-1.5">
                <Server className="w-3 h-3 text-blue-400" />
                <span>Monitored Jobs</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-bold">
                24/7 Active
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white">
              {activeRadarsCount} <span className="text-xs font-medium text-slate-400">active radar{activeRadarsCount !== 1 ? 's' : ''}</span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              {summary.lastCheckedAt ? `Last ping: ${new Date(summary.lastCheckedAt).toLocaleTimeString()}` : 'Backend worker running'}
            </div>
          </div>
        </div>
      )}

      {/* Metric Line Chart View Filters */}
      <div className="flex items-center justify-between pt-1 text-xs">
        <div className="flex items-center space-x-2">
          <span className="text-slate-400 font-semibold hidden sm:inline-block">Chart Metrics:</span>
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setMetricView('ALL')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                metricView === 'ALL'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Combined (Dual Axis)
            </button>
            <button
              type="button"
              onClick={() => setMetricView('LATENCY')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                metricView === 'LATENCY'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Ping Latency (ms)
            </button>
            <button
              type="button"
              onClick={() => setMetricView('SUCCESS')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                metricView === 'SUCCESS'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Success Rate (%)
            </button>
          </div>
        </div>

        <div className="text-[11px] text-slate-400 flex items-center space-x-1.5 font-medium">
          <Clock className="w-3 h-3 text-slate-500" />
          <span>Synced at {lastRefreshedAt.toLocaleTimeString()}</span>
        </div>
      </div>

      {/* The Recharts Line Chart Container */}
      <div className="w-full h-72 sm:h-80 bg-slate-950/60 border border-slate-800/80 rounded-2xl p-2 sm:p-4 relative">
        {isLoading && points.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center space-y-2 text-slate-400 bg-slate-950/70 backdrop-blur-sm rounded-2xl z-10">
            <RefreshCw className="w-6 h-6 animate-spin text-blue-500" />
            <span className="text-xs font-semibold">Loading radar ping telemetry...</span>
          </div>
        ) : points.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center space-y-2 text-slate-400">
            <Activity className="w-8 h-8 text-slate-600" />
            <span className="text-xs font-semibold">No ping telemetry available yet</span>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={points}
              margin={{ top: 12, right: 16, left: -10, bottom: 0 }}
            >
              <defs>
                <linearGradient id={successGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id={latencyGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />

              <XAxis
                dataKey="timeLabel"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#334155' }}
              />

              {/* Left Y-Axis: Success Rate % */}
              {(metricView === 'ALL' || metricView === 'SUCCESS') && (
                <YAxis
                  yAxisId="left"
                  domain={[0, 100]}
                  stroke="#10b981"
                  orientation="left"
                  tick={{ fill: '#10b981', fontSize: 11 }}
                  tickFormatter={(val) => `${val}%`}
                  tickLine={false}
                  axisLine={{ stroke: '#1e293b' }}
                />
              )}

              {/* Right Y-Axis: Latency (ms) */}
              {(metricView === 'ALL' || metricView === 'LATENCY') && (
                <YAxis
                  yAxisId={metricView === 'LATENCY' ? 'left' : 'right'}
                  orientation={metricView === 'LATENCY' ? 'left' : 'right'}
                  domain={[0, 'auto']}
                  stroke="#38bdf8"
                  tick={{ fill: '#38bdf8', fontSize: 11 }}
                  tickFormatter={(val) => `${val}ms`}
                  tickLine={false}
                  axisLine={{ stroke: '#1e293b' }}
                />
              )}

              <Tooltip content={renderCustomTooltip} />

              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: 10, fontSize: 12 }}
                iconType="circle"
              />

              {/* Reference Lines for Bottlenecks & Critical Downtime Thresholds */}
              {(metricView === 'ALL' || metricView === 'LATENCY') && (
                <ReferenceLine
                  yAxisId={metricView === 'LATENCY' ? 'left' : 'right'}
                  y={600}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Latency Bottleneck Threshold (600ms)',
                    fill: '#f59e0b',
                    fontSize: 10,
                    position: 'insideTopLeft'
                  }}
                />
              )}

              {(metricView === 'ALL' || metricView === 'SUCCESS') && (
                <ReferenceLine
                  yAxisId="left"
                  y={90}
                  stroke="#ef4444"
                  strokeDasharray="3 3"
                  label={{
                    value: 'Warning (90% Success)',
                    fill: '#ef4444',
                    fontSize: 10,
                    position: 'insideBottomRight'
                  }}
                />
              )}

              {/* Success Rate Line & Area Fill */}
              {(metricView === 'ALL' || metricView === 'SUCCESS') && (
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="successRate"
                  name="Success Rate (%)"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill={`url(#${successGradientId})`}
                  dot={{ r: 2.5, fill: '#10b981', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: '#10b981', stroke: '#022c22', strokeWidth: 2 }}
                />
              )}

              {/* Ping Latency Line */}
              {(metricView === 'ALL' || metricView === 'LATENCY') && (
                <Line
                  yAxisId={metricView === 'LATENCY' ? 'left' : 'right'}
                  type="monotone"
                  dataKey="latencyMs"
                  name="Ping Latency (ms)"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#38bdf8', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: '#38bdf8', stroke: '#082f49', strokeWidth: 2 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Chart Footer Legend / Legend Annotations */}
      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-y-2 border-t border-slate-800/80 pt-3">
        <div className="flex items-center space-x-4 flex-wrap gap-y-1">
          <span className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span className="text-slate-300 font-semibold">Success Rate:</span>
            <span>% of successful PRS IRCTC responses without drops</span>
          </span>
          <span className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
            <span className="text-slate-300 font-semibold">Ping Latency:</span>
            <span>Upstream query roundtrip duration in ms</span>
          </span>
        </div>
        <div className="flex items-center space-x-1 text-slate-500">
          <Sparkles className="w-3 h-3 text-blue-400" />
          <span>Real-time PRS Telemetry</span>
        </div>
      </div>
    </div>
  );
};
