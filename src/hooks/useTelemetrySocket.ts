import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiResourceNode,
  AreaPresenceMember,
  CommunityPost,
  EmergencyAlert,
  StreamConnectionState,
  TelemetrySnapshot,
} from '../types/dispatch';

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
}

interface UseTelemetrySocketOptions {
  customWsUrl?: string;
  onPostCreated?: (post: CommunityPost) => void;
  onEmergencyAlert?: (alert: EmergencyAlert) => void;
}

export function buildDefaultWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/telemetry`;
}

export function useTelemetrySocket({
  customWsUrl,
  onPostCreated,
  onEmergencyAlert,
}: UseTelemetrySocketOptions = {}) {
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot | null>(null);
  const [connectionState, setConnectionState] = useState<StreamConnectionState>('connecting');
  const [paused, setPaused] = useState(false);
  const [wsRttMs, setWsRttMs] = useState<number | null>(null);
  const [rttHistory, setRttHistory] = useState<number[]>([]);
  const [lastMessageAt, setLastMessageAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);
  const [presenceMembers, setPresenceMembers] = useState<AreaPresenceMember[]>([]);
  const [aiNodes, setAiNodes] = useState<AiResourceNode[]>([]);
  const [emergencyAlerts, setEmergencyAlerts] = useState<EmergencyAlert[]>([]);

  const socketRef = useRef<WebSocket | null>(null);
  const pausedRef = useRef(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const onPostCreatedRef = useRef(onPostCreated);
  const onEmergencyAlertRef = useRef(onEmergencyAlert);

  pausedRef.current = paused;
  onPostCreatedRef.current = onPostCreated;
  onEmergencyAlertRef.current = onEmergencyAlert;

  const targetUrl = customWsUrl?.trim() || buildDefaultWsUrl();

  const sendMessage = useCallback((payload: Record<string, unknown>) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // Expose browser Battery Status API readings if the user's device supports it (e.g. Chrome/Android/Termux)
  const reportDeviceBattery = useCallback(async () => {
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery !== 'function') return;
    try {
      const bat = await nav.getBattery();
      sendMessage({
        type: 'battery:report',
        levelPct: Math.round(bat.level * 100),
        charging: Boolean(bat.charging),
      });
    } catch {
      // Browser denied or unsupported
    }
  }, [sendMessage]);

  useEffect(() => {
    let unmounted = false;

    const cleanupSocket = () => {
      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (socketRef.current) {
        socketRef.current.onclose = null;
        socketRef.current.onerror = null;
        socketRef.current.onmessage = null;
        socketRef.current.onopen = null;
        socketRef.current.close();
        socketRef.current = null;
      }
    };

    const connect = () => {
      cleanupSocket();
      if (unmounted) return;
      setConnectionState(retryCountRef.current > 0 ? 'reconnecting' : 'connecting');

      let ws: WebSocket;
      try {
        ws = new WebSocket(targetUrl);
      } catch {
        setConnectionState('offline');
        setError('Invalid WebSocket URL.');
        return;
      }

      socketRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        retryCountRef.current = 0;
        setError(null);
        setConnectionState(pausedRef.current ? 'paused' : 'streaming');

        // Immediately send an application-level ping to measure true WebSocket RTT
        ws.send(JSON.stringify({ type: 'ping', clientTs: Date.now() }));
        void reportDeviceBattery();

        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', clientTs: Date.now() }));
          }
        }, 3000);
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'pong') {
          const clientTs = typeof msg.clientTs === 'number' ? msg.clientTs : null;
          if (clientTs !== null) {
            const rtt = Math.max(1, Math.round(Date.now() - clientTs));
            setWsRttMs(rtt);
            setRttHistory((prev) => {
              const next = [...prev, rtt];
              return next.length > 24 ? next.slice(-24) : next;
            });
          }
          return;
        }

        if (type === 'post:created' && msg.post && typeof msg.post === 'object') {
          onPostCreatedRef.current?.(msg.post as CommunityPost);
          return;
        }

        if (type === 'presence:sync' && Array.isArray(msg.members)) {
          setPresenceMembers(msg.members as AreaPresenceMember[]);
          return;
        }

        if (type === 'ai:sync' && Array.isArray(msg.nodes)) {
          setAiNodes(msg.nodes as AiResourceNode[]);
          return;
        }

        if (type === 'emergency:sync' && Array.isArray(msg.alerts)) {
          setEmergencyAlerts(msg.alerts as EmergencyAlert[]);
          return;
        }

        if (type === 'emergency:alert' && msg.alert && typeof msg.alert === 'object') {
          const incoming = msg.alert as EmergencyAlert;
          setEmergencyAlerts((prev) => {
            if (prev.some((a) => a.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 20);
          });
          onEmergencyAlertRef.current?.(incoming);
          return;
        }

        if ((type === 'telemetry:init' || type === 'telemetry:tick') && msg.data) {
          if (pausedRef.current && type === 'telemetry:tick') return;
          setSnapshot(msg.data as TelemetrySnapshot);
          setLastMessageAt(new Date().toISOString());
        }
      };

      ws.onerror = () => {
        if (unmounted) return;
        setError('WebSocket connection error.');
      };

      ws.onclose = () => {
        if (unmounted) return;
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        const delay = Math.min(15000, 1000 * Math.pow(2, retryCountRef.current));
        retryCountRef.current += 1;
        setConnectionState('reconnecting');
        retryTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    // Watch live browser Battery API updates if available
    let batteryObj: BatteryManagerLike | null = null;
    const handleBatteryChange = () => {
      if (!batteryObj) return;
      sendMessage({
        type: 'battery:report',
        levelPct: Math.round(batteryObj.level * 100),
        charging: Boolean(batteryObj.charging),
      });
    };
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat) => {
          if (unmounted) return;
          batteryObj = bat;
          bat.addEventListener('levelchange', handleBatteryChange);
          bat.addEventListener('chargingchange', handleBatteryChange);
        })
        .catch(() => {
          // Ignore unavailable battery API
        });
    }

    return () => {
      unmounted = true;
      cleanupSocket();
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', handleBatteryChange);
        batteryObj.removeEventListener('chargingchange', handleBatteryChange);
      }
    };
  }, [targetUrl, reconnectTick, reportDeviceBattery, sendMessage]);

  const togglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      setConnectionState(
        socketRef.current?.readyState === WebSocket.OPEN
          ? next
            ? 'paused'
            : 'streaming'
          : 'reconnecting'
      );
      return next;
    });
  }, []);

  const setIntervalMs = useCallback(
    (intervalMs: 1000 | 2000 | 5000) => {
      sendMessage({ type: 'stream:set-interval', intervalMs });
    },
    [sendMessage]
  );

  const pingPeerOverWs = useCallback(
    (peerId: string) => {
      return sendMessage({ type: 'peer:ping', peerId });
    },
    [sendMessage]
  );

  const setAgentStatusOverWs = useCallback(
    (agentId: string, status: 'active' | 'standby') => {
      return sendMessage({ type: 'agent:set-status', agentId, status });
    },
    [sendMessage]
  );

  const notifyTaskDispatched = useCallback(
    (agentId: string) => {
      return sendMessage({ type: 'task:dispatched', agentId });
    },
    [sendMessage]
  );

  const announcePresence = useCallback(
    (payload: {
      clientId: string;
      displayName: string;
      area: string;
      lat: number;
      lon: number;
      coarse: boolean;
      aiResources?: string[];
    }) => {
      return sendMessage({ type: 'presence:announce', ...payload });
    },
    [sendMessage]
  );

  const sendPresenceHeartbeat = useCallback(
    (clientId: string) => {
      return sendMessage({ type: 'presence:heartbeat', clientId });
    },
    [sendMessage]
  );

  const leavePresence = useCallback(
    (clientId: string) => {
      return sendMessage({ type: 'presence:leave', clientId });
    },
    [sendMessage]
  );

  const forceReconnect = useCallback(() => {
    retryCountRef.current = 0;
    setError(null);
    setReconnectTick((n) => n + 1);
  }, []);

  return {
    snapshot,
    presenceMembers,
    aiNodes,
    emergencyAlerts,
    connectionState,
    paused,
    wsRttMs,
    rttHistory,
    lastMessageAt,
    error,
    activeUrl: targetUrl,
    togglePause,
    setIntervalMs,
    pingPeerOverWs,
    setAgentStatusOverWs,
    notifyTaskDispatched,
    announcePresence,
    sendPresenceHeartbeat,
    leavePresence,
    forceReconnect,
    reportDeviceBattery,
  };
}
