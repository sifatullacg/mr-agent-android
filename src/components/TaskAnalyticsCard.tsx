import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { TaskItem } from '../types/dispatch';

type Granularity = 'hourly' | 'daily';
type ChartMode = 'rate' | 'count';

interface BucketDatum {
  key: string;
  label: string;
  succeeded: number;
  failed: number;
  pending: number;
  total: number;
  successRate: number | null;
  failureRate: number | null;
}

function classifyTaskStatus(task: TaskItem): 'succeeded' | 'failed' | 'pending' {
  const s = (task.status || '').toLowerCase();
  if (task.error || s.includes('fail') || s.includes('err') || s.includes('timeout')) {
    return 'failed';
  }
  if (s.includes('complete') || s.includes('succeed') || s.includes('success') || s === 'done' || s === 'ok') {
    return 'succeeded';
  }
  return 'pending';
}

function formatBucketLabel(date: Date, granularity: Granularity): string {
  if (granularity === 'hourly') {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getBucketKey(date: Date, granularity: Granularity): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  if (granularity === 'hourly') {
    const h = String(date.getHours()).padStart(2, '0');
    return `${y}-${m}-${d}T${h}`;
  }
  return `${y}-${m}-${d}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number | null;
    color?: string;
    payload?: BucketDatum;
  }>;
  label?: string;
  mode: ChartMode;
}

function AnalyticsTooltip({ active, payload, label, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  return (
    <div className="rounded-lg border border-tactical-border bg-[#0C121C]/95 px-3 py-2 shadow-xl text-xs font-mono space-y-1">
      <div className="text-slate-200 font-semibold border-b border-tactical-border/70 pb-1">
        {label}
      </div>
      {mode === 'rate' ? (
        <>
          <div className="flex items-center justify-between gap-4 text-emerald-300 tabular-nums">
            <span>Success rate</span>
            <span>{datum.successRate !== null ? `${datum.successRate}%` : '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-4 text-rose-300 tabular-nums">
            <span>Failure rate</span>
            <span>{datum.failureRate !== null ? `${datum.failureRate}%` : '—'}</span>
          </div>
        </>
      ) : null}
      <div className="flex items-center justify-between gap-4 text-slate-300 pt-0.5 tabular-nums">
        <span>Succeeded</span>
        <span className="text-emerald-400">{datum.succeeded}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-slate-300 tabular-nums">
        <span>Failed</span>
        <span className="text-rose-400">{datum.failed}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-slate-300 tabular-nums">
        <span>Pending / Preview</span>
        <span className="text-tactical-cyan">{datum.pending}</span>
      </div>
    </div>
  );
}

interface TaskAnalyticsCardProps {
  tasks: TaskItem[];
}

export function TaskAnalyticsCard({ tasks }: TaskAnalyticsCardProps) {
  const [granularity, setGranularity] = useState<Granularity>('hourly');
  const [mode, setMode] = useState<ChartMode>('rate');
  const [agentFilter, setAgentFilter] = useState<string>('all');

  const agentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.agent_name) set.add(t.agent_name);
    }
    return Array.from(set).sort();
  }, [tasks]);

  const scopedTasks = useMemo(() => {
    if (agentFilter === 'all') return tasks;
    return tasks.filter((t) => t.agent_name === agentFilter);
  }, [tasks, agentFilter]);

  const { chartData, summary } = useMemo(() => {
    let succeeded = 0;
    let failed = 0;
    let pending = 0;

    const bucketMap = new Map<string, { date: Date; succeeded: number; failed: number; pending: number }>();

    for (const task of scopedTasks) {
      const outcome = classifyTaskStatus(task);
      if (outcome === 'succeeded') succeeded += 1;
      else if (outcome === 'failed') failed += 1;
      else pending += 1;

      const rawDate = task.created_at ? new Date(task.created_at) : new Date();
      const validDate = Number.isNaN(rawDate.getTime()) ? new Date() : rawDate;
      const bucketDate = new Date(validDate);
      if (granularity === 'hourly') {
        bucketDate.setMinutes(0, 0, 0);
      } else {
        bucketDate.setHours(0, 0, 0, 0);
      }

      const key = getBucketKey(bucketDate, granularity);
      const existing = bucketMap.get(key) || {
        date: bucketDate,
        succeeded: 0,
        failed: 0,
        pending: 0,
      };
      existing[outcome] += 1;
      bucketMap.set(key, existing);
    }

    // Build a continuous window of recent buckets so trends render cleanly over time
    const now = new Date();
    if (granularity === 'hourly') now.setMinutes(0, 0, 0);
    else now.setHours(0, 0, 0, 0);

    const windowSize = granularity === 'hourly' ? 8 : 7;
    for (let i = windowSize - 1; i >= 0; i -= 1) {
      const slot = new Date(now);
      if (granularity === 'hourly') slot.setHours(now.getHours() - i);
      else slot.setDate(now.getDate() - i);
      const key = getBucketKey(slot, granularity);
      if (!bucketMap.has(key)) {
        bucketMap.set(key, { date: slot, succeeded: 0, failed: 0, pending: 0 });
      }
    }

    const sorted: BucketDatum[] = Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([key, b]) => {
        const resolved = b.succeeded + b.failed;
        return {
          key,
          label: formatBucketLabel(b.date, granularity),
          succeeded: b.succeeded,
          failed: b.failed,
          pending: b.pending,
          total: resolved + b.pending,
          successRate: resolved > 0 ? Math.round((b.succeeded / resolved) * 100) : null,
          failureRate: resolved > 0 ? Math.round((b.failed / resolved) * 100) : null,
        };
      });

    const resolvedTotal = succeeded + failed;
    return {
      chartData: sorted,
      summary: {
        total: scopedTasks.length,
        succeeded,
        failed,
        pending,
        resolvedTotal,
        successRate: resolvedTotal > 0 ? Math.round((succeeded / resolvedTotal) * 100) : null,
        failureRate: resolvedTotal > 0 ? Math.round((failed / resolvedTotal) * 100) : null,
      },
    };
  }, [scopedTasks, granularity]);

  const effectiveMode: ChartMode =
    mode === 'rate' && summary.resolvedTotal === 0 ? 'count' : mode;

  return (
    <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-tactical-accent/15 border border-tactical-accent/35 flex items-center justify-center text-tactical-accent shrink-0">
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-mono text-xs uppercase tracking-widest text-slate-200">
              Task Success &amp; Failure Analytics
            </h2>
            <p className="text-[11px] font-mono text-tactical-muted truncate">
              {summary.resolvedTotal > 0
                ? 'Live outcome rates computed from recorded task history'
                : 'Showing task volume until completed or failed outcomes arrive'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {agentOptions.length > 0 && (
            <select
              aria-label="Filter analytics by agent"
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="rounded-lg border border-tactical-border bg-tactical-surface px-2.5 py-1 text-xs font-mono text-slate-200 focus:outline-none focus:border-tactical-accent"
            >
              <option value="all">All agents</option>
              {agentOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}

          <div
            role="group"
            aria-label="Chart metric mode"
            className="inline-flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode('rate')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition ${
                mode === 'rate'
                  ? 'bg-tactical-accent text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Rate %
            </button>
            <button
              type="button"
              onClick={() => setMode('count')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition ${
                mode === 'count'
                  ? 'bg-tactical-accent text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Counts
            </button>
          </div>

          <div
            role="group"
            aria-label="Time granularity"
            className="inline-flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5"
          >
            <button
              type="button"
              onClick={() => setGranularity('hourly')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition ${
                granularity === 'hourly'
                  ? 'bg-tactical-elevated text-tactical-cyan border border-tactical-cyan/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Hourly
            </button>
            <button
              type="button"
              onClick={() => setGranularity('daily')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition ${
                granularity === 'daily'
                  ? 'bg-tactical-elevated text-tactical-cyan border border-tactical-cyan/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Daily
            </button>
          </div>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
        <div className="rounded-lg border border-tactical-border/80 bg-tactical-surface/70 px-3 py-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-tactical-muted">
            Success Rate
          </div>
          <div className="text-lg font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
            {summary.successRate !== null ? `${summary.successRate}%` : '—'}
          </div>
        </div>
        <div className="rounded-lg border border-tactical-border/80 bg-tactical-surface/70 px-3 py-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-tactical-muted">
            Failure Rate
          </div>
          <div className="text-lg font-mono font-bold text-rose-300 tabular-nums mt-0.5">
            {summary.failureRate !== null ? `${summary.failureRate}%` : '—'}
          </div>
        </div>
        <div className="rounded-lg border border-tactical-border/80 bg-tactical-surface/70 px-3 py-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-tactical-muted">
            Succeeded
          </div>
          <div className="text-lg font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
            {summary.succeeded}
          </div>
        </div>
        <div className="rounded-lg border border-tactical-border/80 bg-tactical-surface/70 px-3 py-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-tactical-muted">
            Failed
          </div>
          <div className="text-lg font-mono font-bold text-rose-400 tabular-nums mt-0.5">
            {summary.failed}
          </div>
        </div>
        <div className="rounded-lg border border-tactical-border/80 bg-tactical-surface/70 px-3 py-2 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-mono uppercase tracking-wider text-tactical-muted">
            Pending / Preview
          </div>
          <div className="text-lg font-mono font-bold text-tactical-cyan tabular-nums mt-0.5">
            {summary.pending}
          </div>
        </div>
      </div>

      {/* Chart */}
      {scopedTasks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/40 px-4 py-10 text-center">
          <p className="text-xs font-mono text-tactical-muted">
            No task history available for this filter yet. Dispatch a task above to begin tracking rates.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="w-full h-60 rounded-lg border border-tactical-border/70 bg-tactical-surface/50 p-2">
            <ResponsiveContainer width="100%" height="100%">
              {effectiveMode === 'rate' ? (
                <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="successRateGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="failureRateGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1E2A3A" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: '#1E2A3A' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<AnalyticsTooltip mode="rate" />} />
                  <Area
                    type="monotone"
                    dataKey="successRate"
                    name="Success Rate"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#successRateGrad)"
                    connectNulls
                    dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="failureRate"
                    name="Failure Rate"
                    stroke="#F43F5E"
                    strokeWidth={2}
                    fill="url(#failureRateGrad)"
                    connectNulls
                    dot={{ r: 3, fill: '#F43F5E', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              ) : (
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#1E2A3A" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: '#1E2A3A' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<AnalyticsTooltip mode="count" />} cursor={{ fill: 'rgba(30,42,58,0.35)' }} />
                  <Bar dataKey="succeeded" stackId="tasks" name="Succeeded" fill="#10B981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="failed" stackId="tasks" name="Failed" fill="#F43F5E" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pending" stackId="tasks" name="Pending / Preview" fill="#22D3EE" radius={[3, 3, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-tactical-muted px-1">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" aria-hidden="true" />
                <span>Succeeded</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F43F5E]" aria-hidden="true" />
                <span>Failed</span>
              </span>
              {effectiveMode === 'count' && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#22D3EE]" aria-hidden="true" />
                  <span>Pending / Preview</span>
                </span>
              )}
            </div>
            {mode === 'rate' && summary.resolvedTotal === 0 && (
              <span className="text-amber-300/90">
                No completed/failed tasks yet — displaying counts
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
