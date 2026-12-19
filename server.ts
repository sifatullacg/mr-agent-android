import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

type AgentStatus = 'active' | 'standby';

interface AgentTelemetry {
  id: string;
  name: string;
  role: string;
  status: AgentStatus;
  cpuPct: number;
  memMb: number;
  tasksActive: number;
  queueDepth: number;
  latencyMs: number;
  lastHeartbeat: string;
  cpuHistory: number[];
}

interface BatteryTelemetry {
  levelPct: number | null;
  charging: boolean | null;
  temperatureC: number | null;
  source: 'sysfs' | 'browser-api' | 'unavailable';
  label: string;
  updatedAt: string;
}

interface PeerTelemetry {
  peer_id: string;
  name: string;
  username?: string;
  device?: string;
  base_url: string;
  reachable: boolean;
  latencyMs: number | null;
  lastCheckedAt: string;
  latencyHistory: number[];
  error?: string;
}

interface HostTelemetry {
  hostname: string;
  platform: string;
  arch: string;
  cpuCores: number;
  cpuLoadPct: number;
  loadAvg1m: number;
  memUsedMb: number;
  memTotalMb: number;
  memUsedPct: number;
  processRssMb: number;
  uptimeSec: number;
  connectedClients: number;
  cpuHistory: number[];
  memHistory: number[];
}

interface CommunityPost {
  id: string;
  category: string;
  text: string;
  area: string;
  lat: number | null;
  lon: number | null;
  createdAt: string;
}

interface TelemetryEventEntry {
  id: string;
  timestamp: string;
  kind: 'info' | 'agent' | 'peer' | 'battery' | 'post' | 'presence' | 'emergency';
  message: string;
}

type EmergencySeverity = 'critical' | 'warning' | 'info';

interface EmergencyPeerDelivery {
  peerId: string;
  name: string;
  delivered: boolean;
  detail: string;
}

interface EmergencyAlert {
  id: string;
  severity: EmergencySeverity;
  category: string;
  title: string;
  message: string;
  sender: string;
  area: string;
  lat: number | null;
  lon: number | null;
  targets: {
    peers: boolean;
    agents: boolean;
    community: boolean;
  };
  notifiedClients: number;
  notifiedAgents: string[];
  peerDeliveries: EmergencyPeerDelivery[];
  status: 'active' | 'resolved';
  createdAt: string;
  resolvedAt?: string | null;
}

let emergencyAlerts: EmergencyAlert[] = [];

interface AreaPresenceMember {
  clientId: string;
  displayName: string;
  area: string;
  lat: number;
  lon: number;
  coarse: boolean;
  source: 'browser' | 'node';
  aiResources?: string[];
  lastSeenAt: string;
}

interface AiResourceNode {
  id: string;
  ownerName: string;
  area: string;
  providers: string[];
  models: string[];
  endpoint: string;
  status: 'online' | 'standby';
  source: 'opt-in' | 'auto-probe' | 'node-api';
  lastSeenAt: string;
}

const ALLOWED_AI_PROVIDERS = new Set([
  'ChatGPT',
  'Gemini',
  'Claude',
  'Ollama',
  'LM Studio',
  'OpenAI-compat',
  'Local GPU',
  'Termux Agent',
]);

const aiResourceStore = new Map<string, AiResourceNode>();

function sanitizeProviders(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  for (const item of input) {
    if (typeof item === 'string' && ALLOWED_AI_PROVIDERS.has(item)) {
      seen.add(item);
    }
  }
  return Array.from(seen);
}

