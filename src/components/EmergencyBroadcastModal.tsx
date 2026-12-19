import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  Radio,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import {
  AreaCoords,
  EmergencyAlert,
  EmergencySeverity,
  VoiceLanguageCode,
} from '../types/dispatch';
import {
  SpeechRecognitionLike,
  getSpeechRecognitionCtor,
  getVoiceLanguage,
} from '../utils/voiceEngine';

interface EmergencyPreset {
  label: string;
  severity: EmergencySeverity;
  category: string;
  title: string;
  message: string;
}

const EMERGENCY_PRESETS: EmergencyPreset[] = [
  {
    label: 'Power outage',
    severity: 'warning',
    category: 'Power / Utility',
    title: 'Grid power interruption reported',
    message: 'Local mains power is down. Switch critical nodes and routers to backup battery and conserve charge.',
  },
  {
    label: 'Severe weather',
    severity: 'critical',
    category: 'Weather',
    title: 'Severe weather alert in sector',
    message: 'Heavy storm activity detected nearby. Secure outdoor gear, charge devices, and monitor updates.',
  },
  {
    label: 'Safety notice',
    severity: 'critical',
    category: 'Safety',
    title: 'Immediate safety check-in requested',
    message: 'Please confirm node and household safety status via the Community Feed or Area Presence check-in.',
  },
  {
    label: 'Peer link down',
    severity: 'info',
    category: 'Network',
    title: 'Neighborhood peer link unreachable',
    message: 'One or more LAN/Termux peers dropped offline. Please verify local router connectivity and restart daemons if needed.',
  },
];

interface EmergencyBroadcastModalProps {
  open: boolean;
  areaCoords: AreaCoords | null;
  connectedClients: number;
  peerCount: number;
  initialMessage?: string;
  voiceLanguage?: VoiceLanguageCode;
  onClose: () => void;
  onBroadcastSent: (alert: EmergencyAlert) => void;
}

