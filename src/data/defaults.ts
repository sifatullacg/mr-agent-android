import {
  AgentInfo,
  LlmConfig,
  PeerNode,
  ShortcutCategory,
  ShortcutIconName,
  ShortcutPreset,
  TaskItem,
  ToolbarDensity,
  ToolbarLayoutMode,
  ToolbarSettings,
} from '../types/dispatch';

export const STORAGE_KEYS = {
  API_BASE: 'mr_agent_base',
  API_KEY: 'mr_agent_key',
  SHORTCUTS: 'mr_agent_shortcuts',
  TOOLBAR_SETTINGS: 'mr_agent_toolbar_settings',
  PREVIEW_TASKS: 'mr_agent_preview_tasks',
} as const;

export const CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  [ShortcutCategory.HEALTH]: 'Health',
  [ShortcutCategory.SECURITY]: 'Security',
  [ShortcutCategory.LOGS]: 'Logs',
  [ShortcutCategory.NETWORK]: 'Network',
  [ShortcutCategory.RESEARCH]: 'Research',
  [ShortcutCategory.MAINTENANCE]: 'Maintenance',
};

export const CATEGORY_LIST: ShortcutCategory[] = [
  ShortcutCategory.HEALTH,
  ShortcutCategory.SECURITY,
  ShortcutCategory.LOGS,
  ShortcutCategory.NETWORK,
  ShortcutCategory.RESEARCH,
  ShortcutCategory.MAINTENANCE,
];

export const ICON_OPTIONS: { name: ShortcutIconName; label: string }[] = [
  { name: ShortcutIconName.ACTIVITY, label: 'Health' },
  { name: ShortcutIconName.SHIELD, label: 'Security' },
  { name: ShortcutIconName.FILE_TEXT, label: 'Logs' },
  { name: ShortcutIconName.NETWORK, label: 'Network' },
  { name: ShortcutIconName.RADAR, label: 'Peers' },
  { name: ShortcutIconName.SEARCH, label: 'Research' },
  { name: ShortcutIconName.LOCK, label: 'Ports & Auth' },
  { name: ShortcutIconName.CPU, label: 'Compute' },
  { name: ShortcutIconName.HARD_DRIVE, label: 'Storage' },
  { name: ShortcutIconName.TERMINAL, label: 'Command' },
  { name: ShortcutIconName.REFRESH, label: 'Sync' },
  { name: ShortcutIconName.ZAP, label: 'Quick Run' },
  { name: ShortcutIconName.WRENCH, label: 'Maintenance' },
  { name: ShortcutIconName.BOOK_OPEN, label: 'Summary' },
];

export const DEFAULT_AGENTS: Record<string, AgentInfo> = {
  assistant: {
    name: 'assistant',
    role: 'General Termux operations, status checks, and log digests.',
    status: 'active',
  },
  research: {
    name: 'research',
    role: 'Structured technical briefings and local document review.',
    status: 'standby',
  },
  security: {
    name: 'security',
    role: 'Permission audits, listening port scans, and hardening checks.',
    status: 'active',
  },
  neighbourhood: {
    name: 'neighbourhood',
    role: 'LAN peer discovery, health probes, and remote task forwarding.',
    status: 'standby',
  },
};

export const DEFAULT_PEERS: PeerNode[] = [
  {
    peer_id: 'samsung-lan-01',
    name: 'Samsung Node',
    username: '@termux-peer',
    device: 'Android / LAN',
    base_url: 'http://192.168.0.104:8000',
  },
  {
    peer_id: 'workstation-02',
    name: 'Home Host',
    username: '@ollama-host',
    device: 'Linux Workstation',
    base_url: 'http://192.168.0.103:8000',
  },
];

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'local',
  base_url: 'http://192.168.0.103:11434/v1',
  model: 'gpt-4o-mini',
};

