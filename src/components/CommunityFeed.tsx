import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, Plus, X } from 'lucide-react';
import { formatRelativeTime } from '../data/defaults';
import { CommunityPost } from '../types/dispatch';

const FEED_CATEGORIES = [
  'General',
  'Safety Alert',
  'Traffic',
  'Power / Utility',
  'Local Event',
  'Help Needed',
] as const;

const CATEGORY_TEXT_TONE: Record<string, string> = {
  'Safety Alert': 'text-tactical-danger',
  Traffic: 'text-tactical-amber',
  'Power / Utility': 'text-tactical-amber',
  'Local Event': 'text-tactical-cyan',
  'Help Needed': 'text-tactical-accent',
  General: 'text-slate-300',
};

interface CommunityFeedProps {
  posts: CommunityPost[];
  activeCoords?: { lat: number; lon: number; area: string } | null;
  onCreatePost: (post: Omit<CommunityPost, 'id' | 'createdAt'>) => Promise<void>;
}

export function CommunityFeed({ posts, activeCoords, onCreatePost }: CommunityFeedProps) {
  const [filter, setFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<string>('General');
  const [text, setText] = useState('');
  const [pinMap, setPinMap] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [areaName, setAreaName] = useState('Active Sector');
  const [coords, setCoords] = useState<{ lat: number | null; lon: number | null }>({
    lat: null,
    lon: null,
  });

  useEffect(() => {
    if (!activeCoords) return;
    setAreaName(activeCoords.area);
    setCoords({ lat: activeCoords.lat, lon: activeCoords.lon });
  }, [activeCoords]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  // Optional browser geolocation tag when opening modal if area wasn't already detected
  useEffect(() => {
    if (!modalOpen || activeCoords || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(4)),
          lon: Number(pos.coords.longitude.toFixed(4)),
        });
        setAreaName(`Sector (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`);
      },
      () => {
        setAreaName('Active Sector');
      },
      { timeout: 3000 }
    );
  }, [modalOpen, activeCoords]);

  const visiblePosts = useMemo(
    () => (filter === 'ALL' ? posts : posts.filter((p) => p.category === filter)),
    [posts, filter]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onCreatePost({
        category,
        text: trimmed,
        area: areaName,
        lat: pinMap ? coords.lat : null,
        lon: pinMap ? coords.lon : null,
      });
      setText('');
      setCategory('General');
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-xs uppercase tracking-widest text-slate-200">
            Community Feed
          </h2>
          <p className="text-xs text-tactical-muted mt-0.5">
            Live updates tagged by sector · {posts.length} {posts.length === 1 ? 'update' : 'updates'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter community feed category"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-tactical-border bg-tactical-surface px-3 text-xs font-mono text-slate-200 focus:border-tactical-accent focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {FEED_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-tactical-accent px-4 text-xs font-mono font-semibold text-slate-950 transition hover:bg-emerald-400 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Post</span>
          </button>
        </div>
      </div>

      {visiblePosts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-tactical-border bg-tactical-surface/60 p-8 text-center">
          <p className="text-sm font-medium text-slate-200">No updates in this feed yet</p>
          <p className="mt-1 text-xs text-tactical-muted">
            Share what&apos;s happening in {areaName}.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-tactical-accent px-4 text-xs font-mono font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Post First Update</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visiblePosts.map((post) => {
            const tone = CATEGORY_TEXT_TONE[post.category] || 'text-slate-300';
            return (
              <article
                key={post.id}
                className="rounded-xl border border-tactical-border bg-tactical-card p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className={`font-semibold ${tone}`}>{post.category}</span>
                    <span className="text-tactical-muted tabular-nums">
                      {formatRelativeTime(post.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-200 break-words">
                    {post.text}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-tactical-border/70 pt-2.5 font-mono text-[11px] text-tactical-muted">
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{post.area || 'Neighborhood'}</span>
                  </span>
                  <span className={post.lat && post.lon ? 'text-tactical-accent' : ''}>
                    {post.lat && post.lon ? 'MAP PINNED' : 'AREA ONLY'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* New Post Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-tactical-border pb-3">
              <h3 id="post-modal-title" className="text-sm font-mono font-semibold text-white">
                Broadcast Neighborhood Update
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1.5 text-tactical-muted hover:bg-tactical-elevated hover:text-white transition"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
              <div>
                <label htmlFor="post-category" className="mb-1 block text-xs font-mono text-tactical-muted">
                  Category
                </label>
                <select
                  id="post-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2 text-sm font-mono text-slate-100 focus:border-tactical-accent focus:outline-none"
                >
                  {FEED_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="post-text" className="mb-1 block text-xs font-mono text-tactical-muted">
                  Update
                </label>
                <textarea
                  id="post-text"
                  rows={4}
                  maxLength={500}
                  required
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Share a road update, utility notice, safety alert, or local recommendation..."
                  className="w-full rounded-lg border border-tactical-border bg-tactical-surface p-3 text-sm text-slate-100 placeholder-slate-500 focus:border-tactical-accent focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-tactical-border bg-tactical-surface px-3 py-2.5 text-xs">
                <div className="min-w-0 font-mono">
                  <span className="text-tactical-muted">Location tag: </span>
                  <span className="font-medium text-tactical-accent">{areaName}</span>
                </div>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 font-mono text-slate-300">
                  <input
                    type="checkbox"
                    checked={pinMap}
                    onChange={(e) => setPinMap(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Pin on map</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[38px] rounded-lg border border-tactical-border px-4 text-xs font-mono text-slate-300 hover:bg-tactical-elevated"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[38px] rounded-lg bg-tactical-accent px-5 text-xs font-mono font-semibold text-slate-950 hover:bg-emerald-400 transition disabled:opacity-60"
                >
                  {submitting ? 'Publishing...' : 'Publish Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