function listAiNodes(): AiResourceNode[] {
  return Array.from(aiResourceStore.values()).sort(
    (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
  );
}

const PRESENCE_TTL_MS = 90_000;
const presenceStore = new Map<string, AreaPresenceMember>();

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

function isValidCoord(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function roundCoord(val: number, coarse: boolean): number {
  // 3 decimal places ≈ ~110m privacy grid; 4 decimals ≈ ~11m
  const factor = coarse ? 1000 : 10000;
  return Math.round(val * factor) / factor;
}

function sweepStalePresence(): boolean {
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  let removed = false;
  for (const [id, member] of presenceStore.entries()) {
    if (new Date(member.lastSeenAt).getTime() < cutoff) {
      presenceStore.delete(id);
      removed = true;
    }
  }
  return removed;
}

function listPresence(): AreaPresenceMember[] {
  sweepStalePresence();
  return Array.from(presenceStore.values()).sort(
    (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
  );
}

interface TelemetrySnapshot {
  timestamp: string;
  intervalMs: number;
  host: HostTelemetry;
  battery: BatteryTelemetry;
  agents: AgentTelemetry[];
  peers: PeerTelemetry[];
  events: TelemetryEventEntry[];
}

const HISTORY_LIMIT = 24;
const MAX_EVENTS = 25;

// Track CPU tick deltas using Node's real os.cpus()
let prevCpuTimes = snapshotCpuTimes();
function snapshotCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return { idle, total };
}

function measureCpuUsagePct(): number {
  const current = snapshotCpuTimes();
  const idleDiff = current.idle - prevCpuTimes.idle;
  const totalDiff = current.total - prevCpuTimes.total;
  prevCpuTimes = current;
  if (totalDiff <= 0) return 0;
  const pct = (1 - idleDiff / totalDiff) * 100;
  return Number(Math.max(0, Math.min(100, pct)).toFixed(1));
}

function pushHistory(arr: number[], value: number): number[] {
  const next = [...arr, value];
  if (next.length > HISTORY_LIMIT) next.shift();
  return next;
}

// Read real Linux sysfs battery info if present on host
function readSysfsBattery(): BatteryTelemetry | null {
  const baseDir = '/sys/class/power_supply';
  try {
    if (!fs.existsSync(baseDir)) return null;
    const entries = fs.readdirSync(baseDir).filter((e) => /^BAT/i.test(e));
    if (entries.length === 0) return null;
    const batDir = path.join(baseDir, entries[0]);
    const capPath = path.join(batDir, 'capacity');
    const statusPath = path.join(batDir, 'status');
    if (!fs.existsSync(capPath)) return null;
    const capacity = Number(fs.readFileSync(capPath, 'utf8').trim());
    const status = fs.existsSync(statusPath)
      ? fs.readFileSync(statusPath, 'utf8').trim().toLowerCase()
      : '';
    const tempPath = path.join(batDir, 'temp');
    const temperatureC = fs.existsSync(tempPath)
      ? Number(fs.readFileSync(tempPath, 'utf8').trim()) / 10
      : null;

    if (!Number.isFinite(capacity)) return null;
    return {
      levelPct: Math.max(0, Math.min(100, Math.round(capacity))),
      charging: status === 'charging' || status === 'full',
      temperatureC: temperatureC !== null && Number.isFinite(temperatureC) ? Number(temperatureC.toFixed(1)) : null,
      source: 'sysfs',
      label: `Host (${entries[0]})`,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

// Server-authoritative state
const agentState: AgentTelemetry[] = [
  {
    id: 'assistant',
    name: 'assistant',
    role: 'General Termux operations, status checks, and log digests.',
    status: 'active',
    cpuPct: 0,
    memMb: 42,
    tasksActive: 0,
    queueDepth: 0,
    latencyMs: 0,
    lastHeartbeat: new Date().toISOString(),
    cpuHistory: [],
  },
  {
    id: 'research',
    name: 'research',
    role: 'Structured technical briefings and local document review.',
    status: 'standby',
    cpuPct: 0,
    memMb: 18,
    tasksActive: 0,
    queueDepth: 0,
    latencyMs: 0,
    lastHeartbeat: new Date().toISOString(),
    cpuHistory: [],
  },
  {
    id: 'security',
    name: 'security',
    role: 'Permission audits, listening port scans, and hardening checks.',
    status: 'active',
    cpuPct: 0,
    memMb: 36,
    tasksActive: 0,
    queueDepth: 0,
    latencyMs: 0,
    lastHeartbeat: new Date().toISOString(),
    cpuHistory: [],
  },
  {
    id: 'neighbourhood',
    name: 'neighbourhood',
    role: 'LAN peer discovery, health probes, and remote task forwarding.',
    status: 'standby',
    cpuPct: 0,
    memMb: 21,
    tasksActive: 0,
    queueDepth: 0,
    latencyMs: 0,
    lastHeartbeat: new Date().toISOString(),
    cpuHistory: [],
  },
];

const peerState: PeerTelemetry[] = [
  {
    peer_id: 'samsung-lan-01',
    name: 'Samsung Node',
    username: '@termux-peer',
    device: 'Android / LAN',
    base_url: 'http://192.168.0.104:8000',
    reachable: false,
    latencyMs: null,
    lastCheckedAt: new Date().toISOString(),
    latencyHistory: [],
    error: 'Awaiting LAN reachability',
  },
  {
    peer_id: 'workstation-02',
    name: 'Home Host',
    username: '@ollama-host',
    device: 'Linux Workstation',
    base_url: 'http://192.168.0.103:8000',
    reachable: false,
    latencyMs: null,
    lastCheckedAt: new Date().toISOString(),
    latencyHistory: [],
    error: 'Awaiting LAN reachability',
  },
];

let batteryState: BatteryTelemetry = readSysfsBattery() || {
  levelPct: null,
  charging: null,
  temperatureC: null,
  source: 'unavailable',
  label: 'No host battery sensor',
  updatedAt: new Date().toISOString(),
};

let hostHistoryCpu: number[] = [];
let hostHistoryMem: number[] = [];
let eventsLog: TelemetryEventEntry[] = [];
let broadcastIntervalMs = 2000;

const ALLOWED_POST_CATEGORIES = new Set([
  'General',
  'Safety Alert',
  'Traffic',
  'Power / Utility',
  'Local Event',
  'Help Needed',
]);

let postsStore: CommunityPost[] = [
  {
    id: 'post-seed-1',
    category: 'Power / Utility',
    text: 'Scheduled transformer maintenance near Sector 4 between 14:30 and 15:15. Keep backup UPS units topped up.',
    area: 'Active Sector',
    lat: null,
    lon: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 28).toISOString(),
  },
  {
    id: 'post-seed-2',
    category: 'Local Event',
    text: 'Neighborhood mesh node check-in tonight at 20:00 — feel free to ping Samsung / LAN peers to verify coverage.',
    area: 'Active Sector',
    lat: null,
    lon: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
  },
];

function recordEvent(kind: TelemetryEventEntry['kind'], message: string) {
  const entry: TelemetryEventEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    kind,
    message,
  };
  eventsLog = [entry, ...eventsLog].slice(0, MAX_EVENTS);
  return entry;
}

recordEvent('info', 'Telemetry WebSocket server initialized on /ws/telemetry');

// Attempt a real TCP/HTTP health probe to a peer URL with short timeout
async function probePeer(peer: PeerTelemetry): Promise<PeerTelemetry> {
  const started = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);
  try {
    const res = await fetch(`${peer.base_url.replace(/\/+$/, '')}/health`, {
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - started);
    peer.reachable = res.ok;
    peer.latencyMs = latencyMs;
    peer.error = res.ok ? undefined : `HTTP ${res.status}`;
    peer.latencyHistory = pushHistory(peer.latencyHistory, latencyMs);
  } catch (err) {
    peer.reachable = false;
    peer.latencyMs = null;
    peer.error =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out (900ms)'
        : 'Unreachable from host';
  } finally {
    clearTimeout(timeout);
    peer.lastCheckedAt = new Date().toISOString();
  }
  return peer;
}

// Compute real snapshot from Node OS + current authoritative state
function sampleTelemetry(connectedClients: number): TelemetrySnapshot {
  const nowIso = new Date().toISOString();
  const cpuLoadPct = measureCpuUsagePct();
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = totalBytes - freeBytes;
  const memTotalMb = Math.round(totalBytes / 1024 / 1024);
  const memUsedMb = Math.round(usedBytes / 1024 / 1024);
  const memUsedPct = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0;
  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);

  hostHistoryCpu = pushHistory(hostHistoryCpu, cpuLoadPct);
  hostHistoryMem = pushHistory(hostHistoryMem, memUsedPct);

  // Refresh sysfs battery if host has one (don't overwrite fresh browser battery reports)
  const sysBat = readSysfsBattery();
  if (sysBat) {
    batteryState = sysBat;
  }

  // Distribute observed process/host load proportionally to active agents
  const activeCount = Math.max(1, agentState.filter((a) => a.status === 'active').length);
  for (const agent of agentState) {
    const share = agent.status === 'active' ? 1 / activeCount : 0.02;
    agent.cpuPct = Number((cpuLoadPct * share).toFixed(1));
    agent.memMb = agent.status === 'active'
      ? Math.max(24, Math.round(rssMb / (activeCount + 0.5)))
      : Math.max(12, Math.round(rssMb * 0.08));
    agent.latencyMs = agent.status === 'active'
      ? Math.round(os.loadavg()[0] * 10 + 1)
      : 0;
    agent.lastHeartbeat = nowIso;
    agent.cpuHistory = pushHistory(agent.cpuHistory, agent.cpuPct);
  }

  const host: HostTelemetry = {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    cpuCores: os.cpus().length,
    cpuLoadPct,
    loadAvg1m: Number(os.loadavg()[0].toFixed(2)),
    memUsedMb,
    memTotalMb,
    memUsedPct,
    processRssMb: rssMb,
    uptimeSec: Math.floor(os.uptime()),
    connectedClients,
    cpuHistory: hostHistoryCpu,
    memHistory: hostHistoryMem,
  };

  return {
    timestamp: nowIso,
    intervalMs: broadcastIntervalMs,
    host,
    battery: batteryState,
    agents: agentState.map((a) => ({ ...a })),
    peers: peerState.map((p) => ({ ...p })),
    events: eventsLog.slice(0, 10),
  };
}

function isValidExternalReport(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/telemetry' });

  const broadcast = (payload: unknown) => {
    const raw = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  // REST: Community Feed endpoints
  app.get('/api/posts', (_req, res) => {
    res.json({ posts: postsStore });
  });

  app.post('/api/posts', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const rawCategory = typeof body?.category === 'string' ? body.category.trim() : 'General';
    const rawArea = typeof body?.area === 'string' ? body.area.trim() : 'Active Sector';
    const lat = typeof body?.lat === 'number' && Number.isFinite(body.lat) ? body.lat : null;
    const lon = typeof body?.lon === 'number' && Number.isFinite(body.lon) ? body.lon : null;

    if (!rawText || rawText.length > 500) {
      res.status(400).json({ error: 'Post update must be between 1 and 500 characters.' });
      return;
    }

    const post: CommunityPost = {
      id: crypto.randomUUID(),
      category: ALLOWED_POST_CATEGORIES.has(rawCategory) ? rawCategory : 'General',
      text: rawText,
      area: rawArea.slice(0, 80) || 'Active Sector',
      lat,
      lon,
      createdAt: new Date().toISOString(),
    };

    postsStore = [post, ...postsStore].slice(0, 100);
    recordEvent('post', `Community post published (${post.category})`);
    broadcast({ type: 'post:created', post });
    res.status(201).json({ post });
  });

  // REST: Telemetry snapshot
  app.get('/api/telemetry/snapshot', (_req, res) => {
    res.json(sampleTelemetry(wss.clients.size));
  });

  // REST: External Termux/Mr AGENT node telemetry ingest
  app.post('/api/telemetry/ingest', (req, res) => {
    if (!isValidExternalReport(req.body)) {
      res.status(400).json({ error: 'Invalid telemetry payload.' });
      return;
    }
    const body = req.body;
    if (body.battery && typeof body.battery === 'object') {
      const bat = body.battery as Record<string, unknown>;
      const level = typeof bat.levelPct === 'number' ? Math.max(0, Math.min(100, Math.round(bat.levelPct))) : null;
      batteryState = {
        levelPct: level,
        charging: typeof bat.charging === 'boolean' ? bat.charging : null,
        temperatureC: typeof bat.temperatureC === 'number' ? Number(bat.temperatureC.toFixed(1)) : null,
        source: 'browser-api',
        label: typeof bat.label === 'string' ? bat.label.slice(0, 40) : 'Remote node',
        updatedAt: new Date().toISOString(),
      };
      recordEvent('battery', `Ingested battery telemetry (${level ?? '—'}%)`);
    }
    broadcast({ type: 'telemetry:tick', data: sampleTelemetry(wss.clients.size) });
    res.json({ ok: true });
  });

  // REST: Query people/nodes detected in an area (Haversine radius filter)
  app.get('/api/presence', (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const radiusKm = Math.max(0.5, Math.min(200, Number(req.query.radiusKm) || 5));
    const all = listPresence();

    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      const nearby = all
        .map((m) => ({ ...m, distanceKm: Number(haversineKm(lat, lon, m.lat, m.lon).toFixed(2)) }))
        .filter((m) => m.distanceKm <= radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm);
      res.json({ members: nearby, totalActive: all.length, radiusKm });
      return;
    }

    res.json({ members: all, totalActive: all.length, radiusKm });
  });

  // REST: Check-in endpoint for external Mr AGENT / Termux nodes
  app.post('/api/presence/checkin', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawId = typeof body?.clientId === 'string' ? body.clientId.trim().slice(0, 64) : '';
    const displayName =
      typeof body?.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 36)
        : 'Node Operator';
    const area =
      typeof body?.area === 'string' && body.area.trim()
        ? body.area.trim().slice(0, 60)
        : 'Nearby Sector';
    const coarse = body?.coarse !== false;

    if (!rawId || !isValidCoord(body?.lat, body?.lon)) {
      res.status(400).json({ error: 'Provide valid clientId, lat, and lon.' });
      return;
    }

    const latVal = body.lat as number;
    const lonVal = body.lon as number;
    const member: AreaPresenceMember = {
      clientId: rawId,
      displayName,
      area,
      lat: roundCoord(latVal, coarse),
      lon: roundCoord(lonVal, coarse),
      coarse,
      source: body?.source === 'browser' ? 'browser' : 'node',
      lastSeenAt: new Date().toISOString(),
    };
    presenceStore.set(rawId, member);
    recordEvent('presence', `Area check-in: ${member.displayName} (${member.area})`);
    broadcast({ type: 'presence:sync', members: listPresence() });
    res.json({ ok: true, member });
  });

  // Helper: decode basic XML entities safely for RSS plain text
  const decodeXml = (str: string): string =>
    str
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/<[^>]*>/g, '')
      .trim();

  const wmoConditionLabel = (code: number): string => {
    if (code === 0) return 'Clear sky';
    if (code === 1) return 'Mainly clear';
    if (code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if (code === 45 || code === 48) return 'Foggy';
    if (code >= 51 && code <= 57) return 'Drizzle';
    if (code === 61 || code === 63) return 'Rain';
    if (code === 65) return 'Heavy rain';
    if (code === 66 || code === 67) return 'Freezing rain';
    if (code >= 71 && code <= 77) return 'Snow';
    if (code >= 80 && code <= 81) return 'Rain showers';
    if (code === 82) return 'Violent rain showers';
    if (code === 85 || code === 86) return 'Snow showers';
    if (code === 95) return 'Thunderstorm';
    if (code === 96 || code === 99) return 'Thunderstorm with hail';
    return 'Conditions observed';
  };

  // REST: Reverse-geocode lat/lon into readable local area name via OpenStreetMap Nominatim
  app.get('/api/local/context', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!isValidCoord(lat, lon)) {
      res.status(400).json({ error: 'Valid lat and lon required.' });
      return;
    }
    const fallbackLabel = `Sector (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&zoom=12`,
        {
          signal: controller.signal,
          headers: { 'User-Agent': 'MrAgentCommandCenter/1.0' },
        }
      );
      clearTimeout(timeout);
      if (!r.ok) {
        res.json({ area: fallbackLabel, city: null, region: null, country: null });
        return;
      }
      const data = (await r.json()) as {
        address?: {
          suburb?: string;
          neighbourhood?: string;
          city?: string;
          town?: string;
          village?: string;
          county?: string;
          state?: string;
          country?: string;
        };
      };
      const addr = data.address || {};
      const city = addr.city || addr.town || addr.village || addr.county || null;
      const local = addr.neighbourhood || addr.suburb || city;
      const labelParts = [local, addr.state && addr.state !== local ? addr.state : addr.country].filter(Boolean);
      res.json({
        area: labelParts.join(', ') || fallbackLabel,
        city: city || local || null,
        region: addr.state || null,
        country: addr.country || null,
      });
    } catch {
      res.json({ area: fallbackLabel, city: null, region: null, country: null });
    }
  });

  // REST: Live weather & weather alerts (Open-Meteo + US NWS alerts when applicable)
  app.get('/api/local/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!isValidCoord(lat, lon)) {
      res.status(400).json({ error: 'Valid lat and lon required.' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(lat))}` +
        `&longitude=${encodeURIComponent(String(lon))}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_gusts_10m` +
        `&hourly=precipitation_probability,weather_code&forecast_days=1&timezone=auto`;
      const wxRes = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!wxRes.ok) {
        res.status(502).json({ error: 'Weather service temporarily unavailable.' });
        return;
      }
      const wx = (await wxRes.json()) as {
        timezone?: string;
        current?: {
          time: string;
          temperature_2m: number;
          relative_humidity_2m: number;
          apparent_temperature: number;
          precipitation: number;
          weather_code: number;
          wind_speed_10m: number;
          wind_gusts_10m: number;
        };
        hourly?: {
          time?: string[];
          precipitation_probability?: number[];
          weather_code?: number[];
        };
      };

      const cur = wx.current;
      if (!cur) {
        res.status(502).json({ error: 'Weather data incomplete.' });
        return;
      }

      const hourlyTimes = wx.hourly?.time || [];
      const hourlyPrecip = wx.hourly?.precipitation_probability || [];
      const hourlyCodes = wx.hourly?.weather_code || [];
      const startIdx = Math.max(0, hourlyTimes.findIndex((t) => t >= cur.time.slice(0, 13)));
      const next6Precip = hourlyPrecip.slice(startIdx, startIdx + 6);
      const next6Codes = hourlyCodes.slice(startIdx, startIdx + 6);
      const peakPrecipPct = next6Precip.length > 0 ? Math.max(...next6Precip) : 0;

      const alerts: {
        id: string;
        severity: 'high' | 'moderate' | 'info';
        source: 'official' | 'advisory';
        title: string;
        description: string;
      }[] = [];

      // Attempt US NWS official active alerts (fast fail for non-US coords)
      try {
        const nwsCtrl = new AbortController();
        const nwsTimeout = setTimeout(() => nwsCtrl.abort(), 3000);
        const nwsRes = await fetch(
          `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`,
          {
            signal: nwsCtrl.signal,
            headers: {
              'User-Agent': 'MrAgentCommandCenter/1.0',
              Accept: 'application/geo+json',
            },
          }
        );
        clearTimeout(nwsTimeout);
        if (nwsRes.ok) {
          const nws = (await nwsRes.json()) as {
            features?: Array<{
              id?: string;
              properties?: {
                event?: string;
                headline?: string;
                severity?: string;
              };
            }>;
          };
          for (const feat of (nws.features || []).slice(0, 4)) {
            const p = feat.properties;
            if (!p?.event) continue;
            const sev = (p.severity || '').toLowerCase();
            alerts.push({
              id: feat.id || p.event,
              severity: sev === 'extreme' || sev === 'severe' ? 'high' : 'moderate',
              source: 'official',
              title: p.event,
              description: p.headline || 'Official National Weather Service alert active for your coordinates.',
            });
          }
        }
      } catch {
        // Non-US coordinates or NWS unreachable — skip cleanly
      }

      // Derive real forecast-based advisories if no official alert already covers them
      if (cur.weather_code >= 95 || next6Codes.some((c) => c >= 95)) {
        alerts.push({
          id: 'adv-storm',
          severity: 'high',
          source: 'advisory',
          title: 'Thunderstorm activity expected',
          description: 'Current conditions or the next 6-hour forecast indicates thunderstorm activity nearby.',
        });
      }
      if (cur.wind_gusts_10m >= 45) {
        alerts.push({
          id: 'adv-wind',
          severity: 'moderate',
          source: 'advisory',
          title: 'Strong wind gusts',
          description: `Wind gusts reaching ${Math.round(cur.wind_gusts_10m)} km/h observed.`,
        });
      }
      if (cur.temperature_2m >= 36) {
        alerts.push({
          id: 'adv-heat',
          severity: 'moderate',
          source: 'advisory',
          title: 'High heat advisory',
          description: `Current temperature is ${cur.temperature_2m.toFixed(1)}°C (feels like ${cur.apparent_temperature.toFixed(1)}°C).`,
        });
      }
      if (cur.temperature_2m <= 0) {
        alerts.push({
          id: 'adv-freeze',
          severity: 'moderate',
          source: 'advisory',
          title: 'Freezing conditions',
          description: `Temperature is at or below freezing (${cur.temperature_2m.toFixed(1)}°C).`,
        });
      }
      if (peakPrecipPct >= 75 && !alerts.some((a) => a.id === 'adv-storm')) {
        alerts.push({
          id: 'adv-rain',
          severity: 'info',
          source: 'advisory',
          title: 'High rain likelihood',
          description: `Precipitation probability peaks at ${peakPrecipPct}% over the next 6 hours.`,
        });
      }

      res.json({
        updatedAt: new Date().toISOString(),
        timezone: wx.timezone || 'UTC',
        current: {
          tempC: cur.temperature_2m,
          feelsLikeC: cur.apparent_temperature,
          humidityPct: cur.relative_humidity_2m,
          windKmh: cur.wind_speed_10m,
          gustsKmh: cur.wind_gusts_10m,
          precipitationMm: cur.precipitation,
          condition: wmoConditionLabel(cur.weather_code),
          weatherCode: cur.weather_code,
          peakPrecipPct,
        },
        alerts,
      });
    } catch {
      res.status(502).json({ error: 'Unable to fetch live weather data.' });
    }
  });

  // REST: Live local news headlines via Google News RSS
  app.get('/api/local/news', async (req, res) => {
    const rawQuery = typeof req.query.query === 'string' ? req.query.query.trim() : '';
    const query = rawQuery.slice(0, 80);
    if (!query) {
      res.json({ query: '', articles: [] });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
      const r = await fetch(rssUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 MrAgentCommandCenter/1.0' },
      });
      clearTimeout(timeout);
      if (!r.ok) {
        res.status(502).json({ error: 'News feed unavailable.', articles: [] });
        return;
      }
      const xml = await r.text();
      const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
      const articles = items.slice(0, 8).map((block) => {
        const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
        const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
        const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
        const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';
        const fullTitle = decodeXml(titleRaw);
        const source = decodeXml(sourceRaw);
        const cleanTitle =
          source && fullTitle.endsWith(` - ${source}`)
            ? fullTitle.slice(0, -(` - ${source}`.length)).trim()
            : fullTitle;
        const safeLink = decodeXml(linkRaw);
        return {
          title: cleanTitle,
          source: source || 'Local news',
          link: /^https?:\/\//i.test(safeLink) ? safeLink : '',
          pubDate: decodeXml(pubDateRaw),
        };
      }).filter((a) => a.title && a.link);

      res.json({ query, articles, updatedAt: new Date().toISOString() });
    } catch {
      res.status(502).json({ error: 'Unable to fetch local news feed.', articles: [] });
    }
  });

  // REST: AI Resource Pool — list registered phone/home AI nodes
  app.get('/api/ai-nodes', (_req, res) => {
    res.json({ nodes: listAiNodes() });
  });

  // REST: AI Resource Pool — self-register from browser, Termux, or home PC
  app.post('/api/ai-nodes/register', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawId = typeof body?.id === 'string' && body.id.trim()
      ? body.id.trim().slice(0, 64)
      : `ai-${crypto.randomUUID().slice(0, 8)}`;
    const ownerName = typeof body?.ownerName === 'string' && body.ownerName.trim()
      ? body.ownerName.trim().slice(0, 40)
      : 'Household Node';
    const area = typeof body?.area === 'string' && body.area.trim()
      ? body.area.trim().slice(0, 60)
      : 'Active Sector';
    const providers = sanitizeProviders(body?.providers);
    if (providers.length === 0) {
      res.status(400).json({ error: 'Select at least one AI resource to register.' });
      return;
    }
    const models = Array.isArray(body?.models)
      ? body.models
          .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
          .map((m) => m.trim().slice(0, 48))
          .slice(0, 12)
      : [];
    const endpointRaw = typeof body?.endpoint === 'string' ? body.endpoint.trim().slice(0, 160) : '';
    const endpoint = endpointRaw && /^https?:\/\//i.test(endpointRaw) ? endpointRaw : '';
    const status = body?.status === 'standby' ? 'standby' : 'online';
    const source = body?.source === 'node-api' ? 'node-api' : 'opt-in';

    const node: AiResourceNode = {
      id: rawId,
      ownerName,
      area,
      providers,
      models,
      endpoint,
      status,
      source,
      lastSeenAt: new Date().toISOString(),
    };
    aiResourceStore.set(rawId, node);
    recordEvent('info', `AI resource registered: ${ownerName} (${providers.join(', ')})`);
    broadcast({ type: 'ai:sync', nodes: listAiNodes() });
    res.status(201).json({ node });
  });

  // REST: Remove an AI node from the pool
  app.delete('/api/ai-nodes/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (aiResourceStore.delete(id)) {
      broadcast({ type: 'ai:sync', nodes: listAiNodes() });
      res.json({ ok: true });
      return;
    }
    res.status(404).json({ error: 'AI node not found.' });
  });

  // REST: Real auto-probe of running local AI services (Ollama / LM Studio / custom OpenAI-compat URL)
  app.post('/api/ai-nodes/probe', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const customUrl = typeof body?.customUrl === 'string' ? body.customUrl.trim() : '';
    const ownerName =
      typeof body?.ownerName === 'string' && body.ownerName.trim()
        ? body.ownerName.trim().slice(0, 40)
        : os.hostname();
    const area =
      typeof body?.area === 'string' && body.area.trim()
        ? body.area.trim().slice(0, 60)
        : 'Local Host / LAN';

    const targets: Array<{ id: string; provider: string; url: string; kind: 'ollama' | 'openai' }> = [
      { id: 'probe-ollama-local', provider: 'Ollama', url: 'http://127.0.0.1:11434/api/tags', kind: 'ollama' },
      { id: 'probe-lmstudio-local', provider: 'LM Studio', url: 'http://127.0.0.1:1234/v1/models', kind: 'openai' },
    ];

    if (customUrl && /^https?:\/\//i.test(customUrl)) {
      const clean = customUrl.replace(/\/+$/, '');
      const isOllama = clean.includes(':11434');
      targets.push({
        id: `probe-custom-${crypto.createHash('sha1').update(clean).digest('hex').slice(0, 8)}`,
        provider: isOllama ? 'Ollama' : 'OpenAI-compat',
        url: isOllama ? `${clean}/api/tags` : `${clean.endsWith('/v1') ? clean : `${clean}/v1`}/models`,
        kind: isOllama ? 'ollama' : 'openai',
      });
    }

    const found: AiResourceNode[] = [];
    const results: Array<{ url: string; provider: string; reachable: boolean; models: number; error?: string }> = [];

    for (const t of targets) {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 900);
      try {
        const r = await fetch(t.url, { signal: ctrl.signal });
        clearTimeout(timeout);
        if (!r.ok) {
          results.push({ url: t.url, provider: t.provider, reachable: false, models: 0, error: `HTTP ${r.status}` });
          continue;
        }
        const json = (await r.json()) as {
          models?: Array<{ name?: string }>;
          data?: Array<{ id?: string }>;
        };
        const models =
          t.kind === 'ollama'
            ? (json.models || []).map((m) => m.name || '').filter(Boolean).slice(0, 12)
            : (json.data || []).map((m) => m.id || '').filter(Boolean).slice(0, 12);
        const node: AiResourceNode = {
          id: t.id,
          ownerName,
          area,
          providers: [t.provider],
          models,
          endpoint: t.url.replace(/\/(api\/tags|v1\/models|models)$/, ''),
          status: 'online',
          source: 'auto-probe',
          lastSeenAt: new Date().toISOString(),
        };
        aiResourceStore.set(node.id, node);
        found.push(node);
        results.push({ url: t.url, provider: t.provider, reachable: true, models: models.length });
      } catch (err) {
        clearTimeout(timeout);
        results.push({
          url: t.url,
          provider: t.provider,
          reachable: false,
          models: 0,
          error: err instanceof Error && err.name === 'AbortError' ? 'Timed out' : 'Not running / unreachable',
        });
      }
    }

    if (found.length > 0) {
      recordEvent('info', `Auto-probe discovered ${found.length} running local AI endpoint(s)`);
      broadcast({ type: 'ai:sync', nodes: listAiNodes() });
    }

    res.json({ found, results, nodes: listAiNodes() });
  });

  // REST: List emergency broadcasts
  app.get('/api/emergency/alerts', (_req, res) => {
    res.json({ alerts: emergencyAlerts });
  });

  // REST: Trigger instant emergency broadcast to peers, agents, WebSocket subscribers, and optionally Community Feed
  app.post('/api/emergency/broadcast', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawSeverity = typeof body?.severity === 'string' ? body.severity : 'warning';
    const severity: EmergencySeverity =
      rawSeverity === 'critical' || rawSeverity === 'info' ? rawSeverity : 'warning';
    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim().slice(0, 40)
        : 'Safety';
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 90) : '';
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 400) : '';
    const sender =
      typeof body?.sender === 'string' && body.sender.trim()
        ? body.sender.trim().slice(0, 40)
        : 'Command Operator';
    const area =
      typeof body?.area === 'string' && body.area.trim()
        ? body.area.trim().slice(0, 60)
        : 'Active Sector';
    const lat = typeof body?.lat === 'number' && Number.isFinite(body.lat) ? body.lat : null;
    const lon = typeof body?.lon === 'number' && Number.isFinite(body.lon) ? body.lon : null;

    if (!title || !message) {
      res.status(400).json({ error: 'Alert headline and message are required.' });
      return;
    }

    const targetsObj = (body?.targets && typeof body.targets === 'object'
      ? body.targets
      : {}) as Record<string, unknown>;
    const targets = {
      peers: targetsObj.peers !== false,
      agents: targetsObj.agents !== false,
      community: targetsObj.community === true,
    };

    const notifiedAgents: string[] = [];
    if (targets.agents) {
      for (const a of agentState) {
        if (a.id === 'neighbourhood' || a.id === 'security' || a.id === 'assistant') {
          a.status = 'active';
          a.tasksActive += 1;
          a.lastHeartbeat = new Date().toISOString();
          notifiedAgents.push(a.name);
        }
      }
      setTimeout(() => {
        for (const a of agentState) {
          if (notifiedAgents.includes(a.name)) {
            a.tasksActive = Math.max(0, a.tasksActive - 1);
          }
        }
        broadcast({ type: 'telemetry:tick', data: sampleTelemetry(wss.clients.size) });
      }, 2200);
    }

    const peerDeliveries: EmergencyPeerDelivery[] = [];
    if (targets.peers) {
      await Promise.all(
        peerState.map(async (peer) => {
          const ctrl = new AbortController();
          const timeout = setTimeout(() => ctrl.abort(), 850);
          try {
            const url = `${peer.base_url.replace(/\/+$/, '')}/tasks`;
            const pushRes = await fetch(url, {
              method: 'POST',
              signal: ctrl.signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                agent: 'neighbourhood',
                task: `[EMERGENCY ${severity.toUpperCase()}] ${title}: ${message}`,
                auto_activate: true,
              }),
            });
            clearTimeout(timeout);
            peerDeliveries.push({
              peerId: peer.peer_id,
              name: peer.name,
              delivered: pushRes.ok,
              detail: pushRes.ok ? 'Alert delivered' : `HTTP ${pushRes.status}`,
            });
          } catch (err) {
            clearTimeout(timeout);
            peerDeliveries.push({
              peerId: peer.peer_id,
              name: peer.name,
              delivered: false,
              detail:
                err instanceof Error && err.name === 'AbortError'
                  ? 'Timed out'
                  : 'Peer offline / unreachable',
            });
          }
        })
      );
    }

    const alert: EmergencyAlert = {
      id: `emg-${crypto.randomUUID().slice(0, 8)}`,
      severity,
      category,
      title,
      message,
      sender,
      area,
      lat,
      lon,
      targets,
      notifiedClients: wss.clients.size,
      notifiedAgents,
      peerDeliveries,
      status: 'active',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };

    emergencyAlerts = [alert, ...emergencyAlerts].slice(0, 20);
    recordEvent('emergency', `Emergency broadcast (${severity.toUpperCase()}): ${title}`);

    if (targets.community) {
      const post: CommunityPost = {
        id: crypto.randomUUID(),
        category: 'Safety Alert',
        text: `[${severity.toUpperCase()}] ${title} — ${message}`,
        area,
        lat,
        lon,
        createdAt: alert.createdAt,
      };
      postsStore = [post, ...postsStore].slice(0, 100);
      broadcast({ type: 'post:created', post });
    }

    broadcast({ type: 'emergency:alert', alert });
    broadcast({ type: 'telemetry:tick', data: sampleTelemetry(wss.clients.size) });
    res.status(201).json({ alert });
  });

  // REST: Resolve an active emergency alert across all connected clients
  app.post('/api/emergency/:id/resolve', (req, res) => {
    const id = String(req.params.id || '');
    const existing = emergencyAlerts.find((a) => a.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    existing.status = 'resolved';
    existing.resolvedAt = new Date().toISOString();
    recordEvent('emergency', `Emergency alert resolved: ${existing.title}`);
    broadcast({ type: 'emergency:sync', alerts: emergencyAlerts });
    res.json({ alert: existing });
  });

  // WebSocket handling
  let streamTimer: NodeJS.Timeout | null = null;
  const restartTimer = () => {
    if (streamTimer) clearInterval(streamTimer);
    streamTimer = setInterval(() => {
      if (wss.clients.size === 0) return;
      broadcast({
        type: 'telemetry:tick',
        data: sampleTelemetry(wss.clients.size),
      });
    }, broadcastIntervalMs);
  };
  restartTimer();

  // Periodic stale presence sweep
  const presenceSweepTimer = setInterval(() => {
    if (sweepStalePresence()) {
      broadcast({ type: 'presence:sync', members: listPresence() });
    }
  }, 15_000);
  void presenceSweepTimer;

  wss.on('connection', (socket) => {
    let socketPresenceClientId: string | null = null;
    recordEvent('info', `Telemetry subscriber connected (${wss.clients.size} active)`);
    socket.send(
      JSON.stringify({
        type: 'telemetry:init',
        data: sampleTelemetry(wss.clients.size),
      })
    );
    socket.send(
      JSON.stringify({
        type: 'presence:sync',
        members: listPresence(),
      })
    );
    socket.send(
      JSON.stringify({
        type: 'ai:sync',
        nodes: listAiNodes(),
      })
    );
    socket.send(
      JSON.stringify({
        type: 'emergency:sync',
        alerts: emergencyAlerts,
      })
    );

    socket.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        socket.send(
          JSON.stringify({
            type: 'pong',
            clientTs: typeof msg.clientTs === 'number' ? msg.clientTs : Date.now(),
            serverTs: Date.now(),
          })
        );
        return;
      }

      if (type === 'stream:set-interval') {
        const requested = Number(msg.intervalMs);
        if ([1000, 2000, 5000].includes(requested)) {
          broadcastIntervalMs = requested;
          restartTimer();
          recordEvent('info', `Stream interval set to ${requested / 1000}s`);
          broadcast({
            type: 'telemetry:tick',
            data: sampleTelemetry(wss.clients.size),
          });
        }
        return;
      }

      if (type === 'agent:set-status') {
        const agentId = typeof msg.agentId === 'string' ? msg.agentId : '';
        const status = msg.status === 'active' ? 'active' : 'standby';
        const target = agentState.find((a) => a.id === agentId);
        if (target) {
          target.status = status;
          target.lastHeartbeat = new Date().toISOString();
          recordEvent('agent', `Agent ${target.name} set to ${status}`);
          broadcast({
            type: 'telemetry:tick',
            data: sampleTelemetry(wss.clients.size),
          });
        }
        return;
      }

      if (type === 'peer:ping') {
        const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
        const peer = peerState.find((p) => p.peer_id === peerId);
        if (peer) {
          await probePeer(peer);
          recordEvent(
            'peer',
            peer.reachable
              ? `Peer ${peer.name} responded in ${peer.latencyMs}ms`
              : `Peer ${peer.name} unreachable (${peer.error || 'timeout'})`
          );
          broadcast({
            type: 'telemetry:tick',
            data: sampleTelemetry(wss.clients.size),
          });
        }
        return;
      }

      if (type === 'battery:report') {
        const level =
          typeof msg.levelPct === 'number' && Number.isFinite(msg.levelPct)
            ? Math.max(0, Math.min(100, Math.round(msg.levelPct)))
            : null;
        if (level !== null) {
          batteryState = {
            levelPct: level,
            charging: typeof msg.charging === 'boolean' ? msg.charging : null,
            temperatureC:
              typeof msg.temperatureC === 'number' && Number.isFinite(msg.temperatureC)
                ? Number(msg.temperatureC.toFixed(1))
                : null,
            source: 'browser-api',
            label: 'Client Device Battery',
            updatedAt: new Date().toISOString(),
          };
          broadcast({
            type: 'telemetry:tick',
            data: sampleTelemetry(wss.clients.size),
          });
        }
        return;
      }

      if (type === 'presence:announce') {
        const clientId = typeof msg.clientId === 'string' ? msg.clientId.trim().slice(0, 64) : '';
        if (!clientId || !isValidCoord(msg.lat, msg.lon)) return;
        const displayName =
          typeof msg.displayName === 'string' && msg.displayName.trim()
            ? msg.displayName.trim().slice(0, 36)
            : 'Area Member';
        const area =
          typeof msg.area === 'string' && msg.area.trim()
            ? msg.area.trim().slice(0, 60)
            : 'Active Sector';
        const coarse = msg.coarse !== false;
        const isNew = !presenceStore.has(clientId);
        socketPresenceClientId = clientId;
        const member: AreaPresenceMember = {
          clientId,
          displayName,
          area,
          lat: roundCoord(msg.lat as number, coarse),
          lon: roundCoord(msg.lon as number, coarse),
          coarse,
          source: 'browser',
          aiResources: sanitizeProviders(msg.aiResources),
          lastSeenAt: new Date().toISOString(),
        };
        presenceStore.set(clientId, member);
        if (isNew) {
          recordEvent('presence', `Detected in area: ${displayName} (${area})`);
        }
        broadcast({ type: 'presence:sync', members: listPresence() });
        return;
      }

      if (type === 'presence:heartbeat') {
        const clientId = typeof msg.clientId === 'string' ? msg.clientId.trim() : '';
        const existing = presenceStore.get(clientId);
        if (existing) {
          existing.lastSeenAt = new Date().toISOString();
        }
        return;
      }

      if (type === 'presence:leave') {
        const clientId = typeof msg.clientId === 'string' ? msg.clientId.trim() : '';
        if (clientId && presenceStore.delete(clientId)) {
          if (socketPresenceClientId === clientId) socketPresenceClientId = null;
          recordEvent('presence', 'Session left area detection');
          broadcast({ type: 'presence:sync', members: listPresence() });
        }
        return;
      }

      if (type === 'task:dispatched') {
        const agentId = typeof msg.agentId === 'string' ? msg.agentId : '';
        const target = agentState.find((a) => a.id === agentId);
        if (target) {
          target.tasksActive += 1;
          target.lastHeartbeat = new Date().toISOString();
          recordEvent('agent', `Task dispatched to ${target.name}`);
          broadcast({
            type: 'telemetry:tick',
            data: sampleTelemetry(wss.clients.size),
          });
          setTimeout(() => {
            target.tasksActive = Math.max(0, target.tasksActive - 1);
            broadcast({
              type: 'telemetry:tick',
              data: sampleTelemetry(wss.clients.size),
            });
          }, 1800);
        }
      }
    });

    socket.on('close', () => {
      if (socketPresenceClientId && presenceStore.delete(socketPresenceClientId)) {
        broadcast({ type: 'presence:sync', members: listPresence() });
      }
      recordEvent('info', `Telemetry subscriber disconnected (${wss.clients.size} active)`);
    });
  });

  // Mount Vite middleware in dev, static dist in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Mr AGENT Command Center server listening on http://localhost:${PORT}`);
  });
}

void startServer();