export const DEFAULT_TOOLBAR_SETTINGS: ToolbarSettings = {
  layout: ToolbarLayoutMode.WRAP,
  density: ToolbarDensity.COMFORTABLE,
  showIcons: true,
  showHotkeys: true,
  showCategoryFilter: true,
  showAgentTag: true,
  activeCategory: 'all',
};

const NOW = Date.now();

export const DEFAULT_SHORTCUTS: ShortcutPreset[] = [
  {
    id: 'sys-health-check',
    label: 'System health check',
    description: 'Check CPU, memory, disk free space, battery/thermal status, and daemon uptime.',
    agent: 'assistant',
    executionTarget: 'keep',
    prompt: 'Run a system health check on {{scope}}: report CPU load, RAM usage, free disk space, battery temperature, and active Mr AGENT daemon status.',
    category: ShortcutCategory.HEALTH,
    icon: ShortcutIconName.ACTIVITY,
    pinned: true,
    autoRun: false,
    autoActivate: true,
    order: 0,
    variableDefaults: { scope: 'local Termux node' },
    usageCount: 12,
    lastUsedAt: new Date(NOW - 1000 * 60 * 24).toISOString(),
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 5).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'security-scan',
    label: 'Security scan',
    description: 'Inspect Termux permissions, open listening ports, SSH config, and API key file mode.',
    agent: 'security',
    executionTarget: 'keep',
    prompt: 'Perform a {{profile}} security scan on the node. Check ~/.config/mr-agent/api_key permissions, listening ports, active SSH sessions, and outdated packages.',
    category: ShortcutCategory.SECURITY,
    icon: ShortcutIconName.SHIELD,
    pinned: true,
    autoRun: false,
    autoActivate: true,
    order: 1,
    variableDefaults: { profile: 'standard' },
    usageCount: 8,
    lastUsedAt: new Date(NOW - 1000 * 60 * 95).toISOString(),
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 5).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'log-summarization',
    label: 'Log summarization',
    description: 'Condense recent agent task logs, errors, and recurring warnings into bullet points.',
    agent: 'assistant',
    executionTarget: 'keep',
    prompt: 'Summarize agent and daemon logs from the last {{window}}. Highlight failed tasks, top warning patterns, and any slow peer forwards.',
    category: ShortcutCategory.LOGS,
    icon: ShortcutIconName.FILE_TEXT,
    pinned: true,
    autoRun: false,
    autoActivate: true,
    order: 2,
    variableDefaults: { window: '1h' },
    usageCount: 17,
    lastUsedAt: new Date(NOW - 1000 * 60 * 14).toISOString(),
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 5).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'peer-lan-audit',
    label: 'Peer LAN audit',
    description: 'Probe configured Samsung/LAN peers and report reachability plus latency.',
    agent: 'neighbourhood',
    executionTarget: 'local',
    prompt: 'Audit all configured peer nodes on {{subnet}}. Report reachable hosts, round-trip latency, and any peers with missing or invalid base URLs.',
    category: ShortcutCategory.NETWORK,
    icon: ShortcutIconName.RADAR,
    pinned: true,
    autoRun: false,
    autoActivate: true,
    order: 3,
    variableDefaults: { subnet: '192.168.0.0/24' },
    usageCount: 5,
    lastUsedAt: new Date(NOW - 1000 * 60 * 240).toISOString(),
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 4).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'port-listener-check',
    label: 'Open port check',
    description: 'Verify which ports are bound externally versus localhost.',
    agent: 'security',
    executionTarget: 'keep',
    prompt: 'List all listening TCP/UDP sockets and flag any service other than {{allowed_service}} exposed beyond 127.0.0.1.',
    category: ShortcutCategory.SECURITY,
    icon: ShortcutIconName.LOCK,
    pinned: true,
    autoRun: false,
    autoActivate: true,
    order: 4,
    variableDefaults: { allowed_service: 'mr-agent' },
    usageCount: 4,
    lastUsedAt: null,
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 3).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'research-brief',
    label: 'Research briefing',
    description: 'Generate a concise structured research summary for a topic.',
    agent: 'research',
    executionTarget: 'keep',
    prompt: 'Prepare a concise technical briefing on {{topic}} with key takeaways, trade-offs, and concrete next steps.',
    category: ShortcutCategory.RESEARCH,
    icon: ShortcutIconName.SEARCH,
    pinned: false,
    autoRun: false,
    autoActivate: true,
    order: 5,
    variableDefaults: { topic: 'local LLM quantization for Termux' },
    usageCount: 3,
    lastUsedAt: null,
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 3).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'disk-cache-review',
    label: 'Disk & cache cleanup',
    description: 'Inspect largest cache folders before removing temporary files.',
    agent: 'assistant',
    executionTarget: 'keep',
    prompt: 'Inspect disk usage under {{path}} and list the top 10 largest cache or temporary files safe to clean up. Do not delete anything automatically.',
    category: ShortcutCategory.MAINTENANCE,
    icon: ShortcutIconName.HARD_DRIVE,
    pinned: true,
    autoRun: false,
    autoActivate: true,
    order: 6,
    variableDefaults: { path: '~/.cache' },
    usageCount: 6,
    lastUsedAt: new Date(NOW - 1000 * 60 * 60 * 19).toISOString(),
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 2).toISOString(),
    isBuiltIn: true,
  },
  {
    id: 'agent-status-digest',
    label: 'Agent status digest',
    description: 'Compact overview of active agents, recent tasks, and LLM host routing.',
    agent: 'assistant',
    executionTarget: 'local',
    prompt: 'Return a brief status digest covering active vs standby agents, the last {{count}} dispatched tasks, and current LLM provider routing.',
    category: ShortcutCategory.HEALTH,
    icon: ShortcutIconName.BOOK_OPEN,
    pinned: false,
    autoRun: false,
    autoActivate: true,
    order: 7,
    variableDefaults: { count: '10' },
    usageCount: 2,
    lastUsedAt: null,
    createdAt: new Date(NOW - 1000 * 60 * 60 * 24 * 1).toISOString(),
    isBuiltIn: true,
  },
];

