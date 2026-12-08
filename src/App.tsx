import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Settings,
  Square,
  Terminal,
} from 'lucide-react';
import { GeminiLiveClient } from './lib/geminiLive';
import type { ConnectionStatus, ToolLogItem, TranscriptItem } from './types';
import './App.css';

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  offline: 'Offline',
  connecting: 'Connecting...',
  live: 'Live',
  error: 'Error',
};

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const [apiKey, setApiKey] = useState<string>('');
  const [keyLoaded, setKeyLoaded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [keyError, setKeyError] = useState('');

  const [status, setStatus] = useState<ConnectionStatus>('offline');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [micMuted, setMicMuted] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [echoGuard, setEchoGuard] = useState(true);

  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [toolLogs, setToolLogs] = useState<ToolLogItem[]>([]);
  const [textInput, setTextInput] = useState('');

  const clientRef = useRef<GeminiLiveClient | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const toolEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    window.overwork
      .getApiKey()
      .then((stored) => {
        const clean = (stored || '').trim();
        setApiKey(clean);
        setKeyDraft(clean);
        setKeyLoaded(true);
        if (!clean) {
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

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [transcript]);

  useEffect(() => {
    toolEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [toolLogs]);

  const appendTranscriptChunk = (role: 'user' | 'model', chunk: string, isFinal: boolean) => {
    setTranscript((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];

      if (last && last.role === role && !last.final) {
        const updatedText = chunk ? `${last.text}${chunk}` : last.text;
        next[next.length - 1] = {
          ...last,
          text: updatedText,
          final: isFinal,
        };
        return next;
      }

      if (!chunk.trim()) {
        return prev;
      }

      next.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role,
        text: chunk,
        timestamp: Date.now(),
        final: isFinal,
      });
      return next;
    });
  };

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
        onUserTranscript: (text, isFinal) => {
          appendTranscriptChunk('user', text, isFinal);
        },
        onModelTranscript: (text, isFinal) => {
          appendTranscriptChunk('model', text, isFinal);
        },
        onToolLog: (entry) => {
          setToolLogs((prev) => [...prev, entry]);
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
    await client.start(apiKey);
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
    await window.overwork.setApiKey(trimmed);
    setApiKey(trimmed);
    setKeyError('');
    setErrorBanner('');
    setShowSettings(false);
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
            <span>{STATUS_LABELS[status]}</span>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setKeyDraft(apiKey);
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
              setKeyError('');
              setShowSettings(true);
            }}
          >
            API Key Settings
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

          <div className="transcript-list">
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
              transcript.map((item) => (
                <div key={item.id} className={`transcript-item ${item.role}`}>
                  <span className="transcript-meta">
                    {item.role === 'user' ? 'You' : 'Overwork AI'} ·{' '}
                    {formatTime(item.timestamp)}
                  </span>
                  <div className="transcript-bubble">{item.text}</div>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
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
        </section>

        <section className="panel" aria-label="Tool Activity Log">
          <div className="panel-header">
            <h2 className="panel-title">
              <Terminal size={15} />
              <span>Tool Activity</span>
              <span className="panel-count">{toolLogs.length}</span>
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

          <div className="tool-list">
            {toolLogs.length === 0 ? (
              <div className="empty-state">
                <h3>No tool calls yet</h3>
                <p>
                  Mouse movements, clicks, keystrokes, and screenshots executed by
                  the model will appear here in real time.
                </p>
              </div>
            ) : (
              toolLogs.map((log) => (
                <div key={log.id} className="tool-card">
                  <div className="tool-card-top">
                    <span className="tool-name">{log.name}</span>
                    <span className={`tool-badge ${log.status}`}>{log.status}</span>
                  </div>
                  {Object.keys(log.args).length > 0 && (
                    <div className="tool-args">{JSON.stringify(log.args)}</div>
                  )}
                  {log.resultSummary && (
                    <div className="tool-result">{log.resultSummary}</div>
                  )}
                </div>
              ))
            )}
            <div ref={toolEndRef} />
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
                Save Key
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
