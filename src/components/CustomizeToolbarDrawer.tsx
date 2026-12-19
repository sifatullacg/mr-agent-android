import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  isValidShortcutList,
  makeId,
} from '../data/defaults';
import {
  ShortcutCategory,
  ShortcutIconName,
  ShortcutPreset,
  ToolbarDensity,
  ToolbarLayoutMode,
  ToolbarSettings,
} from '../types/dispatch';
import { ShortcutIcon } from './ShortcutIcon';

interface CustomizeToolbarDrawerProps {
  open: boolean;
  shortcuts: ShortcutPreset[];
  settings: ToolbarSettings;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<ToolbarSettings>) => void;
  onOpenNew: () => void;
  onEditShortcut: (shortcut: ShortcutPreset) => void;
  onDuplicateShortcut: (shortcut: ShortcutPreset) => void;
  onTogglePin: (id: string) => void;
  onMoveShortcut: (id: string, direction: 'up' | 'down') => void;
  onDeleteShortcut: (id: string) => void;
  onImportShortcuts: (imported: ShortcutPreset[]) => void;
  onResetDefaults: () => void;
}

export function CustomizeToolbarDrawer({
  open,
  shortcuts,
  settings,
  onClose,
  onUpdateSettings,
  onOpenNew,
  onEditShortcut,
  onDuplicateShortcut,
  onTogglePin,
  onMoveShortcut,
  onDeleteShortcut,
  onImportShortcuts,
  onResetDefaults,
}: CustomizeToolbarDrawerProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setConfirmReset(false);
      setConfirmDeleteId(null);
      setImportMessage(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sorted = [...shortcuts].sort((a, b) => a.order - b.order);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(sorted, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mr-agent-shortcuts.json';
    a.click();
    URL.revokeObjectURL(url);
    setImportMessage({ type: 'ok', text: `Exported ${sorted.length} shortcuts.` });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidShortcutList(parsed)) {
        setImportMessage({ type: 'err', text: 'Invalid file format. Each item needs label and prompt.' });
        return;
      }
      const now = new Date().toISOString();
      const normalized: ShortcutPreset[] = parsed.map((item, index) => ({
        id: typeof item.id === 'string' && item.id ? item.id : makeId('imp'),
        label: item.label!.trim(),
        description: typeof item.description === 'string' ? item.description : '',
        agent: typeof item.agent === 'string' ? item.agent : 'assistant',
        executionTarget: typeof item.executionTarget === 'string' ? item.executionTarget : 'keep',
        prompt: item.prompt!.trim(),
        category: Object.values(ShortcutCategory).includes(item.category as ShortcutCategory)
          ? (item.category as ShortcutCategory)
          : ShortcutCategory.HEALTH,
        icon: Object.values(ShortcutIconName).includes(item.icon as ShortcutIconName)
          ? (item.icon as ShortcutIconName)
          : ShortcutIconName.TERMINAL,
        pinned: typeof item.pinned === 'boolean' ? item.pinned : true,
        autoRun: typeof item.autoRun === 'boolean' ? item.autoRun : false,
        autoActivate: typeof item.autoActivate === 'boolean' ? item.autoActivate : true,
        order: index,
        variableDefaults:
          item.variableDefaults && typeof item.variableDefaults === 'object'
            ? item.variableDefaults
            : {},
        usageCount: typeof item.usageCount === 'number' ? item.usageCount : 0,
        lastUsedAt: typeof item.lastUsedAt === 'string' ? item.lastUsedAt : null,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : now,
      }));
      onImportShortcuts(normalized);
      setImportMessage({ type: 'ok', text: `Imported ${normalized.length} shortcuts.` });
    } catch {
      setImportMessage({ type: 'err', text: 'Could not parse JSON file.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md h-full bg-tactical-card border-l border-tactical-border flex flex-col shadow-2xl">
        {/* Drawer header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-tactical-border shrink-0">
          <div>
            <h2 id="customize-drawer-title" className="font-mono text-sm font-semibold text-white">
              Customize shortcuts toolbar
            </h2>
            <p className="text-xs text-tactical-muted mt-0.5">
              Arrange order, pin commands, and adjust layout.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-tactical-muted hover:text-white hover:bg-tactical-elevated transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Display settings */}
          <section className="space-y-3">
            <h3 className="font-mono text-xs uppercase tracking-wider text-tactical-cyan">
              Toolbar layout
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-mono text-tactical-muted mb-1">
                  Arrangement
                </span>
                <div className="flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5">
                  {[
                    { value: ToolbarLayoutMode.WRAP, label: 'Wrap' },
                    { value: ToolbarLayoutMode.SCROLL, label: 'Scroll' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateSettings({ layout: opt.value })}
                      className={`flex-1 py-1.5 rounded-md text-xs font-mono transition ${
                        settings.layout === opt.value
                          ? 'bg-tactical-elevated text-white'
                          : 'text-tactical-muted hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-mono text-tactical-muted mb-1">
                  Density
                </span>
                <div className="flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5">
                  {[
                    { value: ToolbarDensity.COMFORTABLE, label: 'Regular' },
                    { value: ToolbarDensity.COMPACT, label: 'Compact' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateSettings({ density: opt.value })}
                      className={`flex-1 py-1.5 rounded-md text-xs font-mono transition ${
                        settings.density === opt.value
                          ? 'bg-tactical-elevated text-white'
                          : 'text-tactical-muted hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { key: 'showIcons', label: 'Show icons' },
                { key: 'showHotkeys', label: 'Show ⌥1–9 hints' },
                { key: 'showCategoryFilter', label: 'Category filter' },
                { key: 'showAgentTag', label: 'Agent name' },
              ].map((toggle) => {
                const checked = settings[toggle.key as keyof ToolbarSettings] as boolean;
                return (
                  <label
                    key={toggle.key}
                    className="inline-flex items-center gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-xs font-mono text-slate-300 cursor-pointer hover:border-tactical-border-hover transition"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        onUpdateSettings({ [toggle.key]: e.target.checked } as Partial<ToolbarSettings>)
                      }
                      className="accent-emerald-500"
                    />
                    <span>{toggle.label}</span>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Manage list */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-xs uppercase tracking-wider text-tactical-accent">
                All presets ({sorted.length})
              </h3>
              <button
                type="button"
                onClick={onOpenNew}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-tactical-accent text-slate-950 text-xs font-mono font-semibold hover:bg-emerald-400 transition"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>

            <div className="divide-y divide-tactical-border rounded-lg border border-tactical-border bg-tactical-surface overflow-hidden">
              {sorted.map((s, index) => (
                <div
                  key={s.id}
                  className="p-3 flex items-start gap-2.5 hover:bg-tactical-elevated/60 transition"
                >
                  <div className="flex flex-col gap-0.5 shrink-0 pt-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onMoveShortcut(s.id, 'up')}
                      className="p-0.5 rounded text-tactical-muted hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
                      aria-label={`Move ${s.label} up`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === sorted.length - 1}
                      onClick={() => onMoveShortcut(s.id, 'down')}
                      className="p-0.5 rounded text-tactical-muted hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
                      aria-label={`Move ${s.label} down`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <ShortcutIcon
                        name={s.icon}
                        className={`w-3.5 h-3.5 shrink-0 ${
                          s.pinned ? 'text-tactical-accent' : 'text-tactical-muted'
                        }`}
                      />
                      <span
                        className={`text-xs font-semibold truncate ${
                          s.pinned ? 'text-white' : 'text-slate-400'
                        }`}
                      >
                        {s.label}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-tactical-muted mt-0.5 truncate">
                      {s.agent} · {CATEGORY_LABELS[s.category]}
                      {s.autoRun ? ' · auto-run' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTogglePin(s.id)}
                      className={`p-1.5 rounded-md transition ${
                        s.pinned
                          ? 'text-tactical-accent hover:bg-tactical-accent/10'
                          : 'text-tactical-muted hover:text-white hover:bg-tactical-card'
                      }`}
                      title={s.pinned ? 'Hide from toolbar' : 'Pin to toolbar'}
                      aria-label={s.pinned ? `Hide ${s.label} from toolbar` : `Pin ${s.label} to toolbar`}
                    >
                      {s.pinned ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditShortcut(s)}
                      className="p-1.5 rounded-md text-tactical-muted hover:text-tactical-cyan hover:bg-tactical-card transition"
                      title="Edit"
                      aria-label={`Edit ${s.label}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateShortcut(s)}
                      className="p-1.5 rounded-md text-tactical-muted hover:text-white hover:bg-tactical-card transition"
                      title="Duplicate"
                      aria-label={`Duplicate ${s.label}`}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === s.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteShortcut(s.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-1 rounded-md bg-tactical-danger text-white text-[10px] font-mono font-semibold"
                      >
                        Yes
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(s.id)}
                        className="p-1.5 rounded-md text-tactical-muted hover:text-rose-400 hover:bg-tactical-danger/10 transition"
                        title="Delete"
                        aria-label={`Delete ${s.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Import / Export / Reset */}
          <section className="space-y-2.5 pt-2 border-t border-tactical-border">
            <h3 className="font-mono text-xs uppercase tracking-wider text-slate-300">
              Backup & reset
            </h3>

            {importMessage && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                  importMessage.type === 'ok'
                    ? 'border-tactical-accent/40 bg-tactical-accent/10 text-emerald-300'
                    : 'border-tactical-danger/40 bg-tactical-danger/10 text-rose-300'
                }`}
              >
                {importMessage.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-200 hover:border-tactical-border-hover transition"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-200 hover:border-tactical-border-hover transition"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />

              {confirmReset ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onResetDefaults();
                      setConfirmReset(false);
                      setImportMessage({ type: 'ok', text: 'Restored default shortcuts.' });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-tactical-danger text-white text-xs font-mono font-semibold"
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-tactical-border text-xs font-mono text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-tactical-muted hover:text-rose-300 hover:border-tactical-danger/40 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-tactical-border bg-tactical-surface/60 flex items-center justify-between shrink-0">
          <span className="text-[11px] font-mono text-tactical-muted">
            Saved locally in browser storage
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-tactical-elevated hover:bg-tactical-border text-xs font-mono text-white transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
