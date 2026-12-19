import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  GripVertical,
  Pencil,
  Plus,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
} from '../data/defaults';
import {
  ShortcutCategory,
  ShortcutPreset,
  ToolbarDensity,
  ToolbarLayoutMode,
  ToolbarSettings,
} from '../types/dispatch';
import { ShortcutIcon } from './ShortcutIcon';

interface ShortcutsToolbarProps {
  shortcuts: ShortcutPreset[];
  settings: ToolbarSettings;
  activeShortcutId: string | null;
  onSelectShortcut: (shortcut: ShortcutPreset) => void;
  onUpdateSettings: (patch: Partial<ToolbarSettings>) => void;
  onOpenNew: () => void;
  onEditShortcut: (shortcut: ShortcutPreset) => void;
  onOpenCustomize: () => void;
  onReorderShortcuts: (sourceId: string, targetId: string) => void;
}

export function ShortcutsToolbar({
  shortcuts,
  settings,
  activeShortcutId,
  onSelectShortcut,
  onUpdateSettings,
  onOpenNew,
  onEditShortcut,
  onOpenCustomize,
  onReorderShortcuts,
}: ShortcutsToolbarProps) {
  const [reorderMode, setReorderMode] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const pinnedShortcuts = useMemo(
    () =>
      shortcuts
        .filter((s) => s.pinned)
        .sort((a, b) => a.order - b.order),
    [shortcuts]
  );

  // Map global hotkey index (Alt+1..Alt+9) to pinned order regardless of active category filter
  const hotkeyIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    pinnedShortcuts.slice(0, 9).forEach((s, idx) => map.set(s.id, idx + 1));
    return map;
  }, [pinnedShortcuts]);

  const availableCategories = useMemo(() => {
    const present = new Set<ShortcutCategory>();
    for (const s of pinnedShortcuts) present.add(s.category);
    return CATEGORY_LIST.filter((c) => present.has(c));
  }, [pinnedShortcuts]);

  const visibleShortcuts = useMemo(() => {
    if (settings.activeCategory === 'all') return pinnedShortcuts;
    return pinnedShortcuts.filter((s) => s.category === settings.activeCategory);
  }, [pinnedShortcuts, settings.activeCategory]);

  const isCompact = settings.density === ToolbarDensity.COMPACT;
  const isScroll = settings.layout === ToolbarLayoutMode.SCROLL;

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, id: string) => {
    if (!reorderMode) return;
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, targetId: string) => {
    if (!reorderMode || !draggedId || draggedId === targetId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverId(targetId);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, targetId: string) => {
    if (!reorderMode) return;
    e.preventDefault();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== targetId) {
      onReorderShortcuts(sourceId, targetId);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <div className="space-y-2.5 pb-4 border-b border-tactical-border">
      {/* Toolbar header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
            Shortcuts
          </span>
          <span className="text-xs font-mono text-tactical-muted tabular-nums whitespace-nowrap shrink-0">
            {pinnedShortcuts.length} pinned
          </span>
          {reorderMode && (
            <span className="text-xs font-mono text-tactical-amber whitespace-nowrap shrink-0">
              Drag to reorder
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setReorderMode((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60 ${
              reorderMode
                ? 'bg-tactical-amber/15 border-tactical-amber/40 text-tactical-amber'
                : 'bg-tactical-surface border-tactical-border text-slate-300 hover:border-tactical-border-hover hover:text-white'
            }`}
            aria-pressed={reorderMode}
            title="Toggle drag-and-drop reorder mode"
          >
            <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{reorderMode ? 'Done' : 'Reorder'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNew}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-tactical-surface border border-tactical-border text-slate-300 hover:border-tactical-border-hover hover:text-white transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60"
            title="Add custom shortcut"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>

          <button
            type="button"
            onClick={onOpenCustomize}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-tactical-surface border border-tactical-border text-tactical-cyan hover:border-tactical-cyan/40 hover:bg-tactical-elevated transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-cyan/60"
            title="Customize shortcuts toolbar"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Customize</span>
          </button>
        </div>
      </div>

      {/* Category segmented filter */}
      {settings.showCategoryFilter && availableCategories.length > 1 && (
        <div
          className="flex items-center gap-1 overflow-x-auto toolbar-scroll pb-0.5"
          role="tablist"
          aria-label="Filter shortcuts by category"
        >
          <button
            type="button"
            role="tab"
            aria-selected={settings.activeCategory === 'all'}
            onClick={() => onUpdateSettings({ activeCategory: 'all' })}
            className={`px-2.5 py-1 rounded-md text-xs font-mono transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60 ${
              settings.activeCategory === 'all'
                ? 'bg-tactical-elevated text-white border border-tactical-border-hover'
                : 'text-tactical-muted hover:text-slate-200 border border-transparent'
            }`}
          >
            All
          </button>
          {availableCategories.map((cat) => {
            const selected = settings.activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onUpdateSettings({ activeCategory: cat })}
                className={`px-2.5 py-1 rounded-md text-xs font-mono transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60 ${
                  selected
                    ? 'bg-tactical-elevated text-white border border-tactical-border-hover'
                    : 'text-tactical-muted hover:text-slate-200 border border-transparent'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>
      )}

      {/* Shortcut command buttons */}
      {visibleShortcuts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/60 px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-slate-300">
              {pinnedShortcuts.length === 0
                ? 'No shortcuts pinned to the toolbar.'
                : 'No pinned shortcuts in this category.'}
            </p>
            <p className="text-xs text-tactical-muted">
              {pinnedShortcuts.length === 0
                ? 'Add a preset or pin existing commands from Customize.'
                : 'Switch back to All or add a shortcut for this category.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {settings.activeCategory !== 'all' && (
              <button
                type="button"
                onClick={() => onUpdateSettings({ activeCategory: 'all' })}
                className="px-3 py-1.5 rounded-md text-xs font-mono border border-tactical-border bg-tactical-card text-slate-200 hover:border-tactical-border-hover whitespace-nowrap"
              >
                Show all
              </button>
            )}
            <button
              type="button"
              onClick={pinnedShortcuts.length === 0 ? onOpenCustomize : onOpenNew}
              className="px-3 py-1.5 rounded-md text-xs font-mono bg-tactical-accent text-slate-950 font-semibold hover:bg-emerald-400 transition whitespace-nowrap"
            >
              {pinnedShortcuts.length === 0 ? 'Manage shortcuts' : 'New shortcut'}
            </button>
          </div>
        </div>
      ) : (
        <div
          className={
            isScroll
              ? 'flex items-center gap-2 overflow-x-auto toolbar-scroll pb-1.5'
              : 'flex flex-wrap items-center gap-2'
          }
        >
          {visibleShortcuts.map((shortcut) => {
            const isActive = activeShortcutId === shortcut.id;
            const isDragged = draggedId === shortcut.id;
            const isDropTarget = dragOverId === shortcut.id;
            const hotkeyNum = hotkeyIndexMap.get(shortcut.id);

            return (
              <div
                key={shortcut.id}
                draggable={reorderMode}
                onDragStart={(e) => handleDragStart(e, shortcut.id)}
                onDragOver={(e) => handleDragOver(e, shortcut.id)}
                onDragLeave={() => {
                  if (dragOverId === shortcut.id) setDragOverId(null);
                }}
                onDrop={(e) => handleDrop(e, shortcut.id)}
                onDragEnd={handleDragEnd}
                className={`group inline-flex items-stretch rounded-lg border transition duration-150 ${
                  isScroll ? 'shrink-0' : ''
                } ${
                  isDragged
                    ? 'opacity-40 border-tactical-amber'
                    : isDropTarget
                      ? 'border-tactical-accent bg-tactical-accent/10'
                      : isActive
                        ? 'border-tactical-accent/70 bg-tactical-accent/10'
                        : 'border-tactical-border bg-tactical-surface hover:border-tactical-border-hover hover:bg-tactical-elevated'
                }`}
              >
                {reorderMode && (
                  <span
                    className="inline-flex items-center pl-2 pr-0.5 text-tactical-muted cursor-grab active:cursor-grabbing"
                    aria-hidden="true"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (reorderMode) {
                      onEditShortcut(shortcut);
                    } else {
                      onSelectShortcut(shortcut);
                    }
                  }}
                  title={
                    reorderMode
                      ? `Edit "${shortcut.label}"`
                      : `${shortcut.description || shortcut.label} (${shortcut.agent})${
                          hotkeyNum ? ` · Alt+${hotkeyNum}` : ''
                        }`
                  }
                  className={`inline-flex items-center gap-2 text-left whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-accent/60 rounded-lg ${
                    isCompact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
                  }`}
                >
                  {settings.showIcons && (
                    <ShortcutIcon
                      name={shortcut.icon}
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive
                          ? 'text-tactical-accent'
                          : 'text-slate-400 group-hover:text-tactical-cyan'
                      }`}
                    />
                  )}

                  <span
                    className={`font-medium ${
                      isActive ? 'text-white' : 'text-slate-200 group-hover:text-white'
                    }`}
                  >
                    {shortcut.label}
                  </span>

                  {settings.showAgentTag && (
                    <span className="font-mono text-[11px] text-tactical-muted hidden sm:inline">
                      · {shortcut.agent}
                    </span>
                  )}

                  {shortcut.autoRun && (
                    <Zap
                      className="w-3 h-3 text-tactical-amber shrink-0"
                      aria-label="Auto-runs on click"
                    />
                  )}

                  {settings.showHotkeys && hotkeyNum && !reorderMode && (
                    <kbd className="font-mono text-[10px] text-tactical-muted/90 bg-tactical-bg/80 border border-tactical-border px-1 py-0.5 rounded hidden md:inline">
                      ⌥{hotkeyNum}
                    </kbd>
                  )}
                </button>

                {reorderMode && (
                  <button
                    type="button"
                    onClick={() => onEditShortcut(shortcut)}
                    className="inline-flex items-center px-2 border-l border-tactical-border text-tactical-muted hover:text-tactical-cyan transition rounded-r-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tactical-cyan/60"
                    aria-label={`Edit ${shortcut.label}`}
                    title={`Edit ${shortcut.label}`}
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
