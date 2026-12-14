import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Settings,
  SlidersHorizontal,
  Square,
  Terminal,
} from 'lucide-react';
import SageSettings from './components/SageSettings';
import { GeminiLiveClient } from './lib/geminiLive';
import {
  DEFAULT_SAGE_PREFS,
  LANGUAGE_OPTIONS,
  type ConnectionStatus,
  type InputLatency,
  type SagePrefs,
  type ToolLogItem,
  type TranscriptItem,
  type TurnLatency,
} from './types';
import './App.css';

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  offline: 'Offline',
  connecting: 'Connecting...',
  live: 'Live',
  error: 'Error',
};

function getLanguageShortLabel(code: string): string {
  if (!code) return 'Auto';
  const match = LANGUAGE_OPTIONS.find((opt) => opt.code === code);
  if (!match) return code;
  return match.label.split(' (')[0];
}

function formatLatencySec(ms: number | null): string {
  if (ms === null) return 'n/a';
  return `${(ms / 1000).toFixed(1)}s`;
}

const MAX_TRANSCRIPT_ITEMS = 100;
const MAX_TOOL_LOG_ITEMS = 50;

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const TranscriptRow = React.memo(function TranscriptRow({ item }: { item: TranscriptItem }) {
  return (
    <div className={`transcript-item ${item.role}`}>
      <span className="transcript-meta">
        {item.role === 'user' ? 'You' : 'Overwork AI'} · {formatTime(item.timestamp)}
      </span>
      <div className="transcript-bubble">{item.text}</div>
    </div>
  );
});

const ToolLogRow = React.memo(function ToolLogRow({ log }: { log: ToolLogItem }) {
  return (
    <div className="tool-card">
      <div className="tool-card-top">
        <span className="tool-name">{log.name}</span>
        <span className={`tool-badge ${log.status}`}>{log.status}</span>
      </div>
      {Object.keys(log.args).length > 0 && (
        <div className="tool-args">{JSON.stringify(log.args)}</div>
      )}
      {log.resultSummary && <div className="tool-result">{log.resultSummary}</div>}
    </div>
  );
});

function useThrottledBottomScroll(
  containerRef: React.RefObject<HTMLDivElement | null>,
  dep: unknown
) {
  const lastScrollRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const atBottomRef = useRef(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onScroll = () => {
      atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [containerRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !atBottomRef.current) return;

    const now = Date.now();
    const elapsed = now - lastScrollRef.current;
    const scrollToBottom = () => {
      lastScrollRef.current = Date.now();
      el.scrollTop = el.scrollHeight;
    };

    if (elapsed >= 300) {
      scrollToBottom();
    } else if (timerRef.current === null) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (atBottomRef.current) {
          scrollToBottom();
        }
      }, 300 - elapsed);
    }
  }, [containerRef, dep]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);
}

