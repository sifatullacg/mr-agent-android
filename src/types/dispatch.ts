export enum AgentId {
  ASSISTANT = 'assistant',
  RESEARCH = 'research',
  SECURITY = 'security',
  NEIGHBOURHOOD = 'neighbourhood',
}

export enum ShortcutCategory {
  HEALTH = 'health',
  SECURITY = 'security',
  LOGS = 'logs',
  NETWORK = 'network',
  RESEARCH = 'research',
  MAINTENANCE = 'maintenance',
}

export enum ShortcutIconName {
  ACTIVITY = 'activity',
  SHIELD = 'shield',
  FILE_TEXT = 'file-text',
  NETWORK = 'network',
  SEARCH = 'search',
  HARD_DRIVE = 'hard-drive',
  TERMINAL = 'terminal',
  REFRESH = 'refresh',
  LOCK = 'lock',
  CPU = 'cpu',
  ZAP = 'zap',
  WRENCH = 'wrench',
  RADAR = 'radar',
  BOOK_OPEN = 'book-open',
}

export enum ToolbarLayoutMode {
  WRAP = 'wrap',
  SCROLL = 'scroll',
}

export enum ToolbarDensity {
  COMFORTABLE = 'comfortable',
  COMPACT = 'compact',
}

export interface AgentInfo {
  name: string;
  role: string;
  status: 'active' | 'standby';
}

export interface PeerNode {
  peer_id: string;
  name: string;
  username?: string;
  device?: string;
  base_url?: string;
}

export interface PeerHealth {
  reachable: boolean;
  latency_ms?: number;
  error?: string;
}

export interface LlmConfig {
  provider: 'local' | 'openai_compat' | 'ollama' | 'gemini';
  base_url: string;
  model: string;
  api_key?: string;
}

export interface TaskItem {
  id: string;
  agent_name: string;
  target?: string;
  task?: string;
  status: string;
  created_at?: string;
  result?: unknown;
  error?: string | null;
}

export interface ShortcutPreset {
  id: string;
  label: string;
  description: string;
  agent: string;
  executionTarget: string; // 'local' | 'keep' | peer_id
  prompt: string;
  category: ShortcutCategory;
  icon: ShortcutIconName;
  pinned: boolean;
  autoRun: boolean;
  autoActivate: boolean;
  order: number;
  variableDefaults: Record<string, string>;
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  isBuiltIn?: boolean;
}

export interface ToolbarSettings {
  layout: ToolbarLayoutMode;
  density: ToolbarDensity;
  showIcons: boolean;
  showHotkeys: boolean;
  showCategoryFilter: boolean;
  showAgentTag: boolean;
  activeCategory: 'all' | ShortcutCategory;
}

export interface AgentTelemetry {
  id: string;
  name: string;
  role: string;
  status: 'active' | 'standby';
  cpuPct: number;
  memMb: number;
  tasksActive: number;
  queueDepth: number;
  latencyMs: number;
  lastHeartbeat: string;
  cpuHistory: number[];
}

export interface BatteryTelemetry {
  levelPct: number | null;
  charging: boolean | null;
  temperatureC: number | null;
  source: 'sysfs' | 'browser-api' | 'unavailable';
  label: string;
  updatedAt: string;
}

export interface PeerTelemetry {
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

export interface HostTelemetry {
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

export interface TelemetryEventEntry {
  id: string;
  timestamp: string;
  kind: 'info' | 'agent' | 'peer' | 'battery' | 'post' | 'presence' | 'emergency';
  message: string;
}

export interface TelemetrySnapshot {
  timestamp: string;
  intervalMs: number;
  host: HostTelemetry;
  battery: BatteryTelemetry;
  agents: AgentTelemetry[];
  peers: PeerTelemetry[];
  events: TelemetryEventEntry[];
}

export type StreamConnectionState = 'connecting' | 'streaming' | 'reconnecting' | 'paused' | 'offline';

export interface CommunityPost {
  id: string;
  category: string;
  text: string;
  area: string;
  lat: number | null;
  lon: number | null;
  createdAt: string;
}

export interface AreaPresenceMember {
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

export interface AreaCoords {
  lat: number;
  lon: number;
  area: string;
  accuracyM?: number | null;
}

export type AiResourceKind =
  | 'ChatGPT'
  | 'Gemini'
  | 'Claude'
  | 'Ollama'
  | 'LM Studio'
  | 'OpenAI-compat'
  | 'Local GPU'
  | 'Termux Agent';

export interface AiResourceNode {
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
export interface EmergencyPeerDelivery {
  peerId: string;
  name: string;
  delivered: boolean;
  detail: string;
}

export type EmergencySeverity = 'critical' | 'warning' | 'info';

export interface EmergencyAlert {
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

export type VoiceLanguageCode = 'en-US' | 'bn-BD' | 'hi-IN' | 'ur-PK' | 'ar-SA';

export interface VoiceSettings {
  enabled: boolean;
  language: VoiceLanguageCode;
  autoSpeakAlerts: boolean;
  autoSpeakTasks: boolean;
  autoDispatch: boolean;
  rate: number;
  voiceURI: string;
}