export function EmergencyBroadcastModal({
  open,
  areaCoords,
  connectedClients,
  peerCount,
  initialMessage,
  voiceLanguage = 'en-US',
  onClose,
  onBroadcastSent,
}: EmergencyBroadcastModalProps) {
  const [severity, setSeverity] = useState<EmergencySeverity>('warning');
  const [category, setCategory] = useState('Safety');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetPeers, setTargetPeers] = useState(true);
  const [targetAgents, setTargetAgents] = useState(true);
  const [crossPostCommunity, setCrossPostCommunity] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<EmergencyAlert | null>(null);
  const [dictating, setDictating] = useState(false);
  const recRef = React.useRef<SpeechRecognitionLike | null>(null);

  const langMeta = getVoiceLanguage(voiceLanguage);

  useEffect(() => {
    if (!open) {
      try {
        recRef.current?.abort();
      } catch {
        // Ignore cleanup
      }
      recRef.current = null;
      setDictating(false);
      return;
    }
    setConfirming(false);
    setError(null);
    setReceipt(null);
    if (initialMessage?.trim()) {
      setMessage(initialMessage.trim());
      setTitle((prev) => prev.trim() || initialMessage.trim().slice(0, 72));
      setSeverity('critical');
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, initialMessage, onClose]);

  const toggleDictation = () => {
    if (dictating) {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore
      }
      recRef.current = null;
      setDictating(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Speech dictation is unavailable in this browser.');
      return;
    }
    const rec = new Ctor();
    rec.lang = voiceLanguage;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onstart = () => setDictating(true);
    rec.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript?.trim();
      if (text) {
        setMessage((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
        setTitle((prev) => (prev.trim() ? prev : text.slice(0, 72)));
        setConfirming(false);
        setError(null);
      }
    };
    rec.onerror = () => {
      setError(`Could not capture voice in ${langMeta.label}.`);
      setDictating(false);
    };
    rec.onend = () => {
      recRef.current = null;
      setDictating(false);
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setDictating(false);
    }
  };

  if (!open) return null;

  const applyPreset = (preset: EmergencyPreset) => {
    setSeverity(preset.severity);
    setCategory(preset.category);
    setTitle(preset.title);
    setMessage(preset.message);
    setError(null);
    setConfirming(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      setError('Enter both a headline and an alert message.');
      return;
    }
    if (!confirming) {
      setConfirming(true);
      return;
    }

    setSending(true);
    setError(null);
    try {
      const sender =
        localStorage.getItem('mr_agent_presence_name') ||
        localStorage.getItem('mr_agent_ai_owner') ||
        'Command Operator';
      const res = await fetch('/api/emergency/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          severity,
          category,
          title: title.trim(),
          message: message.trim(),
          sender,
          area: areaCoords?.area || 'Active Sector',
          lat: areaCoords?.lat ?? null,
          lon: areaCoords?.lon ?? null,
          targets: {
            peers: targetPeers,
            agents: targetAgents,
            community: crossPostCommunity,
          },
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Broadcast failed.');
      }
      const data = (await res.json()) as { alert: EmergencyAlert };
      setReceipt(data.alert);
      setConfirming(false);
      onBroadcastSent(data.alert);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send emergency broadcast.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-rose-500/40 bg-tactical-card shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-tactical-border">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="emergency-modal-title" className="font-mono text-sm font-bold text-white">
                Emergency Broadcast
              </h2>
              <p className="text-[11px] font-mono text-tactical-muted">
                Push instant alert to {connectedClients} connected {connectedClients === 1 ? 'client' : 'clients'} · {peerCount} {peerCount === 1 ? 'peer' : 'peers'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-tactical-muted hover:text-white hover:bg-tactical-elevated transition"
            aria-label="Close emergency broadcast modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {receipt ? (
          <div className="p-5 space-y-4">
            <div className="rounded-lg border border-tactical-accent/40 bg-tactical-accent/10 p-4 space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Broadcast dispatched</span>
              </div>
              <p className="text-sm font-medium text-white">{receipt.title}</p>
              <p className="text-xs font-mono text-slate-300">
                WebSocket subscribers notified: {receipt.notifiedClients}
                {receipt.notifiedAgents.length > 0
                  ? ` · Agents: ${receipt.notifiedAgents.join(', ')}`
                  : ''}
              </p>
            </div>

            {receipt.peerDeliveries.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-mono text-tactical-muted">
                  Peer HTTP push results
                </span>
                <div className="divide-y divide-tactical-border rounded-lg border border-tactical-border bg-tactical-surface">
                  {receipt.peerDeliveries.map((pd) => (
                    <div key={pd.peerId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-slate-200">{pd.name}</span>
                      <span className={pd.delivered ? 'text-emerald-400' : 'text-tactical-amber'}>
                        {pd.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-tactical-border">
              <button
                type="button"
                onClick={() => {
                  setReceipt(null);
                  setTitle('');
                  setMessage('');
                }}
                className="px-3.5 py-2 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-200 hover:border-tactical-border-hover transition"
              >
                Send another
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-tactical-elevated hover:bg-tactical-border text-xs font-mono text-white transition"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
            {/* Quick Presets */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-mono text-tactical-muted">
                Quick templates
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EMERGENCY_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="px-2.5 py-1 rounded-md border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-200 hover:border-rose-500/40 hover:text-white transition"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-mono text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-mono text-tactical-muted mb-1">
                  Severity
                </span>
                <div className="flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5 text-xs font-mono">
                  {([
                    { value: 'critical', label: 'Critical', tone: 'text-rose-300 bg-rose-500/20' },
                    { value: 'warning', label: 'Warning', tone: 'text-amber-300 bg-amber-500/20' },
                    { value: 'info', label: 'Advisory', tone: 'text-cyan-300 bg-cyan-500/20' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setSeverity(opt.value);
                        setConfirming(false);
                      }}
                      className={`flex-1 py-1.5 rounded-md transition ${
                        severity === opt.value
                          ? opt.tone
                          : 'text-tactical-muted hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="emg-cat" className="block text-[11px] font-mono text-tactical-muted mb-1">
                  Category
                </label>
                <select
                  id="emg-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-rose-400"
                >
                  <option value="Safety">Safety</option>
                  <option value="Medical">Medical</option>
                  <option value="Power / Utility">Power / Utility</option>
                  <option value="Weather">Weather</option>
                  <option value="Network">Network</option>
                  <option value="General">General</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="emg-title" className="block text-[11px] font-mono text-tactical-muted mb-1">
                Alert headline
              </label>
              <input
                id="emg-title"
                type="text"
                maxLength={90}
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setConfirming(false);
                  setError(null);
                }}
                placeholder="e.g. Grid power interruption in Sector 4"
                className="w-full rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-400"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="emg-msg" className="block text-[11px] font-mono text-tactical-muted">
                  Message
                </label>
                <button
                  type="button"
                  onClick={toggleDictation}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono transition ${
                    dictating
                      ? 'border-rose-400 bg-rose-500/20 text-rose-200 animate-pulse'
                      : 'border-tactical-border bg-tactical-surface text-tactical-cyan hover:border-tactical-cyan/40'
                  }`}
                >
                  {dictating ? (
                    <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Mic className="w-2.5 h-2.5" aria-hidden="true" />
                  )}
                  <span>{dictating ? 'Stop mic' : `Dictate (${langMeta.shortCode})`}</span>
                </button>
              </div>
              <textarea
                id="emg-msg"
                rows={3}
                maxLength={400}
                required
                dir={langMeta.dir}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setConfirming(false);
                  setError(null);
                }}
                placeholder="Include clear actions for neighborhood peers and active agents..."
                className="w-full rounded-lg border border-tactical-border bg-tactical-surface p-3 text-sm text-white focus:outline-none focus:border-rose-400"
              />
            </div>

            {/* Delivery targets */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={targetPeers}
                  onChange={(e) => setTargetPeers(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>Push to peers</span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={targetAgents}
                  onChange={(e) => setTargetAgents(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>Wake agents</span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={crossPostCommunity}
                  onChange={(e) => setCrossPostCommunity(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>Post to feed</span>
              </label>
            </div>

            {confirming && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 flex items-center gap-2 text-xs font-mono text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Confirm push to all connected neighborhood peers and agents right now.</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-tactical-border">
              <span className="text-[11px] font-mono text-tactical-muted truncate">
                Area: {areaCoords?.area || 'Active Sector'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (confirming) setConfirming(false);
                    else onClose();
                  }}
                  className="px-3.5 py-2 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-300 hover:text-white"
                >
                  {confirming ? 'Back' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-mono font-semibold transition disabled:opacity-60 ${
                    confirming
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'bg-rose-600/90 hover:bg-rose-500 text-white'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {sending
                      ? 'Broadcasting...'
                      : confirming
                        ? 'Confirm & Push Alert'
                        : 'Send Broadcast'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
