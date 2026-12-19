import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  ICON_OPTIONS,
  extractTemplateVariables,
  makeId,
} from '../data/defaults';
import {
  PeerNode,
  ShortcutCategory,
  ShortcutIconName,
  ShortcutPreset,
} from '../types/dispatch';
import { ShortcutIcon } from './ShortcutIcon';

interface ShortcutModalProps {
  open: boolean;
  editingShortcut: ShortcutPreset | null;
  initialDraft?: Partial<Pick<ShortcutPreset, 'label' | 'agent' | 'executionTarget' | 'prompt' | 'autoActivate'>>;
  agents: string[];
  peers: PeerNode[];
  onClose: () => void;
  onSave: (shortcut: ShortcutPreset, isNew: boolean) => void;
  onDelete?: (id: string) => void;
}

export function ShortcutModal({
  open,
  editingShortcut,
  initialDraft,
  agents,
  peers,
  onClose,
  onSave,
  onDelete,
}: ShortcutModalProps) {
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [agent, setAgent] = useState('assistant');
  const [executionTarget, setExecutionTarget] = useState('keep');
  const [prompt, setPrompt] = useState('');
  const [category, setCategory] = useState<ShortcutCategory>(ShortcutCategory.HEALTH);
  const [icon, setIcon] = useState<ShortcutIconName>(ShortcutIconName.TERMINAL);
  const [pinned, setPinned] = useState(true);
  const [autoActivate, setAutoActivate] = useState(true);
  const [autoRun, setAutoRun] = useState(false);
  const [variableDefaults, setVariableDefaults] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingShortcut) {
      setLabel(editingShortcut.label);
      setDescription(editingShortcut.description);
      setAgent(editingShortcut.agent);
      setExecutionTarget(editingShortcut.executionTarget);
      setPrompt(editingShortcut.prompt);
      setCategory(editingShortcut.category);
      setIcon(editingShortcut.icon);
      setPinned(editingShortcut.pinned);
      setAutoActivate(editingShortcut.autoActivate);
      setAutoRun(editingShortcut.autoRun);
      setVariableDefaults({ ...editingShortcut.variableDefaults });
    } else {
      setLabel(initialDraft?.label || '');
      setDescription('');
      setAgent(initialDraft?.agent || agents[0] || 'assistant');
      setExecutionTarget(initialDraft?.executionTarget || 'keep');
      setPrompt(initialDraft?.prompt || '');
      setCategory(ShortcutCategory.HEALTH);
      setIcon(ShortcutIconName.TERMINAL);
      setPinned(true);
      setAutoActivate(initialDraft?.autoActivate ?? true);
      setAutoRun(false);
      setVariableDefaults({});
    }
  }, [open, editingShortcut, initialDraft, agents]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const detectedVars = useMemo(() => extractTemplateVariables(prompt), [prompt]);

  if (!open) return null;

  const insertVariable = (token: string) => {
    const snippet = `{{${token}}}`;
    setPrompt((prev) => (prev.endsWith(' ') || prev === '' ? `${prev}${snippet}` : `${prev} ${snippet}`));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLabel = label.trim();
    const trimmedPrompt = prompt.trim();
    if (!trimmedLabel) {
      setError('Enter a shortcut name.');
      return;
    }
    if (!trimmedPrompt) {
      setError('Enter a command prompt template.');
      return;
    }

    const cleanedDefaults: Record<string, string> = {};
    for (const key of detectedVars) {
      cleanedDefaults[key] = (variableDefaults[key] || '').trim();
    }

    const now = new Date().toISOString();
    const saved: ShortcutPreset = editingShortcut
      ? {
          ...editingShortcut,
          label: trimmedLabel,
          description: description.trim(),
          agent,
          executionTarget,
          prompt: trimmedPrompt,
          category,
          icon,
          pinned,
          autoActivate,
          autoRun,
          variableDefaults: cleanedDefaults,
        }
      : {
          id: makeId('sc'),
          label: trimmedLabel,
          description: description.trim(),
          agent,
          executionTarget,
          prompt: trimmedPrompt,
          category,
          icon,
          pinned,
          autoActivate,
          autoRun,
          order: 999,
          variableDefaults: cleanedDefaults,
          usageCount: 0,
          lastUsedAt: null,
          createdAt: now,
          isBuiltIn: false,
        };

    onSave(saved, !editingShortcut);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcut-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-tactical-border bg-tactical-card shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-tactical-border bg-tactical-card">
          <h2
            id="shortcut-modal-title"
            className="font-mono text-sm font-semibold text-white"
          >
            {editingShortcut ? 'Edit shortcut' : 'New shortcut'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-tactical-muted hover:text-white hover:bg-tactical-elevated transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-tactical-danger/40 bg-tactical-danger/10 px-3 py-2 text-xs font-mono text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sc-label"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                Shortcut label
              </label>
              <input
                id="sc-label"
                type="text"
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. System health check"
                maxLength={48}
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>

            <div>
              <label
                htmlFor="sc-category"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                Category
              </label>
              <select
                id="sc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ShortcutCategory)}
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              >
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="sc-desc"
              className="block text-xs font-mono text-tactical-muted mb-1"
            >
              Description (optional)
            </label>
            <input
              id="sc-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Shown on hover and inside the customization list"
              maxLength={140}
              className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm text-white focus:outline-none focus:border-tactical-accent"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sc-agent"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                Target agent
              </label>
              <select
                id="sc-agent"
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              >
                {agents.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sc-target"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                Execution target
              </label>
              <select
                id="sc-target"
                value={executionTarget}
                onChange={(e) => setExecutionTarget(e.target.value)}
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              >
                <option value="keep">Keep current selection</option>
                <option value="local">Local Termux Node</option>
                {peers.map((p) => (
                  <option key={p.peer_id} value={p.peer_id}>
                    Peer: {p.name} ({p.peer_id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label
                htmlFor="sc-prompt"
                className="block text-xs font-mono text-tactical-muted"
              >
                Command prompt template
              </label>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-tactical-muted">
                <span>Insert:</span>
                {['window', 'scope', 'service'].map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertVariable(token)}
                    className="px-1.5 py-0.5 rounded bg-tactical-surface border border-tactical-border text-tactical-cyan hover:border-tactical-cyan/40 transition"
                  >
                    {`{{${token}}}`}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="sc-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Summarize errors from the last {{window}} on {{service}}..."
              className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
            />
            <p className="text-[11px] text-tactical-muted mt-1">
              Wrap placeholders in double braces like <code className="text-slate-300">{'{{window}}'}</code> to prompt for quick parameter edits when loaded.
            </p>
          </div>

          {detectedVars.length > 0 && (
            <div className="rounded-lg border border-tactical-border bg-tactical-surface/70 p-3 space-y-2.5">
              <p className="text-xs font-mono text-slate-300">Default parameter values</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {detectedVars.map((key) => (
                  <div key={key}>
                    <label
                      htmlFor={`var-def-${key}`}
                      className="block text-[11px] font-mono text-tactical-muted mb-1"
                    >
                      {key}
                    </label>
                    <input
                      id={`var-def-${key}`}
                      type="text"
                      value={variableDefaults[key] || ''}
                      onChange={(e) =>
                        setVariableDefaults((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder={`Default for ${key}`}
                      className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <span className="block text-xs font-mono text-tactical-muted mb-1.5">Icon</span>
            <div className="grid grid-cols-7 gap-1.5">
              {ICON_OPTIONS.map((item) => {
                const selected = icon === item.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setIcon(item.name)}
                    title={item.label}
                    aria-label={item.label}
                    aria-pressed={selected}
                    className={`flex items-center justify-center h-9 rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60 ${
                      selected
                        ? 'bg-tactical-accent/15 border-tactical-accent text-tactical-accent'
                        : 'bg-tactical-surface border-tactical-border text-slate-400 hover:text-white hover:border-tactical-border-hover'
                    }`}
                  >
                    <ShortcutIcon name={item.name} className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <label className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Pin to toolbar</span>
            </label>

            <label className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoActivate}
                onChange={(e) => setAutoActivate(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Auto-activate</span>
            </label>

            <label className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRun}
                onChange={(e) => setAutoRun(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Auto-run on click</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-tactical-border">
            <div>
              {editingShortcut && onDelete && (
                confirmDelete ? (
                  <div className="inline-flex items-center gap-2">
                    <span className="text-xs font-mono text-rose-300">Delete shortcut?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(editingShortcut.id);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded-md bg-tactical-danger text-white text-xs font-mono font-semibold hover:bg-rose-500 transition"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 rounded-md border border-tactical-border text-xs font-mono text-slate-300 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-mono text-rose-400 hover:bg-tactical-danger/10 border border-transparent hover:border-tactical-danger/30 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-300 hover:text-white hover:border-tactical-border-hover transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-tactical-accent hover:bg-emerald-400 text-slate-950 text-xs font-mono font-semibold transition"
              >
                {editingShortcut ? 'Save changes' : 'Create shortcut'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
