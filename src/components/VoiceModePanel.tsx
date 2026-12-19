import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  Radio,
  Send,
  Settings2,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { VoiceLanguageCode, VoiceSettings } from '../types/dispatch';
import {
  SpeechRecognitionLike,
  VOICE_LANGUAGES,
  findMatchingVoices,
  getAvailableVoices,
  getSpeechRecognitionCtor,
  getVoiceLanguage,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  parseVoiceCommand,
  speakText,
  stopSpeaking,
} from '../utils/voiceEngine';

interface VoiceModePanelProps {
  open: boolean;
  settings: VoiceSettings;
  isListening: boolean;
  onListeningChange: (listening: boolean) => void;
  onUpdateSettings: (updater: (prev: VoiceSettings) => VoiceSettings) => void;
  onClose: () => void;
  onLoadTask: (text: string, autoDispatch: boolean) => void;
  onTriggerEmergency: (prefillMessage: string) => void;
  onTriggerShortcutCategory: (category: 'health' | 'security' | 'logs', rawText: string) => void;
  onTriggerSync: () => void;
  onNotify: (message: string, tone?: 'ok' | 'warn' | 'err') => void;
}

export function VoiceModePanel({
  open,
  settings,
  isListening,
  onListeningChange,
  onUpdateSettings,
  onClose,
  onLoadTask,
  onTriggerEmergency,
  onTriggerShortcutCategory,
  onTriggerSync,
  onNotify,
}: VoiceModePanelProps) {
  const [interimText, setInterimText] = useState('');
  const [finalText, setFinalText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [lastIntentLabel, setLastIntentLabel] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const activeLang = useMemo(() => getVoiceLanguage(settings.language), [settings.language]);
  const sttSupported = useMemo(() => isSpeechRecognitionSupported(), []);
  const ttsSupported = useMemo(() => isSpeechSynthesisSupported(), []);

  useEffect(() => {
    if (!ttsSupported) return;
    const syncVoices = () => setAvailableVoices(getAvailableVoices());
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [ttsSupported]);

  const matchingVoices = useMemo(
    () => findMatchingVoices(availableVoices, settings.language),
    [availableVoices, settings.language]
  );

  const speakPhrase = useCallback(
    (phrase: string) => {
      const result = speakText(phrase, settingsRef.current, {
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
        onError: () => setSpeaking(false),
      });
      if (result.status === 'fallback-lang') {
        onNotify(`No native ${activeLang.label} voice installed; using device default.`, 'warn');
      } else if (result.status === 'unsupported') {
        onNotify('Speech synthesis is unavailable in this browser.', 'warn');
      }
    },
    [activeLang.label, onNotify]
  );

  const executeTranscript = useCallback(
    (rawText: string, forceDispatch = false) => {
      const clean = rawText.trim();
      if (!clean) return;
      const curSettings = settingsRef.current;
      const langMeta = getVoiceLanguage(curSettings.language);
      const intent = parseVoiceCommand(clean, curSettings.language);

      if (intent.kind === 'emergency') {
        setLastIntentLabel(`Emergency -> ${langMeta.shortCode}`);
        onTriggerEmergency(intent.text);
        if (curSettings.enabled) {
          speakText(langMeta.phrases.emergencyOpened, curSettings);
        }
        return;
      }

      if (intent.kind === 'sync') {
        setLastIntentLabel(`Sync -> ${langMeta.shortCode}`);
        onTriggerSync();
        if (curSettings.enabled) {
          speakText(langMeta.phrases.synced, curSettings);
        }
        return;
      }

      if (intent.kind === 'shortcut') {
        setLastIntentLabel(`Preset (${intent.category}) -> ${langMeta.shortCode}`);
        onTriggerShortcutCategory(intent.category, intent.text);
        if (forceDispatch || curSettings.autoDispatch) {
          onLoadTask(intent.text, true);
          if (curSettings.enabled) speakText(langMeta.phrases.taskDispatched, curSettings);
        } else {
          if (curSettings.enabled) speakText(langMeta.phrases.taskLoaded, curSettings);
        }
        return;
      }

      const shouldDispatch = forceDispatch || curSettings.autoDispatch;
      setLastIntentLabel(shouldDispatch ? 'Dispatched task' : 'Loaded to task');
      onLoadTask(intent.text, shouldDispatch);
      if (curSettings.enabled) {
        speakText(
          shouldDispatch ? langMeta.phrases.taskDispatched : langMeta.phrases.taskLoaded,
          curSettings
        );
      }
    },
    [onLoadTask, onTriggerEmergency, onTriggerShortcutCategory, onTriggerSync]
  );

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already stopped
    }
    recognitionRef.current = null;
    onListeningChange(false);
    setInterimText('');
  }, [onListeningChange]);

  const startListening = useCallback(() => {
    setErrorText(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorText(activeLang.placeholders.unsupported);
      return;
    }

    stopSpeaking();
    try {
      recognitionRef.current?.abort();
    } catch {
      // Ignore abort errors
    }

    const recognition = new Ctor();
    recognition.lang = settingsRef.current.language;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let capturedFinal = '';

    recognition.onstart = () => {
      onListeningChange(true);
      setInterimText('');
      setErrorText(null);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += piece;
        } else {
          interim += piece;
        }
      }
      if (interim) setInterimText(interim);
      if (finalChunk) {
        capturedFinal = `${capturedFinal} ${finalChunk}`.trim();
        setFinalText(capturedFinal);
        setInterimText('');
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'no-speech') {
        setErrorText(`No speech detected in ${activeLang.label}. Tap Listen to retry.`);
      } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorText('Microphone permission denied. Enable mic access in your browser settings.');
      } else if (event.error === 'language-not-supported') {
        setErrorText(`${activeLang.label} speech recognition is not supported on this device.`);
      } else if (event.error !== 'aborted') {
        setErrorText(`Voice error: ${event.error}`);
      }
      onListeningChange(false);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      onListeningChange(false);
      setInterimText('');
      if (capturedFinal.trim()) {
        executeTranscript(capturedFinal.trim(), false);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      onListeningChange(false);
      setErrorText('Could not start microphone capture.');
    }
  }, [activeLang.label, activeLang.placeholders.unsupported, executeTranscript, onListeningChange]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  // Stop listening if user switches language mid-capture
  const handleSelectLanguage = (code: VoiceLanguageCode) => {
    if (isListening) stopListening();
    setErrorText(null);
    setLastIntentLabel(null);
    onUpdateSettings((prev) => ({
      ...prev,
      enabled: true,
      language: code,
      voiceURI: '',
    }));
    const langMeta = getVoiceLanguage(code);
    onNotify(`Voice language: ${langMeta.label} (${langMeta.nativeLabel})`);
  };

  if (!open) return null;

  const displayPreview = interimText || finalText;

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-label="Voice Mode Command Console"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:w-[460px] z-40 rounded-2xl border border-tactical-accent/35 bg-tactical-card/95 backdrop-blur-md shadow-2xl shadow-black/60 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-tactical-border bg-tactical-surface/90">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition ${
              isListening
                ? 'border-tactical-accent bg-tactical-accent/20 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                : 'border-tactical-border bg-tactical-card text-tactical-cyan'
            }`}
          >
            {isListening ? (
              <Mic className="w-4 h-4 animate-pulse" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-mono text-xs font-bold tracking-wider text-white uppercase">
              Voice Mode
            </h2>
            <p className="text-[11px] font-mono text-tactical-muted truncate">
              {isListening ? activeLang.placeholders.listening : `${activeLang.label} · ${activeLang.nativeLabel}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            aria-expanded={showSettings}
            title="Voice settings"
            className={`p-1.5 rounded-lg border transition ${
              showSettings
                ? 'border-tactical-cyan/40 bg-tactical-cyan/15 text-tactical-cyan'
                : 'border-tactical-border bg-tactical-card text-slate-400 hover:text-white'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (isListening) stopListening();
              onClose();
            }}
            aria-label="Close voice mode"
            className="p-1.5 rounded-lg border border-tactical-border bg-tactical-card text-slate-400 hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3.5">
        {/* 5-Language Segmented Selector */}
        <div
          role="group"
          aria-label="Voice language"
          className="grid grid-cols-5 gap-1 p-1 rounded-xl border border-tactical-border bg-tactical-surface"
        >
          {VOICE_LANGUAGES.map((lang) => {
            const active = lang.code === settings.language;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang.code)}
                className={`px-1.5 py-1.5 rounded-lg text-center transition focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  active
                    ? 'bg-tactical-accent text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-300 hover:bg-tactical-elevated hover:text-white'
                }`}
              >
                <span className="block text-[11px] font-sans leading-tight truncate">
                  {lang.nativeLabel}
                </span>
                <span
                  className={`block text-[9px] font-mono leading-tight mt-0.5 ${
                    active ? 'text-slate-900' : 'text-tactical-muted'
                  }`}
                >
                  {lang.shortCode}
                </span>
              </button>
            );
          })}
        </div>

        {/* Main Mic Control + Waveform */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={isListening ? stopListening : startListening}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-mono text-xs font-semibold border transition shrink-0 ${
              isListening
                ? 'bg-rose-500 hover:bg-rose-400 border-rose-400 text-white'
                : 'bg-tactical-accent hover:bg-emerald-400 border-emerald-400/60 text-slate-950'
            }`}
          >
            {isListening ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </>
            ) : sttSupported ? (
              <>
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>Listen</span>
              </>
            ) : (
              <>
                <MicOff className="w-4 h-4" aria-hidden="true" />
                <span>No Mic API</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (speaking) {
                stopSpeaking();
                setSpeaking(false);
              } else {
                speakPhrase(displayPreview || activeLang.phrases.testSpeech);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-tactical-border bg-tactical-elevated hover:bg-tactical-border text-xs font-mono text-tactical-cyan transition shrink-0"
          >
            <Volume2 className={`w-3.5 h-3.5 ${speaking ? 'animate-pulse text-emerald-300' : ''}`} aria-hidden="true" />
            <span>{speaking ? 'Stop' : 'Speak'}</span>
          </button>

          <div className="flex-1 flex items-center justify-end gap-1 h-8 px-2 rounded-lg border border-tactical-border/70 bg-tactical-surface overflow-hidden">
            {isListening ? (
              <div className="flex items-center gap-1" aria-hidden="true">
                <span className="w-1 h-3 rounded-full bg-emerald-400 animate-bounce [animation-delay:0ms]" />
                <span className="w-1 h-5 rounded-full bg-emerald-400 animate-bounce [animation-delay:120ms]" />
                <span className="w-1 h-4 rounded-full bg-cyan-400 animate-bounce [animation-delay:240ms]" />
                <span className="w-1 h-6 rounded-full bg-emerald-300 animate-bounce [animation-delay:90ms]" />
                <span className="w-1 h-3 rounded-full bg-emerald-400 animate-bounce [animation-delay:180ms]" />
              </div>
            ) : lastIntentLabel ? (
              <span className="text-[11px] font-mono text-emerald-300 truncate">
                {lastIntentLabel}
              </span>
            ) : (
              <span className="text-[11px] font-mono text-tactical-muted truncate">
                {sttSupported ? 'Alt+V to toggle' : 'Text fallback ready'}
              </span>
            )}
          </div>
        </div>

        {/* Transcript / Manual Command Input (respects RTL for Urdu & Arabic) */}
        <div className="space-y-1.5">
          <textarea
            rows={2}
            dir={activeLang.dir}
            value={interimText ? `${finalText ? `${finalText} ` : ''}${interimText}` : finalText}
            onChange={(e) => {
              setInterimText('');
              setFinalText(e.target.value);
            }}
            placeholder={
              isListening
                ? activeLang.placeholders.listening
                : sttSupported
                  ? activeLang.placeholders.ready
                  : activeLang.placeholders.manualHint
            }
            className="w-full rounded-xl border border-tactical-border bg-tactical-surface px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent/60 resize-none font-sans leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!finalText.trim()}
                onClick={() => executeTranscript(finalText, false)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-tactical-border bg-tactical-elevated hover:bg-tactical-border text-[11px] font-mono text-slate-200 disabled:opacity-40 transition"
              >
                <span>Route</span>
              </button>
              <button
                type="button"
                disabled={!finalText.trim()}
                onClick={() => {
                  onLoadTask(finalText.trim(), true);
                  if (settings.enabled) speakPhrase(activeLang.phrases.taskDispatched);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-tactical-accent/40 bg-tactical-accent/15 hover:bg-tactical-accent/25 text-[11px] font-mono text-emerald-300 disabled:opacity-40 transition"
              >
                <Send className="w-3 h-3" aria-hidden="true" />
                <span>Dispatch</span>
              </button>
              <button
                type="button"
                disabled={!finalText.trim()}
                onClick={() => onTriggerEmergency(finalText.trim())}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-mono text-rose-300 disabled:opacity-40 transition"
              >
                <Radio className="w-3 h-3" aria-hidden="true" />
                <span>SOS</span>
              </button>
            </div>

            {finalText && (
              <button
                type="button"
                onClick={() => {
                  setFinalText('');
                  setInterimText('');
                  setLastIntentLabel(null);
                }}
                className="text-[11px] font-mono text-tactical-muted hover:text-slate-200 transition"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {errorText && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-mono text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorText}</span>
          </div>
        )}

        {/* Localized Quick Voice Commands */}
        <div className="space-y-1.5 pt-1 border-t border-tactical-border/80">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-tactical-muted">
            <span>Quick commands ({activeLang.label})</span>
            <span>
              {matchingVoices.length > 0
                ? `${matchingVoices.length} voice${matchingVoices.length === 1 ? '' : 's'} ready`
                : ttsSupported
                  ? 'Default system voice'
                  : 'No TTS'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeLang.quickCommands.map((cmd) => (
              <button
                key={cmd.label}
                type="button"
                dir={activeLang.dir}
                onClick={() => {
                  setFinalText(cmd.text);
                  executeTranscript(cmd.text, false);
                }}
                className="px-2.5 py-1 rounded-lg border border-tactical-border bg-tactical-surface hover:border-tactical-cyan/45 hover:text-tactical-cyan text-[11px] font-sans text-slate-300 transition"
              >
                {cmd.label}
              </button>
            ))}
          </div>
        </div>

        {/* Collapsible Voice Settings */}
        {showSettings && (
          <div className="space-y-3 pt-3 border-t border-tactical-border text-xs font-mono">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoSpeakAlerts}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      enabled: true,
                      autoSpeakAlerts: e.target.checked,
                    }))
                  }
                  className="accent-emerald-500"
                />
                <span>Read emergency alerts</span>
              </label>

              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoSpeakTasks}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      enabled: true,
                      autoSpeakTasks: e.target.checked,
                    }))
                  }
                  className="accent-emerald-500"
                />
                <span>Read task completions</span>
              </label>

              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer sm:col-span-2">
                <input
                  type="checkbox"
                  checked={settings.autoDispatch}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      enabled: true,
                      autoDispatch: e.target.checked,
                    }))
                  }
                  className="accent-amber-500"
                />
                <span>Auto-dispatch spoken tasks (emergency always asks to confirm)</span>
              </label>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-tactical-muted">
                <label htmlFor="voice-rate">Speech speed</label>
                <span className="tabular-nums">{settings.rate.toFixed(1)}x</span>
              </div>
              <input
                id="voice-rate"
                type="range"
                min={0.7}
                max={1.4}
                step={0.1}
                value={settings.rate}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    rate: Number(e.target.value),
                  }))
                }
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>

            {ttsSupported && (
              <div className="space-y-1">
                <label htmlFor="voice-select" className="text-[11px] text-tactical-muted block">
                  Speech voice
                </label>
                <select
                  id="voice-select"
                  value={settings.voiceURI}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      voiceURI: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-tactical-border bg-tactical-surface px-2.5 py-1.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-tactical-accent/60"
                >
                  <option value="">
                    Auto ({matchingVoices[0]?.name || 'system default'})
                  </option>
                  {matchingVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                  {availableVoices
                    .filter((v) => !matchingVoices.some((m) => m.voiceURI === v.voiceURI))
                    .slice(0, 20)
                    .map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => speakPhrase(activeLang.phrases.testSpeech)}
                className="px-2.5 py-1.5 rounded-lg border border-tactical-cyan/40 bg-tactical-cyan/10 text-[11px] text-tactical-cyan hover:bg-tactical-cyan/20 transition"
              >
                Test {activeLang.label} voice
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    enabled: !prev.enabled,
                  }))
                }
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] transition ${
                  settings.enabled
                    ? 'border-tactical-accent/50 bg-tactical-accent/15 text-emerald-300'
                    : 'border-tactical-border bg-tactical-surface text-tactical-muted'
                }`}
              >
                {settings.enabled ? 'Voice feedback ON' : 'Voice feedback OFF'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
