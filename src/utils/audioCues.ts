export type TacticalCueType = 'dispatch' | 'complete' | 'error';

export interface AudioCueSettings {
  enabled: boolean;
  volume: number; // 0 to 1
}

export const AUDIO_STORAGE_KEY = 'mr_agent_audio_settings';

export const DEFAULT_AUDIO_SETTINGS: AudioCueSettings = {
  enabled: false,
  volume: 0.45,
};

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {
      // Ignore browser gesture restrictions silently
    });
  }
  return sharedCtx;
}

function scheduleTone(
  ctx: AudioContext,
  startOffsetSec: number,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'triangle'
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + durationSec);
  }

  // Smooth attack/release envelope prevents audible clicks
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Synthesize crisp, low-latency tactical beep feedback via Web Audio API.
 */
export function playTacticalCue(cue: TacticalCueType, volume = 0.45): void {
  const clamped = Math.max(0, Math.min(1, volume));
  if (clamped <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const gainScale = clamped * 0.22;

  try {
    if (cue === 'dispatch') {
      // Crisp short upward confirmation chirp
      scheduleTone(ctx, 0, 620, 660, 0.055, gainScale, 'triangle');
      scheduleTone(ctx, 0.068, 880, 920, 0.075, gainScale * 0.9, 'sine');
      return;
    }

    if (cue === 'complete') {
      // Resolved tactical three-step completion chime
      scheduleTone(ctx, 0, 523.25, 523.25, 0.06, gainScale * 0.85, 'triangle');
      scheduleTone(ctx, 0.072, 659.25, 659.25, 0.065, gainScale * 0.9, 'triangle');
      scheduleTone(ctx, 0.148, 1046.5, 1046.5, 0.115, gainScale, 'sine');
      return;
    }

    if (cue === 'error') {
      // Subtle low double-pulse warning tone
      scheduleTone(ctx, 0, 260, 220, 0.085, gainScale, 'sawtooth');
      scheduleTone(ctx, 0.11, 210, 175, 0.12, gainScale * 0.9, 'sawtooth');
    }
  } catch {
    // Audio playback can fail silently if blocked by environment
  }
}
