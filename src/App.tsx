import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Copy,
  LogOut,
  Mic,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AiResourcePoolPanel } from './components/AiResourcePoolPanel';
import { AreaPresencePanel } from './components/AreaPresencePanel';
import { CommunityFeed } from './components/CommunityFeed';
import { CustomizeToolbarDrawer } from './components/CustomizeToolbarDrawer';
import { EmergencyBroadcastModal } from './components/EmergencyBroadcastModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { LocalIntelPanel } from './components/LocalIntelPanel';
import { ShortcutModal } from './components/ShortcutModal';
import { ShortcutsToolbar } from './components/ShortcutsToolbar';
import { TaskAnalyticsCard } from './components/TaskAnalyticsCard';
import { TelemetryPanel } from './components/TelemetryPanel';
import { VoiceModePanel } from './components/VoiceModePanel';
import { WorkspaceHubPanel } from './components/WorkspaceHubPanel';
import { useTelemetrySocket } from './hooks/useTelemetrySocket';
import {
  clearWorkspaceAccessToken,
  initFirebaseAuth,
  signInWithGoogleWorkspace,
  signOutGoogle,
} from './lib/firebase';
import {
  loadCommunityPostsFromCloud,
  publishCommunityPostToCloud,
  publishEmergencyAlertToCloud,
  resolveEmergencyAlertInCloud,
  syncUserProfileToCloud,
} from './lib/firestoreSync';
import {
  AUDIO_STORAGE_KEY,
  AudioCueSettings,
  DEFAULT_AUDIO_SETTINGS,
  TacticalCueType,
  playTacticalCue,
} from './utils/audioCues';
import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_STORAGE_KEY,
  getVoiceLanguage,
  speakText,
} from './utils/voiceEngine';
import {
  DEFAULT_AGENTS,
  DEFAULT_LLM_CONFIG,
  DEFAULT_PEERS,
  DEFAULT_SHORTCUTS,
  DEFAULT_TOOLBAR_SETTINGS,
  SAMPLE_PREVIEW_TASKS,
  STORAGE_KEYS,
  extractTemplateVariables,
  formatRelativeTime,
  makeId,
  resolvePromptTemplate,
} from './data/defaults';
import {
  AgentInfo,
  AreaCoords,
  CommunityPost,
  EmergencyAlert,
  LlmConfig,
  PeerHealth,
  PeerNode,
  ShortcutPreset,
  TaskItem,
  ToolbarSettings,
  VoiceSettings,
} from './types/dispatch';

function loadJsonFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeShortcuts(list: ShortcutPreset[]): ShortcutPreset[] {
  return [...list]
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));
}

