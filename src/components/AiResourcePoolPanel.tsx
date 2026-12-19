import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Plus,
  Radar,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { formatRelativeTime } from '../data/defaults';
import { AiResourceKind, AiResourceNode, AreaCoords } from '../types/dispatch';

const AI_PROVIDERS: AiResourceKind[] = [
  'ChatGPT',
  'Gemini',
  'Claude',
  'Ollama',
  'LM Studio',
  'OpenAI-compat',
  'Local GPU',
  'Termux Agent',
];

interface ProbeResult {
  url: string;
  provider: string;
  reachable: boolean;
  models: number;
  error?: string;
}

interface AiResourcePoolPanelProps {
  nodes: AiResourceNode[];
  areaCoords: AreaCoords | null;
  selectedProviders: string[];
  onChangeSelectedProviders: (providers: string[]) => void;
  onNotify: (text: string, tone?: 'ok' | 'warn' | 'err') => void;
}

export function AiResourcePoolPanel({
  nodes,
  areaCoords,
  selectedProviders,
  onChangeSelectedProviders,
  onNotify,
}: AiResourcePoolPanelProps) {
  const [ownerName, setOwnerName] = useState<string>(
    () => localStorage.getItem('mr_agent_ai_owner') || localStorage.getItem('mr_agent_presence_name') || 'My Phone / Home'
  );
  const [modelsInput, setModelsInput] = useState('');
  const [endpointInput, setEndpointInput] = useState('');
  const [probeUrl, setProbeUrl] = useState('');
  const [probing, setProbing] = useState(false);
  const [probeResults, setProbeResults] = useState<ProbeResult[] | null>(null);
  const [registering, setRegistering] = useState(false);
  const [showCli, setShowCli] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  useEffect(() => {
    localStorage.setItem('mr_agent_ai_owner', ownerName);
  }, [ownerName]);

  const toggleProvider = (provider: string) => {
    if (selectedProviders.includes(provider)) {
      onChangeSelectedProviders(selectedProviders.filter((p) => p !== provider));
    } else {
      onChangeSelectedProviders([...selectedProviders, provider]);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedProviders.length === 0) {
      onNotify('Select at least one AI resource to join', 'warn');
      return;
    }
    setRegistering(true);
    try {
      const models = modelsInput
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
      const res = await fetch('/api/ai-nodes/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: `optin-${(ownerName.trim() || 'node').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`,
          ownerName: ownerName.trim() || 'Household Node',
          area: areaCoords?.area || 'Active Sector',
          providers: selectedProviders,
          models,
          endpoint: endpointInput.trim(),
          status: 'online',
          source: 'opt-in',
        }),
      });
      if (!res.ok) throw new Error('Registration failed');
      onNotify('Registered AI resources in shared pool');
    } catch {
      onNotify('Could not register AI resources', 'err');
    } finally {
      setRegistering(false);
    }
  };

  const handleAutoProbe = async () => {
    setProbing(true);
    setProbeResults(null);
    try {
      const res = await fetch('/api/ai-nodes/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerName: ownerName.trim() || 'Local Host',
          area: areaCoords?.area || 'Local Host / LAN',
          customUrl: probeUrl.trim(),
        }),
      });
      if (!res.ok) throw new Error('Probe failed');
      const data = (await res.json()) as { found?: AiResourceNode[]; results?: ProbeResult[] };
      setProbeResults(Array.isArray(data.results) ? data.results : []);
      const count = Array.isArray(data.found) ? data.found.length : 0;
      if (count > 0) {
        onNotify(`Discovered ${count} running local AI endpoint${count === 1 ? '' : 's'}`);
      } else {
        onNotify('No running local AI servers responded', 'warn');
      }
    } catch {
      onNotify('Auto-probe request failed', 'err');
    } finally {
      setProbing(false);
    }
  };

  const handleRemoveNode = async (id: string) => {
    try {
      const res = await fetch(`/api/ai-nodes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) onNotify('Removed AI resource from pool');
    } catch {
      onNotify('Failed to remove node', 'err');
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const cliCommand = `curl -X POST ${origin}/api/ai-nodes/register -H "Content-Type: application/json" -d '{"ownerName":"Termux Phone","area":"${areaCoords?.area || 'Home LAN'}","providers":["Gemini","Termux Agent"],"source":"node-api"}'`;

  const copyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      onNotify('Copied auto-join curl command');
      window.setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      onNotify('Clipboard unavailable', 'warn');
    }
  };

  return (
    <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Cpu className="w-4 h-4 text-tactical-cyan shrink-0" aria-hidden="true" />
          <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-cyan">
            AI Resource Pool
          </h2>
          <span className="text-xs font-mono text-tactical-muted tabular-nums">
            {nodes.length} {nodes.length === 1 ? 'node' : 'nodes'} registered
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowCli((v) => !v)}
          className="px-2.5 py-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-300 hover:text-tactical-cyan hover:border-tactical-border-hover transition whitespace-nowrap"
        >
          {showCli ? 'Hide auto-join script' : 'Auto-join script'}
        </button>
      </div>

      {/* Honest technical boundary note */}
      <p className="text-xs text-tactical-muted leading-relaxed">
        Browsers and mobile operating systems block silent scanning of other people&apos;s phones or private apps (like ChatGPT or Gemini). Devices join by <span className="text-slate-200 font-medium">opting in below</span>, running the <span className="text-slate-200 font-medium">auto-join script</span> from Termux/home PC, or <span className="text-slate-200 font-medium">auto-probing</span> running Ollama/LM Studio servers you host.
      </p>

      {/* Auto-join curl command for Termux / home PCs */}
      {showCli && (
        <div className="rounded-lg border border-tactical-border bg-tactical-bg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-tactical-muted">
            <span>Run on any phone (Termux) or home PC to register automatically:</span>
            <button
              type="button"
              onClick={() => void copyCli()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-tactical-border bg-tactical-surface text-tactical-cyan hover:border-tactical-cyan/40 transition shrink-0"
            >
              {copiedCli ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedCli ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
            {cliCommand}
          </pre>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Opt-in registration form */}
        <form
          onSubmit={(e) => void handleRegister(e)}
          className="lg:col-span-6 rounded-lg border border-tactical-border bg-tactical-surface p-4 space-y-3"
        >
          <span className="block text-xs font-mono font-semibold text-white">
            Register this device&apos;s AI resources
          </span>

          <div className="flex flex-wrap gap-1.5">
            {AI_PROVIDERS.map((provider) => {
              const selected = selectedProviders.includes(provider);
              return (
                <button
                  key={provider}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleProvider(provider)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono border transition ${
                    selected
                      ? 'bg-tactical-accent/15 border-tactical-accent/60 text-emerald-300'
                      : 'bg-tactical-card border-tactical-border text-slate-300 hover:border-tactical-border-hover hover:text-white'
                  }`}
                >
                  {provider}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="ai-owner" className="block text-[11px] font-mono text-tactical-muted mb-1">
                Device / Owner label
              </label>
              <input
                id="ai-owner"
                type="text"
                value={ownerName}
                maxLength={40}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Samsung S24 / Home Rig"
                className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>

            <div>
              <label htmlFor="ai-models" className="block text-[11px] font-mono text-tactical-muted mb-1">
                Models (optional, comma-sep)
              </label>
              <input
                id="ai-models"
                type="text"
                value={modelsInput}
                onChange={(e) => setModelsInput(e.target.value)}
                placeholder="e.g. gemini-2.5, llama3.2"
                className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div className="flex-1 min-w-[180px]">
              <label htmlFor="ai-endpoint" className="block text-[11px] font-mono text-tactical-muted mb-1">
                LAN endpoint URL (optional)
              </label>
              <input
                id="ai-endpoint"
                type="text"
                value={endpointInput}
                onChange={(e) => setEndpointInput(e.target.value)}
                placeholder="http://192.168.0.103:11434"
                className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
            <button
              type="submit"
              disabled={registering}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-tactical-accent hover:bg-emerald-400 text-slate-950 font-mono font-semibold text-xs transition disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{registering ? 'Saving...' : 'Join AI Pool'}</span>
            </button>
          </div>
        </form>

        {/* Auto-probe local/LAN AI servers */}
        <div className="lg:col-span-6 space-y-3">
          <div className="rounded-lg border border-tactical-border bg-tactical-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-white">
                Auto-probe local AI servers
              </span>
              <span className="text-[11px] font-mono text-tactical-muted">
                Ollama :11434 · LM Studio :1234
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={probeUrl}
                onChange={(e) => setProbeUrl(e.target.value)}
                placeholder="Optional LAN host URL (e.g. http://192.168.0.103:11434)"
                className="flex-1 min-w-[200px] rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
              <button
                type="button"
                disabled={probing}
                onClick={() => void handleAutoProbe()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-tactical-elevated hover:bg-tactical-border border border-tactical-border text-xs font-mono text-tactical-cyan transition disabled:opacity-60 whitespace-nowrap"
              >
                {probing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Radar className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{probing ? 'Probing...' : 'Scan Local Hosts'}</span>
              </button>
            </div>

            {probeResults && (
              <div className="divide-y divide-tactical-border/60 pt-1 text-[11px] font-mono">
                {probeResults.map((r) => (
                  <div key={r.url} className="py-1 flex items-center justify-between gap-2">
                    <span className="text-slate-300 truncate">
                      {r.provider} · {r.url}
                    </span>
                    <span className={r.reachable ? 'text-emerald-400 shrink-0' : 'text-tactical-muted shrink-0'}>
                      {r.reachable ? `Online (${r.models} models)` : r.error || 'Offline'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Registered AI nodes list */}
          {nodes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/50 px-4 py-4 text-center">
              <p className="text-xs font-mono text-tactical-muted">
                No AI resources registered yet. Select your phone/home AI tools or scan a running local host.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-tactical-border rounded-lg border border-tactical-border bg-tactical-surface overflow-hidden">
              {nodes.map((node) => (
                <div key={node.id} className="px-3.5 py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="font-semibold text-white">{node.ownerName}</span>
                      <span className="text-emerald-400">{node.providers.join(', ')}</span>
                    </div>
                    <div className="text-[11px] font-mono text-tactical-muted truncate">
                      {node.area}
                      {node.models.length > 0 ? ` · ${node.models.join(', ')}` : ''}
                      {' · '}
                      {node.source === 'auto-probe'
                        ? 'Auto-probed'
                        : node.source === 'node-api'
                          ? 'Script check-in'
                          : 'Opt-in'}
                      {' · '}
                      {formatRelativeTime(node.lastSeenAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemoveNode(node.id)}
                    className="p-1.5 rounded text-tactical-muted hover:text-rose-400 hover:bg-tactical-danger/10 transition shrink-0"
                    title="Remove from pool"
                    aria-label={`Remove ${node.ownerName}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
