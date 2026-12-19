import { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  ChevronDown,
  ChevronUp,
  Cpu,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Wifi,
} from 'lucide-react';
import {
  StreamConnectionState,
  TelemetrySnapshot,
} from '../types/dispatch';

interface TelemetryPanelProps {
  snapshot: TelemetrySnapshot | null;
  connectionState: StreamConnectionState;
  paused: boolean;
  wsRttMs: number | null;
  rttHistory: number[];
  error: string | null;
  activeUrl: string;
  customWsUrl: string;
  onChangeCustomWsUrl: (url: string) => void;
  onTogglePause: () => void;
  onChangeInterval: (ms: 1000 | 2000 | 5000) => void;
  onPingPeer: (peerId: string) => void;
  onReconnect: () => void;
}

function Sparkline({
  data,
  stroke = '#10B981',
  max,
  height = 28,
}: {
  data: number[];
  stroke?: string;
  max?: number;
  height?: number;
}) {
  const width = 120;
  if (data.length < 2) {
    return (
      <div
        className="w-full rounded bg-tactical-bg/60 border border-tactical-border/60"
        style={{ height }}
        aria-hidden="true"
      />
    );
  }
  const peak = max ?? Math.max(...data, 1);
  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const clamped = Math.max(0, Math.min(val, peak));
      const y = height - 3 - (clamped / peak) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}

function formatUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${sec % 60}s`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return d.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function TelemetryPanel({
  snapshot,
  connectionState,
  paused,
  wsRttMs,
  rttHistory,
  error,
  activeUrl,
  customWsUrl,
  onChangeCustomWsUrl,
  onTogglePause,
  onChangeInterval,
  onPingPeer,
  onReconnect,
}: TelemetryPanelProps) {
  const [showEvents, setShowEvents] = useState(false);
  const [showEndpointInput, setShowEndpointInput] = useState(false);

  const stateStyle: Record<StreamConnectionState, { label: string; color: string }> = {
    streaming: { label: 'STREAMING', color: 'text-emerald-400 border-tactical-accent/40 bg-tactical-accent/10' },
    connecting: { label: 'CONNECTING', color: 'text-tactical-cyan border-tactical-cyan/40 bg-tactical-cyan/10' },
    reconnecting: { label: 'RECONNECTING', color: 'text-tactical-amber border-tactical-amber/40 bg-tactical-amber/10' },
    paused: { label: 'PAUSED', color: 'text-slate-300 border-tactical-border bg-tactical-elevated' },
    offline: { label: 'OFFLINE', color: 'text-rose-400 border-tactical-danger/40 bg-tactical-danger/10' },
  };

  const currentBadge = stateStyle[connectionState];
  const battery = snapshot?.battery;
  const batteryIcon = battery?.charging ? (
    <BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
  ) : battery && battery.levelPct !== null && battery.levelPct < 25 ? (
    <BatteryLow className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
  ) : (
    <BatteryFull className="w-4 h-4 text-tactical-cyan shrink-0" aria-hidden="true" />
  );

  return (
    <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
      {/* Header & stream controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-tactical-cyan shrink-0" aria-hidden="true" />
            <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-cyan whitespace-nowrap">
              Live Telemetry Stream
            </h2>
          </div>

          <span
            className={`px-2 py-0.5 rounded border text-[11px] font-mono whitespace-nowrap ${currentBadge.color}`}
          >
            {currentBadge.label}
          </span>

          {snapshot && (
            <span className="text-xs font-mono text-tactical-muted tabular-nums whitespace-nowrap">
              {snapshot.host.connectedClients} {snapshot.host.connectedClients === 1 ? 'client' : 'clients'}
              {' · '}
              Up {formatUptime(snapshot.host.uptimeSec)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div
            className="inline-flex rounded-md border border-tactical-border bg-tactical-surface p-0.5"
            role="group"
            aria-label="Stream refresh interval"
          >
            {([1000, 2000, 5000] as const).map((ms) => {
              const selected = (snapshot?.intervalMs || 2000) === ms;
              return (
                <button
                  key={ms}
                  type="button"
                  onClick={() => onChangeInterval(ms)}
                  className={`px-2 py-1 rounded text-[11px] font-mono transition tabular-nums ${
                    selected
                      ? 'bg-tactical-elevated text-white'
                      : 'text-tactical-muted hover:text-slate-200'
                  }`}
                >
                  {ms / 1000}s
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-200 hover:border-tactical-border-hover transition whitespace-nowrap"
          >
            {paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEndpointInput((v) => !v)}
            className="px-2.5 py-1.5 rounded-md border border-tactical-border bg-tactical-surface text-xs font-mono text-tactical-muted hover:text-tactical-cyan hover:border-tactical-border-hover transition whitespace-nowrap"
          >
            Endpoint
          </button>

          <button
            type="button"
            onClick={onReconnect}
            className="p-1.5 rounded-md border border-tactical-border bg-tactical-surface text-tactical-muted hover:text-white hover:border-tactical-border-hover transition"
            title="Reconnect WebSocket stream"
            aria-label="Reconnect WebSocket stream"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Optional custom WebSocket endpoint config */}
      {showEndpointInput && (
        <div className="rounded-lg border border-tactical-border bg-tactical-surface p-3 flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="ws-endpoint" className="block text-[11px] font-mono text-tactical-muted mb-1">
              WebSocket URL (leave blank for built-in /ws/telemetry)
            </label>
            <input
              id="ws-endpoint"
              type="text"
              value={customWsUrl}
              onChange={(e) => onChangeCustomWsUrl(e.target.value)}
              placeholder={activeUrl}
              className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
            />
          </div>
          {customWsUrl && (
            <button
              type="button"
              onClick={() => onChangeCustomWsUrl('')}
              className="px-2.5 py-1.5 rounded-md border border-tactical-border text-xs font-mono text-slate-300 hover:text-white"
            >
              Use built-in
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="text-xs font-mono text-tactical-amber">
          {error} Retrying automatically.
        </p>
      )}

      {/* Primary KPI metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Host CPU */}
        <div className="rounded-lg border border-tactical-border bg-tactical-surface p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-tactical-muted">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Host CPU
            </span>
            <span className="tabular-nums">{snapshot?.host.cpuCores ?? '—'} cores</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-bold text-white tabular-nums">
              {snapshot ? `${snapshot.host.cpuLoadPct.toFixed(1)}%` : '—'}
            </span>
            <span className="text-[11px] font-mono text-tactical-muted tabular-nums">
              load {snapshot ? snapshot.host.loadAvg1m.toFixed(2) : '—'}
            </span>
          </div>
          <Sparkline data={snapshot?.host.cpuHistory || []} stroke="#10B981" max={100} />
        </div>

        {/* Host Memory */}
        <div className="rounded-lg border border-tactical-border bg-tactical-surface p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-tactical-muted">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-tactical-cyan" aria-hidden="true" />
              Memory
            </span>
            <span className="tabular-nums">
              RSS {snapshot ? `${snapshot.host.processRssMb} MB` : '—'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-bold text-white tabular-nums">
              {snapshot ? `${snapshot.host.memUsedPct.toFixed(1)}%` : '—'}
            </span>
            <span className="text-[11px] font-mono text-tactical-muted tabular-nums">
              {snapshot
                ? `${(snapshot.host.memUsedMb / 1024).toFixed(1)} / ${(snapshot.host.memTotalMb / 1024).toFixed(1)} GB`
                : '—'}
            </span>
          </div>
          <Sparkline data={snapshot?.host.memHistory || []} stroke="#22D3EE" max={100} />
        </div>

        {/* Battery Level */}
        <div className="rounded-lg border border-tactical-border bg-tactical-surface p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-tactical-muted">
            <span className="inline-flex items-center gap-1.5">
              {batteryIcon}
              Battery
            </span>
            <span className="truncate text-[11px]">
              {battery?.source === 'browser-api'
                ? 'Device API'
                : battery?.source === 'sysfs'
                  ? 'Host sysfs'
                  : 'No sensor'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-bold text-white tabular-nums">
              {battery && battery.levelPct !== null ? `${battery.levelPct}%` : 'N/A'}
            </span>
            <span className="text-[11px] font-mono text-tactical-muted">
              {battery?.levelPct !== null
                ? battery?.charging
                  ? 'Charging'
                  : 'Discharging'
                : 'AC / Host'}
              {battery?.temperatureC !== null && battery?.temperatureC !== undefined
                ? ` · ${battery.temperatureC}°C`
                : ''}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-tactical-bg border border-tactical-border overflow-hidden mt-2.5">
            <div
              className={`h-full transition-all duration-300 ${
                battery?.levelPct !== null && battery && battery.levelPct < 25
                  ? 'bg-tactical-danger'
                  : battery?.charging
                    ? 'bg-tactical-accent'
                    : 'bg-tactical-cyan'
              }`}
              style={{ width: `${battery?.levelPct ?? 0}%` }}
            />
          </div>
        </div>

        {/* WebSocket RTT Latency */}
        <div className="rounded-lg border border-tactical-border bg-tactical-surface p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-tactical-muted">
            <span className="inline-flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-tactical-amber" aria-hidden="true" />
              WS Latency
            </span>
            <span className="truncate text-[11px]">Round-trip</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-bold text-white tabular-nums">
              {wsRttMs !== null ? `${wsRttMs} ms` : '—'}
            </span>
            <span className="text-[11px] font-mono text-tactical-muted tabular-nums">
              {rttHistory.length > 0
                ? `avg ${Math.round(rttHistory.reduce((a, b) => a + b, 0) / rttHistory.length)} ms`
                : 'awaiting'}
            </span>
          </div>
          <Sparkline
            data={rttHistory}
            stroke="#F59E0B"
            max={Math.max(40, ...rttHistory, 10)}
          />
        </div>
      </div>

      {/* Agent Resource Usage & Peer Ping Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Agent telemetry table */}
        <div className="lg:col-span-7 overflow-x-auto rounded-lg border border-tactical-border bg-tactical-surface">
          <table className="w-full text-left text-xs font-mono">
            <thead className="border-b border-tactical-border text-[11px] text-tactical-muted">
              <tr>
                <th className="py-2 px-3 font-medium">Agent</th>
                <th className="py-2 px-3 font-medium">State</th>
                <th className="py-2 px-3 font-medium text-right">CPU</th>
                <th className="py-2 px-3 font-medium text-right">Memory</th>
                <th className="py-2 px-3 font-medium text-right">Active</th>
                <th className="py-2 px-3 font-medium w-24">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tactical-border/70">
              {(snapshot?.agents || []).map((a) => {
                const isActive = a.status === 'active';
                return (
                  <tr key={a.id} className="hover:bg-tactical-elevated/40 transition">
                    <td className="py-2 px-3 text-white font-semibold">{a.name}</td>
                    <td
                      className={`py-2 px-3 ${
                        isActive ? 'text-emerald-400' : 'text-tactical-muted'
                      }`}
                    >
                      {a.status.toUpperCase()}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-200 tabular-nums">
                      {a.cpuPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right text-slate-200 tabular-nums">
                      {a.memMb} MB
                    </td>
                    <td className="py-2 px-3 text-right text-slate-200 tabular-nums">
                      {a.tasksActive}
                    </td>
                    <td className="py-1.5 px-3">
                      <Sparkline
                        data={a.cpuHistory}
                        stroke={isActive ? '#10B981' : '#64748B'}
                        max={100}
                        height={18}
                      />
                    </td>
                  </tr>
                );
              })}
              {!snapshot && (
                <tr>
                  <td colSpan={6} className="py-4 px-3 text-center text-tactical-muted">
                    Connecting to WebSocket stream...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Peer live latency probes */}
        <div className="lg:col-span-5 rounded-lg border border-tactical-border bg-tactical-surface p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-tactical-muted">
            <span>Peer ping latencies (WS probe)</span>
            <span>Last check</span>
          </div>

          <div className="divide-y divide-tactical-border/70">
            {(snapshot?.peers || []).map((peer) => (
              <div key={peer.peer_id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-white font-medium truncate">
                    {peer.name}
                  </div>
                  <div className="text-[11px] font-mono text-tactical-muted truncate">
                    {peer.reachable
                      ? `${peer.latencyMs ?? 0} ms`
                      : peer.error || 'Unreachable'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono text-tactical-muted tabular-nums hidden sm:inline">
                    {formatTime(peer.lastCheckedAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPingPeer(peer.peer_id)}
                    className="px-2 py-1 rounded border border-tactical-border bg-tactical-elevated hover:bg-tactical-border text-[11px] font-mono text-tactical-cyan transition"
                  >
                    Ping
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Collapsible event stream log */}
      {snapshot && snapshot.events.length > 0 && (
        <div className="border-t border-tactical-border pt-2.5">
          <button
            type="button"
            onClick={() => setShowEvents((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-mono text-tactical-muted hover:text-slate-200 transition"
          >
            {showEvents ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>Stream events ({snapshot.events.length})</span>
            <span className="text-[11px] text-slate-500">
              — {snapshot.events[0]?.message}
            </span>
          </button>

          {showEvents && (
            <div className="mt-2 rounded-lg bg-tactical-bg border border-tactical-border divide-y divide-tactical-border/60 max-h-40 overflow-y-auto">
              {snapshot.events.map((ev) => (
                <div key={ev.id} className="px-3 py-1.5 flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-tactical-muted tabular-nums shrink-0">
                    {formatTime(ev.timestamp)}
                  </span>
                  <span className="text-slate-300 truncate">{ev.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