export const SAMPLE_PREVIEW_TASKS: TaskItem[] = [
  {
    id: 'tsk-preview-02',
    agent_name: 'assistant',
    target: 'local',
    task: 'Summarize agent and daemon logs from the last 1h. Highlight failed tasks, top warning patterns, and any slow peer forwards.',
    status: 'preview',
    created_at: new Date(NOW - 1000 * 60 * 14).toISOString(),
    result: {
      note: 'Sample preview task — connect to your Mr AGENT API above for live execution.',
      shortcut_used: 'Log summarization',
    },
  },
  {
    id: 'tsk-preview-01',
    agent_name: 'security',
    target: 'local',
    task: 'Perform a standard security scan on the node. Check ~/.config/mr-agent/api_key permissions, listening ports, active SSH sessions, and outdated packages.',
    status: 'preview',
    created_at: new Date(NOW - 1000 * 60 * 95).toISOString(),
    result: {
      note: 'Sample preview task — connect to your Mr AGENT API above for live execution.',
      shortcut_used: 'Security scan',
    },
  },
];

export function extractTemplateVariables(template: string): string[] {
  const matches = template.match(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g);
  if (!matches) return [];
  const seen = new Set<string>();
  for (const m of matches) {
    const key = m.replace(/\{\{|\}\}/g, '').trim();
    if (key) seen.add(key);
  }
  return Array.from(seen);
}

export function resolvePromptTemplate(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (_, key: string) => {
    const val = values[key];
    return val !== undefined && val.trim() !== '' ? val.trim() : `{{${key}}}`;
  });
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return '—';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function isValidShortcutList(input: unknown): input is Partial<ShortcutPreset>[] {
  if (!Array.isArray(input)) return false;
  return input.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const rec = item as Record<string, unknown>;
    return (
      typeof rec.label === 'string' &&
      rec.label.trim().length > 0 &&
      typeof rec.prompt === 'string' &&
      rec.prompt.trim().length > 0
    );
  });
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