export default function App() {
  // Connection state
  const [apiBase, setApiBase] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.API_BASE) || 'http://127.0.0.1:8000';
  });
  const [apiKey, setApiKey] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.API_KEY) || '';
  });
  const [connected, setConnected] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Core data
  const [agents, setAgents] = useState<Record<string, AgentInfo>>(DEFAULT_AGENTS);
  const [peers, setPeers] = useState<PeerNode[]>(DEFAULT_PEERS);
  const [peerHealth, setPeerHealth] = useState<Record<string, { checking: boolean; data?: PeerHealth; error?: string }>>({});
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(DEFAULT_LLM_CONFIG);
  const [cfgApiKey, setCfgApiKey] = useState<string>('');
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    loadJsonFromStorage<TaskItem[]>(STORAGE_KEYS.PREVIEW_TASKS, SAMPLE_PREVIEW_TASKS)
  );
  const [totalTasks, setTotalTasks] = useState<number>(SAMPLE_PREVIEW_TASKS.length);
  const [taskSearch, setTaskSearch] = useState<string>('');

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter((t) => {
      const haystack = [
        t.id,
        t.agent_name,
        t.task,
        t.status,
        t.target,
        t.error,
        t.result ? JSON.stringify(t.result) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tasks, taskSearch]);

  // Task dispatch composer
  const [taskAgent, setTaskAgent] = useState<string>('assistant');
  const [taskTarget, setTaskTarget] = useState<string>('local');
  const [taskPrompt, setTaskPrompt] = useState<string>('');
  const [autoActivate, setAutoActivate] = useState<boolean>(true);
  const [activeShortcutId, setActiveShortcutId] = useState<string | null>(null);
  const [variableValues, setVariableValues] = useState<Record<string, string>>({});
  const [promptFlashKey, setPromptFlashKey] = useState<number>(0);
  const [dispatching, setDispatching] = useState<boolean>(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // Shortcuts & toolbar state
  const [shortcuts, setShortcuts] = useState<ShortcutPreset[]>(() => {
    const stored = loadJsonFromStorage<ShortcutPreset[] | null>(STORAGE_KEYS.SHORTCUTS, null);
    return normalizeShortcuts(Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_SHORTCUTS);
  });
  const [toolbarSettings, setToolbarSettings] = useState<ToolbarSettings>(() => ({
    ...DEFAULT_TOOLBAR_SETTINGS,
    ...loadJsonFromStorage<Partial<ToolbarSettings>>(STORAGE_KEYS.TOOLBAR_SETTINGS, {}),
  }));

  // Modals / Drawers
  const [modalOpen, setModalOpen] = useState(false);
  const [editingShortcut, setEditingShortcut] = useState<ShortcutPreset | null>(null);
  const [modalDraft, setModalDraft] = useState<
    Partial<Pick<ShortcutPreset, 'label' | 'agent' | 'executionTarget' | 'prompt' | 'autoActivate'>>
  >();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyPrefill, setEmergencyPrefill] = useState<string>('');
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);

  // Voice Mode (English, Bangla, Hindi, Urdu, Arabic)
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => ({
    ...DEFAULT_VOICE_SETTINGS,
    ...loadJsonFromStorage<Partial<VoiceSettings>>(VOICE_STORAGE_KEY, {}),
  }));
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const voiceSettingsRef = useRef<VoiceSettings>(voiceSettings);
  voiceSettingsRef.current = voiceSettings;

  // Firebase Auth & in-memory Google Workspace OAuth token
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify(voiceSettings));
  }, [voiceSettings]);

  useEffect(() => {
    const unsubscribe = initFirebaseAuth((user, token) => {
      setFbUser(user);
      setWorkspaceToken(token);
      if (user?.emailVerified) {
        void loadCommunityPostsFromCloud(user)
          .then((cloudPosts) => {
            if (cloudPosts.length === 0) return;
            setCommunityPosts((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              const merged = [...prev, ...cloudPosts.filter((cp) => !seen.has(cp.id))];
              merged.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
              localStorage.setItem('mr_agent_posts', JSON.stringify(merged));
              return merged;
            });
          })
          .catch(() => {
            // Firestore errors are logged by handleFirestoreError
          });
      }
    });
    return unsubscribe;
  }, []);

  // Toast feedback
  const [toast, setToast] = useState<{ text: string; tone?: 'ok' | 'warn' | 'err' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Optional tactical audio cues
  const [audioSettings, setAudioSettings] = useState<AudioCueSettings>(() => ({
    ...DEFAULT_AUDIO_SETTINGS,
    ...loadJsonFromStorage<Partial<AudioCueSettings>>(AUDIO_STORAGE_KEY, {}),
  }));
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const audioPopoverRef = useRef<HTMLDivElement>(null);
  const audioSettingsRef = useRef<AudioCueSettings>(audioSettings);
  audioSettingsRef.current = audioSettings;

  // Track previous task statuses to beep once when a live task completes or fails
  const seenTaskStatusesRef = useRef<Map<string, string>>(new Map());
  const tasksHydratedRef = useRef<boolean>(false);

  useEffect(() => {
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(audioSettings));
  }, [audioSettings]);

  useEffect(() => {
    if (!audioPopoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (audioPopoverRef.current && !audioPopoverRef.current.contains(e.target as Node)) {
        setAudioPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAudioPopoverOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [audioPopoverOpen]);

  const triggerCue = useCallback((cue: TacticalCueType) => {
    const cfg = audioSettingsRef.current;
    if (!cfg.enabled) return;
    playTacticalCue(cue, cfg.volume);
  }, []);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setIsSigningInGoogle(true);
    setGoogleAuthError(null);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setFbUser(user);
      setWorkspaceToken(accessToken);
      showToast(`Signed in as ${user.displayName || user.email || 'Google user'}`);
      void syncUserProfileToCloud(user, voiceSettingsRef.current, audioSettingsRef.current).catch(
        () => {}
      );
    } catch {
      setGoogleAuthError('Sign-in was cancelled or blocked. Allow pop-ups and try again.');
    } finally {
      setIsSigningInGoogle(false);
    }
  }, [showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    await signOutGoogle();
    setFbUser(null);
    setWorkspaceToken(null);
    showToast('Signed out of Google');
  }, [showToast]);

  // Debounced cloud sync of user voice & audio preferences when signed in
  useEffect(() => {
    if (!fbUser?.emailVerified) return;
    const timer = window.setTimeout(() => {
      void syncUserProfileToCloud(fbUser, voiceSettings, audioSettings).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [fbUser, voiceSettings, audioSettings]);

  const reconcileTaskAudio = useCallback(
    (incoming: TaskItem[]) => {
      const map = seenTaskStatusesRef.current;
      if (!tasksHydratedRef.current) {
        for (const t of incoming) {
          if (t.id) map.set(t.id, (t.status || '').toLowerCase());
        }
        tasksHydratedRef.current = true;
        return;
      }

      const isCompleteStatus = (s: string) =>
        s.includes('complete') || s.includes('succeed') || s === 'done' || s === 'ok';
      const isFailedStatus = (s: string) => s.includes('fail') || s.includes('error');

      let shouldPlayComplete = false;
      let shouldPlayError = false;

      for (const t of incoming) {
        if (!t.id) continue;
        const nextStatus = (t.status || '').toLowerCase();
        const prevStatus = map.get(t.id);
        if (prevStatus !== nextStatus) {
          if (prevStatus !== undefined && !isCompleteStatus(prevStatus) && isCompleteStatus(nextStatus)) {
            shouldPlayComplete = true;
          } else if (prevStatus === undefined && isCompleteStatus(nextStatus)) {
            shouldPlayComplete = true;
          } else if (prevStatus !== undefined && !isFailedStatus(prevStatus) && isFailedStatus(nextStatus)) {
            shouldPlayError = true;
          }
          map.set(t.id, nextStatus);
        }
      }

      if (shouldPlayComplete) {
        triggerCue('complete');
        const vs = voiceSettingsRef.current;
        if (vs.enabled && vs.autoSpeakTasks) {
          speakText(getVoiceLanguage(vs.language).phrases.taskCompleted, vs);
        }
      } else if (shouldPlayError) {
        triggerCue('error');
      }
    },
    [triggerCue]
  );

  // Real-time WebSocket telemetry & Community Feed state
  const [customWsUrl, setCustomWsUrl] = useState<string>(
    () => localStorage.getItem('mr_agent_ws_url') || ''
  );
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>(() =>
    loadJsonFromStorage<CommunityPost[]>('mr_agent_posts', [])
  );
  const [areaCoords, setAreaCoords] = useState<AreaCoords | null>(null);
  const [selectedAiProviders, setSelectedAiProviders] = useState<string[]>(() =>
    loadJsonFromStorage<string[]>('mr_agent_ai_providers', [])
  );

  useEffect(() => {
    localStorage.setItem('mr_agent_ai_providers', JSON.stringify(selectedAiProviders));
  }, [selectedAiProviders]);

  const handleIncomingPost = useCallback((post: CommunityPost) => {
    setCommunityPosts((prev) => {
      if (prev.some((p) => p.id === post.id)) return prev;
      const next = [post, ...prev];
      localStorage.setItem('mr_agent_posts', JSON.stringify(next));
      return next;
    });
  }, []);

  const handleIncomingEmergencyAlert = useCallback(
    (alert: EmergencyAlert) => {
      triggerCue('error');
      showToast(
        `Emergency alert: ${alert.title}`,
        alert.severity === 'critical' ? 'err' : 'warn'
      );
      const vs = voiceSettingsRef.current;
      if (vs.enabled && vs.autoSpeakAlerts) {
        const langMeta = getVoiceLanguage(vs.language);
        speakText(`${langMeta.phrases.emergencyIncoming} ${alert.title}. ${alert.message}`, vs);
      }
    },
    [showToast, triggerCue]
  );

  const telemetry = useTelemetrySocket({
    customWsUrl,
    onPostCreated: handleIncomingPost,
    onEmergencyAlert: handleIncomingEmergencyAlert,
  });

  // Alt+V toggles the Voice Mode console
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setVoiceOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleResolveAlert = useCallback(
    async (alertId: string) => {
      try {
        const res = await fetch(`/api/emergency/${encodeURIComponent(alertId)}/resolve`, {
          method: 'POST',
        });
        if (!res.ok) throw new Error('Unable to mark alert resolved.');
        if (fbUser?.emailVerified) {
          void resolveEmergencyAlertInCloud(fbUser, alertId).catch(() => {});
        }
        showToast('Emergency alert marked resolved');
        const vs = voiceSettingsRef.current;
        if (vs.enabled && vs.autoSpeakAlerts) {
          speakText(getVoiceLanguage(vs.language).phrases.alertResolved, vs);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to resolve alert', 'err');
      }
    },
    [fbUser, showToast]
  );

  useEffect(() => {
    localStorage.setItem('mr_agent_ws_url', customWsUrl);
  }, [customWsUrl]);

  // Initial fetch of community posts from Express backend
  useEffect(() => {
    let active = true;
    fetch('/api/posts')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.posts)) return;
        setCommunityPosts(data.posts);
        localStorage.setItem('mr_agent_posts', JSON.stringify(data.posts));
      })
      .catch(() => {
        // Keep localStorage cache if server unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreatePost = useCallback(
    async (draft: Omit<CommunityPost, 'id' | 'createdAt'>) => {
      try {
        const res = await fetch('/api/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
        if (!res.ok) throw new Error('Failed to publish post');
        const data = (await res.json()) as { post?: CommunityPost };
        if (data.post) {
          handleIncomingPost(data.post);
          if (fbUser?.emailVerified) {
            void publishCommunityPostToCloud(fbUser, data.post).catch(() => {});
          }
          showToast('Community update published');
          return;
        }
      } catch {
        const fallback: CommunityPost = {
          id: makeId('post'),
          ...draft,
          createdAt: new Date().toISOString(),
        };
        handleIncomingPost(fallback);
        if (fbUser?.emailVerified) {
          void publishCommunityPostToCloud(fbUser, fallback).catch(() => {});
        }
        showToast('Saved update locally (offline)', 'warn');
      }
    },
    [fbUser, handleIncomingPost, showToast]
  );

  // Reflect server-authoritative agent states coming from WebSocket when not connected to external Mr AGENT API
  useEffect(() => {
    if (connected || !telemetry.snapshot) return;
    setAgents((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const item of telemetry.snapshot!.agents) {
        if (next[item.id] && next[item.id].status !== item.status) {
          next[item.id] = { ...next[item.id], status: item.status };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [connected, telemetry.snapshot]);

  // Persist shortcuts, toolbar settings, and preview tasks
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SHORTCUTS, JSON.stringify(shortcuts));
  }, [shortcuts]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.TOOLBAR_SETTINGS, JSON.stringify(toolbarSettings));
  }, [toolbarSettings]);

  useEffect(() => {
    if (!connected) {
      localStorage.setItem(STORAGE_KEYS.PREVIEW_TASKS, JSON.stringify(tasks.slice(0, 20)));
    }
  }, [tasks, connected]);

  // API helper matching Mr AGENT contract
  const api = useCallback(
    async (path: string, opts: RequestInit = {}) => {
      const base = (apiBase.trim() || window.location.origin).replace(/\/+$/, '');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(opts.headers as Record<string, string> | undefined),
      };
      if (apiKey.trim()) headers['Authorization'] = `Bearer ${apiKey.trim()}`;
      const res = await fetch(`${base}${path}`, { ...opts, headers });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`${res.status}: ${text || res.statusText}`);
      }
      return res.json();
    },
    [apiBase, apiKey]
  );

  const refreshAll = useCallback(
    async (notify = false) => {
      setSyncing(true);
      setConnectionError(null);
      try {
        const [agentsRes, peersRes, cfgRes, tasksRes] = await Promise.all([
          api('/agents'),
          api('/peers'),
          api('/config'),
          api('/tasks?limit=15'),
        ]);
        if (agentsRes?.agents) setAgents(agentsRes.agents);
        if (Array.isArray(peersRes?.peers)) setPeers(peersRes.peers);
        if (cfgRes) {
          setLlmConfig({
            provider: cfgRes.provider || 'local',
            base_url: cfgRes.base_url || '',
            model: cfgRes.model || '',
          });
        }
        if (Array.isArray(tasksRes?.tasks)) {
          reconcileTaskAudio(tasksRes.tasks);
          setTasks(tasksRes.tasks);
          setTotalTasks(typeof tasksRes.total_tasks === 'number' ? tasksRes.total_tasks : tasksRes.tasks.length);
        }
        setConnected(true);
        if (notify) showToast('Synced with Mr AGENT API');
      } catch (err) {
        setConnected(false);
        const message = err instanceof Error ? err.message : 'Unable to reach API';
        setConnectionError(`Unreachable (${message}). Using local preview state.`);
        if (notify) showToast('API unreachable — staying in local preview', 'warn');
      } finally {
        setSyncing(false);
      }
    },
    [api, showToast, reconcileTaskAudio]
  );

  // Gently poll live tasks while any task is still pending/running so completion cues fire automatically
  useEffect(() => {
    if (!connected) return;
    const hasInFlight = tasks.some((t) => {
      const s = (t.status || '').toLowerCase();
      return s.includes('queue') || s.includes('pend') || s.includes('run') || s.includes('progress');
    });
    if (!hasInFlight) return;
    const timer = window.setInterval(async () => {
      try {
        const data = await api('/tasks?limit=15');
        if (Array.isArray(data?.tasks)) {
          reconcileTaskAudio(data.tasks);
          setTasks(data.tasks);
          setTotalTasks(typeof data.total_tasks === 'number' ? data.total_tasks : data.tasks.length);
        }
      } catch {
        // Ignore transient polling failures
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [connected, tasks, api, reconcileTaskAudio]);

  const handleSaveAuth = async () => {
    const cleanBase = (apiBase.trim() || window.location.origin).replace(/\/+$/, '');
    localStorage.setItem(STORAGE_KEYS.API_BASE, cleanBase);
    localStorage.setItem(STORAGE_KEYS.API_KEY, apiKey.trim());
    setApiBase(cleanBase);
    await refreshAll(true);
  };

  const handleToggleAgent = async (id: string, currentStatus: 'active' | 'standby') => {
    const nextStatus = currentStatus === 'active' ? 'standby' : 'active';
    telemetry.setAgentStatusOverWs(id, nextStatus);
    if (!connected) {
      setAgents((prev) => ({
        ...prev,
        [id]: { ...prev[id], status: nextStatus },
      }));
      showToast(`${id} set to ${nextStatus}`);
      return;
    }
    try {
      const action = currentStatus === 'active' ? 'deactivate' : 'activate';
      await api(`/agents/${id}/${action}`, { method: 'POST' });
      const data = await api('/agents');
      if (data?.agents) setAgents(data.agents);
      showToast(`${id} is now ${nextStatus}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Agent update failed', 'err');
    }
  };

  const handlePingPeer = async (peerId: string) => {
    setPeerHealth((prev) => ({ ...prev, [peerId]: { checking: true } }));
    telemetry.pingPeerOverWs(peerId);
    if (!connected) {
      window.setTimeout(() => {
        setPeerHealth((prev) => ({
          ...prev,
          [peerId]: { checking: false, error: 'Live probe sent via telemetry WS.' },
        }));
      }, 280);
      return;
    }
    try {
      const res = await api(`/peers/${peerId}/health`);
      setPeerHealth((prev) => ({
        ...prev,
        [peerId]: { checking: false, data: res.health },
      }));
    } catch (err) {
      setPeerHealth((prev) => ({
        ...prev,
        [peerId]: {
          checking: false,
          error: err instanceof Error ? err.message : 'Ping failed',
        },
      }));
    }
  };

  const handleSaveLlmConfig = async () => {
    if (!connected) {
      setCfgApiKey('');
      showToast('Host config updated in preview mode');
      return;
    }
    try {
      const body: Record<string, string> = {
        provider: llmConfig.provider,
        base_url: llmConfig.base_url.trim(),
        model: llmConfig.model.trim(),
      };
      if (cfgApiKey.trim()) body.api_key = cfgApiKey.trim();
      await api('/config', { method: 'PATCH', body: JSON.stringify(body) });
      setCfgApiKey('');
      showToast('Saved host LLM config');
      await refreshAll(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save config', 'err');
    }
  };

  // Variable helpers for active prompt
  const promptVariables = useMemo(() => extractTemplateVariables(taskPrompt), [taskPrompt]);
  const resolvedPrompt = useMemo(
    () => resolvePromptTemplate(taskPrompt, variableValues),
    [taskPrompt, variableValues]
  );

  // Dispatch task (supports direct override when auto-run shortcut fires)
  const dispatchTask = useCallback(
    async (override?: { agent: string; target: string; prompt: string; autoActivate: boolean; shortcutLabel?: string }) => {
      const agentToUse = override ? override.agent : taskAgent;
      const targetToUse = override ? override.target : taskTarget;
      const promptToUse = (override ? override.prompt : resolvedPrompt).trim();
      const autoActToUse = override ? override.autoActivate : autoActivate;

      if (!promptToUse) {
        showToast('Enter a task prompt first', 'warn');
        promptRef.current?.focus();
        return;
      }

      setDispatching(true);
      telemetry.notifyTaskDispatched(agentToUse);
      if (!connected) {
        const previewTask: TaskItem = {
          id: makeId('tsk'),
          agent_name: agentToUse,
          target: targetToUse,
          task: promptToUse,
          status: 'queued (preview)',
          created_at: new Date().toISOString(),
          result: {
            note: 'Recorded locally in preview mode. Connect to your Mr AGENT backend above to execute on Termux or a LAN peer.',
            execution_target: targetToUse,
            auto_activate: autoActToUse,
            ...(override?.shortcutLabel ? { shortcut: override.shortcutLabel } : {}),
          },
        };
        if (autoActToUse && agents[agentToUse]?.status === 'standby') {
          setAgents((prev) => ({
            ...prev,
            [agentToUse]: { ...prev[agentToUse], status: 'active' },
          }));
        }
        setTasks((prev) => [previewTask, ...prev]);
        setTotalTasks((prev) => prev + 1);
        setTaskPrompt('');
        setActiveShortcutId(null);
        setVariableValues({});
        setDispatching(false);
        triggerCue('dispatch');
        showToast(`Dispatched to ${agentToUse} (preview)`);

        // Transition preview task to completed and play completion cue
        window.setTimeout(() => {
          setTasks((prev) =>
            prev.map((item) =>
              item.id === previewTask.id
                ? {
                    ...item,
                    status: 'completed (preview)',
                    result: {
                      ...(typeof item.result === 'object' && item.result ? item.result : {}),
                      completed_at: new Date().toISOString(),
                    },
                  }
                : item
            )
          );
          triggerCue('complete');
        }, 1800);
        return;
      }

      try {
        const path = targetToUse === 'local' ? '/tasks' : `/peers/${targetToUse}/forward`;
        await api(path, {
          method: 'POST',
          body: JSON.stringify({ agent: agentToUse, task: promptToUse, auto_activate: autoActToUse }),
        });
        setTaskPrompt('');
        setActiveShortcutId(null);
        setVariableValues({});
        triggerCue('dispatch');
        showToast(`Task dispatched to ${agentToUse}`);
        window.setTimeout(async () => {
          try {
            const data = await api('/tasks?limit=15');
            if (Array.isArray(data?.tasks)) {
              reconcileTaskAudio(data.tasks);
              setTasks(data.tasks);
              setTotalTasks(typeof data.total_tasks === 'number' ? data.total_tasks : data.tasks.length);
            }
          } catch {
            // Silent retry miss
          }
        }, 600);
      } catch (err) {
        triggerCue('error');
        showToast(err instanceof Error ? err.message : 'Dispatch failed', 'err');
      } finally {
        setDispatching(false);
      }
    },
    [taskAgent, taskTarget, resolvedPrompt, autoActivate, connected, agents, api, showToast, triggerCue, reconcileTaskAudio, telemetry]
  );

  // Instant load preset shortcut into Task Dispatch composer
  const handleSelectShortcut = useCallback(
    (shortcut: ShortcutPreset) => {
      const nextAgent = shortcut.agent || 'assistant';
      const nextTarget =
        shortcut.executionTarget === 'keep'
          ? taskTarget
          : shortcut.executionTarget === 'local' ||
              peers.some((p) => p.peer_id === shortcut.executionTarget)
            ? shortcut.executionTarget
            : 'local';

      const defaults = { ...shortcut.variableDefaults };
      setTaskAgent(nextAgent);
      setTaskTarget(nextTarget);
      setTaskPrompt(shortcut.prompt);
      setAutoActivate(shortcut.autoActivate);
      setActiveShortcutId(shortcut.id);
      setVariableValues(defaults);
      setPromptFlashKey((k) => k + 1);

      // Track usage metadata
      setShortcuts((prev) =>
        prev.map((item) =>
          item.id === shortcut.id
            ? {
                ...item,
                usageCount: item.usageCount + 1,
                lastUsedAt: new Date().toISOString(),
              }
            : item
        )
      );

      if (shortcut.autoRun) {
        const resolved = resolvePromptTemplate(shortcut.prompt, defaults);
        void dispatchTask({
          agent: nextAgent,
          target: nextTarget,
          prompt: resolved,
          autoActivate: shortcut.autoActivate,
          shortcutLabel: shortcut.label,
        });
      } else {
        showToast(`Loaded shortcut: ${shortcut.label}`);
        window.setTimeout(() => promptRef.current?.focus(), 20);
      }
    },
    [taskTarget, peers, dispatchTask, showToast]
  );

  // Keyboard hotkeys: Alt+1..Alt+9 load pinned toolbar shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (modalOpen || customizeOpen) return;
      const digit = Number(e.key);
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) return;
      const pinned = shortcuts
        .filter((s) => s.pinned)
        .sort((a, b) => a.order - b.order);
      const match = pinned[digit - 1];
      if (!match) return;
      e.preventDefault();
      handleSelectShortcut(match);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcuts, modalOpen, customizeOpen, handleSelectShortcut]);

  // Shortcut CRUD & toolbar customization handlers
  const handleUpdateSettings = (patch: Partial<ToolbarSettings>) => {
    setToolbarSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleOpenNewShortcut = () => {
    setEditingShortcut(null);
    setModalDraft(undefined);
    setModalOpen(true);
  };

  const handleSavePromptAsShortcut = () => {
    if (!taskPrompt.trim()) return;
    setEditingShortcut(null);
    setModalDraft({
      label: '',
      agent: taskAgent,
      executionTarget: taskTarget === 'local' ? 'local' : taskTarget,
      prompt: taskPrompt.trim(),
      autoActivate,
    });
    setModalOpen(true);
  };

  const handleEditShortcut = (shortcut: ShortcutPreset) => {
    setEditingShortcut(shortcut);
    setModalDraft(undefined);
    setModalOpen(true);
  };

  const handleSaveShortcut = (saved: ShortcutPreset, isNew: boolean) => {
    setShortcuts((prev) => {
      if (isNew) {
        return normalizeShortcuts([...prev, { ...saved, order: prev.length }]);
      }
      return normalizeShortcuts(prev.map((item) => (item.id === saved.id ? saved : item)));
    });
    showToast(isNew ? `Created shortcut: ${saved.label}` : `Updated shortcut: ${saved.label}`);
  };

  const handleDeleteShortcut = (id: string) => {
    setShortcuts((prev) => normalizeShortcuts(prev.filter((item) => item.id !== id)));
    if (activeShortcutId === id) setActiveShortcutId(null);
    showToast('Shortcut deleted');
  };

  const handleDuplicateShortcut = (shortcut: ShortcutPreset) => {
    const copy: ShortcutPreset = {
      ...shortcut,
      id: makeId('sc'),
      label: `${shortcut.label} (copy)`,
      order: shortcuts.length,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
      isBuiltIn: false,
    };
    setShortcuts((prev) => normalizeShortcuts([...prev, copy]));
    showToast(`Duplicated: ${shortcut.label}`);
  };

  const handleTogglePin = (id: string) => {
    setShortcuts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
    );
  };

  const handleMoveShortcut = (id: string, direction: 'up' | 'down') => {
    setShortcuts((prev) => {
      const sorted = normalizeShortcuts(prev);
      const index = sorted.findIndex((s) => s.id === id);
      if (index === -1) return prev;
      const swapIndex = direction === 'up' ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= sorted.length) return prev;
      const copy = [...sorted];
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
      return normalizeShortcuts(copy.map((s, idx) => ({ ...s, order: idx })));
    });
  };

  const handleReorderShortcuts = (sourceId: string, targetId: string) => {
    setShortcuts((prev) => {
      const sorted = normalizeShortcuts(prev);
      const fromIdx = sorted.findIndex((s) => s.id === sourceId);
      const toIdx = sorted.findIndex((s) => s.id === targetId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const next = [...sorted];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next.map((s, idx) => ({ ...s, order: idx }));
    });
    showToast('Toolbar order saved');
  };

  const handleImportShortcuts = (imported: ShortcutPreset[]) => {
    setShortcuts(normalizeShortcuts(imported));
    setToolbarSettings((prev) => ({ ...prev, activeCategory: 'all' }));
    showToast(`Imported ${imported.length} shortcuts`);
  };

  const handleResetDefaults = () => {
    setShortcuts(normalizeShortcuts(DEFAULT_SHORTCUTS));
    setToolbarSettings(DEFAULT_TOOLBAR_SETTINGS);
    setActiveShortcutId(null);
    showToast('Default shortcuts restored');
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label}`);
    } catch {
      showToast('Clipboard unavailable', 'warn');
    }
  };

  const agentKeys = Object.keys(agents);
  const activeVoiceLang = getVoiceLanguage(voiceSettings.language);
  const activeEmergencyAlerts = telemetry.emergencyAlerts.filter(
    (a) => a.status === 'active' && !dismissedAlertIds.includes(a.id)
  );
  const activeEmergencyCount = telemetry.emergencyAlerts.filter(
    (a) => a.status === 'active'
  ).length;

  return (
    <div className="min-h-dvh text-slate-100 pb-16">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-tactical-border bg-tactical-surface/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-tactical-accent/15 border border-tactical-accent/40 flex items-center justify-center text-tactical-accent shrink-0">
              <Terminal className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-mono text-sm sm:text-base font-bold tracking-wider text-white truncate">
                MR AGENT // COMMAND CENTER
              </h1>
              <p className="text-xs text-tactical-muted font-mono truncate">
                Termux + Peer Control
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-mono border whitespace-nowrap ${
                connected
                  ? 'border-tactical-accent/40 bg-tactical-accent/15 text-emerald-300'
                  : 'border-tactical-border bg-tactical-card text-tactical-muted'
              }`}
            >
              {connected ? 'CONNECTED' : 'DISCONNECTED'}
            </span>

            {/* Emergency Broadcast trigger */}
            <button
              type="button"
              onClick={() => {
                setEmergencyPrefill('');
                setEmergencyModalOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border transition whitespace-nowrap shrink-0 ${
                activeEmergencyCount > 0
                  ? 'bg-rose-500/20 border-rose-400/70 text-rose-200 hover:bg-rose-500/30'
                  : 'bg-rose-500/10 border-rose-500/40 text-rose-300 hover:bg-rose-500/20'
              }`}
              title="Open Emergency Broadcast modal"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Emergency</span>
              {activeEmergencyCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white text-[10px] tabular-nums">
                  {activeEmergencyCount}
                </span>
              )}
            </button>

            {/* Voice Mode trigger (EN / BN / HI / UR / AR) */}
            <button
              type="button"
              onClick={() => setVoiceOpen((v) => !v)}
              aria-expanded={voiceOpen}
              title={`Voice Mode (${activeVoiceLang.label} · Alt+V)`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border transition whitespace-nowrap shrink-0 ${
                voiceListening
                  ? 'bg-tactical-accent/25 border-tactical-accent text-emerald-200'
                  : voiceOpen || voiceSettings.enabled
                    ? 'bg-tactical-cyan/15 border-tactical-cyan/45 text-tactical-cyan hover:bg-tactical-cyan/20'
                    : 'bg-tactical-elevated border-tactical-border text-slate-300 hover:text-white hover:bg-tactical-border'
              }`}
            >
              <Mic className={`w-3.5 h-3.5 ${voiceListening ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Voice</span>
              <span className="text-[10px] opacity-80">{activeVoiceLang.shortCode}</span>
            </button>

            {/* Optional tactical audio cues toggle + settings popover */}
            <div ref={audioPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setAudioPopoverOpen((v) => !v)}
                aria-expanded={audioPopoverOpen}
                aria-haspopup="true"
                title={audioSettings.enabled ? 'Audio cues enabled' : 'Audio cues muted'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border transition whitespace-nowrap ${
                  audioSettings.enabled
                    ? 'bg-tactical-accent/15 border-tactical-accent/40 text-emerald-300 hover:bg-tactical-accent/20'
                    : 'bg-tactical-elevated border-tactical-border text-tactical-muted hover:text-slate-200 hover:bg-tactical-border'
                }`}
              >
                {audioSettings.enabled ? (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden md:inline">{audioSettings.enabled ? 'Audio On' : 'Audio Off'}</span>
              </button>

              {audioPopoverOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl border border-tactical-border bg-tactical-card p-3.5 shadow-2xl space-y-3 z-40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-white">
                      Tactical audio cues
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextEnabled = !audioSettings.enabled;
                        setAudioSettings((prev) => ({ ...prev, enabled: nextEnabled }));
                        if (nextEnabled) {
                          playTacticalCue('dispatch', audioSettings.volume);
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono border transition ${
                        audioSettings.enabled
                          ? 'bg-tactical-accent text-slate-950 border-tactical-accent font-semibold'
                          : 'bg-tactical-surface text-slate-300 border-tactical-border hover:border-tactical-border-hover'
                      }`}
                    >
                      {audioSettings.enabled ? 'Enabled' : 'Enable'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-tactical-muted">
                      <label htmlFor="audio-volume">Volume</label>
                      <span className="tabular-nums">{Math.round(audioSettings.volume * 100)}%</span>
                    </div>
                    <input
                      id="audio-volume"
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={audioSettings.volume}
                      onChange={(e) =>
                        setAudioSettings((prev) => ({
                          ...prev,
                          volume: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-tactical-border">
                    <button
                      type="button"
                      onClick={() => playTacticalCue('dispatch', audioSettings.volume)}
                      className="px-2 py-1.5 rounded-md border border-tactical-border bg-tactical-surface text-[11px] font-mono text-tactical-cyan hover:border-tactical-cyan/40 transition"
                    >
                      Test dispatch
                    </button>
                    <button
                      type="button"
                      onClick={() => playTacticalCue('complete', audioSettings.volume)}
                      className="px-2 py-1.5 rounded-md border border-tactical-border bg-tactical-surface text-[11px] font-mono text-emerald-300 hover:border-tactical-accent/40 transition"
                    >
                      Test complete
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void refreshAll(true)}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-tactical-elevated hover:bg-tactical-border text-xs font-mono text-tactical-cyan border border-tactical-border transition disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{syncing ? 'Syncing' : 'Sync'}</span>
            </button>

            {fbUser ? (
              <button
                type="button"
                onClick={() => void handleGoogleSignOut()}
                title={`Signed in as ${fbUser.email || fbUser.displayName}. Click to sign out.`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-tactical-surface hover:bg-tactical-border text-xs font-mono text-slate-200 border border-tactical-border transition whitespace-nowrap shrink-0"
              >
                <span className="max-w-[90px] truncate hidden md:inline">
                  {fbUser.displayName?.split(' ')[0] || 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-tactical-muted" aria-hidden="true" />
              </button>
            ) : (
              <GoogleSignInButton
                compact
                label={isSigningInGoogle ? 'Connecting...' : 'Sign in'}
                disabled={isSigningInGoogle}
                onClick={() => void handleGoogleSignIn()}
              />
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Live Active Emergency Broadcast Banner */}
        {activeEmergencyAlerts.length > 0 && (
          <section aria-live="assertive" className="space-y-2.5">
            {activeEmergencyAlerts.map((alert) => {
              const isCritical = alert.severity === 'critical';
              const isWarning = alert.severity === 'warning';
              return (
                <div
                  key={alert.id}
                  className={`rounded-xl border p-4 shadow-lg flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                    isCritical
                      ? 'border-rose-500/60 bg-rose-950/55 text-rose-50'
                      : isWarning
                        ? 'border-amber-500/60 bg-amber-950/45 text-amber-50'
                        : 'border-cyan-500/50 bg-cyan-950/40 text-cyan-50'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertTriangle
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        isCritical
                          ? 'text-rose-300'
                          : isWarning
                            ? 'text-amber-300'
                            : 'text-cyan-300'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
                        <span className="font-bold">
                          {alert.severity} · {alert.category}
                        </span>
                        <span className="opacity-70">
                          {alert.sender} · {alert.area} · {formatRelativeTime(alert.createdAt)}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-white">{alert.title}</h3>
                      <p className="text-xs opacity-90 leading-relaxed">{alert.message}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        speakText(`${alert.title}. ${alert.message}`, voiceSettings)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/20 bg-black/25 hover:bg-black/40 text-[11px] font-mono text-white transition"
                      title={`Read aloud (${activeVoiceLang.label})`}
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Read</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveAlert(alert.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-mono text-emerald-100 transition whitespace-nowrap"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedAlertIds((prev) =>
                          prev.includes(alert.id) ? prev : [...prev, alert.id]
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-black/20 hover:bg-black/35 text-[11px] font-mono text-white/80 transition"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Connection Bar */}
        <section className="rounded-xl border border-tactical-border bg-tactical-card p-4 shadow-lg shadow-black/30 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="apiBase"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                API BASE URL
              </label>
              <input
                id="apiBase"
                type="text"
                value={apiBase}
                onChange={(e) => setApiBase(e.target.value)}
                placeholder="http://127.0.0.1:8000"
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
            <div className="md:col-span-5">
              <label
                htmlFor="apiKey"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                BEARER API KEY (~/.config/mr-agent/api_key)
              </label>
              <input
                id="apiKey"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste API key"
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() => void handleSaveAuth()}
                className="w-full py-2 px-4 rounded-lg bg-tactical-accent hover:bg-emerald-400 text-slate-950 font-mono font-semibold text-sm transition"
              >
                Connect
              </button>
            </div>
          </div>

          {!connected && (
            <p className="text-xs font-mono text-tactical-muted">
              {connectionError ||
                'Preview mode active. Connect to your local Mr AGENT server to execute live tasks; shortcut toolbar changes are saved automatically in this browser.'}
            </p>
          )}
        </section>

        {/* Real-time WebSocket Telemetry Stream */}
        <TelemetryPanel
          snapshot={telemetry.snapshot}
          connectionState={telemetry.connectionState}
          paused={telemetry.paused}
          wsRttMs={telemetry.wsRttMs}
          rttHistory={telemetry.rttHistory}
          error={telemetry.error}
          activeUrl={telemetry.activeUrl}
          customWsUrl={customWsUrl}
          onChangeCustomWsUrl={setCustomWsUrl}
          onTogglePause={telemetry.togglePause}
          onChangeInterval={telemetry.setIntervalMs}
          onPingPeer={telemetry.pingPeerOverWs}
          onReconnect={telemetry.forceReconnect}
        />

        {/* Active Agents Grid */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-cyan">
              Active Agents
            </h2>
            <span className="text-xs font-mono text-tactical-muted tabular-nums">
              {Object.values(agents).filter((a) => a.status === 'active').length} of {agentKeys.length} active
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Object.entries(agents).map(([id, info]) => {
              const active = info.status === 'active';
              return (
                <div
                  key={id}
                  className="rounded-xl border border-tactical-border bg-tactical-card p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-white truncate">
                        {info.name}
                      </span>
                      <span
                        className={`text-[11px] font-mono shrink-0 ${
                          active ? 'text-emerald-400' : 'text-tactical-muted'
                        }`}
                      >
                        {info.status.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      {info.role}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleAgent(id, info.status)}
                    className={`w-full py-1.5 rounded-lg text-xs font-mono border transition ${
                      active
                        ? 'border-rose-500/40 text-rose-300 hover:bg-rose-500/10'
                        : 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                    }`}
                  >
                    {active ? 'Set Standby' : 'Activate'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Dispatch Task + Peers */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Task Dispatch Card */}
          <div className="lg:col-span-7 rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-accent">
                Dispatch Task
              </h2>
              {activeShortcutId && (
                <button
                  type="button"
                  onClick={() => {
                    const sc = shortcuts.find((s) => s.id === activeShortcutId);
                    if (sc) handleEditShortcut(sc);
                  }}
                  className="text-xs font-mono text-tactical-cyan hover:underline whitespace-nowrap"
                >
                  Edit loaded preset
                </button>
              )}
            </div>

            {/* Customizable Shortcuts Toolbar */}
            <ShortcutsToolbar
              shortcuts={shortcuts}
              settings={toolbarSettings}
              activeShortcutId={activeShortcutId}
              onSelectShortcut={handleSelectShortcut}
              onUpdateSettings={handleUpdateSettings}
              onOpenNew={handleOpenNewShortcut}
              onEditShortcut={handleEditShortcut}
              onOpenCustomize={() => setCustomizeOpen(true)}
              onReorderShortcuts={handleReorderShortcuts}
            />

            {/* Agent & Execution Target selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="taskAgent"
                  className="block text-xs font-mono text-tactical-muted mb-1"
                >
                  TARGET AGENT
                </label>
                <select
                  id="taskAgent"
                  value={taskAgent}
                  onChange={(e) => setTaskAgent(e.target.value)}
                  className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
                >
                  {agentKeys.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="taskTarget"
                  className="block text-xs font-mono text-tactical-muted mb-1"
                >
                  EXECUTION TARGET
                </label>
                <select
                  id="taskTarget"
                  value={taskTarget}
                  onChange={(e) => setTaskTarget(e.target.value)}
                  className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
                >
                  <option value="local">Local Termux Node</option>
                  {peers.map((p) => (
                    <option key={p.peer_id} value={p.peer_id}>
                      Peer: {p.peer_id} ({p.device || 'Remote'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Prompt Input */}
            <div key={promptFlashKey} className={promptFlashKey > 0 ? 'animate-prompt-flash' : ''}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="taskPrompt"
                  className="block text-xs font-mono text-tactical-muted"
                >
                  TASK PROMPT
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVoiceOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-tactical-border bg-tactical-surface text-[10px] font-mono text-tactical-cyan hover:border-tactical-cyan/45 transition"
                    title={`Dictate task in ${activeVoiceLang.label} (Alt+V)`}
                  >
                    <Mic className="w-3 h-3" aria-hidden="true" />
                    <span>Voice ({activeVoiceLang.shortCode})</span>
                  </button>
                  <span className="text-[11px] font-mono text-tactical-muted hidden sm:inline">
                    Ctrl/⌘+Enter to run
                  </span>
                </div>
              </div>
              <textarea
                ref={promptRef}
                id="taskPrompt"
                rows={4}
                dir={activeVoiceLang.dir}
                value={taskPrompt}
                onChange={(e) => {
                  setTaskPrompt(e.target.value);
                  if (activeShortcutId) {
                    const current = shortcuts.find((s) => s.id === activeShortcutId);
                    if (current && e.target.value !== current.prompt) {
                      setActiveShortcutId(null);
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void dispatchTask();
                  }
                }}
                placeholder="Click a shortcut above, use Voice Mode, or type a task..."
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent"
              />
            </div>

            {/* Inline Template Variable Inputs (shown when loaded prompt has {{var}}) */}
            {promptVariables.length > 0 && (
              <div className="rounded-lg border border-tactical-border bg-tactical-surface/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-tactical-cyan">
                    Command parameters
                  </span>
                  <span className="text-[11px] font-mono text-tactical-muted">
                    Resolved live before dispatch
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {promptVariables.map((key) => (
                    <div key={key}>
                      <label
                        htmlFor={`param-${key}`}
                        className="block text-[11px] font-mono text-tactical-muted mb-1"
                      >
                        {key}
                      </label>
                      <input
                        id={`param-${key}`}
                        type="text"
                        value={variableValues[key] || ''}
                        onChange={(e) =>
                          setVariableValues((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        placeholder={`Value for ${key}`}
                        className="w-full rounded-md bg-tactical-card border border-tactical-border px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-tactical-accent"
                      />
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-tactical-border">
                  <p className="text-[11px] font-mono text-tactical-muted mb-0.5">Preview</p>
                  <p className="text-xs font-mono text-slate-200 leading-relaxed break-words">
                    {resolvedPrompt}
                  </p>
                </div>
              </div>
            )}

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
                <input
                  id="autoActivate"
                  type="checkbox"
                  checked={autoActivate}
                  onChange={(e) => setAutoActivate(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Auto-activate standby agent</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                {taskPrompt.trim().length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTaskPrompt('');
                        setActiveShortcutId(null);
                        setVariableValues({});
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-tactical-muted hover:text-white hover:border-tactical-border-hover transition whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSavePromptAsShortcut}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-tactical-cyan hover:border-tactical-cyan/40 hover:bg-tactical-elevated transition whitespace-nowrap"
                      title="Save current prompt to shortcuts toolbar"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save shortcut</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={dispatching}
                  onClick={() => void dispatchTask()}
                  className="px-5 py-2 rounded-lg bg-tactical-accent hover:bg-emerald-400 text-slate-950 font-mono font-semibold text-sm transition disabled:opacity-60 whitespace-nowrap"
                >
                  {dispatching ? 'Running...' : 'Run Task'}
                </button>
              </div>
            </div>
          </div>

          {/* Peers Panel */}
          <div className="lg:col-span-5 rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-amber">
                Peer Nodes (Samsung / LAN)
              </h2>
              <span className="text-xs font-mono text-tactical-muted tabular-nums">
                {peers.length} listed
              </span>
            </div>

            {peers.length === 0 ? (
              <p className="text-xs font-mono text-tactical-muted py-4">
                No peers configured on this node.
              </p>
            ) : (
              <div className="space-y-3">
                {peers.map((p) => {
                  const status = peerHealth[p.peer_id];
                  return (
                    <div
                      key={p.peer_id}
                      className="rounded-lg border border-tactical-border bg-tactical-surface p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-semibold text-white truncate">
                            {p.name}{' '}
                            {p.username && (
                              <span className="text-tactical-cyan text-xs font-normal">
                                {p.username}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono text-tactical-muted truncate mt-0.5">
                            {p.device || 'Device'} · {p.base_url || 'No URL set'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handlePingPeer(p.peer_id)}
                          disabled={status?.checking}
                          className="px-2.5 py-1 rounded bg-tactical-elevated border border-tactical-border text-xs font-mono text-tactical-cyan hover:bg-tactical-border transition shrink-0 disabled:opacity-60"
                        >
                          {status?.checking ? 'Checking...' : 'Ping'}
                        </button>
                      </div>

                      {status?.checking && (
                        <div className="text-xs font-mono text-slate-400">Checking...</div>
                      )}
                      {!status?.checking && status?.data && (
                        <div
                          className={`text-xs font-mono tabular-nums ${
                            status.data.reachable ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {status.data.reachable
                            ? `Online (${status.data.latency_ms ?? 0} ms)`
                            : `Offline: ${status.data.error || 'unreachable'}`}
                        </div>
                      )}
                      {!status?.checking && status?.error && (
                        <div className="text-xs font-mono text-tactical-amber">
                          {status.error}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* LLM / Host Config */}
        <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
          <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-cyan">
            LLM &amp; Host Routing (/config)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="cfgProvider"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                PROVIDER
              </label>
              <select
                id="cfgProvider"
                value={llmConfig.provider}
                onChange={(e) =>
                  setLlmConfig((prev) => ({
                    ...prev,
                    provider: e.target.value as LlmConfig['provider'],
                  }))
                }
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              >
                <option value="local">local (tools only)</option>
                <option value="openai_compat">openai_compat</option>
                <option value="ollama">ollama</option>
                <option value="gemini">gemini</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="cfgBaseUrl"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                BASE URL
              </label>
              <input
                id="cfgBaseUrl"
                type="text"
                value={llmConfig.base_url}
                onChange={(e) =>
                  setLlmConfig((prev) => ({ ...prev, base_url: e.target.value }))
                }
                placeholder="http://192.168.0.103:11434/v1"
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
            <div>
              <label
                htmlFor="cfgModel"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                MODEL
              </label>
              <input
                id="cfgModel"
                type="text"
                value={llmConfig.model}
                onChange={(e) =>
                  setLlmConfig((prev) => ({ ...prev, model: e.target.value }))
                }
                placeholder="gpt-4o-mini"
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
            <div>
              <label
                htmlFor="cfgApiKey"
                className="block text-xs font-mono text-tactical-muted mb-1"
              >
                PROVIDER KEY (OPTIONAL)
              </label>
              <input
                id="cfgApiKey"
                type="password"
                value={cfgApiKey}
                onChange={(e) => setCfgApiKey(e.target.value)}
                placeholder="Leave blank to keep"
                className="w-full rounded-lg bg-tactical-surface border border-tactical-border px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-tactical-accent"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleSaveLlmConfig()}
              className="px-4 py-2 rounded-lg bg-tactical-elevated hover:bg-tactical-border border border-tactical-border text-xs font-mono text-tactical-cyan transition"
            >
              Save Host Config
            </button>
          </div>
        </section>

        {/* Task Success vs Failure Analytics (Recharts) */}
        <TaskAnalyticsCard tasks={tasks} />

        {/* Task History */}
        <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-xs uppercase tracking-widest text-slate-300">
              Recent Tasks
            </h2>
            <span className="text-xs font-mono text-tactical-muted tabular-nums">
              {taskSearch.trim()
                ? `${filteredTasks.length} of ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`
                : `${totalTasks} ${totalTasks === 1 ? 'task' : 'tasks'}`}
            </span>
          </div>

          {tasks.length > 0 && (
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-tactical-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && taskSearch) {
                    setTaskSearch('');
                  }
                }}
                aria-label="Filter recent tasks by keyword or agent name"
                placeholder="Search by keyword, agent, status, or target..."
                className="w-full rounded-lg border border-tactical-border bg-tactical-surface pl-9 pr-9 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent transition"
              />
              {taskSearch && (
                <button
                  type="button"
                  onClick={() => setTaskSearch('')}
                  aria-label="Clear task search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-tactical-muted hover:text-white transition"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {tasks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/50 px-4 py-6 text-center">
              <p className="text-xs font-mono text-tactical-muted">
                No tasks dispatched yet. Pick a shortcut above to run your first command.
              </p>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-tactical-border bg-tactical-surface/50 px-4 py-6 text-center space-y-2">
              <p className="text-xs font-mono text-tactical-muted">
                No tasks match &ldquo;{taskSearch.trim()}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setTaskSearch('')}
                className="px-2.5 py-1 rounded-md border border-tactical-border bg-tactical-elevated hover:bg-tactical-border text-[11px] font-mono text-tactical-cyan transition"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((t) => {
                const resultStr = t.result
                  ? JSON.stringify(t.result, null, 2)
                  : t.error || '';
                const statusLower = (t.status || '').toLowerCase();
                const statusTone = statusLower.includes('fail') || statusLower.includes('err')
                  ? 'text-rose-400'
                  : statusLower.includes('complete') || statusLower.includes('ok') || statusLower.includes('success')
                    ? 'text-emerald-400'
                    : 'text-tactical-cyan';

                return (
                  <div
                    key={t.id || `${t.agent_name}-${t.created_at}`}
                    className="rounded-lg border border-tactical-border bg-tactical-surface p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono min-w-0">
                        <span className={`font-semibold ${statusTone}`}>
                          {t.agent_name}
                        </span>
                        <span className="text-tactical-muted" aria-hidden="true">·</span>
                        <span className="text-slate-300">{t.status}</span>
                        {t.target && (
                          <>
                            <span className="text-tactical-muted" aria-hidden="true">·</span>
                            <span className="text-tactical-muted">{t.target}</span>
                          </>
                        )}
                        {t.created_at && (
                          <>
                            <span className="text-tactical-muted" aria-hidden="true">·</span>
                            <span className="text-tactical-muted tabular-nums">
                              {formatRelativeTime(t.created_at)}
                            </span>
                          </>
                        )}
                      </div>

                      {t.task && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setTaskAgent(t.agent_name);
                              setTaskPrompt(t.task || '');
                              setActiveShortcutId(null);
                              setVariableValues({});
                              setPromptFlashKey((k) => k + 1);
                              promptRef.current?.focus();
                              showToast('Loaded task into composer');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-tactical-border text-[11px] font-mono text-slate-300 hover:text-white hover:border-tactical-border-hover transition"
                            title="Reload into Dispatch Task"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>Reload</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(t.task || '', 'task prompt')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-tactical-border text-[11px] font-mono text-slate-300 hover:text-white hover:border-tactical-border-hover transition"
                            title="Copy task prompt"
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Copy</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {t.task && (
                      <p className="text-xs text-slate-200 leading-relaxed break-words">
                        {t.task}
                      </p>
                    )}

                    {resultStr && (
                      <pre className="rounded-md bg-tactical-bg border border-tactical-border p-2.5 text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
                        {resultStr}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Nearby Area Detection (WebSocket + Geolocation) */}
        <AreaPresencePanel
          presenceMembers={telemetry.presenceMembers}
          posts={communityPosts}
          wsConnected={
            telemetry.connectionState === 'streaming' ||
            telemetry.connectionState === 'paused'
          }
          aiResources={selectedAiProviders}
          onAnnounce={telemetry.announcePresence}
          onHeartbeat={telemetry.sendPresenceHeartbeat}
          onLeave={telemetry.leavePresence}
          onCoordsChange={setAreaCoords}
          onNotify={showToast}
        />

        {/* Shared AI Resource Pool (Opt-in + Local AI Auto-Probe) */}
        <AiResourcePoolPanel
          nodes={telemetry.aiNodes}
          areaCoords={areaCoords}
          selectedProviders={selectedAiProviders}
          onChangeSelectedProviders={setSelectedAiProviders}
          onNotify={showToast}
        />

        {/* Local Weather Alerts & Live Local News */}
        <LocalIntelPanel coords={areaCoords} />

        {/* Live Google Docs & Gmail Integration */}
        <WorkspaceHubPanel
          user={fbUser}
          accessToken={workspaceToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          voiceLanguage={voiceSettings.language}
          latestTaskPrompt={taskPrompt}
          onSignIn={() => void handleGoogleSignIn()}
          onTokenExpired={() => {
            clearWorkspaceAccessToken();
            setWorkspaceToken(null);
          }}
          onSendToTask={(text) => {
            setTaskPrompt(text);
            setActiveShortcutId(null);
            setPromptFlashKey((k) => k + 1);
            showToast('Loaded into Dispatch Task');
            promptRef.current?.focus();
          }}
          onReadAloud={(text) => {
            speakText(text, voiceSettings);
          }}
          onNotify={showToast}
        />

        {/* Community Feed Section */}
        <CommunityFeed
          posts={communityPosts}
          activeCoords={areaCoords}
          onCreatePost={handleCreatePost}
        />
      </main>

      {/* Shortcut Create / Edit Modal */}
      <ShortcutModal
        open={modalOpen}
        editingShortcut={editingShortcut}
        initialDraft={modalDraft}
        agents={agentKeys}
        peers={peers}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveShortcut}
        onDelete={handleDeleteShortcut}
      />

      {/* Customize Shortcuts Toolbar Slide-Over */}
      <CustomizeToolbarDrawer
        open={customizeOpen}
        shortcuts={shortcuts}
        settings={toolbarSettings}
        onClose={() => setCustomizeOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onOpenNew={() => {
          setEditingShortcut(null);
          setModalDraft(undefined);
          setModalOpen(true);
        }}
        onEditShortcut={(sc) => {
          setEditingShortcut(sc);
          setModalDraft(undefined);
          setModalOpen(true);
        }}
        onDuplicateShortcut={handleDuplicateShortcut}
        onTogglePin={handleTogglePin}
        onMoveShortcut={handleMoveShortcut}
        onDeleteShortcut={handleDeleteShortcut}
        onImportShortcuts={handleImportShortcuts}
        onResetDefaults={handleResetDefaults}
      />

      {/* Emergency Broadcast Modal */}
      <EmergencyBroadcastModal
        open={emergencyModalOpen}
        areaCoords={areaCoords}
        connectedClients={telemetry.snapshot?.host.connectedClients ?? 1}
        peerCount={peers.length}
        initialMessage={emergencyPrefill}
        voiceLanguage={voiceSettings.language}
        onClose={() => {
          setEmergencyModalOpen(false);
          setEmergencyPrefill('');
        }}
        onBroadcastSent={(alert) => {
          if (fbUser?.emailVerified) {
            void publishEmergencyAlertToCloud(fbUser, alert).catch(() => {});
          }
          showToast(`Emergency alert pushed to ${alert.notifiedClients} client(s)`, 'warn');
        }}
      />

      {/* Multilingual Voice Mode Floating Console (EN / BN / HI / UR / AR) */}
      <VoiceModePanel
        open={voiceOpen}
        settings={voiceSettings}
        isListening={voiceListening}
        onListeningChange={setVoiceListening}
        onUpdateSettings={setVoiceSettings}
        onClose={() => setVoiceOpen(false)}
        onLoadTask={(text, autoRun) => {
          setTaskPrompt(text);
          setActiveShortcutId(null);
          setPromptFlashKey((k) => k + 1);
          if (autoRun) {
            void dispatchTask({
              agent: taskAgent,
              target: taskTarget,
              prompt: text,
              autoActivate,
              shortcutLabel: `Voice (${activeVoiceLang.shortCode})`,
            });
          } else {
            showToast(`Voice task loaded (${activeVoiceLang.label})`);
            promptRef.current?.focus();
          }
        }}
        onTriggerEmergency={(prefill) => {
          setEmergencyPrefill(prefill);
          setEmergencyModalOpen(true);
          showToast('Review and confirm emergency broadcast', 'warn');
        }}
        onTriggerShortcutCategory={(category, rawText) => {
          const match = shortcuts.find((s) => s.category === category);
          if (match) {
            handleSelectShortcut(match);
          } else {
            setTaskPrompt(rawText);
            setPromptFlashKey((k) => k + 1);
            showToast(`Loaded ${category} voice command`);
          }
        }}
        onTriggerSync={() => void refreshAll(true)}
        onNotify={showToast}
      />

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border shadow-xl text-xs font-mono transition ${
            toast.tone === 'err'
              ? 'bg-tactical-card border-tactical-danger/50 text-rose-300'
              : toast.tone === 'warn'
                ? 'bg-tactical-card border-tactical-amber/50 text-amber-300'
                : 'bg-tactical-card border-tactical-accent/50 text-emerald-300'
          }`}
        >
          {toast.tone === 'ok' || !toast.tone ? (
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : null}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
