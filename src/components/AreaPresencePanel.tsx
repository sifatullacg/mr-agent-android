import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  LocateFixed,
  MapPin,
  Radar,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '../data/defaults';
import {
  AreaCoords,
  AreaPresenceMember,
  CommunityPost,
} from '../types/dispatch';

const RADIUS_OPTIONS = [1, 5, 10, 25] as const;

interface AreaPresencePanelProps {
  presenceMembers: AreaPresenceMember[];
  posts: CommunityPost[];
  wsConnected: boolean;
  aiResources?: string[];
  onAnnounce: (payload: {
    clientId: string;
    displayName: string;
    area: string;
    lat: number;
    lon: number;
    coarse: boolean;
    aiResources?: string[];
  }) => boolean;
  onHeartbeat: (clientId: string) => boolean;
  onLeave: (clientId: string) => boolean;
  onCoordsChange: (coords: AreaCoords | null) => void;
  onNotify: (text: string, tone?: 'ok' | 'warn' | 'err') => void;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  return `${km.toFixed(1)} km`;
}

function getOrCreateClientId(): string {
  const key = 'mr_agent_presence_client_id';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const next = `usr-${crypto.randomUUID().slice(0, 8)}`;
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `usr-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function AreaPresencePanel({
  presenceMembers,
  posts,
  wsConnected,
  aiResources = [],
  onAnnounce,
  onHeartbeat,
  onLeave,
  onCoordsChange,
  onNotify,
}: AreaPresencePanelProps) {
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const watchIdRef = useRef<number | null>(null);
  const seenNearbyIdsRef = useRef<Set<string>>(new Set());
  const initializedNearbyRef = useRef<boolean>(false);

  const [displayName, setDisplayName] = useState<string>(
    () => localStorage.getItem('mr_agent_presence_name') || 'Node Operator'
  );
  const [radiusKm, setRadiusKm] = useState<number>(() => {
    const saved = Number(localStorage.getItem('mr_agent_presence_radius'));
    return RADIUS_OPTIONS.includes(saved as (typeof RADIUS_OPTIONS)[number]) ? saved : 5;
  });
  const [coarsePrivacy, setCoarsePrivacy] = useState<boolean>(
    () => localStorage.getItem('mr_agent_presence_coarse') !== 'false'
  );
  const [detecting, setDetecting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [coords, setCoords] = useState<AreaCoords | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [manualArea, setManualArea] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    localStorage.setItem('mr_agent_presence_name', displayName);
  }, [displayName]);

  useEffect(() => {
    localStorage.setItem('mr_agent_presence_radius', String(radiusKm));
  }, [radiusKm]);

  useEffect(() => {
    localStorage.setItem('mr_agent_presence_coarse', String(coarsePrivacy));
  }, [coarsePrivacy]);

  // Announce whenever active coords / handle / privacy / WS connection updates
  const publishPresence = useCallback(
    (activeCoords: AreaCoords) => {
      onAnnounce({
        clientId: clientIdRef.current,
        displayName: displayName.trim() || 'Node Operator',
        area: activeCoords.area,
        lat: activeCoords.lat,
        lon: activeCoords.lon,
        coarse: coarsePrivacy,
        aiResources,
      });
    },
    [displayName, coarsePrivacy, aiResources, onAnnounce]
  );

  useEffect(() => {
    if (!detecting || !coords || !wsConnected) return;
    publishPresence(coords);
  }, [detecting, coords, wsConnected, publishPresence]);

  // Periodic heartbeat while active
  useEffect(() => {
    if (!detecting || !coords || !wsConnected) return;
    const timer = window.setInterval(() => {
      onHeartbeat(clientIdRef.current);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [detecting, coords, wsConnected, onHeartbeat]);

  // Clean up geolocation watcher on unmount
  useEffect(() => {
    const id = clientIdRef.current;
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      onLeave(id);
    };
  }, [onLeave]);

  const stopDetection = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    onLeave(clientIdRef.current);
    setDetecting(false);
    setLocating(false);
    setGeoError(null);
    initializedNearbyRef.current = false;
    seenNearbyIdsRef.current.clear();
    onNotify('Area detection paused');
  };

  const applyCoords = (next: AreaCoords, resolveLabel = true) => {
    setCoords(next);
    setManualLat(next.lat.toFixed(4));
    setManualLon(next.lon.toFixed(4));
    setManualArea(next.area);
    setDetecting(true);
    setLocating(false);
    setGeoError(null);
    onCoordsChange(next);

    if (resolveLabel && next.area.startsWith('Sector (')) {
      fetch(
        `/api/local/context?lat=${encodeURIComponent(String(next.lat))}&lon=${encodeURIComponent(String(next.lon))}`
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { area?: string } | null) => {
          if (!data?.area || data.area.startsWith('Sector (')) return;
          const resolved: AreaCoords = { ...next, area: data.area };
          setCoords(resolved);
          setManualArea(data.area);
          onCoordsChange(resolved);
        })
        .catch(() => {
          // Keep coordinate label fallback
        });
    }
  };

  const startGpsDetection = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable. Enter manual area coordinates below.');
      setShowManual(true);
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const area = `Sector (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
        applyCoords({ lat, lon, area, accuracyM: Math.round(pos.coords.accuracy) });
        onNotify('Area detection active');

        // Keep location updated as user moves
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
        }
        watchIdRef.current = navigator.geolocation.watchPosition(
          (update) => {
            const uLat = Number(update.coords.latitude.toFixed(4));
            const uLon = Number(update.coords.longitude.toFixed(4));
            setCoords({
              lat: uLat,
              lon: uLon,
              area: `Sector (${uLat.toFixed(2)}, ${uLon.toFixed(2)})`,
              accuracyM: Math.round(update.coords.accuracy),
            });
          },
          () => {
            // Keep last good fix silently
          },
          { enableHighAccuracy: false, maximumAge: 15_000, timeout: 10_000 }
        );
      },
      (err) => {
        setLocating(false);
        setShowManual(true);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Location permission denied. Allow location access or enter sector coordinates manually.');
        } else {
          setGeoError('Could not obtain GPS fix. Enter sector coordinates manually to test detection.');
        }
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setGeoError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    const label = manualArea.trim() || `Sector (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
    applyCoords({ lat, lon, area: label, accuracyM: null });
    setShowManual(false);
    onNotify(`Area set to ${label}`);
  };

  // Compute real distance and bearing for all other people/nodes in range
  const nearbyPeople = useMemo(() => {
    if (!coords) return [];
    return presenceMembers
      .filter((m) => m.clientId !== clientIdRef.current)
      .map((m) => {
        const distKm = haversineKm(coords.lat, coords.lon, m.lat, m.lon);
        const brg = bearingDeg(coords.lat, coords.lon, m.lat, m.lon);
        return { ...m, distKm, bearing: brg, compass: compassLabel(brg) };
      })
      .filter((m) => m.distKm <= radiusKm)
      .sort((a, b) => a.distKm - b.distKm);
  }, [coords, presenceMembers, radiusKm]);

  // Nearby geo-tagged Community Feed posts
  const nearbyPosts = useMemo(() => {
    if (!coords) return [];
    return posts
      .filter((p) => typeof p.lat === 'number' && typeof p.lon === 'number')
      .map((p) => {
        const distKm = haversineKm(coords.lat, coords.lon, p.lat as number, p.lon as number);
        const brg = bearingDeg(coords.lat, coords.lon, p.lat as number, p.lon as number);
        return { ...p, distKm, bearing: brg, compass: compassLabel(brg) };
      })
      .filter((p) => p.distKm <= radiusKm)
      .sort((a, b) => a.distKm - b.distKm);
  }, [coords, posts, radiusKm]);

  // Notify cleanly when a brand-new person enters your active area radius
  useEffect(() => {
    if (!detecting || !coords) return;
    const currentSet = new Set(nearbyPeople.map((p) => p.clientId));
    if (!initializedNearbyRef.current) {
      seenNearbyIdsRef.current = currentSet;
      initializedNearbyRef.current = true;
      return;
    }
    for (const person of nearbyPeople) {
      if (!seenNearbyIdsRef.current.has(person.clientId)) {
        onNotify(`${person.displayName} detected ${formatDistance(person.distKm)} away`);
      }
    }
    seenNearbyIdsRef.current = currentSet;
  }, [detecting, coords, nearbyPeople, onNotify]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      onNotify('Copied link — open on another device to test live detection');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onNotify('Clipboard unavailable', 'warn');
    }
  };

  // Convert distance & bearing to SVG radar coordinates
  const radarSize = 220;
  const center = radarSize / 2;
  const maxR = 88;
  const toRadarXY = (distKm: number, bearing: number) => {
    const ratio = Math.min(1, distKm / Math.max(0.1, radiusKm));
    const rad = ((bearing - 90) * Math.PI) / 180;
    return {
      x: center + Math.cos(rad) * ratio * maxR,
      y: center + Math.sin(rad) * ratio * maxR,
    };
  };

  const selectedPerson = nearbyPeople.find((p) => p.clientId === selectedId) || null;
  const totalOnline = presenceMembers.length;

  return (
    <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Radar className="w-4 h-4 text-tactical-accent shrink-0" aria-hidden="true" />
          <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-accent whitespace-nowrap">
            Area Presence Detection
          </h2>
          <span
            className={`text-xs font-mono whitespace-nowrap ${
              detecting ? 'text-emerald-400' : 'text-tactical-muted'
            }`}
          >
            {detecting ? 'ACTIVE' : 'OFF'}
          </span>
          <span className="text-xs font-mono text-tactical-muted tabular-nums whitespace-nowrap">
            · {detecting ? `${nearbyPeople.length} nearby` : `${totalOnline} opted in`}
            {' · '}
            {radiusKm} km radius
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-300 hover:text-white hover:border-tactical-border-hover transition whitespace-nowrap"
          >
            Manual coords
          </button>

          {detecting ? (
            <button
              type="button"
              onClick={stopDetection}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 text-xs font-mono transition whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stop Sharing</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={startGpsDetection}
              disabled={locating}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-tactical-accent hover:bg-emerald-400 text-slate-950 font-mono font-semibold text-xs transition disabled:opacity-60 whitespace-nowrap"
            >
              <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{locating ? 'Locating...' : 'Detect My Area'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls row: handle, radius selector, privacy toggle */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4">
          <label htmlFor="presence-name" className="block text-[11px] font-mono text-tactical-muted mb-1">
            DISPLAY HANDLE
          </label>
          <input
            id="presence-name"
            type="text"
            value={displayName}
            maxLength={36}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Node Operator"
            className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
          />
        </div>

        <div className="md:col-span-4">
          <span className="block text-[11px] font-mono text-tactical-muted mb-1">
            DETECTION RADIUS
          </span>
          <div className="flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5">
            {RADIUS_OPTIONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusKm(r)}
                className={`flex-1 py-1 rounded text-xs font-mono tabular-nums transition ${
                  radiusKm === r
                    ? 'bg-tactical-elevated text-white'
                    : 'text-tactical-muted hover:text-slate-200'
                }`}
              >
                {r}km
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-4 flex items-center md:justify-end h-[34px]">
          <label className="inline-flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={coarsePrivacy}
              onChange={(e) => setCoarsePrivacy(e.target.checked)}
              className="accent-emerald-500"
            />
            <ShieldCheck className="w-3.5 h-3.5 text-tactical-accent shrink-0" aria-hidden="true" />
            <span>Coarse grid (~110m privacy)</span>
          </label>
        </div>
      </div>

      {/* Optional manual coordinate form for desktop/indoor testing */}
      {showManual && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-lg border border-tactical-border bg-tactical-surface p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
        >
          <div className="sm:col-span-3">
            <label htmlFor="manual-lat" className="block text-[11px] font-mono text-tactical-muted mb-1">
              Latitude
            </label>
            <input
              id="manual-lat"
              type="number"
              step="any"
              required
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              placeholder="23.8103"
              className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="manual-lon" className="block text-[11px] font-mono text-tactical-muted mb-1">
              Longitude
            </label>
            <input
              id="manual-lon"
              type="number"
              step="any"
              required
              value={manualLon}
              onChange={(e) => setManualLon(e.target.value)}
              placeholder="90.4125"
              className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="manual-area" className="block text-[11px] font-mono text-tactical-muted mb-1">
              Area label
            </label>
            <input
              id="manual-area"
              type="text"
              value={manualArea}
              onChange={(e) => setManualArea(e.target.value)}
              placeholder="e.g. Downtown Sector"
              className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full py-1.5 px-3 rounded-md bg-tactical-elevated hover:bg-tactical-border border border-tactical-border text-xs font-mono text-tactical-cyan transition"
            >
              Set Area
            </button>
          </div>
        </form>
      )}

      {geoError && (
        <p className="text-xs font-mono text-tactical-amber">{geoError}</p>
      )}

      {/* Radar + Nearby Detected List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pt-1">
        {/* SVG Proximity Radar */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center">
          <div className="relative rounded-full bg-tactical-bg border border-tactical-border p-1">
            <svg
              width={radarSize}
              height={radarSize}
              viewBox={`0 0 ${radarSize} ${radarSize}`}
              role="img"
              aria-label={`Area proximity radar showing ${nearbyPeople.length} people within ${radiusKm} km`}
            >
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <circle
                  key={f}
                  cx={center}
                  cy={center}
                  r={maxR * f}
                  fill="none"
                  stroke="#1E2A3A"
                  strokeWidth="1"
                  strokeDasharray={f < 1 ? '3 3' : undefined}
                />
              ))}
              <line x1={center} y1={center - maxR} x2={center} y2={center + maxR} stroke="#1E2A3A" strokeWidth="1" />
              <line x1={center - maxR} y1={center} x2={center + maxR} y2={center} stroke="#1E2A3A" strokeWidth="1" />

              {/* Cardinal labels */}
              <text x={center} y={13} textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">N</text>
              <text x={center} y={radarSize - 6} textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">S</text>
              <text x={11} y={center + 3} textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">W</text>
              <text x={radarSize - 11} y={center + 3} textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">E</text>

              {/* Center marker (You) */}
              <circle
                cx={center}
                cy={center}
                r={5}
                fill={detecting ? '#10B981' : '#64748B'}
              />
              {detecting && (
                <circle
                  cx={center}
                  cy={center}
                  r={10}
                  fill="none"
                  stroke="#10B981"
                  strokeOpacity="0.4"
                  strokeWidth="1.5"
                />
              )}

              {/* Nearby Community Feed post pins (amber) */}
              {nearbyPosts.map((post) => {
                const pt = toRadarXY(post.distKm, post.bearing);
                return (
                  <g key={post.id}>
                    <title>{`${post.category} (${formatDistance(post.distKm)} ${post.compass})`}</title>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={4}
                      fill="#F59E0B"
                      fillOpacity="0.9"
                    />
                  </g>
                );
              })}

              {/* Real detected people / nodes (cyan) */}
              {nearbyPeople.map((person) => {
                const pt = toRadarXY(person.distKm, person.bearing);
                const selected = selectedId === person.clientId;
                return (
                  <g
                    key={person.clientId}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(person.clientId)}
                  >
                    <title>{`${person.displayName} — ${formatDistance(person.distKm)} ${person.compass}`}</title>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={selected ? 7 : 5}
                      fill="#22D3EE"
                      stroke={selected ? '#FFFFFF' : '#070B12'}
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="mt-2 flex items-center gap-3 text-[11px] font-mono text-tactical-muted">
            <span className="text-emerald-400">You</span>
            <span>·</span>
            <span className="text-tactical-cyan">People ({nearbyPeople.length})</span>
            <span>·</span>
            <span className="text-tactical-amber">Alerts ({nearbyPosts.length})</span>
          </div>
        </div>

        {/* Detected People & Nodes List */}
        <div className="lg:col-span-8 space-y-3">
          {!detecting || !coords ? (
            <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/60 p-5 space-y-2">
              <p className="text-sm font-medium text-slate-200">
                Opt in to detect people in your area
              </p>
              <p className="text-xs text-tactical-muted leading-relaxed">
                Location sharing is strictly opt-in. Click <span className="text-slate-200 font-mono">Detect My Area</span> to broadcast your rounded sector coordinates over WebSockets and see anyone else currently active within your selected radius.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Your active presence row */}
              <div className="rounded-lg border border-tactical-accent/35 bg-tactical-accent/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-tactical-accent shrink-0" aria-hidden="true" />
                  <span className="text-white font-semibold truncate">
                    {displayName.trim() || 'Node Operator'} (You)
                  </span>
                  <span className="text-tactical-muted truncate">· {coords.area}</span>
                </div>
                <span className="text-emerald-400 tabular-nums shrink-0">
                  {coarsePrivacy ? '~110m grid' : 'Precise'}
                </span>
              </div>

              {/* Other detected people */}
              {nearbyPeople.length === 0 ? (
                <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/60 px-4 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                      <Users className="w-3.5 h-3.5 text-tactical-muted" aria-hidden="true" />
                      <span>No other opted-in people detected within {radiusKm} km</span>
                    </div>
                    <p className="text-xs text-tactical-muted">
                      Open this dashboard on another device or tab (or share the link) to verify live WebSocket area detection.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-tactical-border bg-tactical-card text-xs font-mono text-tactical-cyan hover:border-tactical-cyan/40 transition whitespace-nowrap"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copied' : 'Copy link'}</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-tactical-border rounded-lg border border-tactical-border bg-tactical-surface overflow-hidden">
                  {nearbyPeople.map((person) => {
                    const isSelected = selectedId === person.clientId;
                    return (
                      <button
                        key={person.clientId}
                        type="button"
                        onClick={() => setSelectedId(isSelected ? null : person.clientId)}
                        className={`w-full text-left px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 transition ${
                          isSelected ? 'bg-tactical-elevated' : 'hover:bg-tactical-elevated/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-semibold text-white truncate">
                            {person.displayName}
                            {person.aiResources && person.aiResources.length > 0 && (
                              <span className="text-emerald-400 font-normal">
                                {' · '}
                                {person.aiResources.join(', ')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-tactical-muted truncate">
                            {person.area} · {person.source === 'node' ? 'Termux node' : 'Web session'} · {formatRelativeTime(person.lastSeenAt)}
                          </div>
                        </div>
                        <div className="text-xs font-mono text-tactical-cyan tabular-nums shrink-0">
                          {formatDistance(person.distKm)} {person.compass}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedPerson && (
                <p className="text-[11px] font-mono text-tactical-muted">
                  Selected: {selectedPerson.displayName} · approx. {selectedPerson.lat.toFixed(3)}, {selectedPerson.lon.toFixed(3)} ({selectedPerson.coarse ? 'rounded privacy grid' : 'exact'})
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