export default function App() {
  const [apiKey, setApiKey] = useState<string>('');
  const [languageCode, setLanguageCode] = useState<string>('');
  const [keyLoaded, setKeyLoaded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [languageDraft, setLanguageDraft] = useState('');
  const [keyError, setKeyError] = useState('');
  const [sagePrefs, setSagePrefs] = useState<SagePrefs>(DEFAULT_SAGE_PREFS);
  const [showSageSettings, setShowSageSettings] = useState(false);

  const [status, setStatus] = useState<ConnectionStatus>('offline');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [micMuted, setMicMuted] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [echoGuard, setEchoGuard] = useState(true);
  const [screenshotCount, setScreenshotCount] = useState(0);

  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [toolLogs, setToolLogs] = useState<ToolLogItem[]>([]);
  const [latencies, setLatencies] = useState<TurnLatency[]>([]);
  const [inputLatencies, setInputLatencies] = useState<InputLatency[]>([]);
  const [textInput, setTextInput] = useState('');

  const clientRef = useRef<GeminiLiveClient | null>(null);
  const transcriptListRef = useRef<HTMLDivElement | null>(null);
  const toolListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    Promise.all([
      window.overwork.getApiKey(),
      window.overwork.getLanguage(),
      window.overwork.getSagePrefs(),
    ])
      .then(([storedKey, storedLang, storedSage]) => {
        const cleanKey = (storedKey || '').trim();
        const cleanLang = (storedLang || '').trim();
        setApiKey(cleanKey);
        setKeyDraft(cleanKey);
        setLanguageCode(cleanLang);
        setLanguageDraft(cleanLang);
        if (storedSage) {
          setSagePrefs(storedSage);
        }
        setKeyLoaded(true);
        if (!cleanKey) {
          setShowSettings(true);
        }
      })
      .catch(() => {
        setKeyLoaded(true);
        setShowSettings(true);
      });

    return () => {
      void clientRef.current?.stop();
    };
  }, []);

  // Apply theme and ambient light CSS attributes to document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-ambient-color', sagePrefs.ambientColor);
    root.setAttribute('data-ambient-intensity', sagePrefs.ambientIntensity);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyResolvedTheme = () => {
      const resolved =
        sagePrefs.theme === 'system'
          ? media.matches
            ? 'dark'
            : 'light'
          : sagePrefs.theme;
      root.setAttribute('data-theme', resolved);
    };

    applyResolvedTheme();
    media.addEventListener('change', applyResolvedTheme);
    return () => media.removeEventListener('change', applyResolvedTheme);
  }, [sagePrefs.theme, sagePrefs.ambientColor, sagePrefs.ambientIntensity]);

  // Keep interactive UI clickable while allowing click-through on idle areas when enabled
  useEffect(() => {
    const isIdle = status === 'offline' || status === 'error';
    if (!sagePrefs.clickThroughWhenIdle || !isIdle || showSettings || showSageSettings) {
      void window.overwork.setIgnoreMouseEvents(false);
      return;
    }

    let lastIgnored = false;
    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const overInteractive = Boolean(
        target?.closest('button, input, select, .modal-card, .island-bar')
      );
      const shouldIgnore = !overInteractive;
      if (shouldIgnore !== lastIgnored) {
        lastIgnored = shouldIgnore;
        void window.overwork.setIgnoreMouseEvents(shouldIgnore);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      void window.overwork.setIgnoreMouseEvents(false);
    };
  }, [sagePrefs.clickThroughWhenIdle, status, showSettings, showSageSettings]);

  useThrottledBottomScroll(transcriptListRef, transcript);
  useThrottledBottomScroll(toolListRef, toolLogs);

  const appendTranscriptChunk = useCallback(
    (role: 'user' | 'model', chunk: string, isFinal: boolean, isInterim = false) => {
      setTranscript((prev) => {
        const next = prev.slice();
        const last = next[next.length - 1];

        // Finalize any open opposite-role bubble before starting a new turn
        if (last && last.role !== role && !last.final) {
          next[next.length - 1] = {
            ...last,
            final: true,
            interim: false,
          };
        }

        const currentLast = next[next.length - 1];
        if (currentLast && currentLast.role === role && !currentLast.final) {
          let updatedText = currentLast.text;
          if (isInterim) {
            updatedText = chunk || currentLast.text;
          } else if (currentLast.interim) {
            updatedText = chunk || currentLast.text;
          } else if (chunk) {
            updatedText = `${currentLast.text}${chunk}`;
          }
          next[next.length - 1] = {
            ...currentLast,
            text: updatedText,
            final: isFinal,
            interim: isInterim,
          };
          return next;
        }

        if (!chunk.trim()) {
          return next;
        }

        const nextItem: TranscriptItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role,
          text: chunk,
          timestamp: Date.now(),
          final: isFinal,
          interim: isInterim,
        };
        next.push(nextItem);
        return next.length > MAX_TRANSCRIPT_ITEMS ? next.slice(-MAX_TRANSCRIPT_ITEMS) : next;
      });
    },
    []
  );

  const ensureClient = (): GeminiLiveClient => {
    if (!clientRef.current) {
      clientRef.current = new GeminiLiveClient({
        onStatusChange: (nextStatus, errMsg) => {
          setStatus(nextStatus);
          if (nextStatus !== 'live') {
            setAiSpeaking(false);
          }
          if (nextStatus === 'error' && errMsg) {
            setErrorBanner(errMsg);
          } else if (nextStatus === 'live' || nextStatus === 'connecting') {
            setErrorBanner('');
          }
        },
        onSpeakingChange: (speaking) => {
          setAiSpeaking(speaking);
        },
        onScreenshotCountChange: (count) => {
          setScreenshotCount(count);
        },
        onTurnLatency: (latency) => {
          setLatencies((prev) => [...prev, latency].slice(-3));
        },
        onInputLatency: (latency) => {
          setInputLatencies((prev) => [...prev, latency].slice(-3));
        },
        onUserTranscript: (text, isFinal, interim) => {
          appendTranscriptChunk('user', text, isFinal, Boolean(interim));
        },
        onModelTranscript: (text, isFinal) => {
          appendTranscriptChunk('model', text, isFinal, false);
        },
        onToolLog: (entry) => {
          setToolLogs((prev) => {
            const next = [...prev, entry];
            return next.length > MAX_TOOL_LOG_ITEMS ? next.slice(-MAX_TOOL_LOG_ITEMS) : next;
          });
        },
        onToolLogUpdate: (id, patch) => {
          setToolLogs((prev) =>
            prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
          );
        },
      });
    }
    return clientRef.current;
  };

  const handleToggleLive = async () => {
    if (status === 'live' || status === 'connecting') {
      await clientRef.current?.stop();
      setMicMuted(false);
      return;
    }

    if (!apiKey.trim()) {
      setErrorBanner('Add your Gemini API key to start.');
      setShowSettings(true);
      return;
    }

    setMicMuted(false);
    setErrorBanner('');
    const client = ensureClient();
    client.setEchoGuard(echoGuard);
    await client.start(apiKey, languageCode, sagePrefs.microphoneDeviceId);
  };

  const handleStopAutomation = async () => {
    if (!clientRef.current) return;
    await clientRef.current.haltAutomation();
    await clientRef.current.stop();
    setMicMuted(false);
  };

  const handleToggleMute = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    clientRef.current?.setMicMuted(nextMuted);
  };

  const handleRestartSession = async () => {
    if (!apiKey.trim()) return;
    await clientRef.current?.stop();
    setMicMuted(false);
    setScreenshotCount(0);
    const client = ensureClient();
    client.setEchoGuard(echoGuard);
    await client.start(apiKey, languageCode, sagePrefs.microphoneDeviceId);
  };

  const handleUpdateSagePrefs = async (next: SagePrefs, micChanged = false) => {
    setSagePrefs(next);
    await window.overwork.setSagePrefs(next);

    if (micChanged && (status === 'live' || status === 'connecting') && apiKey.trim()) {
      const client = ensureClient();
      client.setEchoGuard(echoGuard);
      await client.stop();
      setMicMuted(false);
      await client.start(apiKey, languageCode, next.microphoneDeviceId);
    }
  };

  const handleToggleEchoGuard = () => {
    const next = !echoGuard;
    setEchoGuard(next);
    clientRef.current?.setEchoGuard(next);
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyDraft.trim();
    if (!trimmed) {
      setKeyError('Add your Gemini API key to start.');
      return;
    }
    const langChanged = languageDraft !== languageCode;
    await window.overwork.setApiKey(trimmed);
    await window.overwork.setLanguage(languageDraft);
    setApiKey(trimmed);
    setLanguageCode(languageDraft);
    setKeyError('');
    setErrorBanner('');
    setShowSettings(false);

    if (langChanged && (status === 'live' || status === 'connecting')) {
      const client = ensureClient();
      client.setEchoGuard(echoGuard);
      await client.stop();
      setMicMuted(false);
      await client.start(trimmed, languageDraft, sagePrefs.microphoneDeviceId);
    }
  };

  const handleClearKey = async () => {
    if (status === 'live' || status === 'connecting') {
      await clientRef.current?.stop();
    }
    await window.overwork.clearApiKey();
    setApiKey('');
    setKeyDraft('');
    setKeyError('Add your Gemini API key to start.');
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || status !== 'live') return;
    clientRef.current?.sendTextMessage(textInput);
    setTextInput('');
  };

  const isSessionRunning = status === 'live' || status === 'connecting';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-mark">OA</div>
          <h1 className="brand-title">Overwork AI</h1>
          <div className="island-bar" title="Sage Island Bar">
            <span className="sage-ring" aria-hidden="true" />
            <span className="island-bar-name">Sage</span>
            <span className="island-bar-state">
              {status === 'live' ? (aiSpeaking ? 'Speaking' : 'Listening') : 'Idle'}
            </span>
          </div>
        </div>

        <div className="header-controls">
          {status === 'live' && (
            <div className={`status-pill ${aiSpeaking ? 'connecting' : 'live'}`}>
              <span className="status-dot" />
              <span>{aiSpeaking ? 'AI Speaking' : 'Listening'}</span>
            </div>
          )}

          <div className={`status-pill ${status}`}>
            <span className="status-dot" />
            <span>
              {status === 'live'
                ? `${STATUS_LABELS[status]} - ${getLanguageShortLabel(languageCode)}`
                : STATUS_LABELS[status]}
            </span>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowSageSettings(true)}
          >
            <SlidersHorizontal size={15} />
            <span>Sage Settings</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setKeyDraft(apiKey);
              setLanguageDraft(languageCode);
              setKeyError('');
              setShowSettings(true);
            }}
          >
            <Settings size={15} />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {errorBanner && (
        <div className="error-banner" role="alert">
          <div className="error-banner-left">
            <AlertCircle size={16} />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            className="error-action-btn"
            onClick={() => {
              setKeyDraft(apiKey);
              setLanguageDraft(languageCode);
              setKeyError('');
              setShowSettings(true);
            }}
          >
            API Key Settings
          </button>
        </div>
      )}

      {status === 'live' && screenshotCount > 10 && (
        <div className="hint-banner" role="status">
          <div className="error-banner-left">
            <AlertCircle size={16} />
            <span>
              {screenshotCount} screenshots captured in this session. Restart the session to clear context and keep responses fast.
            </span>
          </div>
          <button
            type="button"
            className="hint-action-btn"
            onClick={() => void handleRestartSession()}
          >
            Restart Session
          </button>
        </div>
      )}

      <main className="workspace-grid">
        <section className="panel" aria-label="Live Transcript">
          <div className="panel-header">
            <h2 className="panel-title">
              <MessageSquare size={15} />
              <span>Live Transcript</span>
            </h2>
            {transcript.length > 0 && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setTranscript([])}
              >
                Clear
              </button>
            )}
          </div>

          <div className="transcript-list" ref={transcriptListRef}>
            {transcript.length === 0 ? (
              <div className="empty-state">
                <h3>Ready for voice conversation</h3>
                <p>
                  Press Start Talking below to connect to Gemini Live. You can ask
                  questions, inspect your screen, or ask the assistant to move the
                  cursor and type for you.
                </p>
              </div>
            ) : (
              transcript.map((item) => <TranscriptRow key={item.id} item={item} />)
            )}
          </div>

          <form className="text-input-bar" onSubmit={handleSendText}>
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                status === 'live'
                  ? 'Type a message to send to the live session...'
                  : 'Start a live session to talk or send messages'
              }
              disabled={status !== 'live'}
            />
            <button type="submit" disabled={status !== 'live' || !textInput.trim()}>
              <Send size={14} />
            </button>
          </form>

          {(latencies.length > 0 || inputLatencies.length > 0) && (
            <div className="latency-bar">
              {latencies.length > 0 && (
                <div>
                  {(() => {
                    const latest = latencies[latencies.length - 1];
                    return `Last reply: transcript to first audio ${formatLatencySec(
                      latest.transcriptToFirstAudioMs
                    )}, first audio to playback ${formatLatencySec(
                      latest.firstAudioToPlaybackMs
                    )}, transcript to turn end ${formatLatencySec(
                      latest.transcriptToTurnEndMs
                    )}`;
                  })()}
                </div>
              )}
              {inputLatencies.length > 0 && (
                <div>
                  {`Last input: speech to transcript ${formatLatencySec(
                    inputLatencies[inputLatencies.length - 1].speechToTranscriptMs
                  )}`}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="panel" aria-label="Tool Activity Log">
          <div className="panel-header">
            <h2 className="panel-title">
              <Terminal size={15} />
              <span>Tool Activity</span>
              <span className="panel-count">{toolLogs.length}</span>
              {screenshotCount > 0 && (
                <span className="panel-count">Screenshots: {screenshotCount}</span>
              )}
            </h2>
            {toolLogs.length > 0 && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setToolLogs([])}
              >
                Clear
              </button>
            )}
          </div>

          <div className="tool-list" ref={toolListRef}>
            {toolLogs.length === 0 ? (
              <div className="empty-state">
                <h3>No tool calls yet</h3>
                <p>
                  Mouse movements, clicks, keystrokes, and screenshots executed by
                  the model will appear here in real time.
                </p>
              </div>
            ) : (
              toolLogs.map((log) => <ToolLogRow key={log.id} log={log} />)
            )}
          </div>
        </section>
      </main>

      <footer className="control-dock">
        {status === 'live' && (
          <button
            type="button"
            className={`mute-btn ${micMuted ? 'muted' : ''}`}
            onClick={handleToggleMute}
          >
            {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
            <span>{micMuted ? 'Mic Muted' : 'Mute Mic'}</span>
          </button>
        )}

        <button
          type="button"
          className={`mute-btn ${echoGuard ? '' : 'muted'}`}
          onClick={handleToggleEchoGuard}
          title="Automatically mute mic while AI is speaking to prevent speaker echo"
        >
          <span>{echoGuard ? 'Echo Guard: On' : 'Echo Guard: Off'}</span>
        </button>

        <button
          type="button"
          className={`mic-btn ${isSessionRunning ? 'live' : ''}`}
          onClick={() => void handleToggleLive()}
          disabled={!keyLoaded || status === 'connecting'}
        >
          {isSessionRunning ? <MicOff size={18} /> : <Mic size={18} />}
          <span>
            {status === 'connecting'
              ? 'Connecting...'
              : status === 'live'
              ? 'End Live Session'
              : 'Start Talking'}
          </span>
        </button>

        <button
          type="button"
          className="stop-btn"
          onClick={() => void handleStopAutomation()}
          disabled={!isSessionRunning}
          title="Immediately halt automation and close session"
        >
          <Square size={16} fill="currentColor" />
          <span>Stop</span>
        </button>
      </footer>

      <SageSettings
        open={showSageSettings}
        prefs={sagePrefs}
        connectionStatus={status}
        aiSpeaking={aiSpeaking}
        onClose={() => setShowSageSettings(false)}
        onUpdatePrefs={(next, micChanged) => void handleUpdateSagePrefs(next, micChanged)}
      />

      {showSettings && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Gemini API Key Settings">
          <form className="modal-card" onSubmit={(e) => void handleSaveKey(e)}>
            <div className="modal-header">
              <KeyRound size={20} />
              <h2 className="modal-title">
                {apiKey ? 'API Key Settings' : 'Welcome to Overwork AI'}
              </h2>
            </div>

            <p className="modal-desc">
              Enter your Gemini API key to enable live voice conversations and
              desktop automation. Your key is stored locally on this machine and
              never sent anywhere except Google's Gemini API.
            </p>

            <label className="field-label" htmlFor="gemini-api-key">
              Gemini API Key
            </label>
            <input
              id="gemini-api-key"
              type="password"
              className="key-input"
              value={keyDraft}
              onChange={(e) => {
                setKeyDraft(e.target.value);
                if (keyError) setKeyError('');
              }}
              placeholder="AIza..."
              autoFocus
            />

            <label className="field-label field-label-spaced" htmlFor="language-select">
              Language
            </label>
            <select
              id="language-select"
              className="key-input"
              value={languageDraft}
              onChange={(e) => setLanguageDraft(e.target.value)}
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code || 'auto'} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>

            {keyError && <p className="field-error">{keyError}</p>}

            <div className="modal-actions">
              {apiKey && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void handleClearKey()}
                >
                  Clear Key
                </button>
              )}
              {apiKey && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowSettings(false)}
                >
                  Cancel
                </button>
              )}
              <button type="submit" className="btn-primary">
                Save Settings
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
